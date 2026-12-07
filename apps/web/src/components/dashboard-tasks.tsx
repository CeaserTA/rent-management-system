'use client';

import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { dashboardTasksClient, type DashboardTasksData, type EndingLease, type RentTask, type TaskList, type TaskPage } from '@/lib/dashboard-tasks-client';
import { notificationsClient } from '@/lib/notifications-client';
import { tenantsClient } from '@/lib/tenants-client';
import { formatDate, formatMoney, formatSmsOutcome } from '@/lib/display';
import { WorkspaceGuidance, type LandlordSection } from './landlord-layout';
import { Alert, Button, Card, Drawer, Field, Form } from './ui';

export type DashboardAction =
  | { kind: 'building' | 'tenant' | 'lease' }
  | { kind: 'unit' | 'first-payment' | 'renew'; id: string }
  | { kind: 'payment'; rent: RentTask };

export type DashboardSetup = DashboardTasksData['setup'];
export const setupComplete = (setup: DashboardSetup) =>
  Boolean(setup.buildingId && setup.unitAdded && setup.tenantAdded && setup.leaseId && setup.paymentAdded);

export function SetupChecklist({ setup, canWrite, canOpen, onAction, onDismiss }: {
  setup: DashboardSetup;
  canWrite: boolean;
  canOpen: (section: LandlordSection) => boolean;
  onAction: (action: DashboardAction) => void;
  onDismiss: () => void;
}) {
  const [guidance, setGuidance] = useState(false);
  const steps: { label: string; done: boolean; section: LandlordSection; action?: DashboardAction; reason?: string }[] = [
    { label: 'Add a building', done: Boolean(setup.buildingId), section: 'properties', action: { kind: 'building' } },
    { label: 'Add a room', done: setup.unitAdded, section: 'rooms',
      action: setup.buildingId ? { kind: 'unit', id: setup.buildingId } : undefined, reason: 'Add a building first.' },
    { label: 'Add a tenant', done: setup.tenantAdded, section: 'tenants', action: { kind: 'tenant' } },
    { label: 'Create a lease', done: Boolean(setup.leaseId), section: 'leases',
      action: setup.unitAdded && setup.tenantAdded ? { kind: 'lease' } : undefined, reason: 'Add a room and a tenant first.' },
    { label: 'Record the first payment', done: setup.paymentAdded, section: 'payments',
      action: setup.leaseId ? { kind: 'first-payment', id: setup.leaseId } : undefined, reason: 'Activate a lease first.' },
  ];
  const count = steps.filter((step) => step.done).length;
  return <Card title="Set up your workspace" className="dashboard-setup" action={<Button variant="ghost" aria-label="Dismiss setup checklist" onClick={onDismiss}>Dismiss</Button>}>
    <div className="dashboard-setup-progress">
      <strong>{count} of {steps.length} done</strong>
      <progress aria-label="Setup progress" value={count} max={steps.length} />
      <Button variant="ghost" onClick={() => setGuidance(true)}>How this works</Button>
    </div>
    <ol className="dashboard-setup-steps">
      {steps.map(({ label, done, section, action, reason }) => <li key={label}>
        <span>{done ? <Check size={16} aria-hidden="true" /> : null}<span className="muted">{done ? 'Done' : 'To do'}</span></span>
        {done ? <strong>{label}</strong> : action && canWrite && canOpen(section) ?
          <Button variant="secondary" onClick={() => onAction(action)}>{label}</Button> :
          <div><strong>{label}</strong>{!action && <small>{reason}</small>}</div>}
      </li>)}
    </ol>
    {guidance && <WorkspaceGuidance onClose={() => setGuidance(false)} />}
  </Card>;
}

const listNames = { overdue: 'Overdue rent', dueSoon: 'Rent due soon', ending: 'Leases ending soon' };
const emptyMessages = { overdue: 'No overdue rent.', dueSoon: 'No unpaid rent due in the next 7 days.', ending: 'No leases ending in the next 90 days.' };

type OpenList =
  | { kind: 'overdue' | 'dueSoon'; page: TaskPage<RentTask> }
  | { kind: 'ending'; page: TaskPage<EndingLease> };

export function DashboardAttention({ accountId, data, error, onRetry, canWrite, canOpen, onAction, onNavigate, onNotice }: {
  accountId: string; data: DashboardTasksData | null; error: string; onRetry: () => void;
  canWrite: boolean; canOpen: (section: LandlordSection) => boolean;
  onAction: (action: DashboardAction) => void; onNavigate: (section: LandlordSection) => void;
  onNotice: (message: string, outcome: 'success' | 'warning') => void;
}) {
  const [selection, setSelection] = useState<TaskList | null>(null);
  const [full, setFull] = useState<OpenList | null>(null);
  const [listError, setListError] = useState('');
  const [listLoading, setListLoading] = useState(false);
  const [reminder, setReminder] = useState<RentTask | null>(null);

  useEffect(() => {
    if (!selection) return;
    let current = true;
    setFull(null);
    setListError('');
    setListLoading(true);
    void getPage(selection, 0).then((page) => {
      if (current) setFull(page);
    }).catch((failure: Error) => {
      if (current) setListError(failure.message);
    }).finally(() => {
      if (current) setListLoading(false);
    });
    return () => { current = false; };
  }, [accountId, selection]);

  async function getPage(list: TaskList, offset: number): Promise<OpenList> {
    if (list === 'ending') {
      const result = await dashboardTasksClient.list(accountId, list, offset);
      return { kind: list, page: result[list] };
    }
    const result = await dashboardTasksClient.list(accountId, list, offset);
    return { kind: list, page: result[list] };
  }

  async function loadMore() {
    if (!full || listLoading) return;
    setListLoading(true);
    setListError('');
    try {
      const more = await getPage(full.kind, full.page.rows.length);
      setFull((previous) => {
        if (previous !== full) return previous;
        if (full.kind === 'ending' && more.kind === 'ending') {
          return { kind: full.kind, page: { rows: [...full.page.rows, ...more.page.rows], more: more.page.more } };
        }
        if (full.kind !== 'ending' && more.kind !== 'ending') {
          return { kind: full.kind, page: { rows: [...full.page.rows, ...more.page.rows], more: more.page.more } };
        }
        return previous;
      });
    } catch (failure) {
      setListError((failure as Error).message);
    } finally {
      setListLoading(false);
    }
  }

  function rentRows(rows: RentTask[], list: 'overdue' | 'dueSoon') {
    if (!rows.length) return <p className="muted">{emptyMessages[list]}</p>;
    return <ul className="dashboard-task-list">{rows.map((row) => <li key={row.id}>
      <div><strong>{row.tenantName}</strong><small>{row.buildingName} · {row.unitName} · {row.invoiceNumber}</small>
        <small><strong>{formatMoney(row.amount, row.currency)}</strong> · {list === 'overdue' ? `${row.daysLate} ${row.daysLate === 1 ? 'day' : 'days'} late` : `Due ${formatDate(row.dueOn)}`}</small></div>
      {list === 'overdue' && canWrite && <div className="dashboard-task-actions">
        {canOpen('payments') && row.canPay && <Button variant="secondary" onClick={() => {
          setSelection(null);
          onAction({ kind: 'payment', rent: row });
        }}>Record payment</Button>}
        {canOpen('notifications') && <Button variant="secondary" disabled={!row.canRemind}
          disabledReason={!row.canRemind ? 'An eligible tenant with a mobile number is required.' : undefined}
          onClick={() => { setSelection(null); setReminder(row); }}>Send reminder</Button>}
      </div>}
    </li>)}</ul>;
  }

  function leaseRows(rows: EndingLease[]) {
    if (!rows.length) return <p className="muted">{emptyMessages.ending}</p>;
    return <ul className="dashboard-task-list">{rows.map((row) => <li key={row.id}>
      <div><strong>{row.tenantName}</strong><small>{row.buildingName} · {row.unitName} · Ends {formatDate(row.endsOn)}</small></div>
      {canWrite && row.canRenew && canOpen('leases') && <Button variant="secondary" onClick={() => {
        setSelection(null);
        onAction({ kind: 'renew', id: row.id });
      }}>Renew</Button>}
    </li>)}</ul>;
  }

  function viewAll(list: TaskList) {
    return <Button variant="ghost" aria-label={`View all ${listNames[list].toLowerCase()}`} onClick={() => setSelection(list)}>View all</Button>;
  }

  return <Card title="Needs your attention" className="dashboard-attention">
    {error && <><Alert tone="error">{error}</Alert><Button variant="secondary" onClick={onRetry}>Retry tasks</Button></>}
    {!data && !error && <p role="status">Loading your tasks…</p>}
    {data && <>
      <section><div className="between"><h3>{listNames.overdue}</h3>{viewAll('overdue')}</div>{rentRows(data.overdue.rows, 'overdue')}</section>
      <section><div className="between"><h3>{listNames.dueSoon}</h3>{viewAll('dueSoon')}</div>{rentRows(data.dueSoon.rows, 'dueSoon')}</section>
      {canOpen('leases') && <section><div className="between"><h3>{listNames.ending}</h3>{viewAll('ending')}</div>{leaseRows(data.ending.rows)}</section>}
      {canOpen('approvals') && data.approvals.expenses + data.approvals.invoices > 0 && <section>
        <div className="between"><h3>Awaiting approval</h3><Button variant="ghost" onClick={() => onNavigate('approvals')}>View all</Button></div>
        {data.approvals.expenses > 0 && <p><Button variant="ghost" onClick={() => onNavigate('approvals')}>{data.approvals.expenses} expense {data.approvals.expenses === 1 ? 'request' : 'requests'}</Button></p>}
        {data.approvals.invoices > 0 && <p><Button variant="ghost" onClick={() => onNavigate('invoices')}>{data.approvals.invoices} invoice correction {data.approvals.invoices === 1 ? 'request' : 'requests'}</Button></p>}
      </section>}
      {canOpen('notifications') && data.failedMessages > 0 && <section>
        <div className="between"><h3>Failed messages</h3><Button variant="ghost" onClick={() => onNavigate('notifications')}>View all</Button></div>
        <p>{data.failedMessages} {data.failedMessages === 1 ? 'message needs' : 'messages need'} attention.</p>
      </section>}
    </>}
    {selection && <Drawer title={listNames[selection]} onClose={() => setSelection(null)}>
      {listError && <Alert tone="error">{listError}</Alert>}
      {listLoading && <p role="status">Loading tasks…</p>}
      {full && (full.kind === 'ending' ? leaseRows(full.page.rows) : rentRows(full.page.rows, full.kind))}
      {full?.page.more && <Button variant="secondary" onClick={() => void loadMore()} disabled={listLoading}>Load more</Button>}
    </Drawer>}
    {reminder && <ReminderDrawer accountId={accountId} rent={reminder} onClose={() => setReminder(null)} onNotice={onNotice} />}
  </Card>;
}

function ReminderDrawer({ accountId, rent, onClose, onNotice }: {
  accountId: string; rent: RentTask; onClose: () => void;
  onNotice: (message: string, outcome: 'success' | 'warning') => void;
}) {
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    void tenantsClient.detail(accountId, rent.tenantId).then((tenant) => {
      if (!current) return;
      if (tenant.phone) setPhone(tenant.phone);
      else setError('This tenant does not have a mobile number.');
    }).catch((failure: Error) => { if (current) setError(failure.message); });
    return () => { current = false; };
  }, [accountId, rent.tenantId]);
  const template = `Hi ${rent.tenantName}, a reminder that ${formatMoney(rent.amount, rent.currency)} for ${rent.buildingName} · ${rent.unitName} (${rent.invoiceNumber}) was due on ${formatDate(rent.dueOn)}. Please get in touch if you have already paid. Thank you.`;
  return <Drawer title="Send rent reminder" description={rent.tenantName} onClose={onClose}>
    {error && <Alert tone="error">{error}</Alert>}
    {!error && !phone && <p role="status">Loading tenant contact…</p>}
    {phone && <Form submit="Send reminder" onCancel={onClose} onSubmit={async (fields) => {
      const result = await notificationsClient.sendManual(accountId, {
        tenantId: rent.tenantId, leaseId: rent.leaseId, invoiceId: rent.id, recipientPhone: phone,
        messageBody: String(fields.get('message') ?? '').trim(),
      });
      const feedback = formatSmsOutcome(result.status, rent.tenantName, result.suppressReason);
      onNotice(feedback.message, feedback.outcome);
      onClose();
    }}>
      <p>SMS to {phone}</p>
      <Field label="Message"><textarea name="message" className="input" rows={5} required maxLength={1000} defaultValue={template} /></Field>
    </Form>}
  </Drawer>;
}
