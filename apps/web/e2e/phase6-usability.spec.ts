import { expect, test, type Page } from '@playwright/test';

const account = { id: 'phase6-account', name: 'Phase 6 Rentals', currency: 'UGX', timezone: 'Africa/Kampala' };
const root = '/accounts/' + account.id;
const user = { id: 'phase6-user', displayName: 'Grace Landlord', email: 'grace@example.test' };
const context = {
  accountId: account.id,
  accountName: account.name,
  contextId: 'phase6-ctx',
  contextType: 'membership',
  role: 'landlord',
};
const allFeatures = [
  'dashboard', 'buildings', 'tenants', 'leases', 'invoices', 'cash_records',
  'deposits', 'expenses', 'approvals', 'reports', 'exports', 'ownership_reports',
  'accounting_tax', 'report_snapshots', 'reminders', 'support', 'team', 'audit',
];

async function setupPhase6(page: Page, section: string) {
  const posts: { path: string; body: unknown }[] = [];
  const leaseRecord = {
    id: 'lease-1',
    unitId: 'unit-1',
    tenantId: 'tenant-1',
    tenantName: 'Amina Tenant',
    propertyId: 'building-1',
    propertyName: 'Acacia Court',
    unitName: 'A-1',
    currency: 'UGX',
    startOn: '2028-02-01',
    endExclusive: '2028-03-01',
    state: 'active',
    storedState: 'active',
    version: 1,
    today: '2028-02-10',
    permissions: { editDraft: false, activate: false, cancelDraft: false, amend: true, renew: true, moveout: true, uploadDocument: false },
    terms: [
      {
        id: 'terms-1',
        versionNo: 1,
        sourceKind: 'initial',
        effectiveFrom: '2028-02-01',
        billingCycle: 'monthly',
        dueDay: 1,
        dueOffset: null,
        rent: '500000',
        deposit: '500000',
        advancePeriods: 0,
        graceDays: 3,
        feeEnabled: false,
        feeType: null,
        feeValue: '0',
        prorationRule: 'actual_days',
        currency: 'UGX',
      },
    ],
    events: [],
    deposit: { expectedAmount: '500000', currency: 'UGX', state: 'active' },
  };
  const invoiceRecord = {
    id: 'inv-1',
    leaseId: 'lease-1',
    tenantId: 'tenant-1',
    unitId: 'unit-1',
    propertyId: 'building-1',
    invoiceNumber: 'INV-600',
    tenantName: 'Amina Tenant',
    propertyName: 'Acacia Court',
    unitName: 'A-1',
    currency: 'UGX',
    issueOn: '2028-01-25',
    scheduledIssueOn: '2028-01-25',
    dueOn: '2028-02-01',
    graceEndOn: '2028-02-04',
    documentState: 'issued',
    paymentState: 'settled',
    delinquency: 'none',
    version: 1,
    periodStart: '2028-02-01',
    endExclusive: '2028-03-01',
    timezone: account.timezone,
    netCharges: '0',
    amountPaid: '0',
    balanceDue: '0',
    rentDue: '0',
    additionalCharges: '0',
    lateFees: '0',
  };

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.slice('/api/v1'.length);
    const reply = (data: unknown) => route.fulfill({ json: { data } });

    if (req.method() === 'POST') {
      const body = req.postDataJSON?.() ?? null;
      posts.push({ path, body });
      if (path === root + '/leases') {
        return reply({ ...leaseRecord, id: 'lease-new', state: 'draft', storedState: 'draft', endExclusive: (body as { endExclusive?: string | null })?.endExclusive ?? null });
      }
      if (path === root + '/reports/issue') {
        return reply({ id: 'snap-1', reportType: 'ownership_share_summary', periodStart: '2028-02-01', periodEnd: '2028-02-29', revisionNumber: 1, snapshotSha256: 'abcdef1234567890abcdef1234567890', issuedAt: '2028-02-10T10:00:00Z' });
      }
      return reply({ ok: true });
    }

    const responses: Record<string, unknown> = {
      '/auth/me': { user, contexts: [context], activeContext: context, platformPermissions: [] },
      '/auth/sessions': [],
      '/auth/active-account': { accessToken: 'synthetic-token' },
      [root + '/subscription']: {
        version: 1, planId: 'starter', planName: 'Starter', state: 'active',
        startsAt: '2028-01-01T00:00:00Z', endsAt: '2029-01-01T00:00:00Z',
        features: allFeatures, readOnly: false, blocked: false,
      },
      [root + '/foundation']: {
        account, role: 'landlord', domainModulesConnected: true,
        navigation: { hasParkingSlots: false, hasStaff: false, hasPendingApprovals: false },
        services: { database: true, queue: false, storageAvailable: true, storageDriver: 'local', recoveryTransport: 'dev-spool' },
      },
      [root + '/foundation/resources']: [
        { id: 'building-1', name: 'Acacia Court', kind: 'property', propertyRecord: true },
        { id: 'lease-1', name: 'Amina Tenant · Acacia Court A-1', kind: 'lease', leaseRecord: true, leaseState: 'active' },
      ],
      [root + '/files']: [
        { id: 'file-1', parentId: 'building-1', filename: 'suspect.pdf', contentType: 'application/pdf', byteSize: 4096, scanState: 'infected', version: 1 },
        { id: 'file-2', parentId: 'building-1', filename: 'pending.pdf', contentType: 'application/pdf', byteSize: 4096, scanState: 'quarantine', version: 1 },
      ],
      [root + '/leases/capabilities']: { readLeases: true, createLease: true },
      [root + '/leases/options']: {
        units: [{ id: 'unit-1', name: 'A-1', propertyId: 'building-1', propertyName: 'Acacia Court', currency: 'UGX', baseRent: '500000', defaultDeposit: '500000' }],
        tenants: [{ id: 'tenant-1', fullName: 'Amina Tenant' }],
      },
      [root + '/leases']: { items: [leaseRecord], nextAfter: null },
      [root + '/leases/lease-1']: leaseRecord,
      [root + '/leases/lease-1/documents']: [],
      [root + '/leases/lease-1/move-out']: {
        noticeOn: '2028-02-01', intendedVacatingOn: '2028-02-29', actualVacatingOn: '2028-02-29',
        inspectionState: 'ready', keysReturned: true, notes: 'Checked', checks: [],
      },
      [root + '/leases/lease-1/schedule-preview']: { items: [], nextIndex: null },
      [root + '/invoices/capabilities']: { readInvoices: true, runBilling: false, exportInvoices: false },
      [root + '/invoices']: { items: [invoiceRecord], nextAfter: null },
      [root + '/billing/runs']: [],
      [root + '/payments/record-options']: { canRecord: true, leases: [], filterLeases: [] },
      [root + '/deposits/lease-1']: {
        summary: { leaseId: 'lease-1', currency: 'UGX', initialExpectedAmount: '500000', netReceived: '500000', netDeducted: '0', netRefunded: '0', heldBalance: '500000', expectedOutstanding: '0' },
        entries: [],
      },
      [root + '/reports/dashboard']: {
        periodStart: '2028-02-01', periodEnd: '2028-02-29',
        portfolio: { propertiesCount: 1, totalUnits: 2, occupiedUnits: 1, vacantUnits: 1, occupancyRatePercent: 50 },
        financialByCurrency: [], overdueSummary: { overdueInvoicesCount: 0, totalOverdueAmount: '0' },
      },
      [root + '/reports/ownership-shares']: { periodStart: '2028-02-01', periodEnd: '2028-02-29', disclaimer: 'Informational only.', breakdowns: [] },
      [root + '/reports/tax-summary']: { byProperty: [] },
      [root + '/reports/issued']: {
        items: [
          { id: 'snap-1', reportType: 'ownership_share_summary', periodStart: '2028-02-01', periodEnd: '2028-02-29', revisionNumber: 1, snapshotSha256: 'abcdef1234567890abcdef1234567890', issuedAt: '2028-02-10T10:00:00Z' },
        ],
      },
      [root + '/expenses']: { items: [] },
    };
    await reply(responses[path] ?? null);
  });

  await page.goto('/connected#' + section);
  return { posts };
}

test('6: Lease ends on converts inclusive date to exclusive on submit and displays inclusive leap-year last day', async ({ page }) => {
  const { posts } = await setupPhase6(page, 'leases');
  // Stored endExclusive 2028-03-01 renders as inclusive 29 Feb 2028
  await expect(page.getByText(/29 Feb 2028/)).toBeVisible();

  await page.getByRole('button', { name: 'New lease' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'New lease' });
  await expect(dialog.getByText('The last day of the lease. Leave blank for an open-ended lease.')).toBeVisible();

  await dialog.getByLabel('Tenant', { exact: true }).selectOption('tenant-1');
  await dialog.getByLabel('Building', { exact: true }).selectOption('building-1');
  await dialog.getByLabel('Room', { exact: true }).selectOption('unit-1');
  await dialog.getByLabel('Lease start date').fill('2026-12-01');
  await dialog.getByLabel('Lease ends on').fill('2026-12-31');

  await dialog.locator('summary', { hasText: 'More terms' }).click();
  await expect(dialog.getByLabel('Rent due on day')).toBeVisible();
  await expect(dialog.getByLabel('Days before rent is late')).toBeVisible();
  await expect(dialog.getByLabel('Partial first month')).toBeVisible();
  await expect(dialog.getByLabel('Months paid in advance')).toBeVisible();

  await dialog.getByRole('button', { name: 'Save as draft' }).click();
  const leasePost = posts.find((p) => p.path === root + '/leases');
  expect(leasePost).toBeTruthy();
  expect((leasePost?.body as { endExclusive?: string }).endExclusive).toBe('2027-01-01');
});

test('6: Plain-language labels on Invoices, Deposits, Move-out, Reports Advanced, and Private files', async ({ page }) => {
  await setupPhase6(page, 'invoices');
  await expect(page.getByRole('columnheader', { name: 'Amount due' })).toBeVisible();
  await expect(page.locator('table').getByText('Nothing to pay')).toBeVisible();

  await page.goto('/connected#deposits');
  await expect(page.getByLabel('Deposit entry').locator('option[value="deduction"]')).toHaveText('Deduct from deposit');

  await page.goto('/connected#reports');
  // Snapshot button and checksum are inside Advanced (collapsed initially)
  await expect(page.getByRole('button', { name: 'Save a locked copy of this report' })).toBeHidden();
  await page.locator('details.report-advanced-panel summary').click();
  await expect(page.getByRole('button', { name: 'Save a locked copy of this report' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy checksum' })).toBeVisible();

  await page.goto('/connected#settings');
  await expect(page.getByText('Blocked: virus found')).toBeVisible();
  await expect(page.getByText('Held for review')).toBeVisible();
});
