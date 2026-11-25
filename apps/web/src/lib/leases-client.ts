'use client';
import { foundationClient, ApiFailure } from './foundation-client';
export type LeaseTerms = {
  id?: string;
  versionNumber?: number;
  sourceKind?: string;
  effectiveFrom?: string;
  originalAnchor?: string;
  billingCycle: string;
  rent: string;
  deposit: string;
  currency?: string;
  dueDay: number | null;
  dueOffset: number | null;
  graceDays: number;
  feeEnabled: boolean;
  feeType: string | null;
  feeValue: string;
  prorationRule: string;
  advancePeriods: number;
  reason?: string;
};
export type Lease = {
  id: string;
  tenantId: string;
  unitId: string;
  propertyId: string;
  currency: string;
  startOn: string;
  endExclusive: string | null;
  state: string;
  storedState: string;
  previousLeaseId: string | null;
  currentTermsId: string;
  baseTermsId: string | null;
  version: number;
  propertyName: string;
  timezone: string;
  unitName: string;
  tenantName: string;
  today: string;
};
export type LeaseDetail = Lease & {
  terms: LeaseTerms;
  termsVersions: (LeaseTerms & { id: string })[];
  events: { id: string; type: string; occurredAt: string; reason?: string }[];
  permissions: { manage: boolean; activate: boolean; documents: boolean; moveout: boolean };
  activationReady: boolean;
  conversionReservations: { id: string; version: number; startOn: string; endExclusive: string }[];
  deposit: {
    accountId: string | null;
    expectedAmount: string | null;
    initialExpectedAmount: string | null;
    currency: string;
    heldAmount: null;
    outstandingAmount: null;
    receiptsImplemented: false;
  };
};
export type LeaseInput = {
  tenantId: string;
  unitId: string;
  startOn: string;
  endExclusive: string | null;
  terms: LeaseTerms;
  reason: string;
};
export type LeaseFile = {
  id: string;
  filename: string;
  scanState: string;
  version: number;
  attachmentId: string | null;
};
export type MoveOut = {
  id: string;
  noticeOn: string;
  intendedVacatingOn: string;
  actualVacatingOn: string | null;
  inspectionState: string;
  keysReturned: boolean;
  notes: string;
  state: string;
  version: number;
  checks: { code: string; state: string; notes: string }[];
  completionAvailable: false;
};
export type LeaseOptions = {
  units: {
    id: string;
    propertyId: string;
    name: string;
    propertyName: string;
    currency: string;
    timezone: string;
    baseRent: string;
    defaultDeposit: string;
  }[];
  tenants: { id: string; fullName: string }[];
};
export type Schedule = {
  items: {
    index: number;
    startOn: string;
    endExclusive: string;
    dueOn: string;
    issueOn: string;
    graceEndOn: string;
    amount: string;
    currency: string;
    partial: boolean;
    prorationRule: string;
  }[];
  nextIndex: number | null;
  previewOnly: true;
  invoicesPosted: false;
};
const keys = new Map<string, string>();
async function command<T>(path: string, body: unknown, version?: number): Promise<T> {
  const fingerprint = JSON.stringify({ path, body, version });
  let key = keys.get(fingerprint);
  if (!key) {
    key = crypto.randomUUID();
    if (keys.size > 64) keys.clear();
    keys.set(fingerprint, key);
  }
  try {
    const result = await foundationClient.request<T>(path, {
      method: 'POST',
      headers: {
        'Idempotency-Key': key,
        ...(version === undefined ? {} : { 'If-Match': String(version) }),
      },
      body: JSON.stringify(body),
    });
    keys.delete(fingerprint);
    return result;
  } catch (e) {
    if (e instanceof ApiFailure && e.status >= 400 && e.status < 500) keys.delete(fingerprint);
    throw e;
  }
}
const root = (a: string) => '/accounts/' + a + '/leases';
export const leasesClient = {
  capabilities: (a: string) =>
    foundationClient.request<{ readLeases: boolean; createLease: boolean }>(
      root(a) + '/capabilities',
    ),
  async list(a: string, filters: Record<string, string> = {}) {
    const items: Lease[] = [];
    let after: string | null = null;
    do {
      const q = new URLSearchParams(Object.entries(filters).filter(([, v]) => v));
      if (after) q.set('after', after);
      const page = await foundationClient.request<{ items: Lease[]; nextAfter: string | null }>(
        root(a) + '?' + q,
      );
      items.push(...page.items);
      if (after && page.nextAfter === after) throw Error('Lease pagination did not advance.');
      after = page.nextAfter;
    } while (after);
    return items.sort((a, b) => b.startOn.localeCompare(a.startOn) || a.id.localeCompare(b.id));
  },
  async options(a: string) {
    const result: LeaseOptions = { units: [], tenants: [] };
    let unit: string | null = null,
      tenant: string | null = null,
      doneU = false,
      doneT = false;
    do {
      const q = new URLSearchParams();
      if (unit) q.set('afterUnit', unit);
      if (tenant) q.set('afterTenant', tenant);
      const page = await foundationClient.request<
        LeaseOptions & { nextUnit: string | null; nextTenant: string | null }
      >(root(a) + '/options?' + q);
      if (!doneU) result.units.push(...page.units);
      if (!doneT) result.tenants.push(...page.tenants);
      if (!doneU) {
        if (unit && page.nextUnit === unit) throw Error('Unit options did not advance.');
        unit = page.nextUnit;
        doneU = !unit;
      }
      if (!doneT) {
        if (tenant && page.nextTenant === tenant) throw Error('Tenant options did not advance.');
        tenant = page.nextTenant;
        doneT = !tenant;
      }
    } while (!doneU || !doneT);
    return result;
  },
  detail: (a: string, id: string) => foundationClient.request<LeaseDetail>(root(a) + '/' + id),
  create: (a: string, input: LeaseInput) =>
    command<{ id: string; version: number }>(root(a), input),
  edit: (a: string, l: Lease, input: Omit<LeaseInput, 'tenantId' | 'unitId'>) =>
    command(root(a) + '/' + l.id, input, l.version),
  activate: (a: string, l: Lease, reason: string, reservation?: { id: string; version: number }) =>
    command(
      root(a) + '/' + l.id + '/activate',
      {
        reason,
        confirmed: true,
        ...(reservation
          ? { reservationId: reservation.id, reservationVersion: reservation.version }
          : {}),
      },
      l.version,
    ),
  cancel: (a: string, l: Lease, reason: string) =>
    command(root(a) + '/' + l.id + '/cancel', { reason, confirmed: true }, l.version),
  amend: (a: string, l: Lease, terms: LeaseTerms, effectiveFrom: string, reason: string) =>
    command(
      root(a) + '/' + l.id + '/amendments',
      { terms, effectiveFrom, reason, confirmed: true },
      l.version,
    ),
  renew: (a: string, l: Lease, input: Omit<LeaseInput, 'tenantId' | 'unitId'>) =>
    command<{ id: string }>(
      root(a) + '/' + l.id + '/renewals',
      { ...input, confirmed: true },
      l.version,
    ),
  preview: (a: string, id: string, afterIndex = 0) =>
    foundationClient.request<Schedule>(root(a) + '/' + id + '/schedule-preview', {
      method: 'POST',
      body: JSON.stringify({ count: 12, afterIndex }),
    }),
  files: (a: string, id: string) =>
    foundationClient.request<LeaseFile[]>(root(a) + '/' + id + '/documents'),
  attach: (a: string, l: Lease, fileId: string) =>
    command(root(a) + '/' + l.id + '/documents', { fileId }, l.version),
  moveout: (a: string, id: string) =>
    foundationClient.request<MoveOut | null>(root(a) + '/' + id + '/move-out'),
  saveMoveout: (a: string, l: Lease, input: unknown) =>
    command(root(a) + '/' + l.id + '/move-out', input, l.version),
};
