'use server';

import { auth } from '@/auth';
import { sql } from '@vercel/postgres';
import { Schema } from 'effect';
import { revalidatePath } from 'next/cache';

const balanceRange = Schema.isBetween({ minimum: -2_147_483_648, maximum: 2_147_483_647 });
const decodeExpectedBalance = Schema.decodeUnknownOption(Schema.Int.check(balanceRange));
const decodeAdjustment = Schema.decodeUnknownOption(
  Schema.Struct({
    amount: Schema.Trim.check(Schema.isPattern(/^[+-]?\d+$/))
      .pipe(Schema.decodeTo(Schema.NumberFromString))
      .check(Schema.isInt(), balanceRange),
    operationId: Schema.String.check(Schema.isUUID()),
    userId: Schema.String.check(Schema.isUUID()),
  }),
);
const decodeRefund = Schema.decodeUnknownOption(
  Schema.Struct({
    purchaseId: Schema.String.check(Schema.isUUID()),
    userId: Schema.String.check(Schema.isUUID()),
  }),
);

function refreshAccounting(userId: string) {
  revalidatePath('/dashboard/admin/listan');
  revalidatePath(`/dashboard/admin/listan/${userId}`);
  revalidatePath('/dashboard/admin/users');
  revalidatePath(`/dashboard/admin/users/${userId}/edit`);
  revalidatePath('/dashboard');
}

export async function updateBalance(userId: string, amount: string, operationId: string) {
  return changeBalance(userId, amount, operationId, null);
}

export async function setBalance(
  userId: string,
  amount: string,
  expectedBalance: number,
  operationId: string,
) {
  const expected = decodeExpectedBalance(expectedBalance);
  if (expected._tag === 'None') {
    return { ok: false, message: 'Ladda om sidan för att hämta aktuellt saldo.' } as const;
  }
  return changeBalance(userId, amount, operationId, expected.value);
}

async function changeBalance(
  userId: string,
  amount: string,
  operationId: string,
  expectedBalance: number | null,
) {
  const actor = (await auth())?.user.id;
  if (!actor) return { ok: false, message: 'Logga in för att justera saldot.' } as const;
  const input = decodeAdjustment({ userId, amount, operationId });
  if (input._tag === 'None') {
    return { ok: false, message: 'Ange ett giltigt belopp i hela kronor.' } as const;
  }
  const delta = input.value.amount - (expectedBalance ?? 0);
  if (delta === 0) return { ok: false, message: 'Ange en ändring av saldot.' } as const;
  const type = expectedBalance === null ? 'balance_change' : 'balance_set';

  try {
    // The audit row is also the retry key. Only the request that inserts it can change the balance.
    const updated = await sql`
      WITH account AS MATERIALIZED (
        SELECT id FROM users
        WHERE id = ${userId}
          AND (${expectedBalance}::integer IS NULL OR balance = ${expectedBalance}::integer)
          AND EXISTS (SELECT 1 FROM users a WHERE a.id = ${actor} AND a.admin COLLATE "C" = 'Yes')
        FOR NO KEY UPDATE
      ), logged AS (
        INSERT INTO logs (id, user_id, admin_id, type, value)
        SELECT ${operationId}, id, ${actor}, ${type}, ${String(delta)} FROM account
        ON CONFLICT (id) DO NOTHING
        RETURNING user_id
      )
      UPDATE users SET balance = COALESCE(users.balance, 0) + ${delta}::bigint
      FROM logged WHERE users.id = logged.user_id
      RETURNING users.id
    `;
    if (!updated.rows[0]) {
      const previous = await sql`
        SELECT id FROM logs WHERE id = ${operationId} AND user_id = ${userId}
          AND admin_id = ${actor} AND type = ${type} AND value = ${String(delta)}
          AND EXISTS (SELECT 1 FROM users a WHERE a.id = ${actor} AND a.admin COLLATE "C" = 'Yes')
      `;
      if (!previous.rows[0]) {
        if (expectedBalance !== null) {
          revalidatePath(`/dashboard/admin/users/${userId}/edit`);
          return {
            ok: false,
            message: 'Kunde inte sätta saldot. Stäng dialogen och kontrollera aktuellt saldo.',
          } as const;
        }
        return {
          ok: false,
          message: 'Saldot kunde inte justeras. Kontrollera din behörighet.',
        } as const;
      }
    }
  } catch (error) {
    console.error('Balance adjustment failed:', error);
    return { ok: false, message: 'Saldot kunde inte justeras. Försök igen.' } as const;
  }
  refreshAccounting(userId);
  return { ok: true } as const;
}

export async function refundStreck(purchaseId: string, userId: string) {
  const actor = (await auth())?.user.id;
  if (!actor) return { ok: false, message: 'Logga in för att återbetala köpet.' } as const;
  if (decodeRefund({ purchaseId, userId })._tag === 'None') {
    return { ok: false, message: 'Köpet kunde inte hittas.' } as const;
  }

  try {
    // Keep the purchase ID so a delayed retry cannot charge the account again.
    // Acquire the account lock before touching the receipt, as the purchase action does.
    const refunded = await sql`
      WITH account AS MATERIALIZED (
        SELECT id FROM users
        WHERE id = ${userId}
          AND EXISTS (SELECT 1 FROM users a WHERE a.id = ${actor} AND a.admin COLLATE "C" = 'Yes')
        FOR NO KEY UPDATE
      ), receipt AS MATERIALIZED (
        SELECT s.id, s.user_id, s.amount FROM streck s JOIN account a ON a.id = s.user_id
        WHERE s.id = ${purchaseId} AND s.amount > 0 AND s.num_streck > 0
        FOR UPDATE OF s
      ), reversed AS (
        UPDATE streck s SET amount = 0, num_streck = 0 FROM receipt r WHERE s.id = r.id
        RETURNING r.id, r.user_id, r.amount
      ), credited AS (
        UPDATE users SET balance = COALESCE(users.balance, 0) + r.amount
        FROM reversed r WHERE users.id = r.user_id
        RETURNING r.id, r.user_id, r.amount
      )
      INSERT INTO logs (id, user_id, admin_id, type, value)
      SELECT id, user_id, ${actor}, 'streck_refund', amount::text FROM credited
      RETURNING id
    `;
    if (!refunded.rows[0]) {
      const previous = await sql`
        SELECT id FROM logs WHERE id = ${purchaseId} AND user_id = ${userId}
          AND type = 'streck_refund'
          AND EXISTS (SELECT 1 FROM users a WHERE a.id = ${actor} AND a.admin COLLATE "C" = 'Yes')
      `;
      if (!previous.rows[0]) {
        return {
          ok: false,
          message: 'Köpet kunde inte återbetalas. Kontrollera behörigheten.',
        } as const;
      }
    }
  } catch (error) {
    console.error('Streck refund failed:', error);
    return { ok: false, message: 'Köpet kunde inte återbetalas. Försök igen.' } as const;
  }
  refreshAccounting(userId);
  return { ok: true } as const;
}
