import { setTimeout as delay } from 'node:timers/promises';

const workflow =
  'https://api.github.com/repos/Nymble-Klubbmasteri/operation-lost-goat/actions/workflows/production-migrations.yml/runs';

/** @param {Record<string, string | undefined>} env
 * @param {typeof fetch} request
 * @param {(ms: number) => Promise<unknown>} wait
 */
export async function verifyRelease(env = process.env, request = fetch, wait = delay) {
  const target =
    env.VERCEL_TARGET_ENV ||
    env.NEXT_PUBLIC_VERCEL_TARGET_ENV ||
    env.VERCEL_ENV ||
    env.NEXT_PUBLIC_VERCEL_ENV;
  const branch = env.VERCEL_GIT_COMMIT_REF || env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_REF;
  const sha = env.VERCEL_GIT_COMMIT_SHA || env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA;
  if (
    target === 'preview' ||
    target === 'development' ||
    (branch && branch !== 'main' && env.VERCEL_GIT_PULL_REQUEST_ID)
  ) {
    return;
  }
  if (target !== 'production' || branch !== 'main' || !sha || !/^[0-9a-f]{40}$/.test(sha)) {
    throw new Error(
      'Production migration verification requires a Vercel Git deployment from main.',
    );
  }

  const url = new URL(workflow);
  url.search = new URLSearchParams({
    branch,
    event: 'push',
    head_sha: sha,
    per_page: '1',
  }).toString();

  for (let attempt = 0; attempt < 12; attempt++) {
    if (attempt > 0) await wait(10_000);

    const response = await request(url, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) {
      throw new Error('GitHub migration status request failed with HTTP ' + response.status + '.');
    }

    const { workflow_runs: runs } = await response.json();
    const run = runs[0];
    if (!run || run.status !== 'completed') continue;
    if (run.head_sha !== sha || run.conclusion !== 'success') {
      throw new Error('The production migration workflow did not succeed for ' + sha + '.');
    }

    console.log('Production migrations verified for ' + sha + '.');
    return sha;
  }

  throw new Error('Timed out waiting for the production migration workflow for ' + sha + '.');
}
