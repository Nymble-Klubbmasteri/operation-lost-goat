import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import * as effect from 'effect';
import ts from 'typescript';
import { postgresFixture } from './postgres.ts';

const admin = randomUUID();
const one = randomUUID();
const two = randomUUID();
const three = randomUUID();
const four = randomUUID();
const { psql, execute } = postgresFixture(`
  CREATE TABLE users (id uuid PRIMARY KEY, role text, admin varchar(255));
  CREATE TABLE events (
    id uuid PRIMARY KEY, date date, start_work_time varchar(255), type integer,
    sought_workers integer, workers uuid[], reserves uuid[]
  );
  INSERT INTO users VALUES ('${admin}', 'Marskalk', 'Yes'),
    ('${one}', 'Qnekt', 'No'), ('${two}', 'Qnekt', 'No'),
    ('${three}', 'Qnekt', 'No'), ('${four}', 'Qnekt', 'No');
`);

function load<T>(path: string, imports: Record<string, unknown>, exports = {} as T) {
  vm.runInNewContext(
    ts.transpileModule(readFileSync(path, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    {
      exports,
      Date,
      console: { error() {} },
      require(name: string) {
        assert.ok(name in imports, `Unexpected import: ${name}`);
        return imports[name];
      },
    },
  );
  return exports;
}

const policy = load<typeof import('../../app/lib/event-registration-policy')>(
  'app/lib/event-registration-policy.ts',
  { effect },
);

function registration(actor: string | null) {
  let reads = 0;
  const actions = load<typeof import('../../app/lib/event-registration-actions')>(
    'app/lib/event-registration-actions.ts',
    {
      effect,
      '@/auth': { auth: async () => (actor ? { user: { id: actor } } : null) },
      'next/cache': { revalidatePath() {} },
      './event-registration-policy': policy,
      '@vercel/postgres': {
        async sql(parts: TemplateStringsArray, ...values: (string | number | boolean)[]) {
          reads++;
          const id = await execute(parts, ...values);
          return { rows: id ? [{ id }] : [] };
        },
      },
    },
  );
  return { ...actions, reads: () => reads };
}

async function event({
  capacity = 1,
  workers = 'NULL',
  reserves = 'NULL',
  start = 'CURRENT_DATE + 8',
  clock = '18:00',
  type = 4,
} = {}) {
  const id = randomUUID();
  await psql(`
    INSERT INTO events VALUES ('${id}', ${start}, '${clock}', ${type},
      ${capacity}, ${workers}, ${reserves});
  `);
  return id;
}

function array(...ids: string[]) {
  return `ARRAY[${ids.map((id) => `'${id}'`).join(',')}]::uuid[]`;
}

async function roster(id: string): Promise<{ workers: string[]; reserves: string[] }> {
  return JSON.parse(
    await psql(`SELECT json_build_object('workers', workers, 'reserves', reserves)
      FROM events WHERE id = '${id}'`),
  );
}

test('simultaneous sign-ups fill the last seat once and enqueue the other member once', async () => {
  const id = await event();
  const first = registration(one);
  const second = registration(two);
  const results = await Promise.all([
    first.joinEvent(id),
    second.joinEvent(id),
    first.joinEvent(id),
  ]);
  assert.equal(results.filter(Boolean).length, 2);
  assert.equal(first.reads() + second.reads(), 3);
  const lists = await roster(id);
  assert.equal(lists.workers.length, 1);
  assert.equal(lists.reserves.length, 1);
  assert.deepEqual([...lists.workers, ...lists.reserves].sort(), [one, two].sort());
});

test('overlapping cancellations promote the first two valid reserves exactly once', async () => {
  const id = await event({
    capacity: 2,
    workers: array(one, two),
    reserves: array(randomUUID(), three, four),
  });
  const a = registration(one);
  const b = registration(two);
  assert.equal(
    (await Promise.all([a.leaveEvent(id), b.leaveEvent(id), a.leaveEvent(id)])).filter(Boolean)
      .length,
    2,
  );
  const lists = await roster(id);
  assert.deepEqual(lists.workers, [three, four]);
  assert.equal(lists.reserves.length, 1);
  assert.equal(a.reads() + b.reads(), 3);
});

test('the database checks current permissions and enforces the registration and cancellation windows', async () => {
  const ordinary = registration(one);
  const administrator = registration(admin);
  const signedOut = registration(null);
  const late = await event({ start: 'CURRENT_DATE - 1' });
  assert.equal(await signedOut.joinEvent(late), false);
  assert.equal(signedOut.reads(), 0);
  assert.equal(await ordinary.joinEvent(late), false);
  assert.equal(await ordinary.joinEvent(await event({ clock: 'not a time' })), false);

  const restricted = await event({ type: 3 });
  assert.equal(await ordinary.joinEvent(restricted), false);
  assert.equal(await administrator.joinEvent(restricted), true);

  const locked = await event({
    start: 'CURRENT_DATE + 1',
    workers: array(one),
    reserves: array(two),
  });
  assert.equal(await ordinary.removeEventMember(locked, two), false);
  assert.equal(await registration(two).leaveEvent(locked), true);
  assert.equal(await ordinary.leaveEvent(locked), false);
  assert.equal(await administrator.removeEventMember(locked, one), true);
  assert.deepEqual(await roster(locked), { workers: [], reserves: [] });
});

test('a failed roster write leaves the worker and reserve in place', async () => {
  const id = await event({ workers: array(one), reserves: array(two) });
  await psql(`ALTER TABLE events ADD CONSTRAINT fixture_failure
    CHECK (id <> '${id}' OR workers = ${array(one)});`);
  assert.equal(await registration(one).leaveEvent(id), false);
  assert.deepEqual(await roster(id), { workers: [one], reserves: [two] });
});

test('UI registration policy uses Stockholm time and always lets a reserve cancel', () => {
  const shift = {
    date: '2026-07-14',
    start_work_time: '18:00',
    workers: [] as string[],
    reserves: [two],
  };
  assert.equal(
    policy.eventRegistrationPolicy(shift, one, Date.parse('2026-07-14T15:59:59Z')).canJoin,
    true,
  );
  assert.equal(
    policy.eventRegistrationPolicy(shift, one, Date.parse('2026-07-14T16:00:00Z')).canJoin,
    false,
  );
  assert.equal(
    policy.eventRegistrationPolicy(shift, two, Date.parse('2026-07-15T12:00:00Z')).canCancel,
    true,
  );
});
