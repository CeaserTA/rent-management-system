'use client';
import { foundationClient } from './foundation-client';
import { formatMoney } from './display';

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
      amount: string;
      receivedAt: string;
      reference?: string;
      notes?: string;
      confirmed: true;
    },
  ) {
    return foundationClient.request<ConnectedPayment | { payment: ConnectedPayment }>(
      `/accounts/${accountId}/payments/cash`,
      {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify(payload),
      },
    );
  },

  async applyCredit(accountId: string, leaseId: string) {
    return foundationClient.request(`/accounts/${accountId}/payments/apply-credit`, {
      method: 'POST',
      body: JSON.stringify({ leaseId }),
    });
  },

  async reversePayment(
    accountId: string,
    payload: { paymentId: string; reason: string; expectedVersion: number; confirmed: true },
  ) {
    return foundationClient.request(`/accounts/${accountId}/payments/reverse`, {
      method: 'POST',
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
    payload: { checkType: string; status: 'passed' | 'waived'; notes?: string },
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
      actualVacatingOn: string;
      residualDebtDisposition: 'none' | 'carry_as_debt' | 'write_off';
      reason: string;
      confirmed: true;
    },
  ) {
    return foundationClient.request(`/accounts/${accountId}/move-outs/leases/${leaseId}/complete`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
