'use client';
import { useEffect, useState } from 'react';
import {
  notificationsClient,
  type ConnectedNotification,
  type SmsConfig,
} from '@/lib/notifications-client';
import { formatEnumLabel, formatNotificationEvent } from '@/lib/display';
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
      setConfig(updated);
      setMessage(`SMS provider configuration saved (${updated.providerDriver}).`);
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
      await notificationsClient.sendManual(accountId, {
        recipientPhone: phone,
        messageBody: body,
      });
      setMessage('Manual SMS notice queued and processed.');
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
        `Reminder evaluation complete: generated=${res.generated}, sent=${res.sent}, suppressed=${res.suppressed}, failed=${res.failed}.`,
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
      await notificationsClient.retry(accountId, id);
      setMessage('Retry attempt executed.');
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
        <div className="connected-upload">
          <Field label="SMS Provider Driver">
            <Select value={driver} onChange={(e) => setDriver(e.target.value)} disabled={busy}>
              <option value="mock">Test mode (approved numbers only)</option>
              <option value="generic_http">Web service connection</option>
              <option value="disabled">Disabled</option>
            </Select>
          </Field>
          <Field label="Sender ID">
            <Input
              value={senderId}
              onChange={(e) => setSenderId(e.target.value)}
              placeholder="e.g. ESTATE"
              disabled={busy}
            />
          </Field>
          <Field label="Approved test numbers" hint="Separate numbers with commas.">
            <Input
              value={allowlistText}
              onChange={(e) => setAllowlistText(e.target.value)}
              placeholder="+256700000001"
              disabled={busy}
            />
          </Field>
          <Field label="Status">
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
            Save SMS config
          </Button>
          <Button variant="secondary" onClick={evaluateReminders} disabled={busy}>
            Run due reminders now
          </Button>
        </div>
      )}

      {!tenantView && (
        <div className="connected-upload" style={{ marginTop: 12 }}>
          <Field label="Recipient phone">
            <Input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+256700000001"
              disabled={busy}
            />
          </Field>
          <Field label="Manual SMS message">
            <Input
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Rent reminder or notice text"
              disabled={busy}
            />
          </Field>
          <DisabledActionHint
            disabled={busy || !phone || !body}
            reason={!phone ? 'Enter a recipient phone number.' : !body ? 'Write a message to send.' : undefined}
          >
            <Button
              onClick={sendManual}
              disabled={busy || !phone || !body}
              disabledReason={!phone ? 'Enter a recipient phone number.' : !body ? 'Write a message to send.' : undefined}
            >
              Send manual SMS
            </Button>
          </DisabledActionHint>
        </div>
      )}

      <DataTable
        rows={items}
        searchOnlyWhenPaginated
        searchLabel="Search messages"
        placeholder="Search phone or message…"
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
