import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { z } from 'zod';
import type { Database } from './database.js';
import type { Context } from './auth.js';
import type { BillingService } from './billing.js';
import type { NotificationsService } from './notifications.js';
import { Commands } from './commands.js';
import { bad, denied, missing, conflict, Problem, dependency } from './errors.js';
import { moneyUnits } from './billing-calculator.js';
import { decimal } from './lease-schedule.js';
import {
  recordCashInput,
  refundInput,
  paymentReversalInput,
  depositEntryInput,
  depositRenewalTransferInput,
  moveOutReviewCheckInput,
  moveOutCompletionInput,
  providerCallbackInput,
  paymentFilter,
} from './payment-contracts.js';

export class PaymentsService {
  readonly commands: Commands;

  constructor(
    readonly db: Database,
    readonly billing?: BillingService,
    readonly notifications?: NotificationsService,
  ) {
    this.commands = new Commands(db);
  }

  get security() {
    if (!this.billing) throw denied();
    return this.billing.security;
  }

  async scope(tx: PoolClient, ctx: Context, write = false) {
    if (ctx.accountId) {
      await tx.query("SELECT set_config('app.account_id', $1, true)", [ctx.accountId]);
    }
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
    permissions: string[],
    row?: { id?: string; leaseId?: string; propertyId?: string },
  ) {
    if (!(await this.can(tx, ctx, permissions, row))) throw denied();
  }

  async precision(tx: PoolClient, currency: string): Promise<number> {
    const res = await tx.query('SELECT minor_units FROM currencies WHERE code=$1', [currency]);
    if (!res.rowCount) throw bad('Unsupported currency: ' + currency);
    return res.rows[0].minor_units;
  }

  async resolveTenantId(tx: PoolClient, ctx: Context): Promise<string | null> {
    if (ctx.contextType !== 'tenant') return null;
    const res = await tx.query(
      `SELECT resource_id FROM tenant_links WHERE account_id=$1 AND id=$2 AND user_id=$3 AND state='active' AND grant_version=$4`,
      [ctx.accountId, ctx.contextId, ctx.userId, ctx.grantVersion],
    );
    return res.rows[0]?.resource_id ?? null;
  }

  async nextReceiptNumber(tx: PoolClient, accountId: string): Promise<string> {
    const res = await tx.query(
      `INSERT INTO payment_counters(account_id, next_number) VALUES($1, 1)
       ON CONFLICT(account_id) DO UPDATE SET next_number = payment_counters.next_number + 1
       RETURNING next_number`,
      [accountId],
    );
    const num = res.rows[0].next_number;
    const prefix = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    return `REC-${prefix}-${String(num).padStart(5, '0')}`;
  }

  // LP-28 & LP-29: Record cash payments, create funds and allocate
  async recordCash(
    ctx: Context,
    input: z.infer<typeof recordCashInput>,
    key: string = randomUUID(),
    requestId: string = randomUUID(),
  ) {
    return this.commands.run(
      ctx,
      requestId,
      'payments.record',
      key,
      input,
      async (tx: PoolClient) => {
        await this.scope(tx, ctx, true);
        await this.allow(tx, ctx, ['payments.record']);
      },
      async (tx: PoolClient) => {
        const leaseRes = await tx.query(
          `SELECT l.id, l.tenant_id, l.property_id, l.currency, l.state, p.timezone
           FROM leases l
           JOIN properties p ON p.account_id=l.account_id AND p.id=l.property_id
           WHERE l.account_id=$1 AND l.id=$2`,
          [ctx.accountId, input.leaseId],
        );
        const lease = leaseRes.rows[0];
        if (!lease) throw missing();
        if (lease.state !== 'active' && lease.state !== 'closed') {
          throw conflict('Payments can only be recorded on active or closed billable leases.');
        }

        const precision = await this.precision(tx, lease.currency);
        const amountUnits = moneyUnits(input.amount, precision);
        if (amountUnits <= 0n) throw bad('Payment amount must be positive.');

        const receiptNumber = await this.nextReceiptNumber(tx, ctx.accountId!);
        const paymentId = randomUUID();

        const paymentRes = await tx.query(
          `INSERT INTO payments(
            id, account_id, tenant_id, lease_id, property_id,
            amount_received, currency, received_at, method,
            receipt_number, reference, notes, recorded_by
           ) VALUES($1, $2, $3, $4, $5, $6, $7, $8, 'cash', $9, $10, $11, $12)
           RETURNING id, receipt_number, amount_received::text AS "amountReceived", currency, state, version`,
          [
            paymentId,
            ctx.accountId,
            lease.tenant_id,
            lease.id,
            lease.property_id,
            decimal(amountUnits, precision),
            lease.currency,
            input.receivedAt,
            receiptNumber,
            input.reference ?? null,
            input.notes ?? '',
            ctx.userId,
          ],
        );
        const payment = paymentRes.rows[0];

        const fundId = randomUUID();
        await tx.query(
          `INSERT INTO payment_funds(
            id, account_id, payment_id, tenant_id, property_id,
            currency, purpose, original_amount
           ) VALUES($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            fundId,
            ctx.accountId,
            paymentId,
            lease.tenant_id,
            lease.property_id,
            lease.currency,
            input.purpose,
            decimal(amountUnits, precision),
          ],
        );

        const allocationsOut: Array<{
          id: string;
          invoiceId: string;
          lineId: string;
          amount: string;
          component: string;
        }> = [];

        let remainingUnits = amountUnits;

        if (input.purpose === 'advance') {
          // LP-30: Designated advance rent reservation
          if (!input.advancePeriod) {
            throw bad('Advance payment requires designated advance period.');
          }
          await tx.query(
            `INSERT INTO advance_period_reservations(
              id, account_id, fund_id, lease_id, period_start, end_exclusive, reserved_amount
             ) VALUES($1, $2, $3, $4, $5, $6, $7)`,
            [
              randomUUID(),
              ctx.accountId,
              fundId,
              lease.id,
              input.advancePeriod.periodStart,
              input.advancePeriod.endExclusive,
              decimal(amountUnits, precision),
            ],
          );
        } else {
          // LP-28 / LP-29: Ordinary allocations
          if (input.allocations && input.allocations.length > 0) {
            // Manual allocation override
            for (const alloc of input.allocations) {
              const allocUnits = moneyUnits(alloc.amount, precision);
              if (allocUnits <= 0n) continue;
              if (allocUnits > remainingUnits) {
                throw bad('Total manual allocations exceed payment amount.');
              }

              const lineRes = await tx.query(
                `SELECT il.id, il.invoice_id, il.component, il.amount,
                        COALESCE((SELECT sum(signed_amount) FROM invoice_adjustments WHERE account_id=il.account_id AND line_id=il.id), 0) AS adjusted,
                        COALESCE((SELECT sum(direction * amount) FROM payment_allocations WHERE account_id=il.account_id AND invoice_line_id=il.id), 0) AS allocated,
                        i.document_state
                 FROM invoice_lines il
                 JOIN rent_invoices i ON i.account_id=il.account_id AND i.id=il.invoice_id
                 WHERE il.account_id=$1 AND il.invoice_id=$2 AND il.id=$3
                 FOR UPDATE OF il`,
                [ctx.accountId, alloc.invoiceId, alloc.lineId],
              );
              const line = lineRes.rows[0];
              if (!line) throw missing();
              if (line.document_state !== 'issued') {
                throw conflict('Cannot allocate to non-issued invoice.');
              }

              const lineMax = moneyUnits(
                (Number(line.amount) + Number(line.adjusted)).toFixed(precision),
                precision,
              );
              const lineAllocated = moneyUnits(
                Number(line.allocated).toFixed(precision),
                precision,
              );
              const lineRemaining = lineMax > lineAllocated ? lineMax - lineAllocated : 0n;

              if (allocUnits > lineRemaining) {
                throw conflict(
                  `Allocation of ${alloc.amount} exceeds invoice line remaining balance ${decimal(lineRemaining, precision)}.`,
                );
              }

              const allocId = randomUUID();
              await tx.query(
                `INSERT INTO payment_allocations(
                  id, account_id, fund_id, invoice_id, invoice_line_id,
                  amount, direction, recognition_date, override_reason
                 ) VALUES($1, $2, $3, $4, $5, $6, 1, $7, $8)`,
                [
                  allocId,
                  ctx.accountId,
                  fundId,
                  alloc.invoiceId,
                  alloc.lineId,
                  decimal(allocUnits, precision),
                  input.receivedAt,
                  input.overrideReason ?? 'Manual allocation',
                ],
              );
              remainingUnits -= allocUnits;
              allocationsOut.push({
                id: allocId,
                invoiceId: alloc.invoiceId,
                lineId: alloc.lineId,
                amount: decimal(allocUnits, precision),
                component: line.component,
              });
            }
          } else {
            // Automatic oldest-first allocation:
            // Rent first, then other charges, then late fees (R-05)
            const openInvoices = (
              await tx.query(
                `SELECT i.id, i.due_on, b.period_start, v.balance
                 FROM rent_invoices i
                 JOIN billing_periods b ON b.account_id=i.account_id AND b.id=i.billing_period_id
                 JOIN invoice_balance_projection v ON v.account_id=i.account_id AND v.invoice_id=i.id
                 WHERE i.account_id=$1 AND i.lease_id=$2 AND i.document_state='issued' AND v.balance>0
                 ORDER BY b.period_start ASC, i.due_on ASC, i.id ASC`,
                [ctx.accountId, lease.id],
              )
            ).rows;

            for (const inv of openInvoices) {
              if (remainingUnits <= 0n) break;

              const lines = (
                await tx.query(
                  `SELECT il.id, il.invoice_id, il.component, il.amount,
                          COALESCE((SELECT sum(signed_amount) FROM invoice_adjustments WHERE account_id=il.account_id AND line_id=il.id), 0) AS adjusted,
                          COALESCE((SELECT sum(direction * amount) FROM payment_allocations WHERE account_id=il.account_id AND invoice_line_id=il.id), 0) AS allocated
                   FROM invoice_lines il
                   WHERE il.account_id=$1 AND il.invoice_id=$2
                   ORDER BY CASE il.component WHEN 'rent' THEN 1 WHEN 'additional_charge' THEN 2 WHEN 'late_fee' THEN 3 ELSE 4 END ASC, il.line_number ASC
                   FOR UPDATE OF il`,
                  [ctx.accountId, inv.id],
                )
              ).rows;

              for (const line of lines) {
                if (remainingUnits <= 0n) break;
                const netCharge = moneyUnits(
                  (Number(line.amount) + Number(line.adjusted)).toFixed(precision),
                  precision,
                );
                const prevAlloc = moneyUnits(
                  Number(line.allocated).toFixed(precision),
                  precision,
                );
                const lineDue = netCharge > prevAlloc ? netCharge - prevAlloc : 0n;
                if (lineDue <= 0n) continue;

                const toAlloc = remainingUnits < lineDue ? remainingUnits : lineDue;
                const allocId = randomUUID();
                await tx.query(
                  `INSERT INTO payment_allocations(
                    id, account_id, fund_id, invoice_id, invoice_line_id,
                    amount, direction, recognition_date
                   ) VALUES($1, $2, $3, $4, $5, $6, 1, $7)`,
                  [
                    allocId,
                    ctx.accountId,
                    fundId,
                    inv.id,
                    line.id,
                    decimal(toAlloc, precision),
                    input.receivedAt,
                  ],
                );
                remainingUnits -= toAlloc;
                allocationsOut.push({
                  id: allocId,
                  invoiceId: inv.id,
                  lineId: line.id,
                  amount: decimal(toAlloc, precision),
                  component: line.component,
                });
              }
            }
          }
        }

        const unallocatedCredit = decimal(remainingUnits, precision);

        // Create receipt snapshot record
        const snapshot = {
          paymentId,
          receiptNumber,
          tenantId: lease.tenant_id,
          leaseId: lease.id,
          propertyId: lease.property_id,
          amountReceived: payment.amountReceived,
          currency: lease.currency,
          receivedAt: input.receivedAt,
          method: 'cash',
          reference: input.reference ?? null,
          purpose: input.purpose,
          allocations: allocationsOut,
          unallocatedCredit,
        };

        await tx.query(
          `INSERT INTO receipts(account_id, receipt_number, payment_id, snapshot)
           VALUES($1, $2, $3, $4)`,
          [ctx.accountId, receiptNumber, paymentId, JSON.stringify(snapshot)],
        );

        if (this.notifications) {
          await this.notifications.dispatchPaymentReceipt(
            tx,
            ctx.accountId!,
            paymentId,
            lease.tenant_id,
            lease.id,
            payment.amountReceived,
            lease.currency,
            receiptNumber,
            requestId,
          );
        }

        return {
          data: {
            payment: {
              id: paymentId,
              receiptNumber,
              amount: payment.amountReceived,
              currency: lease.currency,
              receivedAt: input.receivedAt,
              purpose: input.purpose,
              state: 'posted',
              allocations: allocationsOut,
              unallocatedCredit,
            },
          },
          action: 'payment_recorded',
          targetId: paymentId,
          targetType: 'payment',
          safeChange: { receiptNumber, amount: payment.amountReceived, allocationsCount: allocationsOut.length },
        };
      },
      201,
    );
  }

  // LP-29: Carryforward ordinary credit to open invoices
  async applyCreditCarryforward(ctx: Context, leaseId: string) {
    return this.db.tx(async (client) => {
      await this.scope(client, ctx, true);
      await client.query('SELECT pg_advisory_xact_lock(684000001)');

      const leaseRes = await client.query(
        `SELECT l.id, l.tenant_id, l.property_id, l.currency
         FROM leases l WHERE l.account_id=$1 AND l.id=$2`,
        [ctx.accountId, leaseId],
      );
      const lease = leaseRes.rows[0];
      if (!lease) throw missing();
      const precision = await this.precision(client, lease.currency);

      // Find unallocated ordinary funds
      const funds = (
        await client.query(
          `SELECT pf.id, pf.original_amount,
                  COALESCE((SELECT sum(pa.direction * pa.amount) FROM payment_allocations pa WHERE pa.account_id=pf.account_id AND pa.fund_id=pf.id), 0) AS allocated,
                  COALESCE((SELECT sum(pr.amount) FROM payment_refunds pr WHERE pr.account_id=pf.account_id AND pr.fund_id=pf.id AND pr.state='posted'), 0) AS refunded
           FROM payment_funds pf
           JOIN payments p ON p.account_id=pf.account_id AND p.id=pf.payment_id
           WHERE pf.account_id=$1 AND pf.tenant_id=$2 AND pf.property_id=$3 AND pf.currency=$4
             AND pf.purpose='ordinary' AND p.state='posted'
           ORDER BY pf.created_at ASC
           FOR UPDATE OF pf`,
          [ctx.accountId, lease.tenant_id, lease.property_id, lease.currency],
        )
      ).rows;

      const appliedAllocations: Array<{ invoiceId: string; lineId: string; amount: string }> = [];

      for (const fund of funds) {
        const origUnits = moneyUnits(Number(fund.original_amount).toFixed(precision), precision);
        const allocUnits = moneyUnits(Number(fund.allocated).toFixed(precision), precision);
        const refUnits = moneyUnits(Number(fund.refunded).toFixed(precision), precision);
        let availUnits = origUnits > allocUnits + refUnits ? origUnits - (allocUnits + refUnits) : 0n;

        if (availUnits <= 0n) continue;

        const openInvoices = (
          await client.query(
            `SELECT i.id, i.due_on, b.period_start, v.balance
             FROM rent_invoices i
             JOIN billing_periods b ON b.account_id=i.account_id AND b.id=i.billing_period_id
             JOIN invoice_balance_projection v ON v.account_id=i.account_id AND v.invoice_id=i.id
             WHERE i.account_id=$1 AND i.lease_id=$2 AND i.document_state='issued' AND v.balance>0
             ORDER BY b.period_start ASC, i.due_on ASC, i.id ASC`,
            [ctx.accountId, lease.id],
          )
        ).rows;

        for (const inv of openInvoices) {
          if (availUnits <= 0n) break;

          const lines = (
            await client.query(
              `SELECT il.id, il.component, il.amount,
                      COALESCE((SELECT sum(signed_amount) FROM invoice_adjustments WHERE account_id=il.account_id AND line_id=il.id), 0) AS adjusted,
                      COALESCE((SELECT sum(direction * amount) FROM payment_allocations WHERE account_id=il.account_id AND invoice_line_id=il.id), 0) AS allocated
               FROM invoice_lines il
               WHERE il.account_id=$1 AND il.invoice_id=$2
               ORDER BY CASE il.component WHEN 'rent' THEN 1 WHEN 'additional_charge' THEN 2 WHEN 'late_fee' THEN 3 ELSE 4 END ASC, il.line_number ASC
               FOR UPDATE OF il`,
              [ctx.accountId, inv.id],
            )
          ).rows;

          for (const line of lines) {
            if (availUnits <= 0n) break;
            const netCharge = moneyUnits(
              (Number(line.amount) + Number(line.adjusted)).toFixed(precision),
              precision,
            );
            const prevAlloc = moneyUnits(Number(line.allocated).toFixed(precision), precision);
            const lineDue = netCharge > prevAlloc ? netCharge - prevAlloc : 0n;
            if (lineDue <= 0n) continue;

            const toAlloc = availUnits < lineDue ? availUnits : lineDue;
            const allocId = randomUUID();
            await client.query(
              `INSERT INTO payment_allocations(
                id, account_id, fund_id, invoice_id, invoice_line_id, amount, direction, recognition_date, override_reason
               ) VALUES($1, $2, $3, $4, $5, $6, 1, (clock_timestamp() AT TIME ZONE 'UTC')::date, 'Credit carryforward')`,
              [allocId, ctx.accountId, fund.id, inv.id, line.id, decimal(toAlloc, precision)],
            );
            availUnits -= toAlloc;
            appliedAllocations.push({
              invoiceId: inv.id,
              lineId: line.id,
              amount: decimal(toAlloc, precision),
            });
          }
        }
      }

      return { appliedAllocations };
    }, ctx.accountId);
  }

  // LP-30: Consume advance reservation when corresponding invoice arrives
  async consumeAdvanceReservation(ctx: Context, invoiceId: string) {
    return this.db.tx(async (client) => {
      await this.scope(client, ctx, true);
      const invRes = await client.query(
        `SELECT i.id, i.account_id, i.lease_id, i.currency, b.period_start, b.end_exclusive
         FROM rent_invoices i
         JOIN billing_periods b ON b.account_id=i.account_id AND b.id=i.billing_period_id
         WHERE i.account_id=$1 AND i.id=$2`,
        [ctx.accountId, invoiceId],
      );
      const inv = invRes.rows[0];
      if (!inv) return null;

      const resRes = await client.query(
        `SELECT r.id, r.fund_id, r.reserved_amount
         FROM advance_period_reservations r
         WHERE r.account_id=$1 AND r.lease_id=$2 AND r.period_start=$3 AND r.state='active'
         FOR UPDATE OF r`,
        [inv.account_id, inv.lease_id, inv.period_start],
      );
      const res = resRes.rows[0];
      if (!res) {
        return null;
      }

      const precision = await this.precision(client, inv.currency);
      const rentLineRes = await client.query(
        `SELECT id, amount FROM invoice_lines WHERE account_id=$1 AND invoice_id=$2 AND component='rent' FOR UPDATE`,
        [inv.account_id, inv.id],
      );
      const rentLine = rentLineRes.rows[0];
      if (rentLine) {
        const reservedUnits = moneyUnits(res.reserved_amount, precision);
        const rentUnits = moneyUnits(rentLine.amount, precision);
        const toAllocUnits = reservedUnits < rentUnits ? reservedUnits : rentUnits;

        await client.query(
          `INSERT INTO payment_allocations(
            id, account_id, fund_id, invoice_id, invoice_line_id, reservation_id, amount, direction, recognition_date
           ) VALUES($1, $2, $3, $4, $5, $6, $7, 1, $8)`,
          [
            randomUUID(),
            inv.account_id,
            res.fund_id,
            inv.id,
            rentLine.id,
            res.id,
            decimal(toAllocUnits, precision),
            inv.period_start,
          ],
        );
        await client.query(
          `UPDATE advance_period_reservations SET state='consumed' WHERE id=$1`,
          [res.id],
        );
      }
      return true;
    }, ctx.accountId);
  }

  // LP-31: Refunds (R-02: landlord direct confirmation with reason; staff requires approval)
  async refundPayment(
    ctx: Context,
    input: z.infer<typeof refundInput>,
  ) {
    return this.db.tx(async (client) => {
      await this.scope(client, ctx, true);
      await this.allow(client, ctx, ['payments.refund']);

      const isPrincipal = await this.security.tenants.principal(client, ctx);
      if (!isPrincipal) {
        // Staff requests require landlord approval under R-02
        const reqId = randomUUID();
        await client.query(
          `INSERT INTO financial_correction_requests(
            id, account_id, target_kind, target_id, action_kind, reason, expected_version, payload, requested_by, state
           ) VALUES($1, $2, 'payment', $3, 'refund', $4, 1, $5, $6, 'pending')`,
          [
            reqId,
            ctx.accountId,
            input.fundId,
            input.reason,
            JSON.stringify(input),
            ctx.userId,
          ],
        );
        return { status: 'pending_approval', requestId: reqId };
      }

      const fundRes = await client.query(
        `SELECT pf.id, pf.account_id, pf.currency, pf.original_amount,
                COALESCE((SELECT sum(pa.direction * pa.amount) FROM payment_allocations pa WHERE pa.account_id=pf.account_id AND pa.fund_id=pf.id), 0) AS allocated,
                COALESCE((SELECT sum(pr.amount) FROM payment_refunds pr WHERE pr.account_id=pf.account_id AND pr.fund_id=pf.id AND pr.state='posted'), 0) AS refunded
         FROM payment_funds pf
         WHERE pf.account_id=$1 AND pf.id=$2
         FOR UPDATE OF pf`,
        [ctx.accountId, input.fundId],
      );
      const fund = fundRes.rows[0];
      if (!fund) throw missing();

      const precision = await this.precision(client, fund.currency);
      const origUnits = moneyUnits(Number(fund.original_amount).toFixed(precision), precision);
      const allocUnits = moneyUnits(Number(fund.allocated).toFixed(precision), precision);
      const refUnits = moneyUnits(Number(fund.refunded).toFixed(precision), precision);
      const availUnits = origUnits > allocUnits + refUnits ? origUnits - (allocUnits + refUnits) : 0n;
      const refundUnits = moneyUnits(input.amount, precision);

      if (refundUnits > availUnits) {
        throw conflict(
          `Refund amount ${input.amount} exceeds unallocated fund balance ${decimal(availUnits, precision)}.`,
        );
      }

      const refundId = randomUUID();
      await client.query(
        `INSERT INTO payment_refunds(
          id, account_id, fund_id, amount, currency, reason, reference, evidence_file_id, state
         ) VALUES($1, $2, $3, $4, $5, $6, $7, $8, 'posted')`,
        [
          refundId,
          ctx.accountId,
          fund.id,
          decimal(refundUnits, precision),
          fund.currency,
          input.reason,
          input.reference ?? null,
          input.evidenceFileId ?? null,
        ],
      );

      await client.query(
        `INSERT INTO audit_events(
          account_id, actor_user_id, action_code, target_type, target_id, request_id, reason, safe_change
         ) VALUES($1, $2, 'payment_refunded', 'payment_fund', $3, $4, $5, $6)`,
        [
          ctx.accountId,
          ctx.userId,
          fund.id,
          randomUUID(),
          input.reason,
          JSON.stringify({ refundId, amount: decimal(refundUnits, precision) }),
        ],
      );

      return { status: 'applied', refundId, amount: decimal(refundUnits, precision) };
    }, ctx.accountId);
  }

  // LP-31: Payment Reversal (R-02: landlord confirm with reason, staff requires approval)
  async reversePayment(
    ctx: Context,
    input: z.infer<typeof paymentReversalInput>,
  ) {
    return this.db.tx(async (client) => {
      await this.scope(client, ctx, true);
      await this.allow(client, ctx, ['payments.refund']);

      const isPrincipal = await this.security.tenants.principal(client, ctx);
      if (!isPrincipal) {
        const reqId = randomUUID();
        await client.query(
          `INSERT INTO financial_correction_requests(
            id, account_id, target_kind, target_id, action_kind, reason, expected_version, payload, requested_by, state
           ) VALUES($1, $2, 'payment', $3, 'reversal', $4, 1, $5, $6, 'pending')`,
          [
            reqId,
            ctx.accountId,
            input.paymentId,
            input.reason,
            JSON.stringify(input),
            ctx.userId,
          ],
        );
        return { status: 'pending_approval', requestId: reqId };
      }

      const paymentRes = await client.query(
        `SELECT id, state, version, currency FROM payments WHERE account_id=$1 AND id=$2 FOR UPDATE`,
        [ctx.accountId, input.paymentId],
      );
      const payment = paymentRes.rows[0];
      if (!payment) throw missing();
      if (payment.state === 'reversed') throw conflict('Payment is already reversed.');

      const activeAllocations = (
        await client.query(
          `SELECT pa.id, pa.fund_id, pa.invoice_id, pa.invoice_line_id, pa.amount, pa.recognition_date
           FROM payment_allocations pa
           JOIN payment_funds pf ON pf.account_id=pa.account_id AND pf.id=pa.fund_id
           WHERE pa.account_id=$1 AND pf.payment_id=$2 AND pa.direction=1
             AND NOT EXISTS(SELECT 1 FROM payment_allocations inv WHERE inv.account_id=pa.account_id AND inv.reversal_of_id=pa.id)`,
          [ctx.accountId, payment.id],
        )
      ).rows;

      for (const alloc of activeAllocations) {
        await client.query(
          `INSERT INTO payment_allocations(
            id, account_id, fund_id, invoice_id, invoice_line_id, amount, direction, recognition_date, reversal_of_id, override_reason
           ) VALUES($1, $2, $3, $4, $5, $6, -1, $7, $8, $9)`,
          [
            randomUUID(),
            ctx.accountId,
            alloc.fund_id,
            alloc.invoice_id,
            alloc.invoice_line_id,
            alloc.amount,
            alloc.recognition_date,
            alloc.id,
            'Payment reversal: ' + input.reason,
          ],
        );
      }

      await client.query(
        `UPDATE advance_period_reservations SET state='released'
         WHERE account_id=$1 AND fund_id IN(SELECT id FROM payment_funds WHERE account_id=$1 AND payment_id=$2) AND state='active'`,
        [ctx.accountId, payment.id],
      );

      await client.query(
        `UPDATE payments SET state='reversed', version=version+1 WHERE account_id=$1 AND id=$2`,
        [ctx.accountId, payment.id],
      );

      await client.query(
        `INSERT INTO audit_events(
          account_id, actor_user_id, action_code, target_type, target_id, request_id, reason, safe_change
         ) VALUES($1, $2, 'payment_reversed', 'payment', $3, $4, $5, $6)`,
        [
          ctx.accountId,
          ctx.userId,
          payment.id,
          randomUUID(),
          input.reason,
          JSON.stringify({ reversedAllocationsCount: activeAllocations.length }),
        ],
      );

      return { status: 'applied', paymentId: payment.id };
    }, ctx.accountId);
  }

  // LP-31: Deposit Ledger: recording receipts, deductions, refunds
  async recordDepositEntry(
    ctx: Context,
    input: z.infer<typeof depositEntryInput>,
  ) {
    return this.db.tx(async (client) => {
      await this.scope(client, ctx, true);
      await this.allow(client, ctx, ['deposits.record']);

      const depRes = await client.query(
        `SELECT da.id, da.currency, da.initial_expected_amount
         FROM deposit_accounts da
         WHERE da.account_id=$1 AND da.lease_id=$2
         FOR UPDATE OF da`,
        [ctx.accountId, input.leaseId],
      );
      const depAcct = depRes.rows[0];
      if (!depAcct) throw missing();

      const precision = await this.precision(client, depAcct.currency);
      const entryUnits = moneyUnits(input.amount, precision);

      const balRes = await client.query(
        `SELECT held_balance, expected_outstanding FROM deposit_balance_projection
         WHERE account_id=$1 AND deposit_account_id=$2`,
        [ctx.accountId, depAcct.id],
      );
      const currentBal = balRes.rows[0] ?? { held_balance: '0', expected_outstanding: '0' };
      const currentHeld = moneyUnits(Number(currentBal.held_balance).toFixed(precision), precision);

      const isPrincipal = await this.security.tenants.principal(client, ctx);

      if (input.type === 'deduction' || input.type === 'refund') {
        if (!isPrincipal) {
          const reqId = randomUUID();
          await client.query(
            `INSERT INTO financial_correction_requests(
              id, account_id, target_kind, target_id, action_kind, reason, expected_version, payload, requested_by, state
             ) VALUES($1, $2, 'deposit', $3, $4, $5, 1, $6, $7, 'pending')`,
            [
              reqId,
              ctx.accountId,
              depAcct.id,
              input.type,
              input.reason ?? '',
              JSON.stringify(input),
              ctx.userId,
            ],
          );
          return { status: 'pending_approval', requestId: reqId };
        }
        if (entryUnits > currentHeld) {
          throw conflict(
            `Deposit ${input.type} amount ${input.amount} exceeds held deposit balance ${decimal(currentHeld, precision)}.`,
          );
        }
      }

      const direction = input.type === 'receipt' ? 1 : -1;
      const entryId = randomUUID();

      await client.query(
        `INSERT INTO deposit_entries(
          id, account_id, deposit_account_id, type, amount, direction, receipt_method, reference, reason, move_out_id, evidence_file_id
         ) VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          entryId,
          ctx.accountId,
          depAcct.id,
          input.type,
          decimal(entryUnits, precision),
          direction,
          input.receiptMethod ?? null,
          input.reference ?? null,
          input.reason ?? '',
          input.moveOutId ?? null,
          input.evidenceFileId ?? null,
        ],
      );

      let receiptNumber: string | null = null;
      if (input.type === 'receipt') {
        receiptNumber = await this.nextReceiptNumber(client, ctx.accountId!);
        await client.query(
          `INSERT INTO receipts(account_id, receipt_number, deposit_entry_id, snapshot)
           VALUES($1, $2, $3, $4)`,
          [
            ctx.accountId,
            receiptNumber,
            entryId,
            JSON.stringify({
              depositAccountId: depAcct.id,
              leaseId: input.leaseId,
              type: 'deposit_receipt',
              amount: decimal(entryUnits, precision),
              currency: depAcct.currency,
              receiptNumber,
            }),
          ],
        );
      }

      await client.query(
        `INSERT INTO audit_events(
          account_id, actor_user_id, action_code, target_type, target_id, request_id, reason, safe_change
         ) VALUES($1, $2, 'deposit_entry_recorded', 'deposit_account', $3, $4, $5, $6)`,
        [
          ctx.accountId,
          ctx.userId,
          depAcct.id,
          randomUUID(),
          input.reason ?? '',
          JSON.stringify({ entryId, type: input.type, amount: decimal(entryUnits, precision) }),
        ],
      );

      return {
        status: 'applied',
        entryId,
        receiptNumber,
        type: input.type,
        amount: decimal(entryUnits, precision),
      };
    }, ctx.accountId);
  }

  // LP-31: Deposit Paired Renewal Transfer
  async transferDepositRenewal(
    ctx: Context,
    input: z.infer<typeof depositRenewalTransferInput>,
  ) {
    return this.db.tx(async (client) => {
      await this.scope(client, ctx, true);
      await this.allow(client, ctx, ['deposits.record']);

      const [resA, resB] = await Promise.all([
        client.query(
          `SELECT da.id, da.currency, l.tenant_id FROM deposit_accounts da JOIN leases l ON l.account_id=da.account_id AND l.id=da.lease_id WHERE da.account_id=$1 AND da.lease_id=$2 FOR UPDATE OF da`,
          [ctx.accountId, input.fromLeaseId],
        ),
        client.query(
          `SELECT da.id, da.currency, l.tenant_id FROM deposit_accounts da JOIN leases l ON l.account_id=da.account_id AND l.id=da.lease_id WHERE da.account_id=$1 AND da.lease_id=$2 FOR UPDATE OF da`,
          [ctx.accountId, input.toLeaseId],
        ),
      ]);
      const acctA = resA.rows[0];
      const acctB = resB.rows[0];
      if (!acctA || !acctB) throw missing();
      if (acctA.currency !== acctB.currency) {
        throw conflict('Renewal deposit transfer requires matching currencies.');
      }
      if (acctA.tenant_id !== acctB.tenant_id) {
        throw conflict('Renewal deposit transfer must be for the same tenant.');
      }

      const precision = await this.precision(client, acctA.currency);
      const transferUnits = moneyUnits(input.amount, precision);

      const balA = (
        await client.query(
          `SELECT held_balance FROM deposit_balance_projection WHERE account_id=$1 AND deposit_account_id=$2`,
          [ctx.accountId, acctA.id],
        )
      ).rows[0];
      const heldUnits = moneyUnits(Number(balA?.held_balance ?? '0').toFixed(precision), precision);
      if (transferUnits > heldUnits) {
        throw conflict(
          `Transfer amount ${input.amount} exceeds source lease held deposit ${decimal(heldUnits, precision)}.`,
        );
      }

      const entryAId = randomUUID();
      const entryBId = randomUUID();

      await client.query(
        `INSERT INTO deposit_entries(
          id, account_id, deposit_account_id, type, amount, direction, reason, transfer_pair_id
         ) VALUES($1, $2, $3, 'transfer_out', $4, -1, $5, $6)`,
        [entryAId, ctx.accountId, acctA.id, decimal(transferUnits, precision), input.reason, entryBId],
      );

      await client.query(
        `INSERT INTO deposit_entries(
          id, account_id, deposit_account_id, type, amount, direction, reason, transfer_pair_id
         ) VALUES($1, $2, $3, 'transfer_in', $4, 1, $5, $6)`,
        [entryBId, ctx.accountId, acctB.id, decimal(transferUnits, precision), input.reason, entryAId],
      );

      await client.query(
        `INSERT INTO audit_events(
          account_id, actor_user_id, action_code, target_type, target_id, request_id, reason, safe_change
         ) VALUES($1, $2, 'deposit_transfer_paired', 'deposit_account', $3, $4, $5, $6)`,
        [
          ctx.accountId,
          ctx.userId,
          acctB.id,
          randomUUID(),
          input.reason,
          JSON.stringify({ fromLeaseId: input.fromLeaseId, toLeaseId: input.toLeaseId, amount: decimal(transferUnits, precision) }),
        ],
      );

      return {
        status: 'applied',
        transferPair: [entryAId, entryBId],
        amount: decimal(transferUnits, precision),
      };
    }, ctx.accountId);
  }

  // LP-32: Move-out financial check reviews
  async reviewMoveOutCheck(
    ctx: Context,
    leaseId: string,
    input: z.infer<typeof moveOutReviewCheckInput>,
  ) {
    return this.db.tx(async (client) => {
      await this.scope(client, ctx, true);
      await this.allow(client, ctx, ['moveouts.manage', 'moveouts.close']);

      const mRes = await client.query(
        `SELECT id, state, version FROM move_outs WHERE account_id=$1 AND lease_id=$2 FOR UPDATE`,
        [ctx.accountId, leaseId],
      );
      const m = mRes.rows[0];
      if (!m) throw missing();
      if (m.state === 'completed') throw conflict('Move-out is already completed.');

      await client.query(
        `INSERT INTO move_out_checks(account_id, move_out_id, check_code, state, source_version, notes, reviewed_by, reviewed_at)
         VALUES($1, $2, $3, $4, $5, $6, $7, clock_timestamp())
         ON CONFLICT(account_id, move_out_id, check_code) DO UPDATE
         SET state=excluded.state, notes=excluded.notes, reviewed_by=excluded.reviewed_by, reviewed_at=clock_timestamp()`,
        [
          ctx.accountId,
          m.id,
          input.checkCode,
          input.state,
          m.version,
          input.notes,
          ctx.userId,
        ],
      );

      return { status: 'reviewed', checkCode: input.checkCode, state: input.state };
    }, ctx.accountId);
  }

  // LP-32: Move-out financial closure and vacancy gate
  async completeMoveOut(
    ctx: Context,
    leaseId: string,
    input: z.infer<typeof moveOutCompletionInput>,
  ) {
    return this.db.tx(async (client) => {
      await this.scope(client, ctx, true);
      await this.allow(client, ctx, ['moveouts.close']);

      const mRes = await client.query(
        `SELECT m.id, m.lease_id, m.state, m.actual_vacating_on, m.inspection_state, m.keys_returned,
                l.unit_id, l.currency
         FROM move_outs m
         JOIN leases l ON l.account_id=m.account_id AND l.id=m.lease_id
         WHERE m.account_id=$1 AND m.lease_id=$2
         FOR UPDATE OF m, l`,
        [ctx.accountId, leaseId],
      );
      const m = mRes.rows[0];
      if (!m) throw missing();
      if (m.state === 'completed') throw conflict('Move-out is already completed.');
      if (!m.actual_vacating_on) {
        throw conflict('Actual vacating date must be recorded before move-out completion.');
      }
      if (m.inspection_state !== 'ready' || !m.keys_returned) {
        throw conflict('Unit inspection must be ready and keys returned before move-out completion.');
      }

      // Verify all 7 checks are reviewed
      const checks = (
        await client.query(
          `SELECT check_code, state FROM move_out_checks WHERE account_id=$1 AND move_out_id=$2`,
          [ctx.accountId, m.id],
        )
      ).rows;
      const expectedCodes = [
        'final_rent',
        'credit',
        'advance',
        'deposit',
        'authorization',
        'remaining_debt',
        'availability',
      ];
      for (const code of expectedCodes) {
        const found = checks.find((c) => c.check_code === code);
        if (!found || found.state !== 'reviewed') {
          throw conflict(`Check ${code} must be reviewed before final move-out closure.`);
        }
      }

      // Check deposit balance is 0
      const depRes = (
        await client.query(
          `SELECT held_balance FROM deposit_balance_projection WHERE account_id=$1 AND lease_id=$2`,
          [ctx.accountId, leaseId],
        )
      ).rows[0];
      if (depRes && Number(depRes.held_balance) > 0) {
        throw conflict(
          `Deposit held balance (${depRes.held_balance}) must be settled (deducted or refunded) before closure.`,
        );
      }

      // Mark move_out completed
      await client.query(
        `UPDATE move_outs
         SET state='completed', outcome=$1, completed_by=$2, completed_at=clock_timestamp(),
             notes=COALESCE(NULLIF(notes, ''), $3)
         WHERE account_id=$4 AND id=$5`,
        [input.outcome, ctx.userId, input.notes ?? input.outcome, ctx.accountId, m.id],
      );

      // Close lease (transition to terminated with closed_at set)
      await client.query(
        `UPDATE leases SET state='terminated', closed_at=clock_timestamp() WHERE account_id=$1 AND id=$2`,
        [ctx.accountId, leaseId],
      );

      // Remove occupancy block so unit becomes vacant
      await client.query(
        `DELETE FROM occupancy_blocks WHERE account_id=$1 AND lease_id=$2`,
        [ctx.accountId, leaseId],
      );

      await client.query(
        `INSERT INTO audit_events(
          account_id, actor_user_id, action_code, target_type, target_id, request_id, reason, safe_change
         ) VALUES($1, $2, 'moveout_completed', 'lease', $3, $4, $5, $6)`,
        [
          ctx.accountId,
          ctx.userId,
          leaseId,
          randomUUID(),
          input.outcome,
          JSON.stringify({
            unitId: m.unit_id,
            residualDebtDisposition: input.residualDebtDisposition,
          }),
        ],
      );

      return { status: 'completed', leaseId, outcome: input.outcome };
    }, ctx.accountId);
  }

  // LP-33: Disabled payment provider contract
  async handleProviderCallback(ctx: Context, input: z.infer<typeof providerCallbackInput>) {
    return this.db.tx(async (client) => {
      const cfgRes = await client.query(
        `SELECT id, is_active FROM provider_configs WHERE account_id=$1 AND provider_code=$2`,
        [ctx.accountId, input.providerCode],
      );
      const cfg = cfgRes.rows[0];
      if (!cfg || !cfg.is_active) {
        // Disabled for launch release as required by prompt & CR-003
        throw dependency(
          'Online payment provider integration is disabled for this launch release. Cash recording only.',
        );
      }

      // Duplicate detection
      const existing = await client.query(
        `SELECT id, verification_state FROM provider_events
         WHERE account_id=$1 AND provider_config_id=$2
           AND (event_reference=$3 OR transaction_reference=$4)`,
        [ctx.accountId, cfg.id, input.eventReference, input.transactionReference],
      );
      if (existing.rowCount) {
        return { status: 'duplicate', eventId: existing.rows[0].id };
      }

      const eventId = randomUUID();
      await client.query(
        `INSERT INTO provider_events(
          id, account_id, provider_config_id, event_reference, transaction_reference,
          verification_state, payload_hash, amount, currency, received_at
         ) VALUES($1, $2, $3, $4, $5, 'verified', $6, $7, $8, clock_timestamp())`,
        [
          eventId,
          ctx.accountId,
          cfg.id,
          input.eventReference,
          input.transactionReference,
          input.signature,
          input.amount,
          input.currency,
        ],
      );

      return { status: 'verified', eventId };
    }, ctx.accountId);
  }

  // Query payments list
  async listPayments(ctx: Context, filter: z.infer<typeof paymentFilter>) {
    return this.db.tx(async (client) => {
      await this.scope(client, ctx, false);
      const ownTenantId = await this.resolveTenantId(client, ctx);
      const tenantId = ownTenantId ?? filter.tenantId;

      const conditions: string[] = ['p.account_id = $1'];
      const params: any[] = [ctx.accountId];
      let pIdx = 2;

      if (tenantId) {
        conditions.push(`p.tenant_id = $${pIdx++}`);
        params.push(tenantId);
      }
      if (filter.leaseId) {
        conditions.push(`p.lease_id = $${pIdx++}`);
        params.push(filter.leaseId);
      }
      if (filter.propertyId) {
        conditions.push(`p.property_id = $${pIdx++}`);
        params.push(filter.propertyId);
      }
      if (filter.state) {
        conditions.push(`p.state = $${pIdx++}`);
        params.push(filter.state);
      }
      if (filter.from) {
        conditions.push(`p.received_at >= $${pIdx++}`);
        params.push(filter.from);
      }
      if (filter.to) {
        conditions.push(`p.received_at <= $${pIdx++}`);
        params.push(filter.to);
      }
      if (filter.after) {
        conditions.push(`p.id > $${pIdx++}`);
        params.push(filter.after);
      }

      const rows = (
        await client.query(
          `SELECT p.id, p.receipt_number AS "receiptNumber", p.lease_id AS "leaseId",
                  p.tenant_id AS "tenantId", p.property_id AS "propertyId",
                  p.amount_received::text AS "amountReceived", p.currency,
                  p.received_at::text AS "receivedAt", p.method, p.reference, p.state,
                  t.full_name AS "tenantName", pr.name AS "propertyName"
           FROM payments p
           JOIN tenants t ON t.account_id=p.account_id AND t.id=p.tenant_id
           JOIN properties pr ON pr.account_id=p.account_id AND pr.id=p.property_id
           WHERE ${conditions.join(' AND ')}
           ORDER BY p.received_at DESC, p.id DESC
           LIMIT 50`,
          params,
        )
      ).rows;

      return rows;
    }, ctx.accountId);
  }

  // Payment detail with allocations and receipts
  async paymentDetail(ctx: Context, paymentId: string) {
    return this.db.tx(async (client) => {
      await this.scope(client, ctx, false);
      const ownTenantId = await this.resolveTenantId(client, ctx);

      const pRes = await client.query(
        `SELECT p.id, p.receipt_number AS "receiptNumber", p.lease_id AS "leaseId",
                p.tenant_id AS "tenantId", p.property_id AS "propertyId",
                p.amount_received::text AS "amountReceived", p.currency,
                p.received_at::text AS "receivedAt", p.method, p.reference, p.notes, p.state, p.version,
                t.full_name AS "tenantName", pr.name AS "propertyName"
         FROM payments p
         JOIN tenants t ON t.account_id=p.account_id AND t.id=p.tenant_id
         JOIN properties pr ON pr.account_id=p.account_id AND pr.id=p.property_id
         WHERE p.account_id=$1 AND p.id=$2`,
        [ctx.accountId, paymentId],
      );
      const payment = pRes.rows[0];
      if (!payment) throw missing();
      if (ownTenantId && payment.tenantId !== ownTenantId) throw denied();

      const allocs = (
        await client.query(
          `SELECT pa.id, pa.invoice_id AS "invoiceId", pa.invoice_line_id AS "lineId",
                  pa.amount::text, pa.direction, pa.recognition_date::text AS "recognitionDate",
                  il.component, i.invoice_number AS "invoiceNumber"
           FROM payment_allocations pa
           JOIN payment_funds pf ON pf.account_id=pa.account_id AND pf.id=pa.fund_id
           JOIN invoice_lines il ON il.account_id=pa.account_id AND il.id=pa.invoice_line_id
           JOIN rent_invoices i ON i.account_id=pa.account_id AND i.id=pa.invoice_id
           WHERE pa.account_id=$1 AND pf.payment_id=$2
           ORDER BY pa.allocated_at ASC`,
          [ctx.accountId, payment.id],
        )
      ).rows;

      const receipt = (
        await client.query(
          `SELECT receipt_number AS "receiptNumber", snapshot, issued_at::text AS "issuedAt"
           FROM receipts WHERE account_id=$1 AND payment_id=$2`,
          [ctx.accountId, payment.id],
        )
      ).rows[0];

      return { payment, allocations: allocs, receipt };
    }, ctx.accountId);
  }

  // Deposit account status and entries
  async depositSummary(ctx: Context, leaseId: string) {
    return this.db.tx(async (client) => {
      await this.scope(client, ctx, false);
      const ownTenantId = await this.resolveTenantId(client, ctx);

      const depRes = await client.query(
        `SELECT da.id, da.lease_id AS "leaseId", da.currency,
                da.initial_expected_amount::text AS "initialExpectedAmount",
                p.net_received::text AS "netReceived", p.net_deducted::text AS "netDeducted",
                p.net_refunded::text AS "netRefunded", p.net_transferred_in::text AS "netTransferredIn",
                p.net_transferred_out::text AS "netTransferredOut", p.held_balance::text AS "heldBalance",
                p.expected_outstanding::text AS "expectedOutstanding",
                l.tenant_id AS "tenantId"
         FROM deposit_accounts da
         JOIN leases l ON l.account_id=da.account_id AND l.id=da.lease_id
         JOIN deposit_balance_projection p ON p.account_id=da.account_id AND p.deposit_account_id=da.id
         WHERE da.account_id=$1 AND da.lease_id=$2`,
        [ctx.accountId, leaseId],
      );
      const summary = depRes.rows[0];
      if (!summary) throw missing();
      if (ownTenantId && summary.tenantId !== ownTenantId) throw denied();

      const entries = (
        await client.query(
          `SELECT e.id, e.type, e.amount::text, e.direction, e.effective_at::text AS "effectiveAt",
                  e.receipt_method AS "receiptMethod", e.reference, e.reason,
                  e.transfer_pair_id AS "transferPairId", r.receipt_number AS "receiptNumber"
           FROM deposit_entries e
           LEFT JOIN receipts r ON r.account_id=e.account_id AND r.deposit_entry_id=e.id
           WHERE e.account_id=$1 AND e.deposit_account_id=$2
           ORDER BY e.effective_at DESC, e.id DESC`,
          [ctx.accountId, summary.id],
        )
      ).rows;

      return { summary, entries };
    }, ctx.accountId);
  }
}
