import assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

import * as drizzle from 'drizzle-orm';
import * as pgCore from 'drizzle-orm/pg-core';
import * as schema from '../../app/lib/db-schema.ts';
import * as utils from '../../app/lib/utils.ts';
import * as calendarDate from '../../app/lib/calendar-date.ts';
import * as effect from 'effect';
import { z } from 'zod';
import { drizzleExecutor, drizzleReads } from '../drizzle-database.ts';
import { postgresFixture } from './postgres.ts';

const adminId = randomUUID();
const memberId = randomUUID();
const revalidated: string[] = [];
const reportedErrors: unknown[] = [];
const reporting = { reportUnexpectedError: (error: unknown) => reportedErrors.push(error) };
let session: { user: { id: string; isAdmin: boolean; role?: string } } | null;
let writes = 0;

function load<Exports>(path: string, imports: Record<string, unknown> = {}) {
  const exports = {} as Exports;
  vm.runInNewContext(
    ts.transpileModule(readFileSync(path, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    {
      exports,
      process: { env: { GCS_BUCKET_NAME: 'fixture' } },
      require(name: string) {
        assert.ok(name in imports, `Unexpected dependency: ${name}`);
        return imports[name];
      },
    },
  );
  return exports;
}

const cache = { revalidatePath: (path: string) => revalidated.push(path) };
const navigation = {
  redirect(path: string) {
    throw new Error(`redirect:${path}`);
  },
};
const auth = { auth: async () => session };
const visibility = load('app/lib/event-visibility.ts');
const database = drizzleReads(async (statement, values: Parameters<typeof query>[1]) => {
  writes += 1;
  if (/^select\b/i.test(statement)) {
    const rows = await query(`SELECT row_to_json(row) FROM (${statement}) AS row`, values);
    return { rows: rows ? rows.split('\n').map((line) => JSON.parse(line)) : [] };
  }
  const id = await query(statement, values);
  return { rows: id ? [{ id }] : [] };
});

const editor = load('app/lib/event-editor.ts', {
  effect,
  './db': database,
  'drizzle-orm': drizzle,
  'drizzle-orm/pg-core': pgCore,
  './db-schema': schema,
  'next/cache': cache,
  'next/navigation': navigation,
  '@/auth': auth,
  './calendar-date': load('app/lib/calendar-date.ts', { effect }),
  './report-unexpected-error': reporting,
  './utils': load('app/lib/utils.ts'),
});

const { createEvent, updateEvent, AddUserToEvent, RemoveUserFromEvent, AdminRemoveUserFromEvent } =
  load<typeof import('../../app/lib/actions')>('app/lib/actions.ts', {
    './db': database,
    'drizzle-orm': drizzle,
    'drizzle-orm/pg-core': pgCore,
    './db-schema': schema,
    'next/cache': cache,
    'next/navigation': navigation,
    '@/auth': auth,
    'next-auth': {},
    zod: { z },
    bcrypt: {},
    sharp: {},
    'node:crypto': crypto,
    './gcs': { getGCSClient: () => ({ bucket() {} }) },
    './event-visibility': visibility,
    './data': {},
    './event-time': {},
    './utils': {},
    './event-editor': editor,
    './accounting-actions': {},
    './report-unexpected-error': reporting,
  });

function eventForm(overrides: Record<string, string> = {}) {
  const form = new FormData();
  for (const [field, value] of Object.entries({
    name: 'Paid overnight event',
    date: '2096-02-29',
    start_work_time: '18:30',
    end_work_time: '02:00',
    start_event_time: '20:00',
    end_event_time: '01:30',
    locations: 'Nymble',
    responsible: memberId,
    type: '3',
    sought_workers: '4',
    payment: '125',
    notes: '',
    ...overrides,
  })) {
    form.set(field, value);
  }
  return form;
}

const { psql, query } = postgresFixture(`
    CREATE TABLE users (id uuid PRIMARY KEY, is_admin boolean NOT NULL);
    CREATE TABLE events (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      name varchar(255) NOT NULL, date date,
      start_work_time varchar(255), end_work_time varchar(255),
      start_event_time varchar(255), end_event_time varchar(255), locations varchar(255),
      responsible uuid REFERENCES users, type integer, sought_workers integer,
      payment integer NOT NULL, notes text, workers uuid[], reserves uuid[]
    );
    INSERT INTO users (id, is_admin) VALUES ('${adminId}', true), ('${memberId}', false);
`);

beforeEach(async () => {
  await psql(`TRUNCATE events; UPDATE users SET is_admin = true WHERE id = '${adminId}';`);
  session = { user: { id: adminId, isAdmin: true } };
  writes = 0;
  revalidated.length = 0;
  reportedErrors.length = 0;
});

test('create and edit persist validated values and preserve existing workers', async () => {
  await assert.rejects(createEvent({}, eventForm()), /redirect:\/dashboard\/admin\/events/);
  const id = await psql('SELECT id FROM events;');
  assert.equal(
    await psql('SELECT date, start_work_time, end_work_time, payment FROM events;'),
    '2096-02-29|18:30|02:00|125',
  );

  await psql(`UPDATE events SET workers = ARRAY['${memberId}'::uuid];`);
  await assert.rejects(
    updateEvent(id, {}, eventForm({ name: 'Public event', type: '1', payment: '125' })),
    /redirect:\/dashboard\/admin\/events/,
  );
  assert.equal(
    await psql('SELECT name, type, payment, workers[1] FROM events;'),
    `Public event|1|0|${memberId}`,
  );
  assert.deepEqual(revalidated, ['/dashboard/admin/events', '/dashboard/admin/events']);
  assert.equal(writes, 2);
});

test('invalid input returns all relevant field errors before writing', async () => {
  const form = eventForm({
    name: ' ',
    date: '2096-02-30',
    start_work_time: '25:01',
    type: '',
    sought_workers: '2.5',
    payment: '',
  });
  form.delete('responsible');
  const result = await createEvent({}, form);
  assert.ok(result.errors);
  assert.deepEqual(Object.keys(result.errors).sort(), [
    'date',
    'name',
    'payment',
    'responsible',
    'sought_workers',
    'start_work_time',
    'type',
  ]);
  assert.equal(writes, 0);
  assert.equal(revalidated.length, 0);
});

test('active database permissions control create and edit even with an old admin session', async () => {
  session = null;
  await assert.rejects(createEvent({}, eventForm()), { message: 'redirect:/dashboard' });
  assert.equal(writes, 0);

  session = { user: { id: adminId, isAdmin: true } };
  await assert.rejects(createEvent({}, eventForm()), /redirect:\/dashboard\/admin\/events/);
  const id = await psql('SELECT id FROM events;');
  await psql(`UPDATE users SET is_admin = false WHERE id = '${adminId}';`);

  for (const result of [
    await createEvent({}, eventForm()),
    await updateEvent(id, {}, eventForm({ name: 'Unsaved name' })),
  ]) {
    assert.match(result.message ?? '', /behörighet/);
  }
  assert.equal(await psql('SELECT name FROM events;'), 'Paid overnight event');
  assert.equal(revalidated.length, 1);
});

test('missing events and database failures return distinct messages without reporting success', async () => {
  const missing = await updateEvent(randomUUID(), {}, eventForm());
  assert.match(missing.message ?? '', /finns kvar/);
  const failing = await createEvent({}, eventForm({ responsible: randomUUID() }));
  assert.equal(failing.message, 'Eventet kunde inte sparas just nu. Försök igen.');
  assert.equal(reportedErrors.length, 1);
  assert.match(String(reportedErrors[0]), /EventWriteFailed/);
  assert.equal(await psql('SELECT COUNT(*) FROM events;'), '0');
  assert.equal(revalidated.length, 0);
});

test('PostgreSQL filters member event pages before counting and paginating', async () => {
  let reads = 0;
  await psql(`
    INSERT INTO events (name, date, type, payment)
    SELECT 'A restricted', '2026-07-15', 3, 0 FROM generate_series(1, 8);
    INSERT INTO events (name, date, type, payment) VALUES
      ('B Public', '2026-07-15', 1, 0),
      ('C public', '2026-07-15', NULL, 0),
      ('Archived public', '2026-07-14', 1, 0);
  `);
  const { loadVisibleEvents } = load<typeof import('../../app/lib/event-list')>(
    'app/lib/event-list.ts',
    {
      effect,
      './calendar-date': calendarDate,
      './utils': utils,
      'next/cache': { unstable_noStore() {} },
      './event-visibility': visibility,
      'drizzle-orm': drizzle,
      './db': drizzleExecutor(async (statement, values: Parameters<typeof query>[1]) => {
        reads++;
        const rows = await query(
          `SELECT row_to_json(result) FROM (${statement}) AS result`,
          values,
        );
        return {
          rows: rows.split('\n').map((line) => {
            const { current_page, total_pages, ...event } = JSON.parse(line);
            return {
              ...event,
              current_page: String(current_page),
              total_pages: String(total_pages),
            };
          }),
        };
      }),
    },
  );
  const now = new Date('2026-07-14T22:30:00Z');
  const search = new URLSearchParams({ sort: 'name', page: '2' });
  const member = await effect.Effect.runPromise(loadVisibleEvents(search, 'Qnekt', now));
  assert.equal(reads, 1);
  assert.equal(member.totalPages, 1);
  assert.equal(member.currentPage, 1);
  assert.deepEqual(
    Array.from(member.events, (event) => event.name),
    ['B Public', 'C public'],
  );
  assert.equal(member.events[0]?.date, '2026-07-15');
  assert.equal(member.events[1]?.type, null);

  const privileged = await effect.Effect.runPromise(loadVisibleEvents(search, 'Marskalk', now));
  assert.equal(privileged.totalPages, 2);
  assert.equal(privileged.currentPage, 2);
  assert.deepEqual(
    Array.from(privileged.events, (event) => event.name),
    ['A restricted', 'B Public', 'C public'],
  );

  const empty = await effect.Effect.runPromise(
    loadVisibleEvents(new URLSearchParams({ query: 'restricted', page: '27' }), 'Qnekt', now),
  );
  assert.equal(empty.totalPages, 0);
  assert.equal(empty.currentPage, 1);
  assert.equal(empty.events.length, 0);
  assert.equal(reads, 3);
});

test('roster signup and reserve promotion keep the existing behavior', async () => {
  const eventId = await psql(
    "INSERT INTO events (name, type, sought_workers, payment) VALUES ('Roster', 4, 1, 0) RETURNING id;",
  );
  session = { user: { id: memberId, isAdmin: false, role: 'Qnekt' } };
  await AddUserToEvent(eventId, memberId);
  session = { user: { id: adminId, isAdmin: true, role: 'Marskalk' } };
  await AddUserToEvent(eventId, adminId);
  const roster = () => psql(`SELECT workers, reserves FROM events WHERE id = '${eventId}'`);
  assert.equal(await roster(), `{${memberId}}|{${adminId}}`);

  session = { user: { id: memberId, isAdmin: false, role: 'Qnekt' } };
  await RemoveUserFromEvent(eventId, memberId);
  assert.equal(await roster(), `{${adminId}}|{}`);

  session = { user: { id: adminId, isAdmin: true, role: 'Marskalk' } };
  assert.equal((await AdminRemoveUserFromEvent(eventId, adminId)).success, true);
  assert.equal(await roster(), '{}|{}');
});
