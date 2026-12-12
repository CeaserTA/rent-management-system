import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { SqlClient } from './sql.js';
import {requirePlanWrite} from './plan-features.js';
import type { z } from 'zod';
import type { DatabaseAdapter } from './database.js';
import { Commands } from './commands.js';
import { Policy } from './policy.js';
import type { Context, AuthService } from './auth.js';
import type { AccountsService } from './accounts.js';
import type { Config } from './config.js';
import { bad, denied, missing, unauthorized, conflict, dependency, Problem } from './errors.js';
import { opaque, tokenHash, passwordHash, encrypt, decrypt } from './crypto.js';
import {
  identitySeal,
  identityOpen,
  identityDigest,
  normalizedIdentifier,
} from './tenant-crypto.js';
import { SmtpRecovery } from './recovery.js';
import {
  tenantInput,
  contactInput,
  tenantFilter,
  identityInput,
  verificationInput,
  exceptionInput,
} from './tenant-contracts.js';
type Input = z.infer<typeof tenantInput>;
const readCodes = [
  'tenants.read',
  'tenants.manage',
  'tenants.identity',
  'tenants.verify',
  'tenants.invite',
];
const columns =
  't.id,t.full_name AS "fullName",t.phone,t.email,t.preferred_channel AS "preferredChannel",t.language,t.state,t.current_identity_id AS "currentIdentityId",t.version,t.archived_at AS "archivedAt",t.contact_person_name AS "contactPersonName",t.contact_person_phone AS "contactPersonPhone",t.contact_person_email AS "contactPersonEmail"';
export class TenantsService {
  readonly policy = new Policy();
  constructor(
    readonly c: Config,
    readonly accounts: AccountsService,
    readonly auth: AuthService,
  ) {}
  get db(): DatabaseAdapter {
    if (!this.accounts.database) throw dependency('Tenant administration is not configured.');
    return this.accounts.database;
  }
  get commands() {
    return new Commands(this.db);
  }
  async actor(tx: SqlClient, ctx: Context) {
    if (
      !(
        await tx.query(
          "SELECT u.id FROM users u JOIN session_families f ON f.user_id=u.id WHERE u.id=$1 AND u.status='active' AND u.credential_state='ready' AND u.auth_version=$2 AND f.id=$3 AND f.revoked_at IS NULL AND f.expires_at>now() FOR SHARE OF u,f",
          [ctx.userId, ctx.authVersion, ctx.familyId],
        )
      ).rowCount
    )
      throw unauthorized();
  }
  async scope(tx: SqlClient, ctx: Context, write = false) {
    if (!ctx.accountId) throw denied();
    const a = (
      await tx.query(
        "SELECT * FROM landlord_accounts WHERE id=$1 AND state='active' " +
          (write ? 'FOR UPDATE' : 'FOR SHARE'),
        [ctx.accountId],
      )
    ).rows[0];
    if (!a) throw missing();
    await this.actor(tx, ctx);
    await this.policy.principal(tx, ctx);
    return a;
  }
  async principal(tx: SqlClient, ctx: Context) {
    if (ctx.contextType === 'membership' && ctx.isSuperAdmin) return true;
    const a = (
      await tx.query('SELECT principal_user_id FROM landlord_accounts WHERE id=$1', [ctx.accountId])
    ).rows[0];
    return (
      ctx.contextType === 'membership' &&
      ctx.role === 'landlord' &&
      a?.principal_user_id === ctx.userId
    );
  }
  async can(tx: SqlClient, ctx: Context, codes: string[], id?: string) {
    if (ctx.contextType !== 'membership' || ctx.role === 'coowner') return false;
    if (await this.principal(tx, ctx)) return true;
    if (!id) {
      return Boolean(
        (
          await tx.query(
            'SELECT 1 FROM membership_grants WHERE account_id=$1 AND membership_id=$2 AND permission_code=ANY($3::text[]) LIMIT 1',
            [ctx.accountId, ctx.contextId, codes],
          )
        ).rowCount,
      );
    }
    return Boolean(
      (
        await tx.query(
          `SELECT 1 FROM membership_grants g
           WHERE g.account_id=$1 AND g.membership_id=$2 AND g.permission_code=ANY($3::text[])
             AND (
               g.resource_id IS NULL
               OR g.resource_id=$4::uuid
               OR EXISTS (
                 SELECT 1 FROM leases l
                 WHERE l.account_id=g.account_id AND l.tenant_id=$4::uuid AND l.property_id=g.resource_id
               )
               OR NOT EXISTS (
                 SELECT 1 FROM leases l
                 WHERE l.account_id=g.account_id AND l.tenant_id=$4::uuid
               )
             )
           LIMIT 1`,
          [ctx.accountId, ctx.contextId, codes, id],
        )
      ).rowCount,
    );
  }
  async allow(tx: SqlClient, ctx: Context, codes: string[], id?: string) {
    if (!(await this.can(tx, ctx, codes, id))) throw denied();
  }
  version(actual: number, expected: number) {
    if (actual !== expected)
      throw new Problem(
        412,
        'STALE_VERSION',
        'Reload the tenant record before making this change.',
      );
  }
  async row(tx: SqlClient, ctx: Context, id: string, write = false) {
    const r = (
      await tx.query(
        'SELECT ' +
          columns +
          ' FROM tenants t WHERE t.account_id=$1 AND t.id=$2 ' +
          (write ? 'FOR UPDATE OF t' : ''),
        [ctx.accountId, id],
      )
    ).rows[0];
    if (!r) throw missing();
    return r;
  }
  mutable(row: { archivedAt: unknown }) {
    if (row.archivedAt) throw conflict('Archived tenant records cannot be changed.');
  }
  async checked<T>(p: Promise<T>): Promise<T> {
    try {
      return await p;
    } catch (e) {
      if (e instanceof Problem) throw e;
      const code = (e as { code?: string }).code;
      if (code === '23505')
        throw conflict('A matching record already exists in this landlord account.');
      if (code === '23514' || code === '23503')
        throw conflict(
          'The change conflicts with protected tenant identity, account or file history.',
        );
      if (code === '40P01' || code === '40001')
        throw conflict('A concurrent change was detected. Refresh and retry.');
      throw e;
    }
  }
  async summary(tx: SqlClient, ctx: Context, row: any) {
    const document = row.currentIdentityId
      ? (
          await tx.query(
            'SELECT id,document_type AS "documentType",issuing_country AS "issuingCountry",key_version AS "keyVersion",created_at AS "recordedAt" FROM tenant_identity_documents WHERE account_id=$1 AND tenant_id=$2 AND id=$3',
            [ctx.accountId, row.id, row.currentIdentityId],
          )
        ).rows[0]
      : null;
    const verification = document
      ? (
          await tx.query(
            'SELECT v.id,v.result,v.verified_at AS "verifiedAt",v.verified_by AS "verifiedBy",u.display_name AS "verifiedByName" FROM identity_verifications v JOIN users u ON u.id=v.verified_by WHERE v.account_id=$1 AND v.tenant_id=$2 AND v.identity_document_id=$3 ORDER BY v.sequence DESC LIMIT 1',
            [ctx.accountId, row.id, document.id],
          )
        ).rows[0]
      : null;
    const ready = !row.archivedAt && row.state !== 'blacklisted';
    return {
      ...row,
      identity: document,
      verification: verification ?? {
        result: 'pending',
        verifiedAt: null,
        verifiedBy: null,
        verifiedByName: null,
      },
      activationReady: ready,
    };
  }
  async flags(tx: SqlClient, ctx: Context, id: string) {
    return {
      manage: await this.can(tx, ctx, ['tenants.manage'], id),
      identity: await this.can(tx, ctx, ['tenants.identity'], id),
      verify: await this.can(tx, ctx, ['tenants.verify'], id),
      invite: await this.can(tx, ctx, ['tenants.invite'], id),
      exception: await this.principal(tx, ctx),
    };
  }
  async capabilities(ctx: Context) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      if (ctx.contextType !== 'membership') throw denied();
      const any = (
        await tx.query(
          'SELECT 1 FROM membership_grants WHERE account_id=$1 AND membership_id=$2 AND permission_code=ANY($3::text[]) LIMIT 1',
          [ctx.accountId, ctx.contextId, readCodes],
        )
      ).rowCount;
      return {
        readTenants: ctx.role !== 'coowner' && ((await this.principal(tx, ctx)) || Boolean(any)),
        createTenant: await this.can(tx, ctx, ['tenants.manage']),
        captureIdentifiers: await this.can(tx, ctx, ['tenants.identity']),
      };
    }, ctx.accountId);
  }
  async list(ctx: Context, f: z.infer<typeof tenantFilter>) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      if (ctx.contextType !== 'membership' || ctx.role === 'coowner') throw denied();
      const principal = await this.principal(tx, ctx);
      const all = principal || Boolean(
        (
          await tx.query(
            'SELECT 1 FROM membership_grants WHERE account_id=$1 AND membership_id=$2 AND permission_code=ANY($3::text[]) AND resource_id IS NULL LIMIT 1',
            [ctx.accountId, ctx.contextId, readCodes],
          )
        ).rowCount,
      );
      const rows = (
        await tx.query(
          'SELECT ' +
            columns +
            " FROM tenants t WHERE t.account_id=$1 AND ($2::uuid IS NULL OR t.id>$2::uuid) AND ($3::boolean OR t.archived_at IS NULL) AND ($4::text IS NULL OR t.state=$4) AND ($5::text IS NULL OR position(lower($5) in lower(t.full_name||' '||coalesce(t.phone,'')||' '||coalesce(t.email,'')||' '||coalesce(t.contact_person_name,'')))>0) AND ($6::boolean OR EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=t.account_id AND g.membership_id=$7 AND g.permission_code=ANY($8::text[]) AND (g.resource_id IS NULL OR g.resource_id=t.id OR EXISTS(SELECT 1 FROM leases l WHERE l.account_id=t.account_id AND l.tenant_id=t.id AND l.property_id=g.resource_id) OR NOT EXISTS(SELECT 1 FROM leases l WHERE l.account_id=t.account_id AND l.tenant_id=t.id)))) ORDER BY t.id LIMIT 100",
          [
            ctx.accountId,
            f.after ?? null,
            f.includeArchived === 'true',
            f.state ?? null,
            f.search ?? null,
            all,
            ctx.contextId,
            readCodes,
          ],
        )
      ).rows;

      if (!rows.length) {
        return { items: [], nextAfter: null };
      }

      const tenantIds = rows.map((r: any) => r.id as string);
      const canReadAllLeases =
        principal ||
        (await this.can(tx, ctx, ['leases.read', 'leases.manage', 'properties.read', 'properties.manage']));
      const canReadAllBalances =
        principal ||
        (await this.can(tx, ctx, ['invoices.read', 'invoices.manage', 'payments.read', 'payments.record']));
      const canManageAll = principal || (await this.can(tx, ctx, ['tenants.manage']));
      const canInviteAll = principal || (await this.can(tx, ctx, ['tenants.invite']));
      const canRecordPayAll = principal || (await this.can(tx, ctx, ['payments.record']));
      const canAssignAll = principal || (await this.can(tx, ctx, ['leases.manage']));

      // Scoped active leases (current Building & Room)
      const leaseRows = (
        await tx.query(
          `SELECT l.tenant_id AS "tenantId", l.id AS "leaseId", l.property_id AS "propertyId",
                  p.name AS "propertyName", l.unit_id AS "unitId", u.name AS "unitName", l.currency
           FROM leases l
           JOIN properties p ON p.account_id=l.account_id AND p.id=l.property_id
           JOIN units u ON u.account_id=l.account_id AND u.id=l.unit_id
           WHERE l.account_id=$1
             AND l.tenant_id=ANY($2::uuid[])
             AND l.state='active'
             AND ($3::boolean OR EXISTS(
               SELECT 1 FROM membership_grants g
               WHERE g.account_id=l.account_id AND g.membership_id=$4
                 AND g.permission_code IN('leases.read','leases.manage','properties.read','properties.manage')
                 AND (g.resource_id IS NULL OR g.resource_id=l.property_id)
             ))
           ORDER BY l.start_on DESC, l.id DESC`,
          [ctx.accountId, tenantIds, canReadAllLeases, ctx.contextId],
        )
      ).rows;
      const leaseByTenant = new Map<string, any>();
      for (const lr of leaseRows) {
        if (!leaseByTenant.has(lr.tenantId)) leaseByTenant.set(lr.tenantId, lr);
      }

      // Scoped unpaid balances grouped by currency
      const balRows = (
        await tx.query(
          `SELECT i.tenant_id AS "tenantId", i.currency, SUM(v.balance) AS "amountDue"
           FROM rent_invoices i
           JOIN invoice_balance_projection v ON v.account_id=i.account_id AND v.invoice_id=i.id
           WHERE i.account_id=$1
             AND i.tenant_id=ANY($2::uuid[])
             AND i.document_state='issued'
             AND v.balance > 0
             AND ($3::boolean OR EXISTS(
               SELECT 1 FROM membership_grants g
               WHERE g.account_id=i.account_id AND g.membership_id=$4
                 AND g.permission_code IN('invoices.read','invoices.manage','payments.read','payments.record')
                 AND (g.resource_id IS NULL OR g.resource_id=i.property_id)
             ))
           GROUP BY i.tenant_id, i.currency
           ORDER BY i.currency`,
          [ctx.accountId, tenantIds, canReadAllBalances, ctx.contextId],
        )
      ).rows;
      const balancesByTenant = new Map<string, Array<{ currency: string; amountDue: string }>>();
      for (const br of balRows) {
        const list = balancesByTenant.get(br.tenantId) ?? [];
        list.push({ currency: br.currency, amountDue: String(br.amountDue ?? '0') });
        balancesByTenant.set(br.tenantId, list);
      }

      // Scoped tenant-level grants (manage / invite)
      const grantRows =
        principal || (canManageAll && canInviteAll)
          ? []
          : (
              await tx.query(
                `SELECT resource_id AS "resourceId", permission_code AS "permissionCode"
                 FROM membership_grants
                 WHERE account_id=$1 AND membership_id=$2
                   AND permission_code IN('tenants.manage','tenants.invite')
                   AND (resource_id IS NULL OR resource_id=ANY($3::uuid[]))`,
                [ctx.accountId, ctx.contextId, tenantIds],
              )
            ).rows;
      const manageSet = new Set<string>();
      const inviteSet = new Set<string>();
      for (const g of grantRows) {
        if (g.permissionCode === 'tenants.manage' && g.resourceId) manageSet.add(g.resourceId);
        if (g.permissionCode === 'tenants.invite' && g.resourceId) inviteSet.add(g.resourceId);
      }

      // Scoped portal links & pending invitations
      const linkRows = (
        await tx.query(
          `SELECT tenant_id AS "tenantId", id, state, grant_version AS version
           FROM tenant_links
           WHERE account_id=$1 AND tenant_id=ANY($2::uuid[])`,
          [ctx.accountId, tenantIds],
        )
      ).rows;
      const invRows = (
        await tx.query(
          `SELECT tenant_id AS "tenantId", id, state, expires_at AS "expiresAt"
           FROM tenant_portal_invitations
           WHERE account_id=$1 AND tenant_id=ANY($2::uuid[])
             AND state='pending'`,
          [ctx.accountId, tenantIds],
        )
      ).rows;

      const activeLinkByTenant = new Map<string, { id: string; version: number }>();
      const revokedLinkTenants = new Set<string>();
      for (const l of linkRows) {
        if (l.state === 'active') activeLinkByTenant.set(l.tenantId, { id: l.id, version: Number(l.version) });
        else if (l.state === 'revoked') revokedLinkTenants.add(l.tenantId);
      }
      const pendingInviteTenants = new Set<string>();
      const nowMs = Date.now();
      for (const inv of invRows) {
        if (new Date(inv.expiresAt).getTime() > nowMs) pendingInviteTenants.add(inv.tenantId);
      }

      const items = rows.map((r: any) => {
        const activeLease = leaseByTenant.get(r.id) ?? null;
        const canInvite = canInviteAll || inviteSet.has(r.id);
        const activeLink = activeLinkByTenant.get(r.id) ?? null;
        let portalStatus: 'active' | 'invited' | 'revoked' | 'not_invited' | null = null;
        if (canInvite) {
          if (activeLink) portalStatus = 'active';
          else if (pendingInviteTenants.has(r.id)) portalStatus = 'invited';
          else if (revokedLinkTenants.has(r.id)) portalStatus = 'revoked';
          else portalStatus = 'not_invited';
        }
        return {
          ...r,
          contactPersonName: r.contactPersonName ?? null,
          contactPersonPhone: r.contactPersonPhone ?? null,
          contactPersonEmail: r.contactPersonEmail ?? null,
          currentLeaseId: activeLease?.leaseId ?? null,
          currentPropertyId: activeLease?.propertyId ?? null,
          currentPropertyName: activeLease?.propertyName ?? null,
          currentUnitId: activeLease?.unitId ?? null,
          currentUnitName: activeLease?.unitName ?? null,
          currentCurrency: activeLease?.currency ?? null,
          balances: balancesByTenant.get(r.id) ?? [],
          portalStatus,
          activePortalLinkId: canInvite ? (activeLink?.id ?? null) : null,
          activePortalLinkVersion: canInvite ? (activeLink?.version ?? null) : null,
          canManage: canManageAll || manageSet.has(r.id),
          canInvite,
          canRecordPayment: canRecordPayAll,
          canAssignLease: canAssignAll,
        };
      });

      return { items, nextAfter: rows.length === 100 ? rows.at(-1)!.id : null };
    }, ctx.accountId);
  }
  async detail(ctx: Context, id: string) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      await this.allow(tx, ctx, readCodes, id);
      const row = await this.row(tx, ctx, id);
      return { ...(await this.summary(tx, ctx, row)), permissions: await this.flags(tx, ctx, id) };
    }, ctx.accountId);
  }
  private protectedInput(input: Input) {
    const { nin, tin, ...contacts } = input;
    return { ...contacts, ...(nin === undefined ? {} : { ninDigest: identityDigest(nin, this.c, 'tenant-nin') }),
      ...(tin === undefined ? {} : { tinDigest: identityDigest(tin, this.c, 'tenant-tin') }) };
  }
  private async saveIdentifiers(tx: SqlClient, ctx: Context, id: string, input: Input) {
    if (input.nin === undefined && input.tin === undefined) return;
    await this.allow(tx, ctx, ['tenants.identity'], id);
    const previous = await this.readIdentifiers(tx, ctx, id);
    const revision = randomUUID();
    const aad = 'tenant-identifiers:' + ctx.accountId + ':' + id + ':' + revision;
    await tx.query('INSERT INTO tenant_identifier_revisions(id,account_id,tenant_id,nin_ciphertext,tin_ciphertext,created_by) VALUES($1,$2,$3,$4,$5,$6)',
      [revision, ctx.accountId, id, identitySeal(input.nin ?? previous.nin, this.c, aad + ':nin'),
       identitySeal(input.tin ?? previous.tin, this.c, aad + ':tin'), ctx.userId]);
  }
  private async readIdentifiers(tx: SqlClient, ctx: Context, id: string) {
    const row = (await tx.query('SELECT id,nin_ciphertext,tin_ciphertext FROM tenant_identifier_revisions WHERE account_id=$1 AND tenant_id=$2 ORDER BY sequence DESC LIMIT 1', [ctx.accountId,id])).rows[0];
    if (row) {
      const aad = 'tenant-identifiers:' + ctx.accountId + ':' + id + ':' + row.id;
      return { nin: identityOpen(row.nin_ciphertext, this.c, aad + ':nin'), tin: identityOpen(row.tin_ciphertext, this.c, aad + ':tin') };
    }
    const legacy = (await tx.query("SELECT d.id,d.identifier_ciphertext FROM tenants t JOIN tenant_identity_documents d ON d.account_id=t.account_id AND d.tenant_id=t.id AND d.id=t.current_identity_id WHERE t.account_id=$1 AND t.id=$2 AND d.document_type='national_id'", [ctx.accountId,id])).rows[0];
    return { nin: legacy ? identityOpen(legacy.identifier_ciphertext, this.c, 'identifier:' + ctx.accountId + ':' + id + ':' + legacy.id) : '', tin: '' };
  }
  async identifiers(ctx: Context, id: string, requestId: string) {
    return this.db.tx(async tx => {
      await this.scope(tx, ctx);
      await this.allow(tx, ctx, ['tenants.identity'], id);
      await this.row(tx, ctx, id);
      const data = await this.readIdentifiers(tx, ctx, id);
      await tx.query("INSERT INTO audit_events(account_id,actor_user_id,action_code,target_type,target_id,request_id,safe_change) VALUES($1,$2,'tenant.identifiers_revealed','tenant',$3,$4,'{}')", [ctx.accountId,ctx.userId,id,requestId]);
      return data;
    }, ctx.accountId);
  }
  async create(ctx: Context, input: Input, key: string, requestId: string) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'tenants.create',
        key,
        this.protectedInput(input),
        async (tx) => {
          await this.scope(tx, ctx, true);
          await this.allow(tx, ctx, ['tenants.manage']);
        },
        async (tx) => {
          const id = randomUUID();
          await tx.query(
            "INSERT INTO protected_resources(account_id,id,parent_kind,display_name,access_class) VALUES($1,$2,'tenant',$3,'staff')",
            [ctx.accountId, id, input.fullName],
          );
          await tx.query(
            'INSERT INTO tenants(id,account_id,resource_id,full_name,phone,email,preferred_channel,language,contact_person_name,contact_person_phone,contact_person_email) VALUES($1,$2,$1,$3,$4,$5,$6,$7,$8,$9,$10)',
            [
              id,
              ctx.accountId,
              input.fullName,
              input.phone || null,
              input.email || null,
              input.preferredChannel,
              input.language,
              input.contactPersonName ?? null,
              input.contactPersonPhone ?? null,
              input.contactPersonEmail ?? null,
            ],
          );
          await this.saveIdentifiers(tx, ctx, id, input);
          return {
            data: await this.row(tx, ctx, id),
            action: 'tenant.created',
            targetType: 'tenant',
            targetId: id,
            safeChange: { fields: Object.keys(input) },
          };
        },
        201,
      ),
    );
  }
  async edit(
    ctx: Context,
    id: string,
    input: Input,
    version: number,
    key: string,
    requestId: string,
  ) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'tenants.edit:' + id,
        key,
        { input: this.protectedInput(input), version },
        async (tx) => {
          await this.scope(tx, ctx, true);
          await this.allow(tx, ctx, ['tenants.manage'], id);
        },
        async (tx) => {
          const row = await this.row(tx, ctx, id, true);
          this.mutable(row);
          this.version(row.version, version);
          const nextContactName =
            input.contactPersonName === undefined
              ? (row.contactPersonName ?? null)
              : input.contactPersonName;
          const nextContactPhone =
            input.contactPersonPhone === undefined
              ? (row.contactPersonPhone ?? null)
              : input.contactPersonPhone;
          const nextContactEmail =
            input.contactPersonEmail === undefined
              ? (row.contactPersonEmail ?? null)
              : input.contactPersonEmail;
          await tx.query(
            'UPDATE tenants SET full_name=$3,phone=$4,email=$5,preferred_channel=$6,language=$7,contact_person_name=$8,contact_person_phone=$9,contact_person_email=$10,version=version+1,updated_at=now() WHERE account_id=$1 AND id=$2',
            [
              ctx.accountId,
              id,
              input.fullName,
              input.phone || null,
              input.email || null,
              input.preferredChannel,
              input.language,
              nextContactName,
              nextContactPhone,
              nextContactEmail,
            ],
          );
          await tx.query(
            'UPDATE protected_resources SET display_name=$3,version=version+1 WHERE account_id=$1 AND id=$2',
            [ctx.accountId, id, input.fullName],
          );
          await this.saveIdentifiers(tx, ctx, id, input);
          return {
            data: await this.row(tx, ctx, id),
            action: 'tenant.updated',
            targetType: 'tenant',
            targetId: id,
            safeChange: { fields: Object.keys(input), previousVersion: version },
          };
        },
      ),
    );
  }
  async state(
    ctx: Context,
    id: string,
    state: string,
    reason: string,
    archive: boolean,
    version: number,
    key: string,
    requestId: string,
  ) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'tenants.' + (archive ? 'archive' : 'state') + ':' + id,
        key,
        {
          state,
          reasonDigest: identityDigest(reason, this.c, 'tenant-state:' + ctx.accountId + ':' + id),
          version,
        },
        async (tx) => {
          await this.scope(tx, ctx, true);
          await this.allow(tx, ctx, ['tenants.manage'], id);
        },
        async (tx) => {
          const row = await this.row(tx, ctx, id, true);
          this.mutable(row);
          this.version(row.version, version);
          if (archive)
            await tx.query(
              'UPDATE tenants SET archived_at=now(),version=version+1,updated_at=now() WHERE account_id=$1 AND id=$2',
              [ctx.accountId, id],
            );
          else
            await tx.query(
              'UPDATE tenants SET state=$3,version=version+1,updated_at=now() WHERE account_id=$1 AND id=$2',
              [ctx.accountId, id, state],
            );
          return {
            data: await this.row(tx, ctx, id),
            action: archive ? 'tenant.archived' : 'tenant.state_changed',
            targetType: 'tenant',
            targetId: id,
            safeChange: { state: archive ? 'archived' : state, previousVersion: version },
          };
        },
      ),
    );
  }
  async identity(
    ctx: Context,
    id: string,
    input: z.infer<typeof identityInput>,
    version: number,
    key: string,
    requestId: string,
  ) {
    const normalized = normalizedIdentifier(input.identifier),
      blind = identityDigest(
        normalized,
        this.c,
        'identifier:' + ctx.accountId + ':' + input.documentType + ':' + input.issuingCountry,
      );
    const safe = {
      documentType: input.documentType,
      issuingCountry: input.issuingCountry,
      blind,
      version,
      reasonDigest: identityDigest(
        input.reason,
        this.c,
        'identity-reason:' + ctx.accountId + ':' + id,
      ),
    };
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'tenants.identity:' + id,
        key,
        safe,
        async (tx) => {
          await this.scope(tx, ctx, true);
          await this.allow(tx, ctx, ['tenants.identity'], id);
        },
        async (tx) => {
          const row = await this.row(tx, ctx, id, true);
          this.mutable(row);
          this.version(row.version, version);
          const old = (
            await tx.query(
              'SELECT id,tenant_id FROM tenant_identity_documents WHERE account_id=$1 AND document_type=$2 AND issuing_country=$3 AND blind_index=$4',
              [ctx.accountId, input.documentType, input.issuingCountry, blind],
            )
          ).rows[0];
          if (old && old.tenant_id !== id)
            throw conflict('This identifier is already recorded in this landlord account.');
          const doc = old?.id ?? randomUUID();
          if (!old)
            await tx.query(
              'INSERT INTO tenant_identity_documents(id,account_id,tenant_id,document_type,issuing_country,identifier_ciphertext,blind_index,key_version,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,1,$8)',
              [
                doc,
                ctx.accountId,
                id,
                input.documentType,
                input.issuingCountry,
                identitySeal(
                  normalized,
                  this.c,
                  'identifier:' + ctx.accountId + ':' + id + ':' + doc,
                ),
                blind,
                ctx.userId,
              ],
            );
          await tx.query(
            'UPDATE tenants SET current_identity_id=$3,version=version+1,updated_at=now() WHERE account_id=$1 AND id=$2',
            [ctx.accountId, id, doc],
          );
          return {
            data: { id: doc, tenantVersion: version + 1 },
            action: 'tenant.identity_recorded',
            targetType: 'tenant',
            targetId: id,
            safeChange: {
              documentId: doc,
              documentType: input.documentType,
              issuingCountry: input.issuingCountry,
            },
          };
        },
        201,
      ),
    );
  }
  async identityHistory(ctx: Context, id: string) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      await this.allow(tx, ctx, ['tenants.identity', 'tenants.verify'], id);
      await this.row(tx, ctx, id);
      const documents = (
        await tx.query(
          'SELECT id,document_type AS "documentType",issuing_country AS "issuingCountry",created_at AS "recordedAt" FROM tenant_identity_documents WHERE account_id=$1 AND tenant_id=$2 ORDER BY created_at,id',
          [ctx.accountId, id],
        )
      ).rows;
      const verifications = (
        await tx.query(
          'SELECT id,identity_document_id AS "documentId",result,verified_by AS "verifiedBy",verified_at AS "verifiedAt",notes_ciphertext FROM identity_verifications WHERE account_id=$1 AND tenant_id=$2 ORDER BY sequence DESC',
          [ctx.accountId, id],
        )
      ).rows;
      const exceptions = (
        await tx.query(
          'SELECT id,authorized_by AS "authorizedBy",authorized_at AS "authorizedAt",expires_at AS "expiresAt",revoked_at AS "revokedAt",reason_ciphertext,revoke_reason_ciphertext,version,CASE WHEN revoked_at IS NOT NULL THEN \'revoked\' WHEN expires_at<=now() THEN \'expired\' ELSE \'active\' END AS state FROM identity_exceptions WHERE account_id=$1 AND tenant_id=$2 ORDER BY authorized_at DESC,id',
          [ctx.accountId, id],
        )
      ).rows;
      const sensitive = await this.can(tx, ctx, ['tenants.identity'], id),
        principal = await this.principal(tx, ctx);
      for (const v of verifications) {
        if (sensitive && v.notes_ciphertext)
          v.notes = identityOpen(
            v.notes_ciphertext,
            this.c,
            'verification:' + ctx.accountId + ':' + id + ':' + v.id,
          );
        delete v.notes_ciphertext;
      }
      for (const e of exceptions) {
        if (principal) {
          e.reason = identityOpen(
            e.reason_ciphertext,
            this.c,
            'exception:' + ctx.accountId + ':' + id + ':' + e.id,
          );
          if (e.revoke_reason_ciphertext)
            e.revokeReason = identityOpen(
              e.revoke_reason_ciphertext,
              this.c,
              'exception-revoke:' + ctx.accountId + ':' + id + ':' + e.id,
            );
        }
        delete e.reason_ciphertext;
        delete e.revoke_reason_ciphertext;
      }
      return { documents, verifications, exceptions };
    }, ctx.accountId);
  }
  async reveal(ctx: Context, id: string, documentId: string, requestId: string) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      await this.allow(tx, ctx, ['tenants.identity'], id);
      const doc = (
        await tx.query(
          'SELECT identifier_ciphertext FROM tenant_identity_documents WHERE account_id=$1 AND tenant_id=$2 AND id=$3',
          [ctx.accountId, id, documentId],
        )
      ).rows[0];
      if (!doc) throw missing();
      const identifier = identityOpen(
        doc.identifier_ciphertext,
        this.c,
        'identifier:' + ctx.accountId + ':' + id + ':' + documentId,
      );
      await tx.query(
        "INSERT INTO audit_events(account_id,actor_user_id,action_code,target_type,target_id,request_id,safe_change) VALUES($1,$2,'tenant.identity_revealed','tenant_identity_document',$3,$4,$5)",
        [
          ctx.accountId,
          ctx.userId,
          documentId,
          requestId,
          JSON.stringify({ tenantId: id, fields: ['identifier'] }),
        ],
      );
      return { identifier };
    }, ctx.accountId);
  }
  async verify(
    ctx: Context,
    id: string,
    input: z.infer<typeof verificationInput>,
    version: number,
    key: string,
    requestId: string,
  ) {
    const safe = {
      documentId: input.documentId,
      result: input.result,
      version,
      notesDigest: identityDigest(input.notes, this.c, 'verification:' + ctx.accountId + ':' + id),
    };
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'tenants.verify:' + id,
        key,
        safe,
        async (tx) => {
          await this.scope(tx, ctx, true);
          await this.allow(tx, ctx, ['tenants.verify'], id);
        },
        async (tx) => {
          const row = await this.row(tx, ctx, id, true);
          this.mutable(row);
          this.version(row.version, version);
          if (row.currentIdentityId !== input.documentId)
            throw conflict('Verify the current identity revision.');
          const entry = randomUUID();
          await tx.query(
            'INSERT INTO identity_verifications(id,account_id,tenant_id,identity_document_id,result,verified_by,notes_ciphertext,key_version) VALUES($1,$2,$3,$4,$5,$6,$7,1)',
            [
              entry,
              ctx.accountId,
              id,
              input.documentId,
              input.result,
              ctx.userId,
              input.notes
                ? identitySeal(
                    input.notes,
                    this.c,
                    'verification:' + ctx.accountId + ':' + id + ':' + entry,
                  )
                : null,
            ],
          );
          await tx.query(
            'UPDATE tenants SET version=version+1,updated_at=now() WHERE account_id=$1 AND id=$2',
            [ctx.accountId, id],
          );
          return {
            data: { id: entry, result: input.result, tenantVersion: version + 1 },
            action: 'tenant.identity_verified',
            targetType: 'tenant',
            targetId: id,
            safeChange: {
              documentId: input.documentId,
              result: input.result,
              verificationId: entry,
            },
          };
        },
        201,
      ),
    );
  }
  async exception(
    ctx: Context,
    id: string,
    input: z.infer<typeof exceptionInput>,
    version: number,
    key: string,
    requestId: string,
  ) {
    const safe = {
      version,
      expiresAt: input.expiresAt,
      reasonDigest: identityDigest(input.reason, this.c, 'exception:' + ctx.accountId + ':' + id),
    };
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'tenants.exception:' + id,
        key,
        safe,
        async (tx) => {
          await this.scope(tx, ctx, true);
          if (!(await this.principal(tx, ctx))) throw denied();
        },
        async (tx) => {
          const row = await this.row(tx, ctx, id, true);
          this.mutable(row);
          this.version(row.version, version);
          if (input.expiresAt && new Date(input.expiresAt).getTime() <= Date.now())
            throw bad('Exception expiry must be in the future.');
          const entry = randomUUID();
          await tx.query(
            'INSERT INTO identity_exceptions(id,account_id,tenant_id,reason_ciphertext,authorized_by,expires_at,key_version) VALUES($1,$2,$3,$4,$5,$6,1)',
            [
              entry,
              ctx.accountId,
              id,
              identitySeal(
                input.reason,
                this.c,
                'exception:' + ctx.accountId + ':' + id + ':' + entry,
              ),
              ctx.userId,
              input.expiresAt,
            ],
          );
          await tx.query('UPDATE tenants SET version=version+1 WHERE account_id=$1 AND id=$2', [
            ctx.accountId,
            id,
          ]);
          return {
            data: { id: entry, version: 1, tenantVersion: version + 1 },
            action: 'tenant.identity_exception_authorized',
            targetType: 'tenant',
            targetId: id,
            safeChange: { exceptionId: entry, expiresAt: input.expiresAt, confirmation: true },
          };
        },
        201,
      ),
    );
  }
  async revokeException(
    ctx: Context,
    id: string,
    exceptionId: string,
    reason: string,
    version: number,
    key: string,
    requestId: string,
  ) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'tenants.exception_revoke:' + exceptionId,
        key,
        {
          version,
          reasonDigest: identityDigest(
            reason,
            this.c,
            'exception-revoke:' + ctx.accountId + ':' + id,
          ),
        },
        async (tx) => {
          await this.scope(tx, ctx, true);
          if (!(await this.principal(tx, ctx))) throw denied();
        },
        async (tx) => {
          const old = (
            await tx.query(
              'SELECT version,revoked_at FROM identity_exceptions WHERE account_id=$1 AND tenant_id=$2 AND id=$3 FOR UPDATE',
              [ctx.accountId, id, exceptionId],
            )
          ).rows[0];
          if (!old) throw missing();
          this.version(old.version, version);
          if (old.revoked_at) throw conflict('This exception is already revoked.');
          await tx.query(
            'UPDATE identity_exceptions SET revoked_at=now(),revoked_by=$3,revoke_reason_ciphertext=$4,version=version+1 WHERE account_id=$1 AND id=$2',
            [
              ctx.accountId,
              exceptionId,
              ctx.userId,
              identitySeal(
                reason,
                this.c,
                'exception-revoke:' + ctx.accountId + ':' + id + ':' + exceptionId,
              ),
            ],
          );
          await tx.query('UPDATE tenants SET version=version+1 WHERE account_id=$1 AND id=$2', [
            ctx.accountId,
            id,
          ]);
          return {
            data: { id: exceptionId, version: version + 1, state: 'revoked' },
            action: 'tenant.identity_exception_revoked',
            targetType: 'tenant',
            targetId: id,
            safeChange: { exceptionId },
          };
        },
      ),
    );
  }
  async files(ctx: Context, id: string) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      await this.allow(tx, ctx, ['tenants.identity'], id);
      await this.row(tx, ctx, id);
      return (
        await tx.query(
          'SELECT f.id,f.original_name AS filename,f.scan_state AS "scanState",f.version,a.identity_document_id AS "documentId" FROM files f LEFT JOIN tenant_identity_attachments a ON a.account_id=f.account_id AND a.file_id=f.id WHERE f.account_id=$1 AND f.parent_id=$2 ORDER BY f.created_at DESC,f.id',
          [ctx.accountId, id],
        )
      ).rows;
    }, ctx.accountId);
  }
  async attach(
    ctx: Context,
    id: string,
    doc: string,
    file: string,
    version: number,
    key: string,
    requestId: string,
  ) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'tenants.attach:' + id,
        key,
        { doc, file, version },
        async (tx) => {
          await this.scope(tx, ctx, true);
          await this.allow(tx, ctx, ['tenants.identity'], id);
        },
        async (tx) => {
          const row = await this.row(tx, ctx, id, true);
          this.mutable(row);
          this.version(row.version, version);
          if (row.currentIdentityId !== doc)
            throw conflict('Attach the copy to the current identity revision.');
          const f = (
            await tx.query(
              "SELECT id FROM files WHERE account_id=$1 AND id=$2 AND parent_id=$3 AND sensitivity='identity' AND scan_state IN ('clean','unscanned') FOR SHARE",
              [ctx.accountId, file, id],
            )
          ).rows[0];
          if (!f)
            throw conflict('An available private identity copy for this tenant is required.');
          const entry = randomUUID();
          await tx.query(
            'INSERT INTO tenant_identity_attachments(id,account_id,tenant_id,identity_document_id,file_id,attached_by) VALUES($1,$2,$3,$4,$5,$6)',
            [entry, ctx.accountId, id, doc, file, ctx.userId],
          );
          await tx.query('UPDATE tenants SET version=version+1 WHERE account_id=$1 AND id=$2', [
            ctx.accountId,
            id,
          ]);
          return {
            data: { id: entry, tenantVersion: version + 1 },
            action: 'tenant.identity_copy_attached',
            targetType: 'tenant',
            targetId: id,
            safeChange: { documentId: doc, fileId: file },
          };
        },
        201,
      ),
    );
  }
  async access(ctx: Context, id: string) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      await this.allow(tx, ctx, ['tenants.invite'], id);
      await this.row(tx, ctx, id);
      const links = (
        await tx.query(
          'SELECT l.id,l.state,l.grant_version AS version,u.normalized_login AS email FROM tenant_links l JOIN users u ON u.id=l.user_id WHERE l.account_id=$1 AND l.tenant_id=$2 ORDER BY l.id',
          [ctx.accountId, id],
        )
      ).rows;
      const invitations = (
        await tx.query(
          'SELECT id,state,expires_at AS "expiresAt",version FROM tenant_portal_invitations WHERE account_id=$1 AND tenant_id=$2 ORDER BY created_at DESC,id',
          [ctx.accountId, id],
        )
      ).rows;
      return { links, invitations };
    }, ctx.accountId);
  }
  async invite(
    ctx: Context,
    id: string,
    email: string,
    version: number,
    key: string,
    requestId: string,
  ) {
    const raw = opaque(),
      hash = await passwordHash(opaque());
    const result = await this.checked(
      this.commands.run(
        ctx,
        requestId,
        'tenants.invite:' + id,
        key,
        { email, version },
        async (tx) => {
          await this.scope(tx, ctx, true);
          await this.allow(tx, ctx, ['tenants.invite'], id);
        },
        async (tx) => {
          const row = await this.row(tx, ctx, id, true);
          this.mutable(row);
          this.version(row.version, version);
          if (!row.email || row.email !== email)
            throw bad('Use the tenant profile contact email for the invitation.');
          const live = (
            await tx.query(
              "SELECT id,state FROM tenant_links WHERE account_id=$1 AND tenant_id=$2 AND state IN('active','invited') FOR UPDATE",
              [ctx.accountId, id],
            )
          ).rows[0];
          if (live?.state === 'active')
            throw conflict('Revoke existing portal access before inviting a different identity.');
          await tx.query(
            "UPDATE tenant_portal_invitations SET state='revoked',revoked_at=now(),version=version+1 WHERE account_id=$1 AND tenant_id=$2 AND state='pending'",
            [ctx.accountId, id],
          );
          if (live)
            await tx.query(
              "UPDATE tenant_links SET state='revoked',grant_version=grant_version+1 WHERE account_id=$1 AND id=$2",
              [ctx.accountId, live.id],
            );
          const user = await this.accounts.identity(tx, email, row.fullName, hash);
          let link = (
            await tx.query(
              'SELECT id FROM tenant_links WHERE account_id=$1 AND tenant_id=$2 AND user_id=$3 FOR UPDATE',
              [ctx.accountId, id, user.id],
            )
          ).rows[0];
          if (link)
            await tx.query(
              "UPDATE tenant_links SET state='invited',grant_version=grant_version+1 WHERE account_id=$1 AND id=$2",
              [ctx.accountId, link.id],
            );
          else
            link = (
              await tx.query(
                "INSERT INTO tenant_links(account_id,user_id,resource_id,tenant_id,state) VALUES($1,$2,$3,$3,'invited') RETURNING id",
                [ctx.accountId, user.id, id],
              )
            ).rows[0];
          const invitationId = randomUUID(),
            expiresAt = new Date(Date.now() + this.c.INVITATION_TTL_HOURS * 3600000);
          await tx.query(
            'INSERT INTO tenant_portal_invitations(id,account_id,tenant_id,link_id,to_user_id,token_hash,email_ciphertext,expires_at,invited_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
            [
              invitationId,
              ctx.accountId,
              id,
              link.id,
              user.id,
              tokenHash('tenant-invitation:' + raw, this.c),
              encrypt(email, this.c),
              expiresAt,
              ctx.userId,
            ],
          );
          await tx.query(
            'INSERT INTO tenant_portal_deliveries(account_id,invitation_id,encrypted_payload,transport_code) VALUES($1,$2,$3,$4)',
            [
              ctx.accountId,
              invitationId,
              encrypt(JSON.stringify({ email, token: raw, invitationId }), this.c),
              this.c.INVITATION_TRANSPORT,
            ],
          );
          await tx.query('UPDATE tenants SET version=version+1 WHERE account_id=$1 AND id=$2', [
            ctx.accountId,
            id,
          ]);
          return {
            data: {
              id: invitationId,
              linkId: link.id,
              expiresAt: expiresAt.toISOString(),
              tenantVersion: version + 1,
            },
            action: 'tenant.portal_invited',
            targetType: 'tenant',
            targetId: id,
            safeChange: { invitationId, linkId: link.id },
          };
        },
        201,
      ),
    );
    await this.deliverInvitations().catch(() => {});
    return result;
  }
  async revokeAccess(
    ctx: Context,
    id: string,
    reason: string,
    version: number,
    key: string,
    requestId: string,
  ) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'tenants.portal_revoke:' + id,
        key,
        {
          version,
          reasonDigest: identityDigest(reason, this.c, 'portal-revoke:' + ctx.accountId + ':' + id),
        },
        async (tx) => {
          await this.scope(tx, ctx, true);
          await this.allow(tx, ctx, ['tenants.invite'], id);
        },
        async (tx) => {
          const row = await this.row(tx, ctx, id, true);
          this.version(row.version, version);
          let links: Array<{ id: string }>;
          if (tx.dialect === 'mariadb') {
            links = (
              await tx.query(
                "SELECT id FROM tenant_links WHERE account_id=$1 AND tenant_id=$2 AND state IN('active','invited') FOR UPDATE",
                [ctx.accountId, id],
              )
            ).rows;
            if (links.length) {
              await tx.query(
                "UPDATE tenant_links SET state='revoked',grant_version=grant_version+1 WHERE account_id=$1 AND tenant_id=$2 AND state IN('active','invited')",
                [ctx.accountId, id],
              );
            }
          } else {
            links = (
              await tx.query(
                "UPDATE tenant_links SET state='revoked',grant_version=grant_version+1 WHERE account_id=$1 AND tenant_id=$2 AND state IN('active','invited') RETURNING id",
                [ctx.accountId, id],
              )
            ).rows;
          }
          if (!links.length) throw conflict('No active or pending portal access remains.');
          await tx.query(
            "UPDATE tenant_portal_invitations SET state='revoked',revoked_at=now(),version=version+1 WHERE account_id=$1 AND tenant_id=$2 AND state='pending'",
            [ctx.accountId, id],
          );
          await tx.query('UPDATE tenants SET version=version+1 WHERE account_id=$1 AND id=$2', [
            ctx.accountId,
            id,
          ]);
          return {
            data: { tenantVersion: version + 1, state: 'revoked' },
            action: 'tenant.portal_revoked',
            targetType: 'tenant',
            targetId: id,
            safeChange: { linkIds: links.map((l) => l.id) },
          };
        },
      ),
    );
  }
  async invitationScope(raw: string) {
    const hash = tokenHash('tenant-invitation:' + raw, this.c);
    const r =
      this.db.dialect === 'mariadb'
        ? await this.db.query(
            "SELECT account_id AS account FROM tenant_portal_invitations WHERE token_hash=$1 AND state='pending' AND expires_at>UTC_TIMESTAMP(6) LIMIT 1",
            [hash],
          )
        : await this.db.query('SELECT tenant_invitation_scope($1) AS account', [hash]);
    return r.rows[0]?.account as string | undefined;
  }
  invalid() {
    return new Problem(422, 'INVALID_INVITATION', 'Invitation is invalid or expired.');
  }
  async inspectInvitation(raw: string) {
    const account = await this.invitationScope(raw);
    if (!account) return undefined;
    return this.db.tx(async (tx) => {
      const row = (
        await tx.query(
          "SELECT i.id,u.credential_state,u.normalized_login,a.name FROM tenant_portal_invitations i JOIN tenants t ON t.account_id=i.account_id AND t.id=i.tenant_id JOIN users u ON u.id=i.to_user_id JOIN landlord_accounts a ON a.id=i.account_id WHERE i.account_id=$1 AND i.token_hash=$2 AND i.state='pending' AND i.expires_at>now() AND t.archived_at IS NULL AND a.state='active'",
          [account, tokenHash('tenant-invitation:' + raw, this.c)],
        )
      ).rows[0];
      if (!row) throw this.invalid();
      const [local, domain] = row.normalized_login.split('@');
      return {
        accountName: row.name,
        role: 'tenant',
        recipientHint: local.slice(0, 1) + '***@' + domain,
        requiresSignIn: row.credential_state === 'ready',
      };
    }, account);
  }
  async accept(
    raw: string,
    password: string | undefined,
    ctx: Context | undefined,
    requestId: string,
  ) {
    const account = await this.invitationScope(raw);
    if (!account) return undefined;
    const hash = password ? await passwordHash(password) : null;
    return this.db.tx(async (tx) => {
      if (
        !(
          await tx.query(
            "SELECT id FROM landlord_accounts WHERE id=$1 AND state='active' FOR UPDATE",
            [account],
          )
        ).rowCount
      )
        throw this.invalid();
      const i = (
        await tx.query(
          'SELECT * FROM tenant_portal_invitations WHERE account_id=$1 AND token_hash=$2 FOR UPDATE',
          [account, tokenHash('tenant-invitation:' + raw, this.c)],
        )
      ).rows[0];
      if (!i || i.state !== 'pending' || new Date(i.expires_at).getTime() <= Date.now())
        throw this.invalid();
      await requirePlanWrite(tx,account);
      const profile = (
        await tx.query(
          'SELECT email,archived_at FROM tenants WHERE account_id=$1 AND id=$2 FOR UPDATE',
          [account, i.tenant_id],
        )
      ).rows[0];
      if (!profile || profile.archived_at || profile.email !== decrypt(i.email_ciphertext, this.c))
        throw this.invalid();
      const user = (await tx.query('SELECT * FROM users WHERE id=$1 FOR UPDATE', [i.to_user_id]))
        .rows[0];
      if (!user || user.status !== 'active') throw denied();
      if (user.credential_state === 'ready') {
        if (!ctx || ctx.userId !== user.id) throw unauthorized();
        await this.actor(tx, ctx);
        if (password) throw bad('Use the existing password; this invitation cannot reset it.');
      } else {
        if (ctx && ctx.userId !== user.id) throw denied();
        if (!hash) throw bad('Choose a password for your new account.');
        await tx.query(
          "UPDATE users SET password_hash=$2,credential_state='ready',auth_version=auth_version+1 WHERE id=$1",
          [user.id, hash],
        );
      }
      const link = (
        await tx.query(
          "SELECT id FROM tenant_links WHERE account_id=$1 AND id=$2 AND tenant_id=$3 AND user_id=$4 AND state='invited' FOR UPDATE",
          [account, i.link_id, i.tenant_id, user.id],
        )
      ).rows[0];
      if (!link) throw this.invalid();
      await tx.query(
        "UPDATE tenant_links SET state='active',grant_version=grant_version+1 WHERE account_id=$1 AND id=$2",
        [account, link.id],
      );
      await tx.query(
        "UPDATE tenant_portal_invitations SET state='accepted',accepted_at=now(),version=version+1 WHERE account_id=$1 AND id=$2",
        [account, i.id],
      );
      await tx.query(
        "INSERT INTO audit_events(account_id,actor_user_id,action_code,target_type,target_id,request_id,safe_change) VALUES($1,$2,'tenant.portal_invitation_accepted','tenant',$3,$4,$5)",
        [
          account,
          user.id,
          i.tenant_id,
          requestId,
          JSON.stringify({ linkId: link.id, invitationId: i.id }),
        ],
      );
      return {
        accountId: account,
        tenantId: i.tenant_id,
        message: 'Invitation accepted. Sign in to open your account.',
      };
    }, account);
  }
  async portalRow(tx: SqlClient, ctx: Context, write = false) {
    await this.scope(tx, ctx, write);
    if (ctx.contextType !== 'tenant') throw denied();
    const link = (
      await tx.query(
        "SELECT tenant_id FROM tenant_links WHERE account_id=$1 AND id=$2 AND user_id=$3 AND state='active' AND grant_version=$4 FOR SHARE",
        [ctx.accountId, ctx.contextId, ctx.userId, ctx.grantVersion],
      )
    ).rows[0];
    if (!link?.tenant_id) throw missing();
    const row = await this.row(tx, ctx, link.tenant_id, write);
    this.mutable(row);
    return row;
  }
  async portal(ctx: Context) {
    return this.db.tx(async (tx) => {
      const row = await this.portalRow(tx, ctx);
      const summary = await this.summary(tx, ctx, row);
      return {
        id: row.id,
        fullName: row.fullName,
        phone: row.phone,
        email: row.email,
        preferredChannel: row.preferredChannel,
        language: row.language,
        state: row.state,
        version: row.version,
        identityStatus: summary.verification.result,
        verifiedAt: summary.verification.verifiedAt,
        activationReady: summary.activationReady,
      };
    }, ctx.accountId);
  }
  async editPortal(
    ctx: Context,
    input: z.infer<typeof contactInput>,
    version: number,
    key: string,
    requestId: string,
    expectedId?: string,
  ) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'tenant-portal.contact:' + ctx.contextId,
        key,
        { input, version, expectedId: expectedId ?? null },
        async (tx) => {
          const row = await this.portalRow(tx, ctx, true);
          if (expectedId && row.id !== expectedId) throw missing();
        },
        async (tx) => {
          const row = await this.portalRow(tx, ctx, true);
          this.version(row.version, version);
          await tx.query(
            'UPDATE tenants SET phone=$3,email=$4,preferred_channel=$5,language=$6,version=version+1,updated_at=now() WHERE account_id=$1 AND id=$2',
            [
              ctx.accountId,
              row.id,
              input.phone || null,
              input.email || null,
              input.preferredChannel,
              input.language,
            ],
          );
          return {
            data: { id: row.id, version: version + 1 },
            action: 'tenant.self_contact_updated',
            targetType: 'tenant',
            targetId: row.id,
            safeChange: { fields: Object.keys(input) },
          };
        },
      ),
    );
  }
  async deliverInvitations() {
    if (!this.accounts.database) return;
    const batch =
      this.db.dialect === 'mariadb'
        ? await this.db.tx(async (tx) => {
            const picked = (
              await tx.query(
                `SELECT * FROM tenant_portal_deliveries
                 WHERE state='queued' AND transport_code=$1
                   AND (leased_until IS NULL OR leased_until <= UTC_TIMESTAMP(6))
                 ORDER BY created_at ASC, id ASC
                 LIMIT 10
                 FOR UPDATE SKIP LOCKED`,
                [this.c.INVITATION_TRANSPORT],
              )
            ).rows;
            for (const row of picked) {
              await tx.query(
                `UPDATE tenant_portal_deliveries
                 SET attempts=attempts+1, leased_until=DATE_ADD(UTC_TIMESTAMP(6), INTERVAL 60 SECOND)
                 WHERE account_id=$1 AND id=$2`,
                [row.account_id, row.id],
              );
            }
            return picked;
          })
        : (
            await this.db.query('SELECT * FROM claim_tenant_deliveries(10,$1)', [
              this.c.INVITATION_TRANSPORT,
            ])
          ).rows;
    for (const item of batch) {
      try {
        const payload = JSON.parse(decrypt(item.encrypted_payload, this.c)),
          url = this.c.WEB_ORIGIN + '/invitation#token=' + payload.token;
        if (this.c.INVITATION_TRANSPORT === 'dev-spool') {
          if (this.c.NODE_ENV === 'production') throw new Error('DEV_TRANSPORT_DISABLED');
          const dir = resolve(this.c.INVITATION_SPOOL_DIR);
          await mkdir(dir, { recursive: true, mode: 0o700 });
          const file = resolve(dir, 'tenant-' + payload.invitationId + '.json'),
            body = JSON.stringify({
              kind: 'LOCAL_DEVELOPMENT_TENANT_INVITATION_NOT_SENT',
              invitationId: payload.invitationId,
              to: payload.email,
              url,
            });
          try {
            await writeFile(file, body, { mode: 0o600, flag: 'wx' });
          } catch (e) {
            if (
              (e as NodeJS.ErrnoException).code !== 'EEXIST' ||
              (await readFile(file, 'utf8')) !== body
            )
              throw e;
          }
        } else {
          const smtp = new SmtpRecovery(this.c);
          await smtp.transport.sendMail({
            from: this.c.SMTP_FROM,
            to: payload.email,
            subject: 'Your rental tenant portal invitation',
            text: 'Accept your tenant portal invitation using this single-use link:\n' + url,
          });
        }
        await this.db.tx(async (tx) => {
          await tx.query(
            "UPDATE tenant_portal_deliveries SET state='delivered',delivered_at=now(),leased_until=NULL,last_error_code=NULL WHERE account_id=$1 AND id=$2",
            [item.account_id, item.id],
          );
        }, item.account_id);
      } catch {
        await this.db.tx(async (tx) => {
          await tx.query(
            "UPDATE tenant_portal_deliveries SET leased_until=NULL,last_error_code='DELIVERY_UNAVAILABLE' WHERE account_id=$1 AND id=$2",
            [item.account_id, item.id],
          );
        }, item.account_id);
      }
    }
  }
}
