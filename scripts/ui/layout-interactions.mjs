/** Supplemental browser scenarios, separate from the unmodified-data 45-case audit.
 * Names/room details in GET responses are replaced in this browser ONLY to exercise
 * representative short labels, duplicate address display, and fractional baths.
 * Domain IDs, dates, states and option values are retained. Domain POSTs are blocked.
 * node scripts/ui/layout-interactions.mjs
 */
import { chromium, expect } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const output = '.cache/layout-audit/interactions';
mkdirSync(output, { recursive: true });
const fixture = JSON.parse(readFileSync('.cache/phase6/fixtures.json', 'utf8'));
assert.equal(fixture.label, 'SYNTHETIC_PHASE_6_ONLY');
const executable = process.env.USERPROFILE + '/AppData/Local/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-win64/chrome-headless-shell.exe';
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || (existsSync(executable) ? executable : undefined) });
const results = [];
const passed = (name, details) => { results.push({ name, pass: true, details }); console.log('PASS ' + name); };
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 1000 } });
  const unitNames = new Map();
  const shortUnit = id => {
    if (!unitNames.has(id)) unitNames.set(id, 'U' + String(unitNames.size + 1).padStart(2, '0'));
    return unitNames.get(id);
  };
  const writes = [];
  await page.route('**/api/v1/accounts/**', async route => {
    const request = route.request();
    if (!['GET', 'HEAD'].includes(request.method())) {
      writes.push({ url: new URL(request.url()).pathname, method: request.method(), body: request.postDataJSON() });
      return route.fulfill({ status: 409, json: { error: { message: 'Synthetic UI-only interception; nothing was posted.' } } });
    }
    const url = new URL(request.url());
    if (/^\/api\/v1\/accounts\/[^/]+\/properties$/.test(url.pathname) || /\/properties\/[^/]+\/units$/.test(url.pathname) || /^\/api\/v1\/accounts\/[^/]+\/leases$/.test(url.pathname)) {
      const response = await route.fetch();
      if (!response.ok()) return route.fulfill({ response });
      const envelope = await response.json();
      const json = envelope.data;
      if (/\/properties$/.test(url.pathname)) {
        json.items = json.items.map((row) => ({ ...row, name: row.id === fixture.propertyId ? 'Khan Apartments' : 'Lakeside Court', addressLine1: 'Kampala', city: 'Kampala', district: 'Kampala' }));
      } else if (/\/units$/.test(url.pathname)) {
        for (const [index, row] of json.entries()) Object.assign(row, { name: shortUnit(row.id), floorWing: '1st floor', bedrooms: 2, bathrooms: index ? '2.5' : '2.0', baseRent: '1200000', defaultDeposit: '1200000' });
      } else {
        json.items = json.items.map(row => ({ ...row, tenantName: 'Ndibasa Mariam', propertyName: 'Khan Apartments', unitName: shortUnit(row.unitId) }));
      }
      return route.fulfill({ response, json: envelope });
    }
    return route.continue();
  });
  await page.goto('http://127.0.0.1:3000/login');
  await page.getByLabel('Email address', { exact: true }).fill(fixture.email);
  await page.getByLabel('Password', { exact: true }).fill(fixture.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('**/connected');
  await page.locator('#landlord-content').waitFor();
  async function nav(section) {
    await page.evaluate(id => { location.hash = id; }, section);
    await expect(page.locator(`#landlord-navigation a[href="/connected#${section}"]`)).toHaveAttribute('aria-current', 'page');
    await page.waitForTimeout(700);
    await expect(page.locator('.invoice-loading-banner')).toHaveCount(0);
  }
  async function geometry(label) {
    const problems = await page.evaluate(() => {
      const visible = el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
      const issues = [];
      if (document.documentElement.scrollWidth > innerWidth) issues.push('document horizontal overflow');
      for (const card of document.querySelectorAll('#landlord-content .card, [role="dialog"]')) {
        if (!visible(card)) continue;
        const edge = card.getBoundingClientRect().right;
        for (const el of card.querySelectorAll('*')) {
          if (!visible(el) || el.closest('svg') || el.tagName === 'OPTION') continue;
          if (el.closest('.table-scroll') && innerWidth < 1024) continue;
          if (el.getBoundingClientRect().right > edge + 1) issues.push(el.tagName + '.' + el.className + ' outside card/dialog');
        }
      }
      return issues;
    });
    if (problems.length) await page.screenshot({ path: `${output}/failure-${label.replace(/[^a-z0-9]/gi, '-')}.png`, fullPage: true });
    assert.deepEqual(problems, [], label);
    passed(label);
  }
  async function closeDialog() { await page.getByRole('dialog').getByRole('button', { name: 'Close panel', exact: true }).click(); }

  for (const width of [1366, 1024, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await nav('properties');
    await expect(page.locator('.property-unit-table tbody tr')).toHaveCount(10);
    const firstRow = page.locator('.property-unit-table tbody tr').first();
    await expect(firstRow).toContainText('1st floor · 2 beds · 2 baths');
    await expect(page.locator('.property-unit-table tbody tr').nth(1)).toContainText('2.5 baths');
    await expect(page.locator('.property-detail-column .invoice-detail-subtitle')).toHaveText('Kampala');
    await expect(page.locator('.property-list-card .property-selected-label')).toHaveText('Selected');
    await expect(page.locator('.property-list-card').getByRole('button', { name: 'Selected', exact: true })).toHaveCount(0);
    if (width === 1366) {
      const metrics = await firstRow.evaluate(row => {
        const actions = [...row.querySelectorAll('.invoice-row-actions button')].map(button => button.getBoundingClientRect());
        const name = row.querySelector('.property-unit-name');
        return { height: row.getBoundingClientRect().height, actionTops: actions.map(rect => rect.top), nameWidth: name.scrollWidth, availableNameWidth: name.clientWidth };
      });
      assert(metrics.height >= 64 && metrics.height <= 76, JSON.stringify(metrics));
      assert(metrics.actionTops.every(top => Math.abs(top - metrics.actionTops[0]) < 1));
      assert(metrics.nameWidth <= metrics.availableNameWidth + 1);
      passed('1366 compact unit rows 64–76px; all three actions share a line; full unit label fits', metrics);
    }
    const tabs = await page.locator('[aria-label="Property sections"]').evaluate(el => ({ width: el.scrollWidth, available: el.clientWidth, height: el.scrollHeight, availableHeight: el.clientHeight, scrollbar: getComputedStyle(el).scrollbarWidth }));
    assert.equal(tabs.scrollbar, 'none');
    assert(tabs.height <= tabs.availableHeight + 1);
    await geometry('Properties representative geometry ' + width);
    await page.screenshot({ path: `${output}/properties-${width}.png`, fullPage: true });
    await page.getByRole('tab', { name: /^Ownership/ }).click();
    await expect(page.getByRole('tabpanel')).toContainText('Property ownership');
    await geometry('Ownership tab ' + width);
    await page.getByRole('tab', { name: /^Ownership/ }).press('ArrowLeft');
    await expect(page.getByRole('tabpanel')).toContainText('Rental units');
    await page.getByRole('button', { name: 'Edit property', exact: true }).click();
    await geometry('Edit property dialog ' + width);
    await closeDialog();
    await firstRow.getByRole('button', { name: 'Edit unit', exact: true }).click();
    await expect(page.getByRole('dialog').getByLabel('Bathrooms', { exact: true })).toHaveValue('2.0');
    await geometry('Edit unit dialog ' + width);
    await closeDialog();
    await firstRow.getByRole('button', { name: 'Reserve unit', exact: true }).click();
    await expect(page.getByRole('dialog').getByLabel('Reservation starts', { exact: true })).toBeVisible();
    await geometry('Reservation dialog ' + width);
    await closeDialog();
    await firstRow.getByRole('button', { name: /^More actions/ }).click();
    assert.deepEqual(await page.getByRole('menuitem').locator('strong').allTextContents(), ['View reservations', 'Archive unit', 'Delete']);
    await geometry('Unit More menu ' + width);
    await page.getByRole('menuitem', { name: /Archive unit/ }).click();
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'Archive unit', exact: true })).toBeVisible();
    await expect(page.getByRole('dialog').getByLabel('Reason for change', { exact: true })).toBeVisible();
    await expect(page.getByRole('dialog').getByRole('checkbox')).toBeVisible();
    await geometry('Archive confirmation ' + width);
    await closeDialog();

    await nav('move-outs');
    const closure = page.locator('.move-out-closure-card');
    await expect(closure.getByLabel('Lease', { exact: true }).locator('option').nth(1)).toContainText('Ndibasa Mariam · Khan Apartments U');
    await expect(closure.getByLabel('Lease', { exact: true }).locator('option').nth(1)).toContainText(' · from ');
    await expect(page.getByRole('button', { name: 'Create lease', exact: true }).first()).toHaveClass(/secondary/);
    const options = await closure.getByLabel('Lease', { exact: true }).locator('option').evaluateAll(nodes => nodes.map(node => ({ value: node.value, text: node.textContent })));
    assert(options.length > 2);
    await closure.getByLabel('Lease', { exact: true }).selectOption(options[2].value);
    assert.deepEqual(await closure.getByLabel('Residual debt disposition', { exact: true }).locator('option').evaluateAll(nodes => nodes.map(node => node.value)), ['none', 'carry_as_debt', 'write_off']);
    await closure.getByLabel('Residual debt disposition', { exact: true }).selectOption('carry_as_debt');
    const reason = 'Final settlement and key handover verified. '.repeat(5);
    await closure.getByLabel('Closure reason', { exact: true }).fill(reason);
    await expect(closure.getByRole('button', { name: 'Complete financial move-out', exact: true })).toBeEnabled();
    await geometry('Move-outs populated closure ' + width);
    await page.screenshot({ path: `${output}/move-outs-${width}.png`, fullPage: true });
    const actualVacatingOn = await closure.getByLabel('Actual vacating date', { exact: true }).inputValue();
    await closure.getByRole('button', { name: 'Complete financial move-out', exact: true }).click();
    await expect(page.locator('#landlord-content').getByRole('alert')).toContainText('Synthetic UI-only interception');
    const request = writes.at(-1);
    assert(request.url.endsWith(`/move-outs/leases/${options[2].value}/complete`));
    assert.deepEqual(request.body, { actualVacatingOn, residualDebtDisposition: 'carry_as_debt', reason, confirmed: true });
    passed('Move-out textarea preserves full reason and existing command payload ' + width);
    await page.getByRole('button', { name: 'Create lease', exact: true }).first().click();
    await expect(page.getByRole('dialog')).toContainText('Create lease');
    await geometry('Create lease dialog on Move-outs ' + width);
    await closeDialog();
  }
  assert(writes.every(write => /\/move-outs\/leases\/[^/]+\/complete$/.test(write.url)));
  writeFileSync(output + '/results.json', JSON.stringify({ browserOnlyRepresentativeLabels: true, noDomainWritesReachedAPI: true, results, interceptedCommands: writes }, null, 2) + '\n');
} finally { await browser.close(); }
