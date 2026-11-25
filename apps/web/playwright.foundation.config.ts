import { defineConfig } from '@playwright/test';
import preview from './playwright.config';
export default defineConfig({
  ...preview,
  testDir: './e2e-foundation',
  timeout: 180000, // Includes observed cold Next.js development compilation; assertions remain bounded.
  outputDir: '../../.cache/phase1-playwright-artifacts',
  reporter: [['list'], ['json', { outputFile: '../../.cache/phase1-browser-results.json' }]],
  webServer: [
    {
      command: 'npm run dev:api --prefix ../..',
      url: 'http://127.0.0.1:4000/api/v1/health/live',
      reuseExistingServer: !process.env.CI,
      timeout: 60000,
    },
    {
      command: 'npm run dev',
      url: 'http://127.0.0.1:3000',
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
    },
  ],
});
