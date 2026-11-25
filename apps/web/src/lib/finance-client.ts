'use client';
import { foundationClient } from './foundation-client';

export interface ConnectedPayment {
  id: string;
  leaseId: string;
  tenantId: string;
  propertyId: string;
  tenantName?: string;
  propertyName?: string;
  amountReceived: string | number;
  currency: string;
  receivedAt: string;
  method: string;
  receiptNumber: string;
  state: string;
  notes?: string;
  version?: number;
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
  const fmt = (value?: string) => `${summary.currency} ${Number(value ?? 0).toLocaleString()}`;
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

export const financeClient = {
  async listPayments(accountId: string) {
    const res = await foundationClient.request<{ items?: ConnectedPayment[] } | ConnectedPayment[]>(
      `/accounts/${accountId}/payments`,
    );
    return Array.isArray(res) ? res : (res.items ?? []);
  },

  async recordCash(
    accountId: string,
    payload: {
      leaseId: string;
      amount: string;
      receivedAt: string;
      notes?: string;
      confirmed: true;
    },
  ) {
    return foundationClient.request<ConnectedPayment>(`/accounts/${accountId}/payments/cash`, {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify(payload),
    });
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
