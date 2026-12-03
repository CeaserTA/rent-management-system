import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { isoString, parseJson, type SqlClient } from './sql.js';
import type { DatabaseAdapter } from './database.js';
import type { Context } from './auth.js';
import { bad, conflict, denied, missing, Problem, unauthorized } from './errors.js';

export const planCreateInput = z
  .object({
    id: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9][a-z0-9_-]{1,15}$/, 'Plan ID must be 2-16 lowercase letters, digits, hyphens, or underscores.'),
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().min(1).max(240),
    unitLimit: z.number().int().positive().max(4294967295).nullable(),
    priceMonthly: z.number().min(0).max(1000000000).nullable(),
    priceYearly: z.number().min(0).max(10000000000).nullable(),
    currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/).default('UGX'),
    isActive: z.boolean().default(true),
    isFeatured: z.boolean().default(false),
    isContactOnly: z.boolean().default(false),
    sortOrder: z.number().int().min(1).max(100000).optional(),
  })
  .strict();

export const planUpdateInput = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    description: z.string().trim().min(1).max(240).optional(),
    unitLimit: z.number().int().positive().max(4294967295).nullable().optional(),
    priceMonthly: z.number().min(0).max(1000000000).nullable().optional(),
    priceYearly: z.number().min(0).max(10000000000).nullable().optional(),
    currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/).optional(),
    isActive: z.boolean().optional(),
    isFeatured: z.boolean().optional(),
    isContactOnly: z.boolean().optional(),
    sortOrder: z.number().int().min(1).max(100000).optional(),
    confirmLowerLimit: z.boolean().optional(),
  })
  .strict();

export const planReorderInput = z
  .object({
    orderedIds: z.array(z.string().trim().min(1).max(16)).min(1).max(50),
  })
  .strict();

export const billingSettingsInput = z
  .object({
    upgradeWarningThresholdPercent: z.number().int().min(1).max(100),
    trialDays: z.number().int().min(1).max(365),
    pastDueGraceDays: z.number().int().min(0).max(365),
  })
  .strict();

export const billingAuditQuery = z
  .object({
    actor: z.enum(['manual', 'migration', 'system', 'landlord']).optional(),
    entity: z.string().trim().min(1).max(64).optional(),
    limit: z.coerce.number().int().min(1).max(200).default(100),
  })
  .strict();

export type PlanRow = {
  id: string;
  name: string;
  description: string;
  unitLimit: number | null;
  priceMonthly: number | null;
  priceYearly: number | null;
  currency: string;
  isActive: boolean;
  isFeatured: boolean;
  isContactOnly: boolean;
  sortOrder: number;
  subscriberCount: number;
};

function mapPlan(row: any): PlanRow {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    unitLimit: row.unit_limit === null || row.unit_limit === undefined ? null : Number(row.unit_limit),
    priceMonthly: row.price_monthly === null || row.price_monthly === undefined ? null : Number(row.price_monthly),
    priceYearly: row.price_yearly === null || row.price_yearly === undefined ? null : Number(row.price_yearly),
    currency: row.currency,
    isActive: Boolean(row.is_active),
    isFeatured: Boolean(row.is_featured),
    isContactOnly: Boolean(row.is_contact_only),
    sortOrder: Number(row.sort_order),
    subscriberCount: Number(row.subscriber_count ?? 0),
  };
}

function validatePlanFields(plan: {
  isContactOnly: boolean;
  priceMonthly: number | null;
  priceYearly: number | null;
}) {
  if (!plan.isContactOnly && (plan.priceMonthly === null || plan.priceYearly === null)) {
    throw bad('Non-contact plans require both monthly and yearly prices.');
  }
  const warnings: string[] = [];
  if (!plan.isContactOnly && plan.priceMonthly !== null && plan.priceYearly !== null && plan.priceMonthly > 0) {
    const expected = plan.priceMonthly * 10;
    const diffRatio = Math.abs(plan.priceYearly - expected) / expected;
    if (diffRatio > 0.01) {
      warnings.push(
        `Yearly price (${plan.priceYearly.toLocaleString('en')}) differs from 10x monthly (${expected.toLocaleString('en')}, 2 months free).`,
      );
    }
  }
  return warnings;
}

function assertMonotonicLimits(plans: Array<{ id: string; isActive: boolean; unitLimit: number | null; sortOrder: number }>) {
  const active = plans
    .filter((p) => p.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  let prevLimit: number | null = 0;
  let sawUnlimited = false;
  for (const p of active) {
    if (sawUnlimited) {
      throw bad(`Active plan "${p.id}" cannot appear after an unlimited plan in sort order.`);
    }
    if (p.unitLimit === null) {
      sawUnlimited = true;
    } else {
      if (prevLimit !== null && p.unitLimit <= prevLimit) {
        throw bad(`Active plan limits must strictly increase with sort order ("${p.id}" has limit ${p.unitLimit} after ${prevLimit}).`);
      }
      prevLimit = p.unitLimit;
    }
  }
}

export class PlatformBillingService {
  constructor(private readonly db: DatabaseAdapter) {}

  private async operator(tx: SqlClient, ctx: Context) {
    if (!ctx.userId || !ctx.familyId) throw unauthorized();
    const actor = await tx.query(
      "SELECT u.id FROM users u JOIN session_families f ON f.user_id=u.id WHERE u.id=$1 AND u.status='active' AND u.credential_state='ready' AND u.auth_version=$2 AND f.id=$3 AND f.revoked_at IS NULL AND f.expires_at>now() FOR SHARE OF u,f",
      [ctx.userId, ctx.authVersion, ctx.familyId],
    );
    if (!actor.rowCount) throw unauthorized();
    const grant = await tx.query(
      "SELECT user_id FROM platform_operator_grants WHERE user_id=$1 AND permission_code='accounts.provision' AND state='active' FOR SHARE",
      [ctx.userId],
    );
    if (!grant.rowCount) throw denied();
  }

  private async listPlansTx(tx: SqlClient): Promise<PlanRow[]> {
    const rows = (
      await tx.query(
        `SELECT p.*, (SELECT COUNT(*) FROM account_subscriptions s WHERE s.plan_id=p.id) AS subscriber_count
         FROM plans p ORDER BY p.sort_order, p.id`,
      )
    ).rows;
    return rows.map(mapPlan);
  }

  async listPlans(ctx: Context) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      return { plans: await this.listPlansTx(tx) };
    });
  }

  async affectedAccountsForLimit(ctx: Context, planId: string, newLimit: number) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      const exists = (await tx.query('SELECT id FROM plans WHERE id=$1', [planId])).rows[0];
      if (!exists) throw missing();
      const rows = (
        await tx.query(
          `SELECT a.id AS accountId, a.name AS accountName, COUNT(u.id) AS activeUnits
           FROM account_subscriptions s
           JOIN landlord_accounts a ON a.id=s.account_id
           LEFT JOIN units u ON u.account_id=s.account_id AND u.state='active'
           WHERE s.plan_id=$1 AND (s.unit_limit_override IS NULL OR s.unit_limit_override < $2)
           GROUP BY a.id, a.name
           HAVING COUNT(u.id) > $2
           ORDER BY COUNT(u.id) DESC`,
          [planId, newLimit],
        )
      ).rows;
      return {
        planId,
        proposedLimit: newLimit,
        affectedCount: rows.length,
        affectedAccounts: rows.map((r: any) => ({
          accountId: r.accountId,
          accountName: r.accountName,
          activeUnits: Number(r.activeUnits),
        })),
      };
    });
  }

  async createPlan(ctx: Context, input: z.infer<typeof planCreateInput>, requestId: string) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      const warnings = validatePlanFields({
        isContactOnly: input.isContactOnly,
        priceMonthly: input.priceMonthly,
        priceYearly: input.priceYearly,
      });
      const existing = await this.listPlansTx(tx);
      if (existing.some((p) => p.id === input.id)) throw conflict(`Plan "${input.id}" already exists.`);
      const sortOrder = input.sortOrder ?? (existing.length ? Math.max(...existing.map((p) => p.sortOrder)) + 10 : 10);
      if (existing.some((p) => p.sortOrder === sortOrder)) throw conflict(`Sort order ${sortOrder} is already in use.`);
      const candidateList = [
        ...existing,
        { id: input.id, isActive: input.isActive, unitLimit: input.unitLimit, sortOrder },
      ];
      assertMonotonicLimits(candidateList);
      if (input.isFeatured) {
        await tx.query('UPDATE plans SET is_featured=0 WHERE is_featured=1');
      }
      await tx.query(
        `INSERT INTO plans(id,name,description,unit_limit,price_monthly,price_yearly,currency,is_active,is_featured,is_contact_only,sort_order)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          input.id,
          input.name,
          input.description,
          input.unitLimit,
          input.priceMonthly,
          input.priceYearly,
          input.currency,
          input.isActive ? 1 : 0,
          input.isFeatured ? 1 : 0,
          input.isContactOnly ? 1 : 0,
          sortOrder,
        ],
      );
      const plans = await this.listPlansTx(tx);
      const created = plans.find((p) => p.id === input.id)!;
      await tx.query(
        `INSERT INTO billing_audit_log(actor,actor_user_id,entity,entity_id,field,old_value,new_value,request_id)
         VALUES('manual',$1,'plan',$2,'created',NULL,$3,$4)`,
        [ctx.userId, input.id, JSON.stringify(created), requestId || randomUUID()],
      );
      return { plan: created, plans, warnings };
    });
  }

  async updatePlan(ctx: Context, planId: string, input: z.infer<typeof planUpdateInput>, requestId: string) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      const existing = await this.listPlansTx(tx);
      const current = existing.find((p) => p.id === planId);
      if (!current) throw missing();

      const next: PlanRow = {
        ...current,
        name: input.name ?? current.name,
        description: input.description ?? current.description,
        unitLimit: input.unitLimit !== undefined ? input.unitLimit : current.unitLimit,
        priceMonthly: input.priceMonthly !== undefined ? input.priceMonthly : current.priceMonthly,
        priceYearly: input.priceYearly !== undefined ? input.priceYearly : current.priceYearly,
        currency: input.currency ?? current.currency,
        isActive: input.isActive !== undefined ? input.isActive : current.isActive,
        isFeatured: input.isFeatured !== undefined ? input.isFeatured : current.isFeatured,
        isContactOnly: input.isContactOnly !== undefined ? input.isContactOnly : current.isContactOnly,
        sortOrder: input.sortOrder ?? current.sortOrder,
      };

      const warnings = validatePlanFields({
        isContactOnly: next.isContactOnly,
        priceMonthly: next.priceMonthly,
        priceYearly: next.priceYearly,
      });

      if (next.sortOrder !== current.sortOrder && existing.some((p) => p.id !== planId && p.sortOrder === next.sortOrder)) {
        throw conflict(`Sort order ${next.sortOrder} is already in use.`);
      }

      const candidateList = existing.map((p) => (p.id === planId ? next : p));
      assertMonotonicLimits(candidateList);

      // Lowering unit limit check: require explicit confirmation if any subscribers exceed the new limit
      const loweringLimit =
        next.unitLimit !== null && (current.unitLimit === null || next.unitLimit < current.unitLimit);
      if (loweringLimit && !input.confirmLowerLimit) {
        const affected = (
          await tx.query(
            `SELECT a.id AS accountId, a.name AS accountName, COUNT(u.id) AS activeUnits
             FROM account_subscriptions s
             JOIN landlord_accounts a ON a.id=s.account_id
             LEFT JOIN units u ON u.account_id=s.account_id AND u.state='active'
             WHERE s.plan_id=$1 AND s.unit_limit_override IS NULL
             GROUP BY a.id, a.name
             HAVING COUNT(u.id) > $2`,
            [planId, next.unitLimit],
          )
        ).rows;
        if (affected.length > 0) {
          throw new Problem(
            409,
            'LIMIT_REDUCTION_CONFIRMATION_REQUIRED',
            `${affected.length} subscribed account(s) currently exceed ${next.unitLimit} active units. Confirm to proceed.`,
          );
        }
      }

      if (next.isFeatured && !current.isFeatured) {
        await tx.query('UPDATE plans SET is_featured=0 WHERE is_featured=1 AND id<>$1', [planId]);
      }

      await tx.query(
        `UPDATE plans SET name=$2,description=$3,unit_limit=$4,price_monthly=$5,price_yearly=$6,
           currency=$7,is_active=$8,is_featured=$9,is_contact_only=$10,sort_order=$11
         WHERE id=$1`,
        [
          planId,
          next.name,
          next.description,
          next.unitLimit,
          next.priceMonthly,
          next.priceYearly,
          next.currency,
          next.isActive ? 1 : 0,
          next.isFeatured ? 1 : 0,
          next.isContactOnly ? 1 : 0,
          next.sortOrder,
        ],
      );

      const auditReq = requestId || randomUUID();
      const fields = [
        'name',
        'description',
        'unitLimit',
        'priceMonthly',
        'priceYearly',
        'currency',
        'isActive',
        'isFeatured',
        'isContactOnly',
        'sortOrder',
      ] as const;
      for (const field of fields) {
        if (current[field] !== next[field]) {
          await tx.query(
            `INSERT INTO billing_audit_log(actor,actor_user_id,entity,entity_id,field,old_value,new_value,request_id)
             VALUES('manual',$1,'plan',$2,$3,$4,$5,$6)`,
            [ctx.userId, planId, field, JSON.stringify(current[field]), JSON.stringify(next[field]), auditReq],
          );
        }
      }

      const plans = await this.listPlansTx(tx);
      return { plan: plans.find((p) => p.id === planId)!, plans, warnings };
    });
  }

  async deletePlan(ctx: Context, planId: string, requestId: string) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      const existing = await this.listPlansTx(tx);
      const current = existing.find((p) => p.id === planId);
      if (!current) throw missing();
      if (current.subscriberCount > 0) {
        throw new Problem(409, 'PLAN_HAS_SUBSCRIBERS', `Cannot delete "${current.name}" while ${current.subscriberCount} account(s) subscribe to it.`);
      }
      const refCount = Number(
        (await tx.query('SELECT COUNT(*) AS n FROM subscription_payment_references WHERE plan_id=$1', [planId])).rows[0]?.n ?? 0,
      );
      if (refCount > 0) {
        throw new Problem(409, 'PLAN_HAS_SUBSCRIBERS', `Cannot delete "${current.name}" because historical payment references link to it. Deactivate it instead.`);
      }
      await tx.query('DELETE FROM plans WHERE id=$1', [planId]);
      await tx.query(
        `INSERT INTO billing_audit_log(actor,actor_user_id,entity,entity_id,field,old_value,new_value,request_id)
         VALUES('manual',$1,'plan',$2,'deleted',$3,NULL,$4)`,
        [ctx.userId, planId, JSON.stringify(current), requestId || randomUUID()],
      );
      return { deleted: planId, plans: await this.listPlansTx(tx) };
    });
  }

  async reorderPlans(ctx: Context, input: z.infer<typeof planReorderInput>, requestId: string) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      const existing = await this.listPlansTx(tx);
      const unique = new Set(input.orderedIds);
      if (unique.size !== existing.length || !existing.every((p) => unique.has(p.id))) {
        throw bad('orderedIds must include every plan exactly once.');
      }
      const candidateList = input.orderedIds.map((id, idx) => {
        const p = existing.find((x) => x.id === id)!;
        return { ...p, sortOrder: (idx + 1) * 10 };
      });
      assertMonotonicLimits(candidateList);
      // Offset first to avoid UNIQUE(sort_order) collisions during swap
      await tx.query('UPDATE plans SET sort_order = sort_order + 100000');
      for (let i = 0; i < input.orderedIds.length; i++) {
        await tx.query('UPDATE plans SET sort_order=$2 WHERE id=$1', [input.orderedIds[i], (i + 1) * 10]);
      }
      await tx.query(
        `INSERT INTO billing_audit_log(actor,actor_user_id,entity,entity_id,field,old_value,new_value,request_id)
         VALUES('manual',$1,'plan','all','sort_order',$2,$3,$4)`,
        [
          ctx.userId,
          JSON.stringify(existing.map((p) => p.id)),
          JSON.stringify(input.orderedIds),
          requestId || randomUUID(),
        ],
      );
      return { plans: await this.listPlansTx(tx) };
    });
  }

  async getSettings(ctx: Context) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      const row = (await tx.query('SELECT upgrade_warning_threshold_percent,trial_days,past_due_grace_days FROM billing_settings WHERE singleton=1')).rows[0];
      return {
        upgradeWarningThresholdPercent: Number(row.upgrade_warning_threshold_percent),
        trialDays: Number(row.trial_days),
        pastDueGraceDays: Number(row.past_due_grace_days),
      };
    });
  }

  async updateSettings(ctx: Context, input: z.infer<typeof billingSettingsInput>, requestId: string) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      const row = (await tx.query('SELECT upgrade_warning_threshold_percent,trial_days,past_due_grace_days FROM billing_settings WHERE singleton=1 FOR UPDATE')).rows[0];
      const current = {
        upgradeWarningThresholdPercent: Number(row.upgrade_warning_threshold_percent),
        trialDays: Number(row.trial_days),
        pastDueGraceDays: Number(row.past_due_grace_days),
      };
      await tx.query(
        'UPDATE billing_settings SET upgrade_warning_threshold_percent=$1,trial_days=$2,past_due_grace_days=$3 WHERE singleton=1',
        [input.upgradeWarningThresholdPercent, input.trialDays, input.pastDueGraceDays],
      );
      const auditReq = requestId || randomUUID();
      for (const field of ['upgradeWarningThresholdPercent', 'trialDays', 'pastDueGraceDays'] as const) {
        if (current[field] !== input[field]) {
          await tx.query(
            `INSERT INTO billing_audit_log(actor,actor_user_id,entity,entity_id,field,old_value,new_value,request_id)
             VALUES('manual',$1,'billing_settings','singleton',$2,$3,$4,$5)`,
            [ctx.userId, field, JSON.stringify(current[field]), JSON.stringify(input[field]), auditReq],
          );
        }
      }
      return input;
    });
  }

  async listSubscriptions(ctx: Context) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      const rows = (
        await tx.query(
          `SELECT a.id AS account_id, a.name AS account_name, a.state AS account_state,
             s.plan_id, p.name AS plan_name, p.unit_limit, s.unit_limit_override,
             s.status, s.billing_interval, s.price_at_signup, s.snapshot_currency,
             s.starts_at, s.current_period_end, s.is_test_backfill, s.version,
             b.upgrade_warning_threshold_percent,
             UTC_TIMESTAMP(6) >= s.current_period_end AS elapsed,
             UTC_TIMESTAMP(6) >= DATE_ADD(s.current_period_end, INTERVAL b.past_due_grace_days DAY) AS after_grace,
             (SELECT COUNT(*) FROM units u WHERE u.account_id=a.id AND u.state='active') AS active_units,
             (SELECT payment_reference FROM subscription_payment_references r WHERE r.account_id=a.id ORDER BY r.created_at DESC, r.id DESC LIMIT 1) AS last_payment_reference
           FROM landlord_accounts a
           LEFT JOIN account_subscriptions s ON s.account_id=a.id
           LEFT JOIN plans p ON p.id=s.plan_id
           JOIN billing_settings b ON b.singleton=1
           ORDER BY a.name, a.id
           LIMIT 200`,
        )
      ).rows;
      return {
        items: rows.map((r: any) => {
          const usage = Number(r.active_units ?? 0);
          const effectiveLimit =
            r.unit_limit_override !== null && r.unit_limit_override !== undefined
              ? Number(r.unit_limit_override)
              : r.unit_limit !== null && r.unit_limit !== undefined
                ? Number(r.unit_limit)
                : null;
          const rawStatus = r.status ?? null;
          const status = rawStatus && r.elapsed && rawStatus !== 'cancelled' ? 'past_due' : rawStatus;
          return {
            accountId: r.account_id,
            accountName: r.account_name,
            accountState: r.account_state,
            planId: r.plan_id ?? null,
            planName: r.plan_name ?? 'Unassigned',
            status,
            usage,
            effectiveLimit,
            unitLimitOverride: r.unit_limit_override === null || r.unit_limit_override === undefined ? null : Number(r.unit_limit_override),
            billingInterval: r.billing_interval ?? null,
            priceAtSignup: r.price_at_signup === null || r.price_at_signup === undefined ? null : Number(r.price_at_signup),
            currency: r.snapshot_currency ?? null,
            startsAt: r.starts_at ? isoString(r.starts_at) : null,
            endsAt: r.current_period_end ? isoString(r.current_period_end) : null,
            isTestBackfill: Boolean(r.is_test_backfill),
            version: Number(r.version ?? 0),
            readOnly: status === 'past_due' && Boolean(r.after_grace),
            nearLimit: effectiveLimit !== null && usage * 100 >= effectiveLimit * Number(r.upgrade_warning_threshold_percent),
            lastPaymentReference: r.last_payment_reference ?? null,
          };
        }),
      };
    });
  }

  async listAuditLog(ctx: Context, query: z.infer<typeof billingAuditQuery>) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      const clauses: string[] = [];
      const values: unknown[] = [];
      if (query.actor) {
        values.push(query.actor);
        clauses.push(`l.actor=$${values.length}`);
      }
      if (query.entity) {
        values.push(query.entity);
        clauses.push(`l.entity=$${values.length}`);
      }
      values.push(query.limit);
      const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';
      const rows = (
        await tx.query(
          `SELECT l.id, l.actor, l.actor_user_id, u.normalized_login AS actor_email, u.display_name AS actor_name,
             l.entity, l.entity_id, l.field, l.old_value, l.new_value, l.request_id, l.created_at,
             c.denial_count, c.hour_utc
           FROM billing_audit_log l
           LEFT JOIN users u ON u.id=l.actor_user_id
           LEFT JOIN capacity_denial_counts c ON c.audit_id=l.id
           ${where}
           ORDER BY l.created_at DESC, l.id DESC
           LIMIT $${values.length}`,
          values,
        )
      ).rows;
      return {
        items: rows.map((r: any) => ({
          id: Number(r.id),
          actor: r.actor,
          actorUserId: r.actor_user_id ?? null,
          actorEmail: r.actor_email ?? null,
          actorName: r.actor_name ?? null,
          entity: r.entity,
          entityId: r.entity_id,
          field: r.field,
          oldValue: r.old_value === null || r.old_value === undefined ? null : (() => { try { return typeof r.old_value === 'string' ? JSON.parse(r.old_value) : r.old_value; } catch { return r.old_value; } })(),
          newValue: r.new_value === null || r.new_value === undefined ? null : (() => { try { return typeof r.new_value === 'string' ? JSON.parse(r.new_value) : r.new_value; } catch { return r.new_value; } })(),
          requestId: r.request_id,
          createdAt: isoString(r.created_at),
          denialCount: r.denial_count === null || r.denial_count === undefined ? null : Number(r.denial_count),
          hourUtc: r.hour_utc ? isoString(r.hour_utc) : null,
        })),
      };
    });
  }
}
