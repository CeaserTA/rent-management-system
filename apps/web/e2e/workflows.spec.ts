import { test, expect, type Page } from '@playwright/test';
import { seed } from '../src/lib/seed';
import AxeBuilder from '@axe-core/playwright';
async function open(page: Page, role = 'Landlord') {
  // Historical sample workflows use explicit fictional test setup, not the sign-in UI.
  await page.goto('/login');
  await page.evaluate((previewRole) => sessionStorage.setItem('rental-preview-session', JSON.stringify({
    accountId: 'ac-1', role: previewRole, tenantId: previewRole === 'Tenant' ? 't-1' : undefined,
  })), role);
  await page.goto(role === 'Platform admin' ? '/accounts' : '/dashboard');
  await page.waitForURL(role === 'Platform admin' ? '**/accounts' : '**/dashboard');
}
test('LP-18/21/29/31/32 TEN-013 LEASE-001 DEP-005 MOVE-008: tenancy to settled move-out', async ({
  page,
}) => {
  test.setTimeout(90000);
  await open(page);
  await page.goto('/tenants');
  await page.getByRole('button', { name: 'Add tenant', exact: true }).click();
  let d = page.getByRole('dialog');
  await d.getByLabel('Full name', { exact: true }).fill('Zara Frontend Tenant');
  await d.getByLabel('Phone number', { exact: true }).fill('+256700000200');
  await d.getByLabel('Email address', { exact: true }).fill('zara@example.test');
  await d
    .getByLabel('National ID / passport identifier', { exact: true })
    .fill('SAMPLE-TENANT-200');
  await d
    .getByRole('combobox', { name: 'Identity verification', exact: true })
    .selectOption('Verified');
  await d
    .getByLabel('Verification basis / exception reason', { exact: true })
    .fill('Synthetic identity reviewed for frontend test.');
  await d.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(d).toBeHidden();
  await page.goto('/leases');
  await page.getByRole('button', { name: 'Create lease', exact: true }).click();
  d = page.getByRole('dialog');
  const option = d
    .getByRole('combobox', { name: 'Tenant', exact: true })
    .getByRole('option')
    .filter({ hasText: 'Zara Frontend Tenant' });
  const tenantId = (await option.getAttribute('value'))!;
  await d.getByRole('combobox', { name: 'Tenant', exact: true }).selectOption(tenantId);
  await d.getByRole('combobox', { name: 'Property / unit', exact: true }).selectOption('u-2');
  await d.getByLabel('Due day (weekly uses period start)', { exact: true }).fill('25');
  await d.getByRole('button', { name: 'Save lease draft', exact: true }).click();
  await expect(d).toBeHidden();
  const row = page.getByRole('row').filter({ hasText: 'Zara Frontend Tenant' });
  const href = (await row.getByRole('link').first().getAttribute('href'))!;
  const leaseId = href.split('/').pop()!;
  await page.goto(href);
  await page.getByRole('button', { name: 'Activate lease', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Linked renewal', exact: true })).toBeVisible();
  await page.goto('/invoices');
  await page.getByRole('button', { name: 'Issue sample invoice', exact: true }).click();
  d = page.getByRole('dialog');
  await d.getByRole('combobox', { name: 'Active lease', exact: true }).selectOption(leaseId);
  await d.getByRole('checkbox').check();
  await d.getByRole('button', { name: 'Issue sample invoice', exact: true }).click();
  await expect(d).toBeHidden();
  await page.goto('/payments');
  await page.getByRole('button', { name: 'Record cash', exact: true }).click();
  d = page.getByRole('dialog');
  await d.getByRole('combobox', { name: 'Tenant', exact: true }).selectOption(tenantId);
  await d.getByLabel('Cash amount (UGX)', { exact: true }).fill('850000');
  await d.getByLabel('Cash reference', { exact: true }).fill('E2E-LEASE-CASH-1');
  await d.getByRole('checkbox').first().check();
  await d.getByRole('button', { name: 'Confirm cash receipt', exact: true }).click();
  await expect(d).toBeHidden();
  for (const kind of ['Receipt', 'Refund']) {
    await page.goto('/deposits');
    await page.getByRole('button', { name: 'Deposit entry', exact: true }).click();
    d = page.getByRole('dialog');
    await d.getByRole('combobox', { name: 'Lease', exact: true }).selectOption(leaseId);
    await d.getByRole('combobox', { name: 'Transaction', exact: true }).selectOption(kind);
    await d.getByLabel('Amount', { exact: true }).fill('850000');
    await d.getByLabel('Cash reference', { exact: true }).fill('E2E-DEPOSIT-' + kind);
    await d
      .getByLabel('Reason / reference', { exact: true })
      .fill('Synthetic ' + kind.toLowerCase());
    await d.getByRole('checkbox').check();
    await d.getByRole('button', { name: 'Confirm deposit entry', exact: true }).click();
    await expect(d).toBeHidden();
  }
  await page.goto(href);
  await page.getByRole('button', { name: 'Begin move-out review', exact: true }).click();
  d = page.getByRole('dialog');
  await d.getByLabel('Actual vacation date', { exact: true }).fill('2026-11-21');
  for (const text of [
    'Inspection completed',
    'Keys returned',
    'Final charges, funds and deposit reviewed',
  ]) {
    await d.getByRole('checkbox', { name: text, exact: true }).check();
  }
  await d.getByRole('combobox', { name: 'Review status', exact: true }).selectOption('Closed');
  await d.getByRole('button', { name: 'Save move-out review', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(page.getByText('Ended', { exact: true })).toBeVisible();
  await page.goto('/properties/p-1');
  await expect(page.getByRole('row').filter({ hasText: 'A-02' })).toContainText('Vacant');
});
test('LP-23/31 REN-002 DEP-006: linked renewal keeps original terms and pairs deposit carryover', async ({
  page,
}) => {
  await open(page);
  await page.goto('/leases/l-1');
  await page.getByRole('button', { name: 'Linked renewal', exact: true }).click();
  const d = page.getByRole('dialog');
  await expect(d.getByLabel('Start date', { exact: true })).toHaveValue('2027-01-01');
  await d.getByRole('button', { name: 'Save lease draft', exact: true }).click();
  await expect(d).toBeHidden();
  await page.goto('/deposits');
  await page
    .getByRole('row')
    .filter({ hasText: 'l-1' })
    .getByRole('button', { name: 'Carryover', exact: true })
    .click();
  const transfer = page.getByRole('dialog');
  const renewalId = await transfer
    .getByRole('combobox', { name: 'Linked renewal', exact: true })
    .getByRole('option')
    .nth(1)
    .getAttribute('value');
  await transfer
    .getByRole('combobox', { name: 'Linked renewal', exact: true })
    .selectOption(renewalId!);
  await transfer.getByLabel('Transfer amount', { exact: true }).fill('850000');
  await transfer.getByLabel('Reason', { exact: true }).fill('Sample agreed renewal carryover');
  await transfer.getByRole('checkbox').check();
  await transfer
    .getByRole('button', { name: 'Confirm paired deposit transfer', exact: true })
    .click();
  await expect(transfer).toBeHidden();
  await expect(page.getByRole('row').filter({ hasText: 'l-1' })).toContainText('USh 0');
  await page.getByRole('button', { name: 'Transaction history', exact: true }).click();
  await expect(page.getByRole('cell', { name: 'Transfer in', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Transfer out', exact: true })).toBeVisible();
  await page.goto('/leases/l-1');
  await expect(page.getByText('2026-12-31', { exact: true })).toBeVisible();
});
test('LP-11/14 OWN-008 ACC-004: optional staff and co-owner interfaces respect their grants', async ({
  page,
}) => {
  await open(page, 'Accountant');
  await page.goto('/properties');
  await expect(page.getByRole('button', { name: 'Add property', exact: true })).toHaveCount(0);
  await page.goto('/expenses');
  await expect(page.getByRole('button', { name: 'Record expense', exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Preview role', exact: true }).selectOption('Assistant');
  await page.goto('/invoices');
  await expect(
    page.getByRole('heading', { name: 'This page is unavailable for your role' }),
  ).toBeVisible();
  await page.getByRole('combobox', { name: 'Preview role', exact: true }).selectOption('Co-owner');
  await page.goto('/properties');
  await expect(page.getByRole('heading', { name: 'Bukoto Heights', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ntinda Gardens', exact: true })).toHaveCount(0);
});
test('LP-11 error states: damaged local data, empty results, network and session recovery', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => localStorage.setItem('rental-frontend-v1', '{invalid'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Preview data unavailable' })).toBeVisible();
  await page.getByRole('button', { name: 'Restore sample data', exact: true }).click();
  await page.goto('/properties');
  await page.getByLabel('Search properties', { exact: true }).fill('NO MATCH EXPECTED');
  await expect(page.getByRole('heading', { name: 'Bukoto Heights', exact: true })).toHaveCount(0);
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Preview tools', exact: true }).click();
  await page.getByRole('button', { name: 'Preview network error', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Network-error preview' })).toBeVisible();
  await page.getByRole('button', { name: 'Retry connection', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Network-error preview' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Preview expired session', exact: true }).click();
  await expect(
    page.getByText('Your session has ended. Sign in to continue.'),
  ).toBeVisible();
});
test('LP-11 access and financial forms: automated accessibility checks', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByLabel('Email address', { exact: true })).toBeVisible();
  for (const view of ['login', 'cash', 'reports']) {
    if (view === 'cash') {
      await open(page);
      await page.getByRole('button', { name: 'Record cash', exact: true }).click();
    }
    if (view === 'reports') {
      await page.keyboard.press('Escape');
      await page.goto('/reports');
      await page.getByRole('heading', { name: 'Reports', exact: true }).waitFor();
    }
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(
      results.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
      view,
    ).toEqual([]);
  }
});

test('LP-11 SHR-001 ACC-002: tenant balances stay separated by property currency', async ({
  page,
}) => {
  const data = seed();
  data.properties.find((p) => p.id === 'p-3')!.currency = 'USD';
  const lease = data.leases.find((l) => l.id === 'l-4')!;
  lease.tenantId = 't-1';
  lease.rent = 1500;
  lease.deposit = 2000;
  data.deposits.find((d) => d.leaseId === 'l-4')!.amount = 2000;
  const invoice = data.invoices.find((i) => i.leaseId === 'l-4')!;
  invoice.rent = 1500;
  invoice.paid = 1500;
  const receipt = data.payments.find((p) => p.id === 'RCT-303')!;
  receipt.currency = 'USD';
  receipt.amount = 1600;
  receipt.allocations[0].amount = 1500;
  receipt.credit = 100;
  await page.goto('/login');
  await page.getByLabel('Email address', { exact: true }).waitFor();
  await page.evaluate(
    (value) => localStorage.setItem('rental-frontend-v1', JSON.stringify(value)),
    data,
  );
  await open(page, 'Tenant');
  await expect(page.locator('.metric').filter({ hasText: 'Security deposit' })).toContainText(
    '850,000',
  );
  await page.getByRole('combobox', { name: 'Dashboard currency', exact: true }).selectOption('USD');
  const deposit = page.locator('.metric').filter({ hasText: 'Security deposit' });
  await expect(deposit).toContainText('2,000.00');
  await expect(deposit).not.toContainText('852,000');
});
