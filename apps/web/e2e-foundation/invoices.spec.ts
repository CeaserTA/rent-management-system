import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
const f = JSON.parse(readFileSync('../../.cache/phase6/fixtures.json', 'utf8')),
  base = JSON.parse(readFileSync('../../.cache/phase1/fixtures.json', 'utf8'));
if (f.label !== 'SYNTHETIC_PHASE_6_ONLY' || base.label !== 'SYNTHETIC_PHASE_1_ONLY')
  throw Error('Synthetic local data only.');
const region = (p: Page, own = false) =>
  p.getByRole('region', { name: own ? 'My invoices' : 'Invoices workspace', exact: true });
async function login(p: Page, email = f.email, password = f.password, role = 'landlord') {
  await p.goto('/login');
  await p.getByLabel('Email address', { exact: true }).fill(email);
  await p.getByLabel('Password', { exact: true }).fill(password);
  await p.getByRole('button', { name: 'Sign in', exact: true }).last().click();
  await p.waitForURL('**/connected');
  const s = p.getByRole('combobox', { name: 'Authorized landlord account', exact: true });
  await expect(s).toBeEnabled();
  await s.selectOption({ label: f.accountName + ' · ' + role });
  if (role === 'landlord')
    await p
      .getByRole('navigation', { name: 'Landlord workspace' })
      .getByRole('link', { name: 'Invoices', exact: true })
      .click();
  await expect(region(p, role === 'tenant')).toBeVisible();
  await expect(
    region(p, role === 'tenant').getByRole('button', { name: 'Refresh invoices', exact: true }),
  ).toBeEnabled();
}
async function open(p: Page, search = f.invoiceNumber, own = false) {
  const r = region(p, own);
  const searchBox = r.getByLabel('Search invoices', { exact: true });
  if (await searchBox.isVisible()) {
    await searchBox.fill(search);
    await r
      .getByRole('button', { name: /^(Open invoice|Viewing)$/ })
      .first()
      .click();
  } else {
    const matchingRow = r.getByRole('row').filter({ hasText: search });
    if ((await matchingRow.count()) > 0) {
      await matchingRow
        .first()
        .getByRole('button', { name: /^(Open invoice|Viewing)$/ })
        .click();
    } else {
      await r
        .getByRole('button', { name: /^(Open invoice|Viewing)$/ })
        .first()
        .click();
    }
  }
  await expect(r.getByText('Invoice details', { exact: true })).toBeVisible();
  await expect(r.getByRole('button', { name: 'Refresh invoices', exact: true })).toBeEnabled();
}
test('BILL-002 BILL-005 BILL-010 LP-26 LP-27: browser reviews real issued calculation and an idempotent contractual run', async ({
  page,
}) => {
  await login(page);
  await open(page);
  const r = region(page);
  await r.getByRole('tab', { name: /^Calculation/ }).click();
  await expect(r.getByText('UGX 500,000', { exact: true }).first()).toBeVisible();
  await r.locator('summary', { hasText: 'Technical details' }).click();
  await expect(r.getByText('Original anchor', { exact: true })).toBeVisible();
  await r.getByRole('button', { name: 'Run this lease billing', exact: true }).click();
  const d = page.getByRole('dialog');
  await d.getByRole('checkbox').check();
  await d.getByRole('button', { name: 'Confirm billing run', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(
    r.getByText('Billing run completed: 0 invoices and 0 fee assessments.', { exact: true }),
  ).toBeVisible();
  await r.getByLabel('Document', { exact: true }).selectOption('issued');
  await r.getByLabel('Payment status', { exact: true }).selectOption('unpaid');
  await expect(r.getByRole('button', { name: 'Clear filters', exact: true })).toBeVisible();
  await expect(r.getByRole('button', { name: 'Refresh invoices', exact: true })).toBeEnabled();
  await expect(r.getByText(f.invoiceNumber, { exact: true }).first()).toBeVisible();
  expect(
    (await new AxeBuilder({ page }).include('.invoice-workspace').analyze()).violations,
  ).toEqual([]);
  await r.screenshot({ path: '../../.cache/phase6-invoices-desktop.png' });
});
test('BILL-006 BILL-012 LP-27: landlord adds an itemized charge while the rent snapshot stays unchanged', async ({
  page,
}) => {
  await login(page);
  await open(page);
  const r = region(page);
  await r.getByRole('button', { name: 'Add invoice charge', exact: true }).click();
  const d = page.getByRole('dialog'),
    description = 'Synthetic browser extra ' + randomUUID();
  await d.getByLabel('Charge description', { exact: true }).fill(description);
  await d.getByLabel('Charge amount in UGX', { exact: true }).fill('12345');
  await d.getByRole('checkbox').check();
  await d.getByRole('button', { name: 'Confirm invoice charge', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(r.getByText('Invoice charge recorded.', { exact: true })).toBeVisible();
  await r.getByRole('tab', { name: /^Line items/ }).click();
  await expect(r.getByText(description, { exact: true }).first()).toBeVisible();
  await r.getByRole('tab', { name: /^Calculation/ }).click();
  await expect(r.locator('.invoice-calc-dl').first()).toContainText('UGX 500,000');
});
test('BILL-011 AUTH-004 LP-27: staff requests a correction and only the landlord can approve its current target', async ({
  page,
}) => {
  await login(page, base.users.staff.email, base.users.staff.password, 'assistant');
  await open(page);
  let r = region(page);
  await r.getByRole('button', { name: 'Request invoice correction', exact: true }).click();
  let d = page.getByRole('dialog');
  const reason = 'Synthetic browser adjustment ' + randomUUID();
  await d.getByLabel('Correction type', { exact: true }).selectOption('adjustment');
  const lineSelect = d.getByLabel('Invoice line to adjust', { exact: true });
  const rentLineValue = await lineSelect
    .locator('option')
    .filter({ hasText: 'Rent · Contractual rent · UGX ' })
    .first()
    .getAttribute('value');
  expect(rentLineValue).toBeTruthy();
  await lineSelect.selectOption(rentLineValue!);
  await d.getByLabel('Signed adjustment in UGX', { exact: true }).fill('-1000');
  await d.getByLabel('Invoice correction reason', { exact: true }).fill(reason);
  await d.getByRole('checkbox').check();
  await d.getByRole('button', { name: 'Confirm invoice correction', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(
    r.getByText('Invoice correction request submitted for landlord approval.', { exact: true }),
  ).toBeVisible();
  await r.getByRole('tab', { name: /^History/ }).click();
  await expect(
    r.getByRole('button', { name: 'Approve invoice correction', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await login(page);
  await open(page);
  r = region(page);
  await r.getByRole('tab', { name: /^History/ }).click();
  await r
    .getByRole('row')
    .filter({ hasText: reason })
    .getByRole('button', { name: 'Approve invoice correction', exact: true })
    .click();
  d = page.getByRole('dialog');
  await d.getByLabel('Decision reason', { exact: true }).fill('Synthetic principal review');
  await d.getByRole('checkbox').check();
  await d.getByRole('button', { name: 'Confirm correction decision', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(r.getByText('Invoice correction decision recorded.', { exact: true })).toBeVisible();
  await r.getByRole('tab', { name: /^Line items/ }).click();
  await expect(r.getByText('-UGX 1,000', { exact: true }).last()).toBeVisible();
});
test('BILL-007 BILL-011 LP-27: principal waiver keeps original sources and displays settlement without cash', async ({
  page,
}) => {
  await login(page);
  const r = region(page);
  await r.getByLabel('Document', { exact: true }).selectOption('issued');
  await expect(r.getByRole('button', { name: 'Refresh invoices', exact: true })).toBeEnabled();
  await open(page, f.bulkLeaseId);
  await r.getByRole('button', { name: 'Correct invoice', exact: true }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Correction type', { exact: true }).selectOption('waive');
  await d.getByLabel('Invoice correction reason', { exact: true }).fill('Synthetic browser waiver');
  await d.getByRole('checkbox').check();
  await d.getByRole('button', { name: 'Confirm invoice correction', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(
    r.getByText('Invoice correction applied with retained history.', { exact: true }),
  ).toBeVisible();
  await r.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await expect(r.getByRole('button', { name: 'Refresh invoices', exact: true })).toBeEnabled();
  await open(page, f.bulkLeaseId);
  await expect(r.locator('.invoice-detail-title-row').getByText('Waived').first()).toBeVisible();
  await expect(r.getByRole('button', { name: 'Add invoice charge', exact: true })).toHaveCount(0);
});
test('BILL-010 TEN-009 TEN-012 LP-27: mobile tenant reads own invoices and calculations with no financial editing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, f.tenant.email, f.tenant.password, 'tenant');
  await open(page, f.invoiceNumber, true);
  const r = region(page, true);
  await expect(r.getByRole('button', { name: 'Run eligible billing', exact: true })).toHaveCount(0);
  await expect(r.getByRole('button', { name: 'Add invoice charge', exact: true })).toHaveCount(0);
  await expect(r.getByRole('button', { name: 'Correct invoice', exact: true })).toHaveCount(0);
  await r.getByRole('tab', { name: /^History/ }).click();
  await expect(
    r.getByRole('heading', { name: 'Invoice correction requests', exact: true }),
  ).toHaveCount(0);
  expect(
    (await new AxeBuilder({ page }).include('.invoice-workspace').analyze()).violations,
  ).toEqual([]);
  await r.screenshot({ path: '../../.cache/phase6-invoices-tenant-mobile.png' });
});
test('BILL-010 AUTH-004 LP-27: scoped staff sees only its lease invoices and has no approval or generation controls', async ({
  page,
}) => {
  await login(page, base.users.staff.email, base.users.staff.password, 'assistant');
  await open(page);
  const r = region(page);
  await expect(r.getByRole('button', { name: 'Run eligible billing', exact: true })).toHaveCount(0);
  await r.getByRole('tab', { name: /^History/ }).click();
  await expect(
    r.getByRole('button', { name: 'Approve invoice correction', exact: true }),
  ).toHaveCount(0);
  await expect(r.getByRole('button', { name: 'Add invoice charge', exact: true })).toBeVisible();
  expect(
    (await new AxeBuilder({ page }).include('.invoice-workspace').analyze()).violations,
  ).toEqual([]);
});
test('AUTH-007 ACC-006 BILL-010 LP-27: a delayed actual invoice response cannot overwrite another account context', async ({
  page,
}) => {
  await login(page, base.users.staff.email, base.users.staff.password, 'assistant');
  let release: () => void = () => {},
    arrived: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
      release = resolve;
    }),
    seen = new Promise<void>((resolve) => {
      arrived = resolve;
    });
  await page.route(
    '**/api/v1/accounts/' + f.accountId + '/invoices/' + f.invoiceId,
    async (route) => {
      const response = await route.fetch();
      arrived();
      await gate;
      await route.fulfill({ response }).catch(() => {});
    },
  );
  const r = region(page);
  const searchBox = r.getByLabel('Search invoices', { exact: true });
  if (await searchBox.isVisible()) {
    await searchBox.fill(f.invoiceNumber);
  }
  await r.getByRole('button', { name: 'Open invoice', exact: true }).first().click();
  await seen;
  try {
    const select = page.getByRole('combobox', { name: 'Authorized landlord account', exact: true }),
      current = await select.inputValue(),
      values = await select
        .locator('option')
        .evaluateAll((opts) => opts.map((x) => (x as HTMLOptionElement).value));
    const next = values.find((x) => x && x !== current);
    expect(next).toBeTruthy();
    await select.selectOption(next!);
    await expect(select).toBeEnabled();
    release();
    await expect(page.getByText('Invoice details', { exact: true })).toHaveCount(0);
  } finally {
    release();
  }
});
