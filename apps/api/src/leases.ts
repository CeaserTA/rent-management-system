import { randomUUID } from 'node:crypto';
import { localDate, nowSql, type SqlClient } from './sql.js';
import type { z } from 'zod';
import type { DatabaseAdapter } from './database.js';
import { Commands } from './commands.js';
import type { Context } from './auth.js';
import type { TenantsService } from './tenants.js';
import type { PropertiesService } from './properties.js';
import { bad, denied, missing, conflict, Problem } from './errors.js';
import { decimalUnits } from './property-contracts.js';
import {
  leaseDraft,
  leaseEdit,
  leaseAmendment,
  leaseActivation,
  leaseRenewal,
  leaseFilter,
  leaseOptions,
  moveOutInput,
} from './lease-contracts.js';
import { schedulePreview } from './lease-schedule.js';
type Draft = z.infer<typeof leaseDraft>;
const readCodes = [
  'leases.read',
  'leases.manage',
  'leases.activate',
  'leases.documents',
  'moveouts.manage',
];
const columns = `l.id,l.tenant_id AS "tenantId",l.unit_id AS "unitId",l.property_id AS "propertyId",l.currency,l.start_on::text AS "startOn",l.end_exclusive::text AS "endExclusive",l.state AS "storedState",
 CASE WHEN l.state='active' THEN CASE WHEN l.start_on>(clock_timestamp() AT TIME ZONE p.timezone)::date THEN 'scheduled' WHEN l.end_exclusive IS NOT NULL AND l.end_exclusive<=(clock_timestamp() AT TIME ZONE p.timezone)::date THEN 'expired' ELSE 'active' END ELSE l.state END AS state,
 l.previous_lease_id AS "previousLeaseId",l.current_terms_id AS "currentTermsId",l.base_terms_id AS "baseTermsId",l.version,l.activated_at AS "activatedAt",p.name AS "propertyName",p.timezone,u.name AS "unitName",t.full_name AS "tenantName",(clock_timestamp() AT TIME ZONE p.timezone)::date::text AS today`;
const mariaColumns = `l.id,l.tenant_id AS "tenantId",l.unit_id AS "unitId",l.property_id AS "propertyId",l.currency,l.start_on AS "startOn",l.end_exclusive AS "endExclusive",l.state AS "storedState",
 l.state AS state,l.previous_lease_id AS "previousLeaseId",l.current_terms_id AS "currentTermsId",l.base_terms_id AS "baseTermsId",l.version,l.activated_at AS "activatedAt",p.name AS "propertyName",p.timezone,u.name AS "unitName",t.full_name AS "tenantName"`;
function leaseColumns(tx: Pick<SqlClient, 'dialect'>) {
  return tx.dialect === 'mariadb' ? mariaColumns : columns;
}
function hydrateLeaseRow(row: any, dialect: SqlClient['dialect']) {
  if (!row || dialect !== 'mariadb') return row;
  const today = localDate(row.timezone);
  let state = row.storedState;
  if (state === 'active') {
    if (String(row.startOn) > today) state = 'scheduled';
    else if (row.endExclusive && String(row.endExclusive) <= today) state = 'expired';
  }
  return { ...row, state, today };
}
const joins =
  ' FROM leases l JOIN properties p ON p.account_id=l.account_id AND p.id=l.property_id JOIN units u ON u.account_id=l.account_id AND u.id=l.unit_id JOIN tenants t ON t.account_id=l.account_id AND t.id=l.tenant_id ';
const termsColumns = `id,version_number AS "versionNumber",source_kind AS "sourceKind",effective_from::text AS "effectiveFrom",original_anchor::text AS "originalAnchor",billing_cycle AS "billingCycle",rent::text,deposit::text,currency,due_day AS "dueDay",due_offset AS "dueOffset",grace_days AS "graceDays",fee_enabled AS "feeEnabled",fee_type AS "feeType",fee_value::text AS "feeValue",proration_rule AS "prorationRule",advance_periods AS "advancePeriods",reason,created_by AS "createdBy",created_at AS "createdAt"`;
export class LeasesService {
  readonly commands: Commands;
  billingChange?: (tx: SqlClient, ctx: Context, id: string) => Promise<unknown>;
  constructor(
    readonly db: DatabaseAdapter,
    readonly tenants: TenantsService,
    readonly properties: PropertiesService,
  ) {
    this.commands = new Commands(db);
  }
  scope(tx: SqlClient, ctx: Context, write = false) {
    return this.tenants.scope(tx, ctx, write);
  }
  async can(
    tx: SqlClient,
    ctx: Context,
    codes: string[],
    row?: { id: string; propertyId: string },
  ) {
    if (ctx.contextType !== 'membership' || ctx.role === 'coowner') return false;
    if (await this.tenants.principal(tx, ctx)) return true;
    return Boolean(
      (
        await tx.query(
          'SELECT 1 FROM membership_grants WHERE account_id=$1 AND membership_id=$2 AND permission_code=ANY($3::text[]) AND (resource_id IS NULL OR resource_id=$4::uuid OR resource_id=$5::uuid) LIMIT 1',
          [ctx.accountId, ctx.contextId, codes, row?.id ?? null, row?.propertyId ?? null],
        )
      ).rowCount,
    );
  }
  async allow(
    tx: SqlClient,
    ctx: Context,
    codes: string[],
    row?: { id: string; propertyId: string },
  ) {
    if (!(await this.can(tx, ctx, codes, row))) throw denied();
  }
  async row(tx: SqlClient, ctx: Context, id: string, write = false) {
    const row = (
      await tx.query(
        'SELECT ' +
          leaseColumns(tx) +
          joins +
          ' WHERE l.account_id=$1 AND l.id=$2 ' +
          (write ? (tx.dialect === 'mariadb' ? 'FOR UPDATE' : 'FOR UPDATE OF l') : ''),
        [ctx.accountId, id],
      )
    ).rows[0];
    if (!row) throw missing();
    return hydrateLeaseRow(row, tx.dialect);
  }
  async readable(tx: SqlClient, ctx: Context, row: any) {
    if (ctx.contextType === 'tenant') {
      const own = (
        await tx.query(
          "SELECT 1 FROM tenant_links WHERE account_id=$1 AND id=$2 AND user_id=$3 AND tenant_id=$4 AND state='active' AND grant_version=$5",
          [ctx.accountId, ctx.contextId, ctx.userId, row.tenantId, ctx.grantVersion],
        )
      ).rowCount;
      if (!own || row.storedState !== 'active') throw missing();
    } else await this.allow(tx, ctx, readCodes, row);
  }
  async checked<T>(promise: Promise<T>) {
    try {
      return await promise;
    } catch (e) {
      if (e instanceof Problem) throw e;
      const err = e as { code?: string; message?: string };
      const code = err.code ?? '';
      const msg = err.message ?? '';
      if (code === '23P01')
        throw conflict('This room is already occupied or reserved for the selected dates.');
      if (code === '23514' || code === 'ER_SIGNAL_EXCEPTION') {
        if (msg.includes('occupancy interval overlaps another committed block'))
          throw conflict('This room is already occupied or reserved for the selected dates.');
        if (msg.includes('existing occupancy needs actual closure or linked renewal'))
          throw conflict('This room is already occupied.');
        if (msg.includes('current identity readiness required'))
          throw conflict("The tenant's identity must be verified before activating this lease.");
        if (msg.includes('ownership coverage required'))
          throw conflict(
            'Building ownership must be active for the lease start date before activating.',
          );
        if (msg.includes('active eligible property unit tenant required'))
          throw conflict('Choose an active building and room, and a tenant who can rent this room.');
        if (msg.includes('reviewed terms required'))
          throw conflict('Review and save the lease terms before activating the lease.');
        if (msg.includes('renewal must match predecessor continuity'))
          throw conflict('The renewal must begin when the previous lease ends and use the same tenant and room.');
        if (msg.includes('clean private lease document required'))
          throw conflict('Only scanned, clean lease documents can be attached.');
      }
      if (['23505', '23503', '23514'].includes(code))
        throw conflict(
          'The lease change conflicts with account, identity, terms, document or occupied/reserved room history.',
        );
      if (['40001', '40P01'].includes(code))
        throw conflict('A concurrent change was detected. Refresh and retry.');
      throw e;
    }
  }
  async terms(tx: SqlClient, ctx: Context, l: any, history = false) {
    return (
      await tx.query(
        'SELECT ' +
          termsColumns +
          ' FROM lease_terms_versions WHERE account_id=$1 AND lease_id=$2 ' +
          (history
            ? ''
            : l.storedState === 'draft' || l.storedState === 'cancelled'
              ? 'AND id=$3'
              : "AND (id=$3 OR source_kind='amendment')") +
          ' ORDER BY effective_from,version_number',
        history ? [ctx.accountId, l.id] : [ctx.accountId, l.id, l.baseTermsId ?? l.currentTermsId],
      )
    ).rows;
  }
  async capabilities(ctx: Context) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      if (ctx.contextType === 'tenant') return { readLeases: true, createLease: false };
      if (ctx.role === 'coowner') return { readLeases: false, createLease: false };
      const any = (
        await tx.query(
          'SELECT 1 FROM membership_grants WHERE account_id=$1 AND membership_id=$2 AND permission_code=ANY($3::text[]) LIMIT 1',
          [ctx.accountId, ctx.contextId, readCodes],
        )
      ).rowCount;
      const create = (
        await tx.query(
          "SELECT 1 FROM membership_grants g LEFT JOIN properties p ON p.account_id=g.account_id AND p.id=g.resource_id WHERE g.account_id=$1 AND g.membership_id=$2 AND g.permission_code='leases.manage' AND (g.resource_id IS NULL OR p.id IS NOT NULL) LIMIT 1",
          [ctx.accountId, ctx.contextId],
        )
      ).rowCount;
      const principal = await this.tenants.principal(tx, ctx);
      return { readLeases: principal || Boolean(any), createLease: principal || Boolean(create) };
    }, ctx.accountId);
  }
  async options(ctx: Context, f: z.infer<typeof leaseOptions>) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      if (ctx.contextType !== 'membership' || ctx.role === 'coowner') throw denied();
      const principal = await this.tenants.principal(tx, ctx);
      const units = (
        await tx.query(
          `SELECT u.id,u.property_id AS "propertyId",u.name,p.name AS "propertyName",u.currency,p.timezone,u.base_rent::text AS "baseRent",u.default_deposit::text AS "defaultDeposit" FROM units u JOIN properties p ON p.account_id=u.account_id AND p.id=u.property_id
    WHERE u.account_id=$1 AND u.state='active' AND p.state='active' AND ($2::uuid IS NULL OR u.id>$2) AND ($3::boolean OR EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=u.account_id AND g.membership_id=$4 AND g.permission_code='leases.manage' AND (g.resource_id IS NULL OR g.resource_id=p.id))) ORDER BY u.id LIMIT 100`,
          [ctx.accountId, f.afterUnit ?? null, principal, ctx.contextId],
        )
      ).rows;
      const tenants = (
        await tx.query(
          `SELECT t.id,t.full_name AS "fullName" FROM tenants t WHERE t.account_id=$1 AND t.archived_at IS NULL AND t.state<>'blacklisted' AND ($2::uuid IS NULL OR t.id>$2) AND ($3::boolean OR EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=t.account_id AND g.membership_id=$4 AND g.permission_code=ANY($5::text[]) AND (g.resource_id IS NULL OR g.resource_id=t.id))) ORDER BY t.id LIMIT 100`,
          [
            ctx.accountId,
            f.afterTenant ?? null,
            principal,
            ctx.contextId,
            [
              'tenants.read',
              'tenants.manage',
              'tenants.identity',
              'tenants.verify',
              'tenants.invite',
            ],
          ],
        )
      ).rows;
      return {
        units,
        tenants,
        nextUnit: units.length === 100 ? units.at(-1)!.id : null,
        nextTenant: tenants.length === 100 ? tenants.at(-1)!.id : null,
      };
    }, ctx.accountId);
  }
  async list(ctx: Context, f: z.infer<typeof leaseFilter>) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      if (ctx.role === 'coowner') throw denied();
      const principal = await this.tenants.principal(tx, ctx),
        tenant = ctx.contextType === 'tenant';
      if (tx.dialect === 'mariadb') {
        const rawRows = (
          await tx.query(
            'SELECT ' +
              leaseColumns(tx) +
              joins +
              `WHERE l.account_id=$1 AND ($2 IS NULL OR l.id>$2) AND ($3 IS NULL OR l.tenant_id=$3) AND ($4 IS NULL OR l.property_id=$4) AND ($5 IS NULL OR l.unit_id=$5)
      AND (($6 AND l.state='active' AND EXISTS(SELECT 1 FROM tenant_links x WHERE x.account_id=l.account_id AND x.id=$7 AND x.user_id=$8 AND x.tenant_id=l.tenant_id AND x.state='active' AND x.grant_version=$9)) OR (NOT $6 AND ($10 OR EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=l.account_id AND g.membership_id=$7 AND g.permission_code=ANY($11::text[]) AND (g.resource_id IS NULL OR g.resource_id=l.id OR g.resource_id=l.property_id)))))
      AND ($12 IS NULL OR (l.end_exclusive IS NOT NULL AND l.end_exclusive<=$12 AND l.state='active'))
      ORDER BY l.id LIMIT 100`,
            [
              ctx.accountId,
              f.after ?? null,
              f.tenantId ?? null,
              f.propertyId ?? null,
              f.unitId ?? null,
              tenant,
              ctx.contextId,
              ctx.userId,
              ctx.grantVersion,
              principal,
              readCodes,
              f.expiryOnOrBefore ?? null,
            ],
          )
        ).rows
          .map((r) => hydrateLeaseRow(r, 'mariadb'))
          .filter((r) => !f.state || r.state === f.state);
        return { items: rawRows, nextAfter: rawRows.length === 100 ? rawRows.at(-1)!.id : null };
      }
      const rows = (
        await tx.query(
          'SELECT * FROM (SELECT ' +
            columns +
            joins +
            `WHERE l.account_id=$1 AND ($2::uuid IS NULL OR l.id>$2) AND ($3::uuid IS NULL OR l.tenant_id=$3) AND ($4::uuid IS NULL OR l.property_id=$4) AND ($5::uuid IS NULL OR l.unit_id=$5)
    AND (($6::boolean AND l.state='active' AND EXISTS(SELECT 1 FROM tenant_links x WHERE x.account_id=l.account_id AND x.id=$7 AND x.user_id=$8 AND x.tenant_id=l.tenant_id AND x.state='active' AND x.grant_version=$9)) OR (NOT $6::boolean AND ($10::boolean OR EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=l.account_id AND g.membership_id=$7 AND g.permission_code=ANY($11::text[]) AND (g.resource_id IS NULL OR g.resource_id=l.id OR g.resource_id=l.property_id)))))
    AND ($12::date IS NULL OR (l.end_exclusive IS NOT NULL AND l.end_exclusive<=$12 AND l.state='active'))) scoped WHERE ($13::text IS NULL OR state=$13) ORDER BY id LIMIT 100`,
          [
            ctx.accountId,
            f.after ?? null,
            f.tenantId ?? null,
            f.propertyId ?? null,
            f.unitId ?? null,
            tenant,
            ctx.contextId,
            ctx.userId,
            ctx.grantVersion,
            principal,
            readCodes,
            f.expiryOnOrBefore ?? null,
            f.state ?? null,
          ],
        )
      ).rows;
      return { items: rows, nextAfter: rows.length === 100 ? rows.at(-1)!.id : null };
    }, ctx.accountId);
  }
  async detail(ctx: Context, id: string) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      const l = await this.row(tx, ctx, id);
      await this.readable(tx, ctx, l);
      const versions = await this.terms(tx, ctx, l),
        current = [...versions].reverse().find((t) => t.effectiveFrom <= l.today) ?? versions[0];
      const own = ctx.contextType === 'tenant';
      const history = await this.terms(tx, ctx, l, true);
      const events = (
        await tx.query(
          'SELECT id,event_type AS type,occurred_at AS "occurredAt",terms_version_id AS "termsVersionId"' +
            (own ? '' : ',actor,reason,snapshot') +
            ' FROM lease_events WHERE account_id=$1 AND lease_id=$2 ORDER BY occurred_at,id',
          [ctx.accountId, id],
        )
      ).rows;
      const deposit =
        (
          await tx.query(
            'SELECT id,initial_expected_amount::text AS "initialExpectedAmount",currency FROM deposit_accounts WHERE account_id=$1 AND lease_id=$2',
            [ctx.accountId, id],
          )
        ).rows[0] ?? null;
      const permissions = {
        manage: await this.can(tx, ctx, ['leases.manage'], l),
        activate: await this.can(tx, ctx, ['leases.activate'], l),
        documents: await this.can(tx, ctx, ['leases.documents'], l),
        moveout: await this.can(tx, ctx, ['moveouts.manage'], l),
      };
      const safe = (t: any) =>
        own
          ? Object.fromEntries(
              Object.entries(t).filter(([k]) => !['reason', 'createdBy'].includes(k)),
            )
          : t;
      const conversionReservations =
        permissions.activate && l.storedState === 'draft'
          ? (
              await tx.query(
                `SELECT id,version,start_on::text AS "startOn",end_exclusive::text AS "endExclusive" FROM unit_reservations WHERE account_id=$1 AND unit_id=$2 AND tenant_id=$3 AND state='active' AND expires_at>${nowSql(tx)} ORDER BY start_on,id`,
                [ctx.accountId, l.unitId, l.tenantId],
              )
            ).rows
          : [];
      return {
        ...l,
        conversionReservations,
        terms: current ? safe(current) : null,
        termsVersions: history
          .filter((t) => !own || t.id === l.baseTermsId || t.sourceKind === 'amendment')
          .map(safe),
        events,
        permissions,
        deposit: {
          accountId: deposit?.id ?? null,
          expectedAmount: current?.deposit ?? null,
          initialExpectedAmount: deposit?.initialExpectedAmount ?? null,
          currency: l.currency,
          receiptsImplemented: false,
          heldAmount: null,
          outstandingAmount: null,
        },
        activationReady: (await tx.query("SELECT 1 FROM tenants WHERE account_id=$1 AND id=$2 AND archived_at IS NULL AND state<>'blacklisted'", [ctx.accountId, l.tenantId])).rowCount === 1,
      };
    }, ctx.accountId);
  }
  async precision(tx: SqlClient, currency: string) {
    const r = (await tx.query('SELECT minor_units FROM currencies WHERE code=$1', [currency]))
      .rows[0];
    if (!r) throw bad('Select a configured currency.');
    return r.minor_units as number;
  }
  async writeTerms(
    tx: SqlClient,
    ctx: Context,
    l: any,
    input: Draft['terms'],
    effective: string,
    reason: string,
    source = 'draft',
  ) {
    const precision = await this.precision(tx, l.currency);
    for (const amount of [
      input.rent,
      input.deposit,
      ...(input.feeType === 'fixed' ? [input.feeValue] : []),
    ])
      if (decimalUnits(amount, 4) % 10n ** BigInt(4 - precision) !== 0n)
        throw bad('Amount exceeds configured currency precision.');
    const id = randomUUID(),
      version = Number(
        (
          await tx.query(
            'SELECT coalesce(max(version_number),0)+1 AS n FROM lease_terms_versions WHERE account_id=$1 AND lease_id=$2',
            [ctx.accountId, l.id],
          )
        ).rows[0].n,
      );
    await tx.query(
      'INSERT INTO lease_terms_versions(id,account_id,lease_id,version_number,source_kind,effective_from,original_anchor,billing_cycle,rent,deposit,currency,due_day,due_offset,grace_days,fee_enabled,fee_type,fee_value,proration_rule,advance_periods,reason,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)',
      [
        id,
        ctx.accountId,
        l.id,
        version,
        source,
        effective,
        l.startOn,
        input.billingCycle,
        input.rent,
        input.deposit,
        l.currency,
        input.dueDay,
        input.dueOffset,
        input.graceDays,
        input.feeEnabled,
        input.feeType,
        input.feeValue,
        input.prorationRule,
        input.advancePeriods,
        reason,
        ctx.userId,
      ],
    );
    await tx.query('UPDATE leases SET current_terms_id=$3 WHERE account_id=$1 AND id=$2', [
      ctx.accountId,
      l.id,
      id,
    ]);
    return id;
  }
  async event(
    tx: SqlClient,
    ctx: Context,
    id: string,
    type: string,
    reason: string,
    termsId: string | null,
    snapshot: unknown = {},
  ) {
    await tx.query(
      'INSERT INTO lease_events(account_id,lease_id,event_type,terms_version_id,actor,reason,snapshot) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [ctx.accountId, id, type, termsId, ctx.userId, reason, JSON.stringify(snapshot)],
    );
  }
  async insert(tx: SqlClient, ctx: Context, input: Draft, previousId: string | null = null) {
    const unit = (
      await tx.query(
        'SELECT u.*,p.state AS property_state FROM units u JOIN properties p ON p.account_id=u.account_id AND p.id=u.property_id WHERE u.account_id=$1 AND u.id=$2 FOR SHARE OF u,p',
        [ctx.accountId, input.unitId],
      )
    ).rows[0];
    if (!unit) throw missing();
    const candidate = { id: '', propertyId: unit.property_id };
    await this.allow(tx, ctx, ['leases.manage'], candidate);
    if (unit.state !== 'active' || unit.property_state !== 'active')
      throw conflict('Choose an active building and room.');
    await this.tenants.allow(
      tx,
      ctx,
      ['tenants.read', 'tenants.manage', 'tenants.identity', 'tenants.verify', 'tenants.invite'],
      input.tenantId,
    );
    const t = await this.tenants.row(tx, ctx, input.tenantId);
    if (t.archivedAt || t.state === 'blacklisted') throw conflict('Choose an eligible tenant.');
    const id = randomUUID();
    await tx.query(
      "INSERT INTO protected_resources(account_id,id,parent_kind,display_name,access_class) VALUES($1,$2,'lease',$3,'staff')",
      [ctx.accountId, id, 'Lease ' + input.startOn],
    );
    await tx.query(
      'INSERT INTO leases(id,account_id,tenant_id,unit_id,property_id,currency,start_on,end_exclusive,previous_lease_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [
        id,
        ctx.accountId,
        input.tenantId,
        unit.id,
        unit.property_id,
        unit.currency,
        input.startOn,
        input.endExclusive,
        previousId,
      ],
    );
    const termsId = await this.writeTerms(
      tx,
      ctx,
      { id, currency: unit.currency, startOn: input.startOn },
      input.terms,
      input.startOn,
      input.reason,
    );
    await this.event(
      tx,
      ctx,
      id,
      previousId ? 'renewal_drafted' : 'draft_created',
      input.reason,
      termsId,
      {
        ...input.terms,
        startOn: input.startOn,
        endExclusive: input.endExclusive,
        previousLeaseId: previousId,
      },
    );
    return { id, version: 1 };
  }
  create(ctx: Context, input: Draft, key: string, requestId: string) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'leases.create',
        key,
        input,
        async (tx) => {
          await this.scope(tx, ctx, true);
          if (ctx.contextType !== 'membership' || ctx.role === 'coowner') throw denied();
        },
        async (tx) => {
          const data = await this.insert(tx, ctx, input);
          return {
            data,
            action: 'lease.draft_created',
            targetId: data.id,
            targetType: 'lease',
            safeChange: { tenantId: input.tenantId, unitId: input.unitId },
          };
        },
        201,
      ),
    );
  }
  action(
    ctx: Context,
    id: string,
    code: string,
    permission: string,
    body: unknown,
    version: number,
    key: string,
    requestId: string,
    mutate: (
      tx: SqlClient,
      l: any,
    ) => Promise<{ termsId?: string | null; data?: any; eventType?: string }>,
    reason: string,
  ) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'leases.' + code + ':' + id,
        key,
        { body, version },
        async (tx) => {
          await this.scope(tx, ctx, true);
          const l = await this.row(tx, ctx, id, true);
          await this.allow(tx, ctx, [permission], l);
        },
        async (tx) => {
          const l = await this.row(tx, ctx, id, true);
          this.properties.version(l.version, version);
          await tx.query('UPDATE leases SET version=version+1 WHERE account_id=$1 AND id=$2', [
            ctx.accountId,
            id,
          ]);
          const result = await mutate(tx, l);
          if (code === 'activated' || code === 'amended') await this.billingChange?.(tx, ctx, id);
          await this.event(tx, ctx, id, result.eventType ?? code, reason, result.termsId ?? null, {
            version: version + 1,
            ...(code === 'draft_updated' || code === 'amended' ? { input: body } : {}),
          });
          return {
            data: result.data ?? { id, version: version + 1 },
            action: 'lease.' + code,
            targetId: id,
            targetType: 'lease',
            safeChange: { reason, version: version + 1 },
          };
        },
      ),
    );
  }
  edit(
    ctx: Context,
    id: string,
    input: z.infer<typeof leaseEdit>,
    v: number,
    key: string,
    r: string,
  ) {
    return this.action(
      ctx,
      id,
      'draft_updated',
      'leases.manage',
      input,
      v,
      key,
      r,
      async (tx, l) => {
        if (l.storedState !== 'draft')
          throw conflict('Activated lease terms require a prospective amendment.');
        await tx.query(
          'UPDATE leases SET start_on=$3,end_exclusive=$4 WHERE account_id=$1 AND id=$2',
          [ctx.accountId, id, input.startOn, input.endExclusive],
        );
        const termsId = await this.writeTerms(
          tx,
          ctx,
          { ...l, startOn: input.startOn },
          input.terms,
          input.startOn,
          input.reason,
        );
        return { termsId };
      },
      input.reason,
    );
  }
  cancel(ctx: Context, id: string, input: { reason: string }, v: number, key: string, r: string) {
    return this.action(
      ctx,
      id,
      'draft_cancelled',
      'leases.manage',
      input,
      v,
      key,
      r,
      async (tx, l) => {
        if (l.storedState !== 'draft')
          throw conflict(
            'Only a draft can be cancelled here; committed leases require controlled move-out.',
          );
        await tx.query("UPDATE leases SET state='cancelled' WHERE account_id=$1 AND id=$2", [
          ctx.accountId,
          id,
        ]);
        return {};
      },
      input.reason,
    );
  }
  activate(
    ctx: Context,
    id: string,
    input: z.infer<typeof leaseActivation>,
    v: number,
    key: string,
    r: string,
  ) {
    return this.action(
      ctx,
      id,
      'activated',
      'leases.activate',
      input,
      v,
      key,
      r,
      async (tx, l) => {
        if (l.storedState !== 'draft') throw conflict('Only a draft can be activated.');
        await this.properties.expire(tx, ctx, l.unitId, r);
        if (input.reservationId) {
          const hold = (
            await tx.query(
              'SELECT * FROM unit_reservations WHERE account_id=$1 AND id=$2 FOR UPDATE',
              [ctx.accountId, input.reservationId],
            )
          ).rows[0];
          if (
            !hold ||
            hold.unit_id !== l.unitId ||
            hold.tenant_id !== l.tenantId ||
            hold.state !== 'active'
          )
            throw conflict('Choose the current reservation for this exact tenant and room.');
          this.properties.version(hold.version, input.reservationVersion!);
          await tx.query(
            "UPDATE unit_reservations SET state='cancelled',version=version+1 WHERE account_id=$1 AND id=$2",
            [ctx.accountId, hold.id],
          );
          await tx.query(
            "UPDATE occupancy_blocks SET block_state='cancelled' WHERE account_id=$1 AND reservation_id=$2",
            [ctx.accountId, hold.id],
          );
          await this.event(tx, ctx, id, 'reservation_converted', input.reason, null, {
            reservationId: hold.id,
          });
        }
        const terms = (await this.terms(tx, ctx, l))[0];
        await tx.query(
          'INSERT INTO deposit_accounts(account_id,lease_id,currency,initial_expected_amount) VALUES($1,$2,$3,$4)',
          [ctx.accountId, id, l.currency, terms.deposit],
        );
        await tx.query(
          `UPDATE leases SET state='active',activated_by=$3,activated_at=${nowSql(tx)},base_terms_id=current_terms_id WHERE account_id=$1 AND id=$2`,
          [ctx.accountId, id, ctx.userId],
        );
        await tx.query(
          'INSERT INTO occupancy_blocks(account_id,unit_id,lease_id,start_on,end_exclusive) VALUES($1,$2,$3,$4,$5)',
          [ctx.accountId, l.unitId, id, l.startOn, l.endExclusive],
        );
        const promoted = await tx.query(
          `UPDATE tenants SET state='active', version=version+1, updated_at=${nowSql(tx)}
           WHERE account_id=$1 AND id=$2 AND state='prospect' AND archived_at IS NULL`,
          [ctx.accountId, l.tenantId],
        );
        if (promoted.rowCount) {
          await tx.query(
            `INSERT INTO audit_events(account_id,actor_user_id,action_code,target_type,target_id,request_id,reason,safe_change)
             VALUES($1,$2,'tenant.status_auto_activated','tenant',$3,$4,'Tenant automatically activated on lease activation',$5)`,
            [ctx.accountId, ctx.userId, l.tenantId, r, JSON.stringify({ leaseId: id, previousState: 'prospect', nextState: 'active' })],
          );
        }
        return { termsId: l.currentTermsId };
      },
      input.reason,
    );
  }
  amend(
    ctx: Context,
    id: string,
    input: z.infer<typeof leaseAmendment>,
    v: number,
    key: string,
    r: string,
  ) {
    return this.action(
      ctx,
      id,
      'amended',
      'leases.manage',
      input,
      v,
      key,
      r,
      async (tx, l) => {
        if (l.storedState !== 'active')
          throw conflict('Activate a lease before appending an amendment.');
        const termsId = await this.writeTerms(
          tx,
          ctx,
          l,
          input.terms,
          input.effectiveFrom,
          input.reason,
          'amendment',
        );
        return { termsId };
      },
      input.reason,
    );
  }
  renew(
    ctx: Context,
    id: string,
    input: z.infer<typeof leaseRenewal>,
    v: number,
    key: string,
    r: string,
  ) {
    return this.action(
      ctx,
      id,
      'renewal_initiated',
      'leases.manage',
      input,
      v,
      key,
      r,
      async (tx, l) => {
        if (l.storedState !== 'active' || !l.endExclusive || input.startOn !== l.endExclusive)
          throw conflict(
            'A linked renewal starts exactly at the previous exclusive end; use an amendment for current terms.',
          );
        const data = await this.insert(
          tx,
          ctx,
          { ...input, tenantId: l.tenantId, unitId: l.unitId },
          id,
        );
        return { data };
      },
      input.reason,
    );
  }
  async preview(ctx: Context, id: string, count: number, afterIndex: number) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      const l = await this.row(tx, ctx, id);
      await this.readable(tx, ctx, l);
      return schedulePreview(
        l,
        await this.terms(tx, ctx, l),
        await this.precision(tx, l.currency),
        count,
        afterIndex,
      );
    }, ctx.accountId);
  }
  async files(ctx: Context, id: string) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      const l = await this.row(tx, ctx, id);
      await this.readable(tx, ctx, l);
      if (ctx.contextType !== 'tenant') await this.allow(tx, ctx, ['leases.documents'], l);
      return (
        await tx.query(
          `SELECT f.id,f.original_name AS filename,f.scan_state AS "scanState",f.version,a.id AS "attachmentId" FROM files f LEFT JOIN lease_attachments a ON a.account_id=f.account_id AND a.file_id=f.id AND a.lease_id=$2 WHERE f.account_id=$1 AND f.parent_id=$2 AND (NOT $3::boolean OR (a.id IS NOT NULL AND f.scan_state IN ('clean','unscanned') AND f.sensitivity='standard')) ORDER BY f.created_at,f.id`,
          [ctx.accountId, id, ctx.contextType === 'tenant'],
        )
      ).rows;
    }, ctx.accountId);
  }
  attach(ctx: Context, id: string, fileId: string, v: number, key: string, r: string) {
    return this.action(
      ctx,
      id,
      'document_attached',
      'leases.documents',
      { fileId },
      v,
      key,
      r,
      async (tx, l) => {
        if (l.storedState === 'cancelled')
          throw conflict('Cancelled lease cannot acquire documents.');
        await tx.query(
          'INSERT INTO lease_attachments(account_id,lease_id,file_id,attached_by) VALUES($1,$2,$3,$4)',
          [ctx.accountId, id, fileId, ctx.userId],
        );
        return {};
      },
      'Private lease document attached',
    );
  }
  async moveout(ctx: Context, id: string) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      const l = await this.row(tx, ctx, id);
      await this.allow(tx, ctx, readCodes, l);
      const m = (
        await tx.query(
          'SELECT id,notice_on::text AS "noticeOn",intended_vacating_on::text AS "intendedVacatingOn",actual_vacating_on::text AS "actualVacatingOn",inspection_state AS "inspectionState",keys_returned AS "keysReturned",notes,state,version FROM move_outs WHERE account_id=$1 AND lease_id=$2',
          [ctx.accountId, id],
        )
      ).rows[0];
      if (!m) return null;
      const checks = (
        await tx.query(
          'SELECT check_code AS code,state,source_version AS "sourceVersion",notes FROM move_out_checks WHERE account_id=$1 AND move_out_id=$2 ORDER BY check_code',
          [ctx.accountId, m.id],
        )
      ).rows;
      const completionAvailable =
        checks.length === 7 && checks.every((c: any) => c.state === 'reviewed');
      return { ...m, checks, completionAvailable };
    }, ctx.accountId);
  }
  saveMoveout(
    ctx: Context,
    id: string,
    input: z.infer<typeof moveOutInput>,
    v: number,
    key: string,
    r: string,
  ) {
    return this.action(
      ctx,
      id,
      'moveout_recorded',
      'moveouts.manage',
      input,
      v,
      key,
      r,
      async (tx, l) => {
        if (l.storedState !== 'active')
          throw conflict('Only a committed lease can start move-out review.');
        const m =
          tx.dialect === 'mariadb'
            ? (await tx.query(
                `INSERT INTO move_outs(id,account_id,lease_id,notice_on,intended_vacating_on,actual_vacating_on,inspection_state,keys_returned,notes)
                 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
                 ON DUPLICATE KEY UPDATE notice_on=VALUES(notice_on),intended_vacating_on=VALUES(intended_vacating_on),actual_vacating_on=VALUES(actual_vacating_on),inspection_state=VALUES(inspection_state),keys_returned=VALUES(keys_returned),notes=VALUES(notes),version=version+1`,
                [
                  randomUUID(),
                  ctx.accountId,
                  id,
                  input.noticeOn,
                  input.intendedVacatingOn,
                  input.actualVacatingOn,
                  input.inspectionState,
                  input.keysReturned,
                  input.notes,
                ],
              ),
              (await tx.query('SELECT id FROM move_outs WHERE account_id=$1 AND lease_id=$2', [ctx.accountId, id])).rows[0])
            : (
                await tx.query(
                  `INSERT INTO move_outs(account_id,lease_id,notice_on,intended_vacating_on,actual_vacating_on,inspection_state,keys_returned,notes)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(account_id,lease_id) DO UPDATE SET notice_on=excluded.notice_on,intended_vacating_on=excluded.intended_vacating_on,actual_vacating_on=excluded.actual_vacating_on,inspection_state=excluded.inspection_state,keys_returned=excluded.keys_returned,notes=excluded.notes,version=move_outs.version+1 RETURNING id`,
                  [
                    ctx.accountId,
                    id,
                    input.noticeOn,
                    input.intendedVacatingOn,
                    input.actualVacatingOn,
                    input.inspectionState,
                    input.keysReturned,
                    input.notes,
                  ],
                )
              ).rows[0];
        for (const code of [
          'final_rent',
          'credit',
          'advance',
          'deposit',
          'authorization',
          'remaining_debt',
          'availability',
        ]) {
          const ready =
            code === 'availability' &&
            input.actualVacatingOn &&
            input.inspectionState === 'ready' &&
            input.keysReturned;
          if (tx.dialect === 'mariadb') {
            await tx.query(
              `INSERT INTO move_out_checks(account_id,move_out_id,check_code,state,source_version,notes,reviewed_by,reviewed_at)
               VALUES($1,$2,$3,$4,$5,$6,$7,CASE WHEN $7 IS NULL THEN NULL ELSE UTC_TIMESTAMP(6) END)
               ON DUPLICATE KEY UPDATE state=VALUES(state),source_version=VALUES(source_version),notes=VALUES(notes),reviewed_by=VALUES(reviewed_by),reviewed_at=VALUES(reviewed_at)`,
              [
                ctx.accountId,
                m.id,
                code,
                code === 'availability' ? (ready ? 'reviewed' : 'pending') : 'blocked',
                v + 1,
                code === 'availability'
                  ? 'Operational review only; financial completion still required.'
                  : 'Requires the actual billing/funds/deposit and financial-closure modules in later phases.',
                ready ? ctx.userId : null,
              ],
            );
          } else {
            await tx.query(
              `INSERT INTO move_out_checks(account_id,move_out_id,check_code,state,source_version,notes,reviewed_by,reviewed_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,CASE WHEN $7::uuid IS NULL THEN NULL ELSE clock_timestamp() END)
     ON CONFLICT(account_id,move_out_id,check_code) DO UPDATE SET state=excluded.state,source_version=excluded.source_version,notes=excluded.notes,reviewed_by=excluded.reviewed_by,reviewed_at=excluded.reviewed_at`,
              [
                ctx.accountId,
                m.id,
                code,
                code === 'availability' ? (ready ? 'reviewed' : 'pending') : 'blocked',
                v + 1,
                code === 'availability'
                  ? 'Operational review only; financial completion still required.'
                  : 'Requires the actual billing/funds/deposit and financial-closure modules in later phases.',
                ready ? ctx.userId : null,
              ],
            );
          }
        }
        return {
          data: { id: m.id, leaseId: id, version: v + 1, state: 'awaiting_financial_modules' },
        };
      },
      'Move-out operational review recorded',
    );
  }
  completeMoveout(
    ctx: Context,
    id: string,
    input: { reason: string },
    v: number,
    key: string,
    r: string,
  ) {
    return this.action(
      ctx,
      id,
      'moveout_completed',
      'moveouts.manage',
      input,
      v,
      key,
      r,
      async () => {
        throw conflict(
          'Final charges, credit, advance, deposit and debt must be reviewed by the later financial modules. Lease closure is unavailable; occupancy remains protected.',
        );
      },
      input.reason,
    );
  }
}
