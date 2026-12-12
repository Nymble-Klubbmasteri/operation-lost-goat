import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const repository = 'https://api.github.com/repos/Nymble-Klubbmasteri/operation-lost-goat';

/** @param {URL} url
 * @param {typeof fetch} request
 */
async function githubStatus(url, request) {
  const response = await request(url, {
    headers: { Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) {
    throw new Error(
      'GitHub deployment verification request failed with HTTP ' + response.status + '.',
    );
  }
  return response.json();
}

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
  if (target === 'preview' || target === 'development') return;

  const branch = env.VERCEL_GIT_COMMIT_REF || env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_REF;
  const sha =
    env.VERCEL_GIT_COMMIT_SHA ||
    env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ||
    execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) {
    throw new Error('Production migration verification requires a Git commit SHA.');
  }

  if (target !== 'production' || (branch && branch !== 'main')) {
    // The GitHub integration records its deployment even when the build omits its target.
    const url = new URL(repository + '/deployments');
    url.searchParams.set('sha', sha);
    const deployments = await githubStatus(url, request);
    const vercel = deployments.filter(
      (deployment) => deployment.creator?.login === 'vercel[bot]' && deployment.sha === sha,
    );
    if (!vercel.some(({ environment }) => environment === 'Production')) {
      if (vercel.some(({ environment }) => environment === 'Preview')) return;
      throw new Error('Could not verify the Vercel deployment target for ' + sha + '.');
    }
  }

  const url = new URL(repository + '/actions/workflows/production-migrations.yml/runs');
  url.search = new URLSearchParams({
    branch: 'main',
    event: 'push',
    head_sha: sha,
    per_page: '1',
  }).toString();

  for (let attempt = 0; attempt < 12; attempt++) {
    if (attempt > 0) await wait(10_000);

    const { workflow_runs: runs } = await githubStatus(url, request);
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
