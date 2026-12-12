import { PHASE_PRODUCTION_BUILD } from 'next/constants.js';
import { verifyRelease } from './scripts/db/verify-release.mjs';

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    // Tip 1: keep optimized image variants cached longer to reduce transformations/cache writes
    minimumCacheTTL: 2678400, // 31 days (seconds)
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'storage.googleapis.com',
        pathname: '/**', // allow all paths
      },
      {
        protocol: 'https',
        hostname: 'storage.cloud.google.com',
        pathname: '/**', // allow all paths
      },
    ],
  },
};

const uploadSourceMaps = Boolean(
  process.env.NEXT_PUBLIC_SENTRY_DSN &&
  process.env.SENTRY_AUTH_TOKEN &&
  process.env.SENTRY_ORG &&
  process.env.SENTRY_PROJECT,
);

export default async function configureNext(phase) {
  const config = { ...nextConfig };
  const vercelBuild =
    process.env.VERCEL ||
    process.env.VERCEL_TARGET_ENV ||
    process.env.NEXT_PUBLIC_VERCEL_TARGET_ENV ||
    process.env.VERCEL_ENV ||
    process.env.NEXT_PUBLIC_VERCEL_ENV;
  if (phase === PHASE_PRODUCTION_BUILD && vercelBuild) {
    const migrationCommit = await verifyRelease();
    if (migrationCommit) {
      config.headers = async () => [
        {
          source: '/',
          headers: [{ key: 'X-NKM-Migration-Commit', value: migrationCommit }],
        },
      ];
    }
  }

  return uploadSourceMaps
    ? (await import('@sentry/nextjs/config')).withSentryConfig(config, {
        suppressOnRouterTransitionStartWarning: true,
        telemetry: false,
      })
    : config;
}
