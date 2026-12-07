import { expect, test, type Page } from '@playwright/test';
import type { DashboardTasksData, RentTask } from '../src/lib/dashboard-tasks-client';

const account = { id: 'dashboard-tasks-account', name: 'Task workspace', currency: 'UGX', timezone: 'Africa/Kampala' };
const root = '/accounts/' + account.id;
const tasksPath = root + '/reports/dashboard/tasks';
const user = { id: 'task-landlord', displayName: 'Landlord', email: 'landlord@example.test' };
const context = { accountId: account.id, accountName: account.name, contextId: 'task-context', contextType: 'membership', role: 'landlord' };
const emptySetup = { buildingId: null, unitAdded: false, tenantAdded: false, leaseId: null, paymentAdded: false };
const enabled = ['dashboard', 'buildings', 'tenants', 'leases', 'invoices', 'cash_records', 'approvals', 'reminders'];
const rent: RentTask = {
  id: 'invoice-1', leaseId: 'lease-1', tenantId: 'tenant-1', invoiceNumber: 'INV-001',
  tenantName: 'Example Tenant', buildingName: 'Example Court', unitName: 'A-01',
  amount: '125000.0000', currency: 'UGX', dueOn: '2026-11-24', daysLate: 11, canRemind: true, canPay: true,
};
const building = {
  id: 'building-1', name: 'Example Court', propertyType: 'apartment_building', currency: 'UGX', timezone: account.timezone,
  state: 'active', manage: true, units: 0, occupied: 0, addressLine1: '10 Example Street', city: 'Kampala',
};
const lease = {
  id: rent.leaseId, tenantName: rent.tenantName, propertyName: rent.buildingName, unitName: rent.unitName,
  startOn: '2026-11-01', endExclusive: '2027-01-01', storedState: 'active', state: 'active',
  currency: 'UGX', terms: { rent: '125000', deposit: '0', billingCycle: 'monthly' },
  termsVersions: [], events: [], deposit: { expectedAmount: '0' }, timezone: account.timezone,
  permissions: { manage: true, activate: true, documents: false, moveout: false },
};

async function fixture(page: Page, initial: Partial<DashboardTasksData> = {}, options: { readOnly?: boolean } = {}) {
  const empty = { rows: [], more: false };
  const data: DashboardTasksData = {
    setup: { ...emptySetup }, approvals: { expenses: 0, invoices: 0 }, failedMessages: 0,
    overdue: empty, dueSoon: empty, ending: empty, ...initial,
  };
  const posts: { path: string; body: unknown }[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.slice('/api/v1'.length);
    const reply = (value: unknown) => route.fulfill({ json: { data: value } });
    if (path === tasksPath) {
      const list = url.searchParams.get('list');
      if (list === 'overdue') return reply({ overdue: {
        rows: [...data.overdue.rows, { ...rent, id: 'invoice-6', invoiceNumber: 'INV-006', tenantName: 'Sixth Tenant' }],
        more: false,
      } });
      return reply(data);
    }
    if (request.method() === 'POST' && path === root + '/payments/cash') {
      posts.push({ path, body: request.postDataJSON() });
      data.setup.paymentAdded = true;
      data.overdue = { rows: data.overdue.rows.slice(1), more: false };
      return reply({ tenantName: rent.tenantName, payment: { receiptNumber: 'REC-01', amount: request.postDataJSON().amount } });
    }
    if (request.method() === 'POST' && path === root + '/notifications/manual') {
      posts.push({ path, body: request.postDataJSON() });
      return reply({ status: 'sent' });
    }
    const records: Record<string, unknown> = {
      '/auth/me': { user, contexts: [context], activeContext: context },
      '/auth/sessions': [], '/auth/active-account': { accessToken: 'fixture-token' },
      [root + '/subscription']: { state: 'active', planName: 'Starter', features: enabled, readOnly: options.readOnly },
      [root + '/foundation']: { account, role: 'landlord', services: {} },
      [root + '/foundation/resources']: [], [root + '/files']: [],
      [root + '/reports/rental-summary']: { byCurrency: [], byProperty: [] },
      [root + '/properties']: { items: data.setup.buildingId ? [building] : [], nextAfter: null },
      [root + '/properties/rooms']: { items: [] },
      [root + '/properties/capabilities']: { readProperties: true, createProperty: true, canAutoActivateSoleOwner: true,
        currencies: [{ code: 'UGX', minorUnits: 0 }], ownershipParties: [] },
      [root + '/properties/building-1']: building,
      [root + '/properties/building-1/units']: [],
      [root + '/properties/building-1/ownership']: [],
      [root + '/properties/building-1/reservations']: [],
      [root + '/properties/building-1/ownership/options']: { landlordPartyId: null, parties: [] },
      [root + '/tenants']: { items: [] },
      [root + '/tenants/capabilities']: { readTenants: true, createTenant: true, captureIdentifiers: false },
      [root + '/tenants/tenant-1']: { id: 'tenant-1', fullName: 'Example Tenant', phone: '+256700000001' },
      [root + '/leases/capabilities']: { readLeases: true, createLease: true },
      [root + '/leases/options']: { units: [], tenants: [] },
      [root + '/leases']: { items: [lease], nextAfter: null },
      [root + '/leases/lease-1']: lease,
      [root + '/leases/lease-1/schedule-preview']: { items: [] },
      [root + '/leases/lease-1/move-out']: null,
      [root + '/payments']: { items: [] }, [root + '/invoices']: { items: [] },
      [root + '/payments/record-options']: { canRecord: true, leases: [{
        id: lease.id, tenantName: rent.tenantName, propertyName: rent.buildingName, unitName: rent.unitName, currency: rent.currency,
      }] },
      [root + '/payments/record-context/lease-1']: {
        today: '2026-12-05', currency: 'UGX', totalDue: url.searchParams.get('invoiceId') ? '125000.0000' : '0',
        oldestInvoice: null, creditAvailable: '0',
        invoice: url.searchParams.get('invoiceId') ? { id: rent.id, invoiceNumber: rent.invoiceNumber,
          balanceDue: rent.amount, dueOn: rent.dueOn, paymentState: 'unpaid' } : null,
      },
    };
    return reply(records[path] ?? null);
  });
  await page.goto('/connected#overview');
  await expect(page.getByRole('heading', { name: 'Needs your attention' })).toBeVisible();
  return { data, posts };
}

async function expectDashboardMetrics(page: Page) {
  for (const label of ['Cash received', 'Outstanding rent & charges', 'Occupancy', 'Authorized expenses']) {
    await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
  }
  await expect(page.getByRole('heading', { name: 'Cash collection' })).toBeVisible();
  await expect(page.getByRole('img', { name: /Cumulative posted cash/ })).toBeVisible();
}

test('REP-001 LP-39: empty mobile dashboard keeps metrics and chart above and after checklist dismissal', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page);
  const setup = page.locator('.dashboard-setup');
  await expect(setup.getByText('0 of 5 done')).toBeVisible();
  await expectDashboardMetrics(page);
  expect(await setup.evaluate((element) => element.compareDocumentPosition(document.querySelector('.metrics-grid')!))).toBe(4);
  await expect(page.getByRole('heading', { name: 'Building performance' })).toHaveCount(0);
  await setup.getByRole('button', { name: 'How this works' }).click();
  const guidance = page.getByRole('dialog', { name: 'Your rental workspace' });
  await expect(guidance).toBeVisible();
  await page.keyboard.press('Escape');
  await setup.getByRole('button', { name: 'Dismiss setup checklist' }).click();
  await expect(setup).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Building performance' })).toBeVisible();
  await expectDashboardMetrics(page);
  await page.reload();
  await expect(setup).toHaveCount(0);
  await expectDashboardMetrics(page);
});

test('the checklist opens the building, room, tenant, lease and first-payment forms directly', async ({ page }) => {
  const { data } = await fixture(page);
  const setup = page.locator('.dashboard-setup');
  const back = () => page.getByRole('navigation', { name: 'Landlord workspace' }).getByRole('link', { name: 'Dashboard' }).click();
  await setup.getByRole('button', { name: 'Add a building' }).click();
  await expect(page.getByRole('dialog', { name: 'Add building' })).toBeVisible();
  data.setup.buildingId = 'building-1';
  await page.keyboard.press('Escape');
  await back();
  await setup.getByRole('button', { name: 'Add a room' }).click();
  await expect(page).toHaveURL(/#rooms$/);
  await expect(page.getByRole('dialog', { name: 'Add room' })).toBeVisible();
  data.setup.unitAdded = true;
  await page.keyboard.press('Escape');
  await back();
  await setup.getByRole('button', { name: 'Add a tenant' }).click();
  await expect(page.getByRole('dialog', { name: 'Add tenant' })).toBeVisible();
  data.setup.tenantAdded = true;
  await page.keyboard.press('Escape');
  await back();
  await setup.getByRole('button', { name: 'Create a lease' }).click();
  await expect(page.getByRole('dialog', { name: 'New lease' })).toBeVisible();
  data.setup.leaseId = lease.id;
  await page.keyboard.press('Escape');
  await back();
  await setup.getByRole('button', { name: 'Record the first payment' }).click();
  const form = page.getByRole('dialog', { name: 'Record payment' });
  await expect(form.getByLabel('Lease', { exact: true })).toHaveValue(lease.id);
  await form.getByLabel('Cash amount').fill('125000');
  await form.getByRole('button', { name: 'Confirm payment' }).click();
  await expect(page.getByText('UGX 125,000 received from Example Tenant. Receipt REC-01.')).toBeVisible();
  await expect(setup).toHaveCount(0);
  await expectDashboardMetrics(page);
});

test('REP-003 LP-39: review five overdue rows, open all, and record without leaving the dashboard', async ({ page }) => {
  const rows = Array.from({ length: 5 }, (_, i) => ({ ...rent, id: 'invoice-' + (i + 1), invoiceNumber: 'INV-00' + (i + 1) }));
  const { posts } = await fixture(page, {
    setup: { buildingId: building.id, unitAdded: true, tenantAdded: true, leaseId: lease.id, paymentAdded: true },
    overdue: { rows, more: true }, approvals: { expenses: 2, invoices: 1 }, failedMessages: 3,
  });
  await expect(page.getByRole('button', { name: 'Record payment', exact: true })).toHaveCount(5);
  await expect(page.getByText('3 messages need attention.')).toBeVisible();
  await expect(page.getByRole('button', { name: '2 expense requests' })).toBeVisible();
  await page.getByRole('button', { name: 'View all overdue rent' }).click();
  await expect(page.getByRole('dialog', { name: 'Overdue rent' }).getByText('Sixth Tenant')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Record payment', exact: true }).first().click();
  const form = page.getByRole('dialog', { name: 'Record payment' });
  await expect(form.getByLabel('Lease', { exact: true })).toHaveValue(lease.id);
  await expect(form.getByLabel('Cash amount')).toHaveValue('125000');
  await form.getByRole('button', { name: 'Confirm payment' }).click();
  await expect(page.getByText('UGX 125,000 received from Example Tenant. Receipt REC-01.')).toBeVisible();
  expect(posts[0].body).toMatchObject({ invoiceId: rent.id, leaseId: lease.id, amount: '125000', confirmed: true });
  await expect(page).toHaveURL(/#overview$/);
});

test('REP-003 LP-39: overdue reminder opens with tenant details and allows editing before sending', async ({ page }) => {
  const { posts } = await fixture(page, {
    overdue: { rows: [rent], more: false },
    dueSoon: { rows: [{ ...rent, id: 'due-1', tenantName: 'Tenant Due Soon' }], more: false },
  });
  await expect(page.getByText('Tenant Due Soon')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Awaiting approval' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Failed messages' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Send reminder', exact: true }).click();
  const reminder = page.getByRole('dialog', { name: 'Send rent reminder' });
  await expect(reminder.getByText('SMS to +256700000001')).toBeVisible();
  await expect(reminder.getByLabel('Message')).toHaveValue(/INV-001/);
  await reminder.getByLabel('Message').fill('Edited rent reminder');
  await reminder.getByRole('button', { name: 'Send reminder' }).click();
  await expect(page.getByText('Message sent to Example Tenant.')).toBeVisible();
  expect(posts[0].body).toEqual({
    tenantId: rent.tenantId, invoiceId: rent.id, leaseId: lease.id, recipientPhone: '+256700000001', messageBody: 'Edited rent reminder',
  });
  await expect(page).toHaveURL(/#overview$/);
});

test('REP-006 LP-39: renewal opens the existing linked renewal drawer', async ({ page }) => {
  const ending = { rows: [{ id: lease.id, tenantName: rent.tenantName, buildingName: rent.buildingName, unitName: rent.unitName,
    endsOn: '2026-12-31', canRenew: true }], more: false };
  await fixture(page, { ending });
  await page.getByRole('button', { name: 'Renew', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Create linked lease renewal' })).toBeVisible();
});

test('read-only accounts can review tasks but cannot start dashboard writes', async ({ page }) => {
  await fixture(page, { overdue: { rows: [rent], more: false } }, { readOnly: true });
  await expect(page.getByText(rent.tenantName)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record payment', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Send reminder', exact: true })).toHaveCount(0);
});
