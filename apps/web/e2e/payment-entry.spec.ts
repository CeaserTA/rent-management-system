import { expect, test, type Page } from '@playwright/test';

const account = { id: 'payment-entry-account', name: 'Example Rentals', currency: 'UGX', timezone: 'Pacific/Kiritimati' };
const root = '/accounts/' + account.id;
const user = { id: 'payment-landlord', displayName: 'Landlord', email: 'landlord@example.test' };
const context = { accountId: account.id, accountName: account.name, contextId: 'payment-context', contextType: 'membership', role: 'landlord' };
const lease = { id: 'lease-1', tenantName: 'Example Tenant', propertyName: 'Example Court', unitName: 'A-01', currency: 'UGX', startOn: '2026-12-01' };
const today = '2026-12-06';
const invoice = {
  ...lease, id: 'invoice-1', leaseId: lease.id, tenantId: 'tenant-1', unitId: 'unit-1', propertyId: 'building-1',
  invoiceNumber: 'INV-001', issueOn: '2026-11-29', scheduledIssueOn: '2026-11-29', dueOn: '2026-12-01',
  graceEndOn: '2026-12-01', documentState: 'issued', paymentState: 'unpaid', delinquency: 'overdue', version: 1,
  periodStart: '2026-12-01', endExclusive: '2027-01-01', timezone: account.timezone, netCharges: '450000',
  amountPaid: '0', balanceDue: '450000', rentDue: '450000', additionalCharges: '0', lateFees: '0',
};

async function fixture(page: Page, section: string, config: { credit?: number; newerInvoice?: boolean; canRecord?: boolean; retry?: boolean } = {}) {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00Z'));
  const reached: { leaseId: string; invoiceId?: string; amount: string; receivedAt: string; method: string; confirmed: boolean }[] = [];
  const keys: string[] = [];
  let balance = 450000;
  let credit = config.credit ?? 0;
  let creditApplied = false;
  let lastMethod = 'cash';
  const emptyList = { rows: [], more: false };
  const baseInvoice = () => ({
    ...invoice, balanceDue: String(balance), amountPaid: String(450000 - balance),
    paymentState: balance === 0 ? 'paid' : balance < 450000 ? 'part_paid' : 'unpaid',
    delinquency: balance ? 'overdue' : 'none',
  });

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.slice('/api/v1'.length);
    const reply = (value: unknown) => route.fulfill({ json: { data: value } });
    if (path === root + '/payments/cash') {
      const data = request.postDataJSON();
      reached.push(data);
      keys.push(request.headers()['idempotency-key']);
      if (config.retry && reached.length === 1) {
        return route.fulfill({ status: 502, json: { error: { message: 'Connection interrupted. Try again.' } } });
      }
      lastMethod = data.method;
      if (!config.newerInvoice) balance = Math.max(0, balance - Number(data.amount));
      return reply({
        tenantName: lease.tenantName, payment: { receiptNumber: 'REC-01', amount: data.amount, currency: 'UGX', method: lastMethod },
        invoice: baseInvoice(), firstAllocatedInvoice: config.newerInvoice ? { ...invoice, id: 'older', invoiceNumber: 'INV-000', balanceDue: '0', paymentState: 'paid' } : null,
      });
    }
    if (path === root + '/payments/apply-credit') {
      balance -= credit;
      credit = 0;
      creditApplied = true;
      return reply({ appliedAllocations: [{ invoiceId: invoice.id, lineId: 'line-1', amount: '100000' }] });
    }
    if (path.startsWith(root + '/payments/record-context/')) {
      return reply({
        today, currency: 'UGX', totalDue: String(balance + (config.newerInvoice ? 450000 : 0)), creditAvailable: String(credit),
        oldestInvoice: config.newerInvoice ? { ...invoice, id: 'older', invoiceNumber: 'INV-000' } : balance ? baseInvoice() : null,
        invoice: url.searchParams.get('invoiceId') ? baseInvoice() : null,
      });
    }
    const responses: Record<string, unknown> = {
      '/auth/me': { user, contexts: [context], activeContext: context },
      '/auth/sessions': [], '/auth/active-account': { accessToken: 'fixture-token' },
      [root + '/subscription']: { state: 'active', planName: 'Starter', features: [
        'dashboard', 'buildings', 'tenants', 'leases', 'invoices', 'cash_records',
      ] },
      [root + '/foundation']: { account, role: 'landlord', services: {} },
      [root + '/foundation/resources']: [], [root + '/files']: [],
      [root + '/reports/rental-summary']: { byCurrency: [], byProperty: [] },
      [root + '/reports/dashboard/tasks']: {
        setup: { buildingId: 'building-1', unitAdded: true, tenantAdded: true, leaseId: lease.id, paymentAdded: true },
        approvals: { expenses: 0, invoices: 0 }, failedMessages: 0, overdue: emptyList, dueSoon: emptyList, ending: emptyList,
      },
      [root + '/properties']: { items: [] },
      [root + '/payments/record-options']: { canRecord: config.canRecord !== false, leases: config.canRecord === false ? [] : [lease], filterLeases: [lease] },
      [root + '/payments']: { items: reached.length ? [{
        id: 'receipt-row', leaseId: lease.id, tenantId: invoice.tenantId, propertyId: invoice.propertyId, tenantName: lease.tenantName,
        propertyName: lease.propertyName, unitName: lease.unitName, receiptNumber: 'REC-01',
        amountReceived: reached.at(-1)!.amount, method: lastMethod, state: 'posted', receivedAt: today, currency: 'UGX',
      }] : [] },
      [root + '/invoices/capabilities']: { readInvoices: true, runBilling: false, exportInvoices: false },
      [root + '/invoices']: { items: [baseInvoice()] },
      [root + '/invoices/invoice-1']: {
        ...baseInvoice(), lines: [], adjustments: [], events: [], requests: [], feeAssessment: null,
        permissions: { manage: false, generate: false, approve: false, correct: false },
      },
      [root + '/invoices/invoice-1/calculation']: null,
    };
    return reply(responses[path] ?? null);
  });
  await page.goto('/connected#' + section);
  return { reached, keys, creditApplied: () => creditApplied };
}

test('PAY-004 LP-29: record a full overdue invoice with the selected lease and account date in two clicks', async ({ page }) => {
  const { reached } = await fixture(page, 'invoices');
  await page.getByRole('button', { name: 'Record payment', exact: true }).click();
  const payment = page.getByRole('dialog', { name: 'Record payment' });
  await expect(payment.getByLabel('Lease', { exact: true }).locator('option:checked')).toHaveText('Example Tenant · Example Court · A-01');
  await expect(payment.getByLabel('Cash amount')).toHaveValue('450000');
  await expect(payment.getByLabel('Payment method')).toHaveValue('cash');
  await expect(payment.getByText('INV-001 · Due 1 Dec 2026')).toBeVisible();
  await expect(payment.getByRole('button', { name: 'Use overpayment credit' })).toHaveCount(0);
  await payment.getByRole('button', { name: 'Confirm payment' }).click();
  await expect(page.getByText('UGX 450,000 received from Example Tenant. Invoice INV-001 is now Paid. Receipt REC-01.')).toBeVisible();
  expect(reached[0]).toMatchObject({ leaseId: lease.id, invoiceId: invoice.id, receivedAt: today, amount: '450000', method: 'cash', confirmed: true });
  await expect(page.getByRole('button', { name: 'Record payment', exact: true })).toHaveCount(0);
});

test('PAY-007 LP-28: invoice details allow a partial mobile-money payment and report the remaining amount', async ({ page }) => {
  const { reached } = await fixture(page, 'invoices');
  await page.getByRole('button', { name: 'Open invoice' }).click();
  await page.locator('.invoice-detail-actions').getByRole('button', { name: 'Record payment' }).click();
  const payment = page.getByRole('dialog', { name: 'Record payment' });
  await expect(payment.getByLabel('Cash amount')).toHaveValue('450000');
  await payment.getByLabel('Cash amount').fill('200000');
  await payment.getByLabel('Payment method').selectOption('mobile_money');
  await payment.getByRole('button', { name: 'Confirm payment' }).click();
  await expect(page.getByText('UGX 200,000 received from Example Tenant. Invoice INV-001 is now Partly paid, UGX 250,000 remaining. Receipt REC-01.')).toBeVisible();
  expect(reached[0]).toMatchObject({ amount: '200000', method: 'mobile_money' });
});

test('PAY-008 LP-28: Cash records offers available credit, refreshes balance and shows Bank transfer in the register', async ({ page }) => {
  const { reached, creditApplied } = await fixture(page, 'payments', { credit: 100000 });
  const form = page.locator('.payment-entry');
  await expect(page.getByLabel('Filter by lease').locator('option[value="lease-1"]')).toHaveText('Example Tenant · Example Court · A-01');
  await expect(form.getByText('UGX 100,000')).toBeVisible();
  await form.getByRole('button', { name: 'Use overpayment credit' }).click();
  await expect(form.getByText('Overpayment credit applied.')).toBeVisible();
  await expect(form.getByLabel('Cash amount')).toHaveValue('350000');
  await expect(form.getByRole('button', { name: 'Use overpayment credit' })).toHaveCount(0);
  expect(creditApplied()).toBe(true);
  await form.getByLabel('Cash amount').fill('100');
  await form.getByRole('button', { name: 'Pay full balance' }).click();
  await expect(form.getByLabel('Cash amount')).toHaveValue('350000');
  await form.getByLabel('Payment method').selectOption('bank_transfer');
  await form.getByRole('button', { name: 'Confirm payment' }).click();
  expect(reached[0]).toMatchObject({ amount: '350000', method: 'bank_transfer' });
  await expect(page.getByRole('row').getByText('Bank transfer', { exact: true })).toBeVisible();
});

test('Dashboard Record cash opens the same form and reuses its request key on retry', async ({ page }) => {
  const { keys, reached } = await fixture(page, 'overview', { retry: true });
  await page.getByRole('button', { name: 'Record cash', exact: true }).click();
  const payment = page.getByRole('dialog', { name: 'Record payment' });
  await expect(payment.getByLabel('Cash amount')).toHaveValue('450000');
  await payment.getByRole('button', { name: 'Confirm payment' }).click();
  await expect(payment.getByText('Connection interrupted. Try again.')).toBeVisible();
  await payment.getByRole('button', { name: 'Confirm payment' }).click();
  await expect(payment).toHaveCount(0);
  expect(reached).toHaveLength(2);
  expect(keys[0]).toBe(keys[1]);
  await expect(page).toHaveURL(/#overview$/);
});

test('a later invoice shows existing allocation order and the recorded result for both invoices', async ({ page }) => {
  await fixture(page, 'invoices', { newerInvoice: true });
  await page.getByRole('button', { name: 'Record payment', exact: true }).click();
  const payment = page.getByRole('dialog', { name: 'Record payment' });
  await expect(payment.getByText('Payments cover the oldest unpaid invoices first.')).toBeVisible();
  await expect(payment.getByLabel('Cash amount')).toHaveValue('450000');
  await payment.getByRole('button', { name: 'Confirm payment' }).click();
  await expect(page.getByText(/Invoice INV-000 is now Paid\. Invoice INV-001 is now Unpaid/)).toBeVisible();
});

test('invoice payment actions require the existing payment recording capability', async ({ page }) => {
  await fixture(page, 'invoices', { canRecord: false });
  await page.getByRole('button', { name: 'Open invoice' }).click();
  await expect(page.getByText('Invoice details')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record payment', exact: true })).toHaveCount(0);
});
