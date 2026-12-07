import { createHash, randomUUID } from 'node:crypto';
import { addSecondsSql, localDate, nowSql, type SqlClient } from './sql.js';
import type { z } from 'zod';
import type { DatabaseAdapter } from './database.js';
import type { Context } from './auth.js';
import type { LeasesService } from './leases.js';
import { Commands } from './commands.js';
import { bad, denied, missing, conflict, Problem } from './errors.js';
import { calculatePeriod, feeAmount, moneyUnits } from './billing-calculator.js';
import { decimal } from './lease-schedule.js';
import { buildCsv, buildPdfReport } from './reports-calculator.js';
import {
  invoiceFilter,
  invoiceExportFilter,
  invoiceCharge,
  correctionInput,
  correctionDecision,
} from './billing-contracts.js';
const codes = ['invoices.read', 'invoices.generate', 'invoices.manage', 'invoices.correct'];
const exportCodes = [...codes, 'reports.export'];
const header = `i.id,i.lease_id AS "leaseId",i.tenant_id AS "tenantId",i.unit_id AS "unitId",i.property_id AS "propertyId",i.invoice_number AS "invoiceNumber",i.currency,i.issue_on::text AS "issueOn",i.due_on::text AS "dueOn",i.grace_end_on::text AS "graceEndOn",i.document_state AS "documentState",i.version,b.period_start::text AS "periodStart",b.end_exclusive::text AS "endExclusive",b.scheduled_issue_on::text AS "scheduledIssueOn",t.full_name AS "tenantName",u.name AS "unitName",p.name AS "propertyName",p.timezone,
 v.net_charges::text AS "netCharges",v.net_allocated::text AS "amountPaid",v.balance::text AS "balanceDue",v.unpaid_rent::text AS "rentDue",v.other_charges::text AS "additionalCharges",v.late_fees::text AS "lateFees",
 CASE WHEN v.net_charges=0 THEN 'settled' WHEN v.net_allocated=0 THEN 'unpaid' WHEN v.balance=0 THEN 'paid' ELSE 'part_paid' END AS "paymentState",
 CASE WHEN i.document_state<>'issued' OR v.balance=0 THEN 'none' WHEN (clock_timestamp() AT TIME ZONE p.timezone)::date<i.due_on THEN 'upcoming' WHEN (clock_timestamp() AT TIME ZONE p.timezone)::date=i.due_on THEN 'due_today' WHEN(clock_timestamp() AT TIME ZONE p.timezone)::date<=i.grace_end_on THEN 'within_grace' ELSE 'overdue' END AS delinquency`;
const mariaHeader = `i.id,i.lease_id AS "leaseId",i.tenant_id AS "tenantId",i.unit_id AS "unitId",i.property_id AS "propertyId",i.invoice_number AS "invoiceNumber",i.currency,i.issue_on AS "issueOn",i.due_on AS "dueOn",i.grace_end_on AS "graceEndOn",i.document_state AS "documentState",i.version,b.period_start AS "periodStart",b.end_exclusive AS "endExclusive",b.scheduled_issue_on AS "scheduledIssueOn",t.full_name AS "tenantName",u.name AS "unitName",p.name AS "propertyName",p.timezone,
 CAST(v.net_charges AS CHAR) AS "netCharges",CAST(v.net_allocated AS CHAR) AS "amountPaid",CAST(v.balance AS CHAR) AS "balanceDue",CAST(v.unpaid_rent AS CHAR) AS "rentDue",CAST(v.other_charges AS CHAR) AS "additionalCharges",CAST(v.late_fees AS CHAR) AS "lateFees",
 CASE WHEN v.net_charges=0 THEN 'settled' WHEN v.net_allocated=0 THEN 'unpaid' WHEN v.balance=0 THEN 'paid' ELSE 'part_paid' END AS "paymentState"`;
function invoiceHeader(tx: Pick<SqlClient, 'dialect'>) {
  return tx.dialect === 'mariadb' ? mariaHeader : header;
}
function hydrateInvoiceRow(row: any, dialect: SqlClient['dialect']) {
  if (!row || dialect !== 'mariadb') return row;
  const today = localDate(row.timezone);
  let delinquency = 'none';
  if (row.documentState === 'issued' && Number(row.balanceDue) > 0) {
    if (today < String(row.dueOn)) delinquency = 'upcoming';
    else if (today === String(row.dueOn)) delinquency = 'due_today';
    else if (today <= String(row.graceEndOn)) delinquency = 'within_grace';
    else delinquency = 'overdue';
  }
  return { ...row, delinquency };
}
const joins = ` FROM rent_invoices i JOIN billing_periods b ON b.account_id=i.account_id AND b.id=i.billing_period_id JOIN invoice_balance_projection v ON v.account_id=i.account_id AND v.invoice_id=i.id
 JOIN properties p ON p.account_id=i.account_id AND p.id=i.property_id JOIN tenants t ON t.account_id=i.account_id AND t.id=i.tenant_id JOIN units u ON u.account_id=i.account_id AND u.id=i.unit_id `;
type Actor = { userId?: string; process?: string; requestId: string };
export class BillingService {
  readonly commands: Commands;
  readonly workerId = randomUUID();
  private polling = false;
  constructor(
    readonly db: DatabaseAdapter,
    readonly leases?: LeasesService,
  ) {
    this.commands = new Commands(db);
  }
  get security() {
    if (!this.leases) throw denied();
    return this.leases;
  }
  async scope(tx: SqlClient, ctx: Context, write = false) {
    return this.security.scope(tx, ctx, write);
  }
  async can(
    tx: SqlClient,
    ctx: Context,
    permissions: string[],
    row?: { id?: string; leaseId?: string; propertyId?: string },
  ) {
    if (ctx.contextType !== 'membership' || ctx.role === 'coowner') return false;
    if (await this.security.tenants.principal(tx, ctx)) return true;
    return Boolean(
      (
        await tx.query(
          'SELECT 1 FROM membership_grants WHERE account_id=$1 AND membership_id=$2 AND permission_code=ANY($3::text[]) AND (resource_id IS NULL OR resource_id=$4::uuid OR resource_id=$5::uuid OR resource_id=$6::uuid) LIMIT 1',
          [
            ctx.accountId,
            ctx.contextId,
            permissions,
            row?.id ?? null,
            row?.leaseId ?? null,
            row?.propertyId ?? null,
          ],
        )
      ).rowCount,
    );
  }
  async allow(
    tx: SqlClient,
    ctx: Context,
    permission: string[],
    row?: { id?: string; leaseId?: string; propertyId?: string },
  ) {
    if (!(await this.can(tx, ctx, permission, row))) throw denied();
  }
  async checked<T>(p: Promise<T>): Promise<T> {
    try {
      return await p;
    } catch (e) {
      if (e instanceof Problem) throw e;
      const code = (e as { code?: string }).code;
      if (['23505', '23514', '23503', '23P01', '22003'].includes(code ?? ''))
        throw conflict(
          'Invoice history, canonical period, authority, precision or collectible balance prevents this change.',
        );
      if (['40P01', '40001'].includes(code ?? ''))
        throw conflict('A concurrent change was detected. Refresh and retry.');
      throw e;
    }
  }
  async row(tx: SqlClient, ctx: Context, id: string, write = false) {
    const r = (
      await tx.query(
        'SELECT ' +
          invoiceHeader(tx) +
          joins +
          ' WHERE i.account_id=$1 AND i.id=$2 ' +
          (write ? (tx.dialect === 'mariadb' ? 'FOR UPDATE' : 'FOR UPDATE OF i') : ''),
        [ctx.accountId, id],
      )
    ).rows[0];
    if (!r) throw missing();
    return hydrateInvoiceRow(r, tx.dialect);
  }
  async readable(tx: SqlClient, ctx: Context, r: any) {
    if (ctx.contextType === 'tenant') {
      if (
        !(
          await tx.query(
            "SELECT 1 FROM tenant_links WHERE account_id=$1 AND id=$2 AND user_id=$3 AND tenant_id=$4 AND state='active' AND grant_version=$5",
            [ctx.accountId, ctx.contextId, ctx.userId, r.tenantId, ctx.grantVersion],
          )
        ).rowCount
      )
        throw missing();
    } else if(!await this.can(tx,ctx,codes,r))throw missing();
  }
  async capabilities(ctx: Context) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      if (ctx.contextType === 'tenant')
        return { readInvoices: true, runBilling: false, exportInvoices: false };
      if (ctx.role === 'coowner')
        return { readInvoices: false, runBilling: false, exportInvoices: false };
      const principal = await this.security.tenants.principal(tx, ctx);
      const g = (
        await tx.query(
          'SELECT permission_code FROM membership_grants WHERE account_id=$1 AND membership_id=$2 AND permission_code=ANY($3::text[])',
          [ctx.accountId, ctx.contextId, exportCodes],
        )
      ).rows;
      const hasInvoicePerm = g.some((x) => codes.includes(x.permission_code));
      return {
        readInvoices: principal || hasInvoicePerm,
        runBilling: principal || g.some((x) => x.permission_code === 'invoices.generate'),
        exportInvoices: principal || g.length > 0,
      };
    }, ctx.accountId);
  }
  async exportInvoicePdf(ctx: Context, id: string, requestId: string = randomUUID()) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      if (ctx.contextType !== 'membership' || ctx.role === 'coowner') throw denied();
      const r = await this.row(tx, ctx, id);
      await this.allow(tx, ctx, exportCodes, r);
      if (r.documentState !== 'issued') {
        throw conflict(
          'Only issued invoices can be downloaded as an invoice PDF; void or waived records remain preserved in the invoice register.',
        );
      }
      const acctRow = (
        await tx.query('SELECT name FROM landlord_accounts WHERE id=$1', [ctx.accountId])
      ).rows[0];
      const snapRow = (
        await tx.query(
          'SELECT calculation_snapshot AS snapshot FROM rent_invoices WHERE account_id=$1 AND id=$2',
          [ctx.accountId, id],
        )
      ).rows[0];
      const snap = (snapRow?.snapshot ?? {}) as Record<string, unknown>;
      const lines = (
        await tx.query(
          `SELECT l.id,l.line_number AS "lineNumber",l.component,l.description,l.amount::text,
                  (l.amount+COALESCE((SELECT sum(a.signed_amount) FROM invoice_adjustments a WHERE a.account_id=l.account_id AND a.line_id=l.id),0))::text AS "netAmount",
                  l.currency
           FROM invoice_lines l
           WHERE l.account_id=$1 AND l.invoice_id=$2
           ORDER BY l.line_number`,
          [ctx.accountId, id],
        )
      ).rows;
      const adjustments = (
        await tx.query(
          'SELECT id,line_id AS "lineId",signed_amount::text AS "signedAmount",posting_date::text AS "postingDate" FROM invoice_adjustments WHERE account_id=$1 AND invoice_id=$2 ORDER BY created_at,id',
          [ctx.accountId, id],
        )
      ).rows;
      const fee =
        (
          await tx.query(
            'SELECT applied_on::text AS "appliedOn",rule_type AS "ruleType",rule_value::text AS "ruleValue",unpaid_rent_base::text AS "unpaidRentBase",fee_amount::text AS "feeAmount" FROM late_fee_assessments WHERE account_id=$1 AND invoice_id=$2',
            [ctx.accountId, id],
          )
        ).rows[0] ?? null;

      const title = `RENT INVOICE - ${r.invoiceNumber}`;
      const subtitleLines = [
        `Landlord Account: ${acctRow?.name ?? ctx.accountId} | Document State: ${String(r.documentState).toUpperCase()}`,
        `Building: ${r.propertyName} | Room: ${r.unitName}`,
        `Tenant: ${r.tenantName}`,
        `Lease ID: ${r.leaseId} | Currency: ${r.currency} | Timezone: ${r.timezone}`,
      ];
      const bodyLines: string[] = [
        `Billing Period: ${r.periodStart} to ${r.endExclusive} (exclusive)`,
        `Scheduled Issue Date: ${r.scheduledIssueOn} | Issued Date: ${r.issueOn}`,
        `Due Date: ${r.dueOn} | Grace Period Ends: ${r.graceEndOn}`,
        `Payment Status: ${r.paymentState} | Delinquency: ${r.delinquency}`,
        '',
        'ITEMIZED INVOICE LINES (Saved Issued Details):',
      ];
      for (const l of lines) {
        bodyLines.push(
          `#${l.lineNumber} | ${l.component} | ${l.description} | Issued: ${l.amount} ${l.currency} | Collectible: ${l.netAmount} ${l.currency}`,
        );
      }
      if (adjustments.length > 0) {
        bodyLines.push('');
        bodyLines.push('APPROVED LINE ADJUSTMENTS:');
        for (const a of adjustments) {
          bodyLines.push(
            `Posted ${a.postingDate} | Line ${a.lineId} | Signed Adjustment: ${a.signedAmount} ${r.currency}`,
          );
        }
      }
      bodyLines.push('');
      bodyLines.push('SAVED CALCULATION SNAPSHOT (Immutable Issued Inputs):');
      bodyLines.push(
        `Cycle: ${snap.billingCycle ?? ''} | Period Index: ${snap.periodIndex ?? ''} | Original Anchor: ${snap.originalAnchor ?? ''}`,
      );
      bodyLines.push(
        `Contractual Period Rent: ${snap.originalRent ?? ''} ${snap.currency ?? r.currency} | Calculated Issued Rent: ${snap.rentAmount ?? ''} ${snap.currency ?? r.currency}`,
      );
      bodyLines.push(
        `Partial first month: ${snap.prorationRule === 'actual_days' ? 'Charge for days used' : snap.prorationRule === 'none' ? 'Charge full rent' : (snap.prorationRule ?? '')} (${snap.usedDays ?? ''} of ${snap.fullDays ?? ''} days) | Rounding: ${snap.rounding ?? ''} (${snap.minorUnits ?? ''} dp)`,
      );
      bodyLines.push(`Committed Terms Version: ${snap.termsVersionId ?? ''}`);
      bodyLines.push(
        `Late Fee Rule: ${
          snap.feeEnabled
            ? `${snap.feeValue}${snap.feeType === 'percentage' ? '% of unpaid rent' : ' ' + r.currency} once after grace`
            : 'disabled'
        }`,
      );
      if (fee) {
        bodyLines.push(
          `Assessed One-Time Late Fee: ${fee.appliedOn} | Unpaid Rent Base: ${fee.unpaidRentBase} ${r.currency} | Fee: ${fee.feeAmount} ${r.currency}`,
        );
      }
      bodyLines.push('');
      bodyLines.push(`INVOICE SUMMARY (${r.currency}):`);
      bodyLines.push(
        `Rent Due: ${r.rentDue} | Additional Charges: ${r.additionalCharges} | Late Fees: ${r.lateFees}`,
      );
      bodyLines.push(
        `Net Amount Due: ${r.netCharges} | Recorded Allocations: ${r.amountPaid} | Balance Due: ${r.balanceDue}`,
      );

      const buffer = buildPdfReport(title, subtitleLines, bodyLines);
      const sha256 = createHash('sha256').update(buffer).digest('hex');
      const exportId = randomUUID();
      await tx.query(
        `INSERT INTO report_exports (id, account_id, report_type, format, filters, byte_size, content_sha256, exported_by)
         VALUES ($1,$2,'invoice_pdf','pdf',$3,$4,$5,$6)`,
        [
          exportId,
          ctx.accountId,
          JSON.stringify({
            invoiceId: id,
            invoiceNumber: r.invoiceNumber,
            propertyId: r.propertyId,
            leaseId: r.leaseId,
            version: r.version,
          }),
          buffer.byteLength,
          sha256,
          ctx.userId,
        ],
      );
      await tx.query(
        `INSERT INTO audit_events(account_id,actor_user_id,action_code,target_type,target_id,request_id,safe_change)
         VALUES($1,$2,'invoice.pdf_exported','invoice',$3,$4,$5)`,
        [
          ctx.accountId,
          ctx.userId,
          id,
          requestId,
          JSON.stringify({
            exportId,
            invoiceNumber: r.invoiceNumber,
            byteSize: buffer.byteLength,
            sha256,
          }),
        ],
      );
      return {
        exportId,
        filename: `${r.invoiceNumber}.pdf`,
        contentType: 'application/pdf',
        byteSize: buffer.byteLength,
        sha256,
        buffer,
      };
    }, ctx.accountId);
  }
  async exportRegister(
    ctx: Context,
    f: z.infer<typeof invoiceExportFilter>,
    requestId: string = randomUUID(),
  ) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      if (ctx.contextType !== 'membership' || ctx.role === 'coowner') throw denied();
      const principal = await this.security.tenants.principal(tx, ctx);
      if (!principal) {
        const anyGrant = await tx.query(
          'SELECT 1 FROM membership_grants WHERE account_id=$1 AND membership_id=$2 AND permission_code=ANY($3::text[]) LIMIT 1',
          [ctx.accountId, ctx.contextId, exportCodes],
        );
        if (!anyGrant.rowCount) throw denied();
        if (f.propertyId) {
          await this.allow(tx, ctx, exportCodes, { propertyId: f.propertyId });
        }
        if (f.leaseId) {
          const lRes = await tx.query(
            'SELECT id, property_id AS "propertyId" FROM leases WHERE account_id=$1 AND id=$2',
            [ctx.accountId, f.leaseId],
          );
          if (!lRes.rowCount) throw missing();
          await this.allow(tx, ctx, exportCodes, {
            leaseId: f.leaseId,
            propertyId: lRes.rows[0].propertyId,
          });
        }
      }
      const rows =
        tx.dialect === 'mariadb'
          ? (
              await tx.query(
                'SELECT ' +
                  invoiceHeader(tx) +
                  joins +
                  `WHERE i.account_id=$1 AND ($2 IS NULL OR i.lease_id=$2) AND ($3 IS NULL OR i.tenant_id=$3) AND ($4 IS NULL OR i.property_id=$4)
          AND ($5 OR EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=i.account_id AND g.membership_id=$6 AND g.permission_code=ANY($7::text[]) AND(g.resource_id IS NULL OR g.resource_id=i.id OR g.resource_id=i.lease_id OR g.resource_id=i.property_id)))
          AND ($8 IS NULL OR b.period_start>=$8) AND ($9 IS NULL OR b.period_start<=$9)
          ORDER BY b.period_start DESC, i.invoice_number ASC LIMIT 5000`,
                [
                  ctx.accountId,
                  f.leaseId ?? null,
                  f.tenantId ?? null,
                  f.propertyId ?? null,
                  principal,
                  ctx.contextId,
                  exportCodes,
                  f.from ?? null,
                  f.to ?? null,
                ],
              )
            ).rows
              .map((r) => hydrateInvoiceRow(r, 'mariadb'))
              .filter(
                (r) =>
                  (!f.documentState || r.documentState === f.documentState) &&
                  (!f.paymentState || r.paymentState === f.paymentState) &&
                  (!f.delinquency || r.delinquency === f.delinquency),
              )
          : (
              await tx.query(
                'SELECT * FROM (SELECT ' +
                  header +
                  joins +
                  `WHERE i.account_id=$1 AND ($2::uuid IS NULL OR i.lease_id=$2) AND ($3::uuid IS NULL OR i.tenant_id=$3) AND ($4::uuid IS NULL OR i.property_id=$4)
    AND ($5::boolean OR EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=i.account_id AND g.membership_id=$6 AND g.permission_code=ANY($7::text[]) AND(g.resource_id IS NULL OR g.resource_id=i.id OR g.resource_id=i.lease_id OR g.resource_id=i.property_id)))
    AND ($8::date IS NULL OR b.period_start>=$8) AND ($9::date IS NULL OR b.period_start<=$9)) q
    WHERE ($10::text IS NULL OR "documentState"=$10) AND ($11::text IS NULL OR "paymentState"=$11) AND ($12::text IS NULL OR delinquency=$12)
    ORDER BY "periodStart" DESC, "invoiceNumber" ASC LIMIT 5000`,
                [
                  ctx.accountId,
                  f.leaseId ?? null,
                  f.tenantId ?? null,
                  f.propertyId ?? null,
                  principal,
                  ctx.contextId,
                  exportCodes,
                  f.from ?? null,
                  f.to ?? null,
                  f.documentState ?? null,
                  f.paymentState ?? null,
                  f.delinquency ?? null,
                ],
              )
            ).rows;

      const headers = [
        'Invoice #',
        'Document State',
        'Payment State',
        'Delinquency',
        'Building',
        'Room',
        'Tenant',
        'Lease ID',
        'Period Start',
        'Period End (Excl)',
        'Issue Date',
        'Due Date',
        'Grace End',
        'Currency',
        'Rent Due',
        'Additional Charges',
        'Late Fees',
        'Net Charges',
        'Amount Paid',
        'Balance Due',
      ];
      const tableRows = rows.map((r) => [
        r.invoiceNumber,
        r.documentState,
        r.paymentState,
        r.delinquency,
        r.propertyName,
        r.unitName,
        r.tenantName,
        r.leaseId,
        r.periodStart,
        r.endExclusive,
        r.issueOn,
        r.dueOn,
        r.graceEndOn,
        r.currency,
        r.rentDue,
        r.additionalCharges,
        r.lateFees,
        r.netCharges,
        r.amountPaid,
        r.balanceDue,
      ]);

      let buffer: Buffer;
      let contentType: string;
      const dateStamp = new Date().toISOString().slice(0, 10);
      const filename = `invoice_register_${dateStamp}.${f.format}`;
      if (f.format === 'csv') {
        buffer = Buffer.from(buildCsv(headers, tableRows), 'utf8');
        contentType = 'text/csv; charset=utf-8';
      } else {
        const subtitleLines = [
          `Account ID: ${ctx.accountId} | Generated At: ${new Date().toISOString()}`,
          `Filters: doc=${f.documentState ?? 'all'}, payment=${f.paymentState ?? 'all'}, due=${f.delinquency ?? 'all'}, from=${f.from ?? 'any'}, to=${f.to ?? 'any'}`,
          `Total Invoices: ${tableRows.length} (Void and waived records remain preserved in history)`,
        ];
        const bodyLines: string[] = [headers.join(' | ')];
        for (const tr of tableRows) {
          bodyLines.push(tr.map((c) => (c === null || c === undefined ? '' : String(c))).join(' | '));
        }
        if (tableRows.length === 0) {
          bodyLines.push('(No invoices matched the selected filters and authorized scope)');
        }
        buffer = buildPdfReport('Invoice Register Export', subtitleLines, bodyLines);
        contentType = 'application/pdf';
      }

      const sha256 = createHash('sha256').update(buffer).digest('hex');
      const exportId = randomUUID();
      await tx.query(
        `INSERT INTO report_exports (id, account_id, report_type, format, filters, byte_size, content_sha256, exported_by)
         VALUES ($1,$2,'invoice_register',$3,$4,$5,$6,$7)`,
        [
          exportId,
          ctx.accountId,
          f.format,
          JSON.stringify({
            leaseId: f.leaseId ?? null,
            tenantId: f.tenantId ?? null,
            propertyId: f.propertyId ?? null,
            documentState: f.documentState ?? null,
            paymentState: f.paymentState ?? null,
            delinquency: f.delinquency ?? null,
            from: f.from ?? null,
            to: f.to ?? null,
          }),
          buffer.byteLength,
          sha256,
          ctx.userId,
        ],
      );
      await tx.query(
        `INSERT INTO audit_events(account_id,actor_user_id,action_code,target_type,target_id,request_id,safe_change)
         VALUES($1,$2,'invoice.register_exported','report_export',$3,$4,$5)`,
        [
          ctx.accountId,
          ctx.userId,
          exportId,
          requestId,
          JSON.stringify({
            reportType: 'invoice_register',
            format: f.format,
            rowCount: tableRows.length,
            byteSize: buffer.byteLength,
            sha256,
          }),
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
  async list(ctx: Context, f: z.infer<typeof invoiceFilter>) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      if (ctx.role === 'coowner') throw denied();
      const principal =
          ctx.contextType === 'membership' && (await this.security.tenants.principal(tx, ctx)),
        own = ctx.contextType === 'tenant';
      const rows =
        tx.dialect === 'mariadb'
          ? (
              await tx.query(
                'SELECT ' +
                  invoiceHeader(tx) +
                  joins +
                  `WHERE i.account_id=$1 AND ($2 IS NULL OR i.id>$2) AND ($3 IS NULL OR i.lease_id=$3) AND ($4 IS NULL OR i.tenant_id=$4) AND ($5 IS NULL OR i.property_id=$5)
          AND (($6 AND EXISTS(SELECT 1 FROM tenant_links x WHERE x.account_id=i.account_id AND x.id=$7 AND x.user_id=$8 AND x.tenant_id=i.tenant_id AND x.state='active' AND x.grant_version=$9)) OR(NOT $6 AND($10 OR EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=i.account_id AND g.membership_id=$7 AND g.permission_code=ANY($11::text[]) AND(g.resource_id IS NULL OR g.resource_id=i.id OR g.resource_id=i.lease_id OR g.resource_id=i.property_id)))))
          AND($12 IS NULL OR b.period_start>=$12) AND($13 IS NULL OR b.period_start<=$13)
          ORDER BY i.id LIMIT 100`,
                [
                  ctx.accountId,
                  f.after ?? null,
                  f.leaseId ?? null,
                  f.tenantId ?? null,
                  f.propertyId ?? null,
                  own,
                  ctx.contextId,
                  ctx.userId,
                  ctx.grantVersion,
                  principal,
                  codes,
                  f.from ?? null,
                  f.to ?? null,
                ],
              )
            ).rows
              .map((r) => hydrateInvoiceRow(r, 'mariadb'))
              .filter(
                (r) =>
                  (!f.documentState || r.documentState === f.documentState) &&
                  (!f.paymentState || r.paymentState === f.paymentState) &&
                  (!f.delinquency || r.delinquency === f.delinquency),
              )
          : (
              await tx.query(
                'SELECT * FROM (SELECT ' +
                  header +
                  joins +
                  `WHERE i.account_id=$1 AND ($2::uuid IS NULL OR i.id>$2) AND ($3::uuid IS NULL OR i.lease_id=$3) AND ($4::uuid IS NULL OR i.tenant_id=$4) AND ($5::uuid IS NULL OR i.property_id=$5)
    AND (($6::boolean AND EXISTS(SELECT 1 FROM tenant_links x WHERE x.account_id=i.account_id AND x.id=$7 AND x.user_id=$8 AND x.tenant_id=i.tenant_id AND x.state='active' AND x.grant_version=$9)) OR(NOT $6::boolean AND($10::boolean OR EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=i.account_id AND g.membership_id=$7 AND g.permission_code=ANY($11::text[]) AND(g.resource_id IS NULL OR g.resource_id=i.id OR g.resource_id=i.lease_id OR g.resource_id=i.property_id)))))
    AND($12::date IS NULL OR b.period_start>=$12) AND($13::date IS NULL OR b.period_start<=$13)) q
    WHERE($14::text IS NULL OR "documentState"=$14) AND($15::text IS NULL OR "paymentState"=$15) AND($16::text IS NULL OR delinquency=$16) ORDER BY id LIMIT 100`,
                [
                  ctx.accountId,
                  f.after ?? null,
                  f.leaseId ?? null,
                  f.tenantId ?? null,
                  f.propertyId ?? null,
                  own,
                  ctx.contextId,
                  ctx.userId,
                  ctx.grantVersion,
                  principal,
                  codes,
                  f.from ?? null,
                  f.to ?? null,
                  f.documentState ?? null,
                  f.paymentState ?? null,
                  f.delinquency ?? null,
                ],
              )
            ).rows;
      return {
        items: rows,
        nextAfter: rows.length === 100 ? rows.at(-1)!.id : null,
        paymentsImplemented: true,
      };
    }, ctx.accountId);
  }
  async detail(ctx: Context, id: string) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      if(ctx.role==='coowner')throw denied();
      const r = await this.row(tx, ctx, id);
      await this.readable(tx, ctx, r);
      const lines = (
        await tx.query(
          `SELECT l.id,l.line_number AS "lineNumber",l.component,l.description,l.amount::text,l.amount+COALESCE((SELECT sum(a.signed_amount) FROM invoice_adjustments a WHERE a.account_id=l.account_id AND a.line_id=l.id),0) AS "netAmount",l.currency FROM invoice_lines l WHERE l.account_id=$1 AND l.invoice_id=$2 ORDER BY l.line_number`,
          [ctx.accountId, id],
        )
      ).rows;
      const own = ctx.contextType === 'tenant';
      const adjustments = (
        await tx.query(
          'SELECT id,line_id AS "lineId",signed_amount::text AS "signedAmount",posting_date::text AS "postingDate",authorization_request_id AS "authorizationRequestId" FROM invoice_adjustments WHERE account_id=$1 AND invoice_id=$2 ORDER BY created_at,id',
          [ctx.accountId, id],
        )
      ).rows;
      const fee =
        (
          await tx.query(
            'SELECT id,line_id AS "lineId",applied_on::text AS "appliedOn",rule_type AS "ruleType",rule_value::text AS "ruleValue",unpaid_rent_base::text AS "unpaidRentBase",fee_amount::text AS "feeAmount" FROM late_fee_assessments WHERE account_id=$1 AND invoice_id=$2',
            [ctx.accountId, id],
          )
        ).rows[0] ?? null;
      const events = (
        await tx.query(
          'SELECT id,event_type AS type,occurred_at AS "occurredAt"' +
            (own ? '' : ',reason') +
            ' FROM invoice_events WHERE account_id=$1 AND invoice_id=$2 ORDER BY occurred_at,id',
          [ctx.accountId, id],
        )
      ).rows;
      const principal = !own && (await this.security.tenants.principal(tx, ctx)),
        correct = await this.can(tx, ctx, ['invoices.correct'], r);
      const requests =
        !own && (correct || principal)
          ? (
              await tx.query(
                'SELECT id,kind,line_id AS "lineId",signed_amount::text AS "signedAmount",reason,expected_invoice_version AS "expectedInvoiceVersion",requested_by AS "requestedBy",requested_at AS "requestedAt",state,approved_by AS "approvedBy" FROM invoice_correction_requests WHERE account_id=$1 AND invoice_id=$2 ORDER BY requested_at,id',
                [ctx.accountId, id],
              )
            ).rows
          : [];
      return {
        ...r,
        lines: lines.map((l) => ({ ...l, netAmount: String(l.netAmount) })),
        adjustments,
        feeAssessment: fee,
        events,
        requests,
        paymentsImplemented: true,
        permissions: {
          manage: await this.can(tx, ctx, ['invoices.manage'], r),
          generate: await this.can(tx, ctx, ['invoices.generate'], r),
          correct,
          approve: principal,
        },
      };
    }, ctx.accountId);
  }
  async calculation(ctx: Context, id: string) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      if(ctx.role==='coowner')throw denied();
      const r = await this.row(tx, ctx, id);
      await this.readable(tx, ctx, r);
      return (
        await tx.query(
          'SELECT calculation_snapshot AS snapshot FROM rent_invoices WHERE account_id=$1 AND id=$2',
          [ctx.accountId, id],
        )
      ).rows[0].snapshot;
    }, ctx.accountId);
  }
  async sources(tx: SqlClient, account: string, leaseId: string) {
    const l =
      tx.dialect === 'mariadb'
        ? (
            await tx.query(
              `SELECT l.id,l.tenant_id AS "tenantId",l.unit_id AS "unitId",l.property_id AS "propertyId",l.currency,l.start_on AS "startOn",l.end_exclusive AS "endExclusive",l.base_terms_id AS "baseTermsId",l.state,p.timezone,c.minor_units AS "precision" FROM leases l JOIN properties p ON p.account_id=l.account_id AND p.id=l.property_id JOIN currencies c ON c.code=l.currency WHERE l.account_id=$1 AND l.id=$2 FOR UPDATE`,
              [account, leaseId],
            )
          ).rows[0]
        : (
            await tx.query(
              `SELECT l.id,l.tenant_id AS "tenantId",l.unit_id AS "unitId",l.property_id AS "propertyId",l.currency,l.start_on::text AS "startOn",l.end_exclusive::text AS "endExclusive",l.base_terms_id AS "baseTermsId",l.state,p.timezone,c.minor_units AS precision,(clock_timestamp() AT TIME ZONE p.timezone)::date::text AS today FROM leases l JOIN properties p ON p.account_id=l.account_id AND p.id=l.property_id JOIN currencies c ON c.code=l.currency WHERE l.account_id=$1 AND l.id=$2 FOR UPDATE OF l`,
              [account, leaseId],
            )
          ).rows[0];
    if (!l || l.state !== 'active') throw missing();
    if (tx.dialect === 'mariadb') l.today = localDate(l.timezone);
    const terms = (
      await tx.query(
        `SELECT id,effective_from::text AS "effectiveFrom",original_anchor::text AS "originalAnchor",billing_cycle AS "billingCycle",rent::text,deposit::text,currency,due_day AS "dueDay",due_offset AS "dueOffset",grace_days AS "graceDays",fee_enabled AS "feeEnabled",fee_type AS "feeType",fee_value::text AS "feeValue",proration_rule AS "prorationRule",advance_periods AS "advancePeriods" FROM lease_terms_versions WHERE account_id=$1 AND lease_id=$2 AND(id=$3 OR source_kind='amendment') ORDER BY effective_from,version_number`,
        [account, leaseId, l.baseTermsId],
      )
    ).rows;
    return { lease: l, terms };
  }
  async audit(
    tx: SqlClient,
    account: string,
    invoiceId: string,
    type: string,
    actor: Actor,
    reason: string,
    safe: Record<string, unknown> = {},
  ) {
    await tx.query(
      'INSERT INTO invoice_events(account_id,invoice_id,event_type,actor_user_id,process_identity,reason,safe_change) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [
        account,
        invoiceId,
        type,
        actor.userId ?? null,
        actor.userId ? null : (actor.process ?? 'billing-scheduler'),
        reason,
        JSON.stringify(safe),
      ],
    );
    await tx.query(
      "INSERT INTO audit_events(account_id,actor_user_id,process_identity,action_code,target_type,target_id,request_id,safe_change) VALUES($1,$2,$3,$4,'invoice',$5,$6,$7)",
      [
        account,
        actor.userId ?? null,
        actor.userId ? null : (actor.process ?? 'billing-scheduler'),
        'invoice.' + type,
        invoiceId,
        actor.requestId,
        JSON.stringify(safe),
      ],
    );
  }
  async assess(tx: SqlClient, account: string, leaseId: string, actor: Actor) {
    const invoices =
      tx.dialect === 'mariadb'
        ? (
            await tx.query(
              `SELECT i.*,b.terms_version_id,t.fee_type,CAST(t.fee_value AS CHAR) AS fee_value,p.timezone,c.minor_units,CAST(v.unpaid_rent AS CHAR) AS unpaid_rent
               FROM rent_invoices i JOIN billing_periods b ON b.account_id=i.account_id AND b.id=i.billing_period_id
               JOIN lease_terms_versions t ON t.account_id=b.account_id AND t.id=b.terms_version_id JOIN properties p ON p.account_id=i.account_id AND p.id=i.property_id
               JOIN currencies c ON c.code=i.currency JOIN invoice_balance_projection v ON v.account_id=i.account_id AND v.invoice_id=i.id
               WHERE i.account_id=$1 AND i.lease_id=$2 AND i.document_state='issued' AND t.fee_enabled AND v.unpaid_rent>0
                 AND NOT EXISTS(SELECT 1 FROM late_fee_assessments f WHERE f.account_id=i.account_id AND f.invoice_id=i.id)
               ORDER BY i.id FOR UPDATE`,
              [account, leaseId],
            )
          ).rows
            .map((r) => ({ ...r, today: localDate(r.timezone) }))
            .filter((r) => r.today > String(r.grace_end_on))
        : (
            await tx.query(
              `SELECT i.*,b.terms_version_id,t.fee_type,t.fee_value::text,p.timezone,c.minor_units,v.unpaid_rent::text,
   (clock_timestamp() AT TIME ZONE p.timezone)::date::text AS today FROM rent_invoices i JOIN billing_periods b ON b.account_id=i.account_id AND b.id=i.billing_period_id
   JOIN lease_terms_versions t ON t.account_id=b.account_id AND t.id=b.terms_version_id JOIN properties p ON p.account_id=i.account_id AND p.id=i.property_id
   JOIN currencies c ON c.code=i.currency JOIN invoice_balance_projection v ON v.account_id=i.account_id AND v.invoice_id=i.id
   WHERE i.account_id=$1 AND i.lease_id=$2 AND i.document_state='issued' AND t.fee_enabled AND v.unpaid_rent>0 AND (clock_timestamp() AT TIME ZONE p.timezone)::date>i.grace_end_on
   AND NOT EXISTS(SELECT 1 FROM late_fee_assessments f WHERE f.account_id=i.account_id AND f.invoice_id=i.id) ORDER BY i.id FOR UPDATE OF i`,
              [account, leaseId],
            )
          ).rows;
    let applied = 0;
    for (const i of invoices) {
      const amount = feeAmount(i.unpaid_rent, i.fee_type, i.fee_value, i.minor_units),
        id = randomUUID(),
        lineId = randomUUID();
      await tx.query(
        'INSERT INTO late_fee_assessments(id,account_id,invoice_id,line_id,terms_version_id,applied_on,rule_type,rule_value,unpaid_rent_base,fee_amount) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
        [
          id,
          account,
          i.id,
          lineId,
          i.terms_version_id,
          i.today,
          i.fee_type,
          i.fee_value,
          i.unpaid_rent,
          amount,
        ],
      );
      const number = (
        await tx.query(
          'SELECT max(line_number)+1 AS n FROM invoice_lines WHERE account_id=$1 AND invoice_id=$2',
          [account, i.id],
        )
      ).rows[0].n;
      await tx.query(
        "INSERT INTO invoice_lines(id,account_id,invoice_id,line_number,component,description,amount,currency,source_id) VALUES($1,$2,$3,$4,'late_fee','One-time late fee after grace',$5,$6,$7)",
        [lineId, account, i.id, number, amount, i.currency, id],
      );
      await tx.query('UPDATE rent_invoices SET version=version+1 WHERE account_id=$1 AND id=$2', [
        account,
        i.id,
      ]);
      await this.audit(
        tx,
        account,
        i.id,
        'late_fee_assessed',
        actor,
        'One-time contractual fee after grace',
        { assessmentId: id, unpaidRentBase: i.unpaid_rent, amount },
      );
      applied++;
    }
    return applied;
  }
  async generateTx(
    tx: SqlClient,
    account: string,
    leaseId: string,
    actor: Actor = { process: 'billing-scheduler', requestId: randomUUID() },
  ) {
    const root = (
      await tx.query("SELECT id FROM landlord_accounts WHERE id=$1 AND state='active' FOR UPDATE", [
        account,
      ])
    ).rowCount;
    if (!root) throw missing();
    const { lease: l, terms } = await this.sources(tx, account, leaseId);
    let index = Number(
        (
          await tx.query(
            'SELECT COALESCE(max(period_index),-1)+1 AS n FROM billing_periods WHERE account_id=$1 AND lease_id=$2',
            [account, leaseId],
          )
        ).rows[0].n,
      ),
      created = 0,
      pending = false;
    for (; created < 100; index++) {
      const period = calculatePeriod(l, terms, index, l.precision);
      if (!period || period.scheduledIssueOn > l.today) break;
      const bid = randomUUID(),
        invoiceId = randomUUID();
      await tx.query(
        'INSERT INTO billing_periods(id,account_id,lease_id,terms_version_id,period_index,period_start,end_exclusive,full_end_exclusive,scheduled_issue_on,due_on,grace_end_on,currency,rent_amount) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',
        [
          bid,
          account,
          l.id,
          period.termsVersionId,
          index,
          period.startOn,
          period.endExclusive,
          period.fullEndExclusive,
          period.scheduledIssueOn,
          period.dueOn,
          period.graceEndOn,
          l.currency,
          period.rentAmount,
        ],
      );
      const counter =
        tx.dialect === 'mariadb'
          ? (await tx.query(
              'INSERT INTO invoice_counters(account_id,next_number) VALUES($1,1) ON DUPLICATE KEY UPDATE next_number=next_number+1',
              [account],
            ),
            String((await tx.query('SELECT next_number FROM invoice_counters WHERE account_id=$1', [account])).rows[0].next_number))
          : (
              await tx.query(
                'INSERT INTO invoice_counters(account_id,next_number) VALUES($1,1) ON CONFLICT(account_id) DO UPDATE SET next_number=invoice_counters.next_number+1 RETURNING next_number::text',
                [account],
              )
            ).rows[0].next_number;
      await tx.query(
        'INSERT INTO rent_invoices(id,account_id,billing_period_id,lease_id,tenant_id,unit_id,property_id,currency,invoice_number,issue_on,due_on,grace_end_on,calculation_snapshot) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',
        [
          invoiceId,
          account,
          bid,
          l.id,
          l.tenantId,
          l.unitId,
          l.propertyId,
          l.currency,
          'INV-' + counter.padStart(6, '0'),
          l.today,
          period.dueOn,
          period.graceEndOn,
          JSON.stringify(period.snapshot),
        ],
      );
      await tx.query(
        "INSERT INTO invoice_lines(account_id,invoice_id,line_number,component,description,amount,currency,source_id) VALUES($1,$2,1,'rent','Contractual rent',$3,$4,$5)",
        [account, invoiceId, period.rentAmount, l.currency, bid],
      );
      await this.audit(
        tx,
        account,
        invoiceId,
        'issued',
        actor,
        'Canonical contractual rent issued',
        {
          leaseId: l.id,
          periodIndex: index,
          termsVersionId: period.termsVersionId,
          amount: period.rentAmount,
        },
      );
      created++;
    }
    if (created === 100) {
      const next = calculatePeriod(l, terms, index, l.precision);
      pending = Boolean(next && next.scheduledIssueOn <= l.today);
    }
    const fees = await this.assess(tx, account, leaseId, actor);
    if (tx.dialect === 'mariadb') {
      const nextRunSql = pending ? 'UTC_TIMESTAMP(6)' : 'DATE_ADD(UTC_TIMESTAMP(6), INTERVAL 1 DAY)';
      await tx.query(
        `INSERT INTO billing_work(account_id,lease_id,state,next_run_at,last_completed_at)
         VALUES($1,$2,$3,${nextRunSql},UTC_TIMESTAMP(6))
         ON DUPLICATE KEY UPDATE state=VALUES(state),next_run_at=VALUES(next_run_at),last_completed_at=UTC_TIMESTAMP(6),last_error_code=NULL,lease_owner=NULL,leased_until=NULL`,
        [account, leaseId, pending ? 'pending' : 'idle'],
      );
    } else {
      await tx.query(
        `INSERT INTO billing_work(account_id,lease_id,state,next_run_at,last_completed_at) VALUES($1,$2,$3,CASE WHEN $4::boolean THEN clock_timestamp() ELSE (((clock_timestamp() AT TIME ZONE $5)::date+1)::timestamp AT TIME ZONE $5) END,clock_timestamp())
   ON CONFLICT(account_id,lease_id) DO UPDATE SET state=excluded.state,next_run_at=excluded.next_run_at,last_completed_at=clock_timestamp(),last_error_code=NULL,lease_owner=NULL,leased_until=NULL`,
        [account, leaseId, pending ? 'pending' : 'idle', pending, l.timezone],
      );
    }
    return { leaseId, created, fees, pending };
  }
  async poll() {
    if (this.polling) return { processed: 0 };
    this.polling = true;
    let processed = 0;
    try {
      const claimed =
        this.db.dialect === 'mariadb'
          ? await this.db.tx(async (tx) => {
              const picked = (
                await tx.query(
                  `SELECT * FROM billing_work
                   WHERE state IN ('pending','idle','failed')
                     AND next_run_at <= UTC_TIMESTAMP(6)
                     AND (leased_until IS NULL OR leased_until <= UTC_TIMESTAMP(6))
                   ORDER BY next_run_at ASC, id ASC
                   LIMIT 20
                   FOR UPDATE SKIP LOCKED`,
                )
              ).rows;
              for (const row of picked) {
                await tx.query(
                  `UPDATE billing_work
                   SET state='working', lease_owner=$1, leased_until=DATE_ADD(UTC_TIMESTAMP(6), INTERVAL 60 SECOND), attempts=attempts+1
                   WHERE account_id=$2 AND id=$3`,
                  [this.workerId, row.account_id, row.id],
                );
              }
              return picked;
            })
          : (await this.db.query('SELECT * FROM claim_billing_work(20,$1)', [this.workerId])).rows;
      for (const w of claimed) {
        try {
          await this.db.tx(async (tx) => {
            const root = (
              await tx.query(
                "SELECT id FROM landlord_accounts WHERE id=$1 AND state='active' FOR UPDATE",
                [w.account_id],
              )
            ).rowCount;
            if (!root) throw missing();
            const current = (
              await tx.query(
                'SELECT id FROM billing_work WHERE account_id=$1 AND id=$2 AND lease_id=$3 AND lease_owner=$4 FOR UPDATE',
                [w.account_id, w.id, w.lease_id, this.workerId],
              )
            ).rowCount;
            if (current)
              await this.generateTx(tx, w.account_id, w.lease_id, {
                process: 'native-billing-worker',
                requestId: randomUUID(),
              });
          }, w.account_id);
          processed++;
        } catch {
          await this.db.tx(async (tx) => {
            await tx.query(
              `UPDATE billing_work SET state='failed',last_error_code='BILLING_UNAVAILABLE',next_run_at=${addSecondsSql(tx, 60)},lease_owner=NULL,leased_until=NULL WHERE account_id=$1 AND id=$2 AND lease_owner=$3`,
              [w.account_id, w.id, this.workerId],
            );
          }, w.account_id);
        }
      }
      return { processed };
    } finally {
      this.polling = false;
    }
  }
  async queued(tx: SqlClient, account: string, leaseId: string, workId: string) {
    if (
      !(
        await tx.query('SELECT 1 FROM billing_work WHERE account_id=$1 AND id=$2 AND lease_id=$3', [
          account,
          workId,
          leaseId,
        ])
      ).rowCount
    )
      throw missing();
    return this.generateTx(tx, account, leaseId, {
      process: 'billing-outbox-worker',
      requestId: randomUUID(),
    });
  }
  async run(
    ctx: Context,
    leaseId: string | null,
    key: string,
    requestId: string,
    afterLease?: string,
  ) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'billing.run:' + (leaseId ?? 'account'),
        key,
        { leaseId, afterLease: afterLease ?? null },
        async (tx) => {
          await this.scope(tx, ctx, true);
          if (ctx.contextType !== 'membership' || ctx.role === 'coowner') throw denied();
          if (leaseId) {
            const l = await this.security.row(tx, ctx, leaseId);
            await this.allow(tx, ctx, ['invoices.generate'], {
              leaseId: l.id,
              propertyId: l.propertyId,
            });
          }
        },
        async (tx) => {
          const principal = await this.security.tenants.principal(tx, ctx);
          const rows = (
            await tx.query(
              `SELECT l.id FROM leases l WHERE l.account_id=$1 AND($5::uuid IS NULL OR l.id>$5) AND l.state='active' AND ($2::uuid IS NULL OR l.id=$2)
    AND($3::boolean OR EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=l.account_id AND g.membership_id=$4 AND g.permission_code='invoices.generate' AND(g.resource_id IS NULL OR g.resource_id=l.id OR g.resource_id=l.property_id)))
    ORDER BY l.id LIMIT 20`,
              [ctx.accountId, leaseId, principal, ctx.contextId, afterLease ?? null],
            )
          ).rows;
          if (!rows.length && !principal && !leaseId) throw denied();
          const results = [];
          for (const r of rows)
            results.push(
              await this.generateTx(tx, ctx.accountId!, r.id, { userId: ctx.userId, requestId }),
            );
          return {
            data: {
              results,
              limit: 20,
              nextAfter: !leaseId && rows.length === 20 ? rows.at(-1)!.id : null,
            },
            action: 'billing.manual_run',
            targetId: leaseId ?? ctx.accountId!,
            targetType: leaseId ? 'lease' : 'account',
          };
        },
      ),
    );
  }
  async runs(ctx: Context, after?: string) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      if (ctx.contextType !== 'membership' || ctx.role === 'coowner') throw denied();
      const principal = await this.security.tenants.principal(tx, ctx);
      return (
        await tx.query(
          `SELECT w.id,w.lease_id AS "leaseId",w.state,w.attempts,w.last_completed_at AS "lastCompletedAt",w.next_run_at AS "nextRunAt",w.last_error_code AS "lastErrorCode" FROM billing_work w JOIN leases l ON l.account_id=w.account_id AND l.id=w.lease_id WHERE w.account_id=$1 AND($4::uuid IS NULL OR w.id>$4) AND($2::boolean OR EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=l.account_id AND g.membership_id=$3 AND g.permission_code='invoices.generate' AND(g.resource_id IS NULL OR g.resource_id=l.id OR g.resource_id=l.property_id))) ORDER BY w.id LIMIT 100`,
          [ctx.accountId, principal, ctx.contextId, after ?? null],
        )
      ).rows;
    }, ctx.accountId);
  }
  charge(
    ctx: Context,
    id: string,
    input: z.infer<typeof invoiceCharge>,
    version: number,
    key: string,
    requestId: string,
  ) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'invoice.charge:' + id,
        key,
        { input, version },
        async (tx) => {
          await this.scope(tx, ctx, true);
          await this.allow(tx, ctx, ['invoices.manage'], await this.row(tx, ctx, id, true));
        },
        async (tx) => {
          const r = await this.row(tx, ctx, id, true);
          this.security.properties.version(r.version, version);
          if (r.documentState !== 'issued')
            throw conflict('A terminal invoice cannot acquire new charges.');
          const precision = await this.security.precision(tx, r.currency);
          if (moneyUnits(input.amount, precision) <= 0n) throw bad('Enter a positive amount.');
          const number = (
            await tx.query(
              'SELECT max(line_number)+1 AS n FROM invoice_lines WHERE account_id=$1 AND invoice_id=$2',
              [ctx.accountId, id],
            )
          ).rows[0].n;
          const lineId = randomUUID();
          await tx.query(
            "INSERT INTO invoice_lines(id,account_id,invoice_id,line_number,component,description,amount,currency) VALUES($1,$2,$3,$4,'additional_charge',$5,$6,$7)",
            [lineId, ctx.accountId, id, number, input.description, input.amount, r.currency],
          );
          await tx.query(
            'UPDATE rent_invoices SET version=version+1 WHERE account_id=$1 AND id=$2',
            [ctx.accountId, id],
          );
          await this.audit(
            tx,
            ctx.accountId!,
            id,
            'charge_added',
            { userId: ctx.userId, requestId },
            input.description,
            { lineId, amount: input.amount },
          );
          return {
            data: { id, lineId, version: version + 1 },
            action: 'invoice.charge_confirmed',
            targetId: id,
            targetType: 'invoice',
            safeChange: { lineId, amount: input.amount },
          };
        },
        201,
      ),
    );
  }
  async applyRequest(
    tx: SqlClient,
    ctx: Context,
    request: any,
    invoice: any,
    decision: 'apply' | 'reject',
    reason: string,
    requestId: string,
  ) {
    if (!(await this.security.tenants.principal(tx, ctx))) throw denied();
    if (request.state !== 'pending') throw conflict('This request already has a final decision.');
    if (decision === 'apply')
      this.security.properties.version(invoice.version, request.expected_invoice_version);
    if (invoice.documentState !== 'issued' && decision === 'apply')
      throw conflict('The invoice is already void or waived.');
    await tx.query(
      `UPDATE invoice_correction_requests SET state=$3,approved_by=$4,approved_at=${nowSql(tx)} WHERE account_id=$1 AND id=$2`,
      [ctx.accountId, request.id, decision === 'apply' ? 'applied' : 'rejected', ctx.userId],
    );
    if (decision === 'reject') {
      await this.audit(
        tx,
        ctx.accountId!,
        invoice.id,
        'correction_rejected',
        { userId: ctx.userId, requestId },
        reason,
        { requestId: request.id },
      );
      return { id: request.id, state: 'rejected', invoiceVersion: invoice.version };
    }
    const lines = (
      await tx.query(
        `SELECT l.id,l.component,(l.amount+COALESCE((SELECT sum(a.signed_amount) FROM invoice_adjustments a WHERE a.account_id=l.account_id AND a.line_id=l.id),0))::text AS net FROM invoice_lines l WHERE l.account_id=$1 AND l.invoice_id=$2 ORDER BY l.line_number`,
        [ctx.accountId, invoice.id],
      )
    ).rows;
    const precision = await this.security.precision(tx, invoice.currency);
    const targets =
      request.kind === 'adjustment'
        ? lines.filter((l) => l.id === request.line_id)
        : request.kind === 'fee_waiver'
          ? lines.filter((l) => l.component === 'late_fee')
          : lines;
    if (!targets.length) throw conflict('No matching collectible line exists.');
    const today =
      tx.dialect === 'mariadb'
        ? localDate(invoice.timezone)
        : (
            await tx.query('SELECT(clock_timestamp() AT TIME ZONE $1)::date::text AS today', [
              invoice.timezone,
            ])
          ).rows[0].today;
    let changed = false;
    for (const line of targets) {
      const net = moneyUnits(line.net, precision);
      let amount: string;
      if (request.kind === 'adjustment') {
        const raw = String(request.signed_amount),
          negative = raw.startsWith('-'),
          units = moneyUnits(negative ? raw.slice(1) : raw, precision);
        if (units === 0n || (negative && units > net))
          throw conflict('An adjustment cannot make its collectible line negative.');
        amount = (negative ? '-' : '') + decimal(units, precision);
      } else {
        if (net === 0n) continue;
        amount = '-' + decimal(net, precision);
      }
      await tx.query(
        'INSERT INTO invoice_adjustments(account_id,invoice_id,line_id,currency,signed_amount,authorization_request_id,posting_date) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [ctx.accountId, invoice.id, line.id, invoice.currency, amount, request.id, today],
      );
      changed = true;
    }
    if (!changed && request.kind !== 'void' && request.kind !== 'waive')
      throw conflict('No collectible amount remains for this request.');
    await tx.query(
      'UPDATE rent_invoices SET document_state=$3,version=version+1 WHERE account_id=$1 AND id=$2',
      [
        ctx.accountId,
        invoice.id,
        request.kind === 'void' ? 'void' : request.kind === 'waive' ? 'waived' : 'issued',
      ],
    );
    await this.audit(
      tx,
      ctx.accountId!,
      invoice.id,
      'correction_applied',
      { userId: ctx.userId, requestId },
      reason,
      { authorizationRequestId: request.id, kind: request.kind, version: invoice.version + 1 },
    );
    return { id: request.id, state: 'applied', invoiceVersion: invoice.version + 1 };
  }
  requestCorrection(
    ctx: Context,
    id: string,
    input: z.infer<typeof correctionInput>,
    version: number,
    key: string,
    requestId: string,
  ) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'invoice.correction:' + id,
        key,
        { input, version },
        async (tx) => {
          await this.scope(tx, ctx, true);
          await this.allow(tx, ctx, ['invoices.correct'], await this.row(tx, ctx, id, true));
        },
        async (tx) => {
          const r = await this.row(tx, ctx, id, true);
          this.security.properties.version(r.version, version);
          if (r.documentState !== 'issued')
            throw conflict('Terminal invoice history is immutable.');
          if (input.signedAmount) {
            const negative = input.signedAmount.startsWith('-');
            moneyUnits(
              negative ? input.signedAmount.slice(1) : input.signedAmount,
              await this.security.precision(tx, r.currency),
            );
          }
          const request = (
            await tx.query(
              'INSERT INTO invoice_correction_requests(account_id,invoice_id,kind,line_id,signed_amount,reason,expected_invoice_version,requested_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',
              [
                ctx.accountId,
                id,
                input.kind,
                input.lineId,
                input.signedAmount,
                input.reason,
                version,
                ctx.userId,
              ],
            )
          ).rows[0];
          let data: { id: string; state: string; invoiceVersion: number } = {
            id: request.id,
            state: 'pending',
            invoiceVersion: version,
          };
          if (await this.security.tenants.principal(tx, ctx))
            data = await this.applyRequest(tx, ctx, request, r, 'apply', input.reason, requestId);
          else
            await this.audit(
              tx,
              ctx.accountId!,
              id,
              'correction_requested',
              { userId: ctx.userId, requestId },
              input.reason,
              { authorizationRequestId: request.id, kind: input.kind },
            );
          return {
            data,
            action: 'invoice.correction_request_recorded',
            targetId: id,
            targetType: 'invoice',
            safeChange: { authorizationRequestId: request.id, kind: input.kind, state: data.state },
          };
        },
        201,
      ),
    );
  }
  decide(
    ctx: Context,
    id: string,
    requestIdValue: string,
    input: z.infer<typeof correctionDecision>,
    version: number,
    key: string,
    requestId: string,
  ) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'invoice.correction_decision:' + id + ':' + requestIdValue,
        key,
        { input, version },
        async (tx) => {
          await this.scope(tx, ctx, true);
          if (!(await this.security.tenants.principal(tx, ctx))) throw denied();
          await this.row(tx, ctx, id, true);
        },
        async (tx) => {
          const r = await this.row(tx, ctx, id, true);
          this.security.properties.version(r.version, version);
          const request = (
            await tx.query(
              'SELECT * FROM invoice_correction_requests WHERE account_id=$1 AND invoice_id=$2 AND id=$3 FOR UPDATE',
              [ctx.accountId, id, requestIdValue],
            )
          ).rows[0];
          if (!request) throw missing();
          const data = await this.applyRequest(
            tx,
            ctx,
            request,
            r,
            input.decision,
            input.reason,
            requestId,
          );
          return {
            data,
            action: 'invoice.correction_decision',
            targetId: id,
            targetType: 'invoice',
            safeChange: { authorizationRequestId: request.id, decision: input.decision },
          };
        },
      ),
    );
  }
}
