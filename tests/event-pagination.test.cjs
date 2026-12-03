const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

function load(path, dependencies = {}) {
  const exports = {};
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
    require: (name) => {
      assert.ok(name in dependencies, `Unexpected dependency: ${name}`);
      return dependencies[name];
    },
  });
  return exports;
}
const visibility = load('app/lib/event-visibility.ts');

// Execute the actual count/list queries locally. Only translate PostgreSQL's
// ILIKE and boolean cast; filtering, ordering, LIMIT and OFFSET run in SQLite.
// No credentials, external database, or additional test dependency is needed.
function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE events (id TEXT, name TEXT, date TEXT, type INTEGER)');
  const insert = db.prepare('INSERT INTO events VALUES (?, ?, ?, ?)');
  for (let i = 0; i < 180; i++) insert.run(`old-${i}`, 'Historical', '2000-01-01', 1);
  for (let i = 0; i < 7; i++) insert.run(`private-${i}`, 'A restricted', '2099-01-01', 3);
  for (let i = 0; i < 9; i++) insert.run(`public-${i}`, 'B public', '2099-01-02', 1);
  insert.run('null-type', 'C public', '2099-01-03', null);
  const queries = [];
  const query = async (statement, values) => {
    queries.push({ statement, values });
    const bindings = Object.fromEntries(
      values.map((value, i) => [String(i + 1), typeof value === 'boolean' ? Number(value) : value]),
    );
    return {
      rows: db
        .prepare(
          statement
            .replaceAll('ILIKE', 'LIKE')
            .replaceAll('::boolean', '')
            .replace(/COUNT\(\*\)(?! AS count)/g, 'COUNT(*) AS count'),
        )
        .all(bindings),
    };
  };
  const sql = (parts, ...values) =>
    query(
      parts.reduce((result, part, i) => result + (i ? `$${i}` : '') + part, ''),
      values,
    );
  sql.query = query;
  const data = load('app/lib/data.ts', {
    '@vercel/postgres': { sql },
    'next/cache': { unstable_noStore() {} },
    './event-visibility': visibility,
  });
  return { db, data, queries };
}

test('member pages filter restricted and historical events before LIMIT and count', async () => {
  const { db, data, queries } = fixture();
  try {
    const first = await data.fetchVisibleEventsPage('', 1, 'Qnekt');
    const second = await data.fetchVisibleEventsPage('', 2, 'Qnekt');
    assert.equal(first.totalPages, 2);
    assert.equal(first.events.length, 7);
    assert.equal(second.events.length, 3);
    assert.equal(new Set([...first.events, ...second.events].map((event) => event.id)).size, 10);
    assert.ok(
      [...first.events, ...second.events].every(
        (event) => !event.id.startsWith('private') && !event.id.startsWith('old'),
      ),
    );
    assert.deepEqual(queries[0].values, queries[1].values.slice(0, 3));
    const countWhere = queries[0].statement.split('WHERE')[1].trim();
    assert.equal(queries[1].statement.split('WHERE')[1].split('ORDER BY')[0].trim(), countWhere);
  } finally {
    db.close();
  }
});

for (const role of ['Marskalk', 'WraQ']) {
  test(`${role} retains access to restricted events`, async () => {
    const { db, data } = fixture();
    try {
      const result = await data.fetchVisibleEventsPage('', 1, role);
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
      const { db, data } = fixture();
      try {
        const first = await data.fetchVisibleEventsPage('PUBLIC', 1, 'Qnekt', sort, order);
        const second = await data.fetchVisibleEventsPage('PUBLIC', 2, 'Qnekt', sort, order);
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
  const { db, data, queries } = fixture();
  try {
    for (const page of [0, -1, 1.5, NaN, Infinity]) {
      assert.equal((await data.fetchVisibleEventsPage('', page, 'Qnekt')).currentPage, 1);
    }
    assert.equal((await data.fetchVisibleEventsPage('', 27, 'Qnekt')).currentPage, 2);
    const before = queries.length;
    const empty = await data.fetchVisibleEventsPage('missing', 27, 'Qnekt');
    assert.equal(empty.currentPage, 1);
    assert.equal(empty.totalPages, 0);
    assert.equal(empty.events.length, 0);
    assert.equal(queries.length - before, 1);
    assert.equal((await data.fetchVisibleEventsPage('', 1, '')).events.length, 0);
  } finally {
    db.close();
  }
});

test('admin count preserves all history and restricted events', async () => {
  const { db, data } = fixture();
  try {
    assert.equal(await data.fetchEventsPagesAdmin(''), 29);
  } finally {
    db.close();
  }
});

test('untrusted search is bound and sort/direction use allowlists', async () => {
  const { db, data, queries } = fixture();
  try {
    await data.fetchVisibleEventsPage("' OR true --", 1, 'Qnekt');
    assert.ok(!queries[0].statement.includes("' OR true --"));
    await data.fetchVisibleEventsPage(
      '',
      1,
      'Qnekt',
      'name; DROP TABLE events',
      'DESC; DROP TABLE events',
    );
    assert.match(queries.at(-1).statement, /ORDER BY events.date ASC, events.id ASC/);
  } finally {
    db.close();
  }
});

const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
function detail(role, type) {
  let userFetches = 0;
  const event = { id: 'event-1', type };
  const page = load('app/dashboard/events/[id]/see/page.tsx', {
    'react/jsx-runtime': jsx,
    '@/app/lib/data': {
      fetchEventById: async () => event,
      fetchUserById: async () => {
        userFetches++;
        return { id: 'user-1' };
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
  return { page, event, userFetches: () => userFetches };
}

test('direct detail URL denies restricted events before loading user data', async () => {
  const denied = detail('Qnekt', 3);
  await assert.rejects(denied.page({ params: Promise.resolve({ id: 'event-1' }) }), /NOT_FOUND/);
  assert.equal(denied.userFetches(), 0);
  for (const [role, type] of [
    ['Marskalk', 3],
    ['WraQ', 3],
    ['Qnekt', 1],
  ]) {
    const allowed = detail(role, type);
    const result = await allowed.page({ params: Promise.resolve({ id: 'event-1' }) });
    assert.equal(result.props.children.props.event, allowed.event);
    assert.equal(allowed.userFetches(), 1);
  }
});

test('the existing 24-hour cutoff includes recent events but excludes older ones', async () => {
  const { db, data } = fixture();
  try {
    const insert = db.prepare('INSERT INTO events VALUES (?, ?, ?, ?)');
    insert.run('recent', 'Boundary recent', new Date(Date.now() - 23 * 3600000).toISOString(), 1);
    insert.run('expired', 'Boundary expired', new Date(Date.now() - 25 * 3600000).toISOString(), 1);
    const result = await data.fetchVisibleEventsPage('Boundary', 1, 'Qnekt');
    assert.equal(result.totalPages, 1);
    assert.deepEqual(
      Array.from(result.events, (event) => event.id),
      ['recent'],
    );
  } finally {
    db.close();
  }
});

function eventList(fetchVisibleEventsPage, session = { user: { id: 'user-1', role: 'Qnekt' } }) {
  return load('app/dashboard/events/page.tsx', {
    'react/jsx-runtime': jsx,
    react: { Suspense: 'Suspense' },
    effect: require('effect'),
    '@/app/ui/pagination': { default: 'Pagination' },
    '@/app/ui/search': { default: 'Search' },
    '@/app/ui/events/table': { default: 'Table' },
    '@/app/ui/skeletons': { EventsTableSkeleton: 'Skeleton' },
    '@/app/ui/breadcrumbs': { default: 'Breadcrumbs' },
    '@/app/lib/data': { fetchVisibleEventsPage },
    'next/navigation': {
      notFound() {
        throw new Error('NOT_FOUND');
      },
      redirect(url) {
        throw new Error(url);
      },
    },
    '@/auth': { auth: async () => session },
  }).default;
}

test('stale page URLs redirect with search and sorting preserved', async () => {
  const page = eventList(async (...args) => {
    assert.deepEqual(args, ['Pub & fest', 27, 'Qnekt', 'name', 'DESC']);
    return { events: [], currentPage: 2, totalPages: 2 };
  });
  await assert.rejects(
    page({
      searchParams: Promise.resolve({
        query: 'Pub & fest',
        page: '27',
        sort: 'name',
        order: 'DESC',
      }),
    }),
    (error) => {
      const url = new URL(error.message, 'https://example.test');
      assert.equal(url.pathname, '/dashboard/events');
      assert.equal(url.searchParams.get('query'), 'Pub & fest');
      assert.equal(url.searchParams.get('page'), '2');
      assert.equal(url.searchParams.get('sort'), 'name');
      assert.equal(url.searchParams.get('order'), 'DESC');
      return true;
    },
  );
});

test('repeated URL parameters use their first value and the page redirects to one page value', async () => {
  const { db, data, queries } = fixture();
  const page = eventList(data.fetchVisibleEventsPage);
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
    assert.match(queries[1].statement, /ORDER BY events.name DESC/);
    assert.equal(queries[1].values.at(-1), 7);
  } finally {
    db.close();
  }
});

test('invalid event URL fields fall back independently while keeping the search', async () => {
  const page = eventList(async (...args) => {
    assert.deepEqual(args, ['Pub', 1, 'Qnekt', 'date', 'DESC']);
    return { events: [], currentPage: 1, totalPages: 2 };
  });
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
});

test('the event list rejects sessions without a role before querying', async () => {
  const page = eventList(assert.fail, { user: { id: 'user-1' } });
  await assert.rejects(page({}), /NOT_FOUND/);
});

test('the event list passes a typed read failure to the existing error boundary', async () => {
  const cause = new Error('Failed to fetch events.');
  const page = eventList(async (...args) => {
    assert.deepEqual(args, ['', 1, 'Qnekt', 'date', 'ASC']);
    throw cause;
  });
  await assert.rejects(page({}), (error) => {
    assert.equal(error._tag, 'EventListReadError');
    assert.equal(error.cause, cause);
    return true;
  });
});
