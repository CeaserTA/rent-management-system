import type {
  Currency,
  Cycle,
  Invoice,
  Lease,
  Payment,
  Role,
  Session,
  Share,
  State,
} from './types';
export const DEMO_DATE = '2026-11-21';
export const precision = (c: Currency) => (c === 'UGX' ? 0 : 2);
export function money(value: number, c: Currency = 'UGX') {
  return new Intl.NumberFormat('en-UG', {
    style: 'currency',
    currency: c,
    maximumFractionDigits: precision(c),
    minimumFractionDigits: precision(c),
  }).format(value);
}
export function round(value: number, c: Currency = 'UGX') {
  const n = 10 ** precision(c);
  return Math.floor((value + Number.EPSILON) * n + 0.5) / n;
}
export function amountInput(value: FormDataEntryValue | null) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new Error('Enter an amount greater than zero.');
  return n;
}
export function id(prefix: string) {
  return prefix + '-' + crypto.randomUUID().slice(0, 8).toUpperCase();
}
export function addDays(date: string, n: number) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function addMonths(date: string, n: number) {
  const d = new Date(date + 'T00:00:00Z'),
    day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  d.setUTCDate(
    Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()),
  );
  return d.toISOString().slice(0, 10);
}
export function nextPeriod(date: string, cycle: Cycle) {
  return cycle === 'Weekly'
    ? addDays(date, 7)
    : addMonths(date, ({ Monthly: 1, Quarterly: 3, Semiannual: 6, Annual: 12 } as const)[cycle]);
}
export function schedule(lease: Lease, count = 12) {
  const rows = [];
  let index = 0,
    start = lease.start;
  while (start <= (lease.end || '9999-12-31') && rows.length < count) {
    const next =
      lease.cycle === 'Weekly'
        ? addDays(lease.start, 7 * (index + 1))
        : addMonths(
            lease.start,
            ({ Monthly: 1, Quarterly: 3, Semiannual: 6, Annual: 12 } as const)[lease.cycle] *
              (index + 1),
          );
    const fullEnd = addDays(next, -1),
      end = !lease.end || fullEnd < lease.end ? fullEnd : lease.end;
    const days = (new Date(end).getTime() - new Date(start).getTime()) / 86400000 + 1;
    const all = (new Date(fullEnd).getTime() - new Date(start).getTime()) / 86400000 + 1;
    const due =
      lease.cycle === 'Weekly'
        ? start
        : start.slice(0, 8) +
          String(
            Math.min(
              lease.dueDay,
              new Date(Number(start.slice(0, 4)), Number(start.slice(5, 7)), 0).getDate(),
            ),
          ).padStart(2, '0');
    rows.push({
      start,
      end,
      due,
      issued: addDays(start, -7),
      amount:
        (lease.amendments
          .filter((a) => a.effective <= start)
          .sort((a, b) => b.effective.localeCompare(a.effective))[0]?.rent ?? lease.rent) *
        (lease.proration === 'Daily' ? days / all : 1),
    });
    start = next;
    index++;
  }
  return rows;
}
export function ownershipError(shares: Share[], principal: string) {
  if (!shares.length) return 'Add at least one owner.';
  if (shares.some((s) => !s.party.trim() || !Number.isFinite(s.percent) || s.percent <= 0))
    return 'Every owner needs a name and a positive percentage.';
  if (new Set(shares.map((s) => s.party.trim().toLowerCase())).size !== shares.length)
    return 'Each owner must be distinct.';
  if (Math.abs(shares.reduce((a, s) => a + s.percent, 0) - 100) > 0.00001)
    return 'Ownership percentages must total 100%.';
  if (!shares.some((s) => s.party.trim().toLowerCase() === principal.trim().toLowerCase()))
    return 'The operating landlord must be an owner.';
  return '';
}
export function splitAmount(amount: number, shares: Share[], currency: Currency) {
  const factor = 10 ** precision(currency),
    total = Math.round(amount * factor);
  const parts = shares.map((s, index) => ({
    index,
    party: s.party,
    base: Math.floor((total * s.percent) / 100),
    fraction: ((total * s.percent) / 100) % 1,
  }));
  let remainder = total - parts.reduce((a, p) => a + p.base, 0);
  const sorted = [...parts].sort(
    (a, b) =>
      b.fraction - a.fraction ||
      (shares[a.index].partyId ?? a.party).localeCompare(shares[b.index].partyId ?? b.party),
  );
  for (let i = 0; i < remainder; i++) sorted[i % sorted.length].base++;
  return parts.map((p) => p.base / factor);
}
export function invoiceTotal(i: Invoice) {
  return (
    [i.rent, i.other, i.late, ...i.adjustments.map((a) => a.amount)].reduce(
      (sum, value) => sum + Math.round(value * 100),
      0,
    ) / 100
  );
}
export function balance(i: Invoice) {
  return i.voided
    ? 0
    : Math.max(0, (Math.round(invoiceTotal(i) * 100) - Math.round(i.paid * 100)) / 100);
}
export function invoiceStatus(i: Invoice) {
  if (i.voided) return 'Voided';
  if (i.waived) return 'Waived';
  if (!balance(i)) return 'Paid';
  if (i.paid > 0) return i.due < DEMO_DATE ? 'Part paid · overdue' : 'Part paid';
  return i.due === DEMO_DATE
    ? 'Due today'
    : i.due < DEMO_DATE
      ? i.graceEnd && i.graceEnd >= DEMO_DATE
        ? 'Within grace'
        : 'Overdue'
      : 'Upcoming';
}
export function propertyForLease(s: State, l: Lease) {
  return s.properties.find((p) => p.id === s.units.find((u) => u.id === l.unitId)?.propertyId)!;
}
export function leaseError(s: State, l: Lease) {
  const unit = s.units.find((u) => u.id === l.unitId && u.accountId === l.accountId),
    tenant = s.tenants.find((t) => t.id === l.tenantId && t.accountId === l.accountId);
  if (!unit || !tenant) return 'Select a tenant and unit from this landlord account.';
  if (l.end && l.start > l.end) return 'End date must be on or after start date.';
  if (l.rent <= 0 || l.deposit < 0) return 'Check rent and deposit amounts.';
  if (l.status === 'Active' && tenant.identity === 'Pending')
    return 'Verify the tenant identity or authorize an exception before activation.';
  if (
    l.status === 'Active' &&
    s.leases.some(
      (x) =>
        x.id !== l.id &&
        x.accountId === l.accountId &&
        x.unitId === l.unitId &&
        x.status === 'Active' &&
        x.start <= (l.end || '9999-12-31') &&
        (x.end || '9999-12-31') >= l.start,
    )
  )
    return 'This unit has an overlapping active lease.';
  return '';
}
export function allocate(
  s: State,
  accountId: string,
  tenantId: string,
  propertyId: string,
  amount: number,
  order?: string[],
) {
  const candidates = s.invoices
    .filter((i) => {
      const l = s.leases.find((l) => l.id === i.leaseId);
      return (
        i.accountId === accountId &&
        l?.tenantId === tenantId &&
        propertyForLease(s, l).id === propertyId &&
        balance(i) > 0
      );
    })
    .sort((a, b) => a.period.localeCompare(b.period) || a.id.localeCompare(b.id));
  if (order) candidates.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  let rest = Math.round(amount * 100);
  const allocations = candidates
    .map((i) => {
      const take = Math.min(rest, Math.round(balance(i) * 100));
      rest -= take;
      return { invoiceId: i.id, amount: take / 100 };
    })
    .filter((a) => a.amount > 0);
  return { allocations, credit: rest / 100 };
}

export function depositHeld(s: State, leaseId: string) {
  return (
    s.deposits
      .filter((d) => d.leaseId === leaseId)
      .reduce(
        (sum, d) =>
          sum + (['Receipt', 'Transfer in'].includes(d.kind) ? 1 : -1) * Math.round(d.amount * 100),
        0,
      ) / 100
  );
}
export function creditAvailable(s: State, p: Payment) {
  return p.reversed
    ? 0
    : Math.max(0, (Math.round(p.credit * 100) - Math.round(p.refund * 100)) / 100);
}
export function visible<T extends { accountId: string }>(rows: T[], session: Session) {
  return rows.filter((x) => x.accountId === session.accountId);
}
export const sectionRoles: Record<string, Role[]> = {
  dashboard: ['Landlord', 'Accountant', 'Assistant', 'Co-owner', 'Tenant'],
  properties: ['Landlord', 'Accountant', 'Assistant', 'Co-owner'],
  tenants: ['Landlord', 'Accountant', 'Assistant'],
  leases: ['Landlord', 'Accountant', 'Assistant', 'Tenant'],
  invoices: ['Landlord', 'Accountant', 'Tenant'],
  payments: ['Landlord', 'Accountant', 'Tenant'],
  deposits: ['Landlord', 'Accountant', 'Tenant'],
  'move-outs': ['Landlord', 'Accountant', 'Assistant'],
  expenses: ['Landlord', 'Accountant', 'Assistant', 'Co-owner'],
  approvals: ['Landlord', 'Accountant', 'Assistant'],
  reports: ['Landlord', 'Accountant', 'Co-owner'],
  notifications: ['Landlord', 'Accountant', 'Assistant', 'Tenant'],
  team: ['Landlord'],
  settings: ['Landlord', 'Accountant', 'Assistant', 'Co-owner'],
  audit: ['Landlord', 'Accountant'],
  accounts: ['Platform admin'],
  profile: ['Tenant'],
};
export function canVisit(role: Role, section: string) {
  return sectionRoles[section]?.includes(role) ?? false;
}
export function canEdit(role: Role) {
  return ['Landlord', 'Assistant'].includes(role);
}
export function canFinance(role: Role) {
  return ['Landlord', 'Accountant'].includes(role);
}
export function scopeState(s: State, session: Session): State {
  const copy = { ...s };
  for (const k of Object.keys(s) as (keyof State)[]) {
    if (k === 'version' || k === 'accounts') continue;
    (copy[k] as unknown) = visible(s[k] as { accountId: string }[], session);
  }
  copy.accounts = s.accounts.filter((a) => a.id === session.accountId);
  if (session.role === 'Tenant') {
    copy.tenants = copy.tenants.filter((t) => t.id === session.tenantId);
    copy.leases = copy.leases.filter((l) => l.tenantId === session.tenantId);
    const leaseIds = new Set(copy.leases.map((l) => l.id));
    copy.invoices = copy.invoices.filter((i) => leaseIds.has(i.leaseId));
    copy.payments = copy.payments.filter((p) => p.tenantId === session.tenantId);
    copy.deposits = copy.deposits.filter((d) => leaseIds.has(d.leaseId));
    copy.notices = copy.notices.filter((n) => n.tenantId === session.tenantId);
    copy.units = copy.units.filter((u) => copy.leases.some((l) => l.unitId === u.id));
    copy.properties = copy.properties.filter((p) => copy.units.some((u) => u.propertyId === p.id));
    copy.expenses = [];
    copy.audit = [];
    copy.members = [];
    copy.requests = [];
    copy.moveOuts = [];
    copy.snapshots = [];
  }
  if (['Accountant', 'Assistant', 'Co-owner'].includes(session.role)) {
    const grant = s.members.find(
      (m) => m.accountId === session.accountId && m.role === session.role && m.status === 'Active',
    );
    const ids = new Set(grant?.properties ?? []);
    copy.properties = copy.properties.filter((p) => ids.has(p.id));
    copy.units = copy.units.filter((u) => ids.has(u.propertyId));
    copy.leases = copy.leases.filter((l) => copy.units.some((u) => u.id === l.unitId));
    copy.invoices = copy.invoices.filter((i) => copy.leases.some((l) => l.id === i.leaseId));
    copy.payments = copy.payments.filter((p) => ids.has(p.propertyId));
    copy.expenses = copy.expenses.filter((e) => ids.has(e.propertyId));
    copy.tenants =
      session.role === 'Co-owner'
        ? []
        : copy.tenants.filter(
            (t) =>
              copy.leases.some((l) => l.tenantId === t.id) ||
              !s.leases.some((l) => l.tenantId === t.id),
          );
    copy.members = [];
    copy.audit = session.role === 'Accountant' ? copy.audit : [];
    copy.requests = session.role === 'Co-owner' ? [] : copy.requests;
    copy.notices =
      session.role === 'Co-owner'
        ? []
        : copy.notices.filter((n) => copy.tenants.some((t) => t.id === n.tenantId));
    copy.deposits =
      session.role === 'Accountant'
        ? copy.deposits.filter((d) => copy.leases.some((l) => l.id === d.leaseId))
        : [];
    copy.moveOuts =
      session.role === 'Assistant'
        ? copy.moveOuts.filter((m) => copy.leases.some((l) => l.id === m.leaseId))
        : [];
    copy.snapshots = copy.snapshots.filter((x) => ids.has(x.propertyId));
    if (session.role === 'Assistant') {
      copy.payments = [];
      copy.invoices = [];
    }
  }
  return copy;
}
