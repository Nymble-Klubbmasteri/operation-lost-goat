import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { drizzleReads } from './drizzle-database.ts';
import { loadStreckAction } from './streck-action.ts';

const session = { user: { id: randomUUID() } };

test('unauthenticated or invalid purchases do not hit the database', async () => {
  let calls = 0;
  const database = drizzleReads(async () => {
    calls++;
    return { rows: [] };
  });
  await assert.rejects(loadStreckAction(async () => null, database)(1, randomUUID()), /sign in/);
  // The action can receive untyped input from a stale or malformed form submission.
  const buy = loadStreckAction(async () => session, database) as (
    amount: unknown,
    id: string,
  ) => Promise<{ id: string }>;
  for (const amount of [0, -1, 1.5, 1001, NaN, '777']) {
    await assert.rejects(buy(amount, randomUUID()), /Invalid streck purchase/);
  }
  await assert.rejects(buy(1, 'not-a-uuid'), /Invalid streck purchase/);
  assert.equal(calls, 0);
});

test('a normal purchase returns a receipt after one database query', async () => {
  const purchaseId = randomUUID();
  const calls: unknown[][] = [];
  const buy = loadStreckAction(
    async () => session,
    drizzleReads(async (_query, values) => {
      calls.push(values);
      return { rows: [{ id: purchaseId }] };
    }),
  );
  assert.deepEqual(await buy(1, purchaseId), { id: purchaseId });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], session.user.id);
});
