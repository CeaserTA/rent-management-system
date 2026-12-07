'use client';
import { useEffect, useId, useState } from 'react';
import { Building2, CalendarDays, ChevronRight, Clock3, Landmark, Plus, Wallet } from 'lucide-react';
import { reportsClient, type RentalSummary } from '@/lib/reports-client';
import { propertiesClient, type Property } from '@/lib/properties-client';
import { financeClient, type ConnectedPayment } from '@/lib/finance-client';
import { invoicesClient, type Invoice } from '@/lib/invoices-client';
import { currencyDefaultDecimals, dateInTimezone } from '@/lib/display';
import { paymentMethodLabel } from '@/lib/payment-methods';
import { dashboardTasksClient, type DashboardTasksData } from '@/lib/dashboard-tasks-client';
import { DashboardAttention, SetupChecklist, setupComplete, type DashboardAction } from './dashboard-tasks';
import { RecordPaymentDrawer, type PaymentTarget } from './record-payment';
import type { LandlordSection } from './landlord-layout';
import { Alert, Badge, Button, Card, DataTable, Empty, Field, Input, Metric, PageHeading, Select } from './ui';
const money = (amount: number, currency: string) => new Intl.NumberFormat('en-UG', {
  style: 'currency', currency, maximumFractionDigits: currencyDefaultDecimals(currency),
}).format(amount);

export function LandlordDashboard({ accountId, userId, name, defaultCurrency, timezone, refreshVersion, canWrite, canOpen, onNavigate, onProperty, onWorkflow }: {
  accountId: string;
  userId: string;
  name: string;
  defaultCurrency: string;
  timezone: string;
  refreshVersion: number;
  canWrite: boolean;
  canOpen: (section: LandlordSection) => boolean;
  onNavigate: (section: LandlordSection) => void;
  onProperty: (id: string) => void;
  onWorkflow: (action: DashboardAction) => void;
}) {
  const today = dateInTimezone(timezone);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [currency, setCurrency] = useState(defaultCurrency);
  const [retry, setRetry] = useState(0);
  const [data, setData] = useState<{
    summary: RentalSummary;
    properties: Property[];
    receipts: ConnectedPayment[];
    invoices: Invoice[];
    series: { date: string; summary: RentalSummary }[];
  } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<DashboardTasksData | null>(null);
  const [taskError, setTaskError] = useState('');
  const [taskRetry, setTaskRetry] = useState(0);
  const [dismissed, setDismissed] = useState<boolean | null>(null);
  const [notice, setNotice] = useState<{ message: string; outcome: 'success' | 'warning' } | null>(null);
  const [payment, setPayment] = useState<PaymentTarget | 'general' | null>(null);
  const dismissalKey = `rental:setup-dismissed:${userId}:${accountId}`;
  useEffect(() => {
    try { setDismissed(localStorage.getItem(dismissalKey) === 'yes'); }
    catch { setDismissed(false); }
  }, [dismissalKey]);
  useEffect(() => {
    let active = true;
    setTaskError('');
    void dashboardTasksClient.read(accountId).then((result) => {
      if (active) setTasks(result);
    }).catch((failure: Error) => {
      if (active) setTaskError(failure.message);
    });
    return () => { active = false; };
  }, [accountId, refreshVersion, taskRetry, today]);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    setData(null);
    const [year, selectedMonth] = month.split('-').map(Number);
    const lastDay = new Date(Date.UTC(year, selectedMonth, 0)).getUTCDate();
    const through = month === today.slice(0, 7) ? Number(today.slice(8, 10)) : lastDay;
    const days = [...new Set([1, 5, 10, 15, 20, 25, through].filter((day) => day <= through))].sort((a, b) => a - b);
    const start = month + '-01', end = month + '-' + String(through).padStart(2, '0');
    (async () => {
      try {
        const [summary, properties, receipts, invoices, series] = await Promise.all([
          reportsClient.rentalSummary(accountId, start, end),
          propertiesClient.list(accountId),
          financeClient.listPayments(accountId),
          invoicesClient.list(accountId),
          Promise.all(days.map(async (day) => {
            const date = month + '-' + String(day).padStart(2, '0');
            return { date, summary: await reportsClient.rentalSummary(accountId, start, date) };
          })),
        ]);
        if (current) setData({ summary, properties, receipts, invoices, series });
      } catch (e) {
        if (current) setError((e as Error).message);
      } finally { if (current) setLoading(false); }
    })();
    return () => { current = false; };
  }, [accountId, month, refreshVersion, retry, today]);
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const titleMonth = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(month + '-01T12:00:00Z'));
  const currencies = [...new Set([defaultCurrency, ...(data?.properties.map((property) => property.currency) ?? []), ...(data?.summary.byCurrency.map((row) => row.currency) ?? [])])];
  const total = data?.summary.byCurrency.find((row) => row.currency === currency);
  const properties = data?.properties.filter((property) => property.currency === currency && property.state !== 'archived') ?? [];
  const units = properties.reduce((sum, property) => sum + Number(property.units), 0);
  const occupied = properties.reduce((sum, property) => sum + Number(property.occupied), 0);
  const unpaid = data?.invoices.filter((invoice) => invoice.currency === currency && invoice.documentState === 'issued' && Number(invoice.balanceDue) > 0).length ?? 0;
  const cash = Number(total?.cashReceived ?? 0);
  const recent = data?.receipts.filter((receipt) => receipt.currency === currency && receipt.state === 'posted').slice(0, 4) ?? [];
  const showSetup = dismissed === false && tasks && !setupComplete(tasks.setup);
  const showPortfolioPanels = !showSetup || Boolean(tasks?.setup.buildingId);
  function showNotice(message: string, outcome: 'success' | 'warning') {
    setNotice({ message, outcome });
    setTaskRetry((version) => version + 1);
  }
  function action(item: DashboardAction) {
    if (item.kind === 'payment') {
      const { rent } = item;
      setPayment({ leaseId: rent.leaseId, invoiceId: rent.id });
    } else if (item.kind === 'first-payment') {
      setPayment({ leaseId: item.id });
    } else {
      onWorkflow(item);
    }
  }
  return <>
    <PageHeading title={`${greeting}, ${name.split(' ')[0]}.`}
      description="Here’s what’s happening across your rental buildings.">
      <Select aria-label="Dashboard currency" value={currency} onChange={(event) => setCurrency(event.target.value)}>{currencies.map((code) => <option key={code}>{code}</option>)}</Select>
      <Button onClick={() => setPayment('general')} disabled={!canWrite || !canOpen('payments')}><Plus size={17} />Record cash</Button>
    </PageHeading>
    <div className="period-label"><CalendarDays size={15} /><span className="landlord-period-name">{titleMonth}</span>
      <Field label="Report month"><Input type="month" value={month} max={today.slice(0, 7)} required onChange={(event) => { if (/^\d{4}-\d{2}$/.test(event.target.value) && event.target.value <= today.slice(0, 7)) setMonth(event.target.value); }} /></Field>
    </div>
    {loading && <p role="status">Loading your portfolio…</p>}
    {error && <><Alert tone="error">{error}</Alert><Button variant="secondary" onClick={() => setRetry((value) => value + 1)}>Retry dashboard</Button></>}
    {notice && <Alert tone={notice.outcome === 'success' ? 'success' : 'error'}>{notice.message}</Alert>}
    {showSetup && <SetupChecklist setup={tasks.setup} canWrite={canWrite} canOpen={canOpen} onAction={action} onDismiss={() => {
      setDismissed(true);
      try { localStorage.setItem(dismissalKey, 'yes'); } catch { /* Dismiss for this visit. */ }
    }} />}
      <div className="metrics-grid">
        <Metric label="Cash received" value={data ? money(cash, currency) : '—'} detail="Posted cash receipts in the selected period" icon={<Wallet size={20} />} />
        <Metric label="Outstanding rent & charges" value={data ? money(Number(total?.outstandingBalance ?? 0), currency) : '—'} detail={data ? `${unpaid} unpaid invoices` : ''} tone="amber" icon={<Clock3 size={20} />} />
        <Metric tone="brand" label="Occupancy" value={data ? (units ? Math.round(occupied / units * 100) + '%' : '0%') : '—'} detail={data ? `${occupied} of ${units} ${units === 1 ? 'room' : 'rooms'} occupied` : ''} icon={<Building2 size={20} />} />
        <Metric label="Authorized expenses" value={data ? money(Number(total?.authorizedExpenses ?? 0), currency) : '—'} detail="Pending expenses excluded" tone="blue" icon={<Landmark size={20} />} />
      </div>
      <div className="dashboard-primary">
        <Card title="Cash collection" subtitle={'Cumulative posted cash · ' + titleMonth} action={<Badge tone="neutral">{currency}</Badge>}>
          <div className="chart-summary"><strong>{data ? money(cash, currency) : '—'}</strong><span className="muted">cash received</span></div>
          <CashChart points={data?.series.map((row) => ({ date: row.date, amount: Number(row.summary.byCurrency.find((item) => item.currency === currency)?.cashReceived ?? 0) })) ?? []} />
        </Card>
        <DashboardAttention accountId={accountId} data={tasks} error={taskError} onRetry={() => setTaskRetry((version) => version + 1)}
          canWrite={canWrite} canOpen={canOpen} onNavigate={onNavigate} onNotice={showNotice} onAction={action} />
      </div>
      {data && showPortfolioPanels && <>
      <Card title="Building performance" subtitle="Rent cash and occupancy for your selected currency"
        action={<a className="text-link" href="/connected#properties" onClick={(event) => { event.preventDefault(); onNavigate('properties'); }}>View buildings</a>}>
        <div className="performance-grid">
          {properties.map((property, index) => <a className="performance-property" href="/connected#properties" key={property.id} onClick={(event) => { event.preventDefault(); onProperty(property.id); }}>
            <div className={'mini-art art-' + (index % 3 + 1)}><Building2 size={25} /></div>
            <div className="between"><strong>{property.name}</strong><ChevronRight size={16} /></div><p>{property.addressLine1}, {property.city}</p>
            <div className="occupancy-track"><i style={{ width: (property.units ? property.occupied / property.units * 100 : 0) + '%' }} /></div>
            <div className="between muted"><span>{property.occupied}/{property.units} occupied</span><strong>{money(Number(data.summary.byProperty.find((row) => row.propertyId === property.id && row.currency === currency)?.cashReceived ?? 0), currency)}</strong></div>
          </a>)}
        </div>
        {!properties.length && <Empty title="No buildings in this currency" description="Add your first building to start building your portfolio." action={<Button onClick={() => onNavigate('properties')}>Add building</Button>} />}
      </Card>
      <Card title="Recent cash receipts" subtitle="Your latest posted collections" action={<a className="text-link" href="/connected#payments" onClick={(event) => { event.preventDefault(); onNavigate('payments'); }}>View all receipts</a>}>
        <DataTable search={false} rows={recent} columns={[
          { label: 'Receipt', render: (receipt) => <a className="text-link" href="/connected#payments" onClick={(event) => { event.preventDefault(); onNavigate('payments'); }}>{receipt.receiptNumber}</a> },
          { label: 'Tenant', render: (receipt) => receipt.tenantName ?? 'Tenant' },
          { label: 'Building', render: (receipt) => receipt.propertyName ?? data.properties.find((property) => property.id === receipt.propertyId)?.name },
          { label: 'Date received', render: (receipt) => dateInTimezone(data.properties.find((property) => property.id === receipt.propertyId)?.timezone ?? timezone, new Date(receipt.receivedAt)) },
          { label: 'Amount', render: (receipt) => <strong>{money(Number(receipt.amountReceived), currency)}</strong>, className: 'numeric' },
          { label: 'Method', render: (receipt) => <Badge tone="neutral">{paymentMethodLabel(receipt.method)}</Badge> },
        ]} />
      </Card>
      </>}
      {payment && <RecordPaymentDrawer accountId={accountId} timezone={timezone} target={payment === 'general' ? undefined : payment}
        canWrite={canWrite && canOpen('payments')} onCancel={() => setPayment(null)}
        onRecorded={(message) => {
          setPayment(null);
          showNotice(message, 'success');
          setRetry((version) => version + 1);
        }}
        onCreditApplied={() => {
          setTaskRetry((version) => version + 1);
          setRetry((version) => version + 1);
        }} />}
  </>;
}

function CashChart({ points }: { points: { date: string; amount: number }[] }) {
  const gradient = useId();
  const max = Math.max(1, ...points.map((point) => point.amount)) * 1.15;
  const x = (index: number) => 45 + index / Math.max(points.length - 1, 1) * 510;
  const y = (amount: number) => 170 - amount / max * 130;
  const line = points.map((point, index) => `${x(index)},${y(point.amount)}`).join(' ');
  return <div className="collection-chart"><svg viewBox="0 0 600 210" role="img" aria-label="Cumulative posted cash receipts for the selected month, from account reports">
    <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#0d9488" stopOpacity=".22" /><stop offset="1" stopColor="#0d9488" stopOpacity="0" /></linearGradient></defs>
    {[40, 85, 130, 170].map((height) => <g key={height}><line x1="45" x2="570" y1={height} y2={height} stroke="#e9eef0" strokeDasharray="4 4" /><text x="0" y={height + 4} fill="#526974" fontSize="12">{new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(max * (170 - height) / 130)}</text></g>)}
    {points.length > 0 && <>
      <polygon points={'45,170 ' + line + ` ${x(points.length - 1)},170`} fill={`url(#${gradient})`} />
      <polyline points={line} fill="none" stroke="#0d9488" strokeWidth="3" strokeLinejoin="round" />
    </>}
    {points.map((point, index) => <g key={point.date}><circle cx={x(index)} cy={y(point.amount)} r="4" fill={index === points.length - 1 ? 'var(--brand-accent)' : 'white'} stroke="#0d9488" strokeWidth="2"><title>{point.date}: {point.amount.toLocaleString()}</title></circle><text x={x(index)} y="202" textAnchor="middle" fill="#526974" fontSize="12">{point.date.slice(8, 10)}</text></g>)}
  </svg></div>;
}
