'use client';

import { foundationClient } from './foundation-client';

export type RentTask = {
  id: string; leaseId: string; tenantId: string; invoiceNumber: string;
  tenantName: string; buildingName: string; unitName: string;
  amount: string; currency: string; dueOn: string; daysLate: number;
  canRemind: boolean; canPay: boolean;
};

export type EndingLease = {
  id: string; tenantName: string; buildingName: string; unitName: string;
  endsOn: string; canRenew: boolean;
};

export type TaskPage<T> = { rows: T[]; more: boolean };
export type TaskList = 'overdue' | 'dueSoon' | 'ending';
export type DashboardTasksData = {
  setup: { buildingId: string | null; unitAdded: boolean; tenantAdded: boolean; leaseId: string | null; paymentAdded: boolean };
  approvals: { expenses: number; invoices: number };
  failedMessages: number;
  overdue: TaskPage<RentTask>;
  dueSoon: TaskPage<RentTask>;
  ending: TaskPage<EndingLease>;
};

const endpoint = (accountId: string) => `/accounts/${accountId}/reports/dashboard/tasks`;

export const dashboardTasksClient = {
  read: (accountId: string) => foundationClient.request<DashboardTasksData>(endpoint(accountId)),
  list: <K extends TaskList>(accountId: string, list: K, offset: number) =>
    foundationClient.request<Pick<DashboardTasksData, K>>(endpoint(accountId) + `?list=${list}&offset=${offset}`),
};
