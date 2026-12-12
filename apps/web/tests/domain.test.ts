import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execute } from '../src/lib/adapter';
import {
  addDays,
  addMonths,
  allocate,
  balance,
  depositHeld,
  leaseError,
  ownershipError,
  round,
  schedule,
  scopeState,
  splitAmount,
} from '../src/lib/domain';
import { ownershipReport, rentRows } from '../src/lib/reports';
import { formatDepositSummaryRows } from '../src/lib/finance-client';
import {
  formatChannel,
  formatDate,
  formatLanguage,
  formatTenantStatus,
  resolveVerifierName,
} from '../src/lib/tenant-display';
import {
  amountsDiffer,
  badgeToneFor,
  deriveInvoiceStatus,
  exclusiveEndToLastDay,
  formatAuditAction,
  formatAuditTarget,
  formatBillingPeriodRange,
  formatDateRange,
  formatEnumLabel,
  formatInvoiceDate,
  formatInvoiceDateTime,
  formatInvoiceEventName,
  formatInvoiceMoney,
  formatLeaseSourceKind,
  formatPercent,
  formatProrationSummary,
  formatSmsOutcome,
  formatTrialBanner,
  lastDayToExclusiveEnd,
} from '../src/lib/display';
import { seed } from '../src/lib/seed';
import type { Lease, Payment, Session } from '../src/lib/types';

test('room wording displays existing audit keys without changing them', () => {
  assert.equal(formatAuditAction('unit.created'), 'Room created');
  assert.equal(formatAuditTarget('unit'), 'Room');
  assert.equal(formatAuditTarget('unit_reservation'), 'Room reservation');
});
const landlord: Session = { accountId: 'ac-1', role: 'Landlord' };
const accountant: Session = { accountId: 'ac-1', role: 'Accountant' };
const assistant: Session = { accountId: 'ac-1', role: 'Assistant' };
const payment = (
  s = seed(),
  amount = 1000000,
): Omit<Payment, 'allocations' | 'credit' | 'reversed' | 'refund'> => ({
  id: 'test-cash',
  accountId: 'ac-1',
  tenantId: 't-2',
  propertyId: 'p-1',
  currency: 'UGX',
  amount,
  date: '2026-11-21',
  reference: 'TEST-001',
  kind: 'Ordinary',
});
test('ACC-001/002 LP-11: switching account returns only its records', () => {
  const s = seed(),
    a = scopeState(s, { accountId: 'ac-2', role: 'Landlord' });
  for (const key of [
    'properties',
    'units',
    'tenants',
    'leases',
    'invoices',
    'payments',
    'deposits',
    'expenses',
    'notices',
    'audit',
  ] as const)
    assert(a[key].every((x) => x.accountId === 'ac-2'));
  assert.equal(a.properties[0].name, 'Kisaasi Residences');
});
test('TEN-010/012 LP-20: tenant views only linked leases, funds and notices', () => {
  const s = scopeState(seed(), { accountId: 'ac-1', role: 'Tenant', tenantId: 't-1' });
  assert.equal(s.tenants.length, 1);
  assert(s.leases.every((l) => l.tenantId === 't-1'));
  assert.equal(s.invoices.length, 1);
  assert.equal(s.members.length, 0);
  assert.equal(s.expenses.length, 0);
});
test('OWN-008 ACC-008 LP-15: co-owner needs explicit property grant', () => {
  let s = seed();
  assert.deepEqual(
    scopeState(s, { accountId: 'ac-1', role: 'Co-owner' }).properties.map((p) => p.id),
    ['p-1'],
  );
  s.members = s.members.filter((m) => m.role !== 'Co-owner');
  assert.equal(scopeState(s, { accountId: 'ac-1', role: 'Co-owner' }).properties.length, 0);
});
test('ACC-004 LP-14: revoked staff cannot mutate records', () => {
  const s = seed();
  s.members.find((m) => m.role === 'Accountant')!.status = 'Revoked';
  assert.throws(() => execute(s, accountant, { type: 'payment', value: payment() }), /membership/);
});
test('ACC-002 PAY-001 LP-28: reject foreign account references', () => {
  assert.throws(
    () => execute(seed(), landlord, { type: 'payment', value: { ...payment(), tenantId: 't-6' } }),
    /current landlord account/,
  );
});
test('OWN-009 ACC-011 LP-17: sole/joint shares, identity and totals', () => {
  assert.equal(ownershipError([{ party: 'Sarah', percent: 100 }], 'Sarah'), '');
  assert.equal(
    ownershipError(
      [
        { party: 'Sarah', percent: 70 },
        { party: 'James', percent: 30 },
      ],
      'Sarah',
    ),
    '',
  );
  assert.match(ownershipError([{ party: 'Sarah', percent: 70 }], 'Sarah'), /100/);
  assert.match(ownershipError([{ party: 'James', percent: 100 }], 'Sarah'), /landlord/);
  assert.match(
    ownershipError(
      [
        { party: 'Sarah', percent: 50 },
        { party: 'sarah', percent: 50 },
      ],
      'Sarah',
    ),
    /distinct/,
  );
});
test('SHR-002 LP-37: largest remainder conserves source with stable ID ties', () => {
  const shares = [
    { party: 'Z', partyId: 'a', percent: 50 },
    { party: 'A', partyId: 'b', percent: 50 },
  ];
  assert.deepEqual(splitAmount(1, shares, 'UGX'), [1, 0]);
  assert.equal(
    splitAmount(10.01, shares, 'USD').reduce((a, b) => a + b),
    10.01,
  );
  assert.equal(round(10.125, 'USD'), 10.13);
});
test('BILL-008 LP-25: five anchored cycles and seven-day issue lead', () => {
  const l = seed().leases[0];
  for (const [cycle, next] of [
    ['Weekly', '2026-02-07'],
    ['Monthly', '2026-02-28'],
    ['Quarterly', '2026-04-30'],
    ['Semiannual', '2026-07-31'],
    ['Annual', '2027-01-31'],
  ] as const) {
    const rows = schedule({ ...l, start: '2026-01-31', end: '2027-12-31', cycle, dueDay: 31 }, 2);
    assert.equal(rows[1].start, next);
    assert.equal(rows[0].issued, '2026-01-24');
    if (cycle === 'Weekly') assert.equal(rows[0].due, '2026-01-31');
    else assert.equal(rows[1].due, next);
  }
  assert.equal(addMonths('2024-01-31', 1), '2024-02-29');
});
test('LEASE-005 LP-21: open-ended schedule stays bounded by requested count', () => {
  const l = { ...seed().leases[0], end: '' };
  assert.equal(schedule(l, 12).length, 12);
  assert.equal(leaseError({ ...seed(), leases: [] }, l), '');
});
test('PROP-011 LEASE-004 LP-22: CR-004 overlap rejected while identity verification is no longer required', () => {
  const s = seed(),
    l = { ...s.leases[0], id: 'new' };
  assert.match(leaseError(s, l), /overlapping/);
  assert.equal(leaseError(s, { ...l, unitId: 'u-2', tenantId: 't-4' }), '');
});
test('LEASE-016 LP-23: active original terms immutable; amendment affects future schedule', () => {
  const s = seed(),
    l = s.leases[0];
  assert.throws(
    () => execute(s, landlord, { type: 'lease', value: { ...l, rent: 99 } }),
    /amendment/,
  );
  const next = execute(s, landlord, {
    type: 'lease',
    value: {
      ...l,
      amendments: [{ effective: '2026-11-01', rent: 900000, reason: 'Agreed sample change' }],
    },
  });
  assert.equal(next.invoices[0].rent, 850000);
  assert.equal(schedule(next.leases[0], 12).find((r) => r.start === '2026-11-01')!.amount, 900000);
});
test('PAY-006/007/008 LP-28: scoped partial allocation and excess credit conserve cash', () => {
  const s = seed(),
    result = allocate(s, 'ac-1', 't-2', 'p-1', 1000000);
  assert.deepEqual(result.allocations, [{ invoiceId: 'INV-1022', amount: 810000 }]);
  assert.equal(result.credit, 190000);
  const next = execute(s, landlord, { type: 'payment', value: payment() });
  assert.equal(balance(next.invoices.find((i) => i.id === 'INV-1022')!), 0);
  assert.equal(next.payments[0].credit, 190000);
  assert.equal(s.invoices.find((i) => i.id === 'INV-1022')!.paid, 500000);
});
test('PAY-004 LP-29: duplicate cash reference rejected without mutation', () => {
  const s = execute(seed(), landlord, { type: 'payment', value: payment() });
  assert.throws(
    () => execute(s, landlord, { type: 'payment', value: { ...payment(), id: 'retry' } }),
    /already exists/,
  );
  assert.equal(s.payments.filter((p) => p.reference === 'TEST-001').length, 1);
});
test('PAY-013 LP-31: reversal preserves receipt and restores invoice balance', () => {
  const s = execute(seed(), landlord, {
    type: 'correction',
    targetId: 'RCT-301',
    kind: 'Reversal',
    amount: 0,
    reason: 'Entry error',
  });
  assert(s.payments.find((p) => p.id === 'RCT-301')!.reversed);
  assert.equal(balance(s.invoices.find((i) => i.id === 'INV-1021')!), 850000);
  assert.equal(s.audit[0].reason, 'Entry error');
});
test('PAY-008 LP-31: refund cannot exceed available credit', () => {
  assert.throws(
    () =>
      execute(seed(), landlord, {
        type: 'correction',
        targetId: 'RCT-303',
        kind: 'Refund',
        amount: 100001,
        reason: 'Test',
      }),
    /exceed/,
  );
});
test('EXP-004 LP-36: staff expense pending; landlord approves; no self approval', () => {
  const s = seed(),
    e = { ...s.expenses[0], id: 'TEST-EXP', status: 'Authorized' as const };
  const next = execute(s, assistant, { type: 'expense', value: e });
  assert.equal(next.expenses[0].status, 'Pending');
  assert.throws(
    () =>
      execute(next, assistant, {
        type: 'decision',
        targetId: e.id,
        approved: true,
        reason: 'Self',
      }),
    /Only the landlord/,
  );
  const approved = execute(next, landlord, {
    type: 'decision',
    targetId: e.id,
    approved: true,
    reason: 'Reviewed',
  });
  assert.equal(approved.expenses[0].status, 'Authorized');
});
test('DEP-004/005 LP-31: held deposit bounds enforced', () => {
  assert.throws(
    () =>
      execute(seed(), landlord, {
        type: 'deposit',
        value: {
          id: 'd',
          accountId: 'ac-1',
          leaseId: 'l-1',
          kind: 'Refund',
          amount: 850001,
          date: '2026-11-21',
          reason: 'Test',
        },
      }),
    /exceeds/,
  );
  assert.equal(depositHeld(seed(), 'l-1'), 850000);
});
test('BILL-007 LP-26: duplicate period rejected', () => {
  assert.throws(
    () =>
      execute(seed(), landlord, { type: 'invoice', value: { ...seed().invoices[0], id: 'new' } }),
    /already exists/,
  );
});
test('BILL-013/014 LP-26: fee after grace only, once even after waiver', () => {
  const s = seed();
  const i = s.invoices[0];
  i.paid = 0;
  i.due = '2026-11-20';
  assert.throws(() => execute(s, landlord, { type: 'late-fee', invoiceId: i.id }), /grace/);
  i.due = '2026-11-05';
  const charged = execute(s, landlord, { type: 'late-fee', invoiceId: i.id });
  assert.equal(charged.invoices[0].late, 42500);
  const waived = execute(charged, landlord, {
    type: 'correction',
    targetId: i.id,
    kind: 'Waive late fee',
    amount: 0,
    reason: 'Goodwill',
  });
  assert.throws(() => execute(waived, landlord, { type: 'late-fee', invoiceId: i.id }), /already/);
});
test('MOVE-007/008 LP-32: premature closure cannot free a unit', () => {
  assert.throws(
    () =>
      execute(seed(), landlord, {
        type: 'moveout',
        value: {
          id: 'move',
          accountId: 'ac-1',
          leaseId: 'l-1',
          notice: '2026-11-21',
          vacated: '2026-11-21',
          inspection: true,
          keys: true,
          reviewed: true,
          residualReason: '',
          status: 'Closed',
        },
      }),
    /deposit/,
  );
});
test('SHR-001/002 LP-37: reporting excludes ordinary credit and attributes historic shares', () => {
  const s = seed();
  assert.equal(
    rentRows(s).reduce((a, r) => a + r.amount, 0),
    3750000,
  );
  const rows = ownershipReport(s, 'p-1', '2026-11-01', '2026-11-30');
  assert.equal(
    rows.reduce((a, r) => a + r.income, 0),
    1350000,
  );
  assert.equal(rows.find((r) => r.party === 'Sarah Nakato')!.income, 945000);
});
test('SHR-002 LP-38: issued report snapshots cannot be overwritten', () => {
  const snapshot = {
    id: 'snap',
    accountId: 'ac-1',
    date: '2026-11-21',
    propertyId: 'p-1',
    currency: 'UGX' as const,
    rows: [],
  };
  const s = execute(seed(), landlord, { type: 'snapshot', value: snapshot });
  assert.throws(() => execute(s, landlord, { type: 'snapshot', value: snapshot }), /immutable/);
});

test('DEP-006 REN-002 LP-31: paired carryover conserves deposits without creating cash', () => {
  const source = seed();
  const renewal = {
    ...source.leases[0],
    id: 'renewal',
    predecessor: 'l-1',
    start: '2027-01-01',
    end: '2027-12-31',
    status: 'Draft' as const,
  };
  const next = execute(source, landlord, { type: 'lease', value: renewal });
  const transferred = execute(next, landlord, {
    type: 'transfer',
    fromLease: 'l-1',
    toLease: 'renewal',
    amount: 850000,
    reason: 'Agreed renewal',
  });
  assert.equal(depositHeld(transferred, 'l-1'), 0);
  assert.equal(depositHeld(transferred, 'renewal'), 850000);
  assert.equal(transferred.payments.length, source.payments.length);
  assert.equal(transferred.deposits.length, source.deposits.length + 2);
  assert.equal(depositHeld(source, 'l-1'), 850000);
});
test('EXP-002 SHR-002 LP-36: property currency precision and finite amounts', () => {
  const s = seed();
  const expense = { ...s.expenses[0], id: 'rounded', amount: 100.49 };
  const saved = execute(s, landlord, { type: 'expense', value: expense });
  assert.equal(saved.expenses[0].amount, 100);
  assert.equal(expense.amount, 100.49);
  s.properties[0].currency = 'RWF';
  assert.equal(
    execute(s, landlord, { type: 'expense', value: expense }).expenses[0].amount,
    100,
  );
  s.properties[0].currency = 'USD';
  assert.equal(
    execute(s, landlord, { type: 'expense', value: { ...expense, amount: 10.125 } }).expenses[0]
      .amount,
    10.13,
  );
  assert.throws(
    () => execute(s, landlord, { type: 'expense', value: { ...expense, amount: Infinity } }),
    /required/,
  );
});
test('BILL-011 LP-27: waiver history is preserved and one fee cannot be waived twice', () => {
  const s = seed();
  const waived = execute(s, landlord, {
    type: 'correction',
    targetId: 'INV-1022',
    kind: 'Waive late fee',
    amount: 0,
    reason: 'Reviewed goodwill',
  });
  assert.equal(s.invoices.find((i) => i.id === 'INV-1022')!.adjustments.length, 0);
  assert.equal(waived.invoices.find((i) => i.id === 'INV-1022')!.adjustments.length, 1);
  assert.throws(
    () =>
      execute(waived, landlord, {
        type: 'correction',
        targetId: 'INV-1022',
        kind: 'Waive late fee',
        amount: 0,
        reason: 'Duplicate request',
      }),
    /unwaived/,
  );
});
test('ACC-004 AUTH-007 LP-14: staff property grants narrow portfolio and financial views', () => {
  const s = seed();
  s.members.find((m) => m.role === 'Accountant')!.properties = ['p-1'];
  const scoped = scopeState(s, accountant);
  assert.deepEqual(
    scoped.properties.map((p) => p.id),
    ['p-1'],
  );
  assert(scoped.payments.every((p) => p.propertyId === 'p-1'));
  assert(scoped.expenses.every((e) => e.propertyId === 'p-1'));
  assert(scoped.deposits.every((d) => ['l-1', 'l-2'].includes(d.leaseId)));
});

test('BILL-006 SHR-002 LP-26: invoice lines round before allocation and totals reconcile', () => {
  const s = seed();
  s.properties[0].currency = 'USD';
  const original = s.invoices[0];
  const next = execute(s, landlord, {
    type: 'invoice',
    value: {
      ...original,
      id: 'USD-INVOICE',
      period: '2026-12-01',
      periodEnd: '2026-12-31',
      rent: 10.125,
      other: 1.235,
      late: 0,
      paid: 0,
    },
  });
  const invoice = next.invoices.find((i) => i.id === 'USD-INVOICE')!;
  assert.equal(invoice.rent, 10.13);
  assert.equal(invoice.other, 1.24);
  assert.equal(balance(invoice), 11.37);
  const settled = execute(next, landlord, {
    type: 'payment',
    value: {
      ...payment(),
      id: 'USD-CASH',
      tenantId: 't-1',
      currency: 'USD',
      amount: 11.37,
      reference: 'USD-SETTLEMENT',
    },
  });
  assert.equal(balance(settled.invoices.find((i) => i.id === 'USD-INVOICE')!), 0);
  assert.equal(settled.payments[0].credit, 0);
});

test('DEP-003 DEP-007 LP-31: deposit summary UI rows map netReceived/netDeducted/netRefunded without NaN and reconcile with held balance', () => {
  const afterReceipt = Object.fromEntries(
    formatDepositSummaryRows({
      leaseId: 'lease-1',
      currency: 'UGX',
      initialExpectedAmount: '400000.0000',
      netReceived: '400000.0000',
      netDeducted: '0.0000',
      netRefunded: '0.0000',
      netTransferredIn: '0.0000',
      netTransferredOut: '0.0000',
      heldBalance: '400000.0000',
      expectedOutstanding: '0.0000',
    }),
  );
  assert.equal(afterReceipt['Expected deposit'], 'UGX 400,000');
  assert.equal(afterReceipt['Total received'], 'UGX 400,000');
  assert.equal(afterReceipt['Deductions'], 'UGX 0');
  assert.equal(afterReceipt['Refunds'], 'UGX 0');
  assert.equal(afterReceipt['Held balance'], 'UGX 400,000');
  assert.equal(afterReceipt['Expected outstanding'], 'UGX 0');
  assert.equal('Transferred in' in afterReceipt, false);
  assert.equal('Transferred out' in afterReceipt, false);

  const afterTransferAndDeduction = Object.fromEntries(
    formatDepositSummaryRows({
      leaseId: 'lease-1',
      currency: 'UGX',
      initialExpectedAmount: '400000.0000',
      netReceived: '400000.0000',
      netDeducted: '100000.0000',
      netRefunded: '0.0000',
      netTransferredIn: '0.0000',
      netTransferredOut: '200000.0000',
      heldBalance: '100000.0000',
      expectedOutstanding: '0.0000',
    }),
  );
  assert.equal(afterTransferAndDeduction['Total received'], 'UGX 400,000');
  assert.equal(afterTransferAndDeduction['Deductions'], 'UGX 100,000');
  assert.equal(afterTransferAndDeduction['Refunds'], 'UGX 0');
  assert.equal(afterTransferAndDeduction['Transferred out'], 'UGX 200,000');
  assert.equal(afterTransferAndDeduction['Held balance'], 'UGX 100,000');
});

test('TEN-001 LP-18: tenant display helpers format language names, dates, status and verifier names', () => {
  assert.equal(formatLanguage('en'), 'English');
  assert.equal(formatLanguage('sw'), 'Swahili');
  assert.equal(formatLanguage('fr'), 'French');
  assert.equal(formatChannel('sms'), 'SMS');
  assert.equal(formatChannel('email'), 'Email');
  assert.equal(formatTenantStatus('prospect', null), 'Prospect');
  assert.equal(formatTenantStatus('notice_given', null), 'Notice given');
  assert.equal(formatTenantStatus('active', '2026-11-24T00:00:00Z'), 'Archived');
  const sample = new Date(2026, 10, 24, 11, 55, 0).toISOString();
  assert.equal(formatDate(sample), '24 Nov 2026');
  assert.equal(formatDate(sample, true), '24 Nov 2026, 11:55');
  assert.equal(
    resolveVerifierName('u-1', { verifiedBy: 'u-1', verifiedByName: 'Sarah Nakato' }),
    'Sarah Nakato',
  );
  assert.equal(
    resolveVerifierName('u-2', { verifiedBy: 'u-1', verifiedByName: 'Sarah Nakato' }),
    'u-2',
  );
});

test('BILL-010 BILL-011 LP-27: invoice display helpers format currency, dates, status badges, events and proration without altering values', () => {
  assert.equal(formatInvoiceMoney('1000000.0000', 'UGX'), 'UGX 1,000,000');
  assert.equal(formatInvoiceMoney('0.0000', 'UGX'), 'UGX 0');
  assert.equal(formatInvoiceMoney('-1000.0000', 'UGX'), '-UGX 1,000');
  assert.equal(formatInvoiceMoney('1234.5000', 'UGX'), 'UGX 1,234.5');
  assert.equal(formatInvoiceMoney('0.0100', 'USD'), 'USD 0.01');
  assert.equal(formatInvoiceMoney('1500.0000', 'USD'), 'USD 1,500.00');

  assert.equal(formatInvoiceDate('2026-11-28'), '28 Nov 2026');
  assert.equal(formatBillingPeriodRange('2026-11-28', '2026-12-28'), '28 Nov to 28 Dec 2026');
  assert.equal(
    formatBillingPeriodRange('2026-12-28', '2027-01-28'),
    '28 Dec 2026 to 28 Jan 2027',
  );
  const ts = new Date(2026, 10, 28, 11, 55, 0).toISOString();
  assert.equal(formatInvoiceDateTime(ts), '28 Nov 2026, 11:55');

  assert.deepEqual(
    deriveInvoiceStatus({
      documentState: 'issued',
      paymentState: 'paid',
      delinquency: 'none',
    }),
    { primaryLabel: 'Paid', primaryTone: 'green', documentLabel: 'Issued', documentTone: 'neutral' },
  );
  assert.deepEqual(
    deriveInvoiceStatus({
      documentState: 'issued',
      paymentState: 'unpaid',
      delinquency: 'none',
    }),
    { primaryLabel: 'Unpaid', primaryTone: 'red', documentLabel: 'Issued', documentTone: 'neutral' },
  );
  assert.deepEqual(
    deriveInvoiceStatus({
      documentState: 'issued',
      paymentState: 'part_paid',
      delinquency: 'overdue',
    }),
    {
      primaryLabel: 'Partly paid · Overdue',
      primaryTone: 'red',
      documentLabel: 'Issued',
      documentTone: 'neutral',
    },
  );
  assert.deepEqual(
    deriveInvoiceStatus({
      documentState: 'issued',
      paymentState: 'unpaid',
      delinquency: 'within_grace',
    }),
    {
      primaryLabel: 'In grace period',
      primaryTone: 'amber',
      documentLabel: 'Issued',
      documentTone: 'neutral',
    },
  );
  assert.deepEqual(
    deriveInvoiceStatus({
      documentState: 'waived',
      paymentState: 'settled',
      delinquency: 'none',
    }),
    {
      primaryLabel: 'Waived',
      primaryTone: 'neutral',
      documentLabel: 'Waived',
      documentTone: 'neutral',
    },
  );
  assert.deepEqual(
    deriveInvoiceStatus({
      documentState: 'void',
      paymentState: 'settled',
      delinquency: 'none',
    }),
    { primaryLabel: 'Void', primaryTone: 'neutral', documentLabel: 'Void', documentTone: 'neutral' },
  );

  assert.equal(formatInvoiceEventName('issued'), 'Issued');
  assert.equal(formatInvoiceEventName('charge_added'), 'Additional charge added');
  assert.equal(formatInvoiceEventName('late_fee_assessed'), 'Late fee assessed');
  assert.equal(formatProrationSummary('none', 30, 30), 'Charge full rent (30 of 30 days)');
  assert.equal(
    formatProrationSummary('actual_days', 14, 30),
    'Charge for days used (14 of 30 days)',
  );
  assert.equal(amountsDiffer('500000.0000', '500000'), false);
  assert.equal(amountsDiffer('500000.0000', '499000.0000'), true);
  assert.equal(formatPercent('100.000000'), '100%');
  assert.equal(formatPercent('60.000000%'), '60%');
  assert.equal(formatPercent('33.333333'), '33.333333%');
  assert.equal(formatEnumLabel('quarantine'), 'Held for review');
  assert.equal(formatEnumLabel('infected'), 'Blocked: virus found');
  assert.equal(formatEnumLabel('scan_failed'), 'Blocked: could not be scanned');
  assert.equal(formatEnumLabel('settled'), 'Nothing to pay');
  assert.equal(formatEnumLabel('deduction'), 'Deduct from deposit');
  assert.equal(formatEnumLabel('carry_as_debt'), 'Keep as debt owed');
  assert.equal(formatEnumLabel('write_off'), 'Write off');
  assert.equal(formatEnumLabel('cash'), 'Cash');
  assert.equal(formatEnumLabel('pending_approval'), 'Pending approval');
  assert.equal(formatLeaseSourceKind('draft', true), 'Initial committed terms');
  assert.equal(formatLeaseSourceKind('draft', false), 'Draft terms');
  assert.equal(formatDateRange('2026-11-28', null), '28 Nov 2026 · Open-ended');
  assert.equal(badgeToneFor('Verified'), 'green');
  assert.equal(badgeToneFor('Held for review'), 'amber');
  assert.equal(badgeToneFor('Blocked: virus found'), 'red');
  assert.equal(badgeToneFor('Cancelled'), 'red');
  assert.equal(badgeToneFor('Idle'), 'neutral');

  // Phase 6 inclusive/exclusive lease end date boundary tests
  assert.equal(exclusiveEndToLastDay('2026-02-01'), '2026-01-31');
  assert.equal(exclusiveEndToLastDay('2026-03-01'), '2026-02-28');
  assert.equal(exclusiveEndToLastDay('2028-03-01'), '2028-02-29'); // leap year
  assert.equal(exclusiveEndToLastDay('2027-01-01'), '2026-12-31'); // year boundary
  assert.equal(exclusiveEndToLastDay(null), '');
  assert.equal(lastDayToExclusiveEnd('2026-01-31'), '2026-02-01');
  assert.equal(lastDayToExclusiveEnd('2026-02-28'), '2026-03-01');
  assert.equal(lastDayToExclusiveEnd('2028-02-29'), '2028-03-01'); // leap year
  assert.equal(lastDayToExclusiveEnd('2026-12-31'), '2027-01-01'); // year boundary
  assert.equal(lastDayToExclusiveEnd(''), null);

  assert.equal(
    formatTrialBanner({ planName: 'Starter', endsAt: '2027-01-01T00:00:00Z' }),
    'Your Starter free trial ends on 1 Jan 2027. Contact Support to choose a plan and continue. No payment is collected automatically.',
  );
  assert.equal(
    formatTrialBanner({
      planName: 'Growth',
      endsAt: '2027-02-15T00:00:00Z',
      trialBannerContact: 'Email billing@example.com to continue.',
    }),
    'Your Growth free trial ends on 15 Feb 2027. Email billing@example.com to continue.',
  );
  assert.equal(
    formatTrialBanner({
      planName: 'Starter',
      endsAt: '2027-01-01T00:00:00Z',
      trialBannerText: '{planName} trial ends {endsAt}. Reach us at desk@example.com.',
    }),
    'Starter trial ends 1 Jan 2027. Reach us at desk@example.com.',
  );
  assert.deepEqual(formatSmsOutcome('sent', 'Amina'), {
    message: 'Message sent to Amina.',
    outcome: 'success',
  });
  assert.deepEqual(formatSmsOutcome('queued', 'Amina'), {
    message: 'Message is queued; check Status for delivery.',
    outcome: 'success',
  });
  assert.deepEqual(formatSmsOutcome('failed', 'Amina'), {
    message: 'Message was not sent to Amina. Check Status for delivery details.',
    outcome: 'warning',
  });
});
