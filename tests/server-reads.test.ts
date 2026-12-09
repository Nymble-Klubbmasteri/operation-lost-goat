import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import * as effect from 'effect';
import * as drizzle from 'drizzle-orm';
import * as schema from '../app/lib/db-schema.ts';
import { drizzleReads } from './drizzle-database.ts';
import * as jsxRuntime from 'react/jsx-runtime';
import ts from 'typescript';

function load<Exports>(source: string, dependencies: Record<string, unknown>) {
  const exports = {} as Exports;
  vm.runInNewContext(
    ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    {
      exports,
      require(name: string) {
        if (name === 'react/jsx-runtime') return jsxRuntime;
        if (name in dependencies) return dependencies[name];
        throw new Error(`Unexpected import: ${name}`);
      },
    },
  );
  return exports;
}

function readRoster(run: (statement: string, values: string[][]) => Promise<{ rows: unknown[] }>) {
  const { loadEventRoster } = load<typeof import('../app/lib/event-roster')>(
    readFileSync('app/lib/event-roster.ts', 'utf8'),
    {
      effect,
      './db': drizzleReads(run),
      './db-schema': schema,
      'drizzle-orm': drizzle,
      'next/cache': { unstable_noStore() {} },
    },
  );
  return (workers: readonly string[], reserves: readonly string[]) =>
    effect.Effect.runPromise(loadEventRoster(workers, reserves));
}

test('both event rosters share one bound query and keep their order and duplicates', async () => {
  const calls: string[][][] = [];
  const lookup = readRoster(async (_statement, values) => {
    calls.push(values.map((ids) => Array.from(ids)));
    return {
      rows: [
        { id: 'b', name: 'Bea', nickname: 'B', email: 'private' },
        { id: 'a', name: 'Alex', nickname: null, email: 'private' },
      ],
    };
  });
  const alex = { name: 'Alex', nickname: null };
  const bea = { name: 'Bea', nickname: 'B' };
  const result = await lookup(['a', 'missing', 'b', 'a'], ['b', 'a']);
  assert.deepEqual(calls, [[['a', 'missing', 'b']]]);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    workers: [alex, bea, alex],
    reserves: [bea, alex],
  });
});

test('empty rosters skip the database and failures carry a typed cause', async () => {
  let calls = 0;
  const cause = new Error('Database unavailable');
  const lookup = readRoster(async () => {
    calls++;
    throw cause;
  });
  const empty = await lookup([], []);
  assert.equal(empty.workers.length, 0);
  assert.equal(empty.reserves.length, 0);
  assert.equal(calls, 0);
  await assert.rejects(lookup([], ['a']), (error) => {
    assert.ok(error instanceof Error && '_tag' in error);
    assert.equal(error._tag, 'EventRosterReadError');
    assert.equal(error.cause, cause);
    return true;
  });
  assert.equal(calls, 1);
  const malformed = readRoster(async () => ({ rows: [{ id: 'a', name: null }] }));
  await assert.rejects(malformed(['a'], []), { _tag: 'EventRosterReadError' });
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

test('inactive and excluded accounts skip the Strecka account read', async () => {
  const { default: StreckaAccount } = load<typeof import('../app/ui/dashboard/strecka-account')>(
    readFileSync('app/ui/dashboard/strecka-account.tsx', 'utf8'),
    {
      effect,
      './saldo': {},
      '@/app/lib/strecka-account': { loadStreckaAccount: assert.fail },
      '@/app/lib/report-unexpected-error': { reportUnexpectedError: assert.fail },
    },
  );
  for (const role of ['Inaktiv', 'Utesluten']) {
    assert.equal(await StreckaAccount({ id: 'member', role }), null);
  }
});

test('a leaderboard read failure renders a message within the leaderboard panel', async () => {
  const cause = new Error('Fixture database unavailable');
  const reports: unknown[] = [];
  const { default: Leaderboards } = load<typeof import('../app/ui/dashboard/leaderboards')>(
    readFileSync('app/ui/dashboard/leaderboards.tsx', 'utf8'),
    {
      effect,
      '@/app/lib/leaderboards': {
        loadLeaderboards: () => effect.Effect.fail(cause),
      },
      '@/app/lib/report-unexpected-error': {
        reportUnexpectedError: (error: unknown) => reports.push(error),
      },
    },
  );
  const panel = await Leaderboards();
  assert.deepEqual(reports, [cause]);
  assert.equal(panel.type, 'p');
  assert.equal(
    panel.props.children,
    'Topplistorna kunde inte laddas. Ladda om sidan för att försöka igen.',
  );
});

test('the event starts its combined roster and picklist reads together', async () => {
  const h = deferredReads({ loadEventRoster: { workers: [], reserves: [] }, fetchPicklist: [] });
  const component = load<{ default: (props: Record<string, unknown>) => Promise<unknown> }>(
    readFileSync('app/ui/events/see-event.tsx', 'utf8'),
    {
      '@/app/lib/data': h.data,
      '@/app/lib/report-unexpected-error': { reportUnexpectedError: assert.fail },
      '@/app/lib/event-roster': {
        loadEventRoster: (...args: unknown[]) =>
          effect.Effect.promise(() => h.data.loadEventRoster(...args)),
      },
      effect,
      'next/link': { default: 'a' },
      '@heroicons/react/24/outline': Object.fromEntries(
        ['UsersIcon', 'CalendarIcon', 'ClockIcon', 'HomeIcon', 'CurrencyDollarIcon'].map((name) => [
          name,
          'svg',
        ]),
      ),
      './buttons': { Remove: 'button', ReportOnEventText: 'button', SignUp: 'button' },
      '@/app/lib/utils': {
        formatCalendarDate: () => '1 januari',
        eventTypeToString: () => 'Event',
      },
      '@/app/lib/event-time': {
        eventWorkStartDateTime: () => new Date('2100-01-01'),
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
    ['loadEventRoster', 'fetchPicklist'],
  );
  assert.equal(h.calls[0].args[0], workers);
  assert.equal(h.calls[0].args[1], reserves);
  assert.equal(h.calls[1].args[0], 'event');
  h.release();
  assert.ok(await rendering);
});
