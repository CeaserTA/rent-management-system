'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Building2,
  Download,
  FileText,
  History,
  LockKeyhole,
  Mail,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useStore } from './store';
import {
  Alert,
  Badge,
  Button,
  Card,
  Checklist,
  DataTable,
  Drawer,
  Empty,
  ExportButtons,
  Field,
  Form,
  Input,
  KV,
  PageHeading,
  Select,
} from './ui';
import { useEditor } from './portfolio';
import {
  balance,
  creditAvailable,
  depositHeld,
  DEMO_DATE,
  id,
  money,
  propertyForLease,
} from '@/lib/domain';
import { ownershipReport, rentRows } from '@/lib/reports';
import type { Account, Currency, Section, Snapshot } from '@/lib/types';
export function Reports() {
  const { state: s, session, change, notify } = useStore();
  const [type, setType] = useState('Rent collections'),
    [property, setProperty] = useState('All'),
    [currency, setCurrency] = useState<Currency>('UGX'),
    [from, setFrom] = useState('2026-11-01'),
    [to, setTo] = useState('2026-11-30'),
    [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [owner, setOwner] = useState('All'),
    [unit, setUnit] = useState('All'),
    [status, setStatus] = useState('All');
  const props = s.properties.filter(
    (p) => p.currency === currency && (property === 'All' || p.id === property),
  );
  const ids = new Set(
    props
      .filter(
        (p) => owner === 'All' || p.owners.some((o) => o.shares.some((h) => h.party === owner)),
      )
      .map((p) => p.id),
  );
  const leaseIds = new Set(
    s.leases
      .filter(
        (l) => (unit === 'All' || l.unitId === unit) && (status === 'All' || l.status === status),
      )
      .map((l) => l.id),
  );
  const rents = rentRows(s).filter(
    (r) =>
      ids.has(r.propertyId) &&
      r.date >= from &&
      r.date <= to &&
      leaseIds.has(s.invoices.find((i) => i.id === r.invoiceId)!.leaseId),
  );
  const expense = s.expenses.filter(
    (e) => ids.has(e.propertyId) && e.date >= from && e.date <= to && e.status === 'Authorized',
  );
  const arrears = s.invoices.filter(
    (i) =>
      ids.has(
        propertyForLease(
          s,
          s.leases.find((l) => l.id === i.leaseId)!,
        ).id,
      ) &&
      balance(i) > 0 &&
      i.due <= to &&
      leaseIds.has(i.leaseId),
  );
  const income = rents.reduce((a, r) => a + r.amount, 0),
    cost = expense.reduce((a, e) => a + e.amount, 0);
  const shares =
    property !== 'All'
      ? ownershipReport(s, property, from, to).filter((r) => owner === 'All' || r.party === owner)
      : [];
  let columns: string[] = [],
    values: (string | number)[][] = [];
  if (type === 'Rent collections') {
    columns = ['Date', 'Building', 'Tenant', 'Invoice', 'Allocated rent', 'Currency'];
    values = rents.map((r) => [
      r.date,
      s.properties.find((p) => p.id === r.propertyId)!.name,
      s.tenants.find((t) => t.id === r.tenantId)?.name ?? 'Restricted',
      r.invoiceId,
      r.amount,
      r.currency,
    ]);
  } else if (type === 'Invoiced rent') {
    columns = ['Invoice', 'Building', 'Period', 'Rent', 'Other & fee', 'Balance', 'Currency'];
    values = s.invoices
      .filter(
        (i) =>
          leaseIds.has(i.leaseId) &&
          ids.has(
            propertyForLease(
              s,
              s.leases.find((l) => l.id === i.leaseId)!,
            ).id,
          ) &&
          i.period >= from &&
          i.period <= to &&
          !i.voided,
      )
      .map((i) => [
        i.id,
        propertyForLease(
          s,
          s.leases.find((l) => l.id === i.leaseId)!,
        ).name,
        i.period,
        i.rent,
        i.other + i.late,
        balance(i),
        currency,
      ]);
  } else if (type === 'Arrears') {
    columns = ['Invoice', 'Building', 'Tenant', 'Due date', 'Balance', 'Currency'];
    values = arrears.map((i) => {
      const l = s.leases.find((l) => l.id === i.leaseId)!;
      return [
        i.id,
        propertyForLease(s, l).name,
        s.tenants.find((t) => t.id === l.tenantId)?.name ?? 'Restricted',
        i.due,
        balance(i),
        currency,
      ];
    });
  } else if (type === 'Expenses') {
    columns = ['Date', 'Building', 'Category', 'Vendor', 'Authorized amount', 'Currency'];
    values = expense.map((e) => [
      e.date,
      s.properties.find((p) => p.id === e.propertyId)!.name,
      e.category,
      e.vendor,
      e.amount,
      currency,
    ]);
  } else if (type === 'Rent roll') {
    columns = ['Building', 'Room', 'Tenant', 'Cycle', 'Rent', 'Currency'];
    values = s.leases
      .filter(
        (l) => l.status === 'Active' && leaseIds.has(l.id) && ids.has(propertyForLease(s, l).id),
      )
      .map((l) => [
        propertyForLease(s, l).name,
        s.units.find((u) => u.id === l.unitId)!.name,
        s.tenants.find((t) => t.id === l.tenantId)?.name ?? 'Restricted',
        l.cycle,
        l.rent,
        currency,
      ]);
  } else {
    columns = [
      'Owner',
      'Latest applied share (%)',
      'Attributed rent',
      'Attributed expenses',
      'Currency',
    ];
    values = shares.map((r) => [r.party, r.percent, r.income, r.expense, currency]);
  }
  const rows = values.map((v, i) => ({ id: String(i), v }));
  async function issue() {
    if (property === 'All') {
      notify('Select a building before issuing an ownership snapshot.');
      return;
    }
    try {
      await change({
        type: 'snapshot',
        value: {
          id: id('RPT'),
          accountId: session!.accountId,
          date: new Date().toISOString(),
          propertyId: property,
          currency,
          from,
          to,
          sourceIncome: income,
          sourceExpense: cost,
          rows: shares,
        },
      });
    } catch (e) {
      notify((e as Error).message);
    }
  }
  return (
    <>
      <PageHeading
        eyebrow="PORTFOLIO INSIGHTS"
        title="Reports"
        description="Understand rent, expenses, arrears and informational ownership shares."
      >
        <ExportButtons
          name={'rental-' + type.toLowerCase().replaceAll(' ', '-')}
          rows={[columns, ...values]}
        />
      </PageHeading>
      <Card className="report-filters">
        <Field label="Report">
          <Select
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setUnit('All');
              setStatus('All');
            }}
          >
            {[
              'Rent collections',
              'Invoiced rent',
              'Arrears',
              'Expenses',
              'Rent roll',
              'Ownership shares',
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
        </Field>
        <Field label="Currency">
          <Select
            value={currency}
            onChange={(e) => {
              setCurrency(e.target.value as Currency);
              setProperty('All');
            }}
          >
            <option>UGX</option>
            <option>USD</option>
            <option>RWF</option>
          </Select>
        </Field>
        <Field label="Building">
          <Select value={property} onChange={(e) => setProperty(e.target.value)}>
            <option value="All">All buildings</option>
            {s.properties
              .filter((p) => p.currency === currency)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="From">
          <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="To">
          <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <Field label="Ownership party">
          <Select value={owner} onChange={(e) => setOwner(e.target.value)}>
            <option>All</option>
            {[
              ...new Set(
                s.properties.flatMap((p) => p.owners.flatMap((o) => o.shares.map((h) => h.party))),
              ),
            ].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </Select>
        </Field>
        <Field label="Room">
          <Select
            disabled={['Ownership shares', 'Expenses'].includes(type)}
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
          >
            <option value="All">All rooms</option>
            {s.units.map((u) => (
              <option key={u.id} value={u.id}>
                {s.properties.find((p) => p.id === u.propertyId)?.name} · {u.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Lease status">
          <Select
            disabled={['Ownership shares', 'Expenses'].includes(type)}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            {['All', 'Active', 'Draft', 'Ended'].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
        </Field>
      </Card>
      {from > to && <Alert tone="error">The end date must be on or after the start date.</Alert>}
      <div className="report-summary">
        <div>
          <span>Allocated rental income</span>
          <strong>{money(income, currency)}</strong>
        </div>
        <div>
          <span>Authorized building expenses</span>
          <strong>{money(cost, currency)}</strong>
        </div>
        <div>
          <span>Informational difference</span>
          <strong>{money(income - cost, currency)}</strong>
        </div>
      </div>
      <Card
        title="Funds overview"
        subtitle="Current sample balances, kept separate by purpose and currency."
      >
        <KV
          items={[
            [
              'Unapplied ordinary credit',
              money(
                s.payments
                  .filter(
                    (p) =>
                      p.currency === currency && ids.has(p.propertyId) && p.kind === 'Ordinary',
                  )
                  .reduce((a, p) => a + creditAvailable(s, p), 0),
                currency,
              ),
            ],
            [
              'Designated future advances',
              money(
                s.payments
                  .filter(
                    (p) => p.currency === currency && ids.has(p.propertyId) && p.kind === 'Advance',
                  )
                  .reduce((a, p) => a + creditAvailable(s, p), 0),
                currency,
              ),
            ],
            [
              'Security deposits held',
              money(
                s.leases
                  .filter((l) => leaseIds.has(l.id) && ids.has(propertyForLease(s, l).id))
                  .reduce((a, l) => a + depositHeld(s, l.id), 0),
                currency,
              ),
            ],
          ]}
        />
      </Card>
      <Card
        title={type}
        subtitle={from + ' — ' + to + ' · ' + currency + ' · sample records'}
        action={
          type === 'Ownership shares' && session!.role === 'Landlord' ? (
            <Button variant="secondary" onClick={issue}>
              <FileText size={16} />
              Issue snapshot
            </Button>
          ) : undefined
        }
      >
        {type === 'Ownership shares' && property === 'All' ? (
          <Empty
            title="Choose a building"
            description="Ownership shares are reported per building and currency."
          />
        ) : (
          <DataTable<{ id: string; v: (string | number)[] }>
            search={false}
            rows={rows}
            columns={columns.map((c, i) => ({
              label: c,
              render: (r) =>
                typeof r.v[i] === 'number' && c !== 'Latest applied share (%)'
                  ? money(Number(r.v[i]), currency)
                  : r.v[i],
              className: /amount|rent$|expenses$|balance/i.test(c) ? 'numeric' : undefined,
            }))}
          />
        )}
      </Card>
      <Alert>
        Rental income uses allocated rent only; deposits, unallocated credit, designated advances
        and fees are excluded. Ownership attribution uses effective shares on the later of
        receipt/allocation date; expenses use their effective date. These reports do not perform
        payouts, FX, tax accounting or general-ledger accounting.
      </Alert>
      {type === 'Ownership shares' && (
        <Card
          title="Issued ownership snapshots"
          subtitle="Saved rows remain unchanged after later ownership edits."
        >
          {s.snapshots.length ? (
            <DataTable
              rows={s.snapshots}
              columns={[
                {
                  label: 'Snapshot',
                  render: (r) => (
                    <button className="text-link" onClick={() => setSnapshot(r)}>
                      {r.id}
                    </button>
                  ),
                },
                {
                  label: 'Building',
                  render: (r) => s.properties.find((p) => p.id === r.propertyId)?.name,
                },
                { label: 'Issued', render: (r) => new Date(r.date).toLocaleString('en-GB') },
                { label: 'Currency', render: (r) => r.currency },
              ]}
            />
          ) : (
            <Empty title="No snapshots issued" />
          )}
        </Card>
      )}
      {snapshot && (
        <Drawer
          title={snapshot.id}
          description="Immutable local report snapshot."
          onClose={() => setSnapshot(null)}
        >
          <KV
            items={[
              [
                'Period',
                (snapshot.from ?? 'Not recorded') + ' — ' + (snapshot.to ?? 'Not recorded'),
              ],
              ['Issued', new Date(snapshot.date).toLocaleString('en-GB')],
            ]}
          />
          <ExportButtons
            name={snapshot.id}
            rows={[
              ['Owner', 'Rent', 'Expense', 'Currency'],
              ...snapshot.rows.map((r) => [r.party, r.income, r.expense, snapshot.currency]),
            ]}
          />
          <DataTable
            search={false}
            rows={snapshot.rows.map((r) => ({ ...r, id: r.party }))}
            columns={[
              { label: 'Owner', render: (r) => r.party },
              { label: 'Rent', render: (r) => money(r.income, snapshot.currency) },
              { label: 'Expense', render: (r) => money(r.expense, snapshot.currency) },
            ]}
          />
        </Drawer>
      )}
    </>
  );
}
export function Notifications() {
  const { state: s, session, change, notify } = useStore();
  const [status, setStatus] = useState('All'),
    [detail, setDetail] = useState<string | null>(null),
    [confirm, setConfirm] = useState<string | null>(null);
  const notice = s.notices.find((n) => n.id === detail);
  const staff = session!.role !== 'Tenant';
  return (
    <>
      <PageHeading
        eyebrow="MESSAGES & DELIVERY HISTORY"
        title="Notifications"
        description="Review required rent notices, receipt previews and delivery attempts."
      />
      <Alert>
        SMS provider integration is deferred to the backend. Sample statuses are illustrative; retry
        creates a local queue preview and sends no message.
      </Alert>
      <Card>
        <DataTable
          rows={s.notices
            .filter((n) => status === 'All' || n.status === status)
            .map((n) => ({ ...n, tenantName: s.tenants.find((t) => t.id === n.tenantId)?.name }))}
          filters={
            <Select
              aria-label="Notification status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              {['All', 'Failed', 'Unknown', 'Queued', 'Preview'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </Select>
          }
          columns={[
            {
              label: 'Notice',
              render: (n) => (
                <button className="text-link align-left" onClick={() => setDetail(n.id)}>
                  <strong>{n.type}</strong>
                  <small>{n.id}</small>
                </button>
              ),
            },
            { label: 'Tenant', render: (n) => n.tenantName },
            { label: 'Date', render: (n) => n.date, value: (n) => n.date },
            { label: 'Status', render: (n) => <Badge>{n.status}</Badge> },
            { label: 'Attempts', render: (n) => n.attempts },
            {
              label: 'Actions',
              render: (n) =>
                staff && ['Failed', 'Unknown'].includes(n.status) ? (
                  <Button variant="ghost" onClick={() => setConfirm(n.id)}>
                    Review retry
                  </Button>
                ) : (
                  <button className="text-link" onClick={() => setDetail(n.id)}>
                    View message
                  </button>
                ),
            },
          ]}
        />
      </Card>
      <Card title="Launch message coverage">
        <Checklist
          items={[
            'Pre-due rent reminder',
            'Due-date rent notice',
            'Grace-period reminder',
            'Overdue and late-fee notice',
            'Cash receipt message and delivery history',
          ]}
        />
        <p className="muted">
          Optional email and lease-expiry SMS remain deferred. Lease-expiry visibility is available
          in the dashboard and leases.
        </p>
      </Card>
      {notice && (
        <Drawer title={notice.type} onClose={() => setDetail(null)}>
          <KV
            items={[
              ['Recipient', s.tenants.find((t) => t.id === notice.tenantId)?.name],
              ['Status', <Badge key="s">{notice.status}</Badge>],
              ['Attempts', notice.attempts],
            ]}
          />
          <div className="message-preview">{notice.text}</div>
          <p className="muted">
            No provider callback or actual delivery is asserted by this sample record.
          </p>
        </Drawer>
      )}
      {confirm && (
        <Drawer title="Review message retry" onClose={() => setConfirm(null)}>
          <Form
            onCancel={() => setConfirm(null)}
            submit="Queue preview retry"
            confirm="I have reviewed the previous outcome and the outstanding balance."
            onSubmit={async () => {
              await change({ type: 'notice', targetId: confirm });
              setConfirm(null);
            }}
          >
            <Alert>
              Unknown outcomes require provider reconciliation before a real resend. This action
              only changes the local queue preview.
            </Alert>
          </Form>
        </Drawer>
      )}
    </>
  );
}
export function Team() {
  const { state: s } = useStore();
  const { open, node } = useEditor();
  return (
    <>
      <PageHeading
        eyebrow="OPTIONAL SUPPORT"
        title="Team & access"
        description="Invite an accountant, assistant or explicitly authorized co-owner."
      >
        <Button onClick={() => open({ kind: 'member' })}>
          <Plus size={17} />
          Invite member
        </Button>
      </PageHeading>
      <Card>
        <DataTable
          rows={s.members}
          columns={[
            {
              label: 'Member',
              render: (m) => (
                <span>
                  <strong>{m.name}</strong>
                  <small>{m.email}</small>
                </span>
              ),
              value: (m) => m.name,
            },
            { label: 'Role', render: (m) => <Badge tone="neutral">{m.role}</Badge> },
            {
              label: 'Building access',
              render: (m) =>
                m.properties.map((id) => s.properties.find((p) => p.id === id)?.name).join(', '),
            },
            { label: 'Permissions', render: (m) => m.permissions.join(' · ') },
            { label: 'Status', render: (m) => <Badge>{m.status}</Badge> },
            {
              label: 'Actions',
              render: (m) => (
                <Button variant="ghost" onClick={() => open({ kind: 'member', targetId: m.id })}>
                  Manage access
                </Button>
              ),
            },
          ]}
        />
      </Card>
      <Alert>
        Optional staff belong to one landlord account. A co-owner’s economic percentage does not
        create login access. No public self-service signup or subscription billing is included.
      </Alert>
      {node}
    </>
  );
}
export function Settings() {
  const { state: s, session, change, notify, reset, logout } = useStore();
  const router = useRouter();
  const [tab, setTab] = useState('Account'),
    [confirmReset, setConfirmReset] = useState(false);
  const account = s.accounts[0];
  return (
    <>
      <PageHeading
        eyebrow="WORKSPACE PREFERENCES"
        title="Settings"
        description="Your landlord account, fixed policies and integration readiness."
      />
      <div className="tabs">
        {['Account', 'Final policies', 'Integrations', 'Preview tools'].map((t) => (
          <button key={t} className={t === tab ? 'active' : ''} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === 'Account' ? (
        <div className="two-columns">
          <Card title="Account details">
            <KV
              items={[
                ['Account', account.name],
                ['Principal landlord', account.principal],
                ['Account ID', account.id],
                ['Timezone', account.timezone],
                ['Default currency', account.currency],
                ['Status', <Badge key="s">{account.status}</Badge>],
              ]}
            />
            {session!.role === 'Landlord' && (
              <Form
                onCancel={() => notify('Account details unchanged.')}
                submit="Save contact email"
                onSubmit={(f) => change({ type: 'profile', email: String(f.get('email')) })}
              >
                <Field label="Contact email">
                  <Input name="email" type="email" required defaultValue={account.email} />
                </Field>
              </Form>
            )}
          </Card>
          <Card title="Security & sessions">
            <Checklist
              items={[
                'Membership and account authorization required by the backend',
                'Password recovery included at launch',
                'Private documents require protected server storage',
                'MFA deferred under the approved launch scope',
              ]}
            />
            <Alert>
              The current preview is not authenticated. Role switching demonstrates interface
              states.
            </Alert>
            <Button
              variant="secondary"
              onClick={() => {
                logout();
                router.push('/login');
              }}
            >
              End preview session
            </Button>
          </Card>
        </div>
      ) : tab === 'Final policies' ? (
        <Card
          title="Approved policy baseline"
          subtitle="Core operating rules are finalized; these are not new configuration choices."
        >
          <KV
            items={[
              ['Provisioning', 'Platform administrator provisions independent landlord accounts'],
              ['Ownership', 'Sole 100%, or positive distinct joint shares totaling 100%'],
              ['Staff authority', 'Landlord approves staff corrections and expenses'],
              ['Solo landlord', 'Explicit confirmation and reason for controlled corrections'],
              ['Billing', 'Five cycles; issue seven days early; grace; one late fee'],
              ['Funds', 'Oldest invoice first; rent, other charges, then fee'],
              [
                'Credit / advances / deposits',
                'Separate balances; no cross-account or cross-building movement',
              ],
              ['Money', 'Currency precision; half-up line rounding; largest-remainder shares'],
              [
                'Operational configuration',
                'Real values and provider credentials remain phase-gated',
              ],
              ['Launch', 'Password reset, PDF/CSV, required rent SMS and lease-expiry visibility'],
            ]}
          />
        </Card>
      ) : tab === 'Integrations' ? (
        <Card title="Backend integration readiness">
          <DataTable
            search={false}
            rows={[
              {
                id: 'api',
                name: 'Application API',
                state: 'Not connected',
                detail: 'Typed local adapter to be replaced by account-scoped /api/v1 endpoints.',
              },
              {
                id: 'auth',
                name: 'Authentication & recovery',
                state: 'Not connected',
                detail:
                  'Login, invitations, recovery and session UI ready; no credentials accepted.',
              },
              {
                id: 'sms',
                name: 'SMS provider',
                state: 'Not connected',
                detail:
                  'No messages sent; credentials, sender and callbacks remain operational inputs.',
              },
              {
                id: 'files',
                name: 'Private file storage',
                state: 'Not connected',
                detail:
                  'Filename metadata only. Upload, quarantine and protected download belong to backend.',
              },
              {
                id: 'jobs',
                name: 'Billing & scheduled reminders',
                state: 'Not connected',
                detail: 'UI previews only; no worker, scheduler or real financial posting.',
              },
            ]}
            columns={[
              { label: 'Service', render: (r) => <strong>{r.name}</strong> },
              { label: 'State', render: (r) => <Badge tone="amber">{r.state}</Badge> },
              { label: 'Handoff', render: (r) => r.detail },
            ]}
          />
        </Card>
      ) : (
        <Card title="Frontend preview tools" subtitle="Use synthetic data only.">
          <div className="stack-actions">
            <Button
              variant="secondary"
              onClick={() => {
                window.dispatchEvent(new Event('rental:offline'));
                notify('Network-error preview enabled.');
              }}
            >
              Preview network error
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                logout();
                router.push('/login?expired=1');
              }}
            >
              Preview expired session
            </Button>
            <Button variant="danger" onClick={() => setConfirmReset(true)}>
              Reset sample workspace
            </Button>
          </div>
          <p className="muted">
            Changes persist in this browser’s local storage. Reset removes only this application’s
            sample records.
          </p>
        </Card>
      )}
      {confirmReset && (
        <Drawer title="Reset sample workspace" onClose={() => setConfirmReset(false)}>
          <Form
            onCancel={() => setConfirmReset(false)}
            submit="Reset preview"
            confirm="I understand my local preview changes will be replaced by the original sample data."
            onSubmit={async () => {
              await reset();
              setConfirmReset(false);
              router.push('/dashboard');
            }}
          >
            <Alert>Only the rental frontend’s local sample storage is affected.</Alert>
          </Form>
        </Drawer>
      )}
    </>
  );
}
export function AuditLog() {
  const { state: s } = useStore();
  return (
    <>
      <PageHeading
        eyebrow="TRACEABLE CHANGES"
        title="Activity & audit"
        description="Review local preview actions and their recorded reasons."
      />
      <Alert>
        This is browser-local activity history. It is editable through browser storage and is not a
        tamper-resistant server audit log.
      </Alert>
      <Card>
        <DataTable
          rows={s.audit}
          placeholder="Search action, record or reason…"
          columns={[
            {
              label: 'When',
              render: (r) => new Date(r.date).toLocaleString('en-GB'),
              value: (r) => r.date,
            },
            { label: 'Actor role', render: (r) => <Badge tone="neutral">{r.actor}</Badge> },
            { label: 'Action', render: (r) => r.action },
            { label: 'Record', render: (r) => <code>{r.entity}</code> },
            { label: 'Reason', render: (r) => r.reason || '—' },
          ]}
        />
      </Card>
    </>
  );
}
export function Accounts() {
  const { all, change } = useStore();
  const [edit, setEdit] = useState<Account | null | undefined>(undefined);
  return (
    <>
      <PageHeading
        eyebrow="PLATFORM ADMINISTRATION"
        title="Landlord accounts"
        description="Provision independent accounts. Each landlord manages their own portfolio."
      >
        <Button onClick={() => setEdit(null)}>
          <Plus size={17} />
          Provision account
        </Button>
      </PageHeading>
      <Card>
        <DataTable
          rows={all.accounts}
          columns={[
            {
              label: 'Account',
              render: (a) => (
                <span>
                  <strong>{a.name}</strong>
                  <small>{a.id}</small>
                </span>
              ),
            },
            {
              label: 'Principal landlord',
              render: (a) => (
                <span>
                  {a.principal}
                  <small>{a.email}</small>
                </span>
              ),
            },
            { label: 'Currency / timezone', render: (a) => a.currency + ' · ' + a.timezone },
            { label: 'Status', render: (a) => <Badge>{a.status}</Badge> },
            {
              label: 'Actions',
              render: (a) => (
                <Button variant="ghost" onClick={() => setEdit(a)}>
                  Manage
                </Button>
              ),
            },
          ]}
        />
      </Card>
      <Alert>
        Provisioning here creates local sample records. No real invitation, login credential or
        subscription is created.
      </Alert>
      {edit !== undefined && (
        <Drawer
          title={edit ? 'Manage landlord account' : 'Provision landlord account'}
          onClose={() => setEdit(undefined)}
        >
          <Form
            onCancel={() => setEdit(undefined)}
            submit="Save account preview"
            onSubmit={async (f) => {
              await change({
                type: 'account',
                value: {
                  id: edit?.id ?? id('AC'),
                  name: String(f.get('name')),
                  principal: String(f.get('principal')),
                  email: String(f.get('email')),
                  currency: String(f.get('currency')) as Currency,
                  timezone: String(f.get('timezone')),
                  status: String(f.get('status')) as Account['status'],
                },
              });
              setEdit(undefined);
            }}
          >
            <Field label="Account name">
              <Input name="name" required defaultValue={edit?.name} />
            </Field>
            <Field label="Principal landlord">
              <Input name="principal" required defaultValue={edit?.principal} />
            </Field>
            <Field label="Principal email">
              <Input name="email" type="email" required defaultValue={edit?.email} />
            </Field>
            <Field label="Default currency">
              <Select name="currency" defaultValue={edit?.currency ?? 'UGX'}>
                <option>UGX</option>
                <option>USD</option>
                <option>RWF</option>
              </Select>
            </Field>
            <Field label="Timezone">
              <Select name="timezone" defaultValue={edit?.timezone ?? 'Africa/Kampala'}>
                <option>Africa/Kampala</option>
                <option>Africa/Nairobi</option>
                <option>UTC</option>
              </Select>
            </Field>
            <Field label="Status">
              <Select name="status" defaultValue={edit?.status ?? 'Active'}>
                <option>Active</option>
                <option>Suspended</option>
              </Select>
            </Field>
          </Form>
        </Drawer>
      )}
    </>
  );
}
export function TenantProfile() {
  const { state: s, session, change } = useStore();
  const t = s.tenants.find((t) => t.id === session!.tenantId);
  if (!t) return <Empty title="No tenant profile is linked to this preview" />;
  return (
    <>
      <PageHeading title="My profile" description="Keep your own contact information up to date." />
      <Card title="Contact details">
        <Form
          onCancel={() => {}}
          onSubmit={(f) =>
            change({
              type: 'contact',
              tenantId: t.id,
              name: String(f.get('name')),
              email: String(f.get('email')),
              phone: String(f.get('phone')),
            })
          }
        >
          <Field label="Full name">
            <Input name="name" required defaultValue={t.name} />
          </Field>
          <Field label="Phone">
            <Input name="phone" type="tel" defaultValue={t.phone} />
          </Field>
          <Field label="Email">
            <Input name="email" type="email" defaultValue={t.email} />
          </Field>
        </Form>
        <Alert>
          Lease terms, identity decisions, invoices and financial records can be changed only by
          your landlord or authorized staff.
        </Alert>
      </Card>
    </>
  );
}
