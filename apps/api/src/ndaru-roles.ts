import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Config } from './config.js';
import type { DatabaseAdapter } from './database.js';
import type { SqlClient } from './sql.js';
import { nowSql } from './sql.js';
import type { Context } from './auth.js';
import { bad, conflict, denied, missing } from './errors.js';
import { encrypt, tokenHash, passwordHash } from './crypto.js';
import { Commands } from './commands.js';

export const NDARU_BUILDING_ROLES = ['manager', 'staff', 'accountant'] as const;
export type NdaruBuildingRole = (typeof NDARU_BUILDING_ROLES)[number];

/**
 * Authoritative action-by-action permission matrix for Ndaru Rentals building-scoped roles.
 * Every permission maps directly onto existing membership_grants(resource_id = propertyId) checks
 * enforced across Properties, Tenants, Leases, Billing, Payments, Deposits, Expenses, Reports,
 * Notifications, Parking, and Files services.
 */
export const BUILDING_ROLE_PERMISSIONS: Record<NdaruBuildingRole, readonly string[]> = {
  manager: [
    'foundation.read',
    'properties.read',
    'properties.manage',
    'ownership.read',
    'tenants.read',
    'tenants.manage',
    'tenants.identity',
    'tenants.invite',
    'leases.read',
    'leases.manage',
    'leases.activate',
    'leases.documents',
    'moveouts.manage',
    'moveouts.close',
    'invoices.read',
    'invoices.generate',
    'invoices.manage',
    'invoices.correct',
    'payments.read',
    'payments.record',
    'payments.refund',
    'deposits.read',
    'deposits.record',
    'deposits.refund',
    'expenses.read',
    'expenses.manage',
    'expenses.approve',
    'reports.read',
    'reports.issue',
    'reports.export',
    'files.read',
    'files.upload',
    'files.identity',
  ],
  staff: [
    'foundation.read',
    'properties.read',
    'tenants.read',
    'tenants.manage',
    'leases.read',
    'leases.manage',
    'leases.documents',
    'moveouts.manage',
    'invoices.read',
    'payments.read',
    'payments.record',
    'files.read',
    'files.upload',
  ],
  accountant: [
    'foundation.read',
    'properties.read',
    'tenants.read',
    'leases.read',
    'invoices.read',
    'invoices.generate',
    'invoices.manage',
    'invoices.correct',
    'payments.read',
    'payments.record',
    'deposits.read',
    'deposits.record',
    'deposits.refund',
    'expenses.read',
    'expenses.manage',
    'reports.read',
    'reports.issue',
    'reports.export',
    'files.read',
  ],
};

export const SUPER_ADMIN_PERMISSIONS: readonly string[] = [
  'foundation.read',
  'properties.read',
  'properties.manage',
  'ownership.read',
  'ownership.manage',
  'ownership.activate',
  'tenants.read',
  'tenants.manage',
  'tenants.identity',
  'tenants.verify',
  'tenants.invite',
  'leases.read',
  'leases.manage',
  'leases.activate',
  'leases.documents',
  'moveouts.manage',
  'moveouts.close',
  'invoices.read',
  'invoices.generate',
  'invoices.manage',
  'invoices.correct',
  'payments.read',
  'payments.record',
  'payments.refund',
  'deposits.read',
  'deposits.record',
  'deposits.refund',
  'expenses.read',
  'expenses.manage',
  'expenses.approve',
  'reports.read',
  'reports.issue',
  'reports.export',
  'files.read',
  'files.upload',
  'files.identity',
  'audit.read',
];

const assignmentSchema = z
  .object({
    propertyId: z.uuid(),
    buildingRole: z.enum(NDARU_BUILDING_ROLES),
    isPrimary: z.boolean().default(false),
  })
  .strict();

export const ndaruUserCreateInput = z
  .object({
    displayName: z.string().trim().min(1, 'Enter the user’s full name.').max(200),
    email: z.email('Enter a valid email address.').max(254).transform((v) => v.trim().toLowerCase()),
    isSuperAdmin: z.boolean().default(false),
    defaultPropertyId: z.uuid().nullable().optional(),
    assignments: z.array(assignmentSchema).default([]),
    reason: z.string().trim().min(3).max(500).default('Ndaru Rentals user invited'),
  })
  .strict()
  .superRefine((v, ctx) => {
    const seen = new Set<string>();
    for (const a of v.assignments) {
      if (seen.has(a.propertyId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['assignments'],
          message: 'Each building can only be assigned once per user.',
        });
      }
      seen.add(a.propertyId);
    }
    if (!v.isSuperAdmin) {
      if (v.assignments.length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['assignments'],
          message: 'Assign at least one building for Manager, Staff, or Accountant users.',
        });
      }
      const primaryCount = v.assignments.filter((a) => a.isPrimary).length;
      if (primaryCount !== 1) {
        ctx.addIssue({
          code: 'custom',
          path: ['assignments'],
          message: 'Select exactly one primary building.',
        });
      }
    }
  });

export const ndaruUserAccessInput = z
  .object({
    isSuperAdmin: z.boolean(),
    defaultPropertyId: z.uuid().nullable().optional(),
    assignments: z.array(assignmentSchema).default([]),
    reason: z.string().trim().min(3, 'Enter a reason (at least 3 characters).').max(500),
    confirmed: z.literal(true),
  })
  .strict()
  .superRefine((v, ctx) => {
    const seen = new Set<string>();
    for (const a of v.assignments) {
      if (seen.has(a.propertyId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['assignments'],
          message: 'Each building can only be assigned once per user.',
        });
      }
      seen.add(a.propertyId);
    }
    if (!v.isSuperAdmin) {
      if (v.assignments.length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['assignments'],
          message: 'Assign at least one building for Manager, Staff, or Accountant users.',
        });
      }
      const primaryCount = v.assignments.filter((a) => a.isPrimary).length;
      if (primaryCount !== 1) {
        ctx.addIssue({
          code: 'custom',
          path: ['assignments'],
          message: 'Select exactly one primary building.',
        });
      }
    }
  });

export const ndaruUserDeactivateInput = z
  .object({
    reason: z.string().trim().min(3, 'Enter a reason (at least 3 characters).').max(500),
    confirmed: z.literal(true),
  })
  .strict();

export type NdaruUserCreate = z.infer<typeof ndaruUserCreateInput>;
export type NdaruUserAccess = z.infer<typeof ndaruUserAccessInput>;
export type NdaruUserDeactivate = z.infer<typeof ndaruUserDeactivateInput>;

export class NdaruUsersService {
  private readonly commands: Commands;

  constructor(
    private readonly config: Config,
    private readonly db: DatabaseAdapter,
  ) {
    this.commands = new Commands(db);
  }

  async isSuperAdmin(tx: SqlClient, ctx: Context): Promise<boolean> {
    if (ctx.contextType !== 'membership' || !ctx.accountId) return false;
    const row = (
      await tx.query(
        `SELECT m.role_code, m.is_super_admin, a.principal_user_id
         FROM memberships m
         JOIN landlord_accounts a ON a.id = m.account_id
         WHERE m.account_id = $1 AND m.id = $2 AND m.user_id = $3 AND m.state = 'active'`,
        [ctx.accountId, ctx.contextId, ctx.userId],
      )
    ).rows[0];
    if (!row) return false;
    return Boolean(row.is_super_admin) || (row.role_code === 'landlord' && row.principal_user_id === ctx.userId);
  }

  private async requireSuperAdmin(tx: SqlClient, ctx: Context) {
    if (!(await this.isSuperAdmin(tx, ctx))) throw denied();
  }

  private async verifyAccountProperties(tx: SqlClient, accountId: string, propertyIds: string[]) {
    if (!propertyIds.length) return;
    const unique = [...new Set(propertyIds)];
    const found = (
      await tx.query(
        `SELECT id FROM properties WHERE account_id = $1 AND id = ANY($2::uuid[])`,
        [accountId, unique],
      )
    ).rows;
    if (found.length !== unique.length) {
      throw bad('One or more selected buildings do not belong to Ndaru Rentals.');
    }
  }

  private async syncGrantsForMembership(
    tx: SqlClient,
    accountId: string,
    membershipId: string,
    isSuperAdmin: boolean,
    assignments: Array<{ propertyId: string; buildingRole: NdaruBuildingRole; isPrimary: boolean }>,
  ) {
    await tx.query(
      `DELETE FROM membership_building_assignments WHERE account_id = $1 AND membership_id = $2`,
      [accountId, membershipId],
    );
    await tx.query(
      `DELETE FROM membership_grants WHERE account_id = $1 AND membership_id = $2`,
      [accountId, membershipId],
    );

    if (isSuperAdmin) {
      for (const perm of SUPER_ADMIN_PERMISSIONS) {
        await tx.query(
          `INSERT INTO membership_grants(account_id, membership_id, permission_code, resource_id)
           VALUES($1, $2, $3, NULL)`,
          [accountId, membershipId, perm],
        );
      }
      return;
    }

    // Account-level foundation.read so the user can load the workspace shell
    await tx.query(
      `INSERT INTO membership_grants(account_id, membership_id, permission_code, resource_id)
       VALUES($1, $2, 'foundation.read', NULL)`,
      [accountId, membershipId],
    );

    for (const a of assignments) {
      await tx.query(
        `INSERT INTO membership_building_assignments(id, account_id, membership_id, property_id, building_role, is_primary)
         VALUES($1, $2, $3, $4, $5, $6)`,
        [randomUUID(), accountId, membershipId, a.propertyId, a.buildingRole, a.isPrimary],
      );
      const perms = BUILDING_ROLE_PERMISSIONS[a.buildingRole];
      for (const perm of perms) {
        if (perm === 'foundation.read') continue;
        await tx.query(
          `INSERT INTO membership_grants(account_id, membership_id, permission_code, resource_id)
           VALUES($1, $2, $3, $4)`,
          [accountId, membershipId, perm, a.propertyId],
        );
      }
    }
  }

  async myBuildingScope(tx: SqlClient, ctx: Context) {
    if (ctx.contextType !== 'membership' || !ctx.accountId) return null;
    const superAdmin = await this.isSuperAdmin(tx, ctx);
    const memberRow = (
      await tx.query(
        `SELECT default_property_id AS "defaultPropertyId" FROM memberships WHERE account_id = $1 AND id = $2`,
        [ctx.accountId, ctx.contextId],
      )
    ).rows[0];
    const assignments = (
      await tx.query(
        `SELECT a.property_id AS "propertyId", p.name AS "propertyName", a.building_role AS "buildingRole", a.is_primary AS "isPrimary"
         FROM membership_building_assignments a
         JOIN properties p ON p.account_id = a.account_id AND p.id = a.property_id
         WHERE a.account_id = $1 AND a.membership_id = $2
         ORDER BY a.is_primary DESC, LOWER(p.name)`,
        [ctx.accountId, ctx.contextId],
      )
    ).rows.map((r: any) => ({
      propertyId: r.propertyId as string,
      propertyName: r.propertyName as string,
      buildingRole: r.buildingRole as NdaruBuildingRole,
      isPrimary: Boolean(r.isPrimary),
      permissions: [...BUILDING_ROLE_PERMISSIONS[r.buildingRole as NdaruBuildingRole]],
    }));

    const primary = assignments.find((a) => a.isPrimary) ?? assignments[0] ?? null;
    return {
      isSuperAdmin: superAdmin,
      defaultPropertyId: (memberRow?.defaultPropertyId as string | null) ?? primary?.propertyId ?? null,
      primaryPropertyId: primary?.propertyId ?? null,
      assignments,
    };
  }

  async listUsers(ctx: Context) {
    return this.db.tx(async (tx) => {
      await this.requireSuperAdmin(tx, ctx);
      const accountId = ctx.accountId!;
      const members = (
        await tx.query(
          `SELECT m.id, m.user_id AS "userId", m.role_code AS "roleCode", m.is_super_admin AS "isSuperAdmin",
                  m.default_property_id AS "defaultPropertyId", m.state, m.grant_version AS version,
                  u.display_name AS "displayName", u.normalized_login AS email,
                  (a.principal_user_id = m.user_id AND m.role_code = 'landlord') AS "isPrincipal"
           FROM memberships m
           JOIN users u ON u.id = m.user_id
           JOIN landlord_accounts a ON a.id = m.account_id
           WHERE m.account_id = $1 AND m.role_code <> 'coowner'
           ORDER BY m.state = 'revoked', LOWER(u.display_name), m.id`,
          [accountId],
        )
      ).rows;

      const assignmentRows = (
        await tx.query(
          `SELECT mba.membership_id AS "membershipId", mba.property_id AS "propertyId",
                  p.name AS "propertyName", mba.building_role AS "buildingRole", mba.is_primary AS "isPrimary"
           FROM membership_building_assignments mba
           JOIN properties p ON p.account_id = mba.account_id AND p.id = mba.property_id
           WHERE mba.account_id = $1
           ORDER BY mba.is_primary DESC, LOWER(p.name)`,
          [accountId],
        )
      ).rows;
      const assignMap = new Map<string, any[]>();
      for (const a of assignmentRows) {
        const list = assignMap.get(a.membershipId) ?? [];
        list.push({
          propertyId: a.propertyId,
          propertyName: a.propertyName,
          buildingRole: a.buildingRole,
          isPrimary: Boolean(a.isPrimary),
        });
        assignMap.set(a.membershipId, list);
      }

      const invitations = (
        await tx.query(
          `SELECT i.id, i.membership_id AS "membershipId", i.state, i.expires_at AS "expiresAt",
                  i.version,
                  (SELECT d.state FROM invitation_deliveries d
                   WHERE d.account_id = i.account_id AND d.invitation_id = i.id
                   ORDER BY d.created_at DESC LIMIT 1) AS "deliveryState",
                  (SELECT d.last_error_code FROM invitation_deliveries d
                   WHERE d.account_id = i.account_id AND d.invitation_id = i.id
                   ORDER BY d.created_at DESC LIMIT 1) AS "deliveryError"
           FROM account_invitations i
           WHERE i.account_id = $1
           ORDER BY i.created_at DESC
           LIMIT 200`,
          [accountId],
        )
      ).rows;
      const latestInviteByMember = new Map<string, any>();
      for (const inv of invitations) {
        if (!latestInviteByMember.has(inv.membershipId)) {
          latestInviteByMember.set(inv.membershipId, inv);
        }
      }

      const buildings = (
        await tx.query(
          `SELECT id, name, state FROM properties WHERE account_id = $1 AND state <> 'archived' ORDER BY LOWER(name)`,
          [accountId],
        )
      ).rows;

      return {
        buildings,
        users: members.map((m: any) => {
          const isSuper = Boolean(m.isSuperAdmin) || Boolean(m.isPrincipal);
          const inv = latestInviteByMember.get(m.id) ?? null;
          return {
            id: m.id,
            userId: m.userId,
            displayName: m.displayName,
            email: m.email,
            state: m.state,
            version: Number(m.version),
            isSuperAdmin: isSuper,
            defaultPropertyId: m.defaultPropertyId ?? null,
            assignments: assignMap.get(m.id) ?? [],
            invitation: inv
              ? {
                  id: inv.id,
                  state:
                    inv.state === 'pending' && new Date(inv.expiresAt).getTime() <= Date.now()
                      ? 'expired'
                      : inv.state,
                  expiresAt: inv.expiresAt,
                  version: Number(inv.version),
                  deliveryState: inv.deliveryState ?? 'queued',
                  deliveryError: inv.deliveryError ?? null,
                }
              : null,
          };
        }),
      };
    }, ctx.accountId);
  }

  async createUser(ctx: Context, input: NdaruUserCreate, key: string, requestId: string) {
    const accountId = ctx.accountId!;
    return this.commands.run(
      ctx,
      requestId,
      'ndaru.users.create',
      key,
      input,
      async (tx) => {
        await this.requireSuperAdmin(tx, ctx);
        const propIds = [
          ...input.assignments.map((a) => a.propertyId),
          ...(input.defaultPropertyId ? [input.defaultPropertyId] : []),
        ];
        await this.verifyAccountProperties(tx, accountId, propIds);
      },
      async (tx) => {
        // Find or create user identity
        let userRow = (
          await tx.query(`SELECT id, display_name FROM users WHERE normalized_login = $1 FOR UPDATE`, [
            input.email,
          ])
        ).rows[0];
        if (!userRow) {
          const userId = randomUUID();
          const placeholderHash = await passwordHash(randomBytes(24).toString('base64url'));
          await tx.query(
            `INSERT INTO users(id, normalized_login, password_hash, display_name, credential_state)
             VALUES($1, $2, $3, $4, 'invited')`,
            [userId, input.email, placeholderHash, input.displayName],
          );
          userRow = { id: userId, display_name: input.displayName };
        }

        const primary = input.assignments.find((a) => a.isPrimary);
        const defaultProp = input.isSuperAdmin
          ? (input.defaultPropertyId ?? null)
          : (primary?.propertyId ?? null);
        const roleCode =
          !input.isSuperAdmin && primary?.buildingRole === 'accountant' ? 'accountant' : 'assistant';

        const existingMem = (
          await tx.query(
            `SELECT id, state, role_code FROM memberships WHERE account_id = $1 AND user_id = $2 FOR UPDATE`,
            [accountId, userRow.id],
          )
        ).rows[0];
        if (existingMem && existingMem.state === 'active') {
          throw conflict('This email already belongs to an active Ndaru Rentals user.');
        }

        let membershipId: string;
        if (existingMem) {
          membershipId = existingMem.id;
          await tx.query(
            `UPDATE memberships
             SET role_code = $3, is_super_admin = $4, default_property_id = $5,
                 state = 'invited', grant_version = grant_version + 1, revoked_at = NULL
             WHERE account_id = $1 AND id = $2`,
            [accountId, membershipId, roleCode, input.isSuperAdmin, defaultProp],
          );
        } else {
          membershipId = randomUUID();
          await tx.query(
            `INSERT INTO memberships(id, account_id, user_id, role_code, is_super_admin, default_property_id, state)
             VALUES($1, $2, $3, $4, $5, $6, 'invited')`,
            [membershipId, accountId, userRow.id, roleCode, input.isSuperAdmin, defaultProp],
          );
        }

        await this.syncGrantsForMembership(
          tx,
          accountId,
          membershipId,
          input.isSuperAdmin,
          input.assignments,
        );

        // Supersede any old pending invitations for this membership
        await tx.query(
          `UPDATE account_invitations
           SET state = 'revoked', revoked_at = ${nowSql(tx)}, version = version + 1
           WHERE account_id = $1 AND membership_id = $2 AND state = 'pending'`,
          [accountId, membershipId],
        );

        // Queue new invitation through existing invitation delivery pipeline
        const invitationId = randomUUID();
        const rawToken = randomBytes(32).toString('base64url');
        const expiresAt = new Date(Date.now() + this.config.INVITATION_TTL_HOURS * 3_600_000);
        const grantSummary = input.isSuperAdmin
          ? SUPER_ADMIN_PERMISSIONS.map((permission) => ({ permission, resourceId: null }))
          : input.assignments.flatMap((a) =>
              BUILDING_ROLE_PERMISSIONS[a.buildingRole].map((permission) => ({
                permission,
                resourceId: a.propertyId,
              })),
            );

        await tx.query(
          `INSERT INTO account_invitations(
             id, account_id, membership_id, to_user_id, role_code,
             email_ciphertext, recipient_lookup, token_hash, grants, expires_at, invited_by
           ) VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            invitationId,
            accountId,
            membershipId,
            userRow.id,
            roleCode,
            encrypt(input.email, this.config),
            tokenHash('recipient:' + input.email, this.config),
            tokenHash('invitation:' + rawToken, this.config),
            JSON.stringify(grantSummary),
            expiresAt,
            ctx.userId,
          ],
        );

        await tx.query(
          `INSERT INTO invitation_deliveries(account_id, invitation_id, encrypted_payload, transport_code)
           VALUES($1, $2, $3, $4)`,
          [
            accountId,
            invitationId,
            encrypt(JSON.stringify({ email: input.email, token: rawToken, invitationId }), this.config),
            this.config.INVITATION_TRANSPORT,
          ],
        );

        return {
          data: {
            id: membershipId,
            invitationId,
            email: input.email,
            displayName: input.displayName,
            isSuperAdmin: input.isSuperAdmin,
            defaultPropertyId: defaultProp,
            assignments: input.assignments,
            state: 'invited',
            deliveryState: 'queued',
            ...(this.config.INVITATION_TRANSPORT === 'dev-spool' ? { setupUrl: this.config.WEB_ORIGIN + '/invitation#token=' + rawToken, testToken: rawToken } : {}),
          },
          action: 'ndaru.user.invited',
          targetType: 'membership',
          targetId: membershipId,
          reason: input.reason,
          safeChange: {
            isSuperAdmin: input.isSuperAdmin,
            assignmentCount: input.assignments.length,
            defaultPropertyId: defaultProp,
          },
        };
      },
      201,
    );
  }

  async updateUserAccess(
    ctx: Context,
    membershipId: string,
    input: NdaruUserAccess,
    version: number,
    key: string,
    requestId: string,
  ) {
    const accountId = ctx.accountId!;
    return this.commands.run(
      ctx,
      requestId,
      'ndaru.users.access:' + membershipId,
      key,
      { input, version },
      async (tx) => {
        await this.requireSuperAdmin(tx, ctx);
        const propIds = [
          ...input.assignments.map((a) => a.propertyId),
          ...(input.defaultPropertyId ? [input.defaultPropertyId] : []),
        ];
        await this.verifyAccountProperties(tx, accountId, propIds);
      },
      async (tx) => {
        const member = (
          await tx.query(
            `SELECT m.id, m.user_id, m.role_code, m.is_super_admin, m.state, m.grant_version,
                    (a.principal_user_id = m.user_id AND m.role_code = 'landlord') AS is_principal
             FROM memberships m
             JOIN landlord_accounts a ON a.id = m.account_id
             WHERE m.account_id = $1 AND m.id = $2 FOR UPDATE`,
            [accountId, membershipId],
          )
        ).rows[0];
        if (!member) throw missing();
        if (member.state === 'revoked') throw conflict('Revoked users must be re-invited before editing access.');
        if (Number(member.grant_version) !== version) {
          throw conflict('User access changed since you loaded it. Refresh and try again.');
        }

        const wasSuper = Boolean(member.is_super_admin) || Boolean(member.is_principal);
        if (wasSuper && !input.isSuperAdmin) {
          const otherSupers = (
            await tx.query(
              `SELECT COUNT(*) AS n
               FROM memberships m
               JOIN landlord_accounts a ON a.id = m.account_id
               WHERE m.account_id = $1 AND m.id <> $2 AND m.state = 'active'
                 AND (m.is_super_admin = TRUE OR (m.role_code = 'landlord' AND a.principal_user_id = m.user_id))`,
              [accountId, membershipId],
            )
          ).rows[0];
          if (Number(otherSupers?.n ?? 0) < 1) {
            throw conflict('Cannot demote the last active Super Admin.');
          }
          if (Boolean(member.is_principal)) {
            throw conflict('Cannot demote the bound organization principal without transferring principal ownership first.');
          }
        }

        const primary = input.assignments.find((a) => a.isPrimary);
        const defaultProp = input.isSuperAdmin
          ? (input.defaultPropertyId ?? null)
          : (primary?.propertyId ?? null);
        const nextRoleCode =
          member.role_code === 'landlord'
            ? 'landlord'
            : !input.isSuperAdmin && primary?.buildingRole === 'accountant'
              ? 'accountant'
              : 'assistant';

        await tx.query(
          `UPDATE memberships
           SET role_code = $3, is_super_admin = $4, default_property_id = $5, grant_version = grant_version + 1
           WHERE account_id = $1 AND id = $2`,
          [accountId, membershipId, nextRoleCode, input.isSuperAdmin, defaultProp],
        );

        await this.syncGrantsForMembership(
          tx,
          accountId,
          membershipId,
          input.isSuperAdmin,
          input.assignments,
        );

        return {
          data: {
            id: membershipId,
            version: version + 1,
            isSuperAdmin: input.isSuperAdmin,
            defaultPropertyId: defaultProp,
            assignments: input.assignments,
          },
          action: 'ndaru.user.access_updated',
          targetType: 'membership',
          targetId: membershipId,
          reason: input.reason,
          safeChange: {
            previousSuperAdmin: wasSuper,
            nextSuperAdmin: input.isSuperAdmin,
            assignmentCount: input.assignments.length,
            defaultPropertyId: defaultProp,
          },
        };
      },
    );
  }

  async deactivateUser(
    ctx: Context,
    membershipId: string,
    input: NdaruUserDeactivate,
    version: number,
    key: string,
    requestId: string,
  ) {
    const accountId = ctx.accountId!;
    return this.commands.run(
      ctx,
      requestId,
      'ndaru.users.deactivate:' + membershipId,
      key,
      { input, version },
      async (tx) => {
        await this.requireSuperAdmin(tx, ctx);
      },
      async (tx) => {
        const member = (
          await tx.query(
            `SELECT m.id, m.user_id, m.role_code, m.is_super_admin, m.state, m.grant_version,
                    (a.principal_user_id = m.user_id AND m.role_code = 'landlord') AS is_principal
             FROM memberships m
             JOIN landlord_accounts a ON a.id = m.account_id
             WHERE m.account_id = $1 AND m.id = $2 FOR UPDATE`,
            [accountId, membershipId],
          )
        ).rows[0];
        if (!member) throw missing();
        if (member.state === 'revoked') throw conflict('User is already deactivated.');
        if (Number(member.grant_version) !== version) {
          throw conflict('User changed since you loaded it. Refresh and try again.');
        }

        const isSuper = Boolean(member.is_super_admin) || Boolean(member.is_principal);
        if (isSuper) {
          const otherSupers = (
            await tx.query(
              `SELECT COUNT(*) AS n
               FROM memberships m
               JOIN landlord_accounts a ON a.id = m.account_id
               WHERE m.account_id = $1 AND m.id <> $2 AND m.state = 'active'
                 AND (m.is_super_admin = TRUE OR (m.role_code = 'landlord' AND a.principal_user_id = m.user_id))`,
              [accountId, membershipId],
            )
          ).rows[0];
          if (Number(otherSupers?.n ?? 0) < 1) {
            throw conflict('Cannot deactivate the last active Super Admin.');
          }
          if (Boolean(member.is_principal)) {
            throw conflict('Cannot deactivate the bound organization principal.');
          }
        }

        await tx.query(
          `UPDATE memberships
           SET state = 'revoked', revoked_at = ${nowSql(tx)}, grant_version = grant_version + 1
           WHERE account_id = $1 AND id = $2`,
          [accountId, membershipId],
        );
        await tx.query(
          `UPDATE account_invitations
           SET state = 'revoked', revoked_at = ${nowSql(tx)}, version = version + 1
           WHERE account_id = $1 AND membership_id = $2 AND state = 'pending'`,
          [accountId, membershipId],
        );
        await tx.query(
          `DELETE FROM membership_building_assignments WHERE account_id = $1 AND membership_id = $2`,
          [accountId, membershipId],
        );
        await tx.query(
          `DELETE FROM membership_grants WHERE account_id = $1 AND membership_id = $2`,
          [accountId, membershipId],
        );
        await tx.query(
          `UPDATE users SET auth_version = auth_version + 1 WHERE id = $1`,
          [member.user_id],
        );

        return {
          data: { id: membershipId, state: 'revoked', version: version + 1 },
          action: 'ndaru.user.deactivated',
          targetType: 'membership',
          targetId: membershipId,
          reason: input.reason,
          safeChange: { previousState: member.state, nextState: 'revoked' },
        };
      },
    );
  }
}
