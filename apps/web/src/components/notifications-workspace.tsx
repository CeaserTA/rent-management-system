'use client';
import { useEffect, useState } from 'react';
import {
  notificationsClient,
  type ConnectedNotification,
  type SmsConfig,
} from '@/lib/notifications-client';
import { formatDateTime, formatEnumLabel, formatNotificationEvent, formatSmsOutcome } from '@/lib/display';
import { Alert, Badge, Button, Card, DataTable, DisabledActionHint, Field, Input, Select } from './ui';

export function NotificationsWorkspace({
  accountId,
  tenantView = false,
  role = 'landlord',
}: {
  accountId: string;
  tenantView?: boolean;
  role?: string;
}) {
  const [config, setConfig] = useState<SmsConfig | null>(null);
  const [driver, setDriver] = useState('mock');
  const [senderId, setSenderId] = useState('');
  const [endpoint, setEndpoint] = useState('');
  const [allowlistText, setAllowlistText] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [items, setItems] = useState<ConnectedNotification[]>([]);
  const [phone, setPhone] = useState('');
  const [body, setBody] = useState('');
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
          setDriver(cfg.providerDriver);
          setSenderId(cfg.senderId ?? '');
          setEndpoint(cfg.apiEndpoint ?? '');
          setAllowlistText((cfg.testAllowlist ?? []).join(', '));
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
      const allowlist = allowlistText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const updated = await notificationsClient.updateConfig(accountId, {
        providerDriver: driver,
        senderId: senderId || null,
        apiEndpoint: endpoint || null,
        testAllowlist: allowlist,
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
    if (!phone || !body) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await notificationsClient.sendManual(accountId, {
        recipientPhone: phone,
        messageBody: body,
      });
      const feedback = formatSmsOutcome(result.status, result.tenantName || phone, result.suppressReason);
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
      const recipient = existing?.tenantName || existing?.recipientPhone || 'recipient';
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

  if (role === 'coowner') return null;

  return (
    <Card
      title={tenantView ? 'Your notifications' : 'Notifications & reminders'}
      subtitle={
        tenantView
          ? 'Payment receipts and rent reminders sent to your tenant profile.'
          : 'Review rent reminders, payment receipt notifications and message delivery.'
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      {message && <Alert tone="success">{message}</Alert>}

      {!tenantView && config && (
        <>
          <div className="between" style={{ gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
            <div className="inline-actions" style={{ gap: 10 }}>
              <Badge
                tone={
                  (config.automaticRemindersEnabled ?? (config.isActive && config.providerDriver !== 'disabled'))
                    ? 'green'
                    : 'neutral'
                }
              >
                {(config.automaticRemindersEnabled ?? (config.isActive && config.providerDriver !== 'disabled'))
                  ? 'Automatic reminders: On'
                  : 'Automatic reminders: Off'}
              </Badge>
              <span className="muted" style={{ fontSize: 13 }}>
                Last run: {config.lastReminderRunAt ? formatDateTime(config.lastReminderRunAt) : 'Not run yet'}
              </span>
            </div>
          </div>
          {driver === 'test' && (
            <Alert>
              <strong>Test mode:</strong> Emails are only sent to addresses listed in{' '}
              <strong>Approved test emails</strong>. Emails to any other address are skipped so you
              can verify reminders without emailing tenants.
            </Alert>
          )}
          <div className="connected-upload">
          <Field label="Email delivery mode">
            <Select value={driver} onChange={(e) => setDriver(e.target.value)} disabled={busy}>
              <option value="smtp">Active (SMTP email — free)</option>
              <option value="test">Test mode (approved emails only)</option>
              <option value="disabled">Disabled</option>
            </Select>
          </Field>
          <Field label="Sender name">
            <Input
              value={senderId}
              onChange={(e) => setSenderId(e.target.value)}
              placeholder="e.g. Ndaru Rentals"
              disabled={busy}
            />
          </Field>
          <Field label="Approved test emails" hint="Only used in Test mode. Separate emails with commas.">
            <Input
              value={allowlistText}
              onChange={(e) => setAllowlistText(e.target.value)}
              placeholder="test@ndaruluxurysuites.com"
              disabled={busy}
            />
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
          <Button onClick={saveConfig} disabled={busy}>
            Save email settings
          </Button>
          <Button variant="secondary" onClick={evaluateReminders} disabled={busy}>
            Run due reminders now
          </Button>
          </div>
        </>
      )}

      {!tenantView && (
        <div className="connected-upload" style={{ marginTop: 12 }}>
          <Field label="Recipient email">
            <Input
              type="email"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="tenant@example.com"
              disabled={busy}
            />
          </Field>
          <Field label="Manual email notice">
            <Input
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Rent reminder or notice text"
              disabled={busy}
            />
          </Field>
          <DisabledActionHint
            disabled={busy || !phone || !body}
            reason={!phone ? 'Enter a recipient email address.' : !body ? 'Write a message to send.' : undefined}
          >
            <Button
              onClick={sendManual}
              disabled={busy || !phone || !body}
              disabledReason={!phone ? 'Enter a recipient email address.' : !body ? 'Write a message to send.' : undefined}
            >
              Send email notice
            </Button>
          </DisabledActionHint>
        </div>
      )}

      <DataTable
        rows={items}
        searchOnlyWhenPaginated
        searchLabel="Search messages"
        placeholder="Search email or message…"
        empty="No messages sent yet"
        emptyDescription={
          tenantView
            ? 'Rent reminders and payment receipts sent to you will appear here.'
            : 'Rent reminders, receipts and manual messages will be listed here once sent.'
        }
        columns={[
          {
            label: 'Event',
            render: (n) => (
              <span>
                <strong>{formatNotificationEvent(n.eventType)}</strong>
                <small>{n.recipientPhone}</small>
              </span>
            ),
          },
          {
            label: 'Message',
            render: (n) => n.messageBody,
          },
          {
            label: 'Status',
            render: (n) => (
              <Badge
                tone={
                  n.status === 'delivered' || n.status === 'sent'
                    ? 'green'
                    : n.status === 'failed'
                      ? 'red'
                      : n.status === 'suppressed'
                        ? 'neutral'
                        : 'amber'
                }
              >
                {formatEnumLabel(n.status)}
              </Badge>
            ),
          },
          {
            label: 'Action',
            render: (n) =>
              !tenantView && n.status === 'failed' ? (
                <Button variant="secondary" onClick={() => retryNotification(n.id)} disabled={busy}>
                  Retry
                </Button>
              ) : (
                <span className="muted">{n.suppressReason ?? 'Recorded'}</span>
              ),
          },
        ]}
      />
    </Card>
  );
}
