'use client';
import { useEffect, useId, useState } from 'react';
import { AlertCircle, Building2, CalendarDays, Check, ChevronRight, Clock3, Landmark, Plus, Wallet } from 'lucide-react';
import { reportsClient, type DashboardReport, type RentalSummary } from '@/lib/reports-client';
import { propertiesClient, type Property } from '@/lib/properties-client';
import { financeClient, type ConnectedPayment } from '@/lib/finance-client';
import { invoicesClient, type Invoice } from '@/lib/invoices-client';
import { currencyDefaultDecimals } from '@/lib/display';
import type { LandlordSection } from './landlord-layout';
import { Alert, Badge, Button, Card, DataTable, Empty, Field, Input, Metric, PageHeading, Select } from './ui';

function dateInZone(timezone: string, value = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(value).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
const money = (amount: number, currency: string) => new Intl.NumberFormat('en-UG', {
  style: 'currency', currency, maximumFractionDigits: currencyDefaultDecimals(currency),
}).format(amount);

export function LandlordDashboard({ accountId, name, defaultCurrency, timezone, refreshVersion, onNavigate, onProperty }: {
  accountId: string;
  name: string;
  defaultCurrency: string;
  timezone: string;
  refreshVersion: number;
  onNavigate: (section: LandlordSection) => void;
  onProperty: (id: string) => void;
}) {
  const today = dateInZone(timezone);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [currency, setCurrency] = useState(defaultCurrency);
  const [retry, setRetry] = useState(0);
  const [data, setData] = useState<{
    report: DashboardReport;
    summary: RentalSummary;
    properties: Property[];
    receipts: ConnectedPayment[];
    invoices: Invoice[];
    series: { date: string; summary: RentalSummary }[];
  } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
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
        const [report, summary, properties, receipts, invoices, series] = await Promise.all([
          reportsClient.dashboard(accountId, start, end),
          reportsClient.rentalSummary(accountId, start, end),
          propertiesClient.list(accountId),
          financeClient.listPayments(accountId),
          invoicesClient.list(accountId),
          Promise.all(days.map(async (day) => {
            const date = month + '-' + String(day).padStart(2, '0');
            return { date, summary: await reportsClient.rentalSummary(accountId, start, date) };
          })),
        ]);
        if (current) setData({ report, summary, properties, receipts, invoices, series });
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
  return <>
    <PageHeading title={`${greeting}, ${name.split(' ')[0]}.`}
      description="Here’s what’s happening across your rental buildings.">
      <Select aria-label="Dashboard currency" value={currency} onChange={(event) => setCurrency(event.target.value)}>{currencies.map((code) => <option key={code}>{code}</option>)}</Select>
      <Button onClick={() => onNavigate('payments')}><Plus size={17} />Record cash</Button>
    </PageHeading>
    <div className="period-label"><CalendarDays size={15} /><span className="landlord-period-name">{titleMonth}</span>
      <Field label="Report month"><Input type="month" value={month} max={today.slice(0, 7)} required onChange={(event) => { if (/^\d{4}-\d{2}$/.test(event.target.value) && event.target.value <= today.slice(0, 7)) setMonth(event.target.value); }} /></Field>
    </div>
    {loading && <p role="status">Loading your portfolio…</p>}
    {error && <><Alert tone="error">{error}</Alert><Button variant="secondary" onClick={() => setRetry((value) => value + 1)}>Retry dashboard</Button></>}
    {data && <>
      <div className="metrics-grid">
        <Metric label="Cash received" value={money(cash, currency)} detail="Posted cash receipts in the selected period" icon={<Wallet size={20} />} />
        <Metric label="Outstanding rent & charges" value={money(Number(total?.outstandingBalance ?? 0), currency)} detail={`${unpaid} unpaid invoices`} tone="amber" icon={<Clock3 size={20} />} />
        <Metric tone="brand" label="Occupancy" value={units ? Math.round(occupied / units * 100) + '%' : '0%'} detail={`${occupied} of ${units} units occupied`} icon={<Building2 size={20} />} />
        <Metric label="Authorized expenses" value={money(Number(total?.authorizedExpenses ?? 0), currency)} detail="Pending expenses excluded" tone="blue" icon={<Landmark size={20} />} />
      </div>
      <div className="dashboard-primary">
        <Card title="Cash collection" subtitle={'Cumulative posted cash · ' + titleMonth} action={<Badge tone="neutral">{currency}</Badge>}>
          <div className="chart-summary"><strong>{money(cash, currency)}</strong><span className="muted">cash received</span></div>
          <CashChart points={data.series.map((row) => ({ date: row.date, amount: Number(row.summary.byCurrency.find((item) => item.currency === currency)?.cashReceived ?? 0) }))} />
        </Card>
        <Card title="Needs your attention" subtitle="A clear view of the next steps">
          {[
            { section: 'invoices', label: 'Outstanding invoices', text: `${unpaid} invoices need follow-up`, icon: Clock3, tone: 'amber' },
            { section: 'leases', label: 'Lease end dates', text: `${data.report.upcomingLeaseExpiries.length}${data.report.upcomingLeaseExpiries.length === 50 ? '+' : ''} active leases to review`, icon: CalendarDays, tone: 'blue' },
            { section: 'approvals', label: 'Awaiting approval', text: 'Review pending expense requests', icon: Check, tone: 'teal' },
            { section: 'notifications', label: 'Message follow-up', text: 'Review notification delivery and retries', icon: AlertCircle, tone: 'red' },
          ].map((item) => <a className="attention-item" href={'/connected#' + item.section} key={item.section} onClick={(event) => { event.preventDefault(); onNavigate(item.section as LandlordSection); }}>
            <span className={'list-icon ' + item.tone}><item.icon size={19} /></span><div><strong>{item.label}</strong><p>{item.text}</p></div><ChevronRight size={17} />
          </a>)}
        </Card>
      </div>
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
          { label: 'Date received', render: (receipt) => dateInZone(data.properties.find((property) => property.id === receipt.propertyId)?.timezone ?? timezone, new Date(receipt.receivedAt)) },
          { label: 'Amount', render: (receipt) => <strong>{money(Number(receipt.amountReceived), currency)}</strong>, className: 'numeric' },
          { label: 'Method', render: (receipt) => <Badge tone="neutral">{receipt.method}</Badge> },
        ]} />
      </Card>
    </>}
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
    <polygon points={'45,170 ' + line + ` ${x(points.length - 1)},170`} fill={`url(#${gradient})`} />
    <polyline points={line} fill="none" stroke="#0d9488" strokeWidth="3" strokeLinejoin="round" />
    {points.map((point, index) => <g key={point.date}><circle cx={x(index)} cy={y(point.amount)} r="4" fill={index === points.length - 1 ? 'var(--brand-accent)' : 'white'} stroke="#0d9488" strokeWidth="2"><title>{point.date}: {point.amount.toLocaleString()}</title></circle><text x={x(index)} y="202" textAnchor="middle" fill="#526974" fontSize="12">{point.date.slice(8, 10)}</text></g>)}
  </svg></div>;
}
