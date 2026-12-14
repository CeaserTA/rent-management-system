import { addDays } from './lease-schedule.js';
import { formatMinorUnits, toMinorUnits } from './reports-calculator.js';
import type { EssentialReportQuery } from './reports-contracts.js';
import { isoString, localDate, type SqlClient } from './sql.js';

type ReportType = EssentialReportQuery['reportType'];
export type ReportCell = string | number | null;
export type ReportTable = {
  title: string;
  description: string;
  headers: string[];
  rows: ReportCell[][];
};
export type ReportScope = {
  accountId: string;
  propertyIds: string[] | null;
  propertyId?: string;
  periodStart: string;
  periodEnd: string;
};

export function scopedProperties(scope: ReportScope, params: unknown[], alias: string) {
  const propertyId = alias + '.property_id';
  if (scope.propertyId) {
    params.push(scope.propertyId);
    return ` AND ${propertyId}=$${params.length}`;
  }
  if (scope.propertyIds) {
    params.push(scope.propertyIds);
    return ` AND ${propertyId}=ANY($${params.length}::uuid[])`;
  }
  return '';
}

type Room = {
  id: string;
  property_id: string;
  building: string;
  room: string;
  timezone: string;
  currency: string;
  created_at: Date | string;
  minor_units: number;
};

type Lease = {
  id: string;
  unit_id: string;
  state: 'active' | 'terminated';
  start_on: string;
  end_exclusive: string | null;
  actual_vacating_on: string | null;
  closed_at: Date | string | null;
  tenant: string;
};

function daysBetween(start: string, end: string) {
  return Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000);
}

function agingBand(days: number) {
  if (days <= 30) return '1-30 days';
  return days <= 60 ? '31-60 days' : '61+ days';
}

export function receivablesAging(items: {
  propertyName: string; unitName: string; tenantName: string; invoiceNumber: string;
  dueOn: string; daysPastDue: number; currency: string; balance: number;
}[]): ReportTable {
  const buckets = new Map<string, { band: string; currency: string; balance: bigint; invoices: ReportCell[][] }>();
  for (const item of [...items].sort((a, b) => a.daysPastDue - b.daysPastDue || a.currency.localeCompare(b.currency))) {
    const band = agingBand(item.daysPastDue);
    const key = band + ':' + item.currency;
    const bucket = buckets.get(key) ?? { band, currency: item.currency, balance: 0n, invoices: [] };
    bucket.balance += toMinorUnits(item.balance, 4);
    bucket.invoices.push([band, item.propertyName, item.unitName, item.tenantName,
      item.invoiceNumber, item.dueOn, item.daysPastDue, item.currency, item.balance]);
    buckets.set(key, bucket);
  }
  return {
    title: 'Accounts Receivable Aging',
    description: "Unpaid issued invoices grouped by days past due, using each building's local date. Subtotals are per aging band and currency.",
    headers: ['Aging band', 'Building', 'Room', 'Tenant', 'Invoice', 'Due date', 'Days overdue', 'Currency', 'Balance'],
    rows: [...buckets.values()].flatMap((bucket) => [
      [bucket.band, 'Subtotal', null, null, null, null, null, bucket.currency, formatMinorUnits(bucket.balance, 4)],
      ...bucket.invoices,
    ]),
  };
}

async function inventory(tx: SqlClient, scope: ReportScope) {
  const roomParams: unknown[] = [scope.accountId];
  const roomFilter = scopedProperties(scope, roomParams, 'u');
  const leaseParams: unknown[] = [scope.accountId];
  const leaseFilter = scopedProperties(scope, leaseParams, 'l');
  const rooms = await tx.query<Room>(
    `SELECT u.id,u.property_id,p.name AS building,u.name AS room,p.timezone,u.currency,u.created_at,c.minor_units
     FROM units u JOIN properties p ON p.account_id=u.account_id AND p.id=u.property_id
     JOIN currencies c ON c.code=u.currency
     WHERE u.account_id=$1 AND u.state='active' AND p.state='active' ${roomFilter}
     ORDER BY p.name,u.name,u.id`, roomParams,
  );
  const leases = await tx.query<Lease>(
    `SELECT l.id,l.unit_id,l.state,l.start_on::text AS start_on,l.end_exclusive::text AS end_exclusive,
            m.actual_vacating_on::text AS actual_vacating_on,l.closed_at,t.full_name AS tenant
     FROM leases l JOIN tenants t ON t.account_id=l.account_id AND t.id=l.tenant_id
     JOIN units u ON u.account_id=l.account_id AND u.id=l.unit_id
     JOIN properties p ON p.account_id=l.account_id AND p.id=l.property_id
     LEFT JOIN move_outs m ON m.account_id=l.account_id AND m.lease_id=l.id AND m.state='completed'
     WHERE l.account_id=$1 AND l.state IN ('active','terminated') AND u.state='active' AND p.state='active'
       ${leaseFilter} ORDER BY l.start_on,l.id`, leaseParams,
  );
  const byRoom = new Map<string, Lease[]>();
  for (const lease of leases.rows) {
    const roomLeases = byRoom.get(lease.unit_id) ?? [];
    roomLeases.push(lease);
    byRoom.set(lease.unit_id, roomLeases);
  }
  return { rooms: rooms.rows, byRoom };
}

type Span = { start: string; end: string };

export function mergeOccupancy(spans: Span[]) {
  const merged: Span[] = [];
  for (const span of [...spans].sort((a, b) => a.start.localeCompare(b.start))) {
    if (span.end <= span.start) continue;
    const previous = merged.at(-1);
    if (!previous || span.start > previous.end) merged.push({ ...span });
    else if (span.end > previous.end) previous.end = span.end;
  }
  return merged;
}

function occupiedSpans(leases: Lease[], timezone: string, today: string) {
  return mergeOccupancy(leases.map((lease) => ({
    start: lease.start_on,
    end: lease.state === 'active' ? addDays(today, 1)
      : lease.actual_vacating_on ?? (lease.closed_at ? localDate(timezone, new Date(isoString(lease.closed_at))) : lease.start_on),
  })));
}

function occupancy(rows: Room[], leasesByRoom: Map<string, Lease[]>, scope: ReportScope, now: Date): ReportTable {
  return {
    title: 'Occupancy and Utilization',
    description: 'Room days in the selected period for currently active inventory, through today in each building. Physical lease occupancy includes expired contracts until move-out. Temporary holds are idle time.',
    headers: ['Building', 'Room', 'Available days', 'Occupied days', 'Idle days', 'Utilization (%)'],
    rows: rows.map((room) => {
      const today = localDate(room.timezone, now);
      const created = localDate(room.timezone, new Date(isoString(room.created_at)));
      const start = scope.periodStart > created ? scope.periodStart : created;
      const end = addDays(scope.periodEnd < today ? scope.periodEnd : today, 1);
      const available = Math.max(0, daysBetween(start, end));
      const used = occupiedSpans(leasesByRoom.get(room.id) ?? [], room.timezone, today).reduce((sum, span) => {
        const from = span.start > start ? span.start : start;
        const to = span.end < end ? span.end : end;
        return sum + Math.max(0, daysBetween(from, to));
      }, 0);
      return [room.building, room.room, available, used, available - used, available ? Number((used * 100 / available).toFixed(2)) : null];
    }),
  };
}

function vacancy(rows: Room[], leasesByRoom: Map<string, Lease[]>, scope: ReportScope, now: Date): ReportTable {
  const byBuilding = new Map<string, { name: string; gaps: number[]; vacancies: ReportCell[][] }>();
  const averageDays = (gaps: number[]) =>
    gaps.length ? Number((gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length).toFixed(2)) : null;
  for (const room of rows) {
    const today = localDate(room.timezone, now);
    const spans = occupiedSpans(leasesByRoom.get(room.id) ?? [], room.timezone, today);
    const gaps = spans.flatMap((span, index) =>
      index > 0 && span.start >= scope.periodStart && span.start <= scope.periodEnd && span.start <= today
        ? [daysBetween(spans[index - 1].end, span.start)] : []);
    const building = byBuilding.get(room.property_id) ?? { name: room.building, gaps: [], vacancies: [] };
    building.gaps.push(...gaps);
    byBuilding.set(room.property_id, building);
    if (spans.some(({ start, end }) => start <= today && end > today)) continue;
    const created = localDate(room.timezone, new Date(isoString(room.created_at)));
    const vacantSince = spans.filter(({ end }) => end <= today).at(-1)?.end ?? created;
    building.vacancies.push([
      room.building, room.room, vacantSince, Math.max(0, daysBetween(vacantSince, today)),
      gaps.length, averageDays(gaps),
    ]);
  }
  return {
    title: 'Vacancy and Turnover',
    description: 'Current vacancies and building turnaround averages. A turnover gap ends when a subsequent occupancy starts during the selected period.',
    headers: ['Building', 'Room', 'Vacant since', 'Days vacant', 'Completed gaps', 'Average turnaround (days)'],
    rows: [...byBuilding.values()].flatMap((building) => [
      [building.name, 'Building turnaround', null, null, building.gaps.length, averageDays(building.gaps)],
      ...building.vacancies,
    ]),
  };
}

function expirations(rows: Room[], leasesByRoom: Map<string, Lease[]>, now: Date): ReportTable {
  return {
    title: 'Lease Expiration',
    description: 'Active, fixed-term contracts ending within the next 90 days, grouped into 30-day windows using building-local dates. The contract end date is exclusive.',
    headers: ['Building', 'Room', 'Tenant', 'Start date', 'End date (exclusive)', 'Days to end', 'Renewal window'],
    rows: rows.flatMap((room) => {
      const today = localDate(room.timezone, now);
      return (leasesByRoom.get(room.id) ?? []).flatMap((lease) => {
        if (lease.state !== 'active' || !lease.end_exclusive) return [];
        const days = daysBetween(today, lease.end_exclusive);
        if (days < 0 || days > 90) return [];
        return [[room.building, room.room, lease.tenant, lease.start_on, lease.end_exclusive, days,
          days <= 30 ? '0-30 days' : days <= 60 ? '31-60 days' : '61-90 days']];
      });
    }).sort((a, b) => Number(a[5]) - Number(b[5])),
  };
}

async function rentRoll(tx: SqlClient, scope: ReportScope, rooms: Room[], leasesByRoom: Map<string, Lease[]>, now: Date): Promise<ReportTable> {
  const params: unknown[] = [scope.accountId];
  const filter = scopedProperties(scope, params, 'l');
  const details = await tx.query<{
    id: string; base_terms_id: string; term_id: string; effective_from: string; rent: string;
    billing_cycle: string; balance: string;
  }>(
    `SELECT l.id,l.base_terms_id,t.id AS term_id,t.effective_from::text AS effective_from,t.rent,t.billing_cycle,
            (SELECT COALESCE(SUM(b.balance),0) FROM rent_invoices i
             JOIN invoice_balance_projection b ON b.account_id=i.account_id AND b.invoice_id=i.id
             WHERE i.account_id=l.account_id AND i.lease_id=l.id AND i.document_state='issued' AND b.balance>0) AS balance
     FROM leases l JOIN lease_terms_versions t ON t.account_id=l.account_id AND t.lease_id=l.id
       AND (t.id=l.base_terms_id OR t.source_kind='amendment')
     WHERE l.account_id=$1 AND l.state='active' ${filter}
     ORDER BY t.effective_from,t.version_number`, params,
  );
  const terms = new Map<string, typeof details.rows>();
  for (const row of details.rows) {
    const versions = terms.get(row.id) ?? [];
    versions.push(row);
    terms.set(row.id, versions);
  }
  return {
    title: 'Rent Roll and Active Contracts',
    description: 'Every active room, its current occupant, effective contract rent, and outstanding issued invoices on that contract. Expired contracts still in occupancy are flagged.',
    headers: ['Building', 'Room', 'Status', 'Tenant', 'Lease start', 'Lease end (exclusive)', 'Billing cycle', 'Currency', 'Base rent', 'Current lease balance due'],
    rows: rooms.map((room) => {
      const today = localDate(room.timezone, now);
      const lease = (leasesByRoom.get(room.id) ?? []).filter((item) => item.state === 'active' && item.start_on <= today).at(-1);
      const versions = lease ? terms.get(lease.id) ?? [] : [];
      const active = versions.filter((item) => item.effective_from <= today).at(-1)
        ?? versions.find((item) => item.term_id === item.base_terms_id);
      const status = !lease ? 'Vacant' : lease.end_exclusive && lease.end_exclusive <= today ? 'Expired, still occupied' : 'Occupied';
      return [room.building, room.room, status, lease?.tenant ?? null, lease?.start_on ?? null,
        lease?.end_exclusive ?? null, active?.billing_cycle ?? null, room.currency,
        active?.rent ?? null, active?.balance ?? null];
    }),
  };
}

async function profitLoss(tx: SqlClient, scope: ReportScope, repairsOnly = false): Promise<ReportTable> {
  const params: unknown[] = [scope.accountId, scope.periodStart, scope.periodEnd];
  const filter = scopedProperties(scope, params, 'x');
  const amounts = await tx.query<{
    property_id: string; building: string; room: string | null; currency: string; minor_units: number;
    revenue: string; expense: string;
  }>(
    `SELECT x.property_id,p.name AS building,u.name AS room,x.currency,c.minor_units,
            SUM(x.revenue) AS revenue,SUM(x.expense) AS expense
     FROM (
       SELECT i.account_id,i.property_id,i.unit_id,i.currency,a.amount*a.direction AS revenue,0 AS expense
       FROM payment_allocations a JOIN rent_invoices i ON i.account_id=a.account_id AND i.id=a.invoice_id
       WHERE a.account_id=$1 AND a.recognition_date BETWEEN $2::date AND $3::date
       UNION ALL
       SELECT e.account_id,e.property_id,e.unit_id,e.currency,0 AS revenue,e.amount AS expense
       FROM property_expenses e WHERE e.account_id=$1 AND e.status='authorized'
         AND e.expense_date BETWEEN $2::date AND $3::date
         ${repairsOnly ? "AND e.category='repairs_general'" : ''}
       UNION ALL
       SELECT u.account_id,u.property_id,u.id,u.currency,0,0
       FROM units u JOIN properties b ON b.account_id=u.account_id AND b.id=u.property_id
       WHERE u.account_id=$1 AND u.state='active' AND b.state='active'
     ) x JOIN properties p ON p.account_id=x.account_id AND p.id=x.property_id
     JOIN currencies c ON c.code=x.currency
     LEFT JOIN units u ON u.account_id=x.account_id AND u.id=x.unit_id
     WHERE x.account_id=$1 ${filter}
     GROUP BY x.property_id,p.name,x.unit_id,u.name,x.currency,c.minor_units
     ORDER BY p.name,x.property_id,x.currency,u.name,x.unit_id`, params,
  );
  const groups = new Map<string, { building: string; currency: string; precision: number; revenue: bigint; expense: bigint; rooms: ReportCell[][] }>();
  for (const row of amounts.rows) {
    const key = row.property_id + ':' + row.currency;
    const precision = Number(row.minor_units);
    const entry = groups.get(key) ?? { building: row.building, currency: row.currency, precision, revenue: 0n, expense: 0n, rooms: [] };
    const revenue = toMinorUnits(row.revenue, precision);
    const expense = toMinorUnits(row.expense, precision);
    entry.revenue += revenue;
    entry.expense += expense;
    entry.rooms.push([row.building, row.room ?? 'Building-level expenses', row.currency,
      formatMinorUnits(revenue, precision), formatMinorUnits(expense, precision), formatMinorUnits(revenue - expense, precision)]);
    groups.set(key, entry);
  }
  if (repairsOnly) {
    const repairParams: unknown[] = [scope.accountId, scope.periodStart, scope.periodEnd];
    const repairFilter = scopedProperties(scope, repairParams, 'e');
    const repairs = await tx.query(
      `SELECT p.name AS building,u.name AS room,e.currency,e.expense_date::text AS repair_date,
              e.vendor_name,e.description,e.amount
       FROM property_expenses e
       JOIN properties p ON p.account_id=e.account_id AND p.id=e.property_id
       LEFT JOIN units u ON u.account_id=e.account_id AND u.id=e.unit_id
       WHERE e.account_id=$1 AND e.status='authorized' AND e.category='repairs_general'
         AND e.expense_date BETWEEN $2::date AND $3::date ${repairFilter}
       ORDER BY p.name,u.name,e.expense_date,e.id`, repairParams,
    );
    const repairRatio = (cost: ReportCell, rent: ReportCell) =>
      Number(rent) > 0 ? Number((100 * Number(cost) / Number(rent)).toFixed(2)) : null;
    const totals = [...groups.values()].flatMap((entry) => {
      const revenue = formatMinorUnits(entry.revenue, entry.precision);
      const expense = formatMinorUnits(entry.expense, entry.precision);
      return [
        [entry.building, 'Building total', entry.currency, null, null, null, revenue, expense,
          formatMinorUnits(entry.revenue - entry.expense, entry.precision), repairRatio(expense, revenue)],
        ...entry.rooms.map(([building, room, currency, roomRevenue, roomExpense, net]) =>
          [building, room, currency, null, null, null, roomRevenue, roomExpense, net, repairRatio(roomExpense, roomRevenue)]),
      ];
    });
    return {
      title: 'Maintenance Cost and Rental Return',
      description: 'Authorized repair expenses and recognized rent over the selected period. The cost ratio compares repairs against rent. Purchase costs, work orders and other operating costs are outside this measure.',
      headers: ['Building', 'Room or subtotal', 'Currency', 'Repair date', 'Vendor', 'Repair description',
        'Recognized rental income', 'Repair cost', 'Rent less repairs', 'Repairs as % of rent'],
      rows: [...totals, ...repairs.rows.map((row) => [
        row.building, row.room ?? 'Building-level repair', row.currency, row.repair_date, row.vendor_name,
        row.description, null, String(row.amount), null, null,
      ])],
    };
  }
  return {
    title: 'Profit and Loss by Building and Room',
    description: 'Recognized rental allocations less authorized expenses in the period, by original currency. Building-level expenses are shown separately and included in building totals.',
    headers: ['Building', 'Room or subtotal', 'Currency', 'Recognized revenue', 'Operating expenses', 'Net operating result'],
    rows: [...groups.values()].flatMap((entry) => [[entry.building, 'Building total', entry.currency,
      formatMinorUnits(entry.revenue, entry.precision), formatMinorUnits(entry.expense, entry.precision),
      formatMinorUnits(entry.revenue - entry.expense, entry.precision)], ...entry.rooms]),
  };
}

async function depositLiability(tx: SqlClient, scope: ReportScope): Promise<ReportTable> {
  const params: unknown[] = [scope.accountId];
  const filter = scopedProperties(scope, params, 'l');
  const result = await tx.query(
    `SELECT p.name AS building,u.name AS room,t.full_name AS tenant,d.currency,d.net_received,
            d.net_refunded,d.net_deducted,d.net_transferred_in,d.net_transferred_out,d.held_balance
     FROM deposit_balance_projection d
     JOIN leases l ON l.account_id=d.account_id AND l.id=d.lease_id
     JOIN properties p ON p.account_id=l.account_id AND p.id=l.property_id
     JOIN units u ON u.account_id=l.account_id AND u.id=l.unit_id
     JOIN tenants t ON t.account_id=l.account_id AND t.id=l.tenant_id
     WHERE d.account_id=$1 ${filter}
     ORDER BY p.name,u.name,t.full_name,l.start_on,l.id`, params,
  );
  return {
    title: 'Security Deposit Liability',
    description: 'Current deposit ledger balances by lease. Interest is unavailable because this ledger does not track accruals.',
    headers: ['Building', 'Room', 'Tenant', 'Currency', 'Received', 'Refunded', 'Deducted', 'Transferred in', 'Transferred out', 'Held liability'],
    rows: result.rows.map((row) => [row.building,row.room,row.tenant,row.currency,String(row.net_received),
      String(row.net_refunded),String(row.net_deducted),String(row.net_transferred_in),String(row.net_transferred_out),String(row.held_balance)]),
  };
}

export async function propertyReport(
  tx: SqlClient, scope: ReportScope,
  kind: Exclude<ReportType, 'receivables_aging' | 'tax_summary' | 'ownership_share_summary'>,
): Promise<ReportTable> {
  if (kind === 'profit_and_loss' || kind === 'maintenance_cost_roi') {
    return profitLoss(tx, scope, kind === 'maintenance_cost_roi');
  }
  if (kind === 'deposit_liability') return depositLiability(tx, scope);

  const { rooms, byRoom } = await inventory(tx, scope);
  const now = new Date();
  if (kind === 'occupancy_utilization') return occupancy(rooms, byRoom, scope, now);
  if (kind === 'vacancy_turnover') return vacancy(rooms, byRoom, scope, now);
  if (kind === 'lease_expiration') return expirations(rooms, byRoom, now);
  return rentRoll(tx, scope, rooms, byRoom, now);
}
