const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { before, test } = require('node:test');
const loadStreckAction = require('../streck-action.cjs');

const container = process.env.STRECK_TEST_CONTAINER;
assert.ok(container, 'Set STRECK_TEST_CONTAINER to a disposable PostgreSQL container');
const schema = `streck_test_${randomUUID().replaceAll('-', '')}`;
const userId = randomUUID();

function psql(sql) {
  return new Promise((resolve, reject) => {
    const process = spawn('docker', [
      'exec',
      '-i',
      container,
      'psql',
      '-XAtq',
      '-U',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
    ]);
    let output = '';
    let error = '';
    process.on('error', reject);
    process.stdout.on('data', (data) => (output += data));
    process.stderr.on('data', (data) => (error += data));
    process.on('close', (code) => (code === 0 ? resolve(output.trim()) : reject(new Error(error))));
    process.stdin.end(`SET search_path TO ${schema};\n${sql}\n`);
  });
}

const literal = (value) => `'${String(value).replaceAll("'", "''")}'`;
const buy = loadStreckAction(
  async () => ({ user: { id: userId } }),
  async (parts, ...values) => {
    const query = parts.reduce((sql, part, index) => sql + (index ? `$${index}` : '') + part, '');
    const result = await psql(
      `PREPARE purchase AS ${query}; EXECUTE purchase(${values.map(literal).join(',')});`,
    );
    return { rows: result ? [{ id: result }] : [] };
  },
);

before(async () => {
  await psql(`
    CREATE SCHEMA ${schema};
    SET search_path TO ${schema};
    CREATE TABLE users (id uuid PRIMARY KEY, balance integer NOT NULL, role text NOT NULL);
    CREATE TABLE settings (key text PRIMARY KEY, value text);
    CREATE TABLE streck (id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users, amount integer NOT NULL, num_streck integer NOT NULL);
    INSERT INTO users VALUES ('${userId}', 0, 'Marskalk');
  `);
});

async function reset(balance, price, role = 'Marskalk') {
  await psql(`
    TRUNCATE streck, settings;
    UPDATE users SET balance = ${balance}, role = ${literal(role)};
    ${price === undefined ? '' : `INSERT INTO settings VALUES ('streck_price', ${literal(price)});`}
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
  for (const [amount, balance, price, charge] of [
    [7, 1000, 20, 140],
    [7, -100, 20, 175],
    [7, 0, 20, 170],
    [1, 100, undefined, 20],
    [1, 0, 20, 20],
    [1, -1, 30, 35],
    [776, 20000, 20, 15520],
    [778, 20000, 20, 15560],
  ]) {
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

test('the sandbox replays the purchase on temporary tables and rolls back before returning', async () => {
  await reset(250, 40);
  const { load, purchase } = loadStreckAction;
  const { runStreckSandbox } = load('streck-sandbox', { './streck-purchase': purchase });
  const id = randomUUID();
  const statements = [];
  let calls = 0;
  // Capture the same statements and bindings used on the live connection, then execute
  // the transcript on one PostgreSQL connection. Assert PostgreSQL's actual readbacks.
  const client = {
    async query(statement) {
      statements.push(statement);
    },
    async sql(parts, ...values) {
      const number = ++calls;
      const query = parts.reduce((sql, part, index) => sql + (index ? `$${index}` : '') + part, '');
      statements.push(
        `PREPARE sandbox_${number} AS ${query}; EXECUTE sandbox_${number}(${values.map(literal).join(',')});`,
      );
      if (number === 2) return { rows: [] };
      if (number === 4) return { rows: [{ amount: 20, balance: 80, receipts: 1 }] };
      return { rows: [{ id }] };
    },
  };
  const mockReceipt = await runStreckSandbox(client, 1, id);
  assert.equal(mockReceipt.id, id);
  assert.equal(statements.at(-1), 'ROLLBACK');
  const output = await psql(`${statements.map((s) => `${s};`).join('\n')}
    SELECT to_regclass('pg_temp.users') IS NULL;
    SELECT balance FROM users;
    SELECT COUNT(*) FROM streck;
  `);
  assert.equal(output, `${id}\n${id}\n20|80|1\nt\n250\n0`);
});
