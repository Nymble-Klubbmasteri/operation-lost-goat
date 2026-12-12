import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verifyRelease } from '../scripts/db/verify-release.mjs';

const sha = 'a'.repeat(40);
const production = {
  VERCEL_ENV: 'production',
  VERCEL_GIT_COMMIT_REF: 'main',
  VERCEL_GIT_COMMIT_SHA: sha,
};
const noWait = async () => {};
const noRequest: typeof fetch = async () => assert.fail('Unexpected GitHub request');

test('only production Git deployments from main check the migration workflow', async () => {
  await verifyRelease({ VERCEL_ENV: 'preview' }, noRequest);
  await verifyRelease({ ...production, VERCEL_TARGET_ENV: 'preview' }, noRequest);
  await verifyRelease(
    { ...production, VERCEL_GIT_COMMIT_REF: 'feature', VERCEL_GIT_PULL_REQUEST_ID: '58' },
    noRequest,
  );
  await assert.rejects(verifyRelease({}, noRequest), /requires a Vercel Git deployment/);
  await assert.rejects(
    verifyRelease({ ...production, VERCEL_GIT_COMMIT_REF: 'other' }, noRequest),
    /requires a Vercel Git deployment/,
  );
});

test('the release waits for the migration run for its exact commit', async () => {
  let requests = 0;
  let waits = 0;
  const verified = await verifyRelease(
    { ...production, VERCEL_GIT_PULL_REQUEST_ID: '58' },
    async (url) => {
      const request = new URL(String(url));
      assert.ok(request.pathname.endsWith('/production-migrations.yml/runs'));
      assert.equal(request.searchParams.get('head_sha'), sha);
      assert.equal(request.searchParams.get('branch'), 'main');
      assert.equal(request.searchParams.get('event'), 'push');
      requests++;
      return Response.json({
        workflow_runs: [
          {
            head_sha: sha,
            status: requests === 1 ? 'in_progress' : 'completed',
            conclusion: 'success',
          },
        ],
      });
    },
    async () => {
      waits++;
    },
  );
  assert.equal(verified, sha);
  assert.equal(requests, 2);
  assert.equal(waits, 1);
});

test('failure, an unrelated run, and a missing run block production', async () => {
  for (const run of [
    { head_sha: sha, status: 'completed', conclusion: 'failure' },
    { head_sha: 'b'.repeat(40), status: 'completed', conclusion: 'success' },
  ]) {
    await assert.rejects(
      verifyRelease(production, async () => Response.json({ workflow_runs: [run] }), noWait),
      /workflow did not succeed/,
    );
  }
  await assert.rejects(
    verifyRelease(production, async () => Response.json({ workflow_runs: [] }), noWait),
    /Timed out/,
  );
  await assert.rejects(
    verifyRelease(production, async () => new Response(null, { status: 429 }), noWait),
    /HTTP 429/,
  );
});
