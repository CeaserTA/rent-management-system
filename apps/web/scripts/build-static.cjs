const { spawnSync } = require('node:child_process');
const path = require('node:path');

const env = {
  ...process.env,
  NEXT_STATIC_EXPORT: 'true',
  NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL ?? '',
};

const nextBin = path.resolve(__dirname, '../../../node_modules/next/dist/bin/next');
const result = spawnSync(process.execPath, [nextBin, 'build'], {
  cwd: path.resolve(__dirname, '..'),
  env,
  stdio: 'inherit',
});

process.exit(result.status ?? 1);
