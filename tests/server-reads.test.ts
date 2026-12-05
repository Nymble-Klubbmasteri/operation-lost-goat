import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import * as effect from 'effect';
import * as jsxRuntime from 'react/jsx-runtime';
import ts from 'typescript';

function load<Exports>(source: string, dependencies: Record<string, unknown>) {
  const exports = {} as Exports;
  vm.runInNewContext(
    ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText,
    {
      exports,
      require(name: string) {
        if (name === 'react/jsx-runtime') return jsxRuntime;
        if (name in dependencies) return dependencies[name];
        throw new Error(`Unexpected import: ${name}`);
      },
      console: { error() {} },
    },
  );
  return exports;
}

function namesLookup(
  query: (statement: string, values: unknown[]) => Promise<{ rows: unknown[] }>,
) {
  const source = readFileSync('app/lib/data.ts', 'utf8');
  const start = source.indexOf('export async function fetchUserNamesByIDs(');
  const end = source.indexOf('\nexport ', start + 1);
  return load<typeof import('../app/lib/data')>(
    `import { sql } from 'db'; import { noStore } from 'cache';\n${source.slice(start, end)}`,
    { db: { sql: { query } }, cache: { noStore() {} } },
  ).fetchUserNamesByIDs;
}

test('event names use one bound query and preserve order, duplicates and missing-user behavior', async () => {
  const calls: { statement: string; values: unknown[] }[] = [];
  const lookup = namesLookup(async (statement, values) => {
    calls.push({ statement, values });
    return {
      rows: [
        { id: 'b', name: 'Bea', nickname: 'B', email: 'private' },
        { id: 'a', name: 'Alex', nickname: null, email: 'private' },
      ],
    };
  });
  const ids = ['a', 'missing', 'b', 'a'];
  const result = await lookup(ids);
  assert.equal(calls.length, 1);
  assert.match(
    calls[0].statement,
    /SELECT id, name, nickname FROM users WHERE id = ANY\(\$1::uuid\[\]\)/,
  );
  assert.equal(calls[0].values[0], ids);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), [
    { name: 'Alex', nickname: null },
    { name: 'Bea', nickname: 'B' },
    { name: 'Alex', nickname: null },
  ]);
});

test('empty event rosters skip the database and lookup failures retain the empty fallback', async () => {
  let calls = 0;
  const lookup = namesLookup(async () => {
    calls++;
    throw new Error('Database unavailable');
  });
  assert.equal((await lookup([])).length, 0);
  assert.equal(calls, 0);
  assert.equal((await lookup(['a'])).length, 0);
  assert.equal(calls, 1);
});

// Keep reads unresolved: a sequential await cannot start the remaining reads and fails these checks.
function deferredReads(values: Record<string, unknown>) {
  const calls: { name: string; args: unknown[] }[] = [];
  const release: (() => void)[] = [];
  const data = Object.fromEntries(
    Object.entries(values).map(([name, value]) => [
      name,
      (...args: unknown[]) => {
        calls.push({ name, args });
        return new Promise((resolve) => release.push(() => resolve(value)));
      },
    ]),
  );
  return { data, calls, release: () => release.forEach((resolve) => resolve()) };
}

test('the balance card starts independent reads before waiting for any result', async () => {
  const values = {
    fetchBalanceByID: { balance: 100 },
    getNumStreckUser: { streck_count: 7 },
    getSwishNumber: { value: '0700000000' },
  };
  const h = deferredReads(values);
  const component = load<{ default: (props: Record<string, unknown>) => Promise<unknown> }>(
    readFileSync('app/ui/dashboard/saldo.tsx', 'utf8'),
    { '@/app/lib/data': h.data },
  ).default;
  const rendering = component({ id: 'member', role: 'Marskalk' });
  assert.deepEqual(
    h.calls.map(({ name }) => name),
    Object.keys(values),
  );
  assert.deepEqual(
    h.calls.map(({ args }) => args),
    [['member'], ['member'], []],
  );
  h.release();
  assert.ok(await rendering);
});

test('roles without a balance panel do not trigger unused account queries', async () => {
  const h = deferredReads({ fetchBalanceByID: {}, getNumStreckUser: {}, getSwishNumber: {} });
  const component = load<{ default: (props: Record<string, unknown>) => Promise<unknown> }>(
    readFileSync('app/ui/dashboard/saldo.tsx', 'utf8'),
    {
      '@/app/lib/data': h.data,
    },
  ).default;
  for (const role of ['Killing', 'Inaktiv', 'Utesluten']) {
    assert.ok(await component({ id: 'member', role }));
  }
  assert.equal(h.calls.length, 0);
});

test('a leaderboard read failure renders a message within the leaderboard panel', async () => {
  const { default: Leaderboards } = load<typeof import('../app/ui/dashboard/leaderboards')>(
    readFileSync('app/ui/dashboard/leaderboards.tsx', 'utf8'),
    {
      effect,
      '@/app/lib/leaderboards': {
        loadLeaderboards: () => effect.Effect.fail(new Error('Fixture database unavailable')),
      },
    },
  );
  const panel = await Leaderboards();
  assert.equal(panel.type, 'p');
  assert.equal(
    panel.props.children,
    'Topplistorna kunde inte laddas. Ladda om sidan för att försöka igen.',
  );
});

test('event worker, reserve and picklist reads start together', async () => {
  const h = deferredReads({ fetchUserNamesByIDs: [], fetchPicklist: [] });
  const component = load<{ default: (props: Record<string, unknown>) => Promise<unknown> }>(
    readFileSync('app/ui/events/see-event.tsx', 'utf8'),
    {
      '@/app/lib/data': h.data,
      'next/link': { default: 'a' },
      '@heroicons/react/24/outline': Object.fromEntries(
        ['UsersIcon', 'CalendarIcon', 'ClockIcon', 'HomeIcon', 'CurrencyDollarIcon'].map((name) => [
          name,
          'svg',
        ]),
      ),
      './buttons': { Remove: 'button', ReportOnEventText: 'button', SignUp: 'button' },
      '@/app/lib/utils': {
        eventWorkStartDateTime: () => new Date('2100-01-01'),
        formatDateToLocal: () => '1 januari',
        eventTypeToString: () => 'Event',
        eventIsReportable: () => false,
      },
      '@/app/ui/breadcrumbs': { default: 'nav' },
      '../picklist/table': { default: 'table' },
    },
  ).default;
  const workers = ['a'];
  const reserves = ['b'];
  const rendering = component({ event: { id: 'event', workers, reserves }, user_id: 'a' });
  assert.deepEqual(
    h.calls.map(({ name }) => name),
    ['fetchUserNamesByIDs', 'fetchUserNamesByIDs', 'fetchPicklist'],
  );
  assert.equal(h.calls[0].args[0], workers);
  assert.equal(h.calls[1].args[0], reserves);
  assert.equal(h.calls[2].args[0], 'event');
  h.release();
  assert.ok(await rendering);
});
