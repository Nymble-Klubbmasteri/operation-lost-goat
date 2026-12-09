import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import * as drizzle from 'drizzle-orm';
import * as pgCore from 'drizzle-orm/pg-core';
import * as utils from '../../app/lib/utils.ts';
import ts from 'typescript';
import * as schema from '../../app/lib/db-schema.ts';
import { drizzleReads } from '../drizzle-database.ts';
import { postgresFixture } from './postgres.ts';

const { query } = postgresFixture(`
  CREATE TABLE users (
    id uuid PRIMARY KEY, name text NOT NULL, email text NOT NULL, balance integer NOT NULL,
    role text, nickname text, image_nice_url text, image_chaotic_url text
  );
  INSERT INTO users (id, name, email, balance, role)
  SELECT ('00000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
    'Same Name', i || '@example.test', 0, 'Marskalk'
  FROM generate_series(8, 1, -1) AS i;
  INSERT INTO users (id, name, email, balance, role, nickname) VALUES
    ('00000000-0000-4000-8000-000000000009', 'Same Name', '9@example.test', 0, 'Killing', 'ex-Marskalk');
`);

const data = {} as typeof import('../../app/lib/data');
const db = drizzleReads(async (statement, values) => {
  const result = await query(
    `SELECT row_to_json(row) FROM (${statement}) AS row`,
    values as Parameters<typeof query>[1],
  );
  return { rows: result ? result.split('\n').map((line) => JSON.parse(line)) : [] };
});
const dependencies: Record<string, unknown> = {
  'next/cache': { unstable_noStore() {} },
  'drizzle-orm': drizzle,
  'drizzle-orm/pg-core': pgCore,
  './utils': utils,
  './db': db,
  './db-schema': schema,
  './report-unexpected-error': { reportUnexpectedError: assert.fail },
};
vm.runInNewContext(
  ts.transpileModule(readFileSync('app/lib/data.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  {
    exports: data,
    require(name: string) {
      assert.ok(name in dependencies, name);
      return dependencies[name];
    },
  },
);

const ids = Array.from({ length: 9 }, (_, i) => `00000000-0000-4000-8000-00000000000${i + 1}`);

test('admin pagination includes role and nickname matches across sorts and orders ties by ID', async () => {
  assert.equal(await data.fetchUsersPages('Marskalk'), 2);
  for (const sort of ['name', 'balance'] as const) {
    const first = await data.fetchFilteredUsers('Marskalk', 1, sort);
    const second = await data.fetchFilteredUsers('Marskalk', 2, sort);
    assert.deepEqual(
      Array.from(first, (user) => user.id),
      ids.slice(0, 7),
    );
    assert.deepEqual(
      Array.from(second, (user) => user.id),
      ids.slice(7),
    );
  }
});

test('Listan pagination counts the role matches returned to the user', async () => {
  assert.equal(await data.fetchStreckUsersPages('Marskalk'), 2);
  const first = await data.fetchStreckFilteredUsers('Marskalk', 1);
  const second = await data.fetchStreckFilteredUsers('Marskalk', 2);
  assert.deepEqual(
    Array.from(first, (user) => user.id),
    ids.slice(0, 7),
  );
  assert.deepEqual(
    Array.from(second, (user) => user.id),
    ids.slice(7, 8),
  );
});
