// The production build uses the real Neon client. Reply only to this fixture's HTTP queries.
const assert = require('node:assert/strict');

let upcomingEventReads = 0;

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
  if (/FROM events WHERE \(type = 1 OR type = 2\)/i.test(query)) {
    if (upcomingEventReads++ === 0) throw new Error('Temporary event fixture outage');
    return [{ name: 'Fixture Public Event', date: '2099-01-02' }];
  }
  if (/FROM\s+events|JOIN\s+streck/i.test(query)) return [];
  if (/UPDATE users SET name/i.test(query)) {
    assert.equal(params.at(-1), member.id);
    member.name = params[0];
    return [];
  }
  throw new Error(`Unexpected SQL in smoke test: ${query}`);
}

const fetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (url.hostname !== 'api.example.test') return fetch(input, init);
  assert.equal(new Headers(init.headers).get('neon-connection-string'), process.env.POSTGRES_URL);
  const { query, params } = JSON.parse(init.body);
  const rows = queryRows(query.replace(/\s+/g, ' '), params);
  const columns = Object.keys(rows[0] ?? {});
  return Response.json({
    command: /^UPDATE/i.test(query.trim()) ? 'UPDATE' : 'SELECT',
    rowCount: rows.length,
    fields: columns.map((name) => ({ name, dataTypeID: 25 })),
    rows: rows.map((row) => columns.map((name) => row[name])),
  });
};
