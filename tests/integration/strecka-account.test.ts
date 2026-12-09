import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import vm from 'node:vm';
import * as effect from 'effect';
import * as drizzle from 'drizzle-orm';
import { drizzleExecutor } from '../drizzle-database.ts';
import ts from 'typescript';
import { postgresFixture } from './postgres.ts';

const source = ts.transpileModule(readFileSync('app/lib/strecka-account.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function readAccount(run: (statement: string, values: string[]) => Promise<{ rows: unknown[] }>) {
  const exports = {} as typeof import('../../app/lib/strecka-account');
  vm.runInNewContext(source, {
    exports,
    require(name: string) {
      if (name === './db') return drizzleExecutor(run);
      if (name === 'drizzle-orm') return drizzle;
      if (name === 'next/cache') return { unstable_noStore() {} };
      if (name === 'effect') return effect;
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  return (id: string) => effect.Effect.runPromise(exports.loadStreckaAccount(id));
}

const memberId = '00000000-0000-4000-8000-000000000001';
const otherId = '00000000-0000-4000-8000-000000000002';
const { psql, query } = postgresFixture(`
  CREATE TABLE users (id uuid PRIMARY KEY, balance integer, role varchar(255));
  CREATE TABLE settings (key text PRIMARY KEY, value text NOT NULL);
  CREATE TABLE streck (user_id uuid NOT NULL, num_streck integer);
  INSERT INTO users VALUES ('${memberId}', 100, 'Marskalk'), ('${otherId}', 200, 'WraQ');
  INSERT INTO streck VALUES ('${otherId}', 90);
`);

beforeEach(() =>
  psql(`
  UPDATE users SET role = 'Marskalk', balance = 100 WHERE id = '${memberId}';
  DELETE FROM streck WHERE user_id = '${memberId}';
  TRUNCATE settings;
  INSERT INTO settings VALUES ('swish_number', '0700000000'), ('skold_kod', 'Shield fixture'), ('flipper_kod', 'Flipper fixture');
`),
);

let rowsFromDatabase: unknown[];
let reads = 0;
const account = readAccount(async (statement, values) => {
  reads++;
  const row = await query(
    `SELECT row_to_json(strecka_account) FROM (${statement}) AS strecka_account`,
    values,
  );
  rowsFromDatabase = row ? [JSON.parse(row)] : [];
  return { rows: rowsFromDatabase };
});

test('one read shows the account balance with zero purchases or with its own ledger total', async () => {
  const before = reads;
  const first = await account(memberId);
  assert.equal(reads - before, 1);
  assert.deepEqual(first, {
    balance: 100,
    streckCount: '0',
    swishNumber: '0700000000',
    showSkold: true,
    skoldCode: 'Shield fixture',
    showFlipper: true,
    flipperCode: 'Flipper fixture',
  });

  await psql(`UPDATE users SET balance = -35 WHERE id = '${memberId}';
    INSERT INTO streck VALUES ('${memberId}', 7), ('${memberId}', 1);`);
  const after = await account(memberId);
  assert.equal(after?.balance, -35);
  assert.equal(after?.streckCount, '8');
});

test('the current database role controls which settings and account fields leave PostgreSQL', async () => {
  const expected = [
    { role: 'WraQ', swish: '0700000000', skold: 'Shield fixture', flipper: 'Flipper fixture' },
    { role: 'Qnekt', swish: '0700000000', skold: null, flipper: null },
    { role: 'Killing', swish: null, skold: 'Shield fixture', flipper: null },
  ];
  for (const { role, swish, skold, flipper } of expected) {
    await psql(`UPDATE users SET role = '${role}' WHERE id = '${memberId}'`);
    await account(memberId);
    assert.deepEqual(rowsFromDatabase, [
      {
        balance: swish === null ? null : 100,
        streckCount: swish === null ? null : '0',
        swishNumber: swish,
        showSkold: skold !== null,
        skoldCode: skold,
        showFlipper: flipper !== null,
        flipperCode: flipper,
      },
    ]);
  }
  for (const role of ["'Inaktiv'", "'Utesluten'", "'unknown'", 'NULL']) {
    await psql(`UPDATE users SET role = ${role} WHERE id = '${memberId}'`);
    assert.equal(await account(memberId), null);
    assert.deepEqual(rowsFromDatabase, []);
  }
});

test('missing settings stay distinguishable from restricted settings', async () => {
  await psql('TRUNCATE settings');
  assert.deepEqual(await account(memberId), {
    balance: 100,
    streckCount: '0',
    swishNumber: null,
    showSkold: true,
    skoldCode: null,
    showFlipper: true,
    flipperCode: null,
  });
});

test('schema and database errors remain typed', async () => {
  const cause = new Error('Fixture database unavailable');
  await assert.rejects(
    readAccount(async () => {
      throw cause;
    })(memberId),
    (error) => {
      assert.ok(error instanceof Error && '_tag' in error);
      assert.equal(error._tag, 'StreckaAccountReadError');
      assert.equal(error.cause, cause);
      return true;
    },
  );
  await assert.rejects(readAccount(async () => ({ rows: [{}] }))(memberId), (error) => {
    assert.ok(error instanceof Error && '_tag' in error);
    assert.equal(error._tag, 'StreckaAccountReadError');
    assert.ok(error.cause instanceof Error && '_tag' in error.cause);
    assert.equal(error.cause._tag, 'SchemaError');
    return true;
  });
});
