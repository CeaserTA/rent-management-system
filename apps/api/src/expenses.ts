import { randomUUID } from 'node:crypto';
import type { SqlClient } from './sql.js';
import { nowSql } from './sql.js';
import type { DatabaseAdapter } from './database.js';
import type { Context } from './auth.js';
import { Policy } from './policy.js';
import { Commands } from './commands.js';
import { bad, conflict, denied, missing } from './errors.js';
import type {
  CreateExpenseInput,
  ExpenseDecisionInput,
  ExpenseListQuery,
  ExpenseReverseInput,
} from './reports-contracts.js';
import { fromMinorUnits, toMinorUnits } from './reports-calculator.js';

export class ExpensesService {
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

  private async assertPermission(
    tx: SqlClient,
    ctx: Context,
    permission: string,
    propertyId?: string,
  ): Promise<{ isPrincipal: boolean }> {
    await this.policy.principal(tx, ctx);
    if (ctx.contextType !== 'membership') throw denied();
    const principal = await this.isPrincipal(tx, ctx);
    if (principal) return { isPrincipal: true };
    if (ctx.role === 'coowner') throw denied();

    const grant = await tx.query(
      `SELECT 1 FROM membership_grants
       WHERE account_id=$1 AND membership_id=$2 AND permission_code=$3
         AND (resource_id IS NULL OR ($4::uuid IS NOT NULL AND resource_id=$4::uuid))`,
      [ctx.accountId, ctx.contextId, permission, propertyId ?? null],
    );
    if (!grant.rowCount) throw denied();
    return { isPrincipal: false };
  }

  private async allowedPropertyIds(
    tx: SqlClient,
    ctx: Context,
    permission: string,
  ): Promise<string[] | null> {
    await this.policy.principal(tx, ctx);
    if (ctx.contextType !== 'membership') throw denied();
    if (await this.isPrincipal(tx, ctx)) return null; // null => all properties in account
    if (ctx.role === 'coowner') throw denied();

    const grants = await tx.query(
      'SELECT resource_id FROM membership_grants WHERE account_id=$1 AND membership_id=$2 AND permission_code=$3',
      [ctx.accountId, ctx.contextId, permission],
    );
    if (!grants.rowCount) throw denied();
    if (grants.rows.some((r) => r.resource_id === null)) return null;
    return grants.rows.map((r) => r.resource_id as string);
  }

  private async audit(
    tx: SqlClient,
    ctx: Context,
    action: string,
    entityId: string,
    details: Record<string, unknown>,
  ) {
    await tx.query(
      `INSERT INTO audit_events(account_id,actor_user_id,actor_context_type,action,entity_type,entity_id,safe_change)
       VALUES($1,$2,$3,$4,'property_expense',$5,$6)`,
      [ctx.accountId, ctx.userId, ctx.contextType, action, entityId, JSON.stringify(details)],
    );
  }

  private view(row: Record<string, any>) {
    return {
      id: row.id,
      accountId: row.account_id,
      propertyId: row.property_id,
      propertyName: row.property_name ?? undefined,
      unitId: row.unit_id ?? null,
      currency: row.currency,
      amount: Number(row.amount),
      expenseDate:
        row.expense_date instanceof Date
          ? row.expense_date.toISOString().slice(0, 10)
          : String(row.expense_date).slice(0, 10),
      category: row.category,
      taxDeductible: Boolean(row.tax_deductible),
      vendorName: row.vendor_name ?? '',
      description: row.description,
      evidenceFileId: row.evidence_file_id ?? null,
      status: row.status,
      recordedBy: row.recorded_by,
      recordedAt: row.recorded_at,
      authorizedBy: row.authorized_by ?? null,
      authorizedAt: row.authorized_at ?? null,
      decisionReason: row.decision_reason ?? null,
      reversalOfId: row.reversal_of_id ?? null,
      version: Number(row.version),
      createdAt: row.created_at,
    };
  }

  /**
   * LP-36, EXP-001..EXP-005, R-04:
   * - Landlord principal with confirmed=true -> immediately authorized.
   * - Staff (accountant/assistant) -> pending_approval (landlord approval required under R-04).
   */
  async create(ctx: Context, input: CreateExpenseInput, key: string, requestId: string) {
    return this.commands.run(
      ctx,
      requestId,
      'expenses.create',
      key,
      input,
      async (tx) => {
        await this.assertPermission(tx, ctx, 'expenses.manage', input.propertyId);
      },
      async (tx) => {
        const principal = await this.isPrincipal(tx, ctx);
        if (principal && !input.confirmed) {
          throw bad(
            'Explicit confirmation (confirmed: true) is required to authorize a landlord-entered expense (R-04).',
          );
        }

        const propRes = await tx.query(
          `SELECT p.id, p.name, p.currency, c.minor_units
           FROM properties p
           JOIN currencies c ON c.code = p.currency
           WHERE p.account_id=$1 AND p.id=$2 AND p.state <> 'archived'`,
          [ctx.accountId, input.propertyId],
        );
        const prop = propRes.rows[0];
        if (!prop) throw missing();

        if (input.unitId) {
          const unitRes = await tx.query(
            'SELECT 1 FROM units WHERE account_id=$1 AND id=$2 AND property_id=$3',
            [ctx.accountId, input.unitId, input.propertyId],
          );
          if (!unitRes.rowCount) throw bad('Room does not belong to the specified building.');
        }

        if (input.evidenceFileId) {
          const fileRes = await tx.query(
            "SELECT id, scan_state FROM files WHERE account_id=$1 AND id=$2 AND scan_state <> 'infected'",
            [ctx.accountId, input.evidenceFileId],
          );
          if (!fileRes.rowCount) {
            throw bad('Supporting evidence file was not found in this account or failed security scanning.');
          }
        }

        const minorUnits = Number(prop.minor_units);
        const expectedMinor = toMinorUnits(input.amount, minorUnits);
        const roundedAmount = fromMinorUnits(expectedMinor, minorUnits);
        if (Math.abs(roundedAmount - input.amount) > 1e-9) {
          throw bad(`Expense amount must match ${prop.currency} precision (${minorUnits} decimal places).`);
        }

        const id = randomUUID();
        const status = principal ? 'authorized' : 'pending_approval';
        const authorizedBy = principal ? ctx.userId : null;
        const authorizedAt = principal ? nowSql(tx) : 'NULL';
        const decisionReason = principal ? 'Landlord direct confirmation' : null;

        const inserted = await tx.query(
          `INSERT INTO property_expenses (
             id, account_id, property_id, unit_id, currency, amount, expense_date,
             category, tax_deductible, vendor_name, description, evidence_file_id,
             status, recorded_by, authorized_by, authorized_at, decision_reason
           )
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,${authorizedAt},$16)
           RETURNING *`,
          [
            id,
            ctx.accountId,
            input.propertyId,
            input.unitId ?? null,
            prop.currency,
            roundedAmount,
            input.expenseDate,
            input.category,
            input.taxDeductible,
            input.vendorName ?? '',
            input.description,
            input.evidenceFileId ?? null,
            status,
            ctx.userId,
            authorizedBy,
            decisionReason,
          ],
        );

        const action = principal ? 'expense.authorized_direct' : 'expense.submitted';
        const safeChange = {
          propertyId: input.propertyId,
          amount: roundedAmount,
          currency: prop.currency,
          expenseDate: input.expenseDate,
          category: input.category,
          status,
        };
        return {
          data: this.view({ ...inserted.rows[0], property_name: prop.name }),
          action,
          targetId: id,
          targetType: 'property_expense',
          safeChange,
        };
      },
    );
  }

  async list(ctx: Context, query: ExpenseListQuery) {
    return this.db.tx(async (tx) => {
      const allowedProps = await this.allowedPropertyIds(tx, ctx, 'expenses.read');
      if (query.propertyId && allowedProps && !allowedProps.includes(query.propertyId)) {
        throw denied();
      }

      const params: unknown[] = [ctx.accountId];
      const where: string[] = ['e.account_id=$1'];

      if (allowedProps) {
        params.push(allowedProps);
        where.push(`e.property_id = ANY($${params.length}::uuid[])`);
      }
      if (query.propertyId) {
        params.push(query.propertyId);
        where.push(`e.property_id=$${params.length}`);
      }
      if (query.category) {
        params.push(query.category);
        where.push(`e.category=$${params.length}`);
      }
      if (query.status) {
        params.push(query.status);
        where.push(`e.status=$${params.length}`);
      }
      if (query.from) {
        params.push(query.from);
        where.push(`e.expense_date >= $${params.length}::date`);
      }
      if (query.to) {
        params.push(query.to);
        where.push(`e.expense_date <= $${params.length}::date`);
      }
      params.push(query.limit);

      const res = await tx.query(
        `SELECT e.*, p.name AS property_name
         FROM property_expenses e
         JOIN properties p ON p.account_id=e.account_id AND p.id=e.property_id
         WHERE ${where.join(' AND ')}
         ORDER BY e.expense_date DESC, e.created_at DESC
         LIMIT $${params.length}`,
        params,
      );

      return {
        items: res.rows.map((r) => this.view(r)),
      };
    }, ctx.accountId);
  }

  async getById(ctx: Context, expenseId: string) {
    return this.db.tx(async (tx) => {
      const res = await tx.query(
        `SELECT e.*, p.name AS property_name
         FROM property_expenses e
         JOIN properties p ON p.account_id=e.account_id AND p.id=e.property_id
         WHERE e.account_id=$1 AND e.id=$2`,
        [ctx.accountId, expenseId],
      );
      const row = res.rows[0];
      if (!row) throw missing();
      await this.assertPermission(tx, ctx, 'expenses.read', row.property_id);
      return this.view(row);
    }, ctx.accountId);
  }

  /**
   * LP-36, EXP-004, R-04:
   * Landlord principal authorizes or rejects a pending staff-recorded expense.
   * Staff cannot approve their own expense requests.
   */
  async decide(
    ctx: Context,
    expenseId: string,
    input: ExpenseDecisionInput,
    key: string,
    requestId: string,
  ) {
    return this.commands.run(
      ctx,
      requestId,
      'expenses.decide',
      key,
      { expenseId, ...input },
      async (tx) => {
        await this.policy.principal(tx, ctx);
        const principal = await this.isPrincipal(tx, ctx);
        if (!principal) {
          throw denied();
        }
      },
      async (tx) => {
        const res = await tx.query(
          `SELECT e.*, p.name AS property_name
           FROM property_expenses e
           JOIN properties p ON p.account_id=e.account_id AND p.id=e.property_id
           WHERE e.account_id=$1 AND e.id=$2 FOR UPDATE`,
          [ctx.accountId, expenseId],
        );
        const row = res.rows[0];
        if (!row) throw missing();
        if (row.status !== 'pending_approval') {
          throw conflict(`Expense is already in state '${row.status}' and cannot be decided.`);
        }
        if (Number(row.version) !== input.expectedVersion) {
          throw conflict('Stale expense version; refresh before deciding.');
        }

        const nextStatus = input.decision === 'authorize' ? 'authorized' : 'rejected';
        let updatedRow;
        if (tx.dialect === 'mariadb') {
          await tx.query(
            `UPDATE property_expenses
             SET status=$1, authorized_by=$2, authorized_at=UTC_TIMESTAMP(6), decision_reason=$3, version=version+1
             WHERE account_id=$4 AND id=$5`,
            [nextStatus, ctx.userId, input.reason, ctx.accountId, expenseId],
          );
          updatedRow = (
            await tx.query('SELECT * FROM property_expenses WHERE account_id=$1 AND id=$2', [ctx.accountId, expenseId])
          ).rows[0];
        } else {
          updatedRow = (
            await tx.query(
              `UPDATE property_expenses
               SET status=$1, authorized_by=$2, authorized_at=clock_timestamp(), decision_reason=$3, version=version+1
               WHERE account_id=$4 AND id=$5
               RETURNING *`,
              [nextStatus, ctx.userId, input.reason, ctx.accountId, expenseId],
            )
          ).rows[0];
        }

        return {
          data: this.view({ ...updatedRow, property_name: row.property_name }),
          action: `expense.${nextStatus}`,
          targetId: expenseId,
          targetType: 'property_expense',
          safeChange: {
            previousStatus: row.status,
            nextStatus,
            reason: input.reason,
            amount: Number(row.amount),
            currency: row.currency,
          },
        };
      },
    );
  }

  /**
   * LP-36, EXP-006, R-06:
   * Controlled reversal of an authorized expense. Preserves the original row in history
   * with status='reversed' so prior audit trails remain intact.
   */
  async reverse(
    ctx: Context,
    expenseId: string,
    input: ExpenseReverseInput,
    key: string,
    requestId: string,
  ) {
    return this.commands.run(
      ctx,
      requestId,
      'expenses.reverse',
      key,
      { expenseId, ...input },
      async (tx) => {
        await this.policy.principal(tx, ctx);
        const principal = await this.isPrincipal(tx, ctx);
        if (!principal) {
          throw denied();
        }
      },
      async (tx) => {
        const res = await tx.query(
          `SELECT e.*, p.name AS property_name
           FROM property_expenses e
           JOIN properties p ON p.account_id=e.account_id AND p.id=e.property_id
           WHERE e.account_id=$1 AND e.id=$2 FOR UPDATE`,
          [ctx.accountId, expenseId],
        );
        const row = res.rows[0];
        if (!row) throw missing();
        if (row.status !== 'authorized') {
          throw conflict(`Only authorized expenses can be reversed (current state: '${row.status}').`);
        }
        if (Number(row.version) !== input.expectedVersion) {
          throw conflict('Stale expense version; refresh before reversing.');
        }

        let updatedRow;
        if (tx.dialect === 'mariadb') {
          await tx.query(
            `UPDATE property_expenses
             SET status='reversed', decision_reason=$1, version=version+1
             WHERE account_id=$2 AND id=$3`,
            [input.reason, ctx.accountId, expenseId],
          );
          updatedRow = (
            await tx.query('SELECT * FROM property_expenses WHERE account_id=$1 AND id=$2', [ctx.accountId, expenseId])
          ).rows[0];
        } else {
          updatedRow = (
            await tx.query(
              `UPDATE property_expenses
               SET status='reversed', decision_reason=$1, version=version+1
               WHERE account_id=$2 AND id=$3
               RETURNING *`,
              [input.reason, ctx.accountId, expenseId],
            )
          ).rows[0];
        }

        return {
          data: this.view({ ...updatedRow, property_name: row.property_name }),
          action: 'expense.reversed',
          targetId: expenseId,
          targetType: 'property_expense',
          safeChange: {
            reason: input.reason,
            amount: Number(row.amount),
            currency: row.currency,
            propertyId: row.property_id,
          },
        };
      },
    );
  }

  /**
   * EXP-005 & EXP-007:
   * Property-level and category-level expense summary distinguishing recorded vs authorized totals.
   */
  async categorySummary(ctx: Context, query: ExpenseListQuery) {
    return this.db.tx(async (tx) => {
      const allowedProps = await this.allowedPropertyIds(tx, ctx, 'expenses.read');
      if (query.propertyId && allowedProps && !allowedProps.includes(query.propertyId)) {
        throw denied();
      }

      const params: unknown[] = [ctx.accountId];
      const where: string[] = ['e.account_id=$1'];
      if (allowedProps) {
        params.push(allowedProps);
        where.push(`e.property_id = ANY($${params.length}::uuid[])`);
      }
      if (query.propertyId) {
        params.push(query.propertyId);
        where.push(`e.property_id=$${params.length}`);
      }
      if (query.from) {
        params.push(query.from);
        where.push(`e.expense_date >= $${params.length}::date`);
      }
      if (query.to) {
        params.push(query.to);
        where.push(`e.expense_date <= $${params.length}::date`);
      }

      const res = await tx.query(
        `SELECT e.property_id, p.name AS property_name, e.currency, e.category,
                COALESCE(SUM(CASE WHEN e.status IN ('pending_approval','authorized') THEN e.amount ELSE 0 END), 0) AS recorded_total,
                COALESCE(SUM(CASE WHEN e.status = 'authorized' THEN e.amount ELSE 0 END), 0) AS authorized_total,
                COALESCE(SUM(CASE WHEN e.status = 'pending_approval' THEN e.amount ELSE 0 END), 0) AS pending_total,
                COALESCE(SUM(CASE WHEN e.status = 'authorized' AND e.tax_deductible = true THEN e.amount ELSE 0 END), 0) AS authorized_deductible_total,
                SUM(CASE WHEN e.status = 'authorized' THEN 1 ELSE 0 END) AS authorized_count,
                SUM(CASE WHEN e.status = 'pending_approval' THEN 1 ELSE 0 END) AS pending_count
         FROM property_expenses e
         JOIN properties p ON p.account_id=e.account_id AND p.id=e.property_id
         WHERE ${where.join(' AND ')}
         GROUP BY e.property_id, p.name, e.currency, e.category
         ORDER BY p.name ASC, e.category ASC`,
        params,
      );

      return {
        items: res.rows.map((r) => ({
          propertyId: r.property_id,
          propertyName: r.property_name,
          currency: r.currency,
          category: r.category,
          recordedTotal: Number(r.recorded_total),
          authorizedTotal: Number(r.authorized_total),
          pendingTotal: Number(r.pending_total),
          authorizedDeductibleTotal: Number(r.authorized_deductible_total),
          authorizedCount: Number(r.authorized_count),
          pendingCount: Number(r.pending_count),
        })),
      };
    }, ctx.accountId);
  }
}
