import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { z } from 'zod';
import type { Database } from './database.js';
import type { Context } from './auth.js';
import type { LeasesService } from './leases.js';
import { Commands } from './commands.js';
import { bad, denied, missing, conflict, Problem } from './errors.js';
import { calculatePeriod, feeAmount, moneyUnits } from './billing-calculator.js';
import { decimal } from './lease-schedule.js';
import {
  invoiceFilter,
  invoiceCharge,
  correctionInput,
  correctionDecision,
} from './billing-contracts.js';
const codes = ['invoices.read', 'invoices.generate', 'invoices.manage', 'invoices.correct'];
const header = `i.id,i.lease_id AS "leaseId",i.tenant_id AS "tenantId",i.unit_id AS "unitId",i.property_id AS "propertyId",i.invoice_number AS "invoiceNumber",i.currency,i.issue_on::text AS "issueOn",i.due_on::text AS "dueOn",i.grace_end_on::text AS "graceEndOn",i.document_state AS "documentState",i.version,b.period_start::text AS "periodStart",b.end_exclusive::text AS "endExclusive",b.scheduled_issue_on::text AS "scheduledIssueOn",t.full_name AS "tenantName",u.name AS "unitName",p.name AS "propertyName",p.timezone,
 v.net_charges::text AS "netCharges",v.net_allocated::text AS "amountPaid",v.balance::text AS "balanceDue",v.unpaid_rent::text AS "rentDue",v.other_charges::text AS "additionalCharges",v.late_fees::text AS "lateFees",
 CASE WHEN v.net_charges=0 THEN 'settled' WHEN v.net_allocated=0 THEN 'unpaid' WHEN v.balance=0 THEN 'paid' ELSE 'part_paid' END AS "paymentState",
 CASE WHEN i.document_state<>'issued' OR v.balance=0 THEN 'none' WHEN (clock_timestamp() AT TIME ZONE p.timezone)::date<i.due_on THEN 'upcoming' WHEN (clock_timestamp() AT TIME ZONE p.timezone)::date=i.due_on THEN 'due_today' WHEN(clock_timestamp() AT TIME ZONE p.timezone)::date<=i.grace_end_on THEN 'within_grace' ELSE 'overdue' END AS delinquency`;
const joins = ` FROM rent_invoices i JOIN billing_periods b ON b.account_id=i.account_id AND b.id=i.billing_period_id JOIN invoice_balance_projection v ON v.account_id=i.account_id AND v.invoice_id=i.id
 JOIN properties p ON p.account_id=i.account_id AND p.id=i.property_id JOIN tenants t ON t.account_id=i.account_id AND t.id=i.tenant_id JOIN units u ON u.account_id=i.account_id AND u.id=i.unit_id `;
type Actor = { userId?: string; process?: string; requestId: string };
export class BillingService {
  readonly commands: Commands;
  readonly workerId = randomUUID();
  private polling = false;
  constructor(
    readonly db: Database,
    readonly leases?: LeasesService,
  ) {
    this.commands = new Commands(db);
  }
  get security() {
    if (!this.leases) throw denied();
    return this.leases;
  }
  async scope(tx: PoolClient, ctx: Context, write = false) {
    return this.security.scope(tx, ctx, write);
  }
  async can(
    tx: PoolClient,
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
    tx: PoolClient,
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
  async row(tx: PoolClient, ctx: Context, id: string, write = false) {
    const r = (
      await tx.query(
        'SELECT ' +
          header +
          joins +
          ' WHERE i.account_id=$1 AND i.id=$2 ' +
          (write ? 'FOR UPDATE OF i' : ''),
        [ctx.accountId, id],
      )
    ).rows[0];
    if (!r) throw missing();
    return r;
  }
  async readable(tx: PoolClient, ctx: Context, r: any) {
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
      if (ctx.contextType === 'tenant') return { readInvoices: true, runBilling: false };
      if (ctx.role === 'coowner') return { readInvoices: false, runBilling: false };
      const principal = await this.security.tenants.principal(tx, ctx);
      const g = (
        await tx.query(
          'SELECT permission_code FROM membership_grants WHERE account_id=$1 AND membership_id=$2 AND permission_code=ANY($3::text[])',
          [ctx.accountId, ctx.contextId, codes],
        )
      ).rows;
      return {
        readInvoices: principal || g.length > 0,
        runBilling: principal || g.some((x) => x.permission_code === 'invoices.generate'),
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
      const rows = (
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
  async sources(tx: PoolClient, account: string, leaseId: string) {
    const l = (
      await tx.query(
        `SELECT l.id,l.tenant_id AS "tenantId",l.unit_id AS "unitId",l.property_id AS "propertyId",l.currency,l.start_on::text AS "startOn",l.end_exclusive::text AS "endExclusive",l.base_terms_id AS "baseTermsId",l.state,p.timezone,c.minor_units AS precision,(clock_timestamp() AT TIME ZONE p.timezone)::date::text AS today FROM leases l JOIN properties p ON p.account_id=l.account_id AND p.id=l.property_id JOIN currencies c ON c.code=l.currency WHERE l.account_id=$1 AND l.id=$2 FOR UPDATE OF l`,
        [account, leaseId],
      )
    ).rows[0];
    if (!l || l.state !== 'active') throw missing();
    const terms = (
      await tx.query(
        `SELECT id,effective_from::text AS "effectiveFrom",original_anchor::text AS "originalAnchor",billing_cycle AS "billingCycle",rent::text,deposit::text,currency,due_day AS "dueDay",due_offset AS "dueOffset",grace_days AS "graceDays",fee_enabled AS "feeEnabled",fee_type AS "feeType",fee_value::text AS "feeValue",proration_rule AS "prorationRule",advance_periods AS "advancePeriods" FROM lease_terms_versions WHERE account_id=$1 AND lease_id=$2 AND(id=$3 OR source_kind='amendment') ORDER BY effective_from,version_number`,
        [account, leaseId, l.baseTermsId],
      )
    ).rows;
    return { lease: l, terms };
  }
  async audit(
    tx: PoolClient,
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
  async assess(tx: PoolClient, account: string, leaseId: string, actor: Actor) {
    const invoices = (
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
    tx: PoolClient,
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
      const counter = (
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
    await tx.query(
      `INSERT INTO billing_work(account_id,lease_id,state,next_run_at,last_completed_at) VALUES($1,$2,$3,CASE WHEN $4::boolean THEN clock_timestamp() ELSE (((clock_timestamp() AT TIME ZONE $5)::date+1)::timestamp AT TIME ZONE $5) END,clock_timestamp())
   ON CONFLICT(account_id,lease_id) DO UPDATE SET state=excluded.state,next_run_at=excluded.next_run_at,last_completed_at=clock_timestamp(),last_error_code=NULL,lease_owner=NULL,leased_until=NULL`,
      [account, leaseId, pending ? 'pending' : 'idle', pending, l.timezone],
    );
    return { leaseId, created, fees, pending };
  }
  async poll() {
    if (this.polling) return { processed: 0 };
    this.polling = true;
    let processed = 0;
    try {
      const claimed = (
        await this.db.query('SELECT * FROM claim_billing_work(20,$1)', [this.workerId])
      ).rows;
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
              "UPDATE billing_work SET state='failed',last_error_code='BILLING_UNAVAILABLE',next_run_at=clock_timestamp()+interval '60 seconds',lease_owner=NULL,leased_until=NULL WHERE account_id=$1 AND id=$2 AND lease_owner=$3",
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
  async queued(tx: PoolClient, account: string, leaseId: string, workId: string) {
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
    tx: PoolClient,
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
      'UPDATE invoice_correction_requests SET state=$3,approved_by=$4,approved_at=clock_timestamp() WHERE account_id=$1 AND id=$2',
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
    const today = (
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
