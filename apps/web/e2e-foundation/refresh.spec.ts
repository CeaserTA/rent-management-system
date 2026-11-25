import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const fixtures = JSON.parse(readFileSync('../../.cache/phase1/fixtures.json', 'utf8'));
if (fixtures.label !== 'SYNTHETIC_PHASE_1_ONLY') throw Error('Synthetic local fixtures only.');

async function login(page: Page, role: 'landlord2' | 'operator') {
  await page.goto('/login');
  await page.getByLabel('Email address', { exact: true }).fill(fixtures.users[role].email);
  await page.getByLabel('Password', { exact: true }).fill(fixtures.users[role].password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).last().click();
  await page.waitForURL('**/connected');
  await expect(page.locator(role === 'operator' ? '.platform-workspace' : '.landlord-workspace')).toBeVisible();
  if (role === 'landlord2') await expect(page.getByRole('heading', { name: 'Cash collection', exact: true })).toBeVisible();
}

async function observeRefresh(page: Page) {
  await page.addInitScript(() => {
    const state = window as typeof window & { legacyWorkspaceSeen: boolean };
    state.legacyWorkspaceSeen = false;
    new MutationObserver(() => {
      if (document.querySelector('.connected-shell')) state.legacyWorkspaceSeen = true;
    }).observe(document, { childList: true, subtree: true });
  });
}

async function hold(page: Page, path: string) {
  let reached!: () => void, release!: () => void;
  const pending = new Promise<void>((resolve) => { reached = resolve; });
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/v1' + path, async (route) => {
    reached();
    await gate;
    await route.continue();
  });
  return { pending, release };
}

test('AUTH-002 ACC-006 LP-08 LP-11: refreshing a landlord session never renders the old workspace while authentication restores', async ({ page }) => {
  await login(page, 'landlord2');
  await observeRefresh(page);
  const delayed = await hold(page, '/auth/refresh');
  try {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await delayed.pending;
    await expect(page.locator('.connected-shell')).toHaveCount(0);
    await expect(page.getByRole('status')).toContainText('Opening your rental workspace');
    delayed.release();
    await expect(page.getByRole('heading', { name: 'Cash collection', exact: true })).toBeVisible();
    expect(await page.evaluate(() => (window as typeof window & { legacyWorkspaceSeen: boolean }).legacyWorkspaceSeen)).toBe(false);
  } finally { delayed.release(); }
});

test('AUTH-002 ACC-006 LP-08 LP-11: refreshing a selected page waits for account restoration and retains that page', async ({ page }) => {
  await login(page, 'landlord2');
  await page.getByRole('navigation', { name: 'Landlord workspace' }).getByRole('link', { name: 'Properties', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Property portfolio' })).toBeVisible();
  await observeRefresh(page);
  const delayed = await hold(page, '/auth/active-account');
  try {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await delayed.pending;
    await expect(page.locator('.connected-shell')).toHaveCount(0);
    await expect(page.getByRole('status')).toContainText('Opening your rental workspace');
    delayed.release();
    await expect(page.getByRole('region', { name: 'Property portfolio' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Cash collection', exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => (window as typeof window & { legacyWorkspaceSeen: boolean }).legacyWorkspaceSeen)).toBe(false);
  } finally { delayed.release(); }
});

test('AUTH-002 ACC-010 LP-08 LP-11: refreshing a platform admin also waits for the correct workspace', async ({ page }) => {
  await login(page, 'operator');
  await observeRefresh(page);
  const delayed = await hold(page, '/auth/me');
  try {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await delayed.pending;
    await expect(page.locator('.connected-shell')).toHaveCount(0);
    await expect(page.getByRole('status')).toContainText('Opening your rental workspace');
    delayed.release();
    await expect(page.locator('.platform-workspace')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Landlord accounts', exact: true })).toBeVisible();
    expect(await page.evaluate(() => (window as typeof window & { legacyWorkspaceSeen: boolean }).legacyWorkspaceSeen)).toBe(false);
  } finally { delayed.release(); }
});

test('AUTH-002 AUTH-007 LP-08 LP-11: an expired refresh ends loading without showing a previous workspace', async ({ page }) => {
  await login(page, 'landlord2');
  await observeRefresh(page);
  await page.route('**/api/v1/auth/refresh', (route) => route.fulfill({
    status: 401, contentType: 'application/json',
    body: JSON.stringify({ error: { message: 'Your session has expired. Please sign in again.' } }),
  }));
  await page.reload();
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Your session has expired');
  await expect(page.locator('.loading-screen')).toHaveCount(0);
  await expect(page.locator('.landlord-workspace,.platform-workspace,.connected-shell')).toHaveCount(0);
  expect(await page.evaluate(() => (window as typeof window & { legacyWorkspaceSeen: boolean }).legacyWorkspaceSeen)).toBe(false);
});
