import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
const fixtures = JSON.parse(readFileSync('../../.cache/phase1/fixtures.json', 'utf8'));
const billing = JSON.parse(readFileSync('../../.cache/phase6/fixtures.json', 'utf8'));
if (fixtures.label !== 'SYNTHETIC_PHASE_1_ONLY' || billing.label !== 'SYNTHETIC_PHASE_6_ONLY') throw Error('Synthetic fixtures only.');
const api = process.env.LANDLORD_TEST_API_ORIGIN ?? 'http://127.0.0.1:4000';
const origin = api.endsWith(':4001') ? 'http://127.0.0.1:3002' : 'http://127.0.0.1:3000';
const id = randomUUID(), email = `dashboard-${id}@example.test`, password = randomUUID() + randomUUID();
const accountName = 'Dashboard Review ' + id, propertyName = 'Review Building ' + id;
let operator: string, accountId: string;
async function command(path: string, body: unknown, token?: string) {
  const response = await fetch(api + '/api/v1' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin, 'Idempotency-Key': randomUUID(), ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body),
  });
  const envelope = await response.json();
  if (!response.ok) throw Error(`Synthetic setup request failed: ${path} (${response.status})`);
  return envelope.data;
}
async function provision(name: string) {
  return command('/platform/accounts', { name, principalEmail: email, principalName: 'Dashboard Landlord', landlordLegalName: 'Dashboard Landlord', partyType: 'person', defaultCurrency: 'UGX', timezone: 'Africa/Kampala', locale: 'en-UG' }, operator);
}
test.beforeAll(async () => {
  operator = (await command('/auth/login', { email: fixtures.users.operator.email, password: fixtures.users.operator.password })).accessToken;
  const created = await provision(accountName);
  accountId = created.id;
  const token = new URLSearchParams(new URL(created.invitation.setupUrl).hash.slice(1)).get('token');
  await command('/invitations/accept', { token, password });
});
async function login(page: Page, loginEmail = email, loginPassword = password) {
  await page.goto('/login');
  await page.getByLabel('Email address', { exact: true }).fill(loginEmail);
  await page.getByLabel('Password', { exact: true }).fill(loginPassword);
  await page.getByRole('button', { name: 'Sign in', exact: true }).last().click();
  await page.waitForURL('**/connected');
  await expect(page.getByRole('combobox', { name: 'Authorized landlord account', exact: true })).toBeEnabled();
}
const main = (page: Page) => page.locator('#landlord-content');
const nav = (page: Page, label: string) => page.getByRole('navigation', { name: 'Landlord workspace' }).getByRole('link', { name: label, exact: true });

test('REP-001 ACC-010 LP-11 LP-39: a new landlord automatically opens the real overview with honest empty totals', async ({ page }) => {
  await login(page);
  await expect(main(page).getByRole('heading', { name: /Good (morning|afternoon|evening), Dashboard/ })).toBeVisible();
  await expect(main(page).getByText('No buildings in this currency', { exact: true })).toBeVisible();
  await expect(page.locator('.metric')).toHaveCount(4);
  await expect(page.locator('.metric').filter({ hasText: 'Cash received' }).locator('strong')).toContainText('0');
  await expect(page.locator('.metric').filter({ hasText: 'Occupancy' })).toContainText('0 of 0 units');
  await expect(page.getByText('Connection status', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Frontend preview', { exact: false })).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Preview role' })).toHaveCount(0);
  await page.screenshot({ path: '../../.cache/landlord-dashboard-empty.png', fullPage: true });
});

test('PROP-001 REP-001 LP-16 LP-39: sidebar building creation updates the overview and its building link opens that record', async ({ page }) => {
  await login(page);
  await nav(page, 'Buildings').click();
  await page.getByRole('button', { name: 'Add building', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Building name', { exact: true }).fill(propertyName);
  await dialog.getByLabel('Total floors', { exact: true }).fill('4');
  await dialog.getByLabel('Total parking slots', { exact: true }).fill('12');
  await dialog.getByLabel('Street address', { exact: true }).fill('Synthetic Review Street');
  await dialog.getByLabel('City', { exact: true }).fill('Kampala');
  await dialog.getByLabel('Country code', { exact: true }).fill('UG');
  await dialog.getByRole('button', { name: 'Save building', exact: true }).click();
  await expect(dialog).toBeHidden();
  await nav(page, 'Dashboard').click();
  await expect(main(page).getByRole('link').filter({ hasText: propertyName })).toBeVisible();
  await main(page).getByRole('link').filter({ hasText: propertyName }).click();
  await expect(main(page).getByRole('heading', { name: propertyName, exact: true })).toBeVisible();
  await nav(page, 'Dashboard').click();
  await main(page).getByRole('button', { name: 'Record cash', exact: true }).click();
  await expect(page.getByLabel('Cash amount', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Deposit entry', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Building portfolio' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel('Cash amount', { exact: true })).toBeVisible();
});

test('REP-001 ACC-002 ACC-006 LP-11 LP-39: account switching clears the previous overview and ignores its late responses', async ({ page }) => {
  const second = await provision('Second Dashboard ' + id);
  const landlord = await command('/auth/login', { email, password });
  const token = new URLSearchParams(new URL(second.invitation.setupUrl).hash.slice(1)).get('token');
  await command('/invitations/accept', { token }, landlord.accessToken);
  await login(page);
  const selector = page.getByRole('combobox', { name: 'Authorized landlord account', exact: true });
  const choose = async (name: string) => {
    await expect(selector).toBeEnabled();
    await selector.selectOption({ label: name + ' · landlord' });
  };
  await choose('Second Dashboard ' + id);
  await expect(main(page).getByText('No buildings in this currency', { exact: true })).toBeVisible();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let reached!: () => void;
  const waiting = new Promise<void>((resolve) => { reached = resolve; });
  await page.route(`**/accounts/${accountId}/reports/rental-summary?**`, async (route) => { reached(); await gate; await route.continue(); });
  await choose(accountName);
  await waiting;
  await choose('Second Dashboard ' + id);
  await expect(main(page).getByText('No buildings in this currency', { exact: true })).toBeVisible();
  const lateResponse = page.waitForResponse((response) => response.url().includes(`/accounts/${accountId}/reports/rental-summary?`));
  release();
  await lateResponse;
  await expect(main(page).getByText(propertyName, { exact: true })).toHaveCount(0);
  await expect(selector.locator('option:checked')).toContainText('Second Dashboard ' + id);
});

test('REP-001 AUTH-007 LP-11 LP-39: dashboard matches actual financial reports and the mobile sidebar is accessible', async ({ page }) => {
  const today = new Date().toISOString().slice(0, 10);
  const summaryResponse = page.waitForResponse((response) => response.url().includes('/reports/rental-summary?') && response.url().includes('periodEnd=' + today) && response.ok());
  await login(page, billing.email, billing.password);
  const choice = page.getByRole('combobox', { name: 'Authorized landlord account', exact: true });
  if (await choice.inputValue() === '') await choice.selectOption({ label: billing.accountName + ' · landlord' });
  const summary = (await (await summaryResponse).json()).data;
  await expect(main(page).getByRole('heading', { name: 'Cash collection', exact: true })).toBeVisible({ timeout: 30000 });
  const selected = await page.getByRole('combobox', { name: 'Dashboard currency', exact: true }).inputValue();
  expect(summary.byCurrency).toBeInstanceOf(Array);
  const totals = summary.byCurrency.find((row: { currency: string }) => row.currency === selected);
  for (const [label, field] of [['Cash received', 'cashReceived'], ['Outstanding rent & charges', 'outstandingBalance'], ['Authorized expenses', 'authorizedExpenses']]) {
    const value = new Intl.NumberFormat('en-UG', { style: 'currency', currency: selected, maximumFractionDigits: selected === 'UGX' ? 0 : 2 }).format(Number(totals?.[field] ?? 0));
    await expect(page.locator('.metric').filter({ hasText: label }).locator('strong')).toHaveText(value);
  }
  await page.screenshot({ path: '../../.cache/landlord-dashboard-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Open navigation', exact: true }).click();
  await expect(nav(page, 'Buildings')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Open navigation', exact: true })).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(result.violations.map((violation) => ({ id: violation.id, targets: violation.nodes.map((node) => node.target) }))).toEqual([]);
  await page.screenshot({ path: '../../.cache/landlord-dashboard-mobile.png', fullPage: true });
});

test('REP-001 LP-39: unavailable reports show a retryable error and never fabricated zero totals', async ({ page }) => {
  await page.route('**/reports/rental-summary?**', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { message: 'Synthetic report unavailable' } }) }));
  await login(page);
  const selector = page.getByRole('combobox', { name: 'Authorized landlord account', exact: true });
  await expect(selector).toBeEnabled();
  await selector.selectOption({ label: accountName + ' · landlord' });
  await expect(main(page).getByRole('alert')).toContainText('Synthetic report unavailable');
  await expect(page.locator('.metric')).toHaveCount(0);
  await page.unroute('**/reports/rental-summary?**');
  await page.getByRole('button', { name: 'Retry dashboard', exact: true }).click();
  await expect(main(page).getByRole('heading', { name: 'Cash collection', exact: true })).toBeVisible({ timeout: 30000 });
});

test('AUTH-004 ACC-006 LP-11 LP-39: every landlord sidebar page opens its connected workspace', async ({ page }) => {
  await login(page);
  await page.getByRole('combobox', { name: 'Authorized landlord account', exact: true }).selectOption({ label: accountName + ' · landlord' });
  const pages = [
    ['Tenants', 'Add tenant'], ['Leases', 'Create lease'], ['Invoices', 'Refresh invoices'],
    ['Cash records', 'Record cash payment'], ['Deposits', 'Security deposits'], ['Expenses', 'Confirm & authorize expense'],
    ['Approvals', 'Expense approvals'], ['Move-outs', 'Move-out financial closure'], ['Reports', 'Export'],
    ['Notifications', 'Save SMS config'], ['Team & access', 'Invite member'], ['Activity & audit', 'Recent activity'], ['Settings', 'Edit landlord profile'],
  ];
  for (const [label, control] of pages) {
    await nav(page, label).click();
    await expect(main(page).getByRole('heading', { name: label, exact: true }).first()).toBeVisible();
    await expect(main(page).getByRole('button', { name: control, exact: true }).or(main(page).getByRole('heading', { name: control, exact: true })).first()).toBeVisible();
    await expect(main(page).getByRole('alert').filter({ hasText: /not authorized|forbidden|could not be completed/i })).toHaveCount(0);
  }
});
