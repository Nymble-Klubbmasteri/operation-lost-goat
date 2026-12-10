import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import type * as neon from '@neondatabase/serverless';
import * as drizzle from 'drizzle-orm';
import * as pgCore from 'drizzle-orm/pg-core';
import * as schema from '../../app/lib/db-schema.ts';
import { drizzle as createDrizzle } from 'drizzle-orm/neon-http';
import ts from 'typescript';
import * as effect from 'effect';
import { z } from 'zod';
import { loadStreckAction } from '../streck-action.ts';
import { postgresFixture } from './postgres.ts';

const admin = randomUUID();
const { psql, query } = postgresFixture(`
  CREATE TABLE users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), balance integer NOT NULL, role text,
    is_admin boolean NOT NULL DEFAULT false
  );
  ALTER TABLE users ADD COLUMN name text, ADD COLUMN email text, ADD COLUMN password text,
    ADD COLUMN nickname text, ADD COLUMN title text, ADD COLUMN priority integer, ADD COLUMN food_pref text;
  CREATE TABLE streck (id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users, amount integer, num_streck integer);
  CREATE TABLE logs (
    id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users, admin_id uuid NOT NULL REFERENCES users,
    type text, value text CHECK (value <> '99')
  );
  CREATE TABLE settings (key text PRIMARY KEY, value text);
  INSERT INTO users (id, balance, role, is_admin) VALUES ('${admin}', 0, 'Marskalk', true);
`);

// Compile the real adapter's statements, then execute them against the PostgreSQL fixture.
async function queryReceipt(
  statement: string,
  values: Parameters<typeof query>[1],
  { arrayMode }: { arrayMode: boolean },
) {
  const id = await query(statement, values);
  return { rows: id ? [arrayMode ? [id] : { id }] : [], rowCount: id ? 1 : 0, fields: [] };
}

const receiptClient = { query: queryReceipt } as unknown as neon.NeonQueryFunction<false, false>;
const database = {} as typeof import('../../app/lib/db');
vm.runInNewContext(
  ts.transpileModule(readFileSync('app/lib/db.ts', 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText,
  {
    exports: database,
    process: { env: { POSTGRES_URL: 'postgresql://fixture@localhost/fixture' } },
    require(name: string) {
      if (name === 'server-only') return {};
      if (name === 'drizzle-orm') return drizzle;
      if (name === 'drizzle-orm/neon-http') {
        return { drizzle: () => createDrizzle({ client: receiptClient }) };
      }
      throw new Error('Unexpected database dependency: ' + name);
    },
  },
);

function loadActions<T>(path: string, actor: string | null) {
  const exports = {} as T;
  const paths: string[] = [];
  let queries = 0;
  const countedDatabase = {
    ...database,
    runQuery<Result>(query: () => PromiseLike<Result>) {
      queries++;
      return database.runQuery(query);
    },
  };
  vm.runInNewContext(
    ts.transpileModule(readFileSync(path, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    {
      exports,
      process: { env: { GCS_BUCKET_NAME: 'fixture' } },
      require(name: string) {
        if (name === 'effect') return effect;
        if (name === './report-unexpected-error') return { reportUnexpectedError() {} };
        if (name === '@/auth')
          return {
            auth: async () => (actor ? { user: { id: actor, isAdmin: actor === admin } } : null),
          };
        if (name === './db') return countedDatabase;
        if (name === 'drizzle-orm') return drizzle;
        if (name === 'drizzle-orm/pg-core') return pgCore;
        if (name === './db-schema') return schema;
        if (name === 'next/cache') return { revalidatePath: (path: string) => paths.push(path) };
        if (name === 'next/navigation') {
          return {
            redirect(path: string) {
              throw new Error(`redirect:${path}`);
            },
          };
        }
        if (name === 'zod') return { z };
        if (name === 'node:crypto') return { randomUUID };
        if (name === './accounting-actions') return actions(actor);
        if (name === './gcs') return { getGCSClient: () => ({ bucket() {} }) };
        if (name === 'bcrypt') return { default: { hash: async () => 'fixture-hash' } };
        if (
          [
            'next-auth',
            'sharp',
            './event-editor',
            './event-time',
            './event-visibility',
            './data',
            './utils',
          ].includes(name)
        )
          return {};
        throw new Error(`Unexpected dependency: ${name}`);
      },
    },
  );
  return { ...exports, reads: () => queries, paths };
}

const actions = (actor: string | null) =>
  loadActions<typeof import('../../app/lib/accounting-actions')>(
    'app/lib/accounting-actions.ts',
    actor,
  );

async function member(balance = 100) {
  const id = randomUUID();
  await psql(`INSERT INTO users (id, balance, role) VALUES ('${id}', ${balance}, 'Qnekt');`);
  return id;
}

const balanceOf = (id: string) => psql(`SELECT balance FROM users WHERE id = '${id}'`);
const auditFor = (id: string) =>
  psql(`SELECT type, value, admin_id FROM logs WHERE user_id = '${id}' ORDER BY type, value`);
const buy = (id: string) => loadStreckAction(async () => ({ user: { id } }), database);

test('ordinary adjustments write once; concurrent retries and purchases preserve both changes', async () => {
  const id = await member();
  const { updateBalance, reads } = actions(admin);
  assert.equal((await updateBalance(id, '+25', randomUUID())).ok, true);
  assert.equal(reads(), 1);
  const operationId = randomUUID();
  const purchaseId = randomUUID();
  const [first, retry] = await Promise.all([
    updateBalance(id, '-10', operationId),
    updateBalance(id, '-10', operationId),
    buy(id)(1, purchaseId),
  ]);
  assert.equal(first.ok, true);
  assert.equal(retry.ok, true);
  assert.equal(await balanceOf(id), '95');
  assert.equal(await auditFor(id), `balance_change|-10|${admin}\nbalance_change|25|${admin}`);
  assert.equal((await updateBalance(id, '7', operationId)).ok, false);
  assert.equal(await balanceOf(id), '95');
});

test('concurrent refunds credit once, preserve the purchase ID, and make a delayed charge retry harmless', async () => {
  const id = await member();
  const purchaseId = randomUUID();
  const purchase = buy(id);
  await purchase(1, purchaseId);
  const { refundStreck } = actions(admin);
  const other = await member();
  assert.equal((await refundStreck(purchaseId, other)).ok, false);
  const results = await Promise.all([refundStreck(purchaseId, id), refundStreck(purchaseId, id)]);
  assert.ok(results.every(({ ok }) => ok));
  assert.equal(await balanceOf(id), '100');
  assert.equal(await balanceOf(other), '100');
  assert.equal(await auditFor(id), `streck_refund|20|${admin}`);
  assert.equal(
    await psql(`SELECT amount, num_streck FROM streck WHERE id = '${purchaseId}'`),
    '0|0',
  );
  await assert.rejects(purchase(1, purchaseId), /not recorded/);
  assert.equal(await balanceOf(id), '100');
});

test('a failed audit or balance write rolls back all accounting changes', async () => {
  const id = await member();
  const { updateBalance, refundStreck } = actions(admin);
  const failedAdjustment = await updateBalance(id, '99', randomUUID());
  assert.ok(!failedAdjustment.ok);
  assert.equal(failedAdjustment.message, 'Saldot kunde inte justeras. Försök igen.');
  assert.equal((await updateBalance(id, '2147483647', randomUUID())).ok, false);
  const purchaseId = randomUUID();
  await psql(`INSERT INTO streck VALUES ('${purchaseId}', '${id}', 99, 1);`);
  const failedRefund = await refundStreck(purchaseId, id);
  assert.ok(!failedRefund.ok);
  assert.equal(failedRefund.message, 'Köpet kunde inte återbetalas. Försök igen.');
  assert.equal(
    await psql(`SELECT amount, num_streck FROM streck WHERE id = '${purchaseId}'`),
    '99|1',
  );
  assert.equal(await balanceOf(id), '100');
  assert.equal(await auditFor(id), '');
});

test('accounting actions authorize the current database actor and reject malformed amounts up front', async () => {
  const id = await member();
  const purchaseId = randomUUID();
  await buy(id)(1, purchaseId);
  const signedOut = actions(null);
  const nonAdmin = actions(id);
  const administrator = actions(admin);
  assert.equal((await signedOut.refundStreck(purchaseId, id)).ok, false);
  assert.equal(signedOut.reads(), 0);
  assert.equal((await nonAdmin.updateBalance(id, '10', randomUUID())).ok, false);
  assert.equal((await nonAdmin.refundStreck(purchaseId, id)).ok, false);
  for (const amount of ['', '2.5', 'Infinity', '0', '2147483648']) {
    assert.equal((await administrator.updateBalance(id, amount, randomUUID())).ok, false);
  }
  assert.equal(administrator.reads(), 0);
  assert.equal(await balanceOf(id), '80');
  assert.equal(await auditFor(id), '');
});

test('removing admin access blocks accounting changes and receipt retries for a signed-in user', async () => {
  const localAdmin = await member();
  await psql(`UPDATE users SET is_admin = true WHERE id = '${localAdmin}';`);
  const id = await member();
  const adjustmentId = randomUUID();
  const purchaseId = randomUUID();
  await buy(id)(1, purchaseId);
  const signedInAccounting = actions(localAdmin);
  assert.equal((await signedInAccounting.updateBalance(id, '25', adjustmentId)).ok, true);
  assert.equal((await signedInAccounting.refundStreck(purchaseId, id)).ok, true);

  const unrefundedId = randomUUID();
  await buy(id)(1, unrefundedId);
  await psql(`UPDATE users SET is_admin = false WHERE id = '${localAdmin}';`);
  assert.equal((await signedInAccounting.updateBalance(id, '25', adjustmentId)).ok, false);
  assert.equal((await signedInAccounting.setBalance(id, '200', 105, randomUUID())).ok, false);
  assert.equal((await signedInAccounting.refundStreck(purchaseId, id)).ok, false);
  assert.equal((await signedInAccounting.refundStreck(unrefundedId, id)).ok, false);
  assert.equal(await balanceOf(id), '105');
  assert.equal(
    await auditFor(id),
    `balance_change|25|${localAdmin}\nstreck_refund|20|${localAdmin}`,
  );

  await psql(`UPDATE users SET is_admin = true WHERE id = '${localAdmin}';`);
  assert.equal((await signedInAccounting.refundStreck(unrefundedId, id)).ok, true);
  assert.equal(await balanceOf(id), '125');
});

test('creating a user still writes the starting balance and boolean admin flag', async () => {
  const { createUser } = loadActions<typeof import('../../app/lib/actions')>(
    'app/lib/actions.ts',
    admin,
  );
  const form = new FormData();
  for (const [field, value] of Object.entries({
    name: 'New administrator',
    email: 'new-admin@example.test',
    password: 'fixture-password',
    balance: '80',
    role: 'Qnekt',
    isAdmin: 'true',
    nickname: '',
    title: '',
  })) {
    form.set(field, value);
  }

  // Simulate permission changing after the auth check but before the insert.
  await psql(`UPDATE users SET is_admin = false WHERE id = '${admin}';`);
  try {
    assert.match((await createUser({}, form)).message ?? '', /behörighet/);
    assert.equal(
      await psql("SELECT count(*) FROM users WHERE email = 'new-admin@example.test'"),
      '0',
    );
  } finally {
    await psql(`UPDATE users SET is_admin = true WHERE id = '${admin}';`);
  }
  await assert.rejects(createUser({}, form), /redirect:\/dashboard\/admin\/users/);
  assert.equal(
    await psql("SELECT balance, is_admin FROM users WHERE email = 'new-admin@example.test'"),
    '80|t',
  );
});

test('a saved user profile cannot apply the old balance from a stale browser tab', async () => {
  const id = await member();
  const form = new FormData();
  for (const [field, value] of Object.entries({
    name: 'Updated member',
    email: 'member@example.test',
    balance: '100',
    password: '',
    role: 'Qnekt',
    isAdmin: 'false',
    nickname: '',
    title: '',
    priority: '10',
    food_pref: '',
  }))
    form.set(field, value);

  await buy(id)(1, randomUUID());
  const { updateUser, reads } = loadActions<typeof import('../../app/lib/actions')>(
    'app/lib/actions.ts',
    admin,
  );
  await psql(`UPDATE users SET is_admin = false WHERE id = '${admin}';`);
  try {
    assert.match((await updateUser(id, {}, form)).message ?? '', /behörighet/);
    assert.equal(await psql(`SELECT name IS NULL FROM users WHERE id = '${id}'`), 't');
  } finally {
    await psql(`UPDATE users SET is_admin = true WHERE id = '${admin}';`);
  }
  assert.equal(reads(), 1);
  await assert.rejects(updateUser(id, {}, form), /redirect:\/dashboard\/admin\/users/);
  assert.equal(
    await psql(`SELECT name, balance FROM users WHERE id = '${id}'`),
    'Updated member|80',
  );
  assert.equal(await auditFor(id), '');
  assert.equal(reads(), 2);
});

test('the legacy balance and removal exports use the authorized atomic writes', async () => {
  const id = await member();
  const purchaseId = randomUUID();
  await buy(id)(1, purchaseId);
  const legacy = loadActions<typeof import('../../app/lib/actions')>('app/lib/actions.ts', admin);
  const nonAdmin = loadActions<typeof import('../../app/lib/actions')>('app/lib/actions.ts', id);

  await assert.rejects(nonAdmin.updateBalance(id, admin, '10'), /behörighet/);
  await assert.rejects(nonAdmin.removeStreck(purchaseId, id), /behörighet/);
  assert.equal(await legacy.updateBalance(id, id, '15'), undefined);
  assert.equal(await legacy.removeStreck(purchaseId, id), undefined);
  await legacy.removeStreck(purchaseId, id);

  assert.equal(await balanceOf(id), '115');
  assert.equal(await auditFor(id), `balance_change|15|${admin}\nstreck_refund|20|${admin}`);
});

test('setting an exact balance keeps its audit entry and rejects a stale starting balance', async () => {
  const id = await member();
  const administrator = actions(admin);
  const setId = randomUUID();

  assert.equal((await actions(id).setBalance(id, '150', 100, randomUUID())).ok, false);
  assert.equal((await administrator.setBalance(id, '150', 100, setId)).ok, true);
  await buy(id)(1, randomUUID());
  assert.equal((await administrator.setBalance(id, '150', 100, setId)).ok, true);
  assert.equal((await administrator.setBalance(id, '200', 150, randomUUID())).ok, false);
  assert.equal(await balanceOf(id), '130');

  assert.equal((await administrator.setBalance(id, '200', 130, randomUUID())).ok, true);
  assert.equal(await balanceOf(id), '200');
  assert.equal(await auditFor(id), `balance_set|50|${admin}\nbalance_set|70|${admin}`);
});
