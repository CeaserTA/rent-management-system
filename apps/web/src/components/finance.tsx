'use client';
import Link from 'next/link';
import { useState } from 'react';
import {
  ArrowDownLeft,
  Banknote,
  CheckCircle2,
  Clock3,
  FileText,
  Plus,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { useStore } from './store';
import {
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  Drawer,
  Empty,
  ExportButtons,
  Field,
  Form,
  Input,
  KV,
  Metric,
  PageHeading,
  Select,
} from './ui';
import { LeaseLabel, useEditor } from './portfolio';
import {
  addDays,
  balance,
  canEdit,
  canFinance,
  creditAvailable,
  DEMO_DATE,
  depositHeld,
  invoiceStatus,
  invoiceTotal,
  money,
  propertyForLease,
} from '@/lib/domain';
import type { Currency, Expense, Invoice, Request } from '@/lib/types';
export function Invoices({ detail }: { detail?: string }) {
  const { state: s, session, change, notify } = useStore();
  const { open, node } = useEditor();
  const [status, setStatus] = useState('All'),
    [currency, setCurrency] = useState<Currency>('UGX');
  const i = s.invoices.find((i) => i.id === detail);
  const editable = canFinance(session!.role);
  if (detail && !i) return <Empty title="Invoice unavailable" />;
  const invoiceCurrency = (i: Invoice) =>
    propertyForLease(
      s,
      s.leases.find((l) => l.id === i.leaseId)!,
    ).currency;
  const rows = s.invoices
    .filter(
      (i) =>
        invoiceCurrency(i) === currency && (status === 'All' || invoiceStatus(i).includes(status)),
    )
    .map((i) => ({
      ...i,
      tenantName: s.tenants.find((t) => t.id === s.leases.find((l) => l.id === i.leaseId)?.tenantId)
        ?.name,
    }));
  return (
    <>
      {i ? (
        <>
          <Link className="back-link" href="/invoices">
            Invoices / {i.id}
          </Link>
          <PageHeading title={i.id} description="Issued rent invoice and its calculation record.">
            <ExportButtons
              name={i.id}
              rows={[
                ['Invoice', 'Period', 'Rent', 'Other', 'Late fee', 'Paid', 'Balance', 'Currency'],
                [i.id, i.period, i.rent, i.other, i.late, i.paid, balance(i), invoiceCurrency(i)],
              ]}
            />
            {editable && (
              <div className="inline-actions">
                <Button
                  onClick={() => open({ kind: 'correction', targetId: i.id, parentId: 'invoice' })}
                >
                  Correct invoice
                </Button>
                {session!.role === 'Landlord' && (
                  <Button
                    variant="secondary"
                    onClick={async () => {
                      try {
                        await change({ type: 'late-fee', invoiceId: i.id });
                      } catch (e) {
                        notify((e as Error).message);
                      }
                    }}
                  >
                    Assess one-time fee
                  </Button>
                )}
              </div>
            )}
          </PageHeading>
          <div className="invoice-paper">
            <div className="invoice-brand">
              <div>
                <span className="brand-mark">
                  <HomeLogo />
                </span>
                <h2>{s.accounts[0].name}</h2>
                <p>{s.accounts[0].email}</p>
              </div>
              <div className="align-right">
                <h2>RENT INVOICE</h2>
                <strong>{i.id}</strong>
                <p>Frontend preview · sample record</p>
                <Badge>{invoiceStatus(i)}</Badge>
              </div>
            </div>
            <div className="invoice-parties">
              <div>
                <small>BILL TO</small>
                <h3>
                  {
                    s.tenants.find(
                      (t) => t.id === s.leases.find((l) => l.id === i.leaseId)?.tenantId,
                    )?.name
                  }
                </h3>
                <p>
                  {
                    propertyForLease(
                      s,
                      s.leases.find((l) => l.id === i.leaseId)!,
                    ).name
                  }
                </p>
                <p>Lease {i.leaseId}</p>
              </div>
              <KV
                items={[
                  ['Issue date', i.issued],
                  ['Due date', i.due],
                  ['Grace ends', addDays(i.due, s.leases.find((l) => l.id === i.leaseId)!.grace)],
                  ['Rental period', i.period + ' — ' + i.periodEnd],
                  ['Currency', invoiceCurrency(i)],
                ]}
              />
            </div>
            <table>
              <thead>
                <tr>
                  <th>Description</th>
                  <th className="numeric">Amount</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ['Rent for ' + i.period, i.rent],
                  ['Other charges', i.other],
                  ['One-time late fee', i.late],
                  ...i.adjustments.map((a) => [a.reason, a.amount]),
                ].map(([label, value], n) => (
                  <tr key={n}>
                    <td>{label}</td>
                    <td className="numeric">{money(Number(value), invoiceCurrency(i))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="invoice-totals">
              <KV
                items={[
                  ['Invoice total', money(invoiceTotal(i), invoiceCurrency(i))],
                  ['Allocated payments', money(i.paid, invoiceCurrency(i))],
                  [
                    'Outstanding balance',
                    <strong key="balance">{money(balance(i), invoiceCurrency(i))}</strong>,
                  ],
                ]}
              />
            </div>
            <Alert>
              Cash is recorded by your landlord. This portal does not collect online payments.
            </Alert>
          </div>
          <Card title="Allocation history">
            {s.payments
              .filter((p) => p.allocations.some((a) => a.invoiceId === i.id))
              .map((p) => (
                <Link key={p.id} className="list-item" href={'/payments/' + p.id}>
                  <Banknote size={20} />
                  <div>
                    <strong>{p.id}</strong>
                    <p>
                      {p.date} · {p.reversed ? 'Reversed' : 'Cash receipt'}
                    </p>
                  </div>
                  <strong className="push-right">
                    {money(
                      p.allocations
                        .filter((a) => a.invoiceId === i.id)
                        .reduce((a, x) => a + x.amount, 0),
                      p.currency,
                    )}
                  </strong>
                </Link>
              ))}
          </Card>
        </>
      ) : (
        <>
          <PageHeading
            eyebrow="RENT & BILLING"
            title="Invoices"
            description="Track issued rent, partial payments and overdue balances."
          >
            {editable && (
              <Button onClick={() => open({ kind: 'invoice' })}>
                <Plus size={17} />
                Issue sample invoice
              </Button>
            )}
          </PageHeading>
          <div className="metrics-grid three">
            <Metric
              label="Outstanding balance"
              value={money(
                rows.reduce((a, i) => a + balance(i), 0),
                currency,
              )}
              detail="Selected currency and status"
              icon={<Clock3 size={20} />}
            />
            <Metric
              label="Paid invoices"
              value={rows.filter((i) => invoiceStatus(i) === 'Paid').length}
              detail="Fully allocated invoices"
              icon={<CheckCircle2 size={20} />}
            />
            <Metric
              label="Overdue invoices"
              value={rows.filter((i) => i.due < DEMO_DATE && balance(i) > 0).length}
              detail="Unpaid past the due date"
              tone="amber"
              icon={<FileText size={20} />}
            />
          </div>
          <Card>
            <DataTable
              rows={rows}
              placeholder="Search invoice or tenant…"
              filters={
                <>
                  <Select
                    aria-label="Invoice currency"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as Currency)}
                  >
                    <option>UGX</option>
                    <option>USD</option>
                    <option>RWF</option>
                  </Select>
                  <Select
                    aria-label="Invoice status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    {[
                      'All',
                      'Upcoming',
                      'Due today',
                      'Within grace',
                      'Overdue',
                      'Part paid',
                      'Paid',
                      'Waived',
                      'Voided',
                    ].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </Select>
                </>
              }
              columns={[
                {
                  label: 'Invoice',
                  value: (i) => i.id,
                  render: (i) => (
                    <Link className="text-link" href={'/invoices/' + i.id}>
                      <strong>{i.id}</strong>
                      <small>{i.period.slice(0, 7)}</small>
                    </Link>
                  ),
                },
                {
                  label: 'Tenant',
                  render: (i) => (
                    <span>
                      {i.tenantName}
                      <small>
                        {
                          propertyForLease(
                            s,
                            s.leases.find((l) => l.id === i.leaseId)!,
                          ).name
                        }
                      </small>
                    </span>
                  ),
                },
                { label: 'Due date', render: (i) => i.due, value: (i) => i.due },
                {
                  label: 'Total',
                  render: (i) => money(invoiceTotal(i), currency),
                  className: 'numeric',
                  value: (i) => invoiceTotal(i),
                },
                {
                  label: 'Balance',
                  render: (i) => <strong>{money(balance(i), currency)}</strong>,
                  value: (i) => balance(i),
                  className: 'numeric',
                },
                { label: 'Status', render: (i) => <Badge>{invoiceStatus(i)}</Badge> },
              ]}
            />
          </Card>
          <Alert>
            Scheduled billing, single-fee enforcement and authoritative adjustments will run in the
            backend. These are sample invoice records.
          </Alert>
        </>
      )}
      {node}
    </>
  );
}
function HomeLogo() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    >
      <path d="m3 10 9-7 9 7v11H3Z" />
      <path d="M9 21v-8h6v8" />
    </svg>
  );
}
export function Payments({ detail }: { detail?: string }) {
  const { state: s, session, change, notify } = useStore();
  const { open, node } = useEditor();
  const [tab, setTab] = useState('Cash receipts'),
    [currency, setCurrency] = useState<Currency>('UGX');
  const p = s.payments.find((p) => p.id === detail);
  const editable = canFinance(session!.role);
  const rows = s.payments
    .filter((p) => p.currency === currency)
    .map((p) => ({ ...p, tenantName: s.tenants.find((t) => t.id === p.tenantId)?.name }));
  async function apply(id: string) {
    try {
      await change({ type: 'apply-funds', paymentId: id });
    } catch (e) {
      notify((e as Error).message);
    }
  }
  if (detail && !p) return <Empty title="Receipt unavailable" />;
  return (
    <>
      {p ? (
        <>
          <Link href="/payments" className="back-link">
            Cash records / {p.id}
          </Link>
          <PageHeading
            title={'Cash receipt ' + p.id}
            description="A record of cash received, its allocation and available funds."
          >
            <ExportButtons
              name={p.id}
              rows={[
                ['Receipt', 'Tenant', 'Date', 'Cash', 'Currency', 'Reference'],
                [
                  p.id,
                  s.tenants.find((t) => t.id === p.tenantId)?.name ?? '',
                  p.date,
                  p.amount,
                  p.currency,
                  p.reference,
                ],
              ]}
            />
            {editable && (
              <div className="inline-actions">
                <Button
                  variant="secondary"
                  onClick={() => open({ kind: 'correction', targetId: p.id })}
                >
                  Refund / reverse
                </Button>
                <Button
                  variant="secondary"
                  onClick={async () => {
                    try {
                      await change({ type: 'resend', paymentId: p.id });
                    } catch (e) {
                      notify((e as Error).message);
                    }
                  }}
                >
                  Receipt message preview
                </Button>
              </div>
            )}
          </PageHeading>
          <Card title={s.accounts[0].name} subtitle="Sample cash receipt · frontend preview">
            <div className="receipt-amount">
              <span>Cash received</span>
              <strong>{money(p.amount, p.currency)}</strong>
              <Badge>{p.reversed ? 'Reversed' : 'Recorded'}</Badge>
            </div>
            <KV
              items={[
                ['Tenant', s.tenants.find((t) => t.id === p.tenantId)?.name],
                ['Building', s.properties.find((x) => x.id === p.propertyId)?.name],
                ['Received on', p.date],
                ['Cash reference', p.reference],
                [
                  'Purpose',
                  p.kind === 'Advance'
                    ? 'Designated advance · ' + p.period
                    : 'Ordinary rent / credit',
                ],
                ['Unallocated funds', money(creditAvailable(s, p), p.currency)],
                ['Refunded', money(p.refund, p.currency)],
              ]}
            />
            <h3>Invoice allocation</h3>
            {p.allocations.length ? (
              <KV items={p.allocations.map((x) => [x.invoiceId, money(x.amount, p.currency)])} />
            ) : (
              <p className="muted">No allocations. Funds remain reserved or available as credit.</p>
            )}
            <Alert>
              Allocations follow rent, other charges, then late fee. Deposits are not included.
            </Alert>
          </Card>
        </>
      ) : (
        <>
          <PageHeading
            eyebrow="CASH & ALLOCATIONS"
            title="Cash records"
            description="Record cash, review receipts and keep credit separate from future advances."
          >
            {editable && (
              <Button onClick={() => open({ kind: 'payment' })}>
                <Plus size={17} />
                Record cash
              </Button>
            )}
          </PageHeading>
          <div className="metrics-grid three">
            <Metric
              label="Net recorded cash"
              value={money(
                rows.filter((p) => !p.reversed).reduce((a, p) => a + p.amount - p.refund, 0),
                currency,
              )}
              detail="Reversed receipts excluded"
              icon={<Banknote size={20} />}
            />
            <Metric
              label="Ordinary credit"
              value={money(
                rows
                  .filter((p) => p.kind === 'Ordinary')
                  .reduce((a, p) => a + creditAvailable(s, p), 0),
                currency,
              )}
              detail="Scoped to tenant and building"
              icon={<Wallet size={20} />}
            />
            <Metric
              label="Designated advances"
              value={money(
                rows
                  .filter((p) => p.kind === 'Advance')
                  .reduce((a, p) => a + creditAvailable(s, p), 0),
                currency,
              )}
              detail="Reserved for future periods"
              tone="blue"
              icon={<ArrowDownLeft size={20} />}
            />
          </div>
          <div className="tabs">
            {['Cash receipts', 'Ordinary credit', 'Future advances'].map((t) => (
              <button className={tab === t ? 'active' : ''} key={t} onClick={() => setTab(t)}>
                {t}
              </button>
            ))}
          </div>
          <Card>
            <DataTable
              rows={rows.filter(
                (p) =>
                  tab === 'Cash receipts' ||
                  ((tab === 'Ordinary credit' ? p.kind === 'Ordinary' : p.kind === 'Advance') &&
                    creditAvailable(s, p) > 0),
              )}
              filters={
                <Select
                  aria-label="Cash currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as Currency)}
                >
                  <option>UGX</option>
                  <option>USD</option>
                  <option>RWF</option>
                </Select>
              }
              placeholder="Search receipt, tenant or reference…"
              columns={[
                {
                  label: 'Receipt / tenant',
                  value: (p) => p.id,
                  render: (p) => (
                    <Link className="text-link" href={'/payments/' + p.id}>
                      <strong>{p.id}</strong>
                      <small>{p.tenantName}</small>
                    </Link>
                  ),
                },
                {
                  label: 'Building',
                  render: (p) => s.properties.find((x) => x.id === p.propertyId)?.name,
                },
                { label: 'Date', render: (p) => p.date, value: (p) => p.date },
                {
                  label: tab === 'Cash receipts' ? 'Cash amount' : 'Available funds',
                  render: (p) => (
                    <strong>
                      {money(
                        tab === 'Cash receipts' ? p.amount : creditAvailable(s, p),
                        p.currency,
                      )}
                    </strong>
                  ),
                  className: 'numeric',
                },
                {
                  label: 'Purpose / status',
                  render: (p) => (
                    <span>
                      <Badge>
                        {p.reversed
                          ? 'Reversed'
                          : p.kind === 'Advance'
                            ? 'Future advance'
                            : 'Cash recorded'}
                      </Badge>
                      {p.period && <small>Reserved {p.period}</small>}
                    </span>
                  ),
                },
                {
                  label: 'Actions',
                  render: (p) =>
                    tab !== 'Cash receipts' && editable ? (
                      <Button variant="ghost" onClick={() => apply(p.id)}>
                        Apply funds
                      </Button>
                    ) : (
                      <Link className="text-link" href={'/payments/' + p.id}>
                        View receipt
                      </Link>
                    ),
                },
              ]}
            />
          </Card>
          <Alert>
            Ordinary credit and designated advances never move between landlord accounts, tenants,
            buildings or currencies.
          </Alert>
        </>
      )}
      {node}
    </>
  );
}
export function Deposits() {
  const { state: s, session } = useStore();
  const { open, node } = useEditor();
  const [tab, setTab] = useState('Deposit accounts');
  const editable = canFinance(session!.role);
  return (
    <>
      <PageHeading
        eyebrow="SEPARATE DEPOSIT LEDGER"
        title="Security deposits"
        description="Receipts, deductions, refunds and linked renewal carryovers."
      >
        {editable && (
          <Button onClick={() => open({ kind: 'deposit' })}>
            <Plus size={17} />
            Deposit entry
          </Button>
        )}
      </PageHeading>
      <Alert>
        Security deposits are held separately from rent, ordinary credit and advance funds.
        Carryovers create paired transfer entries without new cash.
      </Alert>
      <div className="tabs">
        {['Deposit accounts', 'Transaction history'].map((t) => (
          <button key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      <Card>
        {tab === 'Deposit accounts' ? (
          <DataTable
            rows={s.leases}
            columns={[
              {
                label: 'Lease / tenant',
                render: (l) => (
                  <Link className="text-link" href={'/leases/' + l.id}>
                    <strong>{s.tenants.find((t) => t.id === l.tenantId)?.name}</strong>
                    <small>{l.id}</small>
                  </Link>
                ),
              },
              { label: 'Building / unit', render: (l) => <LeaseLabel lease={l} /> },
              {
                label: 'Expected',
                render: (l) => money(l.deposit, propertyForLease(s, l).currency),
                className: 'numeric',
              },
              {
                label: 'Held balance',
                render: (l) => (
                  <strong>{money(depositHeld(s, l.id), propertyForLease(s, l).currency)}</strong>
                ),
                className: 'numeric',
              },
              {
                label: 'Actions',
                render: (l) =>
                  editable ? (
                    <div className="inline-actions">
                      <Button
                        variant="ghost"
                        onClick={() => open({ kind: 'deposit', parentId: l.id })}
                      >
                        Entry
                      </Button>
                      {session!.role === 'Landlord' &&
                        s.leases.some((x) => x.predecessor === l.id) && (
                          <Button
                            variant="ghost"
                            onClick={() => open({ kind: 'transfer', targetId: l.id })}
                          >
                            Carryover
                          </Button>
                        )}
                    </div>
                  ) : (
                    <Badge tone="neutral">Read only</Badge>
                  ),
              },
            ]}
          />
        ) : (
          <DataTable
            rows={[...s.deposits].reverse()}
            columns={[
              {
                label: 'Entry',
                render: (d) => (
                  <span>
                    <strong>{d.id}</strong>
                    <small>{d.date}</small>
                  </span>
                ),
              },
              { label: 'Lease', render: (d) => d.leaseId },
              {
                label: 'Transaction',
                render: (d) => (
                  <Badge tone={['Receipt', 'Transfer in'].includes(d.kind) ? 'green' : 'neutral'}>
                    {d.kind}
                  </Badge>
                ),
              },
              {
                label: 'Amount',
                render: (d) =>
                  money(
                    d.amount,
                    propertyForLease(
                      s,
                      s.leases.find((l) => l.id === d.leaseId)!,
                    ).currency,
                  ),
                className: 'numeric',
              },
              { label: 'Reason', render: (d) => d.reason },
            ]}
          />
        )}
      </Card>
      {node}
    </>
  );
}
export function MoveOuts() {
  const { state: s, session } = useStore();
  const editable = canEdit(session!.role);
  const { open, node } = useEditor();
  return (
    <>
      <PageHeading
        eyebrow="CONTROLLED TENANCY CLOSURE"
        title="Move-outs"
        description="Review actual vacancy, final balances, funds and deposits before closing."
      >
        {editable && (
          <Button onClick={() => open({ kind: 'moveout' })}>
            <Plus size={17} />
            Start review
          </Button>
        )}
      </PageHeading>
      <Card>
        {s.moveOuts.length ? (
          <DataTable
            rows={s.moveOuts}
            columns={[
              {
                label: 'Review / lease',
                render: (m) => (
                  <span>
                    <strong>{m.id}</strong>
                    <small>{m.leaseId}</small>
                  </span>
                ),
              },
              { label: 'Notice', render: (m) => m.notice },
              { label: 'Actually vacated', render: (m) => m.vacated || 'Not recorded' },
              {
                label: 'Checklist',
                render: (m) =>
                  [m.inspection, m.keys, m.reviewed].filter(Boolean).length + '/3 complete',
              },
              { label: 'Status', render: (m) => <Badge>{m.status}</Badge> },
              {
                label: 'Actions',
                render: (m) =>
                  editable ? (
                    <Button
                      variant="ghost"
                      onClick={() => open({ kind: 'moveout', targetId: m.leaseId })}
                    >
                      Review
                    </Button>
                  ) : (
                    <span className="muted">Read only</span>
                  ),
              },
            ]}
          />
        ) : (
          <Empty
            title="No move-out reviews yet"
            description="Begin a review when a tenant gives notice. Units become vacant only after controlled closure."
            action={
              editable ? (
                <Button onClick={() => open({ kind: 'moveout' })}>Begin review</Button>
              ) : undefined
            }
          />
        )}
      </Card>
      {node}
    </>
  );
}
export function Expenses() {
  const { state: s, session } = useStore();
  const { open, node } = useEditor();
  const [status, setStatus] = useState('All'),
    [currency, setCurrency] = useState<Currency>('UGX'),
    [detail, setDetail] = useState<Expense | null>(null);
  const rows = s.expenses.filter(
    (e) =>
      (status === 'All' || e.status === status) &&
      s.properties.find((p) => p.id === e.propertyId)?.currency === currency,
  );
  return (
    <>
      <PageHeading
        eyebrow="BUILDING OPERATING COSTS"
        title="Expenses"
        description="Capture building costs and keep authorization clear."
      >
        {(canEdit(session!.role) || canFinance(session!.role)) && (
          <Button onClick={() => open({ kind: 'expense' })}>
            <Plus size={17} />
            Record expense
          </Button>
        )}
      </PageHeading>
      <div className="metrics-grid three">
        <Metric
          label="Authorized expenses"
          value={money(
            rows.filter((e) => e.status === 'Authorized').reduce((a, e) => a + e.amount, 0),
            currency,
          )}
          detail="Selected currency and filter"
          icon={<ShieldCheck size={20} />}
        />
        <Metric
          label="Awaiting approval"
          value={rows.filter((e) => e.status === 'Pending').length}
          detail="Landlord decision required"
          icon={<Clock3 size={20} />}
          tone="amber"
        />
        <Metric
          label="Expense records"
          value={rows.length}
          detail="Recorded in this account"
          icon={<FileText size={20} />}
        />
      </div>
      <Card>
        <DataTable
          rows={rows.map((e) => ({
            ...e,
            propertyName: s.properties.find((p) => p.id === e.propertyId)?.name,
          }))}
          filters={
            <>
              <Select
                aria-label="Expense currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as Currency)}
              >
                <option>UGX</option>
                <option>USD</option>
                <option>RWF</option>
              </Select>
              <Select
                aria-label="Expense status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                {['All', 'Authorized', 'Pending', 'Rejected'].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </Select>
            </>
          }
          columns={[
            {
              label: 'Expense',
              value: (e) => e.date,
              render: (e) => (
                <button className="text-link align-left" onClick={() => setDetail(e)}>
                  <strong>{e.category}</strong>
                  <small>
                    {e.id} · {e.date}
                  </small>
                </button>
              ),
            },
            { label: 'Building', render: (e) => e.propertyName },
            { label: 'Vendor', render: (e) => e.vendor },
            {
              label: 'Amount',
              render: (e) => money(e.amount, currency),
              className: 'numeric',
              value: (e) => e.amount,
            },
            { label: 'Submitted by', render: (e) => e.submittedBy },
            { label: 'Status', render: (e) => <Badge>{e.status}</Badge> },
          ]}
        />
      </Card>
      {detail && (
        <Drawer title={detail.id} onClose={() => setDetail(null)}>
          <KV
            items={[
              ['Building', s.properties.find((p) => p.id === detail.propertyId)?.name],
              ['Description', detail.description],
              ['Vendor', detail.vendor],
              ['Date', detail.date],
              ['Amount', money(detail.amount, currency)],
              ['Status', <Badge key="status">{detail.status}</Badge>],
            ]}
          />
          <h3>Evidence metadata</h3>
          {detail.evidence.length ? (
            detail.evidence.map((f) => (
              <p key={f.name}>
                {f.name} · {f.size} bytes · not uploaded
              </p>
            ))
          ) : (
            <p className="muted">No sample attachment.</p>
          )}
        </Drawer>
      )}
      {node}
    </>
  );
}
export function Approvals() {
  const { state: s, session, change } = useStore();
  const [decision, setDecision] = useState<{ id: string; name: string; approved: boolean } | null>(
      null,
    ),
    [showAll, setShowAll] = useState(false);
  const expenses = s.expenses.filter((e) => showAll || e.status === 'Pending');
  const requests = s.requests.filter((r) => showAll || r.status === 'Pending');
  const landlord = session!.role === 'Landlord';
  const rows = [
    ...expenses.map((e) => ({
      id: e.id,
      name: e.description,
      type: 'Expense authorization',
      by: e.submittedBy,
      amount: e.amount,
      currency: s.properties.find((p) => p.id === e.propertyId)!.currency,
      status: e.status,
      reason: e.vendor,
    })),
    ...requests.map((r) => ({
      id: r.id,
      name: r.targetId,
      type: r.type,
      by: r.by,
      amount: r.amount,
      currency:
        s.payments.find((p) => p.id === r.targetId)?.currency ??
        (s.leases.find(
          (l) => l.id === (s.invoices.find((i) => i.id === r.targetId)?.leaseId ?? r.targetId),
        )
          ? propertyForLease(
              s,
              s.leases.find(
                (l) =>
                  l.id === (s.invoices.find((i) => i.id === r.targetId)?.leaseId ?? r.targetId),
              )!,
            ).currency
          : s.accounts[0].currency),
      status: r.status,
      reason: r.reason,
    })),
  ];
  return (
    <>
      <PageHeading
        eyebrow="DECISIONS & AUTHORITY"
        title="Approvals"
        description={
          landlord
            ? 'Review staff requests and record a decision with a reason.'
            : 'Track requests submitted for your landlord’s decision.'
        }
      />
      <Alert>
        Landlords may confirm their own corrections with an explicit reason. Staff requests always
        require the landlord’s decision.
      </Alert>
      <Card>
        <DataTable
          rows={rows}
          filters={
            <label className="confirm compact">
              <input
                type="checkbox"
                checked={showAll}
                onChange={(e) => setShowAll(e.target.checked)}
              />
              Include decided requests
            </label>
          }
          columns={[
            {
              label: 'Request',
              render: (r) => (
                <span>
                  <strong>{r.type}</strong>
                  <small>
                    {r.id} · {r.name}
                  </small>
                </span>
              ),
            },
            { label: 'Submitted by', render: (r) => r.by },
            { label: 'Reason / vendor', render: (r) => r.reason },
            {
              label: 'Amount',
              render: (r) => (r.amount ? money(r.amount, r.currency) : '—'),
              className: 'numeric',
            },
            { label: 'Status', render: (r) => <Badge>{r.status}</Badge> },
            {
              label: 'Decision',
              render: (r) =>
                landlord && r.status === 'Pending' ? (
                  <div className="inline-actions">
                    <Button
                      variant="ghost"
                      onClick={() => setDecision({ id: r.id, name: r.type, approved: true })}
                    >
                      Approve
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => setDecision({ id: r.id, name: r.type, approved: false })}
                    >
                      Reject
                    </Button>
                  </div>
                ) : (
                  'Awaiting / recorded'
                ),
            },
          ]}
        />
      </Card>
      {decision && (
        <Drawer
          title={(decision.approved ? 'Approve ' : 'Reject ') + decision.name}
          onClose={() => setDecision(null)}
        >
          <Form
            onCancel={() => setDecision(null)}
            submit="Confirm decision"
            confirm="I confirm this landlord decision and the audit reason."
            onSubmit={async (f) => {
              await change({
                type: 'decision',
                targetId: decision.id,
                approved: decision.approved,
                reason: String(f.get('reason') ?? ''),
              });
              setDecision(null);
            }}
          >
            <Field label="Decision reason">
              <textarea name="reason" rows={3} required />
            </Field>
          </Form>
        </Drawer>
      )}
    </>
  );
}
