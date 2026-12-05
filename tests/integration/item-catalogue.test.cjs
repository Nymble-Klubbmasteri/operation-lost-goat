const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { after, before, test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const effect = require('effect');

const container = process.env.CATALOGUE_TEST_CONTAINER;
assert.ok(container, 'Set CATALOGUE_TEST_CONTAINER to a disposable PostgreSQL container');
const schema = `catalogue_test_${randomUUID().replaceAll('-', '')}`;

function psql(statement) {
  const result = spawnSync(
    'docker',
    ['exec', '-i', container, 'psql', '-XAtq', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1'],
    { input: `SET search_path TO ${schema}, public;\n${statement}`, encoding: 'utf8' },
  );
  assert.ifError(result.error);
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout.trim();
}

const compiled = ts.transpileModule(readFileSync('app/lib/item-catalogue.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function loadCatalogue(sql) {
  const exports = {};
  vm.runInNewContext(compiled, {
    exports,
    require(name) {
      if (name === '@vercel/postgres') return { sql };
      if (name === 'next/cache') return { unstable_noStore() {} };
      if (name === 'effect') return effect;
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  return (query) => effect.Effect.runPromise(exports.loadItemCatalogue(new URLSearchParams(query)));
}

let reads = 0;
const catalogue = loadCatalogue(async (parts, ...values) => {
  reads += 1;
  const statement = parts.reduce(
    (query, part, index) => query + (index ? `$${index}` : '') + part,
    '',
  );
  const args = values.map((value) => `'${String(value).replaceAll("'", "''")}'`).join(',');
  const output = psql(`PREPARE catalogue_page AS ${statement}; EXECUTE catalogue_page(${args});`);
  return {
    rows: output.split('\n').map((line) => {
      const [current_page, total_pages, item] = line.split('|');
      return { current_page, total_pages, item: item ? JSON.parse(item) : null };
    }),
  };
});

before(() => {
  psql(`CREATE SCHEMA ${schema};
    CREATE TABLE items (id integer PRIMARY KEY, name varchar NOT NULL, price integer, price_l2 integer, type integer);
    INSERT INTO items VALUES (100, 'Zebra', 30, 25, 0), (101, 'Apple', 6, 5, 1);
    INSERT INTO items SELECT i, 'Soda', 12 + i, CASE WHEN i = 8 THEN NULL ELSE 7 END, 4
    FROM generate_series(1, 10) i;`);
});

after(() => psql(`DROP SCHEMA IF EXISTS ${schema} CASCADE;`));

test('one statement provides stable pages, the matching count, and the original prices', async () => {
  const before = reads;
  const first = await catalogue('query=SoDa&page=1');
  const second = await catalogue('query=SoDa&page=2');
  assert.equal(reads - before, 2);
  assert.equal(first.totalPages, 2);
  assert.equal(second.currentPage, 2);
  assert.deepEqual(
    Array.from(first.items, ({ id }) => id),
    [1, 2, 3, 4, 5, 6, 7],
  );
  assert.deepEqual(
    Array.from(second.items, ({ id }) => id),
    [8, 9, 10],
  );
  assert.deepEqual(second.items[0], { id: 8, name: 'Soda', price: 20, price_l2: null, type: 4 });
  assert.equal((await catalogue('')).items[0].name, 'Zebra');
});

test('invalid, repeated, out-of-range and empty pages have well-defined bounds', async () => {
  for (const page of ['0', '-1', '1.5', 'Infinity', '9007199254740992']) {
    assert.equal((await catalogue(`page=${page}`)).currentPage, 1);
  }
  const repeated = await catalogue('query=soda&query=missing&page=2&page=1');
  assert.deepEqual(
    Array.from(repeated.items, ({ id }) => id),
    [8, 9, 10],
  );
  assert.equal((await catalogue('query=soda&page=100')).currentPage, 2);
  const empty = await catalogue('query=missing&page=100');
  assert.equal(empty.totalPages, 0);
  assert.equal(empty.currentPage, 1);
  assert.equal(empty.items.length, 0);
});

test('database and malformed-page failures retain a typed cause', async () => {
  const cause = new Error('Fixture database failure');
  await assert.rejects(
    loadCatalogue(async () => {
      throw cause;
    })(''),
    (error) => {
      assert.equal(error._tag, 'CatalogueReadError');
      assert.equal(error.cause, cause);
      return true;
    },
  );
  await assert.rejects(loadCatalogue(async () => ({ rows: [] }))(''), (error) => {
    assert.equal(error._tag, 'CatalogueReadError');
    assert.equal(error.cause._tag, 'SchemaError');
    return true;
  });
});
