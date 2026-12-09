import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import vm from 'node:vm';
import * as effect from 'effect';
import * as drizzle from 'drizzle-orm';
import { drizzleExecutor } from '../drizzle-database.ts';
import ts from 'typescript';
import { postgresFixture } from './postgres.ts';

const source = ts.transpileModule(readFileSync('app/lib/leaderboards.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function readLeaderboards(
  run: (statement: string, values: string[]) => Promise<{ rows: unknown[] }>,
) {
  const exports = {} as typeof import('../../app/lib/leaderboards');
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
  return (now: Date) => effect.Effect.runPromise(exports.loadLeaderboards(now));
}

const { psql, query } = postgresFixture(`
  CREATE TABLE users (id uuid PRIMARY KEY, nickname varchar(255), role varchar(255));
  CREATE TABLE streck (user_id uuid NOT NULL, time date, num_streck integer);
`);

let reads = 0;
const leaderboards = readLeaderboards(async (statement, values) => {
  reads++;
  const row = await query(`SELECT row_to_json(scores) FROM (${statement}) AS scores`, values);
  return { rows: row ? [JSON.parse(row)] : [] };
});

const memberId = (id: number) => `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`;
const now = new Date('2026-07-14T12:00:00Z');

beforeEach(() => psql('TRUNCATE users, streck;'));

test('one query preserves totals, eligible roles, year limits and the existing cutoff on date rows', async () => {
  await psql(`
    INSERT INTO users VALUES
      ('${memberId(1)}', 'Member One', 'Marskalk'),
      ('${memberId(2)}', 'Member Two', 'WraQ'),
      ('${memberId(3)}', NULL, 'Qnekt'),
      ('${memberId(4)}', 'Excluded', 'Killing');
    INSERT INTO streck VALUES
      ('${memberId(1)}', '2025-12-31', 9),
      ('${memberId(1)}', '2026-01-01', 2),
      ('${memberId(1)}', '2026-07-13', 4),
      ('${memberId(1)}', '2026-07-14', 6),
      ('${memberId(1)}', NULL, 5),
      ('${memberId(2)}', '2026-07-14', 7),
      ('${memberId(2)}', '2027-01-01', 8),
      ('${memberId(3)}', '2026-07-14', 3),
      ('${memberId(4)}', '2026-07-14', 100),
      ('${memberId(5)}', '2026-07-14', 50);
  `);

  const before = reads;
  const data = await leaderboards(now);
  assert.equal(reads - before, 1);
  assert.equal(data.year, 2026);
  assert.equal(data.allTimeTotal, '194');
  assert.equal(data.yearTotal, '172');
  const average = await psql(
    "SELECT ROUND(194::numeric / (CURRENT_DATE - DATE '2025-05-22' + 1), 2)::float;",
  );
  assert.equal(data.averagePerDay, Number(average));
  assert.deepEqual(
    Array.from(data.allTime, ({ streckCount }) => streckCount),
    ['26', '15', '3'],
  );
  assert.deepEqual(
    Array.from(data.thisYear, ({ streckCount }) => streckCount),
    ['12', '7', '3'],
  );
  assert.deepEqual(
    Array.from(data.recent, ({ streckCount }) => streckCount),
    ['15', '6', '3'],
  );
  assert.deepEqual(data.allTime[2], {
    id: memberId(3),
    nickname: null,
    role: 'Qnekt',
    streckCount: '3',
  });
});

test('the first two lists cap at ten with stable ties, and the recent list stays uncapped', async () => {
  const ids = Array.from({ length: 12 }, (_, index) => memberId(index + 1));
  await psql(`
    INSERT INTO users VALUES ${[...ids]
      .reverse()
      .map((id) => `('${id}', 'Fixture', 'Qnekt')`)
      .join(',')};
    INSERT INTO streck SELECT id, '2026-07-14', 1 FROM users;
  `);
  const data = await leaderboards(now);
  assert.deepEqual(
    Array.from(data.allTime, ({ id }) => id),
    ids.slice(0, 10),
  );
  assert.deepEqual(
    Array.from(data.thisYear, ({ id }) => id),
    ids.slice(0, 10),
  );
  assert.deepEqual(
    Array.from(data.recent, ({ id }) => id),
    ids,
  );
});

test('an empty ledger gives three empty lists and zero totals', async () => {
  const data = await leaderboards(now);
  assert.deepEqual(Array.from(data.allTime), []);
  assert.deepEqual(Array.from(data.thisYear), []);
  assert.deepEqual(Array.from(data.recent), []);
  assert.equal(data.allTimeTotal, '0');
  assert.equal(data.yearTotal, '0');
  assert.equal(data.averagePerDay, 0);
});

test('database and invalid payload failures retain typed causes', async () => {
  const cause = new Error('Fixture database unavailable');
  await assert.rejects(
    readLeaderboards(async () => {
      throw cause;
    })(now),
    (error) => {
      assert.ok(error instanceof Error && '_tag' in error);
      assert.equal(error._tag, 'LeaderboardReadError');
      assert.equal(error.cause, cause);
      return true;
    },
  );
  await assert.rejects(readLeaderboards(async () => ({ rows: [] }))(now), (error) => {
    assert.ok(error instanceof Error && '_tag' in error);
    assert.equal(error._tag, 'LeaderboardReadError');
    assert.ok(error.cause instanceof Error && '_tag' in error.cause);
    assert.equal(error.cause._tag, 'SchemaError');
    return true;
  });
});
