import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
async function open(page: Page, role = 'Landlord') {
  // Historical sample workflows use explicit fictional test setup, not the sign-in UI.
  await page.goto('/login');
  await page.evaluate((previewRole) => sessionStorage.setItem('rental-preview-session', JSON.stringify({
    accountId: 'ac-1', role: previewRole, tenantId: previewRole === 'Tenant' ? 't-1' : undefined,
  })), role);
  await page.goto(role === 'Platform admin' ? '/accounts' : '/dashboard');
  await page.waitForURL(role === 'Platform admin' ? '**/accounts' : '**/dashboard');
  await expect(page.getByRole('main')).toBeVisible();
}
test('LP-11 ACC-001: dashboard, every landlord route and account switching', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
  await expect(page.getByRole('heading', { name: 'Good morning, Sarah.' })).toBeVisible();
  for (const [route, heading] of [
    ['properties', 'Buildings'],
    ['tenants', 'Tenants'],
    ['leases', 'Leases'],
    ['invoices', 'Invoices'],
    ['payments', 'Cash records'],
    ['deposits', 'Security deposits'],
    ['move-outs', 'Move-outs'],
    ['expenses', 'Expenses'],
    ['approvals', 'Approvals'],
    ['reports', 'Reports'],
    ['notifications', 'Notifications'],
    ['team', 'Team & access'],
    ['settings', 'Settings'],
    ['audit', 'Activity & audit'],
  ]) {
    await page.goto('/' + route);
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  }
  await page.getByLabel('Landlord account', { exact: true }).selectOption('ac-2');
  await page.goto('/properties');
  await expect(page.getByRole('heading', { name: 'Kisaasi Residences' })).toBeVisible();
  await expect(page.getByText('Bukoto Heights')).toHaveCount(0);
  await page.goto('/properties/p-1');
  await expect(page.getByRole('heading', { name: 'Building unavailable' })).toBeVisible();
  expect(errors).toEqual([]);
});
test('LP-16/17 OWN-009: create building, reject invalid shares and persist unit', async ({
  page,
}) => {
  await open(page);
  await page.goto('/properties');
  await page.getByRole('button', { name: 'Add building', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Building name').fill('Frontend Test House');
  await dialog.getByLabel('Total floors', { exact: true }).fill('4');
  await dialog.getByLabel('Total parking slots', { exact: true }).fill('12');
  await dialog.getByLabel('Address / location').fill('Sample district');
  await dialog.getByLabel('Share (%)').fill('70');
  await dialog.getByRole('button', { name: 'Add building', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('total 100%');
  await dialog.getByLabel('Share (%)').fill('100');
  await dialog.getByRole('button', { name: 'Add building', exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('heading', { name: 'Frontend Test House' }).click();
  await page.getByRole('button', { name: 'Add unit' }).click();
  await page.getByLabel('Unit name', { exact: true }).fill('T-01');
  await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('cell', { name: 'T-01', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('cell', { name: 'T-01', exact: true })).toBeVisible();
});
test('LP-29 PAY-001/007/008: cash allocation, credit and receipt preview', async ({ page }) => {
  await open(page);
  await page.goto('/payments');
  await page.getByRole('button', { name: 'Record cash', exact: true }).click();
  const d = page.getByRole('dialog');
  await d
    .getByRole('combobox', { name: 'Tenant', exact: true })
    .selectOption('t-2', { noWaitAfter: true });
  await d.getByLabel('Cash amount (UGX)', { exact: true }).fill('1000000');
  await d.getByLabel('Cash reference', { exact: true }).fill('E2E-CASH-001');
  await expect(d.getByText('USh 810,000', { exact: true })).toBeVisible();
  await d.getByRole('checkbox').first().check();
  await d.getByRole('button', { name: 'Confirm cash receipt' }).click();
  await expect(d).toBeHidden();
  await page.getByRole('button', { name: 'Ordinary credit', exact: true }).click();
  await expect(page.getByRole('cell', { name: 'USh 190,000', exact: true })).toBeVisible();
  await page.goto('/invoices/INV-1022');
  await expect(page.getByText('Paid', { exact: true })).toBeVisible();
});
test('LP-36 EXP-004: assistant expense awaits landlord approval', async ({ page }) => {
  await open(page, 'Assistant');
  await page.goto('/expenses');
  await page.getByRole('button', { name: 'Record expense' }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Amount', { exact: true }).fill('75000');
  await d.getByLabel('Vendor', { exact: true }).fill('E2E Sample Vendor');
  await d.getByLabel('Description', { exact: true }).fill('E2E sample cleaning expense');
  await d.getByRole('checkbox').check();
  await d.getByRole('button', { name: 'Submit for landlord approval' }).click();
  await expect(d).toBeHidden();
  await expect(page.getByRole('row').filter({ hasText: 'E2E Sample Vendor' })).toContainText(
    'Pending',
  );
  await page.getByLabel('Preview role', { exact: true }).selectOption('Landlord');
  await page.goto('/approvals');
  const row = page.getByRole('row').filter({ hasText: 'E2E Sample Vendor' });
  await row.getByRole('button', { name: 'Approve', exact: true }).click();
  await page.getByLabel('Decision reason', { exact: true }).fill('Checked sample evidence');
  await page.getByRole('dialog').getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Confirm decision' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.goto('/expenses');
  await expect(page.getByRole('row').filter({ hasText: 'E2E Sample Vendor' })).toContainText(
    'Authorized',
  );
});
test('LP-20 TEN-010/012: tenant portal own data and permission state', async ({ page }) => {
  await open(page, 'Tenant');
  await expect(page.getByRole('heading', { name: 'Good morning, Grace.' })).toBeVisible();
  await page.goto('/invoices');
  await expect(page.getByRole('link', { name: /INV-1021/ })).toBeVisible();
  await expect(page.getByText('Daniel Okello')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Issue sample invoice' })).toHaveCount(0);
  await page.goto('/team');
  await expect(
    page.getByRole('heading', { name: 'This page is unavailable for your role' }),
  ).toBeVisible();
  await page.goto('/profile');
  await page.getByLabel('Phone', { exact: true }).fill('+256700000199');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.reload();
  await expect(page.getByLabel('Phone', { exact: true })).toHaveValue('+256700000199');
});
test('LP-13 ACC-010: administrator provisioning, no public signup', async ({ page }) => {
  await open(page, 'Platform admin');
  await page.getByRole('button', { name: 'Provision account', exact: true }).click();
  await page.getByLabel('Account name', { exact: true }).fill('E2E Landlord Account');
  await page.getByLabel('Principal landlord', { exact: true }).fill('Sample Landlord');
  await page.getByLabel('Principal email', { exact: true }).fill('sample@example.test');
  await page.getByRole('button', { name: 'Save account preview' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('cell').filter({ hasText: 'E2E Landlord Account' })).toBeVisible();
});
test('LP-38 REP-010: CSV download and immutable ownership snapshot UI', async ({ page }) => {
  await open(page);
  await page.goto('/reports');
  await page
    .getByRole('combobox', { name: 'Report', exact: true })
    .selectOption('Ownership shares', { noWaitAfter: true });
  await page
    .getByRole('combobox', { name: 'Building', exact: true })
    .selectOption('p-1', { noWaitAfter: true });
  await page.getByRole('button', { name: 'Issue snapshot' }).click();
  await page.getByRole('button', { name: 'Export records', exact: true }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: /^CSV/ }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.csv$/);
  await expect(page.getByRole('button', { name: /RPT-/ })).toBeVisible();
});
test('LP-35 NOT-013: unknown outcome review queues only local retry', async ({ page }) => {
  await open(page);
  await page.goto('/notifications');
  const row = page.getByRole('row').filter({ hasText: 'SMS-2' });
  await row.getByRole('button', { name: 'Review retry' }).click();
  await page.getByRole('dialog').getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Queue preview retry' }).click();
  await expect(row).toContainText('Queued');
});
test('LP-08 AUTH-009: recovery form contract (stubbed API)', async ({ page }) => {
  await page.route('**/api/v1/auth/recovery/request', (route) =>
    route.fulfill({
      status: 202,
      contentType: 'application/json',
      headers: {
        'Access-Control-Allow-Origin': new URL(page.url()).origin,
        'Access-Control-Allow-Credentials': 'true',
      },
      body: JSON.stringify({
        data: { message: 'If an active account matches, recovery instructions will be sent.' },
      }),
    }),
  );
  await page.goto('/forgot-password');
  await page.getByLabel('Email address', { exact: true }).fill('sample@example.test');
  await page.getByRole('button', { name: 'Request reset link' }).click();
  await expect(page.getByText(/If an active account matches/)).toBeVisible();
  await page.goto('/reset-password');
  const password = page.getByLabel('New password', { exact: true });
  const confirm = page.getByLabel('Confirm password', { exact: true });
  await password.fill('sample-password-123');
  await confirm.fill('different-password-123');
  await expect(password).toHaveAttribute('type', 'password');
  const show = page.getByRole('button', { name: 'Show password', exact: true }).first();
  await show.press('Enter');
  await expect(password).toHaveAttribute('type', 'text');
  await expect(confirm).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Hide password', exact: true }).click();
  await expect(password).toHaveAttribute('type', 'password');
  await expect(password).toHaveValue('sample-password-123');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(page.getByText('Passwords must match.')).toBeVisible();
});
test('LP-11 responsive navigation, drawer keyboard and accessibility', async ({ page }) => {
  await open(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('button', { name: 'Open navigation' })).toBeVisible();
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Buildings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Buildings', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.getByRole('button', { name: 'Add building', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.screenshot({ path: '../../.cache/frontend-properties-mobile.png', fullPage: true });
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(
    results.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
});
test('LP-11 dashboard accessibility and screenshots', async ({ page }) => {
  await open(page);
  await page.screenshot({ path: '../../.cache/frontend-dashboard-desktop.png', fullPage: true });
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(
    results.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
});
