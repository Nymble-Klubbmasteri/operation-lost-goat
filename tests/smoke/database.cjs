// The production build uses the real Neon client. Reply only to this fixture's HTTP queries.
const assert = require('node:assert/strict');

const member = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Fixture Member',
  email: 'fixture@example.test',
  // Precomputed bcrypt hash for the fictional password fixture-passphrase.
  password: '$2b$04$lvgKJ2V7gcTn6dFZZnkTue/hvQLKnlBAqNZm/8GGOgDP0gAVYaWoK',
  role: 'Marskalk',
  admin: 'No',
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

function queryRows(query, params) {
  if (/FROM users WHERE email/i.test(query)) return params[0] === member.email ? [member] : [];
  if (/FROM users\s+WHERE users.id/i.test(query)) return params[0] === member.id ? [member] : [];
  if (/FROM\s+settings/i.test(query)) return [{ value: '0700000000' }];
  if (/users.balance/i.test(query)) return [{ balance: member.balance }];
  if (/average_streck_per_day/i.test(query)) return [{ average_streck_per_day: '0' }];
  if (/SUM\(num_streck\)/i.test(query)) return [{ streck_count: '0' }];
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
  if (/UPDATE users SET name/i.test(query)) {
    assert.equal(params.at(-1), member.id);
    member.name = params[0];
    return [];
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

function scheduleResponse({ params }) {
  const [userId, includePast] = params;
  assert.equal(userId, member.id);
  assert.ok(['true', 'false'].includes(includePast));
  const rows = [
    ['00000000-0000-4000-8000-000000000011', 'Fixture Upcoming Shift', '2099-12-01', '4', '18:00'],
  ];
  if (includePast === 'true') {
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
      { name: 'date', dataTypeID: 25 },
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
  assert.equal(new Headers(init.headers).get('neon-connection-string'), process.env.POSTGRES_URL);
  if (/WITH counts_by_user AS/i.test(init.body)) return leaderboardResponse();
  if (/AS visible_settings/i.test(init.body)) return streckaAccountResponse(JSON.parse(init.body));
  if (/= ANY\(workers\)/i.test(init.body)) return scheduleResponse(JSON.parse(init.body));
  const { query, params } = JSON.parse(init.body);
  const rows = queryRows(query.replace(/\s+/g, ' '), params);
  const columns = Object.keys(rows[0] ?? {});
  return Response.json({
    command: /^UPDATE/i.test(query.trim()) ? 'UPDATE' : 'SELECT',
    rowCount: rows.length,
    fields: columns.map((name) => ({ name, dataTypeID: name === 'item' ? 3802 : 25 })),
    rows: rows.map((row) => columns.map((name) => row[name])),
  });
};
