'use client';
import Link from 'next/link';
import { useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  CalendarDays,
  Check,
  ChevronRight,
  Clock3,
  DoorOpen,
  FileText,
  Home,
  Landmark,
  Plus,
  Users,
  Wallet,
} from 'lucide-react';
import { useStore } from './store';
import {
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  Empty,
  KV,
  Metric,
  PageHeading,
  Select,
} from './ui';
import { Editor, type EditorProps } from './editors';
import {
  addDays,
  balance,
  canEdit,
  canFinance,
  creditAvailable,
  DEMO_DATE,
  depositHeld,
  invoiceStatus,
  money,
  propertyForLease,
  schedule,
} from '@/lib/domain';
import type { Currency, Lease, Property, Section } from '@/lib/types';
type Open = (editor: Omit<EditorProps, 'onClose'>) => void;
export function useEditor() {
  const [edit, setEdit] = useState<Omit<EditorProps, 'onClose'> | null>(null);
  return {
    open: setEdit,
    node: edit ? (
      <Editor
        key={edit.kind + (edit.targetId ?? '') + (edit.parentId ?? '')}
        {...edit}
        onClose={() => setEdit(null)}
      />
    ) : null,
  };
}
export function TenantName({ id }: { id: string }) {
  const { state } = useStore();
  return (
    <Link className="text-link" href={'/tenants/' + id}>
      {state.tenants.find((t) => t.id === id)?.name ?? 'Tenant'}
    </Link>
  );
}
export function LeaseLabel({ lease }: { lease: Lease }) {
  const { state: s } = useStore();
  const u = s.units.find((u) => u.id === lease.unitId),
    p = s.properties.find((p) => p.id === u?.propertyId);
  return (
    <span>
      {p?.name}
      <small>Unit {u?.name}</small>
    </span>
  );
}
export function Dashboard() {
  const { state: s, session } = useStore();
  const { open, node } = useEditor();
  const [currency, setCurrency] = useState<Currency>('UGX');
  const assistant = session!.role === 'Assistant',
    tenant = session!.role === 'Tenant',
    coowner = session!.role === 'Co-owner';
  const properties = s.properties.filter((p) => p.currency === currency),
    pids = new Set(properties.map((p) => p.id));
  const leases = s.leases.filter((l) => pids.has(propertyForLease(s, l).id));
  const invoices = s.invoices.filter((i) => leases.some((l) => l.id === i.leaseId));
  const payments = s.payments.filter(
    (p) => p.currency === currency && !p.reversed && p.date >= '2026-11-01' && p.date <= DEMO_DATE,
  );
  const cash = payments.reduce((a, p) => a + p.amount - p.refund, 0);
  const due = invoices.reduce((a, i) => a + balance(i), 0);
  const units = s.units.filter((u) => pids.has(u.propertyId));
  const occupied = units.filter((u) =>
    leases.some((l) => l.unitId === u.id && l.status === 'Active'),
  ).length;
  const expenses = s.expenses
    .filter(
      (e) =>
        pids.has(e.propertyId) &&
        e.status === 'Authorized' &&
        e.date >= '2026-11-01' &&
        e.date <= DEMO_DATE,
    )
    .reduce((a, e) => a + e.amount, 0);
  const account = s.accounts[0];
  const firstName = tenant ? s.tenants[0]?.name.split(' ')[0] : account?.principal.split(' ')[0];
  const expiring = leases.filter(
    (l) => l.status === 'Active' && l.end && l.end <= addDays(DEMO_DATE, 60),
  );
  const holds = s.deposits
    .filter((d) => leases.some((l) => l.id === d.leaseId))
    .reduce((a, d) => a + (['Receipt', 'Transfer in'].includes(d.kind) ? d.amount : -d.amount), 0);
  return (
    <>
      <PageHeading
        eyebrow={tenant ? 'YOUR RENTAL HOME' : undefined}
        title={'Good morning, ' + (firstName ?? 'there') + '.'}
        description={
          tenant
            ? 'Your lease, rent and payment records in one place.'
            : 'Here’s what’s happening across your rental properties.'
        }
      >
        <Select
          aria-label="Dashboard currency"
          value={currency}
          onChange={(e) => setCurrency(e.target.value as Currency)}
        >
          <option>UGX</option>
          <option>USD</option>
        </Select>
        {canFinance(session!.role) && (
          <Button onClick={() => open({ kind: 'payment' })}>
            <Plus size={17} />
            Record cash
          </Button>
        )}
      </PageHeading>
      <div className="period-label">
        <CalendarDays size={15} />
        November 2026 <span>Sample workspace · as of 21 Nov</span>
      </div>
      <div className="metrics-grid">
        {assistant ? (
          <>
            <Metric
              label="Properties"
              value={s.properties.length}
              detail="Within your property grant"
              icon={<Building2 size={20} />}
            />
            <Metric
              label="Occupied units"
              value={occupied}
              detail={'Of ' + units.length + ' granted units'}
              icon={<Home size={20} />}
            />
            <Metric
              label="Active leases"
              value={leases.filter((l) => l.status === 'Active').length}
              detail="Current tenancies"
              icon={<FileText size={20} />}
            />
            <Metric
              label="Identity checks"
              value={s.tenants.filter((t) => t.identity === 'Pending').length}
              detail="Verification outstanding"
              icon={<Users size={20} />}
            />
          </>
        ) : tenant ? (
          <>
            <Metric
              label="Rent balance"
              value={money(due, currency)}
              detail={due ? 'Review your outstanding invoices' : 'All issued invoices are paid'}
              icon={<Wallet size={20} />}
            />
            <Metric
              label="Cash recorded"
              value={money(cash, currency)}
              detail="Recorded by your landlord"
              icon={<Landmark size={20} />}
            />
            <Metric
              label="Security deposit"
              value={money(holds, currency)}
              detail="Held separately from rent"
              icon={<Home size={20} />}
            />
            <Metric
              label="Current lease"
              value={leases.find((l) => l.status === 'Active')?.end ?? 'No lease'}
              detail="Lease end date"
              icon={<CalendarDays size={20} />}
            />
          </>
        ) : (
          <>
            <Metric
              label="Cash received"
              value={money(cash, currency)}
              detail="Net of recorded cash refunds"
              icon={<Wallet size={20} />}
            />
            <Metric
              label="Outstanding rent & charges"
              value={money(due, currency)}
              detail={invoices.filter((i) => balance(i) > 0).length + ' unpaid invoices'}
              tone="amber"
              icon={<Clock3 size={20} />}
            />
            <Metric
              label="Occupancy"
              value={units.length ? Math.round((occupied / units.length) * 100) + '%' : '—'}
              detail={occupied + ' of ' + units.length + ' units occupied'}
              icon={<Building2 size={20} />}
            />
            <Metric
              label="Authorized expenses"
              value={money(expenses, currency)}
              detail="Pending expenses excluded"
              tone="blue"
              icon={<Landmark size={20} />}
            />
          </>
        )}
      </div>
      {tenant ? (
        <>
          <Card title="Your current home">
            {leases
              .filter((l) => l.status === 'Active')
              .map((l) => (
                <div className="tenant-home" key={l.id}>
                  <div className="property-art art-1">
                    <Building2 size={64} />
                  </div>
                  <div>
                    <Badge>Active lease</Badge>
                    <h2>{propertyForLease(s, l).name}</h2>
                    <p>
                      {propertyForLease(s, l).address} · Unit{' '}
                      {s.units.find((u) => u.id === l.unitId)?.name}
                    </p>
                    <KV
                      items={[
                        [l.cycle + ' rent', money(l.rent, propertyForLease(s, l).currency)],
                        ['Lease dates', l.start + ' — ' + l.end],
                      ]}
                    />
                    <Link className="button secondary" href={'/leases/' + l.id}>
                      View lease
                    </Link>
                  </div>
                </div>
              ))}
          </Card>
          <div className="two-columns">
            <Card title="Outstanding invoices">
              <InvoiceSummary invoices={invoices.filter((i) => balance(i) > 0)} />
            </Card>
            <Card title="Recent notices">
              {s.notices.slice(0, 3).map((n) => (
                <div className="list-item" key={n.id}>
                  <div className="list-icon">
                    <FileText size={18} />
                  </div>
                  <div>
                    <strong>{n.type}</strong>
                    <p>{n.text}</p>
                  </div>
                </div>
              ))}
            </Card>
          </div>
        </>
      ) : (
        <>
          <div className="dashboard-primary">
            <Card
              title={assistant ? 'Portfolio occupancy' : 'Cash collection'}
              subtitle={
                assistant
                  ? 'Properties within your operational grant'
                  : 'Cumulative cash recorded · November 2026'
              }
              action={<Badge tone="neutral">{currency}</Badge>}
            >
              {assistant ? (
                <div className="occupancy-overview">
                  <Building2 size={42} />
                  <strong>
                    {occupied} / {units.length}
                  </strong>
                  <p>units currently occupied</p>
                  <span>Financial records require an explicit financial grant.</span>
                </div>
              ) : (
                <>
                  <div className="chart-summary">
                    <strong>{money(cash, currency)}</strong>
                    <span className="muted">cash received</span>
                  </div>
                  <CollectionChart payments={payments} />
                </>
              )}
            </Card>
            <Card title="Needs your attention" subtitle="A clear view of the next steps">
              {!assistant && (
                <Link className="attention-item" href="/invoices">
                  <span className="list-icon amber">
                    <Clock3 size={19} />
                  </span>
                  <div>
                    <strong>Outstanding invoices</strong>
                    <p>{invoices.filter((i) => balance(i) > 0).length} invoices need follow-up</p>
                  </div>
                  <ChevronRight size={17} />
                </Link>
              )}
              <Link className="attention-item" href="/leases">
                <span className="list-icon blue">
                  <CalendarDays size={19} />
                </span>
                <div>
                  <strong>Leases ending soon</strong>
                  <p>{expiring.length} within the next 60 days</p>
                </div>
                <ChevronRight size={17} />
              </Link>
              {!coowner && (
                <>
                  <Link className="attention-item" href="/approvals">
                    <span className="list-icon teal">
                      <Check size={19} />
                    </span>
                    <div>
                      <strong>Awaiting approval</strong>
                      <p>
                        {s.expenses.filter((e) => e.status === 'Pending').length +
                          s.requests.filter((r) => r.status === 'Pending').length}{' '}
                        requests to review
                      </p>
                    </div>
                    <ChevronRight size={17} />
                  </Link>
                  <Link className="attention-item" href="/notifications">
                    <span className="list-icon rose">
                      <AlertCircle size={19} />
                    </span>
                    <div>
                      <strong>Message follow-up</strong>
                      <p>
                        {s.notices.filter((n) => ['Failed', 'Unknown'].includes(n.status)).length}{' '}
                        failed or unknown attempts
                      </p>
                    </div>
                    <ChevronRight size={17} />
                  </Link>
                </>
              )}
              <div className="attention-note">
                Lease expiry is visible here. Expiry SMS is outside the approved launch scope.
              </div>
            </Card>
          </div>
          <Card
            title="Property performance"
            subtitle="Rent cash and occupancy for your selected currency"
            action={
              <Link className="text-link" href="/properties">
                View properties
              </Link>
            }
          >
            <div className="performance-grid">
              {properties.map((p, i) => {
                const pu = units.filter((u) => u.propertyId === p.id),
                  oc = pu.filter((u) =>
                    leases.some((l) => l.unitId === u.id && l.status === 'Active'),
                  ).length;
                const received = payments
                  .filter((x) => x.propertyId === p.id)
                  .reduce((a, x) => a + x.amount - x.refund, 0);
                return (
                  <Link href={'/properties/' + p.id} className="performance-property" key={p.id}>
                    <div className={'mini-art art-' + (i + 1)}>
                      <Building2 size={25} />
                    </div>
                    <div className="between">
                      <strong>{p.name}</strong>
                      <ChevronRight size={16} />
                    </div>
                    <p>{p.address}</p>
                    <div className="occupancy-track">
                      <i style={{ width: (pu.length ? (oc / pu.length) * 100 : 0) + '%' }} />
                    </div>
                    <div className="between muted">
                      <span>
                        {oc}/{pu.length} occupied
                      </span>
                      <strong>
                        {assistant ? 'Operational access' : money(received, currency)}
                      </strong>
                    </div>
                  </Link>
                );
              })}
            </div>
            {!properties.length && <Empty title="No properties in this currency" />}
          </Card>
          {!assistant && (
            <Card
              title="Recent cash receipts"
              subtitle="Your latest recorded collections"
              action={
                <Link className="text-link" href="/payments">
                  View all receipts
                </Link>
              }
            >
              <DataTable
                search={false}
                rows={[...payments].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4)}
                columns={[
                  {
                    label: 'Receipt',
                    render: (p) => (
                      <Link className="text-link" href={'/payments/' + p.id}>
                        {p.id}
                      </Link>
                    ),
                  },
                  {
                    label: 'Tenant',
                    render: (p) => s.tenants.find((t) => t.id === p.tenantId)?.name ?? 'Restricted',
                  },
                  {
                    label: 'Property',
                    render: (p) => s.properties.find((x) => x.id === p.propertyId)?.name,
                  },
                  { label: 'Date received', render: (p) => p.date },
                  {
                    label: 'Amount',
                    render: (p) => <strong>{money(p.amount, p.currency)}</strong>,
                    className: 'numeric',
                  },
                  { label: 'Method', render: () => <Badge tone="neutral">Cash</Badge> },
                ]}
              />
            </Card>
          )}
        </>
      )}
      {node}
    </>
  );
}
function InvoiceSummary({
  invoices,
}: {
  invoices: ReturnType<typeof useStore>['state']['invoices'];
}) {
  const { state: s } = useStore();
  return invoices.length ? (
    <div>
      {invoices.map((i) => (
        <Link key={i.id} className="list-item" href={'/invoices/' + i.id}>
          <div className="list-icon amber">
            <FileText size={18} />
          </div>
          <div>
            <strong>{i.id}</strong>
            <p>Due {i.due}</p>
          </div>
          <strong className="push-right">
            {money(
              balance(i),
              propertyForLease(
                s,
                s.leases.find((l) => l.id === i.leaseId)!,
              ).currency,
            )}
          </strong>
        </Link>
      ))}
    </div>
  ) : (
    <Empty title="You’re all caught up" description="No outstanding invoices in this currency." />
  );
}
function CollectionChart({
  payments,
}: {
  payments: ReturnType<typeof useStore>['state']['payments'];
}) {
  const amounts = [1, 5, 10, 15, 20, 25, 30].map((day) =>
    payments
      .filter((p) => Number(p.date.slice(8, 10)) <= day)
      .reduce((a, p) => a + p.amount - p.refund, 0),
  );
  const max = Math.max(...amounts, 1) * 1.15;
  const points = amounts.map((v, i) => 45 + i * 85 + ',' + (170 - (v / max) * 130)).join(' ');
  return (
    <div className="collection-chart">
      <svg
        viewBox="0 0 600 210"
        role="img"
        aria-label="Cumulative recorded cash during November, derived from the sample receipts"
      >
        <defs>
          <linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#0d9488" stopOpacity=".22" />
            <stop offset="1" stopColor="#0d9488" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[40, 85, 130, 170].map((y, i) => (
          <g key={y}>
            <line x1="45" x2="570" y1={y} y2={y} stroke="#e9eef0" strokeDasharray="4 4" />
            <text x="0" y={y + 4} fill="#829095" fontSize="12">
              {((max * (170 - y)) / 130 / 1000000).toFixed(1)}m
            </text>
          </g>
        ))}
        <polygon points={'45,170 ' + points + ' 555,170'} fill="url(#chart-fill)" />
        <polyline
          points={points}
          fill="none"
          stroke="#0d9488"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        {amounts.map((v, i) => (
          <circle
            key={i}
            cx={45 + i * 85}
            cy={170 - (v / max) * 130}
            r="4"
            fill="white"
            stroke="#0d9488"
            strokeWidth="2"
          />
        ))}
        {['01 Nov', '05 Nov', '10 Nov', '15 Nov', '20 Nov', '25 Nov', '30 Nov'].map((x, i) => (
          <text key={x} x={45 + i * 85} y="202" textAnchor="middle" fill="#829095" fontSize="12">
            {x}
          </text>
        ))}
      </svg>
    </div>
  );
}
export function Properties({ detail }: { detail?: string }) {
  const { state: s, session } = useStore();
  const { open, node } = useEditor();
  const [query, setQuery] = useState(''),
    [tab, setTab] = useState('Units'),
    [occupancy, setOccupancy] = useState('All'),
    [archive, setArchive] = useState('Active');
  const filteredProperties = s.properties
    .filter(
      (p) =>
        (archive === 'All' || (archive === 'Archived' ? p.archived : !p.archived)) &&
        (occupancy === 'All' ||
          (occupancy === 'With vacancies'
            ? s.units.some(
                (u) =>
                  u.propertyId === p.id &&
                  !s.leases.some((l) => l.unitId === u.id && l.status === 'Active'),
              )
            : !s.units.some(
                (u) =>
                  u.propertyId === p.id &&
                  !s.leases.some((l) => l.unitId === u.id && l.status === 'Active'),
              ))),
    )
    .filter((p) =>
      (
        p.name +
        ' ' +
        p.address +
        ' ' +
        p.owners
          .at(-1)!
          .shares.map((o) => o.party)
          .join(' ')
      )
        .toLowerCase()
        .includes(query.toLowerCase()),
    );
  const editable = canEdit(session!.role);
  const p = s.properties.find((p) => p.id === detail);
  if (detail && !p)
    return (
      <Empty
        title="Property unavailable"
        description="This property is not in your current account or granted scope."
      />
    );
  return (
    <>
      {p ? (
        <>
          <Link href="/properties" className="back-link">
            Properties / {p.name}
          </Link>
          <PageHeading title={p.name} description={p.address}>
            {editable && (
              <>
                <Button
                  variant="secondary"
                  onClick={() => open({ kind: 'property', targetId: p.id })}
                >
                  Edit property
                </Button>
                <Button onClick={() => open({ kind: 'unit', parentId: p.id })}>
                  <Plus size={16} />
                  Add unit
                </Button>
              </>
            )}
          </PageHeading>
          <div className="detail-summary">
            <div className="summary-avatar">
              <Building2 size={30} />
            </div>
            <KV
              items={[
                ['Property type', p.type],
                ['Currency', p.currency],
                [
                  'Ownership',
                  p.archived
                    ? 'Archived'
                    : p.owners.at(-1)!.shares.length === 1
                      ? 'Sole ownership'
                      : 'Joint ownership',
                ],
                ['Total units', s.units.filter((u) => u.propertyId === p.id).length],
              ]}
            />
          </div>
          <div className="tabs">
            {['Units', 'Ownership history'].map((t) => (
              <button key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
                {t}
              </button>
            ))}
          </div>
          {tab === 'Units' ? (
            <Card>
              <DataTable
                rows={s.units.filter((u) => u.propertyId === p.id)}
                columns={[
                  { label: 'Unit', value: (u) => u.name, render: (u) => <strong>{u.name}</strong> },
                  {
                    label: 'Bedrooms',
                    render: (u) => (
                      <span>
                        {u.bedrooms} bed · {u.bathrooms ?? 1} bath
                        <small>{u.floor || 'No floor / wing'}</small>
                      </span>
                    ),
                    value: (u) => u.bedrooms,
                  },
                  {
                    label: 'Rent / cycle',
                    render: (u) => money(u.rent, p.currency),
                    value: (u) => u.rent,
                    className: 'numeric',
                  },
                  {
                    label: 'Occupancy',
                    render: (u) => {
                      const l = s.leases.find((l) => l.unitId === u.id && l.status === 'Active');
                      return <Badge>{l ? 'Occupied' : u.reserved ? 'Reserved' : 'Vacant'}</Badge>;
                    },
                  },
                  {
                    label: 'Tenant',
                    render: (u) => {
                      const l = s.leases.find((l) => l.unitId === u.id && l.status === 'Active');
                      return l ? (
                        <TenantName id={l.tenantId} />
                      ) : (
                        <span className="muted">Available</span>
                      );
                    },
                  },
                  {
                    label: 'Actions',
                    render: (u) =>
                      editable ? (
                        <div className="inline-actions">
                          <Button
                            variant="ghost"
                            onClick={() => open({ kind: 'unit', targetId: u.id })}
                          >
                            Edit
                          </Button>
                          {!s.leases.some((l) => l.unitId === u.id && l.status === 'Active') && (
                            <Button
                              variant="ghost"
                              onClick={() => open({ kind: 'lease', parentId: u.id })}
                            >
                              Lease
                            </Button>
                          )}
                        </div>
                      ) : (
                        'View only'
                      ),
                  },
                ]}
              />
            </Card>
          ) : (
            <Card
              title="Effective ownership arrangements"
              subtitle="Past arrangements remain preserved."
              action={
                editable ? (
                  <Button onClick={() => open({ kind: 'ownership', targetId: p.id })}>
                    <Plus size={16} />
                    New arrangement
                  </Button>
                ) : undefined
              }
            >
              {[...p.owners].reverse().map((o, i) => (
                <div className="ownership-block" key={o.effective}>
                  <div className="between">
                    <strong>Effective {o.effective}</strong>
                    <Badge tone="neutral">{i === 0 ? 'Latest arrangement' : 'Historical'}</Badge>
                  </div>
                  <div className="shares-bar">
                    {o.shares.map((h, n) => (
                      <span
                        key={h.party}
                        style={{
                          width: h.percent + '%',
                          background: ['#0f8b80', '#75c4b3', '#b8e4d9', '#d6eee9'][n % 4],
                        }}
                      />
                    ))}
                  </div>
                  {o.shares.map((h, n) => (
                    <div className="share-display" key={h.party}>
                      <span className={'avatar color-' + n}>
                        {h.party
                          .split(' ')
                          .map((x) => x[0])
                          .join('')}
                      </span>
                      <div>
                        <strong>{h.party}</strong>
                        <p>
                          {h.party === s.accounts[0]?.principal
                            ? 'Operating landlord'
                            : 'Joint owner · economic share'}
                        </p>
                        {h.email && <p>{h.email}</p>}
                        {h.phone && <p>{h.phone}</p>}
                      </div>
                      <strong>{h.percent}%</strong>
                    </div>
                  ))}
                </div>
              ))}
            </Card>
          )}
        </>
      ) : (
        <>
          <PageHeading
            eyebrow="YOUR RENTAL PORTFOLIO"
            title="Properties"
            description="A clear picture of every property, unit and ownership arrangement."
          >
            {editable && (
              <Button onClick={() => open({ kind: 'property' })}>
                <Plus size={17} />
                Add property
              </Button>
            )}
          </PageHeading>
          <div className="property-overview">
            <strong>{s.properties.length} properties</strong>
            <span>{s.units.length} total units</span>
            <span>
              {
                s.units.filter((u) =>
                  s.leases.some((l) => l.unitId === u.id && l.status === 'Active'),
                ).length
              }{' '}
              occupied
            </span>
          </div>
          <div className="search-inline">
            <input
              aria-label="Search properties"
              placeholder="Search by property, location or owner…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="inline-actions">
              <Select
                aria-label="Property occupancy"
                value={occupancy}
                onChange={(e) => setOccupancy(e.target.value)}
              >
                {['All', 'With vacancies', 'Fully occupied'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
              <Select
                aria-label="Archived properties"
                value={archive}
                onChange={(e) => setArchive(e.target.value)}
              >
                {['Active', 'Archived', 'All'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            </div>
          </div>
          <div className="property-grid">
            {filteredProperties.map((p, i) => {
              const units = s.units.filter((u) => u.propertyId === p.id),
                oc = units.filter((u) =>
                  s.leases.some((l) => l.unitId === u.id && l.status === 'Active'),
                ).length;
              return (
                <Link className="property-card" href={'/properties/' + p.id} key={p.id}>
                  <div className={'property-art art-' + ((i % 3) + 1)}>
                    <BuildingScene />
                    <span className="property-art-tag">{p.type}</span>
                  </div>
                  <div className="property-card-body">
                    <div className="between">
                      <h2>{p.name}</h2>
                      <ChevronRight size={18} />
                    </div>
                    <p>{p.address}</p>
                    <div className="property-card-stats">
                      <div>
                        <strong>{units.length}</strong>
                        <span>Total units</span>
                      </div>
                      <div>
                        <strong>{oc}</strong>
                        <span>Occupied</span>
                      </div>
                      <div>
                        <strong>{units.length - oc}</strong>
                        <span>Unoccupied</span>
                      </div>
                    </div>
                    <div className="property-card-foot">
                      <Badge tone="neutral">
                        {p.archived
                          ? 'Archived'
                          : p.owners.at(-1)!.shares.length === 1
                            ? 'Sole ownership'
                            : 'Joint ownership'}
                      </Badge>
                      <span>{p.currency}</span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
          {s.properties.length > 0 && !filteredProperties.length && (
            <Card>
              <Empty
                title="No matching properties"
                description="Try another search, ownership name or occupancy filter."
              />
            </Card>
          )}
          {!s.properties.length && (
            <Empty
              title="Start your property portfolio"
              action={
                editable ? (
                  <Button onClick={() => open({ kind: 'property' })}>
                    Add your first property
                  </Button>
                ) : undefined
              }
            />
          )}
        </>
      )}
      {node}
    </>
  );
}
function BuildingScene() {
  return (
    <svg viewBox="0 0 400 170" aria-hidden="true">
      <path d="M0 155H400" stroke="currentColor" opacity=".2" />
      <path
        d="M100 155V65L150 40L205 65V155M205 155V25L265 8L320 25V155"
        stroke="currentColor"
        strokeWidth="2"
        fill="currentColor"
        fillOpacity=".09"
      />
      {[0, 1, 2].map((r) =>
        [0, 1, 2].map((c) => (
          <rect
            key={r + '-' + c}
            x={219 + c * 28}
            y={43 + r * 33}
            width="13"
            height="20"
            rx="1"
            fill="currentColor"
            opacity=".25"
          />
        )),
      )}
      {[0, 1].map((r) =>
        [0, 1, 2].map((c) => (
          <rect
            key={r + '-' + c}
            x={115 + c * 25}
            y={78 + r * 31}
            width="12"
            height="18"
            fill="currentColor"
            opacity=".25"
          />
        )),
      )}
      <rect x="144" y="131" width="18" height="24" fill="currentColor" opacity=".4" />
      <path
        d="M60 155V100M47 117L60 95L73 117M44 129L60 105L76 129M347 155V112M334 130L347 107L360 130"
        stroke="currentColor"
        strokeWidth="3"
        fill="none"
        opacity=".3"
      />
    </svg>
  );
}
export function Tenants({ detail }: { detail?: string }) {
  const { state: s, session } = useStore();
  const { open, node } = useEditor();
  const t = s.tenants.find((t) => t.id === detail);
  const [status, setStatus] = useState('All');
  if (detail && !t) return <Empty title="Tenant unavailable" />;
  return (
    <>
      {t ? (
        <>
          <Link href="/tenants" className="back-link">
            Tenants / {t.name}
          </Link>
          <PageHeading
            title={t.name}
            description="Contact details, identity status and rental history."
          >
            {canEdit(session!.role) && (
              <Button variant="secondary" onClick={() => open({ kind: 'tenant', targetId: t.id })}>
                Edit tenant
              </Button>
            )}
            {canFinance(session!.role) && (
              <Button onClick={() => open({ kind: 'payment', parentId: t.id })}>
                <Plus size={16} />
                Record cash
              </Button>
            )}
          </PageHeading>
          <div className="two-columns">
            <Card title="Tenant profile">
              <KV
                items={[
                  ['Full name', t.name],
                  ['Phone', t.phone],
                  ['Email', t.email || 'Not provided'],
                  ['Identity', <Badge key="b">{t.identity}</Badge>],
                  [
                    'Document identifier',
                    t.identifier ? '••••' + t.identifier.slice(-4) : 'Not recorded',
                  ],
                  ['Tenant status', t.status ?? 'Active'],
                  ['Verification date', t.verifiedOn ?? 'Sample opening record'],
                  ['Verified by', t.verifiedBy ?? 'Sample opening record'],
                  ['Verification basis', t.identityNote || 'Not yet verified'],
                ]}
              />
              <Alert>
                Identity evidence remains private in the future backend. This preview contains no
                identity document files.
              </Alert>
            </Card>
            <Card title="Rental history">
              {s.leases
                .filter((l) => l.tenantId === t.id)
                .map((l) => (
                  <Link key={l.id} className="list-item" href={'/leases/' + l.id}>
                    <div className="list-icon">
                      <Home size={20} />
                    </div>
                    <div>
                      <LeaseLabel lease={l} />
                      <p>
                        {l.start} to {l.end}
                      </p>
                    </div>
                    <Badge>{l.status}</Badge>
                  </Link>
                ))}
            </Card>
          </div>
        </>
      ) : (
        <>
          <PageHeading
            eyebrow="PEOPLE & OCCUPANCY"
            title="Tenants"
            description="Keep tenant details, verification and rental history together."
          >
            {canEdit(session!.role) && (
              <Button onClick={() => open({ kind: 'tenant' })}>
                <Plus size={17} />
                Add tenant
              </Button>
            )}
          </PageHeading>
          <Card>
            <DataTable
              rows={s.tenants.filter((t) => status === 'All' || t.identity === status)}
              placeholder="Search tenant, phone or email…"
              filters={
                <Select
                  aria-label="Identity filter"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  {['All', 'Verified', 'Pending', 'Exception'].map((x) => (
                    <option key={x} value={x}>
                      {x === 'All' ? 'All identity statuses' : x}
                    </option>
                  ))}
                </Select>
              }
              columns={[
                {
                  label: 'Tenant',
                  value: (t) => t.name,
                  render: (t) => (
                    <Link className="person-cell" href={'/tenants/' + t.id}>
                      <span className="avatar">
                        {t.name
                          .split(' ')
                          .map((x) => x[0])
                          .join('')}
                      </span>
                      <span>
                        <strong>{t.name}</strong>
                        <small>{t.id}</small>
                      </span>
                    </Link>
                  ),
                },
                {
                  label: 'Contact',
                  render: (t) => (
                    <span>
                      {t.phone}
                      <small>{t.email}</small>
                    </span>
                  ),
                },
                {
                  label: 'Rental home',
                  render: (t) => {
                    const l = s.leases.find((l) => l.tenantId === t.id && l.status === 'Active');
                    return l ? (
                      <LeaseLabel lease={l} />
                    ) : (
                      <span className="muted">No active lease</span>
                    );
                  },
                },
                { label: 'Identity', render: (t) => <Badge>{t.identity}</Badge> },
                {
                  label: 'Actions',
                  render: (t) =>
                    canEdit(session!.role) ? (
                      <Button
                        variant="ghost"
                        onClick={() => open({ kind: 'tenant', targetId: t.id })}
                      >
                        Edit
                      </Button>
                    ) : (
                      <span className="muted">Read only</span>
                    ),
                },
              ]}
            />
          </Card>
        </>
      )}
      {node}
    </>
  );
}
export function Leases({ detail }: { detail?: string }) {
  const { state: s, session, change, notify } = useStore();
  const { open, node } = useEditor();
  const [status, setStatus] = useState('All'),
    [tab, setTab] = useState('Overview');
  const l = s.leases.find((l) => l.id === detail);
  const editable = canEdit(session!.role);
  async function activate(l: Lease) {
    try {
      await change({ type: 'lease', value: { ...l, status: 'Active' } });
    } catch (e) {
      notify((e as Error).message);
    }
  }
  if (detail && !l) return <Empty title="Lease unavailable" />;
  return (
    <>
      {l ? (
        <>
          <Link className="back-link" href="/leases">
            Leases / {l.id}
          </Link>
          <PageHeading
            title={'Lease ' + l.id}
            description={
              (s.tenants.find((t) => t.id === l.tenantId)?.name ?? 'Your lease') +
              ' · ' +
              propertyForLease(s, l).name +
              ' · Unit ' +
              s.units.find((u) => u.id === l.unitId)?.name
            }
          >
            {editable && l.status === 'Draft' && (
              <Button onClick={() => activate(l)}>Activate lease</Button>
            )}
            {editable && l.status === 'Active' && (
              <>
                <Button
                  variant="secondary"
                  onClick={() => open({ kind: 'amendment', targetId: l.id })}
                >
                  Amend terms
                </Button>
                <Button onClick={() => open({ kind: 'renewal', targetId: l.id })}>
                  <Plus size={16} />
                  Linked renewal
                </Button>
              </>
            )}
          </PageHeading>
          <div className="tabs">
            {['Overview', 'Billing schedule', 'Documents & history'].map((t) => (
              <button key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
                {t}
              </button>
            ))}
          </div>
          {tab === 'Overview' ? (
            <div className="two-columns">
              <Card title="Lease terms">
                <KV
                  items={[
                    ['Status', <Badge key="status">{l.status}</Badge>],
                    ['Start date', l.start],
                    ['End date', l.end || 'Open-ended'],
                    [l.cycle + ' rent', money(l.rent, propertyForLease(s, l).currency)],
                    ['Expected deposit', money(l.deposit, propertyForLease(s, l).currency)],
                    ['Due day', l.cycle === 'Weekly' ? 'Period start' : String(l.dueDay)],
                    ['Grace period', l.grace + ' days'],
                    [
                      'Late fee',
                      l.lateFeeType === 'Percent'
                        ? l.lateFee + '% of unpaid rent'
                        : money(l.lateFee, propertyForLease(s, l).currency),
                    ],
                    ['Proration', l.proration],
                    ['Linked predecessor', l.predecessor ?? 'Original lease'],
                  ]}
                />
              </Card>
              <Card title="Rental account">
                <KV
                  items={[
                    [
                      'Outstanding invoices',
                      money(
                        s.invoices
                          .filter((i) => i.leaseId === l.id)
                          .reduce((a, i) => a + balance(i), 0),
                        propertyForLease(s, l).currency,
                      ),
                    ],
                    ['Deposit held', money(depositHeld(s, l.id), propertyForLease(s, l).currency)],
                  ]}
                />
                <div className="stack-actions">
                  <Link className="button secondary" href="/invoices">
                    View invoices
                  </Link>
                  <Link className="button secondary" href="/deposits">
                    View deposit ledger
                  </Link>
                  {editable && l.status === 'Active' && (
                    <Button
                      variant="secondary"
                      onClick={() => open({ kind: 'moveout', targetId: l.id })}
                    >
                      Begin move-out review
                    </Button>
                  )}
                </div>
                <Alert>Financial amounts shown here are frontend sample records.</Alert>
              </Card>
            </div>
          ) : tab === 'Billing schedule' ? (
            <Card
              title="Calculated billing periods"
              subtitle="Preview only. Issued invoices retain their own calculation snapshot."
            >
              <DataTable
                search={false}
                rows={schedule(l, 100).map((x) => ({ ...x, id: x.start }))}
                columns={[
                  {
                    label: 'Period',
                    render: (r) => (
                      <span>
                        {r.start}
                        <small>to {r.end}</small>
                      </span>
                    ),
                  },
                  { label: 'Issue date', render: (r) => r.issued },
                  { label: 'Due date', render: (r) => r.due },
                  {
                    label: 'Rent',
                    render: (r) => money(r.amount, propertyForLease(s, l).currency),
                    className: 'numeric',
                  },
                ]}
              />
            </Card>
          ) : (
            <Card title="Documents and term history">
              <h3>Agreement evidence</h3>
              {l.documents.length ? (
                l.documents.map((d) => (
                  <div className="list-item" key={d.name}>
                    <FileText size={20} />
                    <div>
                      <strong>{d.name}</strong>
                      <p>Local filename only · no private upload</p>
                    </div>
                  </div>
                ))
              ) : (
                <p className="muted">No sample document metadata attached.</p>
              )}
              <h3>Amendments</h3>
              {l.amendments.map((x, i) => (
                <div className="list-item" key={i}>
                  <CalendarDays size={20} />
                  <div>
                    <strong>
                      Effective {x.effective} · {money(x.rent, propertyForLease(s, l).currency)}
                    </strong>
                    <p>{x.reason}</p>
                  </div>
                </div>
              ))}
              {!l.amendments.length && <p className="muted">No amendments recorded.</p>}
              {s.leases
                .filter((x) => x.predecessor === l.id)
                .map((x) => (
                  <Link className="list-item" key={x.id} href={'/leases/' + x.id}>
                    Linked renewal {x.id} · {x.start}
                  </Link>
                ))}
            </Card>
          )}
        </>
      ) : (
        <>
          <PageHeading
            eyebrow="TENANCIES & TERMS"
            title="Leases"
            description="Create, review and renew each tenant’s rental agreement."
          >
            {editable && (
              <Button onClick={() => open({ kind: 'lease' })}>
                <Plus size={17} />
                Create lease
              </Button>
            )}
          </PageHeading>
          <div className="summary-strip">
            <span>
              <Badge>Active</Badge> {s.leases.filter((l) => l.status === 'Active').length} active
            </span>
            <span>
              <Clock3 size={16} />
              {
                s.leases.filter(
                  (l) => l.status === 'Active' && l.end && l.end <= addDays(DEMO_DATE, 60),
                ).length
              }{' '}
              expiring within 60 days
            </span>
            <span>{s.leases.filter((l) => l.status === 'Draft').length} drafts</span>
          </div>
          <Card>
            <DataTable
              rows={s.leases
                .filter((l) => status === 'All' || l.status === status)
                .map((l) => ({
                  ...l,
                  tenantName: s.tenants.find((t) => t.id === l.tenantId)?.name,
                }))}
              placeholder="Search lease or tenant…"
              filters={
                <Select
                  aria-label="Lease status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  {['All', 'Active', 'Draft', 'Ended'].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </Select>
              }
              columns={[
                {
                  label: 'Lease / tenant',
                  value: (l) => l.tenantName ?? l.id,
                  render: (l) => (
                    <Link href={'/leases/' + l.id} className="text-link">
                      <strong>{l.tenantName}</strong>
                      <small>{l.id}</small>
                    </Link>
                  ),
                },
                { label: 'Property / unit', render: (l) => <LeaseLabel lease={l} /> },
                {
                  label: 'Rent / cycle',
                  render: (l) => (
                    <span>
                      {money(l.rent, propertyForLease(s, l).currency)}
                      <small>{l.cycle}</small>
                    </span>
                  ),
                  className: 'numeric',
                },
                {
                  label: 'End date',
                  value: (l) => l.end,
                  render: (l) => (
                    <span>
                      {l.end}
                      {l.end && l.end <= addDays(DEMO_DATE, 60) && l.status === 'Active' && (
                        <small className="amber-text">Ending soon</small>
                      )}
                    </span>
                  ),
                },
                { label: 'Status', render: (l) => <Badge>{l.status}</Badge> },
                {
                  label: 'Actions',
                  render: (l) => (
                    <Link className="text-link" href={'/leases/' + l.id}>
                      View lease
                    </Link>
                  ),
                },
              ]}
            />
          </Card>
        </>
      )}
      {node}
    </>
  );
}
