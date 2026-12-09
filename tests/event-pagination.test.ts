import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as effect from 'effect';
import * as drizzle from 'drizzle-orm';
import * as pgCore from 'drizzle-orm/pg-core';
import * as utils from '../app/lib/utils.ts';
import * as calendarDate from '../app/lib/calendar-date.ts';
import { PgDialect } from 'drizzle-orm/pg-core';
import * as schema from '../app/lib/db-schema.ts';
import { drizzleReads } from './drizzle-database.ts';

function load<Exports>(path: string, dependencies: Record<string, unknown> = {}) {
  const exports = {} as Exports;
  const compiled = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  vm.runInNewContext(compiled, {
    exports,
    console,
    Date,
    Number,
    URLSearchParams,
    require: (name: string) => {
      assert.ok(name in dependencies, `Unexpected dependency: ${name}`);
      return dependencies[name];
    },
  });
  return exports;
}
const visibility = load('app/lib/event-visibility.ts');

type QueryValue = SQLInputValue | boolean;
type Query = (statement: string, values: QueryValue[]) => Promise<{ rows: unknown[] }>;

function eventReader(query: Query) {
  return load<typeof import('../app/lib/event-list')>('app/lib/event-list.ts', {
    'drizzle-orm': drizzle,
    'drizzle-orm/pg-core': pgCore,
    './utils': utils,
    './db': {
      executeSql(statement: drizzle.SQL) {
        const { sql, params } = new PgDialect().sqlToQuery(statement);
        return query(sql, params as QueryValue[]);
      },
    },
    'next/cache': { unstable_noStore() {} },
    './event-visibility': visibility,
    './calendar-date': calendarDate,
    effect,
  }).loadVisibleEvents;
}

// Translate PostgreSQL syntax so the route tests can run against SQLite.
function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE events (id TEXT, name TEXT, date TEXT, type INTEGER)');
  const insert = db.prepare('INSERT INTO events VALUES (?, ?, ?, ?)');
  for (let i = 0; i < 180; i++) insert.run(`old-${i}`, 'Historical', '2000-01-01', 1);
  for (let i = 0; i < 7; i++) insert.run(`private-${i}`, 'A restricted', '2099-01-01', 3);
  for (let i = 0; i < 9; i++) insert.run(`public-${i}`, 'B Public & fest', '2099-01-02', 1);
  insert.run('null-type', 'C public', '2099-01-03', null);
  const queries: { statement: string; values: QueryValue[] }[] = [];
  const query: Query = async (statement, values) => {
    queries.push({ statement, values });
    const bindings = Object.fromEntries(
      values.map((value, i) => [String(i + 1), typeof value === 'boolean' ? Number(value) : value]),
    );
    return {
      rows: db
        .prepare(
          statement
            .replace(/\bILIKE\b/gi, 'LIKE')
            .replace(/(\$\d+)::integer/g, 'CAST($1 AS INTEGER)')
            .replace(/::(?:boolean|bigint|integer|date)\b/g, '')
            .replaceAll('LEAST(', 'MIN(')
            .replaceAll('GREATEST(', 'MAX(')
            .replace(/SELECT COUNT\(\*\)(?=\s+FROM)/g, 'SELECT COUNT(*) AS count'),
        )
        .all(bindings),
    };
  };
  const sql = (parts: TemplateStringsArray, ...values: QueryValue[]) =>
    query(
      parts.reduce((result, part, i) => result + (i ? `$${i}` : '') + part, ''),
      values,
    );
  sql.query = query;
  const loadVisibleEvents = eventReader(query);
  const readEvents = (query: string, page: number, role: string, sort = 'date', order = 'ASC') =>
    effect.Effect.runPromise(
      loadVisibleEvents(new URLSearchParams({ query, page: String(page), sort, order }), role),
    );
  return { db, sql, query, loadVisibleEvents, readEvents, queries };
}

test('member pages filter restricted and historical events before LIMIT and count', async () => {
  const { db, readEvents, queries } = fixture();
  try {
    const first = await readEvents('', 1, 'Qnekt');
    const second = await readEvents('', 2, 'Qnekt');
    assert.equal(first.totalPages, 2);
    assert.equal(first.events.length, 7);
    assert.equal(second.events.length, 3);
    assert.equal(new Set([...first.events, ...second.events].map((event) => event.id)).size, 10);
    assert.ok(
      [...first.events, ...second.events].every(
        (event) => !event.id.startsWith('private') && !event.id.startsWith('old'),
      ),
    );
    assert.equal(queries.length, 2);
    assert.deepEqual(
      queries.map(({ values }) => values[5]),
      [1, 2],
    );
  } finally {
    db.close();
  }
});

for (const role of ['Marskalk', 'WraQ']) {
  test(`${role} retains access to restricted events`, async () => {
    const { db, readEvents } = fixture();
    try {
      const result = await readEvents('', 1, role);
      assert.equal(result.totalPages, 3);
      assert.equal(result.events.length, 7);
      assert.ok(result.events.every((event) => event.type === 3));
    } finally {
      db.close();
    }
  });
}

for (const sort of ['name', 'date']) {
  for (const order of ['ASC', 'DESC']) {
    test(`search and ${sort} ${order} keep stable, non-overlapping pages`, async () => {
      const { db, readEvents } = fixture();
      try {
        const first = await readEvents('PUBLIC', 1, 'Qnekt', sort, order);
        const second = await readEvents('PUBLIC', 2, 'Qnekt', sort, order);
        const ids = [...first.events, ...second.events].map((event) => event.id);
        assert.equal(first.totalPages, 2);
        assert.equal(new Set(ids).size, 10);
        const expected = Array.from({ length: 9 }, (_, i) => `public-${i}`);
        assert.deepEqual(
          ids,
          order === 'ASC' ? [...expected, 'null-type'] : ['null-type', ...expected],
        );
      } finally {
        db.close();
      }
    });
  }
}

test('stale and invalid pages clamp; empty searches have no phantom pages', async () => {
  const { db, readEvents, queries } = fixture();
  try {
    for (const page of [0, -1, 1.5, NaN, Infinity]) {
      assert.equal((await readEvents('', page, 'Qnekt')).currentPage, 1);
    }
    assert.equal((await readEvents('', 27, 'Qnekt')).currentPage, 2);
    const before = queries.length;
    const empty = await readEvents('missing', 27, 'Qnekt');
    assert.equal(empty.currentPage, 1);
    assert.equal(empty.totalPages, 0);
    assert.equal(empty.events.length, 0);
    assert.equal(queries.length - before, 1);
    assert.equal((await readEvents('', 1, '')).events.length, 0);
  } finally {
    db.close();
  }
});

test('admin count preserves all history and restricted events', async () => {
  const { db, sql, query } = fixture();
  try {
    const data = load<typeof import('../app/lib/data')>('app/lib/data.ts', {
      './report-unexpected-error': { reportUnexpectedError: assert.fail },
      './db': {
        sql,
        ...drizzleReads((statement, values) => query(statement, values as QueryValue[])),
      },
      './db-schema': schema,
      'drizzle-orm': drizzle,
      'drizzle-orm/pg-core': pgCore,
      './utils': utils,
      'next/cache': { unstable_noStore() {} },
    });
    assert.equal(await data.fetchEventsPagesAdmin(''), 29);
  } finally {
    db.close();
  }
});

test('untrusted search is bound and sort/direction use allowlists', async () => {
  const { db, readEvents, queries } = fixture();
  try {
    await readEvents("' OR true --", 1, 'Qnekt');
    assert.ok(!queries[0].statement.includes("' OR true --"));
    await readEvents('', 1, 'Qnekt', 'name; DROP TABLE events', 'DESC; DROP TABLE events');
    assert.match(queries.at(-1)?.statement ?? '', /ORDER BY "date" ASC, id ASC/);
  } finally {
    db.close();
  }
});

const element = (type: unknown, props: unknown) => ({ type, props });
const jsx = { jsx: element, jsxs: element };
function detail(role: string, type: number, hasViewer = true) {
  const calls: string[][] = [];
  const event = { id: 'event-1', type };
  const page = load<{
    default: (props: { params: Promise<{ id: string }> }) => Promise<{
      props: { children: { props: { event: typeof event; user_id: string } } };
    }>;
  }>('app/dashboard/events/[id]/see/page.tsx', {
    'react/jsx-runtime': jsx,
    '@/app/lib/data': {
      fetchEventById: async (...args: string[]) => {
        calls.push(args);
        return hasViewer ? event : undefined;
      },
    },
    'next/navigation': {
      notFound() {
        throw new Error('NOT_FOUND');
      },
    },
    '@/auth': { auth: async () => ({ user: { id: 'user-1', role } }) },
    '@/app/ui/events/see-event': { default: 'SeeEvent' },
    '@/app/lib/event-visibility': visibility,
  }).default;
  return { page, event, calls };
}

test('the detail route checks account existence with the event and keeps role-based visibility', async () => {
  const params = Promise.resolve({ id: 'event-1' });
  const denied = detail('Qnekt', 3);
  await assert.rejects(denied.page({ params }), /NOT_FOUND/);
  assert.deepEqual(denied.calls, [['event-1', 'user-1']]);
  await assert.rejects(detail('Marskalk', 3, false).page({ params }), /NOT_FOUND/);
  const withoutRole = detail('', 1);
  await assert.rejects(withoutRole.page({ params }), /NOT_FOUND/);
  assert.deepEqual(withoutRole.calls, []);
  for (const [role, type] of [
    ['Marskalk', 3],
    ['WraQ', 3],
    ['Qnekt', 1],
  ] as const) {
    const allowed = detail(role, type);
    const result = await allowed.page({ params });
    assert.equal(result.props.children.props.event, allowed.event);
    assert.equal(result.props.children.props.user_id, 'user-1');
    assert.deepEqual(allowed.calls, [['event-1', 'user-1']]);
  }
});

test('upcoming events start on the current Stockholm calendar day', async () => {
  const { db, loadVisibleEvents } = fixture();
  try {
    const insert = db.prepare('INSERT INTO events VALUES (?, ?, ?, ?)');
    insert.run('yesterday', 'Boundary yesterday', '2026-07-14', 1);
    insert.run('today', 'Boundary today', '2026-07-15', 1);
    const result = await effect.Effect.runPromise(
      loadVisibleEvents(
        new URLSearchParams({ query: 'Boundary' }),
        'Qnekt',
        new Date('2026-07-14T22:30:00Z'),
      ),
    );
    assert.equal(result.totalPages, 1);
    assert.deepEqual(
      Array.from(result.events, (event) => event.id),
      ['today'],
    );
  } finally {
    db.close();
  }
});

function eventList(
  loadVisibleEvents: typeof import('../app/lib/event-list').loadVisibleEvents,
  session: { user: { id: string; role?: string } } = { user: { id: 'user-1', role: 'Qnekt' } },
) {
  const { default: page } = load<typeof import('../app/dashboard/events/page')>(
    'app/dashboard/events/page.tsx',
    {
      'react/jsx-runtime': jsx,
      react: { Suspense: 'Suspense' },
      effect,
      '@/app/ui/pagination': { default: 'Pagination' },
      '@/app/ui/search': { default: 'Search' },
      '@/app/ui/events/table': { default: 'Table' },
      '@/app/ui/skeletons': { EventsTableSkeleton: 'Skeleton' },
      '@/app/ui/breadcrumbs': { default: 'Breadcrumbs' },
      '@/app/lib/event-list': { loadVisibleEvents },
      'next/navigation': {
        notFound() {
          throw new Error('NOT_FOUND');
        },
        redirect(url: string) {
          throw new Error(url);
        },
      },
      '@/auth': { auth: async () => session },
    },
  );
  return (props: Pick<PageProps<'/dashboard/events'>, 'searchParams'>) =>
    page({ ...props, params: Promise.resolve({}) });
}

test('stale page URLs redirect with search and sorting preserved', async () => {
  const { db, loadVisibleEvents } = fixture();
  const page = eventList(loadVisibleEvents);
  try {
    await assert.rejects(
      page({
        searchParams: Promise.resolve({
          query: 'Public & fest',
          page: '27',
          sort: 'name',
          order: 'DESC',
        }),
      }),
      { message: '/dashboard/events?query=Public+%26+fest&page=2&sort=name&order=DESC' },
    );
  } finally {
    db.close();
  }
});

test('repeated URL parameters use their first value and the page redirects to one page value', async () => {
  const { db, loadVisibleEvents, queries } = fixture();
  const page = eventList(loadVisibleEvents);
  try {
    await assert.rejects(
      page({
        searchParams: Promise.resolve({
          query: ['public', 'Discarded'],
          page: ['2', '1'],
          sort: ['name', 'date'],
          order: ['DESC', 'ASC'],
        }),
      }),
      { message: '/dashboard/events?query=public&page=2&sort=name&order=DESC' },
    );
    assert.equal(queries[0].values[0], '%public%');
    assert.match(queries[0].statement, /ORDER BY "name" DESC/);
    assert.equal(queries[0].values[5], 2);
    assert.equal(queries.length, 1);
  } finally {
    db.close();
  }
});

test('invalid event URL fields fall back independently while keeping the search', async () => {
  const { db, loadVisibleEvents } = fixture();
  const page = eventList(loadVisibleEvents);
  try {
    for (const invalidPage of ['0', '1.5', 'Infinity', '9007199254740992']) {
      await assert.rejects(
        page({
          searchParams: Promise.resolve({
            query: 'Pub',
            page: invalidPage,
            sort: 'bad',
            order: 'DESC',
          }),
        }),
        { message: '/dashboard/events?query=Pub&page=1&sort=date&order=DESC' },
      );
    }
  } finally {
    db.close();
  }
});

test('the event list rejects sessions without a role before querying', async () => {
  const page = eventList(assert.fail, { user: { id: 'user-1' } });
  await assert.rejects(page({ searchParams: Promise.resolve({}) }), /NOT_FOUND/);
});

test('the event list tags a query failure and preserves its cause for the error boundary', async () => {
  const cause = new Error('Fixture database failure');
  const page = eventList(
    eventReader(async () => {
      throw cause;
    }),
  );
  await assert.rejects(page({ searchParams: Promise.resolve({}) }), (error) => {
    assert.ok(error instanceof Error && '_tag' in error);
    assert.equal(error._tag, 'EventListReadError');
    assert.equal(error.cause, cause);
    return true;
  });
});

test('missing or malformed page metadata and event rows fail with a typed cause', async () => {
  for (const rows of [
    [],
    [{ current_page: '0', total_pages: '1' }],
    [{ current_page: '1', total_pages: '-1' }],
    [{ current_page: '1', total_pages: '9007199254740992' }],
    [{ current_page: '1', total_pages: '1', id: 'public', name: 'Public', date: null, type: 1 }],
  ]) {
    let queries = 0;
    const page = eventList(
      eventReader(async () => {
        queries += 1;
        return { rows };
      }),
    );
    await assert.rejects(page({ searchParams: Promise.resolve({}) }), (error) => {
      assert.ok(error instanceof Error && '_tag' in error);
      assert.equal(error._tag, 'EventListReadError');
      assert.ok(error.cause instanceof Error && '_tag' in error.cause);
      assert.equal(error.cause._tag, 'SchemaError');
      return true;
    });
    assert.equal(queries, 1);
  }
});
