import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import vm from 'node:vm';
import * as effect from 'effect';
import ts from 'typescript';
import { postgresFixture } from './postgres.ts';

const requirePostgres = createRequire(import.meta.resolve('@vercel/postgres'));
const parseDate = requirePostgres('@neondatabase/serverless').types.getTypeParser(1082);
const source = ts.transpileModule(readFileSync('app/lib/paid-event-export.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function readPaidEvents(
  sql: (parts: TemplateStringsArray, ...values: string[]) => Promise<{ rows: unknown[] }>,
) {
  const exports = {} as typeof import('../../app/lib/paid-event-export');
  vm.runInNewContext(source, {
    exports,
    require(name: string) {
      if (name === '@vercel/postgres') return { sql };
      if (name === 'next/cache') return { unstable_noStore() {} };
      if (name === 'effect') return effect;
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  return (from: string, to: string) =>
    effect.Effect.runPromise(exports.loadPaidEventExport(from, to));
}

const id = (num: number) => `00000000-0000-4000-8000-${String(num).padStart(12, '0')}`;
const { query } = postgresFixture(`
  CREATE TABLE events (
    id uuid PRIMARY KEY, name varchar(255) NOT NULL, date date, type integer, workers uuid[],
    start_work_time varchar(255), end_work_time varchar(255), payment integer NOT NULL, notes text
  );
  CREATE TABLE users (id uuid PRIMARY KEY, name varchar(255) NOT NULL);
  CREATE TABLE time_reports (
    event_id uuid NOT NULL REFERENCES events(id), user_id uuid NOT NULL REFERENCES users(id),
    start_time char(5), end_time char(5)
  );
  INSERT INTO users VALUES ('${id(1)}', 'Ada'), ('${id(2)}', 'Berit');
  INSERT INTO events VALUES
    ('${id(14)}', 'No roster', '2026-11-30', 4, NULL, NULL, NULL, 200, NULL),
    ('${id(13)}', 'Empty roster', '2026-11-30', 3, '{}'::uuid[], NULL, '23:00', 150, NULL),
    ('${id(12)}', 'Unpaid', '2026-11-10', 1, '{}', NULL, NULL, 0, NULL),
    ('${id(11)}', 'Start of range', '2026-11-01', 3,
      ARRAY['${id(2)}', '${id(99)}', '${id(1)}', '${id(2)}']::uuid[],
      '18:00', '22:00', 300, 'Internal notes'),
    ('${id(10)}', 'Outside range', '2026-10-31', 4, ARRAY['${id(1)}']::uuid[], NULL, NULL, 100, NULL),
    ('${id(15)}', 'After range', '2026-12-01', 3, '{}', NULL, NULL, 100, NULL);
  INSERT INTO time_reports VALUES
    ('${id(11)}', '${id(2)}', '19:00', '22:15'),
    ('${id(11)}', '${id(2)}', '18:30', NULL),
    ('${id(10)}', '${id(1)}', '17:00', '22:00'),
    ('${id(13)}', '${id(1)}', '17:00', '22:00');
`);

test('one query exports paid events, retaining the JSON shape and roster ordering', async () => {
  let reads = 0;
  const load = readPaidEvents(async (parts, ...values) => {
    reads++;
    const statement = parts.reduce(
      (sql, part, index) => sql + (index ? `$${index}` : '') + part,
      '',
    );
    const result = await query(`SELECT row_to_json(event) FROM (${statement}) AS event`, values);
    const rows = result ? result.split('\n').map((line) => JSON.parse(line)) : [];
    for (const row of rows) row.date = parseDate(row.date);
    return { rows };
  });
  const events = await load('2026-11-01', '2026-11-30');
  const berit = { name: 'Berit', time_report: { start_time: '18:30', end_time: null } };
  assert.equal(reads, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(events)), [
    {
      id: id(11),
      name: 'Start of range',
      date: new Date(2026, 10, 1).toISOString(),
      type: 3,
      workers: [berit, null, { name: 'Ada', time_report: null }, berit],
      start_work_time: '18:00',
      end_work_time: '22:00',
      payment: 300,
    },
    {
      id: id(13),
      name: 'Empty roster',
      date: new Date(2026, 10, 30).toISOString(),
      type: 3,
      workers: [],
      start_work_time: null,
      end_work_time: '23:00',
      payment: 150,
    },
    {
      id: id(14),
      name: 'No roster',
      date: new Date(2026, 10, 30).toISOString(),
      type: 4,
      workers: [],
      start_work_time: null,
      end_work_time: null,
      payment: 200,
    },
  ]);
  assert.deepEqual(await load('2026-11-20', '2026-11-20'), []);
});

test('database and decoding failures preserve their cause for the route', async () => {
  const databaseError = new Error('Fixture database unavailable');
  const load = readPaidEvents(async () => {
    throw databaseError;
  });
  await assert.rejects(load('2026-11-01', '2026-11-30'), (error) => {
    assert.ok(error instanceof Error && '_tag' in error);
    assert.equal(error._tag, 'PaidEventsReadError');
    assert.equal(error.cause, databaseError);
    return true;
  });
  const loadInvalidRows = readPaidEvents(async () => ({ rows: [{}] }));
  await assert.rejects(loadInvalidRows('2026-11-01', '2026-11-30'), (error) => {
    assert.ok(error instanceof Error && '_tag' in error);
    assert.equal(error._tag, 'PaidEventsReadError');
    assert.ok(error.cause instanceof Error && '_tag' in error.cause);
    assert.equal(error.cause._tag, 'SchemaError');
    return true;
  });
});
