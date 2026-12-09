import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

import * as drizzle from 'drizzle-orm';
import * as pgCore from 'drizzle-orm/pg-core';
import * as utils from '../app/lib/utils.ts';
import * as schema from '../app/lib/db-schema.ts';
import { drizzleReads } from './drizzle-database.ts';

const compiled = ts.transpileModule(readFileSync('app/lib/data.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const publicFields = [
  'name',
  'image_nice_url',
  'image_chaotic_url',
  'role',
  'likes',
  'dislikes',
  'nickname',
  'title',
  'priority',
];

async function members(rows: Record<string, unknown>[], role = 'Marskalk') {
  const exports = {} as typeof import('../app/lib/data');
  const queries: { statement: string; values: unknown[] }[] = [];
  const db = drizzleReads(async (statement, values) => {
    queries.push({ statement, values });
    const selection = statement.match(/SELECT([\s\S]*?)FROM "users"/i)?.[1];
    assert.ok(selection);
    const fields = selection.split(',').map((field) => field.trim().replaceAll('"', ''));
    return {
      rows: rows.map((row) => Object.fromEntries(fields.map((field) => [field, row[field]]))),
    };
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
  vm.runInNewContext(compiled, {
    exports,
    require(name: string) {
      assert.ok(name in dependencies, name);
      return dependencies[name];
    },
  });
  return { result: await exports.fetchMembersByRole(role), queries };
}

test('public member data cannot serialize private user columns', async () => {
  const publicMember = Object.fromEntries(
    publicFields.map((field) => [field, field === 'priority' ? 3 : `${field}-fixture`]),
  );
  const row = {
    ...publicMember,
    id: 'private-id',
    email: 'private@example.test',
    password: 'private-hash',
    balance: 123,
    is_admin: true,
    food_pref: 'private preference',
    future_private_column: 'private',
  };
  const before = JSON.stringify(row);
  const { result, queries } = await members([row]);
  assert.deepEqual(Object.keys(result[0]).sort(), [...publicFields].sort());
  assert.deepEqual(JSON.parse(JSON.stringify(result)), [publicMember]);
  assert.equal(JSON.stringify(row), before);
  const projection = queries[0].statement.match(/SELECT([\s\S]*?)FROM "users"/i)?.[1];
  assert.ok(projection);
  assert.deepEqual(
    projection
      .split(',')
      .map((field) => field.trim().replaceAll('"', ''))
      .sort(),
    [...publicFields].sort(),
  );
});

test('member role remains bound and ordering remains by priority', async () => {
  const role = "Marskalk' OR true --";
  const { queries } = await members([], role);
  assert.equal(queries[0].values[0], role);
  assert.ok(!queries[0].statement.includes(role));
  assert.match(queries[0].statement, /ORDER BY "users"\."priority" ASC/i);
});

test('empty member groups and optional public fields retain their data shape', async () => {
  const empty = await members([]);
  assert.equal(empty.result.length, 0);
  const row = Object.fromEntries(publicFields.map((field) => [field, null]));
  const { result } = await members([row]);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), [row]);
});
