'use client';
import { foundationClient } from './foundation-client';

export interface SmsConfig {
  id: string;
  accountId: string;
  providerDriver: string;
  senderId: string | null;
  apiEndpoint: string | null;
  testAllowlist: string[];
  isActive: boolean;
  automaticRemindersEnabled?: boolean;
  lastReminderRunAt?: string | null;
  updatedAt?: string;
}

export interface ConnectedNotification {
  id: string;
  channel: string;
  eventType: string;
  recipientEmail?: string;
  recipientPhone: string;
  messageBody: string;
  status: string;
  suppressReason: string | null;
  tenantId: string | null;
  tenantName?: string | null;
  invoiceId: string | null;
  invoiceNumber?: string | null;
  scheduledAt: string;
  createdAt: string;
}

export const notificationsClient = {
  async getConfig(accountId: string) {
    return foundationClient.request<SmsConfig>(`/accounts/${accountId}/notifications/config`);
  },

  async updateConfig(
    accountId: string,
    payload: {
      providerDriver: string;
      senderId?: string | null;
      apiEndpoint?: string | null;
      apiKey?: string;
      testAllowlist: string[];
      isActive: boolean;
    },
  ) {
    return foundationClient.request<SmsConfig>(`/accounts/${accountId}/notifications/config`, {
      method: 'PUT',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify(payload),
    });
  },

  async list(accountId: string, status?: string) {
    const q = status ? `?status=${encodeURIComponent(status)}` : '';
    const res = await foundationClient.request<{ items: ConnectedNotification[] }>(
      `/accounts/${accountId}/notifications${q}`,
    );
    return res.items ?? [];
  },

  async sendManual(
    accountId: string,
    payload: { recipientPhone: string; messageBody: string; tenantId?: string; leaseId?: string; invoiceId?: string },
  ) {
    return foundationClient.request<ConnectedNotification>(
      `/accounts/${accountId}/notifications/manual`,
      {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify(payload),
      },
    );
  },

  async evaluateReminders(accountId: string, asOfDate?: string) {
    return foundationClient.request<{ generated: number; suppressed: number; sent: number; failed: number }>(
      `/accounts/${accountId}/notifications/evaluate-reminders`,
      {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify(asOfDate ? { asOfDate } : {}),
      },
    );
  },

  async retry(accountId: string, id: string, reason = 'Manual retry from workspace') {
    return foundationClient.request(`/accounts/${accountId}/notifications/${id}/retry`, {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({ reason }),
    });
  },
};
