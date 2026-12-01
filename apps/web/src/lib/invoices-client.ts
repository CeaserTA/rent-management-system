'use client';
import { foundationClient, ApiFailure } from './foundation-client';
export type Invoice = {
  id: string;
  leaseId: string;
  tenantId: string;
  unitId: string;
  propertyId: string;
  invoiceNumber: string;
  currency: string;
  issueOn: string;
  scheduledIssueOn: string;
  dueOn: string;
  graceEndOn: string;
  documentState: string;
  paymentState: string;
  delinquency: string;
  version: number;
  periodStart: string;
  endExclusive: string;
  tenantName: string;
  unitName: string;
  propertyName: string;
  timezone: string;
  netCharges: string;
  amountPaid: string;
  balanceDue: string;
  rentDue: string;
  additionalCharges: string;
  lateFees: string;
};
export type InvoiceLine = {
  id: string;
  lineNumber: number;
  component: string;
  description: string;
  amount: string;
  netAmount: string;
  currency: string;
};
export type Correction = {
  id: string;
  kind: string;
  lineId: string | null;
  signedAmount: string | null;
  reason: string;
  expectedInvoiceVersion: number;
  requestedBy: string;
  requestedAt: string;
  state: string;
  approvedBy: string | null;
};
export type InvoiceDetail = Invoice & {
  lines: InvoiceLine[];
  adjustments: {
    id: string;
    lineId: string;
    signedAmount: string;
    postingDate: string;
    authorizationRequestId: string;
  }[];
  feeAssessment: {
    id: string;
    lineId: string;
    appliedOn: string;
    ruleType: string;
    ruleValue: string;
    unpaidRentBase: string;
    feeAmount: string;
  } | null;
  events: { id: string; type: string; occurredAt: string; reason?: string }[];
  requests: Correction[];
  paymentsImplemented: false;
  permissions: { manage: boolean; generate: boolean; correct: boolean; approve: boolean };
};
export type BillingRun = {
  id: string;
  leaseId: string;
  state: string;
  attempts: number;
  lastCompletedAt: string | null;
  nextRunAt: string;
  lastErrorCode: string | null;
};
export type Calculation = {
  calculatorVersion: string;
  leaseId: string;
  termsVersionId: string;
  originalAnchor: string;
  billingCycle: string;
  periodIndex: number;
  periodStart: string;
  endExclusive: string;
  fullEndExclusive: string;
  scheduledIssueOn: string;
  dueOn: string;
  graceEndOn: string;
  originalRent: string;
  rentAmount: string;
  currency: string;
  minorUnits: number;
  timezone: string;
  prorationRule: string;
  usedDays: number;
  fullDays: number;
  rounding: string;
  feeEnabled: boolean;
  feeType: string | null;
  feeValue: string;
};
const keys = new Map<string, string>();
async function command<T>(path: string, body: unknown, version?: number): Promise<T> {
  const fp = JSON.stringify({ path, body, version });
  let key = keys.get(fp);
  if (!key) {
    key = crypto.randomUUID();
    if (keys.size > 64) keys.clear();
    keys.set(fp, key);
  }
  try {
    const r = await foundationClient.request<T>(path, {
      method: 'POST',
      headers: {
        'Idempotency-Key': key,
        ...(version === undefined ? {} : { 'If-Match': String(version) }),
      },
      body: JSON.stringify(body),
    });
    keys.delete(fp);
    return r;
  } catch (e) {
    if (e instanceof ApiFailure && e.status >= 400 && e.status < 500) keys.delete(fp);
    throw e;
  }
}
const root = (a: string) => '/accounts/' + a;
export const invoicesClient = {
  capabilities: (a: string) =>
    foundationClient.request<{ readInvoices: boolean; runBilling: boolean; exportInvoices?: boolean }>(
      root(a) + '/invoices/capabilities',
    ),
  downloadPdf: (a: string, id: string, invoiceNumber: string) =>
    foundationClient.downloadAuthorized(
      root(a) + '/invoices/' + id + '/pdf',
      invoiceNumber + '.pdf',
    ),
  exportRegister: (a: string, format: 'csv' | 'pdf', filters: Record<string, string> = {}) => {
    const q = new URLSearchParams(
      Object.entries({ ...filters, format }).filter(([, v]) => Boolean(v)),
    );
    return foundationClient.downloadAuthorized(
      root(a) + '/invoices/export?' + q,
      'invoice_register.' + format,
    );
  },
  async list(a: string, filters: Record<string, string> = {}) {
    const rows: Invoice[] = [];
    let after: string | null = null;
    do {
      const q = new URLSearchParams(Object.entries(filters).filter(([, v]) => v));
      if (after) q.set('after', after);
      const p = await foundationClient.request<{ items: Invoice[]; nextAfter: string | null }>(
        root(a) + '/invoices?' + q,
      );
      rows.push(...p.items);
      if (after && p.nextAfter === after) throw Error('Invoice pagination did not advance.');
      after = p.nextAfter;
    } while (after);
    return rows.sort(
      (a, b) =>
        b.periodStart.localeCompare(a.periodStart) ||
        a.invoiceNumber.localeCompare(b.invoiceNumber),
    );
  },
  detail: (a: string, id: string) =>
    foundationClient.request<InvoiceDetail>(root(a) + '/invoices/' + id),
  calculation: (a: string, id: string) =>
    foundationClient.request<Calculation>(root(a) + '/invoices/' + id + '/calculation'),
  charge: (a: string, i: Invoice, description: string, amount: string) =>
    command(
      root(a) + '/invoices/' + i.id + '/charges',
      { description, amount, confirmed: true },
      i.version,
    ),
  correct: (
    a: string,
    i: Invoice,
    input: { kind: string; lineId: string | null; signedAmount: string | null; reason: string },
  ) =>
    command<{ id: string; state: string }>(
      root(a) + '/invoices/' + i.id + '/correction-requests',
      { ...input, confirmed: true },
      i.version,
    ),
  decide: (a: string, i: Invoice, request: Correction, decision: string, reason: string) =>
    command(
      root(a) + '/invoices/' + i.id + '/correction-requests/' + request.id + '/decision',
      { decision, reason, confirmed: true },
      i.version,
    ),
  run: (a: string, lease?: string, afterLease?: string) =>
    command<{
      results: { leaseId: string; created: number; fees: number; pending: boolean }[];
      limit: number;
      nextAfter: string | null;
    }>(root(a) + (lease ? '/leases/' + lease + '/billing' : '/billing/run'), {
      confirmed: true,
      ...(afterLease ? { afterLease } : {}),
    }),
  async runs(a: string) {
    const rows: BillingRun[] = [];
    let after: string | undefined;
    for (;;) {
      const p = await foundationClient.request<BillingRun[]>(
        root(a) + '/billing/runs' + (after ? '?after=' + after : ''),
      );
      rows.push(...p);
      if (p.length < 100) return rows;
      const next = p.at(-1)!.id;
      if (next === after) throw Error('Billing activity pagination did not advance.');
      after = next;
    }
  },
};
