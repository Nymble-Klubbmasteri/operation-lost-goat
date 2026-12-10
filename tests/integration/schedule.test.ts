import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import * as effect from 'effect';
import * as drizzle from 'drizzle-orm';
import { drizzleReads } from '../drizzle-database.ts';
import ts from 'typescript';
import * as utils from '../../app/lib/utils.ts';
import * as schema from '../../app/lib/db-schema.ts';
import type { ScheduleView } from '../../app/lib/schedule';
import { postgresFixture } from './postgres.ts';

function compile(path: string) {
  return ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

const calendarDate = {};
vm.runInNewContext(compile('app/lib/calendar-date.ts'), {
  exports: calendarDate,
  require: () => effect,
});
const source = compile('app/lib/schedule.ts');

function readSchedule(run: (statement: string, values: string[]) => Promise<{ rows: unknown[] }>) {
  const exports = {} as typeof import('../../app/lib/schedule');
  vm.runInNewContext(source, {
    exports,
    require(name: string) {
      if (name === './db') return drizzleReads(run);
      if (name === './db-schema') return schema;
      if (name === 'drizzle-orm') return drizzle;
      if (name === 'next/cache') return { unstable_noStore() {} };
      if (name === 'effect') return effect;
      if (name === './calendar-date') return calendarDate;
      if (name === './utils') return utils;
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  return (userId: string, view: ScheduleView, now: Date) =>
    effect.Effect.runPromise(exports.loadSchedule(userId, view, now));
}

const member = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';
const shiftId = (id: number) => `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`;
const { query } = postgresFixture(`
  CREATE TABLE events (
    id uuid PRIMARY KEY, name varchar(255) NOT NULL, date date,
    type integer, start_work_time varchar(255), workers uuid[], reserves uuid[]
  );
  INSERT INTO events VALUES
    ('${shiftId(10)}', 'Summer yesterday', '2026-07-14', 4, '18:00', ARRAY['${member}']::uuid[], NULL),
    ('${shiftId(11)}', 'Summer today', '2026-07-15', 4, '18:00', ARRAY['${member}']::uuid[], NULL),
    ('${shiftId(13)}', 'Summer tomorrow B', '2026-07-16', 1, '19:00', ARRAY['${member}']::uuid[], NULL),
    ('${shiftId(12)}', 'Summer tomorrow A', '2026-07-16', 1, '18:00', ARRAY['${member}']::uuid[], NULL),
    ('${shiftId(14)}', 'Other member', '2026-07-16', 4, '18:00', ARRAY['${other}']::uuid[], NULL),
    ('${shiftId(15)}', 'Reserve only', '2026-07-16', 4, '18:00', NULL, ARRAY['${member}']::uuid[]),
    ('${shiftId(16)}', 'Undated', NULL, NULL, NULL, ARRAY['${member}']::uuid[], NULL),
    ('${shiftId(17)}', 'Winter yesterday', '2026-12-05', 4, '18:00', ARRAY['${member}']::uuid[], NULL),
    ('${shiftId(18)}', 'Winter today', '2026-12-06', 4, '18:00', ARRAY['${member}']::uuid[], NULL);
`);

let reads = 0;
const schedule = readSchedule(async (statement, values) => {
  reads++;
  const result = await query(`SELECT row_to_json(shift) FROM (${statement}) AS shift`, values);
  return { rows: result ? result.split('\n').map((line) => JSON.parse(line)) : [] };
});

test('one default read returns only the member’s upcoming shifts, including today in Stockholm', async () => {
  const before = reads;
  const summer = await schedule(member, 'upcoming', new Date('2026-07-14T22:30:00Z'));
  assert.equal(reads - before, 1);
  assert.deepEqual(
    Array.from(summer, ({ id }) => id),
    [18, 17, 12, 13, 11].map(shiftId),
  );
  assert.deepEqual(summer[4], {
    id: shiftId(11),
    name: 'Summer today',
    date: '2026-07-15',
    type: 4,
    start_work_time: '18:00',
  });
  const winter = await schedule(member, 'upcoming', new Date('2026-12-05T23:30:00Z'));
  assert.deepEqual(
    Array.from(winter, ({ id }) => id),
    [shiftId(18)],
  );
});

test('requesting history keeps upcoming shifts and includes only the signed-in member’s past shifts', async () => {
  const now = new Date('2026-07-14T22:30:00Z');
  const all = await schedule(member, 'all', now);
  assert.deepEqual(
    Array.from(all, ({ id }) => id),
    [16, 18, 17, 12, 13, 11, 10].map(shiftId),
  );
  assert.equal(all[0]?.date, null);
  assert.deepEqual(
    Array.from(await schedule(other, 'all', now), ({ id }) => id),
    [shiftId(14)],
  );
  assert.deepEqual(Array.from(await schedule(shiftId(999), 'all', now)), []);
});

test('invalid schedule rows and query failures keep a typed cause', async () => {
  const now = new Date('2026-07-14T22:30:00Z');
  const cause = new Error('Fixture database unavailable');
  await assert.rejects(
    readSchedule(async () => {
      throw cause;
    })(member, 'upcoming', now),
    (error) => {
      assert.ok(error instanceof Error && '_tag' in error);
      assert.equal(error._tag, 'ScheduleReadError');
      assert.equal(error.cause, cause);
      return true;
    },
  );
  await assert.rejects(
    readSchedule(async () => ({
      rows: [
        {
          id: shiftId(11),
          name: 'Invalid date',
          date: 'not-a-date',
          type: 4,
          start_work_time: null,
        },
      ],
    }))(member, 'upcoming', now),
    (error) => {
      assert.ok(error instanceof Error && '_tag' in error);
      assert.equal(error._tag, 'ScheduleReadError');
      assert.ok(error.cause instanceof Error && '_tag' in error.cause);
      assert.equal(error.cause._tag, 'SchemaError');
      return true;
    },
  );
});
