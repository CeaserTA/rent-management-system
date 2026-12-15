import type { NextConfig } from 'next';
const staticExport = process.env.NEXT_STATIC_EXPORT === 'true';
const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  devIndicators: false,
  ...(staticExport
    ? {
        output: 'export',
        images: { unoptimized: true },
      }
    : {
        distDir: process.env.RENTAL_NEXT_DIST_DIR ?? '.next',
      }),
};
export default config;
