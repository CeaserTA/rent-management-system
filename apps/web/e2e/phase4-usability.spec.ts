import { expect, test, type Page } from '@playwright/test';

const account = { id: 'phase4-account', name: 'Phase 4 Rentals', currency: 'UGX', timezone: 'Africa/Kampala' };
const root = '/accounts/' + account.id;
const user = { id: 'phase4-landlord', displayName: 'Grace Landlord', email: 'grace@example.test' };
const context = {
  accountId: account.id,
  accountName: account.name,
  contextId: 'phase4-ctx',
  contextType: 'membership',
  role: 'landlord',
};
const allFeatures = [
  'dashboard', 'buildings', 'tenants', 'leases', 'invoices', 'cash_records',
  'deposits', 'expenses', 'approvals', 'reports', 'exports', 'ownership_reports',
  'accounting_tax', 'report_snapshots', 'reminders', 'support', 'team', 'audit',
];

type NavFlags = { hasParkingSlots?: boolean; hasStaff?: boolean; hasPendingApprovals?: boolean };

async function setupFixture(
  page: Page,
  section: string,
  opts: {
    nav?: NavFlags;
    trialBannerText?: string | null;
    trialBannerContact?: string | null;
    smsStatus?: string;
    role?: string;
    features?: string[];
  } = {},
) {
  const posts: { path: string; body: unknown }[] = [];
  const activeContext = { ...context, role: opts.role ?? 'landlord' };
  const leaseRecord = {
    id: 'lease-1',
    unitId: 'unit-1',
    tenantId: 'tenant-1',
    tenantName: 'Amina Tenant',
    propertyId: 'building-1',
    propertyName: 'Acacia Court',
    unitName: 'A-1',
    currency: 'UGX',
    startOn: '2026-12-01',
    endExclusive: '2027-06-01',
    state: 'active',
    storedState: 'active',
    version: 1,
    today: '2026-12-07',
    permissions: {
      editDraft: false,
      activate: false,
      cancelDraft: false,
      amend: true,
      renew: true,
      moveout: true,
      uploadDocument: false,
    },
    currentTerms: {
      id: 'terms-1',
      versionNo: 1,
      sourceKind: 'initial',
      effectiveFrom: '2026-12-01',
      billingCycle: 'monthly',
      dueDay: 1,
      rentAmount: '500000',
      depositExpected: '500000',
      agreedAdvancePeriods: 0,
      graceDays: 3,
      lateFeeMode: 'none',
      lateFeeValue: null,
      prorationRule: 'none',
      currency: 'UGX',
    },
    terms: [
      {
        id: 'terms-1',
        versionNo: 1,
        sourceKind: 'initial',
        effectiveFrom: '2026-12-01',
        billingCycle: 'monthly',
        dueDay: 1,
        rentAmount: '500000',
        depositExpected: '500000',
        agreedAdvancePeriods: 0,
        graceDays: 3,
        lateFeeMode: 'none',
        lateFeeValue: null,
        prorationRule: 'none',
        currency: 'UGX',
      },
    ],
    events: [],
    deposit: { expected: '500000', currency: 'UGX', state: 'active' },
  };
  const invoiceRecord = {
    id: 'inv-1',
    leaseId: 'lease-1',
    tenantId: 'tenant-1',
    unitId: 'unit-1',
    propertyId: 'building-1',
    invoiceNumber: 'INV-100',
    tenantName: 'Amina Tenant',
    propertyName: 'Acacia Court',
    unitName: 'A-1',
    currency: 'UGX',
    issueOn: '2026-11-24',
    scheduledIssueOn: '2026-11-24',
    dueOn: '2026-12-01',
    graceEndOn: '2026-12-04',
    documentState: 'issued',
    paymentState: 'unpaid',
    delinquency: 'overdue',
    version: 1,
    periodStart: '2026-12-01',
    endExclusive: '2027-01-01',
    timezone: account.timezone,
    netCharges: '500000',
    amountPaid: '0',
    balanceDue: '500000',
    rentDue: '500000',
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
      if (path === root + '/notifications/manual') {
        return reply({
          id: 'notif-1',
          channel: 'sms',
          eventType: 'manual_notice',
          recipientPhone: '+256700000001',
          tenantName: 'Amina Tenant',
          messageBody: 'Hello',
          status: opts.smsStatus ?? 'sent',
          suppressReason: null,
          tenantId: 'tenant-1',
          invoiceId: null,
          scheduledAt: '2026-12-07T08:00:00Z',
          createdAt: '2026-12-07T08:00:00Z',
        });
      }
      if (path.endsWith('/charges')) {
        return reply({ ...invoiceRecord, version: 2, additionalCharges: '25000', balanceDue: '525000' });
      }
      if (path === root + '/move-outs/lease-1/complete') {
        return reply({ leaseId: 'lease-1', state: 'closed' });
      }
      if (path === root + '/deposits/entries') {
        return reply({ id: 'dep-1', type: (body as { type?: string })?.type ?? 'receipt' });
      }
      if (path === root + '/expenses') {
        return reply({ id: 'exp-1', status: 'authorized' });
      }
      return reply({ ok: true });
    }

    const responses: Record<string, unknown> = {
      '/auth/me': { user, contexts: [activeContext], activeContext, platformPermissions: [] },
      '/auth/sessions': [],
      '/auth/active-account': { accessToken: 'synthetic-token' },
      [root + '/subscription']: {
        version: 1,
        planId: 'starter',
        planName: 'Starter',
        state: 'trial',
        startsAt: '2026-12-01T00:00:00Z',
        endsAt: '2027-01-01T00:00:00Z',
        features: opts.features ?? allFeatures,
        readOnly: false,
        blocked: false,
        trialBannerText: opts.trialBannerText ?? null,
        trialBannerContact: opts.trialBannerContact ?? null,
      },
      [root + '/foundation']: {
        account,
        role: opts.features && !opts.features.includes('buildings') ? 'assistant' : activeContext.role,
        isSuperAdmin: !(opts.features && !opts.features.includes('buildings')),
        ...(opts.features && !opts.features.includes('buildings')
          ? {
              buildingScope: {
                isSuperAdmin: false,
                defaultPropertyId: 'prop-1',
                primaryPropertyId: 'prop-1',
                assignments: [{
                  propertyId: 'prop-1',
                  propertyName: 'Ntinda Court',
                  buildingRole: 'staff',
                  isPrimary: true,
                  permissions: ['foundation.read'],
                }],
              },
            }
          : {}),
        domainModulesConnected: true,
        navigation: {
          hasParkingSlots: opts.nav?.hasParkingSlots ?? false,
          hasStaff: opts.nav?.hasStaff ?? false,
          hasPendingApprovals: opts.nav?.hasPendingApprovals ?? false,
        },
        services: {
          database: true,
          queue: false,
          storageAvailable: true,
          storageDriver: 'local',
          recoveryTransport: 'dev-spool',
        },
      },
      [root + '/foundation/resources']: [
        { id: 'building-1', name: 'Acacia Court', kind: 'property', propertyRecord: true },
        { id: 'lease-1', name: 'Amina Tenant · Acacia Court A-1', kind: 'lease', leaseRecord: true, leaseState: 'active' },
      ],
      [root + '/files']: [],
      [root + '/reports/dashboard']: {
        periodStart: '2026-12-01',
        periodEnd: '2026-12-07',
        portfolio: { propertiesCount: 2, totalUnits: 6, occupiedUnits: 4, vacantUnits: 2, occupancyRatePercent: 66.7 },
        financialByCurrency: [],
        overdueSummary: { overdueInvoicesCount: 1, totalOverdueAmount: '500000' },
      },
      [root + '/reports/dashboard/tasks']: {
        setup: { buildingId: 'building-1', unitAdded: true, tenantAdded: true, leaseId: 'lease-1', paymentAdded: true },
        approvals: { expenses: 0, invoices: 0 },
        failedMessages: 0,
        overdue: { rows: [], more: false },
        dueSoon: { rows: [], more: false },
        ending: { rows: [], more: false },
      },
      [root + '/reports/performance']: { properties: [] },
      [root + '/reports/ownership-shares']: {
        periodStart: '2026-12-01',
        periodEnd: '2026-12-07',
        disclaimer: 'Informational ownership-share summary only.',
        breakdowns: [
          {
            propertyId: 'building-1',
            propertyName: 'Acacia Court',
            ownershipMode: 'sole',
            effectiveFrom: '2026-12-01',
            currency: 'UGX',
            partyShares: [
              {
                partyId: 'party-1',
                partyName: 'Grace Landlord',
                percentage: '100',
                attributedIncome: '500000',
                attributedAuthorizedExpenses: '0',
                attributedNetMeasure: '500000',
              },
            ],
          },
        ],
      },
      [root + '/reports/tax-summary']: { byProperty: [] },
      [root + '/reports/issued']: { items: [] },
      [root + '/expenses']: { items: [] },
      [root + '/payments']: { items: [] },
      [root + '/deposits/lease-1']: {
        summary: {
          leaseId: 'lease-1',
          currency: 'UGX',
          expectedDeposit: '500000',
          totalReceived: '500000',
          totalDeductions: '0',
          totalRefunded: '0',
          heldBalance: '500000',
        },
        entries: [],
      },
      [root + '/deposits/leases/lease-1']: {
        summary: {
          leaseId: 'lease-1',
          currency: 'UGX',
          initialExpectedAmount: '500000',
          netReceived: '500000',
          netDeducted: '0',
          netRefunded: '500000',
          heldBalance: '0',
        },
        entries: [],
      },
      [root + '/payments/record-context/lease-1']: {
        today: '2026-12-07',
        currency: 'UGX',
        totalDue: '0',
        creditAvailable: '0',
        oldestInvoice: null,
        invoice: null,
      },
      [root + '/leases/capabilities']: { readLeases: true, createLease: true },
      [root + '/leases/options']: { units: [], tenants: [] },
      [root + '/leases']: { items: [leaseRecord], nextAfter: null },
      [root + '/leases/lease-1']: leaseRecord,
      [root + '/leases/lease-1/documents']: [],
      [root + '/leases/lease-1/move-out']: {
        id: 'mo-1',
        state: 'in_progress',
        version: 1,
        noticeOn: '2026-12-01',
        intendedVacatingOn: '2026-12-15',
        actualVacatingOn: '2026-12-07',
        inspectionState: 'ready',
        keysReturned: true,
        notes: 'Unit inspected',
        checks: [
          { code: 'final_rent', state: 'reviewed', notes: 'Ready' },
          { code: 'credit', state: 'reviewed', notes: 'Ready' },
          { code: 'advance', state: 'reviewed', notes: 'Ready' },
          { code: 'deposit', state: 'reviewed', notes: 'Ready' },
          { code: 'authorization', state: 'reviewed', notes: 'Ready' },
          { code: 'remaining_debt', state: 'reviewed', notes: 'Ready' },
          { code: 'availability', state: 'reviewed', notes: 'Ready' },
        ],
      },
      [root + '/leases/lease-1/schedule-preview']: { items: [], nextIndex: null },
      [root + '/payments/record-options']: { canRecord: true, leases: [{ id: 'lease-1', tenantName: 'Amina Tenant', propertyName: 'Acacia Court', unitName: 'A-1', currency: 'UGX', startOn: '2026-12-01' }], filterLeases: [] },
      [root + '/invoices/capabilities']: { readInvoices: true, runBilling: true, exportInvoices: false },
      [root + '/invoices']: { items: [invoiceRecord], nextAfter: null },
      [root + '/invoices/inv-1']: {
        ...invoiceRecord,
        lines: [{ id: 'line-1', kind: 'rent', description: 'December rent', amount: '500000', netAmount: '500000' }],
        adjustments: [],
        events: [],
        requests: [],
        feeAssessment: null,
        permissions: { manage: true, generate: true, approve: true, correct: true },
      },
      [root + '/invoices/inv-1/calculation']: null,
      [root + '/billing/runs']: [],
      [root + '/invoices/schedules']: [],
      [root + '/billing/schedules']: [],
      [root + '/tenants/capabilities']: { readTenants: true, createTenant: true },
      [root + '/tenants']: { items: [], nextAfter: null },
      [root + '/notifications']: { items: [] },
      [root + '/notifications/config']: {
        id: 'cfg-1',
        accountId: account.id,
        providerDriver: 'mock',
        senderId: 'ESTATE',
        apiEndpoint: null,
        testAllowlist: ['+256700000001'],
        isActive: true,
        updatedAt: '2026-12-07T08:00:00Z',
      },
    };
    await reply(responses[path] ?? null);
  });

  await page.goto('/connected#' + section);
  return { posts };
}

test('LP-11: sidebar lists the requested groups, opens Rooms and finds previous page names', async ({ page }) => {
  await setupFixture(page, 'overview');
  const nav = page.getByRole('navigation', { name: 'Landlord workspace' });
  const workspace = nav.getByRole('region', { name: 'Workspace', exact: true });
  const property = workspace.getByRole('region', { name: 'Property', exact: true });
  const finances = nav.getByRole('region', { name: 'Finances' });
  const management = nav.getByRole('region', { name: 'Management' });

  await expect(workspace.getByRole('link')).toHaveText(['Dashboard', 'Buildings', 'Rooms', 'Tenants', 'Leases']);
  await expect(property.getByRole('link')).toHaveText(['Buildings', 'Rooms']);
  await expect(finances.getByRole('link')).toHaveText(['Invoices', 'Cash records', 'Deposits', 'Expenses']);
  await expect(management.getByRole('link')).toHaveText(['Reports', 'Notifications', 'Users', 'Activity & audit', 'Settings']);
  await expect(nav.getByRole('link', { name: 'Move-outs' })).toHaveCount(0);

  await property.getByRole('link', { name: 'Rooms' }).click();
  await expect(page).toHaveURL(/#rooms$/);
  await expect(page.getByRole('heading', { name: 'Rooms', exact: true })).toBeVisible();
  await expect(page.locator('.breadcrumb')).toHaveText('PropertyRooms');
  await expect(property.getByRole('link', { name: 'Rooms' })).toHaveAttribute('aria-current', 'page');
  await property.getByRole('link', { name: 'Buildings' }).click();
  await expect(page).toHaveURL(/#properties$/);
  await page.goBack();
  await expect(page).toHaveURL(/#rooms$/);

  const search = page.getByRole('button', { name: 'Find a workspace page' });
  const drawer = page.getByRole('dialog', { name: 'Search your workspace' });
  await search.click();
  await drawer.getByLabel('Find a workspace page').fill('units');
  await drawer.getByRole('link', { name: /Rooms/ }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page).toHaveURL(/#rooms$/);

  await search.click();
  await drawer.getByLabel('Find a workspace page').fill('Payments');
  await drawer.getByRole('link', { name: /Cash records/ }).click();
  await expect(page).toHaveURL(/#payments$/);
  await expect(page.getByRole('tablist', { name: 'Finances' }).getByRole('tab', { name: 'Cash records' })).toBeVisible();
});

test('LP-11: mobile navigation preserves the conditional Parking and Approvals links', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupFixture(page, 'rooms', { nav: { hasParkingSlots: true, hasStaff: false, hasPendingApprovals: true } });
  const menu = page.getByRole('button', { name: 'Open navigation' });
  const nav = page.getByRole('navigation', { name: 'Landlord workspace' });
  await menu.click();
  await expect(nav.getByRole('link', { name: 'Parking' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Approvals' })).toBeVisible();
  await nav.getByRole('link', { name: 'Rooms' }).click();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await menu.click();
  await nav.getByRole('link', { name: 'Leases' }).click();
  await expect(page).toHaveURL(/#leases$/);
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
});

test('LP-11: legacy navigation fragments still open their pages', async ({ page }) => {
  await setupFixture(page, 'tenants-leases');
  await expect(page).toHaveURL(/#tenants$/);
  await page.goto('/connected#money');
  await expect(page).toHaveURL(/#invoices$/);
  await page.goto('/connected#units');
  await expect(page).toHaveURL(/#rooms$/);
  await page.goto('/connected?lease=lease-1#move-outs');
  await expect(page).toHaveURL(/\?lease=lease-1#leases$/);
  await expect(page.getByRole('tab', { name: 'Move-out' })).toBeVisible();
});

test('LP-11: Rooms inherits Buildings access in the sidebar, search and direct route', async ({ page }) => {
  await setupFixture(page, 'overview', { features: ['dashboard'] });
  const nav = page.getByRole('navigation', { name: 'Landlord workspace' });
  await expect(nav.getByRole('link', { name: 'Dashboard' })).toBeVisible();
  await expect(nav.getByRole('region', { name: 'Property', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Find a workspace page' }).click();
  const drawer = page.getByRole('dialog', { name: 'Search your workspace' });
  await drawer.getByLabel('Find a workspace page').fill('rooms');
  await expect(drawer.getByText('No matching workspace pages.')).toBeVisible();
  await page.goto('/connected#rooms');
  await expect(page.getByText('You do not have permission to view this section for the selected building.', { exact: false })).toBeVisible();
});

test('4C: #move-outs deep link redirects to Leases and Lease details Move-out tab provides financial closure', async ({ page }) => {
  const { posts } = await setupFixture(page, 'move-outs');
  await expect(page).toHaveURL(/#leases$/);
  await page.getByText('Amina Tenant').first().click();
  await page.getByRole('tab', { name: 'Move-out' }).click();
  await expect(page.getByRole('heading', { name: '4. Closure' })).toBeVisible();
  await page.getByLabel('Closure reason').fill('Final key handover complete');
  await page.getByLabel(/I confirm final move-out closure/).check();
  await page.getByRole('button', { name: 'Complete move-out' }).click();
  await expect(page.getByText('Move-out financial closure completed and room released.')).toBeVisible();
  expect(posts.some((p) => p.path.endsWith('/move-out/complete') || p.path.includes('/move-outs/'))).toBe(true);
});

test('4A: clean labels on Reports, retired trial banner (CR-012), New lease drawer, and distinct SMS outcomes', async ({ page }) => {
  await setupFixture(page, 'reports', {
    trialBannerContact: 'Call +256 700 111 222 to continue your plan.',
    smsStatus: 'queued',
  });
  await expect(page.locator('.lease-trial-banner')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Accounting overview' })).toBeVisible();
  const cashSummary = page.getByRole('region', { name: 'Portfolio and cash summary' });
  await expect(cashSummary.getByText('6', { exact: true })).toBeVisible();
  await expect(cashSummary.getByText('4 with active leases, 2 vacant')).toBeVisible();
  const ownership = page.getByRole('region', { name: 'Ownership summary' });
  await expect(ownership.getByText(/Grace Landlord/)).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/R-0[468]/);

  await page.goto('/connected#notifications');
  await page.getByLabel('Recipient phone').fill('+256700000001');
  await page.getByLabel('Manual SMS message').fill('Friendly rent reminder');
  await page.getByRole('button', { name: 'Send manual SMS' }).click();
  await expect(page.getByText('Message is queued; check Status for delivery.')).toBeVisible();
});

test('4B: routine add charge needs no confirmation checkbox, while deposit deduction requires reason and confirmation', async ({ page }) => {
  const { posts } = await setupFixture(page, 'invoices');
  await page.getByText('INV-100').first().click();
  await page.getByRole('button', { name: 'Add invoice charge' }).click();
  const chargeDialog = page.getByRole('dialog', { name: 'Add invoice charge' });
  await expect(chargeDialog.locator('input[type="checkbox"]')).toHaveCount(0);
  await chargeDialog.getByLabel('Charge description').fill('Water bill');
  await chargeDialog.getByLabel(/Charge amount/).fill('25000');
  await chargeDialog.getByRole('button', { name: 'Add charge' }).click();
  await expect(page.getByText('Added charge "Water bill" to INV-100.')).toBeVisible();
  expect(posts.some((p) => p.path.endsWith('/charges'))).toBe(true);

  await page.goto('/connected#deposits');
  await page.getByLabel('Lease').selectOption('lease-1');
  await page.getByLabel('Deposit entry').selectOption('deduction');
  await page.getByLabel('Amount').fill('50000');
  await expect(page.getByRole('button', { name: 'Record deposit entry' })).toBeDisabled();
  await page.getByLabel('Reason', { exact: true }).fill('Broken window repair');
  await expect(page.getByRole('button', { name: 'Record deposit entry' })).toBeDisabled();
  await page.getByLabel(/I confirm this deposit deduction/).check();
  await page.getByRole('button', { name: 'Record deposit entry' }).click();
  await expect(page.getByText('Deposit deduction recorded.')).toBeVisible();
});
