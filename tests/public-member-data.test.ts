import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = readFileSync('app/lib/data.ts', 'utf8');
const parsed = ts.createSourceFile('data.ts', source, ts.ScriptTarget.Latest, true);
const declaration = parsed.statements.find(
  (node) => ts.isFunctionDeclaration(node) && node.name?.text === 'fetchMembersByRole',
);
assert.ok(declaration);
const compiled = ts.transpileModule(declaration.getText(parsed), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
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
  vm.runInNewContext(compiled, {
    exports,
    console,
    noStore() {},
    sql: async (parts: TemplateStringsArray, ...values: unknown[]) => {
      queries.push({ statement: parts.join('?'), values });
      return { rows };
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
    admin: 'Yes',
    food_pref: 'private preference',
    future_private_column: 'private',
  };
  const before = JSON.stringify(row);
  const { result, queries } = await members([row]);
  assert.deepEqual(Object.keys(result[0]).sort(), [...publicFields].sort());
  assert.deepEqual(JSON.parse(JSON.stringify(result)), [publicMember]);
  assert.equal(JSON.stringify(row), before);
  const projection = queries[0].statement.match(/SELECT([\s\S]*?)FROM users/i)?.[1];
  assert.ok(projection);
  assert.deepEqual(
    projection
      .split(',')
      .map((field) => field.trim())
      .sort(),
    [...publicFields].sort(),
  );
});

test('member role remains bound and ordering remains by priority', async () => {
  const role = "Marskalk' OR true --";
  const { queries } = await members([], role);
  assert.equal(queries[0].values[0], role);
  assert.ok(!queries[0].statement.includes(role));
  assert.match(queries[0].statement, /ORDER BY priority ASC/);
});

test('empty member groups and optional public fields retain their data shape', async () => {
  const empty = await members([]);
  assert.equal(empty.result.length, 0);
  const row = Object.fromEntries(publicFields.map((field) => [field, null]));
  const { result } = await members([row]);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), [row]);
});
