import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const workflow =
  'https://api.github.com/repos/Nymble-Klubbmasteri/operation-lost-goat/actions/workflows/production-migrations.yml/runs';

/** @param {Record<string, string | undefined>} env
 * @param {typeof fetch} request
 * @param {(ms: number) => Promise<unknown>} wait
 */
export async function verifyRelease(env = process.env, request = fetch, wait = delay) {
  const { VERCEL_ENV: target, VERCEL_GIT_COMMIT_REF: branch, VERCEL_GIT_COMMIT_SHA: sha } = env;
  if (target === 'preview' || target === 'development') return;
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
    return;
  }

  throw new Error('Timed out waiting for the production migration workflow for ' + sha + '.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const {
    VERCEL_ENV,
    VERCEL_TARGET_ENV,
    NEXT_PUBLIC_VERCEL_ENV,
    VERCEL_GIT_COMMIT_REF,
    NEXT_PUBLIC_VERCEL_GIT_COMMIT_REF,
    VERCEL_GIT_COMMIT_SHA,
    NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA,
  } = process.env;
  const target = VERCEL_ENV || NEXT_PUBLIC_VERCEL_ENV || VERCEL_TARGET_ENV;

  if (target !== 'preview' && target !== 'development') {
    const branch =
      VERCEL_GIT_COMMIT_REF ||
      NEXT_PUBLIC_VERCEL_GIT_COMMIT_REF ||
      execFileSync('git', ['symbolic-ref', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
    const sha =
      VERCEL_GIT_COMMIT_SHA ||
      NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ||
      execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    await verifyRelease({
      VERCEL_ENV: target || (branch === 'main' ? 'production' : 'preview'),
      VERCEL_GIT_COMMIT_REF: branch,
      VERCEL_GIT_COMMIT_SHA: sha,
    });
  }
}
