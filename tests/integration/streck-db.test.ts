import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { before, test } from 'node:test';
import { promisify } from 'node:util';
import { loadStreckAction } from '../streck-action.ts';
import { postgresFixture, sqlLiteral } from './postgres.ts';

const userId = randomUUID();
let sessionVersion = 0;
const { schema, psql, execute } = postgresFixture(`
  CREATE TABLE users (id uuid PRIMARY KEY, balance integer NOT NULL, role varchar(255), password text NOT NULL);
  CREATE TABLE settings (key text PRIMARY KEY, value text);
  CREATE TABLE streck (id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users, amount integer NOT NULL, num_streck integer NOT NULL);
  INSERT INTO users VALUES ('${userId}', 0, 'Marskalk', 'first-fixture-hash');
`);

const fixtureUrl = process.env.POSTGRES_TEST_DATABASE_URL;
assert.ok(
  fixtureUrl,
  'Set POSTGRES_TEST_DATABASE_URL to the disposable container’s published port',
);
const migrationUrl = new URL(fixtureUrl);
assert.ok(
  ['localhost', '127.0.0.1', '[::1]'].includes(migrationUrl.hostname),
  'Use a loopback connection for the PostgreSQL fixture',
);
migrationUrl.searchParams.set('search_path', schema);

const runCommand = promisify(execFile);
function dbmate(script: 'db:status' | 'db:migrate', ...args: string[]) {
  return runCommand('npm', ['run', script, '--', ...args], {
    env: { ...process.env, MIGRATION_DATABASE_URL: migrationUrl.href },
    timeout: 20_000,
  });
}

before(async () => {
  await assert.rejects(dbmate('db:status', '--exit-code'), {
    code: 1,
    stdout: /\[ \].*001_session_version\.sql/,
  });
  const runs = await Promise.all([dbmate('db:migrate'), dbmate('db:migrate')]);
  assert.equal(runs.filter(({ stdout }) => stdout.includes('Applying:')).length, 1);
  assert.equal(await psql('SELECT version FROM schema_migrations'), '001');
  await dbmate('db:status', '--exit-code');
});

const buy = loadStreckAction(
  async () => ({ user: { id: userId }, sessionVersion }),
  async (parts, ...values) => {
    const id = await execute(parts, ...values);
    return { rows: id ? [{ id }] : [] };
  },
);

async function reset(balance: number, price: number | string | undefined, role = 'Marskalk') {
  await psql(`
    TRUNCATE streck, settings;
    UPDATE users SET balance = ${balance}, role = ${sqlLiteral(role)};
    ${price === undefined ? '' : `INSERT INTO settings VALUES ('streck_price', ${sqlLiteral(price)});`}
  `);
}
const ledger = () =>
  psql('SELECT balance FROM users; SELECT amount, num_streck FROM streck ORDER BY amount;');

test('777 records exactly seven for 100 kr across balances and prices', async () => {
  for (const balance of [1000, 100, 20, 0, -100]) {
    for (const price of [20, 30]) {
      await reset(balance, price);
      await buy(777, randomUUID());
      assert.equal(await ledger(), `${balance - 100}\n100|7`);
    }
  }
});

test('a seven-pack still costs 100 kr when the ordinary price is invalid', async () => {
  await reset(250, 'invalid');
  await buy(777, randomUUID());
  assert.equal(await ledger(), '150\n100|7');
});

test('normal quantities retain pricing and the balance surcharge', async () => {
  const cases: [amount: number, balance: number, price: number | undefined, charge: number][] = [
    [7, 1000, 20, 140],
    [7, -100, 20, 175],
    [7, 0, 20, 170],
    [1, 100, undefined, 20],
    [1, 0, 20, 20],
    [1, -1, 30, 35],
    [776, 20000, 20, 15520],
    [778, 20000, 20, 15560],
  ];
  for (const [amount, balance, price, charge] of cases) {
    await reset(balance, price);
    await buy(amount, randomUUID());
    assert.equal(await ledger(), `${balance - charge}\n${charge}|${amount}`);
  }
});

test('concurrent retries of the same purchase charge exactly once', async () => {
  await reset(100, 20);
  const id = randomUUID();
  assert.deepEqual(await Promise.all([buy(1, id), buy(1, id), buy(1, id)]), [
    { id },
    { id },
    { id },
  ]);
  assert.equal(await ledger(), '80\n20|1');
});

test('concurrent distinct purchases use the balance after the first debit', async () => {
  await reset(0, 20);
  await Promise.all([buy(1, randomUUID()), buy(1, randomUUID())]);
  assert.equal(await ledger(), '-45\n20|1\n25|1');
});

test('failure to debit rolls back the receipt and failure to insert leaves the balance intact', async () => {
  await reset(-2147483648, 20);
  await assert.rejects(buy(1, randomUUID()), /integer out of range/);
  assert.equal(await ledger(), '-2147483648');
  await reset(100, 20);
  await psql('ALTER TABLE streck ADD CONSTRAINT test_reject_insert CHECK (amount = 0);');
  try {
    await assert.rejects(buy(1, randomUUID()), /test_reject_insert/);
    assert.equal(await ledger(), '100');
  } finally {
    await psql('ALTER TABLE streck DROP CONSTRAINT test_reject_insert;');
  }
});

test('ineligible accounts and invalid prices cannot charge', async () => {
  for (const role of ['Killing', 'Inaktiv', 'Utesluten']) {
    await reset(100, 20, role);
    await assert.rejects(buy(1, randomUUID()), /not recorded/);
    assert.equal(await ledger(), '100');
  }
  await reset(100, -20);
  await assert.rejects(buy(1, randomUUID()), /not recorded/);
  assert.equal(await ledger(), '100');
});

test('a password change revokes old purchases and receipt retries until sign-in', async () => {
  await reset(100, 20);
  const purchaseId = randomUUID();
  assert.deepEqual(await buy(1, purchaseId), { id: purchaseId });
  assert.equal(await psql('UPDATE users SET password = password RETURNING session_version'), '0');
  assert.equal(
    await psql("UPDATE users SET password = 'new-fixture-hash' RETURNING session_version"),
    '1',
  );
  await assert.rejects(buy(1, randomUUID()), /not recorded/);
  await assert.rejects(buy(1, purchaseId), /not recorded/);
  assert.equal(await ledger(), '80\n20|1');

  sessionVersion = 1;
  assert.deepEqual(await buy(1, purchaseId), { id: purchaseId });
  assert.equal(await ledger(), '80\n20|1');
});
