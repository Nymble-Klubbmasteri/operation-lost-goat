import 'server-only';

import type { VercelPoolClient } from '@vercel/postgres';
import { recordPurchase } from './streck-purchase';

const fixtureMember = '00000000-0000-4000-8000-000000000001';

export async function runStreckSandbox(client: VercelPoolClient, amount: number, id: string) {
  await client.query('BEGIN');
  try {
    // The shared purchase SQL only uses unqualified table names. Keep the application
    // schema out of the search path so missing fixtures fail rather than falling back.
    await client.query(`
      SET LOCAL search_path TO pg_temp, pg_catalog;
      SET LOCAL statement_timeout TO '5s';
      CREATE TEMP TABLE users (id uuid PRIMARY KEY, balance integer NOT NULL, role text NOT NULL) ON COMMIT DROP;
      CREATE TEMP TABLE settings (key text PRIMARY KEY, value text) ON COMMIT DROP;
      CREATE TEMP TABLE streck (
        id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES pg_temp.users,
        amount integer NOT NULL, num_streck integer NOT NULL
      ) ON COMMIT DROP;
      INSERT INTO pg_temp.users VALUES ('${fixtureMember}', 100, 'Marskalk');
      INSERT INTO pg_temp.settings VALUES ('streck_price', '20');
    `);

    const started = performance.now();
    const receipt = await recordPurchase(client.sql.bind(client), fixtureMember, amount, id);
    const purchaseMs = Math.round(performance.now() - started);
    // Exercise replay while the fictional receipt exists and verify the resulting ledger.
    await recordPurchase(client.sql.bind(client), fixtureMember, amount, id);
    const result = await client.sql<{ amount: number; balance: number; receipts: number }>`
      SELECT streck.amount, users.balance, (SELECT COUNT(*)::integer FROM pg_temp.streck) AS receipts
      FROM pg_temp.streck JOIN pg_temp.users ON users.id = streck.user_id WHERE streck.id = ${id}
    `;
    const saved = result.rows[0];
    if (!saved || saved.receipts !== 1 || saved.balance !== 100 - saved.amount) {
      throw new Error('The sandbox purchase did not reconcile');
    }
    return { id: receipt.id, test: { amount: saved.amount, balance: saved.balance, purchaseMs } };
  } finally {
    await client.query('ROLLBACK');
  }
}
