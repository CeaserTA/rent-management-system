import { expect, test, type Page } from '@playwright/test';

const account = { id: 'phase5-account', name: 'Phase 5 Rentals', currency: 'UGX', timezone: 'Africa/Kampala' };
const root = '/accounts/' + account.id;
const user = { id: 'phase5-user', displayName: 'Grace Landlord', email: 'grace@example.test' };
const allFeatures = [
  'dashboard', 'buildings', 'tenants', 'leases', 'invoices', 'cash_records',
  'deposits', 'expenses', 'approvals', 'reports', 'reminders', 'support', 'team', 'audit',
];

async function setupPhase5(
  page: Page,
  section: string,
  opts: {
    role?: 'landlord' | 'accountant';
    reverseResult?: 'applied' | 'pending_approval';
    isActive?: boolean;
    providerDriver?: string;
    lastReminderRunAt?: string | null;
    serverFieldError?: boolean;
  } = {},
) {
  const role = opts.role ?? 'landlord';
  const context = {
    accountId: account.id,
    accountName: account.name,
    contextId: 'phase5-ctx',
    contextType: 'membership',
    role,
  };
  let paymentState: 'posted' | 'reversed' = 'posted';
  const posts: { path: string; body: unknown }[] = [];
  const leaseOpt = {
    id: 'lease-1',
    tenantName: 'Amina Tenant',
    propertyName: 'Acacia Court',
    unitName: 'A-1',
    currency: 'UGX',
    startOn: '2026-12-01',
  };

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.slice('/api/v1'.length);
    const reply = (data: unknown) => route.fulfill({ json: { data } });

    if (req.method() === 'POST') {
      const body = req.postDataJSON?.() ?? null;
      posts.push({ path, body });
      if (path === root + '/payments/reverse') {
        if ((opts.reverseResult ?? 'applied') === 'applied') {
          paymentState = 'reversed';
          return reply({ status: 'applied', paymentId: 'pay-1' });
        }
        return reply({ status: 'pending_approval', requestId: 'req-1' });
      }
      if (path === root + '/tenants' && opts.serverFieldError) {
        return route.fulfill({
          status: 400,
          json: {
            error: {
              code: 'INVALID_REQUEST',
              message: 'Enter a valid international phone number starting with + (for example, +256700000001).',
              fields: {
                phone: 'Enter a valid international phone number starting with + (for example, +256700000001).',
              },
            },
          },
        });
      }
      return reply({ ok: true });
    }

    const responses: Record<string, unknown> = {
      '/auth/me': { user, contexts: [context], activeContext: context, platformPermissions: [] },
      '/auth/sessions': [],
      '/auth/active-account': { accessToken: 'synthetic-token' },
      [root + '/subscription']: {
        version: 1,
        planId: 'starter',
        planName: 'Starter',
        state: 'active',
        startsAt: '2026-12-01T00:00:00Z',
        endsAt: '2027-01-01T00:00:00Z',
        features: allFeatures,
        readOnly: false,
        blocked: false,
      },
      [root + '/foundation']: {
        account,
        role,
        domainModulesConnected: true,
        navigation: { hasParkingSlots: false, hasStaff: role === 'accountant', hasPendingApprovals: false },
        services: { database: true, queue: false, storageAvailable: true, storageDriver: 'local', recoveryTransport: 'dev-spool' },
      },
      [root + '/foundation/resources']: [
        { id: 'lease-1', name: 'Amina Tenant · Acacia Court A-1', kind: 'lease', leaseRecord: true, leaseState: 'active' },
      ],
      [root + '/files']: [],
      [root + '/payments/record-options']: { canRecord: true, leases: [leaseOpt], filterLeases: [leaseOpt] },
      [root + '/payments/record-context/lease-1']: {
        today: '2026-12-07',
        currency: 'UGX',
        totalDue: '500000',
        creditAvailable: '0',
        oldestInvoice: { id: 'inv-1', invoiceNumber: 'INV-100', dueOn: '2026-12-01', balanceDue: '500000' },
        invoice: null,
      },
      [root + '/payments']: {
        items: [
          {
            id: 'pay-1',
            leaseId: 'lease-1',
            tenantId: 'tenant-1',
            propertyId: 'building-1',
            tenantName: 'Amina Tenant',
            propertyName: 'Acacia Court',
            unitName: 'A-1',
            amountReceived: '500000',
            currency: 'UGX',
            receivedAt: '2026-12-05',
            method: 'cash',
            receiptNumber: 'REC-001',
            state: paymentState,
            netAllocated: paymentState === 'posted' ? '500000' : '0',
            allocationsSummary: paymentState === 'posted' ? 'INV-100' : 'Reversed',
            version: paymentState === 'posted' ? 1 : 2,
          },
        ],
      },
      [root + '/notifications']: { items: [] },
      [root + '/notifications/config']: {
        id: 'cfg-1',
        accountId: account.id,
        providerDriver: opts.providerDriver ?? 'mock',
        senderId: 'ESTATE',
        apiEndpoint: null,
        testAllowlist: ['+256700000001'],
        isActive: opts.isActive ?? true,
        automaticRemindersEnabled: (opts.isActive ?? true) && (opts.providerDriver ?? 'mock') !== 'disabled',
        lastReminderRunAt: opts.lastReminderRunAt === undefined ? '2026-12-07T06:30:00Z' : opts.lastReminderRunAt,
        updatedAt: '2026-12-07T06:00:00Z',
      },
      [root + '/tenants/capabilities']: { readTenants: true, createTenant: true, readIdentity: true },
      [root + '/tenants']: { items: [], nextAfter: null },
    };
    await reply(responses[path] ?? null);
  });

  await page.goto('/connected#' + section);
  return { posts };
}

test('5A: Reverse receipt requires reason and confirmation, updates receipt to Reversed, and offers Record corrected payment', async ({ page }) => {
  const { posts } = await setupPhase5(page, 'payments');
  await expect(page.getByText('REC-001')).toBeVisible();
  await page.getByRole('button', { name: 'Reverse receipt' }).click();

  const dialog = page.getByRole('dialog', { name: 'Reverse receipt REC-001' });
  await expect(dialog.getByText(/will remain in your payment history as Reversed/i)).toBeVisible();
  await dialog.getByLabel('Reason for reversal').fill('Entered wrong amount');
  await dialog.getByLabel(/I confirm I want to reverse this receipt/i).check();
  await dialog.getByRole('button', { name: 'Confirm reversal' }).click();

  await expect(page.getByText(/Receipt REC-001 has been reversed and remains in history/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reverse receipt' })).toHaveCount(0);
  await expect(page.getByText('Reversed').first()).toBeVisible();
  expect(posts.some((p) => p.path === root + '/payments/reverse')).toBe(true);

  await page.getByRole('button', { name: 'Record corrected payment' }).click();
  const paymentDialog = page.getByRole('dialog', { name: 'Record payment' });
  await expect(paymentDialog).toBeVisible();
  await expect(paymentDialog.getByLabel('Lease', { exact: true })).toHaveValue('lease-1');
});

test('5A: staff receipt reversal submits for landlord approval', async ({ page }) => {
  await setupPhase5(page, 'payments', { role: 'accountant', reverseResult: 'pending_approval' });
  await page.getByRole('button', { name: 'Reverse receipt' }).click();
  const dialog = page.getByRole('dialog', { name: 'Reverse receipt REC-001' });
  await dialog.getByLabel('Reason for reversal').fill('Duplicate entry');
  await dialog.getByLabel(/I confirm I want to reverse this receipt/i).check();
  await dialog.getByRole('button', { name: 'Confirm reversal' }).click();
  await expect(page.getByText(/Reversal request for receipt REC-001 submitted for landlord approval/i)).toBeVisible();
});

test('5B: Notifications shows Automatic reminders On/Off, last run time, Test mode explanation, and secondary Run due reminders now', async ({ page }) => {
  await setupPhase5(page, 'notifications', { isActive: true, providerDriver: 'mock', lastReminderRunAt: '2026-12-07T06:30:00Z' });
  await expect(page.getByText('Automatic reminders: On')).toBeVisible();
  await expect(page.getByText(/Last run:/)).toBeVisible();
  await expect(page.getByText(/Messages are only sent to numbers listed in/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Run due reminders now' })).toBeVisible();

  await page.unroute('**/api/v1/**');
  await setupPhase5(page, 'notifications', { isActive: false, providerDriver: 'disabled', lastReminderRunAt: null });
  await page.reload();
  await expect(page.getByText('Automatic reminders: Off')).toBeVisible();
  await expect(page.getByText('Last run: Not run yet')).toBeVisible();
});

test('5C: Tenant form explains contact rule, validates preferred channel inline before submit, and shows field-specific errors', async ({ page }) => {
  const { posts } = await setupPhase5(page, 'tenants');
  await page.getByRole('button', { name: 'Add tenant' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Add tenant' });

  await expect(dialog.getByText(/Enter a phone number or an email/i)).toBeVisible();
  await dialog.getByLabel('Tenant full name').fill('Samuel Tenant');
  await dialog.getByRole('button', { name: 'Save tenant profile' }).click();

  await expect(dialog.getByText('Enter a phone number or an email').first()).toBeVisible();
  await expect(dialog.getByLabel('Tenant phone')).toHaveAttribute('aria-invalid', 'true');
  expect(posts.filter((p) => p.path === root + '/tenants').length).toBe(0);
});
