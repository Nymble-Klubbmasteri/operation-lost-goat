const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const loadStreckAction = require('./streck-action.cjs');

const session = { user: { id: randomUUID() } };

test('unauthenticated or invalid purchases do not hit the database', async () => {
  let calls = 0;
  const sql = async () => calls++;
  await assert.rejects(loadStreckAction(async () => null, sql)(1, randomUUID()), /sign in/);
  const buy = loadStreckAction(async () => session, sql);
  for (const amount of [0, -1, 1.5, 1001, NaN, '777']) {
    await assert.rejects(buy(amount, randomUUID()), /Invalid streck purchase/);
  }
  await assert.rejects(buy(1, 'not-a-uuid'), /Invalid streck purchase/);
  assert.equal(calls, 0);
});

test('a normal purchase returns a receipt after one database query', async () => {
  const purchaseId = randomUUID();
  const calls = [];
  const buy = loadStreckAction(
    async () => session,
    async (_query, ...values) => {
      calls.push(values);
      return { rows: [{ id: purchaseId }] };
    },
  );
  assert.deepEqual(await buy(1, purchaseId), { id: purchaseId });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], session.user.id);
});
