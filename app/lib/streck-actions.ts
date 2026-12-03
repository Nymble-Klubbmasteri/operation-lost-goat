'use server';

import { sql } from '@vercel/postgres';
import { getSessionIdentity } from '@/auth';

export async function strecka(requestedAmount: number, purchaseId: string) {
  const session = await getSessionIdentity();
  if (!session?.user?.id) throw new Error('You must sign in to purchase streck');
  const userId = session.user.id;
  const sessionVersion = session.sessionVersion ?? 0;
  if (
    !Number.isInteger(requestedAmount) ||
    requestedAmount < 1 ||
    requestedAmount > 1000 ||
    typeof purchaseId !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(purchaseId)
  ) {
    throw new Error('Invalid streck purchase');
  }

  const isSevenPack = requestedAmount === 777;
  const count = isSevenPack ? 7 : requestedAmount;

  // Lock the account before pricing, so concurrent purchases price against the latest balance.
  // Inserting the receipt and debiting the account share one PostgreSQL statement and commit.
  const result = await sql<{ id: string }>`
    WITH account AS MATERIALIZED (
      SELECT id, balance
      FROM users
      WHERE id = ${userId} AND balance IS NOT NULL
        AND session_version = ${sessionVersion}
        AND role NOT IN ('', 'Killing', 'Inaktiv', 'Utesluten')
      FOR NO KEY UPDATE
    ), purchase AS (
      SELECT id, balance, ${count}::integer AS count, ${isSevenPack}::boolean AS seven_pack,
        CASE WHEN ${isSevenPack}::boolean THEN 0::numeric ELSE COALESCE(
          (SELECT NULLIF(BTRIM(value::text), '') FROM settings WHERE key = 'streck_price'), '20'
        )::numeric END AS unit_price
      FROM account
    ), priced AS (
      SELECT id, count,
        CASE
          WHEN seven_pack THEN 100
          WHEN unit_price <= 0 THEN NULL
          WHEN balance < 0 THEN count * (unit_price + 5)
          WHEN balance - count * unit_price < -unit_price THEN
            count * unit_price + 5 * (count - FLOOR(balance / unit_price) - 1)
          ELSE count * unit_price
        END AS charge
      FROM purchase
    ), recorded AS (
      INSERT INTO streck (id, user_id, amount, num_streck)
      SELECT ${purchaseId}::uuid, id, charge::integer, count FROM priced
      WHERE charge BETWEEN 1 AND 2147483647 AND charge = TRUNC(charge)
      ON CONFLICT (id) DO NOTHING
      RETURNING id, user_id, amount
    )
    UPDATE users SET balance = users.balance - recorded.amount
    FROM recorded WHERE users.id = recorded.user_id
    RETURNING recorded.id
  `;

  if (result.rows[0]) return result.rows[0];

  // A concurrent retry may have waited for the original transaction. A new statement sees
  // that commit even when the previous statement's snapshot could not see the receipt yet.
  const previous = await sql<{ id: string }>`
    SELECT streck.id FROM streck JOIN users ON users.id = streck.user_id
    WHERE streck.id = ${purchaseId} AND user_id = ${userId} AND num_streck = ${count}
      AND users.session_version = ${sessionVersion}
  `;
  if (previous.rows[0]) return previous.rows[0];
  throw new Error('The purchase was not recorded');
}
