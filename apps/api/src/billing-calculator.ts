import { bad } from './errors.js';
import { addDays, addMonths, boundary, decimal, type Terms } from './lease-schedule.js';
import { decimalUnits } from './property-contracts.js';
export function moneyUnits(value: string, precision: number) {
  if (!/^(0|[1-9]\d{0,15})(\.\d{1,4})?$/.test(value))
    throw bad('Enter a nonnegative decimal amount.');
  const full = decimalUnits(value, 4),
    scale = 10n ** BigInt(4 - precision);
  if (full % scale !== 0n) throw bad('The amount exceeds configured currency precision.');
  return full / scale;
}
export function roundedRatio(n: bigint, d: bigint) {
  if (n < 0n || d <= 0n) throw bad('Invalid monetary ratio.');
  return n / d + ((n % d) * 2n >= d ? 1n : 0n);
}
export function calculatePeriod(
  lease: {
    id?: string;
    startOn: string;
    endExclusive: string | null;
    currency: string;
    timezone?: string;
  },
  versions: Terms[],
  index: number,
  precision: number,
) {
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    !versions.length ||
    !Number.isInteger(precision) ||
    precision < 0 ||
    precision > 4
  )
    throw bad('Invalid billing calculation input.');
  const first = versions[0];
  if (
    first.originalAnchor !== lease.startOn ||
    !['weekly', 'monthly', 'quarterly', 'semi_annual', 'annual'].includes(first.billingCycle)
  )
    throw bad('Committed original anchor/cycle is required.');
  const start = boundary(lease.startOn, first.billingCycle, index);
  if (lease.endExclusive && start >= lease.endExclusive) return null;
  const fullEnd = boundary(lease.startOn, first.billingCycle, index + 1),
    end = lease.endExclusive && lease.endExclusive < fullEnd ? lease.endExclusive : fullEnd;
  const term = [...versions].reverse().find((t) => t.effectiveFrom <= start);
  if (
    !term?.id ||
    term.currency !== lease.currency ||
    term.originalAnchor !== lease.startOn ||
    term.billingCycle !== first.billingCycle ||
    !['none', 'actual_days'].includes(term.prorationRule)
  )
    throw bad('Valid committed effective terms and explicit proration are required.');
  if (
    term.billingCycle === 'weekly'
      ? term.dueOffset !== 0 || term.dueDay !== null
      : !term.dueDay || term.dueDay < 1 || term.dueDay > 31 || term.dueOffset !== null
  )
    throw bad('Complete due-date configuration is required.');
  const fullDays = (Date.parse(fullEnd) - Date.parse(start)) / 86400000,
    days = (Date.parse(end) - Date.parse(start)) / 86400000;
  const due =
    term.billingCycle === 'weekly'
      ? start
      : start.slice(0, 8) +
        String(
          Math.min(
            term.dueDay!,
            Number(addDays(addMonths(start.slice(0, 8) + '01', 1), -1).slice(8)),
          ),
        ).padStart(2, '0');
  const rent = moneyUnits(term.rent, precision),
    amount =
      term.prorationRule === 'actual_days'
        ? roundedRatio(rent * BigInt(days), BigInt(fullDays))
        : rent;
  return {
    index,
    startOn: start,
    endExclusive: end,
    fullEndExclusive: fullEnd,
    scheduledIssueOn: addDays(start, -7),
    dueOn: due,
    graceEndOn: addDays(due, term.graceDays),
    rentAmount: decimal(amount, precision),
    currency: lease.currency,
    termsVersionId: term.id,
    snapshot: {
      calculatorVersion: 'billing.v1',
      leaseId: lease.id ?? null,
      termsVersionId: term.id,
      originalAnchor: lease.startOn,
      billingCycle: term.billingCycle,
      periodIndex: index,
      periodStart: start,
      endExclusive: end,
      fullEndExclusive: fullEnd,
      scheduledIssueOn: addDays(start, -7),
      dueOn: due,
      graceEndOn: addDays(due, term.graceDays),
      originalRent: term.rent,
      rentAmount: decimal(amount, precision),
      currency: lease.currency,
      minorUnits: precision,
      timezone: lease.timezone ?? null,
      prorationRule: term.prorationRule,
      usedDays: days,
      fullDays,
      rounding: 'half_up',
      feeEnabled: term.feeEnabled,
      feeType: term.feeType,
      feeValue: term.feeValue,
    },
  };
}
export function feeAmount(
  unpaidRent: string,
  ruleType: string,
  ruleValue: string,
  precision: number,
) {
  const rent = moneyUnits(unpaidRent, precision);
  if (rent <= 0n) return decimal(0n, precision);
  if (ruleType === 'fixed') return decimal(moneyUnits(ruleValue, precision), precision);
  if (ruleType !== 'percentage' || !/^(0|[1-9]\d{0,2})(\.\d{1,4})?$/.test(ruleValue))
    throw bad('A one-time fixed or percentage rule is required.');
  const percent = decimalUnits(ruleValue, 4);
  if (percent <= 0n || percent > 1000000n) throw bad('Invalid fee percentage.');
  return decimal(roundedRatio(rent * percent, 1000000n), precision);
}
export function invoiceDimensions(
  documentState: string,
  netCharges: string,
  allocated: string,
  due: string,
  grace: string,
  today: string,
) {
  const charge = decimalUnits(netCharges, 4),
    paid = decimalUnits(allocated, 4),
    balance = charge - paid;
  if (balance < 0n || paid < 0n) throw bad('Invalid invoice balance.');
  return {
    documentState,
    paymentState:
      charge === 0n ? 'settled' : paid === 0n ? 'unpaid' : balance === 0n ? 'paid' : 'part_paid',
    delinquency:
      documentState !== 'issued' || balance === 0n
        ? 'none'
        : today < due
          ? 'upcoming'
          : today === due
            ? 'due_today'
            : today <= grace
              ? 'within_grace'
              : 'overdue',
  };
}
