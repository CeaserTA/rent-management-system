import { precision, propertyForLease, splitAmount } from './domain';
import type { Currency, Share, State } from './types';
export interface RentRow {
  id: string;
  date: string;
  propertyId: string;
  tenantId: string;
  invoiceId: string;
  amount: number;
  currency: Currency;
}
export function rentRows(s: State): RentRow[] {
  const rows: RentRow[] = [];
  const used: Record<string, number> = {};
  for (const p of [...s.payments]
    .filter((p) => !p.reversed)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) {
    for (const a of p.allocations) {
      const i = s.invoices.find((i) => i.id === a.invoiceId);
      if (!i || i.voided) continue;
      const prior = used[i.id] ?? 0;
      const rent = Math.max(0, Math.min(a.amount, i.rent - prior));
      used[i.id] = prior + a.amount;
      const allocated = (a as typeof a & { date?: string }).date ?? p.date;
      rows.push({
        id: p.id + '-' + i.id,
        date: allocated > p.date ? allocated : p.date,
        propertyId: p.propertyId,
        tenantId: p.tenantId,
        invoiceId: i.id,
        amount: rent,
        currency: p.currency,
      });
    }
  }
  return rows;
}
export function ownershipReport(s: State, propertyId: string, from: string, to: string) {
  const property = s.properties.find((p) => p.id === propertyId)!;
  const result = new Map<
    string,
    { party: string; percent: number; income: number; expense: number }
  >();
  const shareAt = (date: string) =>
    [...property.owners]
      .filter((o) => o.effective <= date)
      .sort((a, b) => b.effective.localeCompare(a.effective))[0]?.shares ?? [];
  function attribute(amount: number, date: string, key: 'income' | 'expense') {
    const shares = shareAt(date);
    if (!shares.length) return;
    const split = splitAmount(amount, shares, property.currency);
    shares.forEach((share, i) => {
      const row = result.get(share.party) ?? {
        party: share.party,
        percent: share.percent,
        income: 0,
        expense: 0,
      };
      row[key] += split[i];
      row.percent = share.percent;
      result.set(share.party, row);
    });
  }
  for (const r of rentRows(s).filter(
    (r) => r.propertyId === propertyId && r.date >= from && r.date <= to,
  ))
    attribute(r.amount, r.date, 'income');
  for (const e of s.expenses.filter(
    (e) =>
      e.propertyId === propertyId && e.status === 'Authorized' && e.date >= from && e.date <= to,
  ))
    attribute(e.amount, e.date, 'expense');
  return [...result.values()];
}
