const assert = require('node:assert/strict');
const { test } = require('node:test');
const { load } = require('./streck-action.cjs');

const id = '00000000-0000-4000-8000-000000000001';
const getAccess = (user, currentAdmin) => {
  const calls = [];
  const { canTestStreck } = load('streck-test-access', {
    '@/auth': { auth: async () => ({ user }) },
    '@vercel/postgres': {
      sql: async (_query, ...values) => {
        calls.push(values);
        return { rows: currentAdmin ? [{ allowed: true }] : [] };
      },
    },
  });
  return { canTestStreck, calls };
};

test('Strecka testing defaults off and requires an allowlisted current site admin', async (t) => {
  const before = process.env.STRECK_TEST_USER_IDS;
  t.after(() => {
    if (before === undefined) delete process.env.STRECK_TEST_USER_IDS;
    else process.env.STRECK_TEST_USER_IDS = before;
  });
  delete process.env.STRECK_TEST_USER_IDS;
  const developer = getAccess({ id, admin: 'Yes' }, true);
  assert.equal(await developer.canTestStreck(), false);
  assert.deepEqual(developer.calls, []);
  process.env.STRECK_TEST_USER_IDS = id;
  const otherAdmin = getAccess({ id: 'another-account', admin: 'Yes' }, true);
  assert.equal(await otherAdmin.canTestStreck(), false);
  assert.deepEqual(otherAdmin.calls, []);
  assert.equal(await getAccess(undefined, true).canTestStreck(), false);
  assert.equal(await getAccess({ id, admin: 'Yes' }, false).canTestStreck(), false);
  assert.equal(await developer.canTestStreck(), true);
  assert.deepEqual(developer.calls, [[id]]);
});

test('calling the test action without access never opens a database connection', async () => {
  const { testStreckPurchase } = load('streck-test-action', {
    '@vercel/postgres': { db: { connect: () => assert.fail('Unexpected connection') } },
    'next/navigation': {
      notFound: () => {
        throw new Error('Not found');
      },
    },
    './streck-sandbox': { runStreckSandbox: () => assert.fail('Unexpected sandbox run') },
    './streck-test-access': { canTestStreck: async () => false },
  });
  await assert.rejects(testStreckPurchase(1, id), /Not found/);
});
