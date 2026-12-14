import { createHash, randomUUID } from 'node:crypto';
import { localDate, type SqlClient } from './sql.js';
import type { DatabaseAdapter } from './database.js';
import type { Context } from './auth.js';
import { Policy } from './policy.js';
import { Commands } from './commands.js';
import { bad, conflict, denied, missing } from './errors.js';
import { accountPlan } from './plan-features.js';
import { addDays } from './lease-schedule.js';
import { propertyReport, receivablesAging, type ReportTable } from './essential-reports.js';
import type { z } from 'zod';
import type {
  EssentialReportQuery,
  ExportReportQuery,
  IssuedReportListQuery,
  IssueReportInput,
  ReportPeriodQuery,
  dashboardTasksQuery,
} from './reports-contracts.js';
import {
  allocateOwnershipShares,
  buildCsv,
  buildPdfReport,
  formatMinorUnits,
  fromMinorUnits,
  INFORMATIONAL_SHARE_DISCLAIMER,
  TAX_SUMMARY_DISCLAIMER,
  toMinorUnits,
  type OwnershipShareInput,
} from './reports-calculator.js';

function defaultPeriod(query: { periodStart?: string; periodEnd?: string }) {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const lastDay = new Date(Date.UTC(y, now.getUTCMonth() + 1, 0)).getUTCDate();
  const periodStart = query.periodStart ?? `${y}-${m}-01`;
  const periodEnd = query.periodEnd ?? `${y}-${m}-${String(lastDay).padStart(2, '0')}`;
  if (periodEnd < periodStart) {
    throw bad('periodEnd must be on or after periodStart.');
  }
  return { periodStart, periodEnd };
}

function isoDateStr(val: unknown): string {
  if (!val) return '';
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

export class ReportsService {
  readonly policy = new Policy();
  readonly commands: Commands;

  constructor(readonly db: DatabaseAdapter) {
    this.commands = new Commands(db);
  }

  private async isPrincipal(tx: SqlClient, ctx: Context): Promise<boolean> {
    if (ctx.contextType !== 'membership') return false;
    if (ctx.isSuperAdmin) return true;
    if (ctx.role !== 'landlord') return false;
    const res = await tx.query(
      "SELECT 1 FROM landlord_accounts WHERE id=$1 AND state='active' AND principal_user_id=$2",
      [ctx.accountId, ctx.userId],
    );
    return (res.rowCount ?? 0) > 0;
  }

  /** LP-39 / REP-001, REP-003, REP-006. Current landlord tasks are independent of the chart period. */
  async dashboardTasks(ctx: Context, query: z.infer<typeof dashboardTasksQuery>, now = new Date()) {
    return this.db.tx(async (tx) => {
      await this.policy.principal(tx, ctx);
      if (!await this.isPrincipal(tx, ctx) || !ctx.accountId) throw denied();
      const account = ctx.accountId;
      const plan = await accountPlan(tx, account);
      if (plan.blocked || !plan.features.includes('dashboard')) throw denied();
      const { timezone } = (await tx.query('SELECT timezone FROM landlord_accounts WHERE id=$1', [account])).rows[0];
      const today = localDate(timezone, now);
      const offset = query.list ? query.offset : 0;
      const limit = query.list ? 25 : 5;
      const rent = async (overdue: boolean) => {
        const { rows } = await tx.query(
          `SELECT i.id, i.lease_id, i.tenant_id, i.invoice_number, i.currency, i.due_on,
                  t.full_name, u.name AS unit_name, p.name AS building_name, b.balance, l.state AS lease_state,
                  CASE WHEN t.archived_at IS NULL AND t.state <> 'blacklisted' AND t.phone IS NOT NULL THEN 1 ELSE 0 END AS can_remind
           FROM rent_invoices i
           JOIN invoice_balance_projection b ON b.account_id=i.account_id AND b.invoice_id=i.id
           JOIN leases l ON l.account_id=i.account_id AND l.id=i.lease_id
           JOIN tenants t ON t.account_id=i.account_id AND t.id=i.tenant_id
           JOIN units u ON u.account_id=l.account_id AND u.id=l.unit_id
           JOIN properties p ON p.account_id=i.account_id AND p.id=i.property_id
           WHERE i.account_id=$1 AND i.document_state='issued' AND b.balance>0
             AND ($2::date IS NULL OR i.due_on >= $2::date) AND i.due_on < $3::date
           ORDER BY i.due_on, i.id LIMIT $4 OFFSET $5`,
          [account, overdue ? null : today, overdue ? today : addDays(today, 7), limit + 1, offset],
        );
        return {
          more: rows.length > limit,
          rows: rows.slice(0, limit).map((row) => {
            const dueOn = isoDateStr(row.due_on);
            return {
              id: row.id, leaseId: row.lease_id, tenantId: row.tenant_id, invoiceNumber: row.invoice_number,
              tenantName: row.full_name, buildingName: row.building_name, unitName: row.unit_name,
              amount: String(row.balance), currency: row.currency, dueOn,
              daysLate: overdue ? (Date.parse(today) - Date.parse(dueOn)) / 86400000 : 0,
              canPay: ['active', 'closed'].includes(row.lease_state) && !plan.readOnly,
              canRemind: Boolean(row.can_remind) && plan.features.includes('reminders') && !plan.readOnly,
            };
          }),
        };
      };
      const ending = async () => {
        if (!plan.features.includes('leases')) return { rows: [], more: false };
        const { rows } = await tx.query(
          `SELECT l.id, l.end_exclusive, t.full_name, u.name AS unit_name, p.name AS building_name,
                  EXISTS(SELECT 1 FROM leases r WHERE r.account_id=l.account_id AND r.previous_lease_id=l.id
                    AND r.state IN ('draft','active')) AS has_renewal
           FROM leases l
           JOIN tenants t ON t.account_id=l.account_id AND t.id=l.tenant_id
           JOIN units u ON u.account_id=l.account_id AND u.id=l.unit_id
           JOIN properties p ON p.account_id=l.account_id AND p.id=l.property_id
           WHERE l.account_id=$1 AND l.state='active' AND l.end_exclusive > $2::date AND l.end_exclusive <= $3::date
           ORDER BY l.end_exclusive, l.id LIMIT $4 OFFSET $5`,
          [account, today, addDays(today, 90), limit + 1, offset],
        );
        return {
          more: rows.length > limit,
          rows: rows.slice(0, limit).map((row) => ({
            id: row.id, tenantName: row.full_name, buildingName: row.building_name, unitName: row.unit_name,
            endsOn: addDays(isoDateStr(row.end_exclusive), -1), canRenew: !row.has_renewal && !plan.readOnly,
          })),
        };
      };
      if (query.list === 'overdue') return { overdue: await rent(true) };
      if (query.list === 'dueSoon') return { dueSoon: await rent(false) };
      if (query.list === 'ending') return { ending: await ending() };

      const { rows: [setup] } = await tx.query(
        `SELECT
          (SELECT p.id FROM properties p WHERE p.account_id=$1 AND p.state <> 'archived'
           ORDER BY CASE WHEN p.state='active' THEN 0 ELSE 1 END, p.created_at, p.id LIMIT 1) AS building_id,
          EXISTS(SELECT 1 FROM units u WHERE u.account_id=$1 AND u.state='active') AS unit_added,
          EXISTS(SELECT 1 FROM tenants t WHERE t.account_id=$1 AND t.archived_at IS NULL) AS tenant_added,
          (SELECT l.id FROM leases l WHERE l.account_id=$1 AND l.state='active' ORDER BY l.created_at, l.id LIMIT 1) AS lease_id,
          EXISTS(SELECT 1 FROM payments p WHERE p.account_id=$1 AND p.state='posted') AS payment_added,
          EXISTS(SELECT 1 FROM memberships m WHERE m.account_id=$1 AND m.role_code IN ('accountant','assistant')
            AND m.state IN ('active','invited')) AS has_staff`, [account],
      );
      const approvals = setup.has_staff && plan.features.includes('approvals')
        ? (await tx.query(`SELECT
            (SELECT COUNT(*) FROM property_expenses WHERE account_id=$1 AND status='pending_approval') AS expenses,
            (SELECT COUNT(*) FROM invoice_correction_requests WHERE account_id=$1 AND state='pending') AS invoices`, [account])).rows[0]
        : {};
      const failed = setup.has_staff && plan.features.includes('reminders')
        ? (await tx.query("SELECT COUNT(*) AS n FROM notifications WHERE account_id=$1 AND status='failed'", [account])).rows[0].n
        : 0;
      return {
        setup: {
          buildingId: setup.building_id, unitAdded: Boolean(setup.unit_added), tenantAdded: Boolean(setup.tenant_added),
          leaseId: setup.lease_id, paymentAdded: Boolean(setup.payment_added),
        },
        approvals: { expenses: Number(approvals.expenses ?? 0), invoices: Number(approvals.invoices ?? 0) },
        failedMessages: Number(failed),
        overdue: await rent(true), dueSoon: await rent(false), ending: await ending(),
      };
    }, ctx.accountId);
  }

  /**
   * Enforces REP-011 & R-03:
   * - Tenants are denied landlord reports/exports.
   * - Landlord principal sees all properties in the account.
   * - Staff and explicitly invited co-owners see ONLY properties covered by their active membership_grants.
   *   Ownership percentages alone grant zero access (OWN-008, R-03).
   */
  private async allowedPropertyIds(
    tx: SqlClient,
    ctx: Context,
    permission: string,
  ): Promise<{ isPrincipal: boolean; propertyIds: string[] | null }> {
    await this.policy.principal(tx, ctx);
    if (ctx.contextType !== 'membership') throw denied();
    if (await this.isPrincipal(tx, ctx)) return { isPrincipal: true, propertyIds: null };

    const grants = await tx.query(
      'SELECT resource_id FROM membership_grants WHERE account_id=$1 AND membership_id=$2 AND permission_code=$3',
      [ctx.accountId, ctx.contextId, permission],
    );
    if (!grants.rowCount) throw denied();
    // Co-owners must have explicit property-scoped grants (R-03)
    if (ctx.role === 'coowner') {
      const scoped = grants.rows.map((r) => r.resource_id as string | null).filter((id): id is string => Boolean(id));
      if (scoped.length === 0) throw denied();
      return { isPrincipal: false, propertyIds: scoped };
    }
    if (grants.rows.some((r) => r.resource_id === null)) {
      return { isPrincipal: false, propertyIds: null };
    }
    return { isPrincipal: false, propertyIds: grants.rows.map((r) => r.resource_id as string) };
  }

  private checkPropertyScope(allowed: string[] | null, requestedPropertyId?: string | null) {
    if (requestedPropertyId && allowed && !allowed.includes(requestedPropertyId)) {
      throw denied();
    }
  }

  private async getMinorUnitsMap(tx: SqlClient): Promise<Map<string, number>> {
    const res = await tx.query('SELECT code, minor_units FROM currencies');
    const map = new Map<string, number>();
    for (const r of res.rows) {
      map.set(String(r.code), Number(r.minor_units));
    }
    return map;
  }

  /**
   * Resolve effective ownership arrangement for a property on a specific effective date (R-06).
   */
  private async resolveArrangementShares(
    tx: SqlClient,
    accountId: string,
    propertyId: string,
    effectiveDate: string,
  ): Promise<{ arrangementId: string; effectiveFrom: string; effectiveTo: string | null; shares: OwnershipShareInput[] } | null> {
    const arrRes = await tx.query(
      `SELECT id, effective_from, effective_to
       FROM ownership_arrangements
       WHERE account_id=$1 AND property_id=$2
         AND state IN ('active','retired')
         AND effective_from <= $3::date
         AND (effective_to IS NULL OR effective_to > $3::date)
       ORDER BY effective_from DESC
       LIMIT 1`,
      [accountId, propertyId, effectiveDate],
    );
    const arr = arrRes.rows[0];
    if (!arr) return null;

    const shRes = await tx.query(
      `SELECT s.party_id, o.legal_name, s.percentage
       FROM ownership_shares s
       JOIN ownership_parties o ON o.account_id=s.account_id AND o.id=s.party_id
       WHERE s.account_id=$1 AND s.arrangement_id=$2
       ORDER BY s.party_id ASC`,
      [accountId, arr.id],
    );

    return {
      arrangementId: arr.id,
      effectiveFrom: isoDateStr(arr.effective_from),
      effectiveTo: arr.effective_to ? isoDateStr(arr.effective_to) : null,
      shares: shRes.rows.map((r) => ({
        partyId: r.party_id,
        partyName: r.legal_name,
        percentage: Number(r.percentage),
      })),
    };
  }

  /**
   * LP-39, REP-001, REP-002, REP-003, REP-006:
   * Landlord dashboard summarizing authorized properties, units, occupancy, vacancies,
   * period invoiced/collected/outstanding, overdue balances, and upcoming lease expiries.
   */
  async dashboard(ctx: Context, query: ReportPeriodQuery) {
    const { periodStart, periodEnd } = defaultPeriod(query);
    return this.db.tx(async (tx) => {
      const { propertyIds: allowed } = await this.allowedPropertyIds(tx, ctx, 'reports.read');
      this.checkPropertyScope(allowed, query.propertyId);

      const propFilterSql = allowed ? 'AND p.id = ANY($2::uuid[])' : '';
      const propParams: unknown[] = [ctx.accountId];
      if (allowed) propParams.push(allowed);
      if (query.propertyId) {
        propParams.push(query.propertyId);
      }
      const singlePropSql = query.propertyId ? `AND p.id = $${propParams.length}` : '';

      const portfolioRes = await tx.query(
        `SELECT
           COUNT(DISTINCT p.id) AS properties_count,
           COUNT(DISTINCT CASE WHEN u.state = 'active' THEN u.id ELSE NULL END) AS total_units,
           COUNT(DISTINCT CASE WHEN l.state = 'active' THEN l.unit_id ELSE NULL END) AS occupied_units,
           COUNT(DISTINCT CASE WHEN r.state = 'active' AND r.expires_at > ${tx.dialect === 'mariadb' ? 'UTC_TIMESTAMP(6)' : 'now()'} THEN r.unit_id ELSE NULL END) AS reserved_units
         FROM properties p
         LEFT JOIN units u ON u.account_id=p.account_id AND u.property_id=p.id
         LEFT JOIN leases l ON l.account_id=u.account_id AND l.unit_id=u.id AND l.state='active'
         LEFT JOIN unit_reservations r ON r.account_id=u.account_id AND r.unit_id=u.id AND r.state='active' AND r.expires_at > ${tx.dialect === 'mariadb' ? 'UTC_TIMESTAMP(6)' : 'now()'}
         WHERE p.account_id=$1 AND p.state <> 'archived' ${propFilterSql} ${singlePropSql}`,
        propParams,
      );
      const pf = portfolioRes.rows[0];
      const totalUnits = Number(pf.total_units ?? 0);
      const occupiedUnits = Number(pf.occupied_units ?? 0);
      const reservedUnits = Number(pf.reserved_units ?? 0);
      const vacantUnits = Math.max(0, totalUnits - occupiedUnits - reservedUnits);
      const occupancyRate = totalUnits > 0 ? Number(((occupiedUnits / totalUnits) * 100).toFixed(2)) : 0;

      const summary = await this.buildRentalSummaryTx(tx, ctx.accountId!, allowed, {
        ...query,
        periodStart,
        periodEnd,
      });

      const overdue = await this.buildOverdueTx(tx, ctx.accountId!, allowed, query.propertyId);

      // Upcoming lease expiries within next 90 days (REP-006)
      const expParams: unknown[] = [ctx.accountId];
      let expWhere =
        tx.dialect === 'mariadb'
          ? "l.account_id=$1 AND l.state='active' AND l.end_exclusive IS NOT NULL AND l.end_exclusive <= DATE_ADD(UTC_DATE(), INTERVAL 90 DAY)"
          : "l.account_id=$1 AND l.state='active' AND l.end_exclusive IS NOT NULL AND l.end_exclusive <= (current_date + interval '90 days')";
      if (allowed) {
        expParams.push(allowed);
        expWhere += ` AND l.property_id = ANY($${expParams.length}::uuid[])`;
      }
      if (query.propertyId) {
        expParams.push(query.propertyId);
        expWhere += ` AND l.property_id = $${expParams.length}`;
      }
      const expiriesRes = await tx.query(
        `SELECT l.id AS lease_id, l.property_id, p.name AS property_name, l.unit_id, u.name AS unit_name,
                l.tenant_id, t.full_name AS tenant_name, l.start_on, l.end_exclusive, l.currency,
                EXISTS(SELECT 1 FROM leases nl WHERE nl.account_id=l.account_id AND nl.previous_lease_id=l.id) AS has_renewal
         FROM leases l
         JOIN properties p ON p.account_id=l.account_id AND p.id=l.property_id
         JOIN units u ON u.account_id=l.account_id AND u.id=l.unit_id
         JOIN tenants t ON t.account_id=l.account_id AND t.id=l.tenant_id
         WHERE ${expWhere}
         ORDER BY l.end_exclusive ASC
         LIMIT 50`,
        expParams,
      );

      return {
        periodStart,
        periodEnd,
        portfolio: {
          propertiesCount: Number(pf.properties_count ?? 0),
          totalUnits,
          occupiedUnits,
          reservedUnits,
          vacantUnits,
          occupancyRatePercent: occupancyRate,
        },
        financialByCurrency: summary.byCurrency,
        overdueSummary: {
          overdueInvoicesCount: overdue.items.length,
          totalsByCurrency: overdue.totalsByCurrency,
        },
        upcomingLeaseExpiries: expiriesRes.rows.map((r) => ({
          leaseId: r.lease_id,
          propertyId: r.property_id,
          propertyName: r.property_name,
          unitId: r.unit_id,
          unitName: r.unit_name,
          tenantId: r.tenant_id,
          tenantName: r.tenant_name,
          startOn: isoDateStr(r.start_on),
          endExclusive: isoDateStr(r.end_exclusive),
          currency: r.currency,
          hasRenewal: Boolean(r.has_renewal),
        })),
      };
    }, ctx.accountId);
  }

  /**
   * LP-37, SHR-001, REP-002, REP-004, REP-008:
   * Authoritative rental source summary separating invoiced, cash received, allocated,
   * unapplied credit, designated advance, security deposits, recorded vs authorized expenses,
   * and collectedLessAuthorizedExpenses.
   */
  async rentalSummary(ctx: Context, query: ReportPeriodQuery) {
    const { periodStart, periodEnd } = defaultPeriod(query);
    return this.db.tx(async (tx) => {
      const { propertyIds: allowed } = await this.allowedPropertyIds(tx, ctx, 'reports.read');
      this.checkPropertyScope(allowed, query.propertyId);
      return this.buildRentalSummaryTx(tx, ctx.accountId!, allowed, {
        ...query,
        periodStart,
        periodEnd,
      });
    }, ctx.accountId);
  }

  private async buildRentalSummaryTx(
    tx: SqlClient,
    accountId: string,
    allowedProperties: string[] | null,
    query: ReportPeriodQuery & { periodStart: string; periodEnd: string },
  ) {
    const minorMap = await this.getMinorUnitsMap(tx);

    const buildPropScope = (alias: string, baseParams: unknown[]) => {
      const parts: string[] = [];
      if (allowedProperties) {
        baseParams.push(allowedProperties);
        parts.push(`${alias}.property_id = ANY($${baseParams.length}::uuid[])`);
      }
      if (query.propertyId) {
        baseParams.push(query.propertyId);
        parts.push(`${alias}.property_id = $${baseParams.length}`);
      }
      if (query.currency) {
        baseParams.push(query.currency.toUpperCase());
        parts.push(`${alias}.currency = $${baseParams.length}`);
      }
      return parts.length ? 'AND ' + parts.join(' AND ') : '';
    };

    // 1. Invoiced lines & outstanding balance for invoices issued in period
    const invParams: unknown[] = [accountId, query.periodStart, query.periodEnd];
    const invScope = buildPropScope('i', invParams);
    const invRes = await tx.query(
      `SELECT i.property_id, p.name AS property_name, i.currency,
              COALESCE(SUM(CASE WHEN l.component='rent' THEN l.amount + COALESCE(adj.adj_sum,0) ELSE 0 END), 0) AS rent_invoiced,
              COALESCE(SUM(CASE WHEN l.component='additional_charge' THEN l.amount + COALESCE(adj.adj_sum,0) ELSE 0 END), 0) AS other_invoiced,
              COALESCE(SUM(CASE WHEN l.component='late_fee' THEN l.amount + COALESCE(adj.adj_sum,0) ELSE 0 END), 0) AS late_fee_invoiced
       FROM rent_invoices i
       JOIN properties p ON p.account_id=i.account_id AND p.id=i.property_id
       JOIN invoice_lines l ON l.account_id=i.account_id AND l.invoice_id=i.id
       LEFT JOIN (
         SELECT account_id, line_id, SUM(signed_amount) AS adj_sum
         FROM invoice_adjustments
         WHERE account_id=$1
         GROUP BY account_id, line_id
       ) adj ON adj.account_id=l.account_id AND adj.line_id=l.id
       WHERE i.account_id=$1 AND i.document_state='issued'
         AND i.issue_on >= $2::date AND i.issue_on <= $3::date
         ${invScope}
       GROUP BY i.property_id, p.name, i.currency`,
      invParams,
    );

    // 2. Current outstanding balance (as of now) across issued invoices
    const balParams: unknown[] = [accountId];
    const balScope = buildPropScope('i', balParams);
    const balRes = await tx.query(
      `SELECT i.property_id, p.name AS property_name, i.currency,
              COALESCE(SUM(b.balance), 0) AS outstanding_balance
       FROM rent_invoices i
       JOIN properties p ON p.account_id=i.account_id AND p.id=i.property_id
       JOIN invoice_balance_projection b ON b.account_id=i.account_id AND b.invoice_id=i.id
       WHERE i.account_id=$1 AND i.document_state='issued'
         ${balScope}
       GROUP BY i.property_id, p.name, i.currency`,
      balParams,
    );

    // 3. Cash received in period (property-local date of received_at)
    const payParams: unknown[] = [accountId, query.periodStart, query.periodEnd];
    const payScope = buildPropScope('pay', payParams);
    const payRes =
      tx.dialect === 'mariadb'
        ? await tx
            .query(
              `SELECT pay.property_id, p.name AS property_name, p.timezone, pay.currency, pay.amount_received, pay.received_at
               FROM payments pay
               JOIN properties p ON p.account_id=pay.account_id AND p.id=pay.property_id
               WHERE pay.account_id=$1 AND pay.state='posted'
                 AND pay.received_at >= DATE_SUB($2, INTERVAL 1 DAY)
                 AND pay.received_at < DATE_ADD($3, INTERVAL 2 DAY)
                 ${payScope}`,
              payParams,
            )
            .then((raw) => {
              const agg = new Map<string, { property_id: string; property_name: string; currency: string; cash_received: number }>();
              for (const r of raw.rows) {
                const dt = r.received_at instanceof Date ? r.received_at : new Date(String(r.received_at).replace(' ', 'T') + 'Z');
                const day = localDate(r.timezone, dt);
                if (day < query.periodStart || day > query.periodEnd) continue;
                const k = `${r.property_id}:${r.currency}`;
                const cur = agg.get(k) ?? { property_id: r.property_id, property_name: r.property_name, currency: r.currency, cash_received: 0 };
                cur.cash_received += Number(r.amount_received);
                agg.set(k, cur);
              }
              const rows = [...agg.values()];
              return { rows, rowCount: rows.length };
            })
        : await tx.query(
            `SELECT pay.property_id, p.name AS property_name, pay.currency,
                    COALESCE(SUM(pay.amount_received), 0) AS cash_received
             FROM payments pay
             JOIN properties p ON p.account_id=pay.account_id AND p.id=pay.property_id
             WHERE pay.account_id=$1 AND pay.state='posted'
               AND (pay.received_at AT TIME ZONE p.timezone)::date >= $2::date
               AND (pay.received_at AT TIME ZONE p.timezone)::date <= $3::date
               ${payScope}
             GROUP BY pay.property_id, p.name, pay.currency`,
            payParams,
          );

    // 4. Net allocations recognized in period (R-06 recognition_date)
    const allocParams: unknown[] = [accountId, query.periodStart, query.periodEnd];
    const allocScope = buildPropScope('i', allocParams);
    const allocRes = await tx.query(
      `SELECT i.property_id, p.name AS property_name, i.currency,
              COALESCE(SUM(CASE WHEN l.component='rent' THEN a.amount * a.direction ELSE 0 END), 0) AS rent_allocated,
              COALESCE(SUM(CASE WHEN l.component='additional_charge' THEN a.amount * a.direction ELSE 0 END), 0) AS other_allocated,
              COALESCE(SUM(CASE WHEN l.component='late_fee' THEN a.amount * a.direction ELSE 0 END), 0) AS late_fee_allocated
       FROM payment_allocations a
       JOIN rent_invoices i ON i.account_id=a.account_id AND i.id=a.invoice_id
       JOIN properties p ON p.account_id=i.account_id AND p.id=i.property_id
       JOIN invoice_lines l ON l.account_id=a.account_id AND l.id=a.invoice_line_id
       WHERE a.account_id=$1
         AND a.recognition_date >= $2::date AND a.recognition_date <= $3::date
         ${allocScope}
       GROUP BY i.property_id, p.name, i.currency`,
      allocParams,
    );

    // 5. Unapplied ordinary credit & designated advance rent (strictly separated per SHR-001)
    const fundParams: unknown[] = [accountId];
    const fundScope = buildPropScope('f', fundParams);
    const fundRes = await tx.query(
      `SELECT f.property_id, p.name AS property_name, f.currency, f.purpose,
              COALESCE(SUM(
                f.original_amount
                - COALESCE(alloc.net_alloc, 0)
                - COALESCE(ref.net_ref, 0)
              ), 0) AS remaining_amount
       FROM payment_funds f
       JOIN payments pay ON pay.account_id=f.account_id AND pay.id=f.payment_id AND pay.state='posted'
       JOIN properties p ON p.account_id=f.account_id AND p.id=f.property_id
       LEFT JOIN (
         SELECT account_id, fund_id, SUM(amount * direction) AS net_alloc
         FROM payment_allocations
         WHERE account_id=$1
         GROUP BY account_id, fund_id
       ) alloc ON alloc.account_id=f.account_id AND alloc.fund_id=f.id
       LEFT JOIN (
         SELECT account_id, fund_id, SUM(amount) AS net_ref
         FROM payment_refunds
         WHERE account_id=$1 AND state='posted'
         GROUP BY account_id, fund_id
       ) ref ON ref.account_id=f.account_id AND ref.fund_id=f.id
       WHERE f.account_id=$1 ${fundScope}
       GROUP BY f.property_id, p.name, f.currency, f.purpose`,
      fundParams,
    );

    // 6. Security deposits held (strictly separated from rent income per SHR-001)
    const depParams: unknown[] = [accountId];
    const depScope = buildPropScope('l', depParams);
    const depRes = await tx.query(
      `SELECT l.property_id, p.name AS property_name, da.currency,
              COALESCE(SUM(de.amount * de.direction), 0) AS deposits_held
       FROM deposit_accounts da
       JOIN leases l ON l.account_id=da.account_id AND l.id=da.lease_id
       JOIN properties p ON p.account_id=l.account_id AND p.id=l.property_id
       LEFT JOIN deposit_entries de ON de.account_id=da.account_id AND de.deposit_account_id=da.id
       WHERE da.account_id=$1 ${depScope}
       GROUP BY l.property_id, p.name, da.currency`,
      depParams,
    );

    // 7. Property expenses in period (distinguishing recorded vs authorized per EXP-005 & R-06)
    const expParams: unknown[] = [accountId, query.periodStart, query.periodEnd];
    const expScope = buildPropScope('e', expParams);
    const expRes = await tx.query(
      `SELECT e.property_id, p.name AS property_name, e.currency,
              COALESCE(SUM(CASE WHEN e.status IN ('pending_approval','authorized') THEN e.amount ELSE 0 END), 0) AS recorded_expenses,
              COALESCE(SUM(CASE WHEN e.status = 'authorized' THEN e.amount ELSE 0 END), 0) AS authorized_expenses,
              COALESCE(SUM(CASE WHEN e.status = 'pending_approval' THEN e.amount ELSE 0 END), 0) AS pending_expenses
       FROM property_expenses e
       JOIN properties p ON p.account_id=e.account_id AND p.id=e.property_id
       WHERE e.account_id=$1
         AND e.expense_date >= $2::date AND e.expense_date <= $3::date
         ${expScope}
       GROUP BY e.property_id, p.name, e.currency`,
      expParams,
    );

    type Bucket = {
      propertyId: string;
      propertyName: string;
      currency: string;
      minorUnits: number;
      rentInvoiced: bigint;
      otherChargesInvoiced: bigint;
      lateFeesInvoiced: bigint;
      cashReceived: bigint;
      rentAllocated: bigint;
      otherChargesAllocated: bigint;
      lateFeesAllocated: bigint;
      outstandingBalance: bigint;
      unappliedOrdinaryCredit: bigint;
      designatedAdvanceRent: bigint;
      securityDepositsHeld: bigint;
      recordedExpenses: bigint;
      authorizedExpenses: bigint;
      pendingExpenses: bigint;
    };

    const byProp = new Map<string, Bucket>();
    const getBucket = (propertyId: string, propertyName: string, currency: string): Bucket => {
      const key = `${propertyId}:${currency}`;
      let b = byProp.get(key);
      if (!b) {
        b = {
          propertyId,
          propertyName,
          currency,
          minorUnits: minorMap.get(currency) ?? 2,
          rentInvoiced: 0n,
          otherChargesInvoiced: 0n,
          lateFeesInvoiced: 0n,
          cashReceived: 0n,
          rentAllocated: 0n,
          otherChargesAllocated: 0n,
          lateFeesAllocated: 0n,
          outstandingBalance: 0n,
          unappliedOrdinaryCredit: 0n,
          designatedAdvanceRent: 0n,
          securityDepositsHeld: 0n,
          recordedExpenses: 0n,
          authorizedExpenses: 0n,
          pendingExpenses: 0n,
        };
        byProp.set(key, b);
      }
      return b;
    };

    for (const r of invRes.rows) {
      const b = getBucket(r.property_id, r.property_name, r.currency);
      b.rentInvoiced += toMinorUnits(r.rent_invoiced, b.minorUnits);
      b.otherChargesInvoiced += toMinorUnits(r.other_invoiced, b.minorUnits);
      b.lateFeesInvoiced += toMinorUnits(r.late_fee_invoiced, b.minorUnits);
    }
    for (const r of balRes.rows) {
      const b = getBucket(r.property_id, r.property_name, r.currency);
      b.outstandingBalance += toMinorUnits(r.outstanding_balance, b.minorUnits);
    }
    for (const r of payRes.rows) {
      const b = getBucket(r.property_id, r.property_name, r.currency);
      b.cashReceived += toMinorUnits(r.cash_received, b.minorUnits);
    }
    for (const r of allocRes.rows) {
      const b = getBucket(r.property_id, r.property_name, r.currency);
      b.rentAllocated += toMinorUnits(r.rent_allocated, b.minorUnits);
      b.otherChargesAllocated += toMinorUnits(r.other_allocated, b.minorUnits);
      b.lateFeesAllocated += toMinorUnits(r.late_fee_allocated, b.minorUnits);
    }
    for (const r of fundRes.rows) {
      const b = getBucket(r.property_id, r.property_name, r.currency);
      const rem = toMinorUnits(r.remaining_amount, b.minorUnits);
      if (r.purpose === 'ordinary') b.unappliedOrdinaryCredit += rem;
      else if (r.purpose === 'advance') b.designatedAdvanceRent += rem;
    }
    for (const r of depRes.rows) {
      const b = getBucket(r.property_id, r.property_name, r.currency);
      b.securityDepositsHeld += toMinorUnits(r.deposits_held, b.minorUnits);
    }
    for (const r of expRes.rows) {
      const b = getBucket(r.property_id, r.property_name, r.currency);
      b.recordedExpenses += toMinorUnits(r.recorded_expenses, b.minorUnits);
      b.authorizedExpenses += toMinorUnits(r.authorized_expenses, b.minorUnits);
      b.pendingExpenses += toMinorUnits(r.pending_expenses, b.minorUnits);
    }

    const byProperty = Array.from(byProp.values())
      .sort((a, b) => a.propertyName.localeCompare(b.propertyName))
      .map((b) => {
        const totalInvoiced = b.rentInvoiced + b.otherChargesInvoiced + b.lateFeesInvoiced;
        const totalAllocated = b.rentAllocated + b.otherChargesAllocated + b.lateFeesAllocated;
        const collectedLessAuthorizedExpenses = totalAllocated - b.authorizedExpenses;
        const mu = b.minorUnits;
        return {
          propertyId: b.propertyId,
          propertyName: b.propertyName,
          currency: b.currency,
          rentInvoiced: fromMinorUnits(b.rentInvoiced, mu),
          otherChargesInvoiced: fromMinorUnits(b.otherChargesInvoiced, mu),
          lateFeesInvoiced: fromMinorUnits(b.lateFeesInvoiced, mu),
          totalInvoiced: fromMinorUnits(totalInvoiced, mu),
          cashReceived: fromMinorUnits(b.cashReceived, mu),
          rentAllocated: fromMinorUnits(b.rentAllocated, mu),
          otherChargesAllocated: fromMinorUnits(b.otherChargesAllocated, mu),
          lateFeesAllocated: fromMinorUnits(b.lateFeesAllocated, mu),
          totalAllocated: fromMinorUnits(totalAllocated, mu),
          outstandingBalance: fromMinorUnits(b.outstandingBalance, mu),
          unappliedOrdinaryCredit: fromMinorUnits(b.unappliedOrdinaryCredit, mu),
          designatedAdvanceRent: fromMinorUnits(b.designatedAdvanceRent, mu),
          securityDepositsHeld: fromMinorUnits(b.securityDepositsHeld, mu),
          recordedExpenses: fromMinorUnits(b.recordedExpenses, mu),
          authorizedExpenses: fromMinorUnits(b.authorizedExpenses, mu),
          pendingExpenses: fromMinorUnits(b.pendingExpenses, mu),
          collectedLessAuthorizedExpenses: fromMinorUnits(collectedLessAuthorizedExpenses, mu),
        };
      });

    // Aggregate per currency (never mix currencies!)
    const currAgg = new Map<string, Bucket>();
    for (const b of byProp.values()) {
      let c = currAgg.get(b.currency);
      if (!c) {
        c = {
          ...b,
          propertyId: '',
          propertyName: 'Account Total',
        };
        currAgg.set(b.currency, c);
      } else {
        c.rentInvoiced += b.rentInvoiced;
        c.otherChargesInvoiced += b.otherChargesInvoiced;
        c.lateFeesInvoiced += b.lateFeesInvoiced;
        c.cashReceived += b.cashReceived;
        c.rentAllocated += b.rentAllocated;
        c.otherChargesAllocated += b.otherChargesAllocated;
        c.lateFeesAllocated += b.lateFeesAllocated;
        c.outstandingBalance += b.outstandingBalance;
        c.unappliedOrdinaryCredit += b.unappliedOrdinaryCredit;
        c.designatedAdvanceRent += b.designatedAdvanceRent;
        c.securityDepositsHeld += b.securityDepositsHeld;
        c.recordedExpenses += b.recordedExpenses;
        c.authorizedExpenses += b.authorizedExpenses;
        c.pendingExpenses += b.pendingExpenses;
      }
    }

    const byCurrency = Array.from(currAgg.values()).map((c) => {
      const totalInvoiced = c.rentInvoiced + c.otherChargesInvoiced + c.lateFeesInvoiced;
      const totalAllocated = c.rentAllocated + c.otherChargesAllocated + c.lateFeesAllocated;
      const collectedLessAuthorizedExpenses = totalAllocated - c.authorizedExpenses;
      const mu = c.minorUnits;
      return {
        currency: c.currency,
        rentInvoiced: fromMinorUnits(c.rentInvoiced, mu),
        otherChargesInvoiced: fromMinorUnits(c.otherChargesInvoiced, mu),
        lateFeesInvoiced: fromMinorUnits(c.lateFeesInvoiced, mu),
        totalInvoiced: fromMinorUnits(totalInvoiced, mu),
        cashReceived: fromMinorUnits(c.cashReceived, mu),
        rentAllocated: fromMinorUnits(c.rentAllocated, mu),
        otherChargesAllocated: fromMinorUnits(c.otherChargesAllocated, mu),
        lateFeesAllocated: fromMinorUnits(c.lateFeesAllocated, mu),
        totalAllocated: fromMinorUnits(totalAllocated, mu),
        outstandingBalance: fromMinorUnits(c.outstandingBalance, mu),
        unappliedOrdinaryCredit: fromMinorUnits(c.unappliedOrdinaryCredit, mu),
        designatedAdvanceRent: fromMinorUnits(c.designatedAdvanceRent, mu),
        securityDepositsHeld: fromMinorUnits(c.securityDepositsHeld, mu),
        recordedExpenses: fromMinorUnits(c.recordedExpenses, mu),
        authorizedExpenses: fromMinorUnits(c.authorizedExpenses, mu),
        pendingExpenses: fromMinorUnits(c.pendingExpenses, mu),
        collectedLessAuthorizedExpenses: fromMinorUnits(collectedLessAuthorizedExpenses, mu),
      };
    });

    return {
      periodStart: query.periodStart,
      periodEnd: query.periodEnd,
      measureDefinition:
        'collectedLessAuthorizedExpenses = totalAllocated (rent + additional charges + late fees recognized in period) minus authorizedExpenses (effective in period). Excludes security deposits, unapplied ordinary credit, and designated advance rent. No agency commission or owner remittance.',
      byProperty,
      byCurrency,
    };
  }

  /**
   * LP-37, LP-38, R-06, R-08, SHR-002, SHR-003, SHR-004, REP-007:
   * Ownership-share report attributing each recognized rent allocation (by recognition_date)
   * and each authorized property expense (by expense_date) to the effective historical ownership
   * arrangement on that date, with exact deterministic R-08 largest-remainder rounding.
   */
  async ownershipShareReport(ctx: Context, query: ReportPeriodQuery) {
    const { periodStart, periodEnd } = defaultPeriod(query);
    return this.db.tx(async (tx) => {
      const { propertyIds: allowed } = await this.allowedPropertyIds(tx, ctx, 'reports.read');
      this.checkPropertyScope(allowed, query.propertyId);
      return this.buildOwnershipShareTx(tx, ctx.accountId!, allowed, {
        ...query,
        periodStart,
        periodEnd,
      });
    }, ctx.accountId);
  }

  private async buildOwnershipShareTx(
    tx: SqlClient,
    accountId: string,
    allowedProperties: string[] | null,
    query: ReportPeriodQuery & { periodStart: string; periodEnd: string },
  ) {
    const minorMap = await this.getMinorUnitsMap(tx);

    // Fetch recognized allocations grouped by (property, currency, recognition_date)
    const allocParams: unknown[] = [accountId, query.periodStart, query.periodEnd];
    let allocFilter = '';
    if (allowedProperties) {
      allocParams.push(allowedProperties);
      allocFilter += ` AND i.property_id = ANY($${allocParams.length}::uuid[])`;
    }
    if (query.propertyId) {
      allocParams.push(query.propertyId);
      allocFilter += ` AND i.property_id = $${allocParams.length}`;
    }
    if (query.currency) {
      allocParams.push(query.currency.toUpperCase());
      allocFilter += ` AND i.currency = $${allocParams.length}`;
    }

    const allocRows = await tx.query(
      `SELECT i.property_id, p.name AS property_name, i.currency, a.recognition_date,
              COALESCE(SUM(a.amount * a.direction), 0) AS net_allocated
       FROM payment_allocations a
       JOIN rent_invoices i ON i.account_id=a.account_id AND i.id=a.invoice_id
       JOIN properties p ON p.account_id=i.account_id AND p.id=i.property_id
       WHERE a.account_id=$1
         AND a.recognition_date >= $2::date AND a.recognition_date <= $3::date
         ${allocFilter}
       GROUP BY i.property_id, p.name, i.currency, a.recognition_date
       HAVING COALESCE(SUM(a.amount * a.direction), 0) <> 0`,
      allocParams,
    );

    // Fetch authorized expenses grouped by (property, currency, expense_date)
    const expParams: unknown[] = [accountId, query.periodStart, query.periodEnd];
    let expFilter = '';
    if (allowedProperties) {
      expParams.push(allowedProperties);
      expFilter += ` AND e.property_id = ANY($${expParams.length}::uuid[])`;
    }
    if (query.propertyId) {
      expParams.push(query.propertyId);
      expFilter += ` AND e.property_id = $${expParams.length}`;
    }
    if (query.currency) {
      expParams.push(query.currency.toUpperCase());
      expFilter += ` AND e.currency = $${expParams.length}`;
    }

    const expRows = await tx.query(
      `SELECT e.property_id, p.name AS property_name, e.currency, e.expense_date,
              COALESCE(SUM(e.amount), 0) AS authorized_expenses
       FROM property_expenses e
       JOIN properties p ON p.account_id=e.account_id AND p.id=e.property_id
       WHERE e.account_id=$1 AND e.status='authorized'
         AND e.expense_date >= $2::date AND e.expense_date <= $3::date
         ${expFilter}
       GROUP BY e.property_id, p.name, e.currency, e.expense_date`,
      expParams,
    );

    // Group by (propertyId, arrangementId, currency) so mid-period ownership changes are kept distinct!
    type ArrangementBucket = {
      propertyId: string;
      propertyName: string;
      currency: string;
      minorUnits: number;
      arrangementId: string;
      effectiveFrom: string;
      effectiveTo: string | null;
      ownershipMode: 'sole' | 'joint';
      shares: OwnershipShareInput[];
      allocatedIncomeMinor: bigint;
      authorizedExpensesMinor: bigint;
    };

    const buckets = new Map<string, ArrangementBucket>();
    const arrangementCache = new Map<string, Awaited<ReturnType<ReportsService['resolveArrangementShares']>>>();

    const getArrangement = async (propertyId: string, dateStr: string) => {
      const ck = `${propertyId}:${dateStr}`;
      if (!arrangementCache.has(ck)) {
        arrangementCache.set(ck, await this.resolveArrangementShares(tx, accountId, propertyId, dateStr));
      }
      return arrangementCache.get(ck)!;
    };

    const getArrBucket = async (propertyId: string, propertyName: string, currency: string, dateStr: string) => {
      const arr = await getArrangement(propertyId, dateStr);
      if (!arr || arr.shares.length === 0) {
        throw bad(`No active or historical ownership arrangement covers property ${propertyName} on ${dateStr}.`);
      }
      const key = `${propertyId}:${arr.arrangementId}:${currency}`;
      let b = buckets.get(key);
      if (!b) {
        b = {
          propertyId,
          propertyName,
          currency,
          minorUnits: minorMap.get(currency) ?? 2,
          arrangementId: arr.arrangementId,
          effectiveFrom: arr.effectiveFrom,
          effectiveTo: arr.effectiveTo,
          ownershipMode: arr.shares.length === 1 ? 'sole' : 'joint',
          shares: arr.shares,
          allocatedIncomeMinor: 0n,
          authorizedExpensesMinor: 0n,
        };
        buckets.set(key, b);
      }
      return b;
    };

    for (const r of allocRows.rows) {
      const mu = minorMap.get(r.currency) ?? 2;
      const b = await getArrBucket(r.property_id, r.property_name, r.currency, isoDateStr(r.recognition_date));
      b.allocatedIncomeMinor += toMinorUnits(r.net_allocated, mu);
    }

    for (const r of expRows.rows) {
      const mu = minorMap.get(r.currency) ?? 2;
      const b = await getArrBucket(r.property_id, r.property_name, r.currency, isoDateStr(r.expense_date));
      b.authorizedExpensesMinor += toMinorUnits(r.authorized_expenses, mu);
    }

    const propertyBreakdowns = Array.from(buckets.values())
      .sort((a, b) => a.propertyName.localeCompare(b.propertyName) || a.effectiveFrom.localeCompare(b.effectiveFrom))
      .map((b) => {
        const netMeasureMinor = b.allocatedIncomeMinor - b.authorizedExpensesMinor;
        const incomeShares = allocateOwnershipShares(b.allocatedIncomeMinor, b.shares, b.minorUnits);
        const expenseShares = allocateOwnershipShares(b.authorizedExpensesMinor, b.shares, b.minorUnits);
        const netShares = allocateOwnershipShares(netMeasureMinor, b.shares, b.minorUnits);

        const expByParty = new Map(expenseShares.map((s) => [s.partyId, s]));
        const netByParty = new Map(netShares.map((s) => [s.partyId, s]));

        let partyRows = incomeShares.map((inc) => {
          const exp = expByParty.get(inc.partyId);
          const net = netByParty.get(inc.partyId);
          return {
            partyId: inc.partyId,
            partyName: inc.partyName,
            percentage: inc.percentage,
            attributedIncome: inc.amount,
            attributedAuthorizedExpenses: exp ? exp.amount : 0,
            attributedNetMeasure: net ? net.amount : 0,
            attributedNetMeasureMinor: net ? net.amountMinor : 0n,
          };
        });

        // Reconcile check (R-08): sum of rounded net shares === netMeasureMinor
        const sumNetSharesMinor = partyRows.reduce((acc, p) => acc + p.attributedNetMeasureMinor, 0n);
        const reconciled = sumNetSharesMinor === netMeasureMinor;

        if (query.partyId) {
          partyRows = partyRows.filter((p) => p.partyId === query.partyId);
        }

        return {
          propertyId: b.propertyId,
          propertyName: b.propertyName,
          currency: b.currency,
          arrangementId: b.arrangementId,
          ownershipMode: b.ownershipMode,
          effectiveFrom: b.effectiveFrom,
          effectiveTo: b.effectiveTo,
          sourceAllocatedIncome: fromMinorUnits(b.allocatedIncomeMinor, b.minorUnits),
          sourceAuthorizedExpenses: fromMinorUnits(b.authorizedExpensesMinor, b.minorUnits),
          sourceCollectedLessAuthorizedExpenses: fromMinorUnits(netMeasureMinor, b.minorUnits),
          reconciled,
          partyShares: partyRows.map(({ attributedNetMeasureMinor: _ignored, ...rest }) => rest),
        };
      })
      .filter((b) => !query.partyId || b.partyShares.length > 0);

    return {
      periodStart: query.periodStart,
      periodEnd: query.periodEnd,
      recognitionRule:
        'Rent attributed by effective ownership arrangement on recognition date (later of cash receipt and invoice allocation in building timezone). Authorized expenses attributed by expense date.',
      roundingRule:
        'Exact currency precision; sole owner receives 100%; joint residuals allocated by largest remainder with partyId ascending tie-break.',
      disclaimer: INFORMATIONAL_SHARE_DISCLAIMER,
      breakdowns: propertyBreakdowns,
    };
  }

  /**
   * Accounting & Tax Summary Report:
   * Summarizes recognized rental income (excluding deposits and unapplied funds),
   * deductible vs non-deductible authorized operating expenses by category, and net taxable measure.
   */
  async taxSummary(ctx: Context, query: ReportPeriodQuery) {
    const { periodStart, periodEnd } = defaultPeriod(query);
    return this.db.tx(async (tx) => {
      const { propertyIds: allowed } = await this.allowedPropertyIds(tx, ctx, 'reports.read');
      this.checkPropertyScope(allowed, query.propertyId);
      return this.buildTaxSummaryTx(tx, ctx.accountId!, allowed, {
        ...query,
        periodStart,
        periodEnd,
      });
    }, ctx.accountId);
  }

  private async buildTaxSummaryTx(
    tx: SqlClient,
    accountId: string,
    allowedProperties: string[] | null,
    query: ReportPeriodQuery & { periodStart: string; periodEnd: string },
  ) {
    const rental = await this.buildRentalSummaryTx(tx, accountId, allowedProperties, query);
    const minorMap = await this.getMinorUnitsMap(tx);

    const params: unknown[] = [accountId, query.periodStart, query.periodEnd];
    let filter = '';
    if (allowedProperties) {
      params.push(allowedProperties);
      filter += ` AND e.property_id = ANY($${params.length}::uuid[])`;
    }
    if (query.propertyId) {
      params.push(query.propertyId);
      filter += ` AND e.property_id = $${params.length}`;
    }
    if (query.currency) {
      params.push(query.currency.toUpperCase());
      filter += ` AND e.currency = $${params.length}`;
    }

    const expCatRes = await tx.query(
      `SELECT e.property_id, p.name AS property_name, e.currency, e.category, e.tax_deductible,
              COALESCE(SUM(e.amount), 0) AS total_amount,
              COUNT(*)::int AS item_count
       FROM property_expenses e
       JOIN properties p ON p.account_id=e.account_id AND p.id=e.property_id
       WHERE e.account_id=$1 AND e.status='authorized'
         AND e.expense_date >= $2::date AND e.expense_date <= $3::date
         ${filter}
       GROUP BY e.property_id, p.name, e.currency, e.category, e.tax_deductible
       ORDER BY p.name ASC, e.category ASC`,
      params,
    );

    const dedByProp = new Map<string, { deductible: bigint; nonDeductible: bigint }>();
    for (const r of expCatRes.rows) {
      const key = `${r.property_id}:${r.currency}`;
      const mu = minorMap.get(r.currency) ?? 2;
      const cur = dedByProp.get(key) ?? { deductible: 0n, nonDeductible: 0n };
      const amt = toMinorUnits(r.total_amount, mu);
      if (r.tax_deductible) cur.deductible += amt;
      else cur.nonDeductible += amt;
      dedByProp.set(key, cur);
    }

    const byProperty = rental.byProperty.map((p) => {
      const mu = minorMap.get(p.currency) ?? 2;
      const key = `${p.propertyId}:${p.currency}`;
      const d = dedByProp.get(key) ?? { deductible: 0n, nonDeductible: 0n };
      const grossTaxableMinor = toMinorUnits(p.totalAllocated, mu);
      const netTaxableMinor = grossTaxableMinor - d.deductible;
      return {
        propertyId: p.propertyId,
        propertyName: p.propertyName,
        currency: p.currency,
        grossRecognizedRentalIncome: p.totalAllocated,
        excludedSecurityDepositsHeld: p.securityDepositsHeld,
        excludedUnappliedCredit: p.unappliedOrdinaryCredit,
        excludedDesignatedAdvanceRent: p.designatedAdvanceRent,
        deductibleAuthorizedExpenses: fromMinorUnits(d.deductible, mu),
        nonDeductibleAuthorizedExpenses: fromMinorUnits(d.nonDeductible, mu),
        netRentalIncomeBeforeTax: fromMinorUnits(netTaxableMinor, mu),
      };
    });

    const expenseCategories = expCatRes.rows.map((r) => ({
      propertyId: r.property_id,
      propertyName: r.property_name,
      currency: r.currency,
      category: r.category,
      taxDeductible: Boolean(r.tax_deductible),
      authorizedAmount: Number(r.total_amount),
      itemCount: Number(r.item_count),
    }));

    return {
      periodStart: query.periodStart,
      periodEnd: query.periodEnd,
      disclaimer: TAX_SUMMARY_DISCLAIMER,
      byProperty,
      expenseCategories,
    };
  }

  /**
   * LP-39, REP-003, REP-004, REP-005, REP-006:
   * Property performance & occupancy report (collection efficiency, occupancy rate, expense ratio,
   * overdue invoices, and tenant balance overview).
   */
  async propertyPerformance(ctx: Context, query: ReportPeriodQuery) {
    const { periodStart, periodEnd } = defaultPeriod(query);
    return this.db.tx(async (tx) => {
      const { propertyIds: allowed } = await this.allowedPropertyIds(tx, ctx, 'reports.read');
      this.checkPropertyScope(allowed, query.propertyId);
      return this.buildPerformanceTx(tx, ctx.accountId!, allowed, {
        ...query,
        periodStart,
        periodEnd,
      });
    }, ctx.accountId);
  }

  private async buildPerformanceTx(
    tx: SqlClient,
    accountId: string,
    allowedProperties: string[] | null,
    query: ReportPeriodQuery & { periodStart: string; periodEnd: string },
  ) {
    const rental = await this.buildRentalSummaryTx(tx, accountId, allowedProperties, query);
    const params: unknown[] = [accountId];
    let filter = '';
    if (allowedProperties) {
      params.push(allowedProperties);
      filter += ` AND p.id = ANY($${params.length}::uuid[])`;
    }
    if (query.propertyId) {
      params.push(query.propertyId);
      filter += ` AND p.id = $${params.length}`;
    }

    const occRes = await tx.query(
      `SELECT p.id AS property_id, p.name AS property_name, p.currency,
              COUNT(DISTINCT CASE WHEN u.state='active' THEN u.id ELSE NULL END) AS total_units,
              COUNT(DISTINCT CASE WHEN l.state='active' THEN l.unit_id ELSE NULL END) AS occupied_units,
              COUNT(DISTINCT CASE WHEN r.state='active' AND r.expires_at > ${tx.dialect === 'mariadb' ? 'UTC_TIMESTAMP(6)' : 'now()'} THEN r.unit_id ELSE NULL END) AS reserved_units
       FROM properties p
       LEFT JOIN units u ON u.account_id=p.account_id AND u.property_id=p.id
       LEFT JOIN leases l ON l.account_id=u.account_id AND l.unit_id=u.id AND l.state='active'
       LEFT JOIN unit_reservations r ON r.account_id=u.account_id AND r.unit_id=u.id AND r.state='active' AND r.expires_at > ${tx.dialect === 'mariadb' ? 'UTC_TIMESTAMP(6)' : 'now()'}
       WHERE p.account_id=$1 AND p.state <> 'archived' ${filter}
       GROUP BY p.id, p.name, p.currency
       ORDER BY p.name ASC`,
      params,
    );

    const rentalByProp = new Map(rental.byProperty.map((p) => [p.propertyId, p]));

    const properties = occRes.rows.map((r) => {
      const fin = rentalByProp.get(r.property_id);
      const totalUnits = Number(r.total_units ?? 0);
      const occupiedUnits = Number(r.occupied_units ?? 0);
      const reservedUnits = Number(r.reserved_units ?? 0);
      const vacantUnits = Math.max(0, totalUnits - occupiedUnits - reservedUnits);
      const occupancyRatePercent = totalUnits > 0 ? Number(((occupiedUnits / totalUnits) * 100).toFixed(2)) : 0;

      const totalInvoiced = fin?.totalInvoiced ?? 0;
      const totalAllocated = fin?.totalAllocated ?? 0;
      const authorizedExpenses = fin?.authorizedExpenses ?? 0;
      const collectionEfficiencyPercent =
        totalInvoiced > 0 ? Number(((totalAllocated / totalInvoiced) * 100).toFixed(2)) : 0;
      const expenseRatioPercent =
        totalAllocated > 0 ? Number(((authorizedExpenses / totalAllocated) * 100).toFixed(2)) : 0;

      return {
        propertyId: r.property_id,
        propertyName: r.property_name,
        currency: r.currency,
        totalUnits,
        occupiedUnits,
        reservedUnits,
        vacantUnits,
        occupancyRatePercent,
        totalInvoiced,
        totalAllocated,
        outstandingBalance: fin?.outstandingBalance ?? 0,
        authorizedExpenses,
        collectedLessAuthorizedExpenses: fin?.collectedLessAuthorizedExpenses ?? 0,
        collectionEfficiencyPercent,
        expenseRatioPercent,
      };
    });

    return {
      periodStart: query.periodStart,
      periodEnd: query.periodEnd,
      properties,
    };
  }

  /**
   * REP-003: Overdue invoices and balances.
   */
  async overdueInvoices(ctx: Context, query: ReportPeriodQuery) {
    return this.db.tx(async (tx) => {
      const { propertyIds: allowed } = await this.allowedPropertyIds(tx, ctx, 'reports.read');
      this.checkPropertyScope(allowed, query.propertyId);
      return this.buildOverdueTx(tx, ctx.accountId!, allowed, query.propertyId);
    }, ctx.accountId);
  }

  private async buildOverdueTx(
    tx: SqlClient,
    accountId: string,
    allowedProperties: string[] | null,
    propertyId?: string,
  ) {
    const params: unknown[] = [accountId];
    let filter = '';
    if (allowedProperties) {
      params.push(allowedProperties);
      filter += ` AND i.property_id = ANY($${params.length}::uuid[])`;
    }
    if (propertyId) {
      params.push(propertyId);
      filter += ` AND i.property_id = $${params.length}`;
    }

    const res =
      tx.dialect === 'mariadb'
        ? await tx
            .query(
              `SELECT i.id AS invoice_id, i.invoice_number, i.property_id, p.name AS property_name, p.timezone,
                      i.unit_id, u.name AS unit_name, i.tenant_id, t.full_name AS tenant_name,
                      i.currency, i.issue_on, i.due_on, i.grace_end_on,
                      b.net_charges, b.net_allocated, b.balance
               FROM rent_invoices i
               JOIN properties p ON p.account_id=i.account_id AND p.id=i.property_id
               JOIN units u ON u.account_id=i.account_id AND u.id=i.unit_id
               JOIN tenants t ON t.account_id=i.account_id AND t.id=i.tenant_id
               JOIN invoice_balance_projection b ON b.account_id=i.account_id AND b.invoice_id=i.id
               WHERE i.account_id=$1 AND i.document_state='issued'
                 AND b.balance > 0
                 ${filter}
               ORDER BY i.due_on ASC, i.invoice_number ASC`,
              params,
            )
            .then((raw) => {
              const filtered = raw.rows
                .map((r) => {
                  const today = localDate(r.timezone);
                  const dueStr = String(r.due_on).slice(0, 10);
                  const diffMs = Date.parse(today + 'T00:00:00Z') - Date.parse(dueStr + 'T00:00:00Z');
                  const daysPastDue = Math.max(0, Math.floor(diffMs / 86400000));
                  return { ...r, days_past_due: daysPastDue, _today: today, _due: dueStr };
                })
                .filter((r) => r._due < r._today);
              return { rows: filtered, rowCount: filtered.length };
            })
        : await tx.query(
            `SELECT i.id AS invoice_id, i.invoice_number, i.property_id, p.name AS property_name,
                    i.unit_id, u.name AS unit_name, i.tenant_id, t.full_name AS tenant_name,
                    i.currency, i.issue_on, i.due_on, i.grace_end_on,
                    b.net_charges, b.net_allocated, b.balance,
                    GREATEST(0, ((now() AT TIME ZONE p.timezone)::date - i.due_on))::int AS days_past_due
             FROM rent_invoices i
             JOIN properties p ON p.account_id=i.account_id AND p.id=i.property_id
             JOIN units u ON u.account_id=i.account_id AND u.id=i.unit_id
             JOIN tenants t ON t.account_id=i.account_id AND t.id=i.tenant_id
             JOIN invoice_balance_projection b ON b.account_id=i.account_id AND b.invoice_id=i.id
             WHERE i.account_id=$1 AND i.document_state='issued'
               AND b.balance > 0
               AND i.due_on < (now() AT TIME ZONE p.timezone)::date
               ${filter}
             ORDER BY i.due_on ASC, i.invoice_number ASC`,
            params,
          );

    const totalsByCurrency: Record<string, number> = {};
    const items = res.rows.map((r) => {
      const bal = Number(r.balance);
      totalsByCurrency[r.currency] = Number(((totalsByCurrency[r.currency] ?? 0) + bal).toFixed(4));
      return {
        invoiceId: r.invoice_id,
        invoiceNumber: r.invoice_number,
        propertyId: r.property_id,
        propertyName: r.property_name,
        unitId: r.unit_id,
        unitName: r.unit_name,
        tenantId: r.tenant_id,
        tenantName: r.tenant_name,
        currency: r.currency,
        issueOn: isoDateStr(r.issue_on),
        dueOn: isoDateStr(r.due_on),
        graceEndOn: isoDateStr(r.grace_end_on),
        netCharges: Number(r.net_charges),
        netAllocated: Number(r.net_allocated),
        balance: bal,
        daysPastDue: Number(r.days_past_due),
      };
    });

    return { items, totalsByCurrency };
  }

  /**
   * REP-005: Tenant balance & history view within authorized account/property scope.
   */
  async tenantBalances(ctx: Context, query: ReportPeriodQuery) {
    return this.db.tx(async (tx) => {
      const { propertyIds: allowed } = await this.allowedPropertyIds(tx, ctx, 'reports.read');
      this.checkPropertyScope(allowed, query.propertyId);

      const params: unknown[] = [ctx.accountId];
      let filter = '';
      if (allowed) {
        params.push(allowed);
        filter += ` AND l.property_id = ANY($${params.length}::uuid[])`;
      }
      if (query.propertyId) {
        params.push(query.propertyId);
        filter += ` AND l.property_id = $${params.length}`;
      }

      const res = await tx.query(
        `SELECT t.id AS tenant_id, t.full_name, t.phone, t.state AS tenant_state,
                l.property_id, p.name AS property_name, l.currency,
                COALESCE(SUM(b.net_charges), 0) AS total_invoiced,
                COALESCE(SUM(b.net_allocated), 0) AS total_allocated,
                COALESCE(SUM(b.balance), 0) AS total_outstanding
         FROM tenants t
         JOIN leases l ON l.account_id=t.account_id AND l.tenant_id=t.id
         JOIN properties p ON p.account_id=l.account_id AND p.id=l.property_id
         LEFT JOIN rent_invoices i ON i.account_id=l.account_id AND i.lease_id=l.id AND i.document_state='issued'
         LEFT JOIN invoice_balance_projection b ON b.account_id=i.account_id AND b.invoice_id=i.id
         WHERE t.account_id=$1 ${filter}
         GROUP BY t.id, t.full_name, t.phone, t.state, l.property_id, p.name, l.currency
         ORDER BY total_outstanding DESC, t.full_name ASC`,
        params,
      );

      return {
        items: res.rows.map((r) => ({
          tenantId: r.tenant_id,
          fullName: r.full_name,
          phone: r.phone,
          tenantState: r.tenant_state,
          propertyId: r.property_id,
          propertyName: r.property_name,
          currency: r.currency,
          totalInvoiced: Number(r.total_invoiced),
          totalAllocated: Number(r.total_allocated),
          totalOutstanding: Number(r.total_outstanding),
        })),
      };
    }, ctx.accountId);
  }

  /**
   * LP-38, R-06: Issue an immutable report snapshot (or linked revision of a previously issued report).
   */
  async issueReport(ctx: Context, input: IssueReportInput, key: string, requestId: string) {
    if (input.periodEnd < input.periodStart) {
      throw bad('periodEnd must be on or after periodStart.');
    }
    if (input.revisionOfId && !input.supersedesReason) {
      throw bad('supersedesReason is required when issuing a linked revision of an existing report (R-06).');
    }

    return this.commands.run(
      ctx,
      requestId,
      'reports.issue',
      key,
      input,
      async (tx) => {
        const { propertyIds: allowed } = await this.allowedPropertyIds(tx, ctx, 'reports.issue');
        this.checkPropertyScope(allowed, input.propertyId);
        if (ctx.role === 'coowner') throw denied();
      },
      async (tx) => {
        const { propertyIds: allowed } = await this.allowedPropertyIds(tx, ctx, 'reports.issue');
        let revisionNumber = 1;
        if (input.revisionOfId) {
          const prevRes = await tx.query(
            'SELECT id, report_type, revision_number FROM issued_reports WHERE account_id=$1 AND id=$2',
            [ctx.accountId, input.revisionOfId],
          );
          const prev = prevRes.rows[0];
          if (!prev) throw missing();
          if (prev.report_type !== input.reportType) {
            throw conflict('Revision must match the reportType of the superseded report.');
          }
          revisionNumber = Number(prev.revision_number) + 1;
        }

        const q = {
          periodStart: input.periodStart,
          periodEnd: input.periodEnd,
          propertyId: input.propertyId ?? undefined,
          currency: input.currency,
        };

        let snapshot: Record<string, unknown>;
        let disclaimer = INFORMATIONAL_SHARE_DISCLAIMER;
        if (input.reportType === 'monthly_landlord_summary') {
          snapshot = await this.buildRentalSummaryTx(tx, ctx.accountId!, allowed, q);
        } else if (input.reportType === 'ownership_share_summary') {
          snapshot = await this.buildOwnershipShareTx(tx, ctx.accountId!, allowed, q);
        } else if (input.reportType === 'tax_summary') {
          snapshot = await this.buildTaxSummaryTx(tx, ctx.accountId!, allowed, q);
          disclaimer = TAX_SUMMARY_DISCLAIMER;
        } else {
          snapshot = await this.buildPerformanceTx(tx, ctx.accountId!, allowed, q);
        }

        let currency = input.currency?.toUpperCase();
        if (!currency && input.propertyId) {
          const p = (
            await tx.query('SELECT currency FROM properties WHERE account_id=$1 AND id=$2', [
              ctx.accountId,
              input.propertyId,
            ])
          ).rows[0];
          if (p) currency = p.currency;
        }
        if (!currency) {
          const p = (
            await tx.query('SELECT currency FROM properties WHERE account_id=$1 ORDER BY created_at ASC LIMIT 1', [
              ctx.accountId,
            ])
          ).rows[0];
          currency = p?.currency ?? 'UGX';
        }

        const snapshotJson = JSON.stringify(snapshot);
        const sha256 = createHash('sha256').update(snapshotJson).digest('hex');
        const id = randomUUID();

        const inserted = await tx.query(
          `INSERT INTO issued_reports (
             id, account_id, report_type, property_id, period_start, period_end, currency,
             revision_number, revision_of_id, supersedes_reason, snapshot, snapshot_sha256,
             disclaimer, issued_by
           )
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
           RETURNING *`,
          [
            id,
            ctx.accountId,
            input.reportType,
            input.propertyId ?? null,
            input.periodStart,
            input.periodEnd,
            currency,
            revisionNumber,
            input.revisionOfId ?? null,
            input.supersedesReason ?? null,
            snapshotJson,
            sha256,
            disclaimer,
            ctx.userId,
          ],
        );

        return {
          data: this.issuedView(inserted.rows[0]),
          action: input.revisionOfId ? 'report.revised' : 'report.issued',
          targetId: id,
          targetType: 'issued_report',
          safeChange: {
            reportType: input.reportType,
            periodStart: input.periodStart,
            periodEnd: input.periodEnd,
            revisionNumber,
            revisionOfId: input.revisionOfId ?? null,
            snapshotSha256: sha256,
          },
        };
      },
    );
  }

  private issuedView(row: Record<string, any>) {
    return {
      id: row.id,
      accountId: row.account_id,
      reportType: row.report_type,
      propertyId: row.property_id ?? null,
      periodStart: isoDateStr(row.period_start),
      periodEnd: isoDateStr(row.period_end),
      currency: row.currency,
      revisionNumber: Number(row.revision_number),
      revisionOfId: row.revision_of_id ?? null,
      supersedesReason: row.supersedes_reason ?? null,
      snapshot: row.snapshot,
      snapshotSha256: row.snapshot_sha256,
      disclaimer: row.disclaimer,
      issuedBy: row.issued_by,
      issuedAt: row.issued_at,
    };
  }

  async listIssuedReports(ctx: Context, query: IssuedReportListQuery) {
    return this.db.tx(async (tx) => {
      const { propertyIds: allowed } = await this.allowedPropertyIds(tx, ctx, 'reports.read');
      this.checkPropertyScope(allowed, query.propertyId);

      const params: unknown[] = [ctx.accountId];
      const where: string[] = ['account_id=$1'];
      if (allowed) {
        params.push(allowed);
        where.push(`property_id = ANY($${params.length}::uuid[])`);
      }
      if (query.reportType) {
        params.push(query.reportType);
        where.push(`report_type=$${params.length}`);
      }
      if (query.propertyId) {
        params.push(query.propertyId);
        where.push(`property_id=$${params.length}`);
      }
      params.push(query.limit);

      const res = await tx.query(
        `SELECT * FROM issued_reports
         WHERE ${where.join(' AND ')}
         ORDER BY issued_at DESC
         LIMIT $${params.length}`,
        params,
      );
      return { items: res.rows.map((r) => this.issuedView(r)) };
    }, ctx.accountId);
  }

  async getIssuedReport(ctx: Context, reportId: string) {
    return this.db.tx(async (tx) => {
      const { propertyIds: allowed } = await this.allowedPropertyIds(tx, ctx, 'reports.read');
      const res = await tx.query('SELECT * FROM issued_reports WHERE account_id=$1 AND id=$2', [
        ctx.accountId,
        reportId,
      ]);
      const row = res.rows[0];
      if (!row) throw missing();
      if (allowed && (!row.property_id || !allowed.includes(row.property_id))) throw denied();
      return this.issuedView(row);
    }, ctx.accountId);
  }

  /**
   * LP-39, REP-010, REP-011, R-10:
   * Authorized CSV and PDF 1.4 exports with identical account/property scope as on-screen reports.
   * Logs every export in report_exports + audit_events.
   */
  async essentialReport(ctx: Context, query: EssentialReportQuery) {
    const period = defaultPeriod(query);
    return this.db.tx(async (tx) => {
      const { propertyIds } = await this.allowedPropertyIds(tx, ctx, 'reports.read');
      this.checkPropertyScope(propertyIds, query.propertyId);
      return this.buildEssentialTx(tx, ctx.accountId!, propertyIds, { ...query, ...period });
    }, ctx.accountId);
  }

  private async buildEssentialTx(
    tx: SqlClient,
    accountId: string,
    propertyIds: string[] | null,
    query: EssentialReportQuery & { periodStart: string; periodEnd: string; currency?: string; partyId?: string },
  ): Promise<ReportTable> {
    if (query.reportType === 'receivables_aging') {
      const data = await this.buildOverdueTx(tx, accountId, propertyIds, query.propertyId);
      return receivablesAging(data.items);
    }
    if (query.reportType === 'tax_summary') {
      const data = await this.buildTaxSummaryTx(tx, accountId, propertyIds, query);
      return {
        title: 'Rental Accounting and Tax Summary',
        description: TAX_SUMMARY_DISCLAIMER,
        headers: [
          'Building', 'Currency', 'Gross recognized rental income', 'Deductible authorized expenses',
          'Non-deductible authorized expenses', 'Net rental income before tax', 'Excluded deposits held',
        ],
        rows: data.byProperty.map((row) => [
          row.propertyName, row.currency, row.grossRecognizedRentalIncome, row.deductibleAuthorizedExpenses,
          row.nonDeductibleAuthorizedExpenses, row.netRentalIncomeBeforeTax, row.excludedSecurityDepositsHeld,
        ]),
      };
    }
    if (query.reportType === 'ownership_share_summary') {
      const data = await this.buildOwnershipShareTx(tx, accountId, propertyIds, query);
      return {
        title: 'Owner Statements',
        description: 'Income and expenses attributed by effective ownership share. The attributed net is informational. Owner disbursements are not recorded.',
        headers: [
          'Building', 'Ownership mode', 'Effective from', 'Currency', 'Owner', 'Share (%)',
          'Attributed income', 'Attributed expenses', 'Attributed net',
        ],
        rows: data.breakdowns.flatMap((building) => building.partyShares.map((share) => [
          building.propertyName, building.ownershipMode, building.effectiveFrom, building.currency,
          share.partyName, share.percentage, share.attributedIncome, share.attributedAuthorizedExpenses, share.attributedNetMeasure,
        ])),
      };
    }
    return propertyReport(tx, { accountId, propertyIds, ...query }, query.reportType);
  }

  async exportReport(ctx: Context, query: ExportReportQuery, requestId: string = randomUUID()) {
    const { periodStart, periodEnd } = defaultPeriod(query);
    return this.db.tx(async (tx) => {
      const { propertyIds: allowed } = await this.allowedPropertyIds(tx, ctx, 'reports.export');
      this.checkPropertyScope(allowed, query.propertyId);

      let title = '';
      let headers: string[] = [];
      let rows: Array<Array<string | number | boolean | null>> = [];
      let disclaimer = INFORMATIONAL_SHARE_DISCLAIMER;

      if (query.reportType === 'monthly_landlord_summary') {
        title = 'Monthly Landlord Financial Summary';
        const data = await this.buildRentalSummaryTx(tx, ctx.accountId!, allowed, {
          ...query,
          periodStart,
          periodEnd,
        });
        headers = [
          'Building',
          'Currency',
          'Rent Invoiced',
          'Cash Received',
          'Total Allocated',
          'Outstanding',
          'Unapplied Credit',
          'Designated Advance',
          'Deposits Held',
          'Authorized Expenses',
          'Collected Less Auth Expenses',
        ];
        rows = data.byProperty.map((p) => [
          p.propertyName,
          p.currency,
          p.rentInvoiced,
          p.cashReceived,
          p.totalAllocated,
          p.outstandingBalance,
          p.unappliedOrdinaryCredit,
          p.designatedAdvanceRent,
          p.securityDepositsHeld,
          p.authorizedExpenses,
          p.collectedLessAuthorizedExpenses,
        ]);
      } else if (
        query.reportType === 'ownership_share_summary' || query.reportType === 'tax_summary' ||
        query.reportType === 'rent_roll' || query.reportType === 'receivables_aging' ||
        query.reportType === 'profit_and_loss' || query.reportType === 'deposit_liability' ||
        query.reportType === 'occupancy_utilization' || query.reportType === 'vacancy_turnover' ||
        query.reportType === 'lease_expiration' || query.reportType === 'maintenance_cost_roi'
      ) {
        const report = await this.buildEssentialTx(tx, ctx.accountId!, allowed, {
          ...query, reportType: query.reportType, periodStart, periodEnd,
        });
        ({ title, headers, rows, description: disclaimer } = report);
      } else if (query.reportType === 'property_performance') {
        title = 'Building Performance & Occupancy Report';
        const data = await this.buildPerformanceTx(tx, ctx.accountId!, allowed, {
          ...query,
          periodStart,
          periodEnd,
        });
        headers = [
          'Building',
          'Currency',
          'Rooms',
          'Occupied',
          'Vacant',
          'Occupancy %',
          'Invoiced',
          'Allocated',
          'Collection Efficiency %',
          'Authorized Expenses',
          'Net Measure',
        ];
        rows = data.properties.map((p) => [
          p.propertyName,
          p.currency,
          p.totalUnits,
          p.occupiedUnits,
          p.vacantUnits,
          p.occupancyRatePercent,
          p.totalInvoiced,
          p.totalAllocated,
          p.collectionEfficiencyPercent,
          p.authorizedExpenses,
          p.collectedLessAuthorizedExpenses,
        ]);
      } else if (query.reportType === 'expenses') {
        title = 'Building Operating Expenses';
        const params: unknown[] = [ctx.accountId, periodStart, periodEnd];
        let f = '';
        if (allowed) {
          params.push(allowed);
          f += ` AND e.property_id = ANY($${params.length}::uuid[])`;
        }
        if (query.propertyId) {
          params.push(query.propertyId);
          f += ` AND e.property_id = $${params.length}`;
        }
        const res = await tx.query(
          `SELECT e.*, p.name AS property_name
           FROM property_expenses e
           JOIN properties p ON p.account_id=e.account_id AND p.id=e.property_id
           WHERE e.account_id=$1 AND e.expense_date >= $2::date AND e.expense_date <= $3::date ${f}
           ORDER BY e.expense_date DESC`,
          params,
        );
        headers = ['Date', 'Building', 'Category', 'Tax Deductible', 'Vendor', 'Description', 'Currency', 'Amount', 'Status'];
        rows = res.rows.map((r) => [
          isoDateStr(r.expense_date),
          r.property_name,
          r.category,
          Boolean(r.tax_deductible),
          r.vendor_name ?? '',
          r.description,
          r.currency,
          Number(r.amount),
          r.status,
        ]);
      } else if (query.reportType === 'overdue_invoices') {
        title = 'Overdue Invoices Report';
        const data = await this.buildOverdueTx(tx, ctx.accountId!, allowed, query.propertyId);
        headers = ['Invoice #', 'Building', 'Room', 'Tenant', 'Due On', 'Days Past Due', 'Currency', 'Net Charges', 'Allocated', 'Balance'];
        rows = data.items.map((i) => [
          i.invoiceNumber,
          i.propertyName,
          i.unitName,
          i.tenantName,
          i.dueOn,
          i.daysPastDue,
          i.currency,
          i.netCharges,
          i.netAllocated,
          i.balance,
        ]);
      } else {
        // audit_history (restricted to principal or audit.read grant)
        if (!(await this.isPrincipal(tx, ctx))) {
          const ag = await tx.query(
            "SELECT 1 FROM membership_grants WHERE account_id=$1 AND membership_id=$2 AND permission_code='audit.read'",
            [ctx.accountId, ctx.contextId],
          );
          if (!ag.rowCount) throw denied();
        }
        title = 'Account Audit History Export';
        const res = await tx.query(
          `SELECT occurred_at, actor_user_id, process_identity, action_code, target_type, target_id
           FROM audit_events
           WHERE account_id=$1
             AND occurred_at >= $2::date
             AND occurred_at < ${tx.dialect === 'mariadb' ? 'DATE_ADD($3, INTERVAL 1 DAY)' : "($3::date + interval '1 day')"}
           ORDER BY occurred_at DESC
           LIMIT 1000`,
          [ctx.accountId, periodStart, periodEnd],
        );
        headers = ['Occurred At', 'Actor User ID', 'Process Identity', 'Action', 'Target Type', 'Target ID'];
        rows = res.rows.map((r) => [
          r.occurred_at instanceof Date ? r.occurred_at.toISOString() : String(r.occurred_at),
          r.actor_user_id ?? '',
          r.process_identity ?? '',
          String(r.action_code).replace(/(^|[._])unit(?=[._]|$)/g, '$1room'),
          String(r.target_type).replace(/^unit(?=_|$)/g, 'room'),
          r.target_id ?? '',
        ]);
      }

      let buffer: Buffer;
      let contentType: string;
      const ext = query.format;
      const filename = `${query.reportType}_${periodStart}_to_${periodEnd}.${ext}`;

      if (query.format === 'csv') {
        const csv = buildCsv(headers, rows);
        buffer = Buffer.from(csv, 'utf8');
        contentType = 'text/csv; charset=utf-8';
      } else {
        const subtitleLines = [
          `Account ID: ${ctx.accountId} | Period: ${periodStart} to ${periodEnd}`,
          `Generated At: ${new Date().toISOString()} | Rows: ${rows.length}`,
          disclaimer,
        ];
        const bodyLines: string[] = [headers.join(' | ')];
        for (const r of rows) {
          bodyLines.push(r.map((c) => (c === null || c === undefined ? '' : String(c))).join(' | '));
        }
        if (rows.length === 0) {
          bodyLines.push('(No records found for selected period and scope)');
        }
        buffer = buildPdfReport(title, subtitleLines, bodyLines);
        contentType = 'application/pdf';
      }

      const sha256 = createHash('sha256').update(buffer).digest('hex');
      const exportId = randomUUID();
      await tx.query(
        `INSERT INTO report_exports (id, account_id, report_type, format, filters, byte_size, content_sha256, exported_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          exportId,
          ctx.accountId,
          query.reportType,
          query.format,
          JSON.stringify({ periodStart, periodEnd, propertyId: query.propertyId ?? null, partyId: query.partyId ?? null }),
          buffer.byteLength,
          sha256,
          ctx.userId,
        ],
      );

      await tx.query(
        `INSERT INTO audit_events(account_id,actor_user_id,action_code,target_type,target_id,request_id,safe_change)
         VALUES($1,$2,'report.exported','report_export',$3,$4,$5)`,
        [
          ctx.accountId,
          ctx.userId,
          exportId,
          requestId,
          JSON.stringify({ reportType: query.reportType, format: query.format, byteSize: buffer.byteLength, sha256 }),
        ],
      );

      return {
        exportId,
        filename,
        contentType,
        byteSize: buffer.byteLength,
        sha256,
        buffer,
      };
    }, ctx.accountId);
  }
}

export { formatMinorUnits };
