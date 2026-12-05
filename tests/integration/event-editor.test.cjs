const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { after, before, beforeEach, test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const container = process.env.EVENT_TEST_CONTAINER;
assert.ok(container, 'Set EVENT_TEST_CONTAINER to a disposable PostgreSQL container');
const schema = `event_test_${randomUUID().replaceAll('-', '')}`;
const adminId = randomUUID();
const memberId = randomUUID();
const revalidated = [];
const databaseErrors = [];
let session;
let writes = 0;

function psql(query) {
  const result = spawnSync(
    'docker',
    ['exec', '-i', container, 'psql', '-XAtq', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1'],
    { input: `SET search_path TO ${schema}, public;\n${query}`, encoding: 'utf8' },
  );
  assert.ifError(result.error);
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout.trim();
}

function load(path, imports = {}) {
  const exports = {};
  vm.runInNewContext(
    ts.transpileModule(readFileSync(path, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    {
      exports,
      process: { env: { GCS_BUCKET_NAME: 'fixture' } },
      console: { error: (...args) => databaseErrors.push(args) },
      require(name) {
        assert.ok(name in imports, `Unexpected dependency: ${name}`);
        return imports[name];
      },
    },
  );
  return exports;
}

const effect = require('effect');
const cache = { revalidatePath: (path) => revalidated.push(path) };
const navigation = {
  redirect(path) {
    throw new Error(`redirect:${path}`);
  },
};
const auth = { auth: async () => session };
const database = {
  async sql(parts, ...values) {
    writes += 1;
    const statement = parts.reduce(
      (query, part, index) => query + (index ? `$${index}` : '') + part,
      '',
    );
    const argumentsSql = values
      .map((value) => `'${String(value).replaceAll("'", "''")}'`)
      .join(',');
    const row = psql(`PREPARE event_write AS ${statement}; EXECUTE event_write(${argumentsSql});`);
    return { rows: row ? [{ id: row }] : [] };
  },
};

const editor = load('app/lib/event-editor.ts', {
  effect,
  '@vercel/postgres': database,
  'next/cache': cache,
  'next/navigation': navigation,
  '@/auth': auth,
  './calendar-date': load('app/lib/calendar-date.ts', { effect }),
  './utils': load('app/lib/utils.ts'),
});

const { createEvent, updateEvent } = load('app/lib/actions.ts', {
  '@vercel/postgres': database,
  'next/cache': cache,
  'next/navigation': navigation,
  '@/auth': auth,
  'next-auth': {},
  zod: require('zod'),
  bcrypt: {},
  sharp: {},
  'node:crypto': require('node:crypto'),
  './gcs': { getGCSClient: () => ({ bucket() {} }) },
  './event-editor': editor,
});

function eventForm(overrides = {}) {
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

before(() => {
  psql(`CREATE SCHEMA ${schema};
    CREATE TABLE users (id uuid PRIMARY KEY, admin varchar(255));
    CREATE TABLE events (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      name varchar(255) NOT NULL, date date,
      start_work_time varchar(255), end_work_time varchar(255),
      start_event_time varchar(255), end_event_time varchar(255), locations varchar(255),
      responsible uuid REFERENCES users, type integer, sought_workers integer,
      payment integer NOT NULL, notes text, workers uuid[], reserves uuid[]
    );
    INSERT INTO users VALUES ('${adminId}', 'Yes'), ('${memberId}', 'No');`);
});

after(() => psql(`DROP SCHEMA IF EXISTS ${schema} CASCADE;`));

beforeEach(() => {
  psql(`TRUNCATE events; UPDATE users SET admin = 'Yes' WHERE id = '${adminId}';`);
  session = { user: { id: adminId, admin: 'Yes' } };
  writes = 0;
  revalidated.length = 0;
  databaseErrors.length = 0;
});

test('create and edit persist validated values and preserve existing workers', async () => {
  await assert.rejects(createEvent({}, eventForm()), /redirect:\/dashboard\/admin\/events/);
  const id = psql('SELECT id FROM events;');
  assert.equal(
    psql('SELECT date, start_work_time, end_work_time, payment FROM events;'),
    '2096-02-29|18:30|02:00|125',
  );

  psql(`UPDATE events SET workers = ARRAY['${memberId}'::uuid];`);
  await assert.rejects(
    updateEvent(id, {}, eventForm({ name: 'Public event', type: '1', payment: '125' })),
    /redirect:\/dashboard\/admin\/events/,
  );
  assert.equal(
    psql('SELECT name, type, payment, workers[1] FROM events;'),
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

  session = { user: { id: adminId, admin: 'Yes' } };
  await assert.rejects(createEvent({}, eventForm()), /redirect:\/dashboard\/admin\/events/);
  const id = psql('SELECT id FROM events;');
  psql(`UPDATE users SET admin = 'No' WHERE id = '${adminId}';`);

  for (const result of [
    await createEvent({}, eventForm()),
    await updateEvent(id, {}, eventForm({ name: 'Unsaved name' })),
  ]) {
    assert.match(result.message, /behörighet/);
  }
  assert.equal(psql('SELECT name FROM events;'), 'Paid overnight event');
  assert.equal(revalidated.length, 1);
});

test('missing events and database failures return distinct messages without reporting success', async () => {
  const missing = await updateEvent(randomUUID(), {}, eventForm());
  assert.match(missing.message, /finns kvar/);
  const failing = await createEvent({}, eventForm({ responsible: randomUUID() }));
  assert.equal(failing.message, 'Eventet kunde inte sparas just nu. Försök igen.');
  assert.equal(databaseErrors.length, 1);
  assert.equal(psql('SELECT COUNT(*) FROM events;'), '0');
  assert.equal(revalidated.length, 0);
});
