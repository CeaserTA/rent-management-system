import type { NextConfig } from 'next';
const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  devIndicators: false,
  distDir: process.env.RENTAL_NEXT_DIST_DIR ?? '.next',
};
export default config;
