/** @type {import('next').NextConfig} */
const nextConfig = {
  // Oxlint runs in the build script; disable Next 14's built-in ESLint runner.
  eslint: { ignoreDuringBuilds: true },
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

export default nextConfig;
