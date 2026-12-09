import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import * as effect from 'effect';
import * as drizzle from 'drizzle-orm';
import * as pgCore from 'drizzle-orm/pg-core';
import * as utils from '../../app/lib/utils.ts';
import * as schema from '../../app/lib/db-schema.ts';
import ts from 'typescript';
import { drizzleReads } from '../drizzle-database.ts';
import { postgresFixture } from './postgres.ts';

const viewerId = randomUUID();
const workerId = randomUUID();
const missingId = randomUUID();
const eventId = randomUUID();
const { query } = postgresFixture(`
  CREATE TABLE users (id uuid PRIMARY KEY, name varchar(255) NOT NULL, nickname varchar(255));
  CREATE TABLE events (
    id uuid PRIMARY KEY, name varchar(255) NOT NULL, date date, type integer,
    start_work_time varchar(255), start_event_time varchar(255),
    end_work_time varchar(255), end_event_time varchar(255),
    locations varchar(255), responsible uuid, sought_workers integer, notes text,
    workers uuid[], reserves uuid[], payment integer NOT NULL
  );
  INSERT INTO users VALUES ('${viewerId}', 'Alex', NULL), ('${workerId}', 'Bea', 'B');
  INSERT INTO events (id, name, type, workers, reserves, payment) VALUES
    ('${eventId}', 'Fixture Shift', 4,
      ARRAY['${workerId}', NULL, '${missingId}', '${workerId}']::uuid[],
      ARRAY['${viewerId}', '${workerId}']::uuid[], 200);
`);

function load<Exports>(path: string) {
  const exports = {} as Exports;
  vm.runInNewContext(
    ts.transpileModule(readFileSync(path, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    {
      exports,
      require(name: string) {
        if (name === 'effect') return effect;
        if (name === 'drizzle-orm') return drizzle;
        if (name === 'drizzle-orm/pg-core') return pgCore;
        if (name === './utils') return utils;
        if (name === './db-schema') return schema;
        if (name === 'next/cache') return { unstable_noStore() {} };
        if (name === './report-unexpected-error') return { reportUnexpectedError: assert.fail };
        assert.equal(name, './db');
        return drizzleReads(async (statement, values: (string | null | string[])[]) => {
          const result = await query(
            `SELECT row_to_json(row) FROM (${statement.trim().replace(/;$/, '')}) AS row`,
            values.map((value) => (Array.isArray(value) ? '{' + value.join(',') + '}' : value)),
          );
          return { rows: result ? result.split('\n').map((line) => JSON.parse(line)) : [] };
        });
      },
    },
  );
  return exports;
}

const { fetchEventById } = load<typeof import('../../app/lib/data')>('app/lib/data.ts');
const { loadEventRoster } =
  load<typeof import('../../app/lib/event-roster')>('app/lib/event-roster.ts');

test('the event query can guard against a deleted viewer and still supports its existing callers', async () => {
  assert.equal((await fetchEventById(eventId, viewerId))?.name, 'Fixture Shift');
  assert.equal(await fetchEventById(eventId, missingId), undefined);
  assert.equal(await fetchEventById(missingId, viewerId), undefined);
  assert.equal((await fetchEventById(eventId))?.name, 'Fixture Shift');
});

test('the roster query binds UUIDs and returns only names in each original roster order', async () => {
  const event = await fetchEventById(eventId, viewerId);
  assert.ok(event);
  const result = await effect.Effect.runPromise(
    loadEventRoster(event.workers ?? [], event.reserves ?? []),
  );
  const bea = { name: 'Bea', nickname: 'B' };
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    workers: [bea, bea],
    reserves: [{ name: 'Alex', nickname: null }, bea],
  });
});
