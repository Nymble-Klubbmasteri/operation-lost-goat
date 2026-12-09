'use server';

import { and, eq, exists, sql } from 'drizzle-orm';
import { auth } from '@/auth';
import { getDb, runQuery } from './db';
import { logs, users } from './db-schema';
import { Data, Effect, Result, Schema } from 'effect';
import { revalidatePath } from 'next/cache';
import { reportUnexpectedError } from './report-unexpected-error';

const balanceRange = Schema.isBetween({ minimum: -2_147_483_648, maximum: 2_147_483_647 });
const decodeExpectedBalance = Schema.decodeUnknownEffect(Schema.Int.check(balanceRange));

const BalanceChange = Schema.Struct({
  amount: Schema.Trim.check(Schema.isPattern(/^[+-]?\d+$/))
    .pipe(Schema.decodeTo(Schema.NumberFromString))
    .check(Schema.isInt(), balanceRange),
  operationId: Schema.String.check(Schema.isUUID()),
  userId: Schema.String.check(Schema.isUUID()),
});
const decodeBalanceChange = Schema.decodeUnknownEffect(BalanceChange);

const Refund = Schema.Struct({
  purchaseId: Schema.String.check(Schema.isUUID()),
  userId: Schema.String.check(Schema.isUUID()),
});
const decodeRefund = Schema.decodeUnknownEffect(Refund);

class AccountingSignInRequired extends Data.TaggedError('AccountingSignInRequired') {}
class BalanceInputError extends Data.TaggedError('BalanceInputError')<{
  reason: 'invalidExpectedBalance' | 'noChange';
}> {}
class AccountingWriteRejected extends Data.TaggedError('AccountingWriteRejected')<{
  userId: string;
}> {}
class AccountingWriteFailed extends Data.TaggedError('AccountingWriteFailed')<{ cause: unknown }> {}

type AccountingFailure =
  | Schema.SchemaError
  | AccountingSignInRequired
  | BalanceInputError
  | AccountingWriteRejected
  | AccountingWriteFailed;

const getActor = Effect.fn('getAccountingActor')(function* () {
  const session = yield* Effect.promise(() => auth());
  const actor = session?.user?.id;
  if (!actor) return yield* new AccountingSignInRequired();
  return actor;
});

const changeBalance = Effect.fn('changeBalance')(function* (
  userId: string,
  amount: string,
  operationId: string,
  expectedBalance: number | null,
) {
  const actor = yield* getActor();
  const input = yield* decodeBalanceChange({ userId, amount, operationId });
  const delta = input.amount - (expectedBalance ?? 0);
  if (delta === 0) return yield* new BalanceInputError({ reason: 'noChange' });
  const type = expectedBalance === null ? 'balance_change' : 'balance_set';

  const written = yield* Effect.tryPromise({
    try: async () => {
      // The audit row is also the retry key. Only the request that inserts it can change the balance.
      const updated = await runQuery(() =>
        getDb().execute(sql`
        WITH account AS MATERIALIZED (
          SELECT id FROM users
          WHERE id = ${userId}
            AND (${expectedBalance}::integer IS NULL OR balance = ${expectedBalance}::integer)
            AND EXISTS (
              SELECT 1 FROM users a WHERE a.id = ${actor} AND a.is_admin
            )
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
      `),
      );
      if (updated.rows[0]) return updated.rows[0];
      const [previous] = await runQuery(() => {
        const db = getDb();
        return db
          .select({ id: logs.id })
          .from(logs)
          .where(
            and(
              eq(logs.id, operationId),
              eq(logs.user_id, userId),
              eq(logs.admin_id, actor),
              eq(logs.type, type),
              eq(logs.value, String(delta)),
              exists(
                db
                  .select({ id: users.id })
                  .from(users)
                  .where(and(eq(users.id, actor), users.is_admin)),
              ),
            ),
          );
      });
      return previous;
    },
    catch: (cause) => new AccountingWriteFailed({ cause }),
  });
  if (!written) return yield* new AccountingWriteRejected({ userId });
  return userId;
});

const writeRefund = Effect.fn('writeStreckRefund')(function* (purchaseId: string, userId: string) {
  const actor = yield* getActor();
  yield* decodeRefund({ purchaseId, userId });

  const written = yield* Effect.tryPromise({
    try: async () => {
      // Keep the purchase ID so a delayed retry cannot charge the account again.
      // Acquire the account lock before touching the receipt, as the purchase action does.
      const refunded = await runQuery(() =>
        getDb().execute(sql`
        WITH account AS MATERIALIZED (
          SELECT id FROM users
          WHERE id = ${userId}
            AND EXISTS (
              SELECT 1 FROM users a WHERE a.id = ${actor} AND a.is_admin
            )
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
      `),
      );
      if (refunded.rows[0]) return refunded.rows[0];
      const [previous] = await runQuery(() => {
        const db = getDb();
        return db
          .select({ id: logs.id })
          .from(logs)
          .where(
            and(
              eq(logs.id, purchaseId),
              eq(logs.user_id, userId),
              eq(logs.type, 'streck_refund'),
              exists(
                db
                  .select({ id: users.id })
                  .from(users)
                  .where(and(eq(users.id, actor), users.is_admin)),
              ),
            ),
          );
      });
      return previous;
    },
    catch: (cause) => new AccountingWriteFailed({ cause }),
  });
  if (!written) return yield* new AccountingWriteRejected({ userId });
  return userId;
});

type AccountingActionResult = { ok: true } | { ok: false; message: string };

async function runAccountingAction(
  operation: 'adjust' | 'set' | 'refund',
  write: Effect.Effect<string, AccountingFailure>,
): Promise<AccountingActionResult> {
  const result = await Effect.runPromise(write.pipe(Effect.result));
  if (Result.isSuccess(result)) {
    const userId = result.success;
    revalidatePath('/dashboard/admin/listan');
    revalidatePath(`/dashboard/admin/listan/${userId}`);
    revalidatePath('/dashboard/admin/users');
    revalidatePath(`/dashboard/admin/users/${userId}/edit`);
    revalidatePath('/dashboard');
    return { ok: true };
  }

  const refund = operation === 'refund';
  const { failure } = result;
  let message: string;
  switch (failure._tag) {
    case 'AccountingSignInRequired':
      message = refund ? 'Logga in för att återbetala köpet.' : 'Logga in för att justera saldot.';
      break;
    case 'SchemaError':
      message = refund ? 'Köpet kunde inte hittas.' : 'Ange ett giltigt belopp i hela kronor.';
      break;
    case 'BalanceInputError':
      message =
        failure.reason === 'invalidExpectedBalance'
          ? 'Ladda om sidan för att hämta aktuellt saldo.'
          : 'Ange en ändring av saldot.';
      break;
    case 'AccountingWriteRejected':
      if (operation === 'set') {
        revalidatePath(`/dashboard/admin/users/${failure.userId}/edit`);
        message = 'Kunde inte sätta saldot. Stäng dialogen och kontrollera aktuellt saldo.';
      } else {
        message = refund
          ? 'Köpet kunde inte återbetalas. Kontrollera behörigheten.'
          : 'Saldot kunde inte justeras. Kontrollera din behörighet.';
      }
      break;
    case 'AccountingWriteFailed':
      reportUnexpectedError(failure);
      message = refund
        ? 'Köpet kunde inte återbetalas. Försök igen.'
        : 'Saldot kunde inte justeras. Försök igen.';
      break;
  }
  return { ok: false, message };
}

export async function updateBalance(userId: string, amount: string, operationId: string) {
  return runAccountingAction('adjust', changeBalance(userId, amount, operationId, null));
}

export async function setBalance(
  userId: string,
  amount: string,
  expectedBalance: number,
  operationId: string,
) {
  return runAccountingAction(
    'set',
    decodeExpectedBalance(expectedBalance).pipe(
      Effect.mapError(() => new BalanceInputError({ reason: 'invalidExpectedBalance' })),
      Effect.flatMap((expected) => changeBalance(userId, amount, operationId, expected)),
    ),
  );
}

export async function refundStreck(purchaseId: string, userId: string) {
  return runAccountingAction('refund', writeRefund(purchaseId, userId));
}
