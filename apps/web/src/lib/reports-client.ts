'use client';
import { foundationClient } from './foundation-client';

export interface ConnectedExpense {
  id: string;
  propertyId: string;
  propertyName?: string;
  currency: string;
  amount: number;
  expenseDate: string;
  category: string;
  taxDeductible: boolean;
  vendorName: string;
  description: string;
  status: 'pending_approval' | 'authorized' | 'rejected' | 'reversed';
  decisionReason: string | null;
  version: number;
}

export interface DashboardReport {
  periodStart: string;
  periodEnd: string;
  portfolio: {
    propertiesCount: number;
    totalUnits: number;
    occupiedUnits: number;
    reservedUnits: number;
    vacantUnits: number;
    occupancyRatePercent: number;
  };
  financialByCurrency: Array<{
    currency: string;
    totalInvoiced: number;
    cashReceived: number;
    totalAllocated: number;
    outstandingBalance: number;
    unappliedOrdinaryCredit: number;
    designatedAdvanceRent: number;
    securityDepositsHeld: number;
    recordedExpenses: number;
    authorizedExpenses: number;
    collectedLessAuthorizedExpenses: number;
  }>;
  overdueSummary: {
    overdueInvoicesCount: number;
    totalsByCurrency: Record<string, number>;
  };
  upcomingLeaseExpiries: Array<{
    leaseId: string;
    propertyName: string;
    unitName: string;
    tenantName: string;
    endExclusive: string;
    hasRenewal: boolean;
  }>;
}

export interface RentalSummary {
  byCurrency: DashboardReport['financialByCurrency'];
  byProperty: Array<DashboardReport['financialByCurrency'][number] & { propertyId: string; propertyName: string }>;
}

export interface OwnershipShareReport {
  periodStart: string;
  periodEnd: string;
  disclaimer: string;
  breakdowns: Array<{
    propertyId: string;
    propertyName: string;
    currency: string;
    ownershipMode: 'sole' | 'joint';
    effectiveFrom: string;
    sourceAllocatedIncome: number;
    sourceAuthorizedExpenses: number;
    sourceCollectedLessAuthorizedExpenses: number;
    reconciled: boolean;
    partyShares: Array<{
      partyId: string;
      partyName: string;
      percentage: number;
      attributedIncome: number;
      attributedAuthorizedExpenses: number;
      attributedNetMeasure: number;
    }>;
  }>;
}

export interface TaxSummaryReport {
  periodStart: string;
  periodEnd: string;
  disclaimer: string;
  byProperty: Array<{
    propertyId: string;
    propertyName: string;
    currency: string;
    grossRecognizedRentalIncome: number;
    excludedSecurityDepositsHeld: number;
    excludedUnappliedCredit: number;
    deductibleAuthorizedExpenses: number;
    nonDeductibleAuthorizedExpenses: number;
    netRentalIncomeBeforeTax: number;
  }>;
}

export interface IssuedReportItem {
  id: string;
  reportType: string;
  periodStart: string;
  periodEnd: string;
  currency: string;
  revisionNumber: number;
  revisionOfId: string | null;
  snapshotSha256: string;
  issuedAt: string;
}

function buildQuery(params: Record<string, string | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v) sp.set(k, v);
  }
  const s = sp.toString();
  return s ? '?' + s : '';
}

export const reportsClient = {
  rentalSummary: (accountId: string, periodStart: string, periodEnd: string) =>
    foundationClient.request<RentalSummary>(`/accounts/${accountId}/reports/rental-summary${buildQuery({ periodStart, periodEnd })}`),
  async listExpenses(accountId: string, filters: { propertyId?: string; status?: string } = {}) {
    const res = await foundationClient.request<{ items: ConnectedExpense[] }>(
      `/accounts/${accountId}/expenses${buildQuery(filters)}`,
    );
    return res.items ?? [];
  },

  async createExpense(
    accountId: string,
    payload: {
      propertyId: string;
      amount: number;
      expenseDate: string;
      category: string;
      taxDeductible: boolean;
      vendorName?: string;
      description: string;
      confirmed: boolean;
    },
  ) {
    return foundationClient.request<ConnectedExpense>(`/accounts/${accountId}/expenses`, {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify(payload),
    });
  },

  async decideExpense(
    accountId: string,
    expenseId: string,
    payload: { decision: 'authorize' | 'reject'; reason: string; expectedVersion: number },
  ) {
    return foundationClient.request<ConnectedExpense>(
      `/accounts/${accountId}/expenses/${expenseId}/decision`,
      {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify(payload),
      },
    );
  },

  async reverseExpense(
    accountId: string,
    expenseId: string,
    payload: { reason: string; expectedVersion: number; confirmed: true },
  ) {
    return foundationClient.request<ConnectedExpense>(
      `/accounts/${accountId}/expenses/${expenseId}/reverse`,
      {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify(payload),
      },
    );
  },

  async dashboard(accountId: string, periodStart?: string, periodEnd?: string, propertyId?: string) {
    return foundationClient.request<DashboardReport>(
      `/accounts/${accountId}/reports/dashboard${buildQuery({ periodStart, periodEnd, propertyId })}`,
    );
  },

  async ownershipShares(accountId: string, periodStart?: string, periodEnd?: string, propertyId?: string) {
    return foundationClient.request<OwnershipShareReport>(
      `/accounts/${accountId}/reports/ownership-shares${buildQuery({ periodStart, periodEnd, propertyId })}`,
    );
  },

  async taxSummary(accountId: string, periodStart?: string, periodEnd?: string, propertyId?: string) {
    return foundationClient.request<TaxSummaryReport>(
      `/accounts/${accountId}/reports/tax-summary${buildQuery({ periodStart, periodEnd, propertyId })}`,
    );
  },

  async listIssued(accountId: string) {
    const res = await foundationClient.request<{ items: IssuedReportItem[] }>(
      `/accounts/${accountId}/reports/issued`,
    );
    return res.items ?? [];
  },

  async issueReport(
    accountId: string,
    payload: {
      reportType: 'monthly_landlord_summary' | 'ownership_share_summary' | 'tax_summary' | 'property_performance';
      periodStart: string;
      periodEnd: string;
      propertyId?: string | null;
      revisionOfId?: string | null;
      supersedesReason?: string | null;
    },
  ) {
    return foundationClient.request<IssuedReportItem>(`/accounts/${accountId}/reports/issued`, {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify(payload),
    });
  },

  async exportFile(
    accountId: string,
    reportType: string,
    format: 'csv' | 'pdf',
    periodStart?: string,
    periodEnd?: string,
    propertyId?: string,
  ) {
    const q = buildQuery({ reportType, format, periodStart, periodEnd, propertyId });
    return foundationClient.downloadAuthorized(
      `/accounts/${accountId}/reports/export${q}`,
      `${reportType}.${format}`,
    );
  },
};
