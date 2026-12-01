import {defineConfig} from '@playwright/test';
import {existsSync} from 'node:fs';
import {join} from 'node:path';

const chromium = join(process.env.USERPROFILE ?? '', 'AppData/Local/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-win64/chrome-headless-shell.exe');

export default defineConfig({
  testDir: './tests',
  timeout: 90000,
  expect: {timeout: 10000},
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['json', {outputFile: '../../.cache/landing/browser-results.json'}]],
  outputDir: '../../.cache/landing/browser-artifacts',
  use: {
    baseURL: 'http://127.0.0.1:3001',
    viewport: {width: 1366, height: 1000},
    launchOptions: {executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || (existsSync(chromium) ? chromium : undefined)},
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {command: 'npm run dev', url: 'http://127.0.0.1:3001', reuseExistingServer: true, timeout: 120000},
});
