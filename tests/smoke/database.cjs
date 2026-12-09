// The production build uses the real Neon client. Reply only to this fixture's HTTP queries.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');

const member = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Fixture Member',
  email: 'fixture@example.test',
  // Precomputed bcrypt hash for the fictional password fixture-passphrase.
  password: '$2b$04$lvgKJ2V7gcTn6dFZZnkTue/hvQLKnlBAqNZm/8GGOgDP0gAVYaWoK',
  role: 'Qnekt',
  balance: '100',
  nickname: 'Fixture',
  image_nice_url: '',
  image_chaotic_url: '',
  likes: '',
  dislikes: '',
  title: '',
  priority: '10',
  food_pref: '',
};
let timeReport;

function project(query, row) {
  const match = /^SELECT (.+?) FROM /i.exec(query);
  assert.ok(match);
  const fields = match[1].split(',').map((field) => field.trim().split('.').at(-1));
  return Object.fromEntries(fields.map((field) => [field, row[field] ?? null]));
}

function queryRows(query, params) {
  if (/^SELECT id, name, email, password FROM users WHERE users.email/i.test(query)) {
    const { id, name, email, password } = member;
    return params[0] === email ? [{ id, name, email, password }] : [];
  }
  if (/^SELECT role, is_admin FROM users WHERE users.id/i.test(query)) {
    const { role, isAdmin } = JSON.parse(readFileSync(process.env.SMOKE_PERMISSIONS_PATH, 'utf8'));
    return params[0] === member.id ? [{ role, is_admin: isAdmin }] : [];
  }
  if (/^INSERT INTO users /i.test(query)) {
    assert.match(query, /, is_admin,/);
    assert.equal(params[1], 'new-admin@example.test');
    assert.equal(params[5], 'true');
    assert.match(query, /a\.is_admin/);
    const permissions = JSON.parse(readFileSync(process.env.SMOKE_PERMISSIONS_PATH, 'utf8'));
    return permissions.isAdmin && params[8] === member.id
      ? [{ id: '258ca011-a297-4679-9889-11465f78ee02' }]
      : [];
  }
  if (/^SELECT id, name, start_work_time,.*FROM events WHERE \(?events.id/i.test(query)) {
    const event = JSON.parse(readFileSync(process.env.SMOKE_EVENT_PATH, 'utf8'));
    return event?.id === params[0] ? [project(query, event)] : [];
  }
  if (/^WITH paid_events AS/i.test(query)) {
    assert.deepEqual(params, ['2026-01-01', '2026-01-02']);
    return [
      {
        id: '00000000-0000-4000-8000-000000000014',
        name: 'Fixture Paid Event',
        date: '2026-01-02',
        type: 4,
        workers: '[]',
        start_work_time: '10:00',
        end_work_time: '12:00',
        payment: 200,
      },
    ];
  }
  if (/FROM time_reports/i.test(query)) {
    return timeReport?.event_id === params[0] && timeReport?.user_id === params[1]
      ? [timeReport]
      : [];
  }
  if (/^INSERT INTO time_reports/i.test(query)) {
    const [event_id, user_id, start_time, end_time] = params;
    assert.equal(user_id, member.id);
    timeReport = { event_id, user_id, start_time, end_time };
    return [];
  }
  if (/FROM users\s+WHERE users.id/i.test(query)) {
    const { isAdmin } = JSON.parse(readFileSync(process.env.SMOKE_PERMISSIONS_PATH, 'utf8'));
    return params[0] === member.id ? [project(query, { ...member, is_admin: isAdmin })] : [];
  }
  if (/^SELECT id, name FROM users\s*$/i.test(query)) {
    return [{ id: member.id, name: member.name }];
  }
  if (/FROM\s+settings/i.test(query)) return [{ value: '0700000000' }];
  if (/users.balance/i.test(query)) return [{ balance: member.balance }];
  if (/average_streck_per_day/i.test(query)) return [{ average_streck_per_day: '0' }];
  if (/SUM\(num_streck\)/i.test(query)) return [{ streck_count: '0' }];
  if (/WITH matching AS NOT MATERIALIZED .*FROM events/i.test(query)) {
    return [
      {
        current_page: '1',
        total_pages: '1',
        id: '00000000-0000-4000-8000-000000000013',
        name: 'Fixture Listed Event',
        date: '2099-12-01',
        type: 4,
      },
    ];
  }
  if (/WITH matching AS NOT MATERIALIZED/i.test(query)) {
    return [
      {
        current_page: '1',
        total_pages: '1',
        item: JSON.stringify({ id: 1, name: 'Fixture Soda', price: 20, price_l2: 15, type: 4 }),
      },
    ];
  }
  if (/FROM\s+events|JOIN\s+streck/i.test(query)) return [];
  if (/^UPDATE users SET name/i.test(query)) {
    assert.equal(params.at(-1), member.id);
    member.name = params[0];
    const password = /\bpassword = \$(\d+)/i.exec(query);
    if (password) member.password = params[Number(password[1]) - 1];
    return [{ id: member.id }];
  }
  throw new Error(`Unexpected SQL in smoke test: ${query}`);
}

function leaderboardResponse() {
  const entries = JSON.stringify([
    { id: member.id, nickname: 'Fixture Leader', role: member.role, streckCount: '7' },
  ]);
  return Response.json({
    command: 'SELECT',
    rowCount: 1,
    fields: [
      { name: 'allTime', dataTypeID: 3802 },
      { name: 'thisYear', dataTypeID: 3802 },
      { name: 'recent', dataTypeID: 3802 },
      { name: 'allTimeTotal', dataTypeID: 25 },
      { name: 'yearTotal', dataTypeID: 25 },
      { name: 'averagePerDay', dataTypeID: 701 },
    ],
    rows: [[entries, entries, entries, '7', '7', '0.02']],
  });
}

function streckaAccountResponse({ params }) {
  assert.deepEqual(params, [member.id]);
  const permissionsPath = process.env.SMOKE_PERMISSIONS_PATH;
  const role = permissionsPath
    ? JSON.parse(require('node:fs').readFileSync(permissionsPath, 'utf8')).role
    : member.role;
  const balance = ['Marskalk', 'WraQ', 'Qnekt'].includes(role);
  const skold = ['Marskalk', 'WraQ', 'Killing'].includes(role);
  const flipper = ['Marskalk', 'WraQ'].includes(role);
  const rows =
    balance || skold || flipper
      ? [
          [
            balance ? member.balance : null,
            balance ? '0' : null,
            balance ? '0700000000' : null,
            skold ? 't' : 'f',
            skold ? 'Fixture Shield' : null,
            flipper ? 't' : 'f',
            flipper ? 'Fixture Flipper' : null,
          ],
        ]
      : [];
  return Response.json({
    command: 'SELECT',
    rowCount: rows.length,
    fields: [
      { name: 'balance', dataTypeID: 23 },
      { name: 'streckCount', dataTypeID: 25 },
      { name: 'swishNumber', dataTypeID: 25 },
      { name: 'showSkold', dataTypeID: 16 },
      { name: 'skoldCode', dataTypeID: 25 },
      { name: 'showFlipper', dataTypeID: 16 },
      { name: 'flipperCode', dataTypeID: 25 },
    ],
    rows,
  });
}

function scheduleResponse([userId, since]) {
  assert.equal(userId, member.id);
  if (since !== undefined) assert.match(since, /^\d{4}-\d{2}-\d{2}$/);
  const rows = [
    ['00000000-0000-4000-8000-000000000011', 'Fixture Upcoming Shift', '2099-12-01', '4', '18:00'],
  ];
  if (since === undefined) {
    rows.push([
      '00000000-0000-4000-8000-000000000012',
      'Fixture Past Shift',
      '2020-12-01',
      '4',
      '18:00',
    ]);
  }
  return Response.json({
    command: 'SELECT',
    rowCount: rows.length,
    fields: [
      { name: 'id', dataTypeID: 2950 },
      { name: 'name', dataTypeID: 25 },
      { name: 'date', dataTypeID: 1082 },
      { name: 'type', dataTypeID: 23 },
      { name: 'start_work_time', dataTypeID: 25 },
    ],
    rows,
  });
}

const fetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (url.hostname !== 'api.example.test') return fetch(input, init);
  const connection = new URL(new Headers(init.headers).get('neon-connection-string'));
  if (
    connection.searchParams
      .get('application_name')
      ?.startsWith('pkg:npm/%40neondatabase/serverless@')
  ) {
    connection.searchParams.delete('application_name');
  }
  assert.equal(connection.href, new URL(process.env.POSTGRES_URL).href);
  if (/WITH counts_by_user AS/i.test(init.body)) return leaderboardResponse();
  if (/AS visible_settings/i.test(init.body)) return streckaAccountResponse(JSON.parse(init.body));
  const { query, params } = JSON.parse(init.body);
  const normalized = query.replaceAll('"', '').replace(/\s+/g, ' ').trim();
  if (/= ANY\(events.workers\)/i.test(normalized)) return scheduleResponse(params);
  const rows = queryRows(normalized, params);
  const columns = Object.keys(rows[0] ?? {});
  const fieldType = (value) => {
    if (typeof value === 'boolean') return 16;
    if (typeof value === 'number') return 23;
    if (Array.isArray(value)) return 1009;
    return 25;
  };
  const encodeValue = (value) => {
    if (typeof value === 'boolean') return value ? 't' : 'f';
    if (Array.isArray(value)) return `{${value.join(',')}}`;
    return value;
  };
  return Response.json({
    command: /^UPDATE/i.test(query.trim()) ? 'UPDATE' : 'SELECT',
    rowCount: rows.length,
    fields: columns.map((name) => ({
      name,
      dataTypeID:
        name === 'item' || (name === 'workers' && typeof rows[0][name] === 'string')
          ? 3802
          : name === 'date'
            ? 1082
            : fieldType(rows[0][name]),
    })),
    rows: rows.map((row) => columns.map((name) => encodeValue(row[name]))),
  });
};
