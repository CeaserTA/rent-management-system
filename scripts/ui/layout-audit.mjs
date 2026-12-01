/** Presentation regression audit. No domain writes, seeding, or production credentials.
 * Run from repository root:
 * node scripts/ui/layout-audit.mjs before|after
 * Optional: LAYOUT_BASE_URL, LAYOUT_FIXTURE (synthetic-only JSON),
 * LAYOUT_STORAGE_STATE (private Playwright session), LAYOUT_PAGES (comma-separated).
 * Outputs are private/generated files under .cache/layout-audit; never commit sessions.
 */
import { chromium } from '@playwright/test';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

if (process.argv.includes('--support-tickets') || process.argv.includes('--support')) {
  await import('./support-ticket-audit.mjs');
  process.exit(0);
}


const stage = process.argv[2];
if (!['before', 'after'].includes(stage)) throw Error('Specify before or after.');
const baseURL = process.env.LAYOUT_BASE_URL || 'http://127.0.0.1:3000';
if (!['127.0.0.1', 'localhost'].includes(new URL(baseURL).hostname)) {
  throw Error('This audit is for the local application only.');
}
const output = resolve('.cache/layout-audit', stage);
mkdirSync(output, { recursive: true });
if (stage === 'before') {
  for (const file of ['globals.css', 'property-workspace.tsx', 'finance-workspace.tsx', 'lease-workspace.tsx', 'connected.tsx', 'ui.tsx']) {
    const source = resolve('apps/web/src', file.endsWith('.css') ? 'app' : 'components', file);
    copyFileSync(source, resolve(output, '..', file + '.baseline'));
  }
}
const pages = [
  ['overview', 'Dashboard'], ['properties', 'Properties'], ['tenants', 'Tenants'],
  ['leases', 'Leases'], ['invoices', 'Invoices'], ['payments', 'Cash records'],
  ['deposits', 'Deposits'], ['expenses', 'Expenses'], ['approvals', 'Approvals'],
  ['move-outs', 'Move-outs'], ['reports', 'Reports'], ['notifications', 'Notifications'],
  ['team', 'Team & access'], ['audit', 'Activity & audit'], ['settings', 'Settings'],
].filter(([id]) => !process.env.LAYOUT_PAGES || process.env.LAYOUT_PAGES.split(',').includes(id));
const localChrome = join(process.env.USERPROFILE || '', 'AppData/Local/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-win64/chrome-headless-shell.exe');
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || (existsSync(localChrome) ? localChrome : undefined), timeout: 30000 });
const results = [];
try {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 1000 },
    ...(process.env.LAYOUT_STORAGE_STATE ? { storageState: process.env.LAYOUT_STORAGE_STATE } : {}),
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  let activeReads = 0;
  let lastRead = Date.now();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const isAPI = request => request.url().includes('/api/v1/') && request.method() === 'GET';
  page.on('request', request => { if (isAPI(request)) { activeReads++; lastRead = Date.now(); } });
  for (const event of ['requestfinished', 'requestfailed']) page.on(event, request => {
    if (isAPI(request)) { activeReads--; lastRead = Date.now(); }
  });
  async function settle() {
    await page.waitForFunction(() => !document.querySelector('.invoice-loading-banner'));
    const until = Date.now() + 30000;
    while ((activeReads > 0 || Date.now() - lastRead < 500) && Date.now() < until) await page.waitForTimeout(100);
    if (activeReads) throw Error('API reads did not settle.');
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map(img => img.decode().catch(() => {})));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
  }
  if (!process.env.LAYOUT_STORAGE_STATE) {
    const fixture = JSON.parse(readFileSync(process.env.LAYOUT_FIXTURE || '.cache/phase6/fixtures.json', 'utf8'));
    if (!String(fixture.label).startsWith('SYNTHETIC_')) throw Error('Only explicitly synthetic fixtures are allowed.');
    await page.goto(baseURL + '/login');
    await page.getByLabel('Email address', { exact: true }).fill(fixture.email);
    await page.getByLabel('Password', { exact: true }).fill(fixture.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.waitForURL('**/connected');
    await page.locator('#landlord-content').waitFor();
    await settle();
  } else {
    await page.goto(baseURL + '/connected');
    await page.locator('#landlord-content').waitFor();
    await settle();
  }

  for (const width of [1366, 1024, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    for (const [id, name] of pages) {
      const errorStart = errors.length;
      await page.evaluate(section => { location.hash = section; }, id);
      await page.locator(`#landlord-navigation a[aria-current="page"][href="/connected#${id}"]`).waitFor({ state: 'attached' });
      await page.locator('#landlord-content h1').first().waitFor();
      await settle();
      // Properties normally chooses the first authorized property on load.
      if (id === 'properties') await page.locator('.property-workspace').waitFor();
      await page.evaluate(() => window.scrollTo(0, 0));
      const findings = await page.evaluate(({ width }) => {
        const main = document.querySelector('#landlord-content');
        const visible = node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden';
        const describe = node => ({ tag: node.tagName.toLowerCase(), class: typeof node.className === 'string' ? node.className : '', text: (node.innerText || node.getAttribute('aria-label') || '').trim().slice(0, 120) });
        const deliberateTable = node => {
          // The wrapper itself must fit the card; only its interior may scroll.
          const wrapper = node.parentElement?.closest('.table-scroll');
          return wrapper && ['auto', 'scroll'].includes(getComputedStyle(wrapper).overflowX);
        };
        const cardOverflow = [];
        const checked = new Set();
        for (const card of main.querySelectorAll('.card, section')) {
          if (!visible(card)) continue;
          const edge = card.getBoundingClientRect().right;
          for (const node of card.querySelectorAll('*')) {
            if (!visible(node) || node.tagName === 'OPTION' || node.closest('svg') || deliberateTable(node)) continue;
            if (node.getBoundingClientRect().right > edge + 1 && !checked.has(node)) {
              checked.add(node);
              cardOverflow.push({ card: describe(card), element: describe(node), pixels: Math.round((node.getBoundingClientRect().right - edge) * 10) / 10 });
            }
          }
        }
        const clippedControls = [...main.querySelectorAll('input, select, textarea')].filter(visible)
          .filter(node => !['checkbox', 'radio', 'hidden', 'file'].includes(node.type) && node.scrollWidth > node.clientWidth + 1)
          .map(node => ({ ...describe(node), label: node.labels?.[0]?.innerText, scrollWidth: node.scrollWidth, clientWidth: node.clientWidth }));
        const tallRows = width >= 1024 ? [...main.querySelectorAll('tbody tr')].filter(visible)
          .filter(row => row.getBoundingClientRect().height > 120)
          .map(row => ({ ...describe(row), height: Math.round(row.getBoundingClientRect().height) })) : [];
        const desktopTableScroll = width >= 1024 ? [...main.querySelectorAll('.table-scroll')].filter(visible)
          .filter(node => node.scrollWidth > node.clientWidth + 1)
          .map(node => ({ ...describe(node), scrollWidth: node.scrollWidth, clientWidth: node.clientWidth })) : [];
        const signatures = {
          selects: [...main.querySelectorAll('select')].map(node => ({ label: node.labels?.[0]?.innerText || node.getAttribute('aria-label'), values: [...node.options].map(option => option.value) })),
          buttons: [...main.querySelectorAll('button')].filter(visible).map(node => ({ text: (node.getAttribute('aria-label') || node.innerText).trim(), disabled: node.disabled })),
        };
        return {
          document: { scrollWidth: document.documentElement.scrollWidth, innerWidth, pass: document.documentElement.scrollWidth <= innerWidth },
          cardsChecked: main.querySelectorAll('.card, section').length,
          cardOverflow, clippedControls, tallRows, desktopTableScroll, signatures,
        };
      }, { width });
      const screenshot = join(output, `${id}-${width}.png`);
      await page.screenshot({ path: screenshot, fullPage: true, animations: 'disabled' });
      const result = { page: name, id, width, ...findings, browserErrors: errors.slice(errorStart), screenshot };
      result.pass = result.document.pass && !result.cardOverflow.length && !result.clippedControls.length && !result.tallRows.length && !result.desktopTableScroll.length && !result.browserErrors.length;
      results.push(result);
      writeFileSync(join(output, 'results.json'), JSON.stringify({ stage, baseURL, recordedAt: new Date().toISOString(), results }, null, 2) + '\n');
      console.log(`${stage} ${name} ${width}: ${result.pass ? 'PASS' : 'FAIL'} (card=${result.cardOverflow.length}, control=${result.clippedControls.length}, row=${result.tallRows.length}, desktop-table=${result.desktopTableScroll.length}, document=${result.document.pass})`);
    }
  }
} finally { await browser.close(); }
console.log(`${results.filter(row => row.pass).length}/${results.length} passed. Evidence: ${output}`);
if (stage === 'after' && results.some(row => !row.pass)) process.exitCode = 1;
