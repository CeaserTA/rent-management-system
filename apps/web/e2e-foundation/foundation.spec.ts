import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
const fixtures = JSON.parse(readFileSync('../../.cache/phase1/fixtures.json', 'utf8'));
if (fixtures.label !== 'SYNTHETIC_PHASE_1_ONLY')
  throw new Error('Only isolated synthetic fixtures are allowed.');
async function signIn(page: Page, name: string) {
  await page.goto('/login');
  await page.getByLabel('Email address', { exact: true }).fill(fixtures.users[name].email);
  await page.getByLabel('Password', { exact: true }).fill(fixtures.users[name].password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).last().click();
  await page.waitForURL('**/connected');
  await expect(page.getByRole('heading', { name: name === 'landlord2' ? /Good (morning|afternoon|evening),/ : /Welcome,/ })).toBeVisible();
  await expect(
    page.getByRole('combobox', { name: 'Authorized landlord account', exact: true }),
  ).toBeEnabled();
}
test('AUTH-001/002 ACC-001/004 LP-08/11: real login, authorized switching and refresh without token storage', async ({
  page,
}) => {
  await signIn(page, 'staff');
  const choice = page.getByRole('combobox', { name: 'Authorized landlord account', exact: true });
  const options = await choice
    .locator('option')
    .evaluateAll((nodes) =>
      nodes
        .map((n) => ({ value: (n as HTMLOptionElement).value, text: n.textContent }))
        .filter((n) => n.value),
    );
  expect(options.map((o) => o.value)).toEqual(
    expect.arrayContaining([fixtures.memberships[2], fixtures.memberships[3]]),
  );
  await choice.selectOption(fixtures.memberships[2]);
  await expect(page.getByText('Account ID', { exact: true })).toBeVisible();
  await expect(page.getByText(fixtures.accounts[0], { exact: true })).toBeVisible();
  await choice.selectOption(fixtures.memberships[3]);
  await expect(page.getByText(fixtures.accounts[1], { exact: true })).toBeVisible();
  await expect(page.getByText(fixtures.accounts[0], { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: /Welcome,/ })).toBeVisible();
  await expect(
    page.getByRole('combobox', { name: 'Authorized landlord account', exact: true }),
  ).toBeEnabled();
  const stored = await page.evaluate(() =>
    [...Object.values(localStorage), ...Object.values(sessionStorage)].join('\n'),
  );
  expect(stored).not.toMatch(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/);
  const cookies = await page.context().cookies('http://127.0.0.1:4000/api/v1/auth');
  expect(
    cookies.some((c) => c.name === 'rental_refresh' && c.httpOnly && c.sameSite === 'Strict'),
  ).toBe(true);
});
test('AUTH-002 LP-08/11: revoking the current session returns to sign in', async ({ page }) => {
  await signIn(page, 'landlord2');
  await page.getByRole('navigation', { name: 'Landlord workspace' }).getByRole('link', { name: 'Settings', exact: true }).click();
  await page
    .getByRole('row')
    .filter({ hasText: 'Current session' })
    .getByRole('button', { name: 'Revoke', exact: true })
    .click();
  await page.waitForURL('**/login');
  await page.goto('/connected');
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
});
test('AUTH-007 FILE-003 LP-10/11: tenant context has only its parent, with accessible mobile shell', async ({
  page,
}) => {
  await signIn(page, 'tenant1');
  await page
    .getByRole('combobox', { name: 'Authorized landlord account', exact: true })
    .selectOption({ index: 1 });
  const parents = page.getByRole('combobox', { name: 'Authorized parent record', exact: true });
  await expect(parents.locator('option')).toHaveCount(1);
  expect(await parents.inputValue()).toBe(fixtures.resources[0]);
  await expect(page.getByRole('button', { name: 'Upload and verify', exact: true })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(
    results.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      targets: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
  await expect(
    page.getByRole('alert').filter({ hasText: 'The request could not be completed.' }),
  ).toHaveCount(0);
  await page.screenshot({ path: '../../.cache/phase1-connected-mobile.png', fullPage: true });
});
