import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as effect from 'effect';
import * as drizzle from 'drizzle-orm';
import { drizzleExecutor } from '../drizzle-database.ts';

import { postgresFixture } from './postgres.ts';

const compiled = ts.transpileModule(readFileSync('app/lib/item-catalogue.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function loadCatalogue(
  run: (statement: string, values: (string | number)[]) => Promise<{ rows: unknown[] }>,
) {
  const exports = {} as typeof import('../../app/lib/item-catalogue');
  vm.runInNewContext(compiled, {
    exports,
    require(name: string) {
      if (name === './db') return drizzleExecutor(run);
      if (name === 'drizzle-orm') return drizzle;
      if (name === 'next/cache') return { unstable_noStore() {} };
      if (name === 'effect') return effect;
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  return (query: string) =>
    effect.Effect.runPromise(exports.loadItemCatalogue(new URLSearchParams(query)));
}

const { query } = postgresFixture(`
  CREATE TABLE items (id integer PRIMARY KEY, name varchar NOT NULL, price integer, price_l2 integer, type integer);
  INSERT INTO items VALUES (100, 'Zebra', 30, 25, 0), (101, 'Apple', 6, 5, 1);
  INSERT INTO items SELECT i, 'Soda', 12 + i, CASE WHEN i = 8 THEN NULL ELSE 7 END, 4
  FROM generate_series(1, 10) i;
  INSERT INTO items VALUES (102, 'Filter | O''Brien', 30, 25, 0);
`);

let reads = 0;
const catalogue = loadCatalogue(async (statement, values) => {
  reads += 1;
  const output = await query(statement, values);
  return {
    rows: output.split('\n').map((line) => {
      // Only the first two separators delimit columns. The item itself is JSON.
      const fields = /^(\d+)\|(\d+)\|(.*)$/.exec(line);
      assert.ok(fields, `Unexpected catalogue row: ${line}`);
      const [, current_page, total_pages, item] = fields;
      return { current_page, total_pages, item: item ? JSON.parse(item) : null };
    }),
  };
});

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

test('catalogue preserves apostrophes and delimiters in stored item names', async () => {
  const query = new URLSearchParams({ query: "Filter | O'Brien" });
  const result = await catalogue(query.toString());
  assert.deepEqual(
    result.items.map(({ name }) => name),
    ["Filter | O'Brien"],
  );
});

test('database and malformed-page failures retain a typed cause', async () => {
  const cause = new Error('Fixture database failure');
  await assert.rejects(
    loadCatalogue(async () => {
      throw cause;
    })(''),
    (error) => {
      assert.ok(error instanceof Error && '_tag' in error);
      assert.equal(error._tag, 'CatalogueReadError');
      assert.equal(error.cause, cause);
      return true;
    },
  );
  await assert.rejects(loadCatalogue(async () => ({ rows: [] }))(''), (error) => {
    assert.ok(error instanceof Error && '_tag' in error);
    assert.equal(error._tag, 'CatalogueReadError');
    assert.ok(error.cause instanceof Error && '_tag' in error.cause);
    assert.equal(error.cause._tag, 'SchemaError');
    return true;
  });
});
