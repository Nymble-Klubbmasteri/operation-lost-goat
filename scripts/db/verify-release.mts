import { setTimeout as delay } from 'node:timers/promises';

const workflow =
  'https://api.github.com/repos/Nymble-Klubbmasteri/operation-lost-goat/actions/workflows/production-migrations.yml/runs';

export async function verifyRelease(
  env: Record<string, string | undefined> = process.env,
  request = fetch,
  wait: (ms: number) => Promise<unknown> = delay,
) {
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

    const { workflow_runs: runs } = (await response.json()) as {
      workflow_runs: { head_sha: string; status: string; conclusion: string | null }[];
    };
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

if (import.meta.main) await verifyRelease();
