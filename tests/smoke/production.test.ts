import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import sharp from 'sharp';

const memberId = '00000000-0000-4000-8000-000000000001';
const directory = import.meta.dirname;
const root = join(directory, '../..');
const next = createRequire(import.meta.url).resolve('next/dist/bin/next');
const env = {
  PATH: process.env.PATH,
  NODE_ENV: 'production' as const,
  TZ: 'UTC',
  NODE_OPTIONS: `--require="${join(directory, 'database.cjs')}"`,
  NEXT_FONT_GOOGLE_MOCKED_RESPONSES: join(directory, 'fonts.cjs'),
  NEXT_TELEMETRY_DISABLED: '1',
  POSTGRES_URL:
    'postgresql://fixture:fixture@nkm-fixture-pooler.example.test/fixture?sslmode=require',
  AUTH_SECRET: 'fictional-smoke-test-secret-for-sessions-only',
  AUTH_TRUST_HOST: 'true',
  GCS_KEY_BASE64: 'e30=',
  GCS_BUCKET_NAME: 'nkm-fixture',
};

function decodeAttribute(value: string) {
  const entities: Record<string, string> = {
    amp: '&',
    quot: '"',
    apos: "'",
    '#x27': "'",
    lt: '<',
    gt: '>',
  };
  return value.replace(/&([^;]+);/g, (original, entity) => entities[entity] ?? original);
}

function actionForm(html: string, marker: string) {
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

async function startServer(t: TestContext, serverEnv: NodeJS.ProcessEnv) {
  const server = spawn(
    process.execPath,
    [next, 'start', '--hostname', '127.0.0.1', '--port', '0'],
    {
      cwd: root,
      env: serverEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let output = '';
  let passed = false;
  t.after(() => {
    server.kill();
    if (!passed) t.diagnostic(output);
  });
  const origin = await new Promise<string>((resolve, reject) => {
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
  'production build refreshes session permissions and supports account flows',
  { timeout: 120_000 },
  async (t) => {
    const fixtureDir = mkdtempSync(join(tmpdir(), 'nkm-smoke-'));
    t.after(() => rmSync(fixtureDir, { recursive: true, force: true }));
    const permissionsPath = join(fixtureDir, 'permissions.json');
    const eventPath = join(fixtureDir, 'event.json');
    const setPermissions = (permissions: { role: string; isAdmin: boolean }) =>
      writeFileSync(permissionsPath, JSON.stringify(permissions));
    const event = {
      id: '00000000-0000-4000-8000-000000000002',
      name: 'Fixture Paid Shift',
      type: 4,
      date: '2020-01-01',
      start_work_time: '10:00',
      workers: [memberId],
    };
    const setEvent = (overrides: Partial<typeof event> = {}) =>
      writeFileSync(eventPath, JSON.stringify({ ...event, ...overrides }));
    setPermissions({ role: 'Qnekt', isAdmin: false });
    setEvent();
    const serverEnv = {
      ...env,
      SMOKE_PERMISSIONS_PATH: permissionsPath,
      SMOKE_EVENT_PATH: eventPath,
    };
    const build = spawnSync(process.execPath, [next, 'build'], {
      cwd: root,
      env: serverEnv,
      encoding: 'utf8',
      timeout: 90_000,
    });
    assert.ifError(build.error);
    assert.equal(build.status, 0, build.stdout + build.stderr);
    const server = await startServer(t, serverEnv);
    let session = '';
    async function request(path: string, body?: FormData) {
      const headers = new Headers({ origin: server.origin });
      if (session) headers.set('cookie', session);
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

    const anonymous = await request('/dashboard');
    assert.equal(anonymous.status, 307);
    const loginLocation = anonymous.headers.get('location');
    assert.ok(loginLocation);
    assert.equal(new URL(loginLocation, server.origin).pathname, '/login');
    assert.equal((await request('/api/session/permissions')).status, 401);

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
    assert.match(dashboardHtml, /Fixture Leader/);
    assert.match(dashboardHtml, /High Score Senaste 24 Timmar/);
    assert.match(dashboardHtml, /Ditt saldo/);
    assert.match(dashboardHtml, /100 kr/);
    assert.match(dashboardHtml, /0700000000/);
    assert.match(dashboardHtml, /Strecka/);
    assert.doesNotMatch(dashboardHtml, /Administrera Event|Kod till Flipper/);
    const exportRoute = '/api/admin/export?date_from=2026-01-01&date_to=2026-01-02';
    assert.equal((await request(exportRoute)).status, 404);

    setPermissions({ role: 'Marskalk', isAdmin: true });
    const granted = await request('/api/session/permissions');
    assert.equal(granted.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await granted.json(), { role: 'Marskalk', isAdmin: true });
    const grantedDashboard = await (await request('/dashboard')).text();
    assert.match(grantedDashboard, /Administrera Event/);
    assert.match(grantedDashboard, /Kod till Flipper/);
    const exported = await request(exportRoute);
    assert.equal(exported.status, 200);
    assert.deepEqual(await exported.json(), [
      {
        id: '00000000-0000-4000-8000-000000000014',
        name: 'Fixture Paid Event',
        date: '2026-01-02T00:00:00.000Z',
        type: 4,
        workers: [],
        start_work_time: '10:00',
        end_work_time: '12:00',
        payment: 200,
      },
    ]);
    const createUserPage = await request('/dashboard/admin/users/create');
    const staleCreateUserForm = actionForm(await createUserPage.text(), 'name="isAdmin"');
    for (const [field, value] of Object.entries({
      name: 'New Admin',
      email: 'new-admin@example.test',
      password: 'fictional-password',
      balance: '0',
      role: 'Qnekt',
      isAdmin: 'true',
      title: '',
      nickname: '',
    })) {
      staleCreateUserForm.set(field, value);
    }
    const newAdmin = await request('/dashboard/admin/users/create', staleCreateUserForm);
    assert.equal(newAdmin.status, 303);
    assert.equal(
      new URL(newAdmin.headers.get('location') ?? '', server.origin).pathname,
      '/dashboard/admin/users',
    );

    setPermissions({ role: 'Qnekt', isAdmin: false });
    const revoked = await request('/api/session/permissions');
    assert.deepEqual(await revoked.json(), { role: 'Qnekt', isAdmin: false });
    assert.doesNotMatch(
      await (await request('/dashboard')).text(),
      /Administrera Event|Kod till Flipper/,
    );
    assert.equal((await request(exportRoute)).status, 404);
    const staleAdminSubmission = await request(
      '/dashboard/admin/users/create',
      staleCreateUserForm,
    );
    assert.equal(staleAdminSubmission.status, 303);
    assert.equal(
      new URL(staleAdminSubmission.headers.get('location') ?? '', server.origin).pathname,
      '/dashboard',
    );

    // Existing cookies can still contain the original admin and role claims.
    const signedInSession = session;
    const { encode } = await import('next-auth/jwt');
    const legacyToken = await encode({
      token: { id: memberId, role: 'Marskalk', admin: 'Yes' },
      secret: serverEnv.AUTH_SECRET,
      salt: 'authjs.session-token',
    });
    session = `authjs.session-token=${legacyToken}`;
    assert.deepEqual(await (await request('/api/session/permissions')).json(), {
      role: 'Qnekt',
      isAdmin: false,
    });
    assert.equal((await request(exportRoute)).status, 404);
    session = signedInSession;

    const catalogue = await request('/dashboard/items?query=fixture');
    assert.equal(catalogue.status, 200);
    assert.match(await catalogue.text(), /Fixture Soda/);

    const events = await request('/dashboard/events?query=fixture');
    assert.equal(events.status, 200);
    assert.match(await events.text(), /Fixture Listed Event/);

    const schedule = await request('/dashboard/schedule');
    assert.equal(schedule.status, 200);
    const scheduleHtml = await schedule.text();
    assert.match(scheduleHtml, /Fixture Upcoming Shift/);
    assert.doesNotMatch(scheduleHtml, /Fixture Past Shift|\/report\//);
    assert.match(scheduleHtml, /href="\/dashboard\/schedule\?view=all"[^>]*>Visa tidigare event/);

    for (const search of ['view=invalid', 'view=all&view=upcoming']) {
      const fallbackSchedule = await request(`/dashboard/schedule?${search}`);
      assert.equal(fallbackSchedule.status, 200);
      const fallbackHtml = await fallbackSchedule.text();
      assert.match(fallbackHtml, /Fixture Upcoming Shift/);
      assert.doesNotMatch(fallbackHtml, /Fixture Past Shift/);
    }

    const history = await request('/dashboard/schedule?view=all');
    assert.equal(history.status, 200);
    const historyHtml = await history.text();
    assert.match(historyHtml, /Fixture Upcoming Shift/);
    assert.match(historyHtml, /Fixture Past Shift/);
    assert.match(
      historyHtml,
      /href="\/dashboard\/events\/00000000-0000-4000-8000-000000000012\/report\//,
    );
    assert.match(historyHtml, /href="\/dashboard\/schedule"[^>]*>Dölj tidigare event/);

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
    assert.ok(saved.body);
    const reader = saved.body.getReader();
    const decoder = new TextDecoder();
    try {
      while (!savedHtml.includes('Profilen uppdaterades!')) {
        const { done, value } = await reader.read();
        if (done) break;
        savedHtml += decoder.decode(value, { stream: true });
      }
    } finally {
      await reader.cancel();
    }
    assert.match(savedHtml, /Profilen uppdaterades!/);
    assert.match(await (await request('/dashboard/profile')).text(), /Fixture Updated/);

    const reportRoute = `/dashboard/events/${event.id}/report/${memberId}`;
    const reportPage = await request(reportRoute);
    assert.equal(reportPage.status, 200);
    const reportForm = actionForm(await reportPage.text(), 'name="start_time"');
    reportForm.set('start_time', '10:00');
    reportForm.set('end_time', '12:00');
    for (const changedEvent of [{ workers: [] }, { type: 2 }, { date: '2999-01-01' }]) {
      setEvent(changedEvent);
      const rejected = await request(reportRoute, reportForm);
      assert.equal(rejected.status, 303);
      assert.equal(
        new URL(rejected.headers.get('location') ?? '', server.origin).pathname,
        '/dashboard/schedule',
      );
    }
    setEvent();
    assert.equal((await request(reportRoute, reportForm)).status, 303);
    assert.match(await (await request(reportRoute)).text(), /value="12:00"/);

    const image = await request('/_next/image?url=%2Fnkm%2Fskold.png&w=128&q=75');
    assert.equal(image.status, 200);
    assert.match(image.headers.get('content-type') ?? '', /^image\//);
    assert.equal((await sharp(Buffer.from(await image.arrayBuffer())).metadata()).width, 128);

    profileForm.set('password', 'updated-fixture-passphrase');
    const passwordChanged = await request('/dashboard/profile', profileForm);
    assert.equal(passwordChanged.status, 200);
    assert.ok(session);
    assert.deepEqual(await (await request('/api/session/permissions')).json(), {
      role: 'Qnekt',
      isAdmin: false,
    });
    assert.match(await (await request('/dashboard/profile')).text(), /Fixture Updated/);

    const logout = actionForm(dashboardHtml, '$ACTION_ID_');
    assert.equal((await request('/dashboard', logout)).status, 303);
    assert.equal(session, '');
    assert.equal((await request('/dashboard')).status, 307);

    const loginAfterChange = await request('/login');
    const newLoginForm = actionForm(await loginAfterChange.text(), 'name="email"');
    newLoginForm.set('email', 'fixture@example.test');
    newLoginForm.set('password', 'fixture-passphrase');
    const oldPassword = await request('/login', newLoginForm);
    assert.equal(oldPassword.status, 200);
    assert.match(await oldPassword.text(), /Invalid credentials\./);
    assert.equal(session, '');
    newLoginForm.set('password', 'updated-fixture-passphrase');
    assert.equal((await request('/login', newLoginForm)).status, 303);
    assert.equal((await request('/api/session/permissions')).status, 200);
    server.pass();
  },
);
