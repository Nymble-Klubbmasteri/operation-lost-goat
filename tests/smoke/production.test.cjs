const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { join } = require('node:path');
const { test } = require('node:test');

const buildEnv = {
  PATH: process.env.PATH,
  NEXT_FONT_GOOGLE_MOCKED_RESPONSES: join(__dirname, 'fonts.cjs'),
  NEXT_TELEMETRY_DISABLED: '1',
};

const root = join(__dirname, '../..');
const next = require.resolve('next/dist/bin/next');
const env = {
  ...buildEnv,
  NODE_OPTIONS: `--require="${join(__dirname, 'database.cjs')}"`,
  POSTGRES_URL:
    'postgresql://fixture:fixture@nkm-fixture-pooler.example.test/fixture?sslmode=require',
  AUTH_SECRET: 'fictional-smoke-test-secret-for-sessions-only',
  AUTH_TRUST_HOST: 'true',
  GCS_KEY_BASE64: 'e30=',
  GCS_BUCKET_NAME: 'nkm-fixture',
};

function decodeAttribute(value) {
  const entities = { amp: '&', quot: '"', apos: "'", '#x27': "'", lt: '<', gt: '>' };
  return value.replace(/&([^;]+);/g, (original, entity) => entities[entity] ?? original);
}

function actionForm(html, marker) {
  const form = html.match(/<form\b[\s\S]*?<\/form>/g)?.find((item) => item.includes(marker));
  assert.ok(form, `Expected a rendered form containing ${marker}`);
  const fields = new FormData();
  for (const match of form.matchAll(/<input\b[^>]*\bname="(\$ACTION_[^"]+)"[^>]*>/g)) {
    const value = match[0].match(/\bvalue="([^"]*)"/)?.[1] ?? '';
    fields.append(decodeAttribute(match[1]), decodeAttribute(value));
  }
  assert.ok([...fields].length, 'Expected server action fields from React');
  return fields;
}

async function startServer(t) {
  const server = spawn(
    process.execPath,
    [next, 'start', '--hostname', '127.0.0.1', '--port', '0'],
    {
      cwd: root,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let output = '';
  let passed = false;
  t.after(() => {
    server.kill();
    if (!passed) t.diagnostic(output);
  });
  const origin = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Next did not start in time')), 10_000);
    server.once('error', reject);
    server.once('exit', (code) => reject(new Error(`Next exited with code ${code}`)));
    server.once('exit', () => clearTimeout(timer));
    server.stderr.on('data', (data) => (output += data));
    server.stdout.on('data', (data) => {
      output += data;
      const address = output.match(/http:\/\/127\.0\.0\.1:[1-9]\d*/)?.[0];
      if (address && output.includes('Ready in')) {
        clearTimeout(timer);
        resolve(address);
      }
    });
  });
  return { origin, pass: () => (passed = true) };
}

test(
  'production build supports sign-in, profile changes, image optimization and sign-out',
  { timeout: 120_000 },
  async (t) => {
    const build = spawnSync(process.execPath, [next, 'build'], {
      cwd: root,
      env: buildEnv,
      encoding: 'utf8',
      timeout: 90_000,
    });
    assert.ifError(build.error);
    assert.equal(build.status, 0, build.stdout + build.stderr);
    const server = await startServer(t);
    let session = '';
    async function request(path, body) {
      const headers = { origin: server.origin };
      if (session) headers.cookie = session;
      const response = await fetch(server.origin + path, {
        body,
        method: body ? 'POST' : 'GET',
        headers,
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
      }).catch((error) => {
        throw new Error(`${body ? 'POST' : 'GET'} ${path} failed`, { cause: error });
      });
      for (const cookie of response.headers.getSetCookie()) {
        if (cookie.startsWith('authjs.session-token=')) {
          session = /\bMax-Age=0\b/i.test(cookie) ? '' : cookie.split(';')[0];
        }
      }
      return response;
    }

    const homeDuringOutage = await request('/');
    assert.equal(homeDuringOutage.status, 200);
    const homeDuringOutageHtml = await homeDuringOutage.text();
    assert.match(homeDuringOutageHtml, /Logga in/);
    assert.doesNotMatch(homeDuringOutageHtml, /Fixture Public Event/);

    const homeAfterRecovery = await request('/');
    assert.equal(homeAfterRecovery.status, 200);
    assert.match(await homeAfterRecovery.text(), /Fixture Public Event/);

    const anonymous = await request('/dashboard');
    assert.equal(anonymous.status, 307);
    assert.equal(new URL(anonymous.headers.get('location'), server.origin).pathname, '/login');

    const login = await request('/login');
    assert.equal(login.status, 200);
    const loginForm = actionForm(await login.text(), 'name="email"');
    loginForm.set('email', 'fixture@example.test');
    loginForm.set('password', 'wrong-password');
    const invalid = await request('/login', loginForm);
    assert.equal(invalid.status, 200);
    assert.match(await invalid.text(), /Invalid credentials\./);
    assert.equal(session, '');

    loginForm.set('password', 'fixture-passphrase');
    assert.equal((await request('/login', loginForm)).status, 303);
    assert.ok(session);
    const dashboard = await request('/dashboard');
    assert.equal(dashboard.status, 200);
    const dashboardHtml = await dashboard.text();
    assert.match(dashboardHtml, /Strecka/);
    assert.equal((await request('/api/admin/export')).status, 404);

    const profile = await request('/dashboard/profile');
    assert.equal(profile.status, 200);
    const profileHtml = await profile.text();
    assert.match(profileHtml, /Fixture Member/);
    const profileForm = actionForm(profileHtml, 'name="food_pref"');
    for (const [field, value] of Object.entries({
      name: 'Fixture Updated',
      email: 'fixture@example.test',
      password: '',
      nickname: 'Fixture',
      likes: '',
      dislikes: '',
      food_pref: '',
    })) {
      profileForm.set(field, value);
    }
    const saved = await request('/dashboard/profile', profileForm);
    assert.equal(saved.status, 200);
    // Verify the visible confirmation as it arrives, then verify the persisted read below.
    let savedHtml = '';
    for await (const chunk of saved.body) {
      savedHtml += Buffer.from(chunk).toString();
      if (savedHtml.includes('Profilen uppdaterades!')) break;
    }
    assert.match(savedHtml, /Profilen uppdaterades!/);
    assert.match(await (await request('/dashboard/profile')).text(), /Fixture Updated/);

    const image = await request('/_next/image?url=%2Fnkm%2Fskold.png&w=128&q=75');
    assert.equal(image.status, 200);
    assert.match(image.headers.get('content-type'), /^image\//);
    assert.equal(
      (await require('sharp')(Buffer.from(await image.arrayBuffer())).metadata()).width,
      128,
    );

    const logout = actionForm(dashboardHtml, '$ACTION_ID_');
    assert.equal((await request('/dashboard', logout)).status, 303);
    assert.equal(session, '');
    assert.equal((await request('/dashboard')).status, 307);
    server.pass();
  },
);
