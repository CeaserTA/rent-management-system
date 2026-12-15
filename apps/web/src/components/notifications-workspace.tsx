'use client';
import { useEffect, useMemo, useState } from 'react';
import {
  notificationsClient,
  type ConnectedNotification,
  type SmsConfig,
} from '@/lib/notifications-client';
import { formatDateTime, formatEnumLabel, formatNotificationEvent, formatSmsOutcome } from '@/lib/display';
import { Button, Field, Input, Select } from './ui';

type StatusFilter = 'all' | 'sent' | 'failed';
const PAGE_SIZE = 10;

export function NotificationsWorkspace({
  accountId,
  accountName,
  tenantView = false,
  role = 'landlord',
}: {
  accountId: string;
  accountName?: string;
  tenantView?: boolean;
  role?: string;
}) {
  const [config, setConfig] = useState<SmsConfig | null>(null);
  const [driver, setDriver] = useState<'smtp' | 'disabled'>('smtp');
  const [senderId, setSenderId] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [items, setItems] = useState<ConnectedNotification[]>([]);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [body, setBody] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function load() {
    setError('');
    try {
      const list = await notificationsClient.list(accountId);
      setItems(list);
      if (!tenantView && role !== 'coowner') {
        try {
          const cfg = await notificationsClient.getConfig(accountId);
          setConfig(cfg);
          setDriver(cfg.providerDriver === 'disabled' ? 'disabled' : 'smtp');
          setSenderId(cfg.senderId ?? '');
          setIsActive(cfg.isActive);
        } catch {
          // Staff without config rights can still read notifications
        }
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, [accountId, tenantView]);

  async function saveConfig() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const updated = await notificationsClient.updateConfig(accountId, {
        providerDriver: driver,
        senderId: senderId.trim() || null,
        apiEndpoint: config?.apiEndpoint ?? null,
        testAllowlist: [],
        isActive,
      });
      setConfig({
        ...updated,
        automaticRemindersEnabled: Boolean(updated.isActive && updated.providerDriver !== 'disabled'),
        lastReminderRunAt: config?.lastReminderRunAt ?? null,
      });
      setMessage('Email notification settings saved.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function sendManual() {
    if (!recipientEmail.trim() || !body.trim()) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await notificationsClient.sendManual(accountId, {
        recipientPhone: recipientEmail.trim(),
        messageBody: body.trim(),
      });
      const feedback = formatSmsOutcome(
        result.status,
        result.tenantName || result.recipientEmail || recipientEmail.trim(),
        result.suppressReason,
      );
      if (feedback.outcome === 'warning') setError(feedback.message);
      else setMessage(feedback.message);
      setBody('');
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function evaluateReminders() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const res = await notificationsClient.evaluateReminders(accountId);
      setMessage(
        res.generated === 0
          ? 'No rent reminders are due right now.'
          : `Due reminders checked: ${res.sent} sent, ${res.suppressed} skipped, ${res.failed} failed.`,
      );
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function retryNotification(id: string) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const existing = items.find((item) => item.id === id);
      const res = (await notificationsClient.retry(accountId, id)) as Partial<ConnectedNotification> | null;
      const recipient = existing?.tenantName || existing?.recipientEmail || existing?.recipientPhone || 'recipient';
      const feedback = formatSmsOutcome(res?.status ?? 'queued', recipient, res?.suppressReason);
      if (feedback.outcome === 'warning') setError(feedback.message);
      else setMessage(feedback.message);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const filteredItems = useMemo(() => {
    if (statusFilter === 'sent') {
      return items.filter((n) => n.status === 'sent' || n.status === 'delivered');
    }
    if (statusFilter === 'failed') {
      return items.filter((n) => n.status === 'failed' || n.status === 'suppressed');
    }
    return items;
  }, [items, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredItems.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const rangeStart = filteredItems.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(filteredItems.length, safePage * PAGE_SIZE);

  if (role === 'coowner') return null;

  const autoOn = Boolean(
    config && (config.automaticRemindersEnabled ?? (config.isActive && config.providerDriver !== 'disabled')),
  );
  const canSend = Boolean(!busy && recipientEmail.trim() && body.trim());
  const sendHint = !recipientEmail.trim()
    ? 'Enter a recipient email address.'
    : !body.trim()
      ? 'Write a message to send.'
      : 'Ready to send.';

  return (
    <div className="notif-page">
      <header className="notif-header">
        <div className="notif-header-copy">
          <h1>{tenantView ? 'Your notifications' : 'Notifications'}</h1>
          <p className="notif-subtitle">
            {tenantView
              ? 'Payment receipts and rent reminders sent to your tenant profile.'
              : `${accountName ? `${accountName} — ` : ''}Review rent reminders, payment receipt notifications, and message delivery.`}
          </p>
        </div>

        {!tenantView && config && (
          <div className="notif-header-meta">
            <span className={`notif-status-pill ${autoOn ? 'is-on' : 'is-off'}`}>
              <span className="notif-dot" aria-hidden="true" />
              {autoOn ? 'Automatic reminders: On' : 'Automatic reminders: Off'}
            </span>
            <span className="notif-last-run">
              Last run: {config.lastReminderRunAt ? formatDateTime(config.lastReminderRunAt) : 'Not run yet'}
            </span>
            <Button variant="secondary" onClick={evaluateReminders} disabled={busy}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <polyline points="21 3 21 9 15 9" />
              </svg>
              Run due reminders now
            </Button>
          </div>
        )}
      </header>

      {error && (
        <div className="notif-banner is-error" role="alert">
          <div className="notif-banner-content">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <span>{error}</span>
          </div>
          <button type="button" className="notif-banner-close" aria-label="Dismiss error" onClick={() => setError('')}>
            ×
          </button>
        </div>
      )}

      {message && (
        <div className="notif-banner is-success" role="status">
          <div className="notif-banner-content">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <path d="m9 12 2 2 4-4" />
            </svg>
            <span>{message}</span>
          </div>
          <button type="button" className="notif-banner-close" aria-label="Dismiss message" onClick={() => setMessage('')}>
            ×
          </button>
        </div>
      )}

      {!tenantView && (
        <div className="notif-grid">
          {config && (
            <section className="notif-card" aria-label="Automation and email delivery">
              <div className="notif-card-head">
                <div>
                  <h2>Automation &amp; email delivery</h2>
                  <p className="notif-card-sub">Configure sender identity and scheduled rent reminders.</p>
                </div>
              </div>
              <div className="notif-card-body">
                <div className="notif-form-two">
                  <Field label="Email delivery">
                    <Select
                      value={driver}
                      onChange={(e) => setDriver(e.target.value === 'disabled' ? 'disabled' : 'smtp')}
                      disabled={busy}
                    >
                      <option value="smtp">Active</option>
                      <option value="disabled">Disabled</option>
                    </Select>
                  </Field>
                  <Field label="Automatic reminders">
                    <Select
                      value={isActive ? 'active' : 'inactive'}
                      onChange={(e) => setIsActive(e.target.value === 'active')}
                      disabled={busy}
                    >
                      <option value="active">Active</option>
                      <option value="inactive">Disabled</option>
                    </Select>
                  </Field>
                </div>
                <Field label="Sender name" hint="Shown as the From name in tenant inboxes.">
                  <Input
                    value={senderId}
                    onChange={(e) => setSenderId(e.target.value)}
                    placeholder="e.g. Ndaru Rentals"
                    disabled={busy}
                  />
                </Field>
              </div>
              <div className="notif-card-foot">
                <span className="notif-foot-note">Changes apply to all upcoming scheduled runs.</span>
                <Button onClick={saveConfig} disabled={busy}>
                  Save email settings
                </Button>
              </div>
            </section>
          )}

          <section className="notif-card" aria-label="Send manual notice">
            <div className="notif-card-head">
              <div>
                <h2>Send manual notice</h2>
                <p className="notif-card-sub">Dispatch an immediate email notice to a tenant.</p>
              </div>
            </div>
            <div className="notif-card-body">
              <div className="field">
                <label className="field-label" htmlFor="notif-recipient-email">
                  Recipient email
                </label>
                <div className="notif-input-icon">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                    <rect x="2" y="4" width="20" height="16" rx="2" />
                    <path d="m22 7-10 7L2 7" />
                  </svg>
                  <Input
                    id="notif-recipient-email"
                    type="email"
                    value={recipientEmail}
                    onChange={(e) => setRecipientEmail(e.target.value)}
                    placeholder="tenant@example.com"
                    disabled={busy}
                  />
                </div>
              </div>
              <Field label="Message">
                <textarea
                  className="notif-textarea"
                  rows={3}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Write a rent reminder or notice..."
                  disabled={busy}
                />
              </Field>
            </div>
            <div className="notif-card-foot">
              <span className="notif-foot-note">{sendHint}</span>
              <Button onClick={sendManual} disabled={!canSend}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="m22 2-7 20-4-9-9-4Z" />
                  <path d="M22 2 11 13" />
                </svg>
                Send email notice
              </Button>
            </div>
          </section>
        </div>
      )}

      <section className="notif-card notif-log-card" aria-label="Delivery log">
        <div className="notif-card-head">
          <div>
            <h2>Delivery log</h2>
            <p className="notif-card-sub">
              {tenantView
                ? 'Rent reminders and payment receipts sent to you.'
                : 'Recent automated reminders, payment receipts, and manual notices.'}
            </p>
          </div>
          <div className="notif-seg" role="group" aria-label="Filter delivery log by status">
            {(['all', 'sent', 'failed'] as StatusFilter[]).map((key) => (
              <button
                key={key}
                type="button"
                className={`notif-seg-btn ${statusFilter === key ? 'is-active' : ''}`}
                onClick={() => {
                  setStatusFilter(key);
                  setPage(1);
                }}
              >
                {key === 'all' ? 'All' : key === 'sent' ? 'Sent' : 'Failed'}
              </button>
            ))}
          </div>
        </div>

        <div className="notif-table-wrap">
          {pageItems.length === 0 ? (
            <div className="notif-empty">
              <strong>No messages found</strong>
              <p>
                {statusFilter === 'all'
                  ? tenantView
                    ? 'Rent reminders and payment receipts sent to you will appear here.'
                    : 'Rent reminders, payment receipts, and manual email notices will appear here once sent.'
                  : 'No messages match this status filter.'}
              </p>
            </div>
          ) : (
            <table className="notif-table">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Channel</th>
                  <th>Message</th>
                  <th>Sent at</th>
                  <th>Status</th>
                  <th className="notif-col-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((n) => {
                  const statusTone =
                    n.status === 'delivered' || n.status === 'sent'
                      ? 'is-sent'
                      : n.status === 'failed'
                        ? 'is-failed'
                        : n.status === 'suppressed'
                          ? 'is-skipped'
                          : 'is-queued';
                  const statusLabel = n.status === 'suppressed' ? 'Skipped' : formatEnumLabel(n.status);
                  const recipient = n.recipientEmail || n.recipientPhone;
                  return (
                    <tr key={n.id}>
                      <td>
                        <div className="notif-event-cell">
                          <strong>{formatNotificationEvent(n.eventType)}</strong>
                          <span>{recipient}</span>
                        </div>
                      </td>
                      <td>
                        <span className="notif-channel-pill">Email</span>
                      </td>
                      <td className="notif-msg-cell">{n.messageBody}</td>
                      <td className="notif-date-cell">{formatDateTime(n.createdAt || n.scheduledAt)}</td>
                      <td>
                        <span className={`notif-state-pill ${statusTone}`}>
                          <span className="notif-dot" aria-hidden="true" />
                          {statusLabel}
                        </span>
                      </td>
                      <td className="notif-col-right">
                        {!tenantView && n.status === 'failed' ? (
                          <button
                            type="button"
                            className="notif-retry-link"
                            onClick={() => retryNotification(n.id)}
                            disabled={busy}
                          >
                            Retry
                          </button>
                        ) : (
                          <span className="notif-action-muted" title={n.suppressReason ?? undefined}>
                            {n.suppressReason ? 'Skipped' : 'Recorded'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="notif-card-foot">
          <span className="notif-foot-note">
            Showing {rangeStart}–{rangeEnd} of {filteredItems.length}
          </span>
          <div className="notif-pager">
            <Button
              variant="secondary"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              ‹ Previous
            </Button>
            <Button
              variant="secondary"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next ›
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
