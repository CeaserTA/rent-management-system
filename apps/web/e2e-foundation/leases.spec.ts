import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
const fixture = JSON.parse(readFileSync('../../.cache/phase5/fixtures.json', 'utf8'));
const base = JSON.parse(readFileSync('../../.cache/phase1/fixtures.json', 'utf8'));
if (fixture.label !== 'SYNTHETIC_PHASE_5_ONLY' || base.label !== 'SYNTHETIC_PHASE_1_ONLY')
  throw Error('Synthetic local data only.');
const region = (p: Page, own = false) =>
  p.getByRole('region', { name: own ? 'My leases' : 'Leases workspace', exact: true });
const sheet = (p: Page) => p.locator('.lease-detail-sheet');
const day = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
function months(d: string, n: number) {
  const x = new Date(d + 'T00:00:00Z'),
    v = x.getUTCDate();
  x.setUTCDate(1);
  x.setUTCMonth(x.getUTCMonth() + n);
  const end = new Date(x);
  end.setUTCMonth(end.getUTCMonth() + 1);
  end.setUTCDate(0);
  x.setUTCDate(Math.min(v, end.getUTCDate()));
  return x.toISOString().slice(0, 10);
}
async function login(
  p: Page,
  email = fixture.email,
  password = fixture.password,
  role = 'landlord',
) {
  await p.goto('/login');
  await p.getByLabel('Email address', { exact: true }).fill(email);
  await p.getByLabel('Password', { exact: true }).fill(password);
  await p.getByRole('button', { name: 'Sign in', exact: true }).last().click();
  await p.waitForURL('**/connected');
  const select = p.getByRole('combobox', { name: 'Authorized landlord account', exact: true });
  await expect(select).toBeEnabled();
  await select.selectOption({ label: fixture.accountName + ' · ' + role });
  if (role === 'landlord')
    await p
      .getByRole('navigation', { name: 'Landlord workspace' })
      .getByRole('link', { name: 'Leases', exact: true })
      .click();
  await expect(region(p, role === 'tenant')).toBeVisible();
  await expect(
    region(p, role === 'tenant').getByRole('button', { name: 'Refresh leases', exact: true }),
  ).toBeEnabled();
}
async function open(p: Page, id = fixture.leaseId, own = false) {
  const r = region(p, own);
  const searchBox = r.getByLabel('Search leases', { exact: true });
  if (await searchBox.isVisible()) {
    await searchBox.fill(id);
  }
  const byLeaseAttr = r.locator(`tr:has([data-lease-id="${id}"])`);
  if ((await byLeaseAttr.count()) > 0) {
    await byLeaseAttr
      .first()
      .getByRole('button', { name: /^(Open lease|Viewing)$/ })
      .click();
  } else {
    await r
      .getByRole('button', { name: /^(Open lease|Viewing)$/ })
      .first()
      .click();
  }
  await expect(sheet(p).getByRole('tab', { name: 'Summary' })).toBeVisible();
}
async function newDraft(p: Page) {
  await p
    .getByRole('navigation', { name: 'Landlord workspace' })
    .getByRole('link', { name: 'Buildings', exact: true })
    .click();
  const portfolio = p.getByRole('region', { name: 'Building portfolio', exact: true });
  await expect(portfolio.getByText('Selected', { exact: true })).toBeVisible();
  await portfolio.getByRole('button', { name: 'Add unit', exact: true }).click();
  let d = p.getByRole('dialog');
  const name = 'Browser Phase 5 unit ' + randomUUID();
  await d.getByLabel('Unit name', { exact: true }).fill(name);
  await d.getByLabel('Base rent', { exact: true }).fill('310000');
  await d.getByLabel('Default security deposit', { exact: true }).fill('600000');
  const u = p.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/units'));
  await d.getByRole('button', { name: 'Save unit', exact: true }).click();
  const unit = (await (await u).json()).data;
  await expect(d).toBeHidden();
  await p
    .getByRole('navigation', { name: 'Landlord workspace' })
    .getByRole('link', { name: 'Leases', exact: true })
    .click();
  await region(p).getByRole('button', { name: 'Create lease', exact: true }).first().click();
  d = p.getByRole('dialog', { name: 'Create lease draft' });
  await d.getByLabel('Lease tenant', { exact: true }).selectOption(fixture.tenantId);
  await d.getByLabel('Lease unit', { exact: true }).selectOption(unit.id);
  await d.getByLabel('Lease start date', { exact: true }).fill(day());
  await d.getByLabel('Lease end date (exclusive)', { exact: true }).fill(months(day(), 6));
  await d.getByLabel('Billing cycle', { exact: true }).selectOption('monthly');
  await d.getByLabel('Rent per billing period', { exact: true }).fill('310000');
  await d.getByLabel('Agreed security deposit', { exact: true }).fill('600000');
  await d.getByLabel('Due day in period-start month', { exact: true }).fill('5');
  await d.getByLabel('Grace days', { exact: true }).fill('3');
  await d.getByLabel('One-time late fee rule', { exact: true }).selectOption('percentage');
  await d.getByLabel('Late fee percentage', { exact: true }).fill('5');
  await d.getByLabel('Proration rule', { exact: true }).selectOption('actual_days');
  await d
    .getByLabel('Reason for lease change', { exact: true })
    .fill('Synthetic browser lease agreement');
  await d.getByRole('checkbox').check();
  const created = p.waitForResponse(
    (r) => r.request().method() === 'POST' && /\/leases$/.test(r.url()),
  );
  await d.getByRole('button', { name: 'Save lease draft', exact: true }).click();
  const result = (await (await created).json()).data;
  await expect(d).toBeHidden();
  await expect(
    sheet(p).getByRole('tab', { name: 'Summary' }),
  ).toBeVisible();
  return { id: result.id, unitName: name, start: day(), end: months(day(), 6) };
}
async function activate(p: Page) {
  await sheet(p).getByRole('button', { name: 'Activate lease', exact: true }).click();
  const d = p.getByRole('dialog', { name: 'Review lease activation' });
  await d
    .getByLabel('Reason for lease change', { exact: true })
    .fill('Synthetic browser activation');
  await d.getByRole('checkbox').check();
  await d.getByRole('button', { name: 'Confirm lease activation', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(
    sheet(p).getByText('Lease activated. Occupancy commitment recorded.', { exact: true }),
  ).toBeVisible();
}
test('LEASE-001 LEASE-006 PROP-009 DEP-001 LP-21 LP-22 LP-24: browser creates and activates a real lease with calendar and expected deposit', async ({
  page,
}) => {
  await login(page);
  await newDraft(page);
  await activate(page);
  await expect(sheet(page).getByText('UGX 600,000', { exact: true }).first()).toBeVisible();
  await sheet(page).getByRole('tab', { name: /^Rent schedule/ }).click();
  await expect(
    sheet(page).getByRole('heading', { name: 'Rent schedule preview', exact: true }),
  ).toBeVisible();
  await expect(
    sheet(page).getByRole('button', { name: 'Edit draft terms', exact: true }),
  ).toHaveCount(0);
  await sheet(page).screenshot({ path: '../../.cache/phase5-lease-desktop.png' });
});
test('LEASE-014 LEASE-016 REN-002 LP-23: browser appends future terms and creates a linked renewal preserving the predecessor', async ({
  page,
}) => {
  await login(page);
  const lease = await newDraft(page);
  await activate(page);
  await sheet(page).getByRole('button', { name: 'Amend future terms', exact: true }).click();
  let d = page.getByRole('dialog', { name: 'Amend future lease terms' });
  await d.getByLabel('Amendment effective date', { exact: true }).fill(months(lease.start, 1));
  await d.getByLabel('Rent per billing period', { exact: true }).fill('400000');
  await d
    .getByLabel('Reason for lease change', { exact: true })
    .fill('Synthetic prospective rent change');
  await d.getByRole('checkbox').check();
  await d.getByRole('button', { name: 'Save future amendment', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(
    sheet(page).getByText('Prospective terms amendment recorded.', { exact: true }),
  ).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Create linked renewal', exact: true }).click();
  d = page.getByRole('dialog', { name: 'Create linked lease renewal' });
  await expect(d.getByLabel('Lease start date', { exact: true })).toHaveValue(lease.end);
  await d.getByLabel('Lease end date (exclusive)', { exact: true }).fill(months(lease.end, 6));
  await d.getByLabel('Rent per billing period', { exact: true }).fill('450000');
  await d
    .getByLabel('Reason for lease change', { exact: true })
    .fill('Synthetic renewal agreement');
  await d.getByRole('checkbox').check();
  await d.getByRole('button', { name: 'Save renewal draft', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(sheet(page).getByText('Linked predecessor', { exact: true })).toBeVisible();
  await expect(sheet(page).getByText(lease.unitName, { exact: false }).first()).toBeVisible();
  await activate(page);
});
test('TEN-009 TEN-012 LEASE-001 FILE-003 LP-21 LP-23: actual tenant portal shows own lease terms and attached documents on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, fixture.tenant.email, fixture.tenant.password, 'tenant');
  await open(page, fixture.leaseId, true);
  const r = sheet(page);
  await expect(r.getByRole('button', { name: 'Create lease', exact: true })).toHaveCount(0);
  await expect(r.getByRole('button', { name: 'Activate lease', exact: true })).toHaveCount(0);
  await r.getByRole('tab', { name: /^Documents/ }).click();
  await expect(r.getByRole('heading', { name: 'Lease documents', exact: true })).toBeVisible();
  await expect(
    r.getByRole('button', { name: 'Download lease document', exact: true }),
  ).toBeVisible();
  expect((await new AxeBuilder({ page }).include('.lease-detail-sheet').analyze()).violations).toEqual(
    [],
  );
  await sheet(page).screenshot({ path: '../../.cache/phase5-lease-portal-mobile.png' });
});
test('MOVE-001 MOVE-002 MOVE-008 LP-24: browser records operational move-out evidence while financial closure remains blocked', async ({
  page,
}) => {
  await login(page);
  await open(page);
  await sheet(page).getByRole('button', { name: 'Record move-out review', exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Record move-out review' });
  await d.getByLabel('Notice date', { exact: true }).fill(day());
  await d.getByLabel('Intended vacating date', { exact: true }).fill(day());
  await d.getByLabel('Actual vacating date', { exact: true }).fill(day());
  await d.getByLabel('Inspection / repairs readiness', { exact: true }).selectOption('ready');
  await d.getByRole('checkbox', { name: 'Keys returned', exact: true }).check();
  await d.getByLabel('Operational notes', { exact: true }).fill('Synthetic browser review only');
  await d.getByRole('checkbox', { name: 'I confirm these lease details.', exact: true }).check();
  await d.getByRole('button', { name: 'Save move-out review', exact: true }).click();
  await expect(d).toBeHidden();
  await sheet(page).getByRole('tab', { name: /^Move-out/ }).click();
  await expect(
    sheet(page).getByRole('heading', { name: 'Move-out review', exact: true }),
  ).toBeVisible();
  await expect(
    sheet(page).getByText('Financial completion is unavailable', { exact: false }),
  ).toBeVisible();
  expect((await new AxeBuilder({ page }).include('.lease-detail-sheet').analyze()).violations).toEqual(
    [],
  );
});
test('LEASE-013 FILE-001 FILE-003 LP-23: native browser upload remains quarantined without scanner acceptance', async ({
  page,
}) => {
  await login(page);
  await open(page);
  const r = sheet(page);
  await r.getByRole('tab', { name: /^Documents/ }).click();
  await r.getByLabel('Private lease document', { exact: true }).setInputFiles({
    name: 'synthetic-phase5-browser.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\nSynthetic browser phase5 ' + randomUUID()),
  });
  await r.getByRole('button', { name: 'Upload lease document', exact: true }).click();
  await expect(
    r.getByText('File scanning is unavailable; the file remains quarantined.', { exact: true }),
  ).toBeVisible();
  const row = r.getByRole('row').filter({ hasText: 'synthetic-phase5-browser.pdf' }).last();
  await expect(row).toContainText('Quarantined');
  await expect(row.getByRole('button', { name: 'Attach clean document', exact: true })).toHaveCount(
    0,
  );
});
test('AUTH-004 LEASE-013 LP-21 LP-23: document-only staff can view its granted lease without lifecycle controls', async ({
  page,
}) => {
  await login(page, base.users.staff.email, base.users.staff.password, 'assistant');
  await open(page);
  await expect(sheet(page).getByRole('button', { name: 'Create lease', exact: true })).toHaveCount(
    0,
  );
  await expect(
    sheet(page).getByRole('button', { name: 'Activate lease', exact: true }),
  ).toHaveCount(0);
  await expect(
    sheet(page).getByRole('button', { name: 'Record move-out review', exact: true }),
  ).toHaveCount(0);
  await sheet(page).getByRole('tab', { name: /^Documents/ }).click();
  await expect(
    sheet(page).getByRole('heading', { name: 'Lease documents', exact: true }),
  ).toBeVisible();
});
test('AUTH-007 ACC-006 LEASE-001 LP-21: a delayed real lease response cannot appear after staff switches account', async ({
  page,
}) => {
  await login(page, base.users.staff.email, base.users.staff.password, 'assistant');
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let arrived: () => void = () => {};
  const seen = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  await page.route(
    '**/api/v1/accounts/' + fixture.accountId + '/leases/' + fixture.leaseId,
    async (route) => {
      const response = await route.fetch();
      arrived();
      await gate;
      await route.fulfill({ response }).catch(() => {});
    },
  );
  const r = region(page);
  const searchBox = r.getByLabel('Search leases', { exact: true });
  if (await searchBox.isVisible()) {
    await searchBox.fill(fixture.leaseId);
  }
  await r.getByRole('button', { name: 'Open lease', exact: true }).first().click();
  await seen;
  try {
    await sheet(page).getByRole('button', { name: 'Close lease details' }).click();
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
    await expect(sheet(page)).toHaveCount(0);
  } finally {
    release();
  }
});
