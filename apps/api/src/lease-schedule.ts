import { bad } from './errors.js';
export type Terms = {
  id?: string;
  effectiveFrom: string;
  originalAnchor: string;
  billingCycle: string;
  rent: string;
  deposit: string;
  currency: string;
  dueDay: number | null;
  dueOffset: number | null;
  graceDays: number;
  feeEnabled: boolean;
  feeType: string | null;
  feeValue: string;
  prorationRule: string;
  advancePeriods: number;
};
export function addDays(value: string, n: number) {
  const d = new Date(value + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  if (d.getUTCFullYear() < 1 || d.getUTCFullYear() > 9999)
    throw bad('Schedule exceeds the supported calendar.');
  return d.toISOString().slice(0, 10);
}
export function addMonths(anchor: string, n: number) {
  const d = new Date(anchor + 'T00:00:00Z'),
    day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const end = new Date(d);
  end.setUTCMonth(end.getUTCMonth() + 1);
  end.setUTCDate(0);
  d.setUTCDate(Math.min(day, end.getUTCDate()));
  if (d.getUTCFullYear() < 1 || d.getUTCFullYear() > 9999)
    throw bad('Schedule exceeds the supported calendar.');
  return d.toISOString().slice(0, 10);
}
export function boundary(anchor: string, cycle: string, index: number) {
  return cycle === 'weekly'
    ? addDays(anchor, 7 * index)
    : addMonths(
        anchor,
        ({ monthly: 1, quarterly: 3, semi_annual: 6, annual: 12 } as Record<string, number>)[
          cycle
        ] * index,
      );
}
export function decimal(value: bigint, scale: number) {
  if (!scale) return value.toString();
  const v = value.toString().padStart(scale + 1, '0');
  return v.slice(0, -scale) + '.' + v.slice(-scale);
}
export function schedulePreview(
  lease: { startOn: string; endExclusive: string | null },
  terms: Terms[],
  precision: number,
  count: number,
  afterIndex = 0,
) {
  const initial = terms[0],
    rows = [];
  for (let index = afterIndex; rows.length < count; index++) {
    const start = boundary(lease.startOn, initial.billingCycle, index);
    if (lease.endExclusive && start >= lease.endExclusive) break;
    const fullEnd = boundary(lease.startOn, initial.billingCycle, index + 1),
      end = lease.endExclusive && lease.endExclusive < fullEnd ? lease.endExclusive : fullEnd;
    const t = [...terms].reverse().find((t) => t.effectiveFrom <= start) ?? initial;
    const monthEnd = addDays(start.slice(0, 8) + '01', 0);
    const last = addDays(addMonths(monthEnd, 1), -1);
    const due =
      t.billingCycle === 'weekly'
        ? start
        : start.slice(0, 8) + String(Math.min(t.dueDay!, Number(last.slice(8)))).padStart(2, '0');
    const fullDays = Math.round((Date.parse(fullEnd) - Date.parse(start)) / 86400000),
      days = Math.round((Date.parse(end) - Date.parse(start)) / 86400000);
    const [whole, fraction = ''] = t.rent.split('.'),
      units =
        BigInt(whole) * 10n ** BigInt(precision) +
        BigInt((fraction + '0'.repeat(precision)).slice(0, precision) || '0');
    const numerator = units * BigInt(t.prorationRule === 'actual_days' ? days : fullDays),
      denominator = BigInt(fullDays);
    const amount =
      numerator / denominator + ((numerator % denominator) * 2n >= denominator ? 1n : 0n);
    rows.push({
      index,
      startOn: start,
      endExclusive: end,
      fullEndExclusive: fullEnd,
      dueOn: due,
      issueOn: addDays(start, -7),
      graceEndOn: addDays(due, t.graceDays),
      amount: decimal(amount, precision),
      currency: t.currency,
      termsVersionId: t.id,
      partial: days !== fullDays,
      prorationRule: t.prorationRule,
    });
  }
  return {
    items: rows,
    nextIndex: rows.length === count ? afterIndex + rows.length : null,
    previewOnly: true,
    invoicesPosted: false,
  };
}
