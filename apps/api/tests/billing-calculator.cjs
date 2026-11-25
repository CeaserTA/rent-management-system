const { test } = require('node:test'),
  assert = require('node:assert/strict');
const {
  calculatePeriod,
  feeAmount,
  invoiceDimensions,
  moneyUnits,
} = require('../dist/src/billing-calculator.js');
const base = {
  id: '00000000-0000-4000-8000-000000000001',
  effectiveFrom: '2028-01-31',
  originalAnchor: '2028-01-31',
  billingCycle: 'monthly',
  rent: '310000',
  deposit: '0',
  currency: 'UGX',
  dueDay: 31,
  dueOffset: null,
  graceDays: 3,
  feeEnabled: true,
  feeType: 'percentage',
  feeValue: '5',
  prorationRule: 'none',
  advancePeriods: 0,
};
const lease = {
  id: '00000000-0000-4000-8000-000000000002',
  startOn: '2028-01-31',
  endExclusive: null,
  currency: 'UGX',
  timezone: 'Africa/Nairobi',
};
for (const [cycle, end] of Object.entries({
  weekly: '2028-02-07',
  monthly: '2028-02-29',
  quarterly: '2028-04-30',
  semi_annual: '2028-07-31',
  annual: '2029-01-31',
})) {
  test(
    'BILL-001 BILL-005 BILL-008 LP-25: ' + cycle + ' canonical interval and seven-day lead',
    () => {
      const p = calculatePeriod(
        lease,
        [
          {
            ...base,
            billingCycle: cycle,
            dueDay: cycle === 'weekly' ? null : 31,
            dueOffset: cycle === 'weekly' ? 0 : null,
          },
        ],
        0,
        0,
      );
      assert.equal(p.endExclusive, end);
      assert.equal(p.dueOn, '2028-01-31');
      assert.equal(p.scheduledIssueOn, '2028-01-24');
      assert.equal(p.graceEndOn, '2028-02-03');
      assert.equal(p.rentAmount, '310000');
    },
  );
}
test('BILL-008 LP-25: leap and short-month clamping never shifts the original day anchor', () => {
  assert.equal(calculatePeriod(lease, [base], 1, 0).periodStart, undefined);
  assert.equal(calculatePeriod(lease, [base], 1, 0).startOn, '2028-02-29');
  assert.equal(calculatePeriod(lease, [base], 2, 0).startOn, '2028-03-31');
  assert.equal(calculatePeriod(lease, [base], 1, 0).dueOn, '2028-02-29');
});
test('BILL-006 LP-25: actual-days 15 of 31 at rent 310000 is 150000 only when explicitly selected', () => {
  const l = { ...lease, startOn: '2028-01-01', endExclusive: '2028-01-16' },
    t = {
      ...base,
      originalAnchor: l.startOn,
      effectiveFrom: l.startOn,
      prorationRule: 'actual_days',
    };
  assert.equal(calculatePeriod(l, [t], 0, 0).rentAmount, '150000');
  assert.equal(calculatePeriod(l, [{ ...t, prorationRule: 'none' }], 0, 0).rentAmount, '310000');
  assert.equal(calculatePeriod(l, [t], 1, 0), null);
});
test('BILL-006 LP-25: exact half-up rounding works at zero, two and four decimal precision', () => {
  for (const [currency, precision, rent, expected] of [
    ['UGX', 0, '1', '1'],
    ['USD', 2, '0.01', '0.01'],
    ['TEST', 4, '0.0001', '0.0001'],
  ]) {
    const l = { ...lease, startOn: '2028-04-01', endExclusive: '2028-04-16', currency },
      t = {
        ...base,
        originalAnchor: l.startOn,
        effectiveFrom: l.startOn,
        currency,
        rent,
        prorationRule: 'actual_days',
      };
    assert.equal(calculatePeriod(l, [t], 0, precision).rentAmount, expected);
  }
});
test('BILL-001 LEASE-016 LP-25: effective committed amendment wins only from its canonical period', () => {
  const future = {
    ...base,
    id: '00000000-0000-4000-8000-000000000003',
    effectiveFrom: '2028-03-31',
    rent: '400000',
  };
  assert.equal(calculatePeriod(lease, [base, future], 0, 0).rentAmount, '310000');
  assert.equal(calculatePeriod(lease, [base, future], 2, 0).rentAmount, '400000');
  assert.equal(calculatePeriod(lease, [base, future], 2, 0).snapshot.termsVersionId, future.id);
});
test('BILL-013 LP-25: one-time percentage uses unpaid rent alone, fixed rule does not use total debt', () => {
  assert.equal(feeAmount('600000', 'percentage', '5', 0), '30000');
  assert.equal(feeAmount('600000', 'fixed', '25000', 0), '25000');
  assert.equal(feeAmount('0', 'percentage', '5', 0), '0');
  assert.equal(feeAmount('0.10', 'percentage', '5', 2), '0.01');
});
test('BILL-009 BILL-016 LP-25: partial payment and overdue are independent dimensions', () => {
  const s = invoiceDimensions(
    'issued',
    '1130000',
    '400000',
    '2026-01-05',
    '2026-01-08',
    '2026-01-09',
  );
  assert.equal(s.paymentState, 'part_paid');
  assert.equal(s.delinquency, 'overdue');
  assert.equal(
    invoiceDimensions('issued', '100', '0', '2026-01-05', '2026-01-08', '2026-01-08').delinquency,
    'within_grace',
  );
  assert.equal(
    invoiceDimensions('issued', '100', '0', '2026-01-05', '2026-01-08', '2026-01-05').delinquency,
    'due_today',
  );
});
test('BILL-009 LP-25: fully allocated, settled without cash and terminal documents are distinguished', () => {
  assert.equal(
    invoiceDimensions('issued', '100', '100', '2026-01-01', '2026-01-01', '2026-02-01')
      .paymentState,
    'paid',
  );
  assert.equal(
    invoiceDimensions('waived', '0', '0', '2026-01-01', '2026-01-01', '2026-02-01').paymentState,
    'settled',
  );
  assert.equal(
    invoiceDimensions('void', '0', '0', '2026-01-01', '2026-01-01', '2026-02-01').delinquency,
    'none',
  );
});
test('BILL-008 BILL-013 LP-25: missing proration/due and invalid precision/fee configurations fail closed', () => {
  assert.throws(() => calculatePeriod(lease, [{ ...base, prorationRule: undefined }], 0, 0));
  assert.throws(() => calculatePeriod(lease, [{ ...base, dueDay: null }], 0, 0));
  assert.throws(() => calculatePeriod(lease, [{ ...base, rent: '1.01' }], 0, 0));
  assert.throws(() => feeAmount('100', 'percentage', '101', 0));
  assert.throws(() => feeAmount('100', 'daily', '5', 0));
  assert.throws(() => moneyUnits('-1', 0));
});
