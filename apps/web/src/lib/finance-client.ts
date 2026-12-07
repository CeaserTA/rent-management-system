'use client';
import { foundationClient } from './foundation-client';
import { formatDate, formatMoney } from './display';
import type { PaymentMethod } from './payment-methods';

export type PaymentLease = {
  id: string; tenantName: string; propertyName: string; unitName: string; currency: string; startOn: string;
};

export type PaymentOptions = { canRecord: boolean; leases: PaymentLease[]; filterLeases: PaymentLease[] };

export function paymentLeaseLabels(leases: PaymentLease[]) {
  const labels = leases.map(({ tenantName, propertyName, unitName }) => `${tenantName} · ${propertyName} · ${unitName}`);
  const counts = new Map<string, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  return leases.map(({ id, startOn }, index) => ({
    id, label: counts.get(labels[index]) === 1 ? labels[index] : `${labels[index]} · from ${formatDate(startOn)}`,
  }));
}

type PaymentInvoice = { id: string; invoiceNumber: string; dueOn: string; balanceDue: string };
export type PaymentInvoiceOutcome = PaymentInvoice & { paymentState: string };

export type PaymentContext = {
  today: string;
  currency: string;
  totalDue: string;
  creditAvailable: string;
  oldestInvoice: PaymentInvoice | null;
  invoice: PaymentInvoiceOutcome | null;
};

type RecordedPayment = {
  payment: { receiptNumber: string; amount: string; currency: string; method: PaymentMethod };
  tenantName?: string;
  invoice?: PaymentInvoiceOutcome | null;
  firstAllocatedInvoice?: PaymentInvoiceOutcome | null;
};

export interface ConnectedPayment {
  id: string;
  leaseId: string;
  tenantId: string;
  propertyId: string;
  tenantName?: string;
  propertyName?: string;
  unitName?: string;
  amountReceived: string | number;
  currency: string;
  receivedAt: string;
  method: string;
  purpose?: string;
  reference?: string | null;
  receiptNumber: string;
  state: string;
  notes?: string;
  netAllocated?: string;
  allocationsSummary?: string;
  version?: number;
}

export interface PaymentFilterParams {
  leaseId?: string;
  propertyId?: string;
  state?: string;
  from?: string;
  to?: string;
}

export interface DepositSummaryResponse {
  summary: {
    id?: string;
    depositAccountId?: string;
    leaseId: string;
    currency: string;
    initialExpectedAmount: string;
    netReceived: string;
    netDeducted: string;
    netRefunded: string;
    netTransferredIn?: string;
    netTransferredOut?: string;
    heldBalance: string;
    expectedOutstanding?: string;
  };
  entries: Array<{
    id: string;
    type: string;
    amount: string;
    direction: number;
    effectiveAt: string;
    reference?: string | null;
    reason?: string;
  }>;
}

export function formatDepositSummaryRows(
  summary: DepositSummaryResponse['summary'],
): [string, string][] {
  const fmt = (value?: string) => formatMoney(value ?? '0', summary.currency);
  const rows: [string, string][] = [
    ['Expected deposit', fmt(summary.initialExpectedAmount)],
    ['Total received', fmt(summary.netReceived)],
    ['Deductions', fmt(summary.netDeducted)],
    ['Refunds', fmt(summary.netRefunded)],
  ];
  if (Number(summary.netTransferredIn ?? 0) > 0) {
    rows.push(['Transferred in', fmt(summary.netTransferredIn)]);
  }
  if (Number(summary.netTransferredOut ?? 0) > 0) {
    rows.push(['Transferred out', fmt(summary.netTransferredOut)]);
  }
  rows.push(['Held balance', fmt(summary.heldBalance)]);
  rows.push(['Expected outstanding', fmt(summary.expectedOutstanding)]);
  return rows;
}

function buildPaymentQuery(filters: Record<string, string | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) {
    if (v) sp.set(k, v);
  }
  const s = sp.toString();
  return s ? '?' + s : '';
}

export const financeClient = {
  recordOptions: (accountId: string) =>
    foundationClient.request<PaymentOptions>(`/accounts/${accountId}/payments/record-options`),

  recordContext: (accountId: string, leaseId: string, invoiceId?: string) =>
    foundationClient.request<PaymentContext>(
      `/accounts/${accountId}/payments/record-context/${leaseId}` + buildPaymentQuery({ invoiceId }),
    ),

  async listPayments(accountId: string, filters: PaymentFilterParams = {}) {
    const q = buildPaymentQuery({
      leaseId: filters.leaseId,
      propertyId: filters.propertyId,
      state: filters.state,
      from: filters.from,
      to: filters.to,
    });
    const res = await foundationClient.request<{ items?: ConnectedPayment[] } | ConnectedPayment[]>(
      `/accounts/${accountId}/payments${q}`,
    );
    return Array.isArray(res) ? res : (res.items ?? []);
  },

  async downloadReceiptPdf(accountId: string, paymentId: string, receiptNumber: string) {
    return foundationClient.downloadAuthorized(
      `/accounts/${accountId}/payments/${paymentId}/receipt/pdf`,
      `${receiptNumber}.pdf`,
    );
  },

  async exportRegister(
    accountId: string,
    format: 'csv' | 'pdf',
    filters: PaymentFilterParams = {},
  ) {
    const q = buildPaymentQuery({
      format,
      leaseId: filters.leaseId,
      propertyId: filters.propertyId,
      state: filters.state,
      from: filters.from,
      to: filters.to,
    });
    return foundationClient.downloadAuthorized(
      `/accounts/${accountId}/payments/export${q}`,
      `payment_register.${format}`,
    );
  },

  async recordCash(
    accountId: string,
    payload: {
      leaseId: string;
      invoiceId?: string;
      amount: string;
      receivedAt: string;
      method?: PaymentMethod;
      reference?: string;
      notes?: string;
      confirmed: true;
    },
    key = crypto.randomUUID(),
  ) {
    return foundationClient.request<RecordedPayment | ConnectedPayment>(
      `/accounts/${accountId}/payments/cash`,
      {
        method: 'POST',
        headers: { 'Idempotency-Key': key },
        body: JSON.stringify(payload),
      },
    );
  },

  async applyCredit(accountId: string, leaseId: string) {
    return foundationClient.request<{ appliedAllocations: { invoiceId: string; lineId: string; amount: string }[] }>(`/accounts/${accountId}/payments/apply-credit`, {
      method: 'POST',
      body: JSON.stringify({ leaseId }),
    });
  },

  async reversePayment(
    accountId: string,
    payload: { paymentId: string; reason: string; confirmed: true },
  ) {
    return foundationClient.request<{
      status: 'applied' | 'pending_approval';
      paymentId?: string;
      requestId?: string;
    }>(`/accounts/${accountId}/payments/reverse`, {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify(payload),
    });
  },

  async depositSummary(accountId: string, leaseId: string) {
    return foundationClient.request<DepositSummaryResponse>(
      `/accounts/${accountId}/deposits/leases/${leaseId}`,
    );
  },

  async recordDepositEntry(
    accountId: string,
    payload: {
      leaseId: string;
      type: 'receipt' | 'deduction' | 'refund';
      amount: string;
      receiptMethod?: 'cash';
      reference?: string;
      reason?: string;
      moveOutId?: string;
      confirmed: true;
    },
  ) {
    return foundationClient.request(`/accounts/${accountId}/deposits/entries`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async reviewMoveOutCheck(
    accountId: string,
    leaseId: string,
    payload: {
      checkCode:
        | 'final_rent'
        | 'credit'
        | 'advance'
        | 'deposit'
        | 'authorization'
        | 'remaining_debt'
        | 'availability';
      state: 'reviewed' | 'pending' | 'blocked';
      notes?: string;
      confirmed: true;
    },
  ) {
    return foundationClient.request(`/accounts/${accountId}/move-outs/leases/${leaseId}/checks`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async completeMoveOut(
    accountId: string,
    leaseId: string,
    payload: {
      outcome: string;
      notes?: string;
      residualDebtDisposition: 'none' | 'written_off' | 'waived' | 'settled' | 'carried_over';
      confirmed: true;
    },
  ) {
    return foundationClient.request(`/accounts/${accountId}/move-outs/leases/${leaseId}/complete`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
