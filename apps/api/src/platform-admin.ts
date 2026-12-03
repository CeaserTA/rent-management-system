import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { isoString, type SqlClient } from './sql.js';
import type { DatabaseAdapter } from './database.js';
import type { Context } from './auth.js';
import { passwordHash, verifyPassword } from './crypto.js';
import { bad, conflict, denied, missing, unauthorized } from './errors.js';

export const createAdminInput = z
  .object({
    displayName: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(254).transform((v) => v.toLowerCase()),
    password: z.string().min(12, 'Password must be at least 12 characters.').max(128),
  })
  .strict();

export const adminStateInput = z
  .object({
    active: z.boolean(),
  })
  .strict();

export const updateProfileInput = z
  .object({
    displayName: z.string().trim().min(2).max(120),
  })
  .strict();

export const changePasswordInput = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: z.string().min(12, 'New password must be at least 12 characters.').max(128),
    revokeOtherSessions: z.boolean().default(true),
  })
  .strict();

export class PlatformAdminService {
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

  async overview(ctx: Context) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      const counts = (
        await tx.query(`
          SELECT
            (SELECT COUNT(*) FROM landlord_accounts) AS total_accounts,
            (SELECT COUNT(*) FROM landlord_accounts WHERE state='active') AS active_accounts,
            (SELECT COUNT(*) FROM landlord_accounts WHERE state='draft') AS draft_accounts,
            (SELECT COUNT(*) FROM properties WHERE state<>'archived') AS total_buildings,
            (SELECT COUNT(*) FROM units WHERE state='active') AS total_active_units,
            (SELECT COUNT(*) FROM tenants WHERE archived_at IS NULL) AS total_tenants,
            (SELECT COUNT(*) FROM account_subscriptions) AS total_subscriptions,
            (SELECT COUNT(*) FROM account_subscriptions WHERE status='active' AND current_period_end > UTC_TIMESTAMP(6)) AS active_subscriptions,
            (SELECT COUNT(*) FROM account_subscriptions WHERE status='trial' AND current_period_end > UTC_TIMESTAMP(6)) AS trial_subscriptions,
            (SELECT COUNT(*) FROM account_subscriptions WHERE (status='past_due' OR (status IN ('trial','active') AND current_period_end <= UTC_TIMESTAMP(6)))) AS past_due_subscriptions,
            (SELECT COUNT(*) FROM contact_enquiries WHERE status='new') AS new_enquiries,
            (SELECT COUNT(*) FROM support_ticket_state WHERE NOT deleted AND status IN ('pending','in_progress')) AS open_support_tickets,
            (SELECT COUNT(DISTINCT user_id) FROM platform_operator_grants WHERE permission_code='accounts.provision' AND state='active') AS platform_admins
        `)
      ).rows[0];

      const recentAccounts = (
        await tx.query(`
          SELECT a.id, a.name, a.state, a.default_currency,
            COALESCE(p.name, 'Unassigned') AS plan_name,
            s.status AS subscription_status,
            (SELECT COUNT(*) FROM units u WHERE u.account_id=a.id AND u.state='active') AS active_units
          FROM landlord_accounts a
          LEFT JOIN account_subscriptions s ON s.account_id=a.id
          LEFT JOIN plans p ON p.id=s.plan_id
          ORDER BY a.name, a.id
          LIMIT 8
        `)
      ).rows;

      const recentEnquiries = (
        await tx.query(`
          SELECT id, source, name, email, company, unit_count, status, created_at
          FROM contact_enquiries
          ORDER BY created_at DESC, id DESC
          LIMIT 5
        `)
      ).rows;

      return {
        metrics: {
          totalAccounts: Number(counts.total_accounts ?? 0),
          activeAccounts: Number(counts.active_accounts ?? 0),
          draftAccounts: Number(counts.draft_accounts ?? 0),
          totalBuildings: Number(counts.total_buildings ?? 0),
          totalActiveUnits: Number(counts.total_active_units ?? 0),
          totalTenants: Number(counts.total_tenants ?? 0),
          totalSubscriptions: Number(counts.total_subscriptions ?? 0),
          activeSubscriptions: Number(counts.active_subscriptions ?? 0),
          trialSubscriptions: Number(counts.trial_subscriptions ?? 0),
          pastDueSubscriptions: Number(counts.past_due_subscriptions ?? 0),
          newEnquiries: Number(counts.new_enquiries ?? 0),
          openSupportTickets: Number(counts.open_support_tickets ?? 0),
          platformAdmins: Number(counts.platform_admins ?? 0),
        },
        recentAccounts: recentAccounts.map((r: any) => ({
          id: r.id,
          name: r.name,
          state: r.state,
          currency: r.default_currency,
          planName: r.plan_name,
          subscriptionStatus: r.subscription_status ?? 'unassigned',
          activeUnits: Number(r.active_units ?? 0),
        })),
        recentEnquiries: recentEnquiries.map((e: any) => ({
          id: e.id,
          source: e.source,
          name: e.name,
          email: e.email,
          company: e.company ?? null,
          unitCount: e.unit_count === null || e.unit_count === undefined ? null : Number(e.unit_count),
          status: e.status,
          createdAt: isoString(e.created_at),
        })),
      };
    });
  }

  async listAdmins(ctx: Context) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      const rows = (
        await tx.query(`
          SELECT u.id, u.normalized_login AS email, u.display_name, u.status AS user_status,
            g.state AS grant_state
          FROM platform_operator_grants g
          JOIN users u ON u.id=g.user_id
          WHERE g.permission_code='accounts.provision'
          ORDER BY u.display_name, u.normalized_login
        `)
      ).rows;
      return {
        items: rows.map((r: any) => ({
          id: r.id,
          email: r.email,
          displayName: r.display_name,
          role: 'Platform Admin',
          active: r.grant_state === 'active' && r.user_status === 'active',
          grantState: r.grant_state,
          isCurrentUser: r.id === ctx.userId,
        })),
      };
    });
  }

  async createAdmin(ctx: Context, input: z.infer<typeof createAdminInput>, requestId: string) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      const existing = (await tx.query('SELECT id FROM users WHERE normalized_login=$1', [input.email])).rows[0];
      if (existing) throw conflict('A user with this email address already exists.');
      const id = randomUUID();
      const hash = await passwordHash(input.password);
      await tx.query(
        "INSERT INTO users(id,normalized_login,password_hash,display_name,status,auth_version,credential_state) VALUES($1,$2,$3,$4,'active',1,'ready')",
        [id, input.email, hash, input.displayName],
      );
      await tx.query(
        "INSERT INTO platform_operator_grants(user_id,permission_code,state) VALUES($1,'accounts.provision','active')",
        [id],
      );
      await tx.query(
        'INSERT INTO identity_audit_events(actor_user_id,action_code,session_id,request_id) VALUES($1,$2,$3,$4)',
        [ctx.userId, 'platform.admin_created', ctx.familyId, requestId || randomUUID()],
      );
      return {
        id,
        email: input.email,
        displayName: input.displayName,
        role: 'Platform Admin',
        active: true,
        grantState: 'active',
        isCurrentUser: false,
      };
    });
  }

  async setAdminState(ctx: Context, targetUserId: string, active: boolean, requestId: string) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      if (targetUserId === ctx.userId && !active) {
        throw bad('You cannot revoke your own platform administrator access.');
      }
      const existing = (
        await tx.query(
          "SELECT user_id, state FROM platform_operator_grants WHERE user_id=$1 AND permission_code='accounts.provision' FOR UPDATE",
          [targetUserId],
        )
      ).rows[0];
      if (!existing) throw missing();
      const nextState = active ? 'active' : 'revoked';
      await tx.query(
        "UPDATE platform_operator_grants SET state=$2 WHERE user_id=$1 AND permission_code='accounts.provision'",
        [targetUserId, nextState],
      );
      if (!active) {
        await tx.query(
          'UPDATE session_families SET revoked_at=UTC_TIMESTAMP(6) WHERE user_id=$1 AND revoked_at IS NULL',
          [targetUserId],
        );
        await tx.query('UPDATE users SET auth_version=auth_version+1 WHERE id=$1', [targetUserId]);
      }
      await tx.query(
        'INSERT INTO identity_audit_events(actor_user_id,action_code,session_id,request_id) VALUES($1,$2,$3,$4)',
        [ctx.userId, active ? 'platform.admin_reactivated' : 'platform.admin_revoked', ctx.familyId, requestId || randomUUID()],
      );
      return { id: targetUserId, active, grantState: nextState };
    });
  }

  async updateProfile(ctx: Context, input: z.infer<typeof updateProfileInput>, requestId: string) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      await tx.query('UPDATE users SET display_name=$2 WHERE id=$1', [ctx.userId, input.displayName]);
      await tx.query(
        'INSERT INTO identity_audit_events(actor_user_id,action_code,session_id,request_id) VALUES($1,$2,$3,$4)',
        [ctx.userId, 'platform.profile_updated', ctx.familyId, requestId || randomUUID()],
      );
      const user = (await tx.query('SELECT id,display_name,normalized_login FROM users WHERE id=$1', [ctx.userId])).rows[0];
      return { id: user.id, displayName: user.display_name, normalizedLogin: user.normalized_login };
    });
  }

  async changePassword(ctx: Context, input: z.infer<typeof changePasswordInput>, requestId: string) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      const user = (await tx.query('SELECT id,password_hash FROM users WHERE id=$1 FOR UPDATE', [ctx.userId])).rows[0];
      if (!user) throw unauthorized();
      const valid = await verifyPassword(input.currentPassword, user.password_hash);
      if (!valid) throw bad('Current password is incorrect.');
      if (input.currentPassword === input.newPassword) {
        throw bad('New password must be different from your current password.');
      }
      const nextHash = await passwordHash(input.newPassword);
      await tx.query('UPDATE users SET password_hash=$2 WHERE id=$1', [ctx.userId, nextHash]);
      if (input.revokeOtherSessions) {
        await tx.query(
          'UPDATE session_families SET revoked_at=UTC_TIMESTAMP(6) WHERE user_id=$1 AND id<>$2 AND revoked_at IS NULL',
          [ctx.userId, ctx.familyId],
        );
      }
      await tx.query(
        'INSERT INTO identity_audit_events(actor_user_id,action_code,session_id,request_id) VALUES($1,$2,$3,$4)',
        [ctx.userId, 'platform.password_changed', ctx.familyId, requestId || randomUUID()],
      );
      return { updated: true };
    });
  }
}
