import { randomUUID } from 'node:crypto';
import { isoString, localDate, setPropertyDateContext, type SqlClient } from './sql.js';
import type { z } from 'zod';
import type { DatabaseAdapter } from './database.js';
import type { Context } from './auth.js';
import { Commands, type CommandAudit } from './commands.js';
import { Policy } from './policy.js';
import {canAddUnit, CapacityDenied, recordCapacityDenial} from './plan-features.js';
import { bad, denied, missing, conflict, unauthorized, Problem } from './errors.js';
import {
  decimalUnits,
  propertyInput,
  propertyCreateInput,
  unitInput,
  arrangementInput,
  activationInput,
  reservationInput,
  propertyFilter,
  roomFilter,
} from './property-contracts.js';
type PropertyInput = z.infer<typeof propertyInput>;
type PropertyCreateInput = z.infer<typeof propertyCreateInput>;
type UnitInput = z.infer<typeof unitInput>;
type ArrangementInput = z.infer<typeof arrangementInput>;
type ReservationInput = z.infer<typeof reservationInput>;
type Filter = z.infer<typeof propertyFilter>;
const propertyColumns =
  'p.id,p.name,p.property_type AS "propertyType",p.address_line1 AS "addressLine1",p.city,p.district,p.country_code AS "countryCode",p.currency,p.timezone,p.total_floors AS "totalFloors",p.total_parking_slots AS "totalParkingSlots",p.state,p.version';
const unitColumns =
  'u.id,u.property_id AS "propertyId",u.name,u.floor_wing AS "floorWing",u.room_type AS "roomType",u.bedrooms,u.bathrooms::text,u.base_rent::text AS "baseRent",u.default_deposit::text AS "defaultDeposit",u.currency,u.state,u.version';
const arrangementColumns =
  'id,effective_from::text AS "effectiveFrom",effective_to::text AS "effectiveTo",state,version,activated_at AS "activatedAt"';
const reserveColumns =
  `r.id,r.unit_id AS "unitId",r.tenant_id AS "tenantId",t.full_name AS "tenantName",
   r.start_on::text AS "startOn",r.end_exclusive::text AS "endExclusive",r.expires_at AS "expiresAt",
   CASE WHEN r.state='active' AND r.expires_at<=now() THEN 'expired' ELSE r.state END AS state,r.reason,r.version`;
const readCodes = ['properties.read', 'properties.manage', 'ownership.activate'];

function propertyRecordCheck(account: string, property: string) {
  const tables = ['units', 'leases', 'unit_reservations', 'rent_invoices', 'payments', 'property_expenses', 'issued_reports'];
  return [...tables.map((table) => `EXISTS(SELECT 1 FROM ${table} WHERE account_id=${account} AND property_id=${property})`),
    `EXISTS(SELECT 1 FROM files WHERE account_id=${account} AND parent_id=${property})`].join(' OR ');
}

function listDeleteBlocker(dialect: SqlClient['dialect']) {
  const parking = dialect === 'mariadb'
    ? ' OR EXISTS(SELECT 1 FROM parking_bookings b WHERE b.account_id=p.account_id AND b.property_id=p.id)'
    : '';
  return `CASE WHEN ${propertyRecordCheck('p.account_id', 'p.id')}${parking} THEN 'records'
    WHEN EXISTS(SELECT 1 FROM ownership_arrangements a WHERE a.account_id=p.account_id AND a.property_id=p.id) THEN 'ownership'
    ELSE NULL END AS "deleteBlocker"`;
}
export class PropertiesService {
  readonly commands: Commands;
  readonly policy = new Policy();
  constructor(readonly db: DatabaseAdapter) {
    this.commands = new Commands(db);
  }
  async scope(tx: SqlClient, ctx: Context, write = false) {
    if (!ctx.accountId) throw denied();
    const root = (
      await tx.query(
        "SELECT * FROM landlord_accounts WHERE id=$1 AND state='active' " +
          (write ? 'FOR UPDATE' : 'FOR SHARE'),
        [ctx.accountId],
      )
    ).rows[0];
    if (!root) throw missing();
    const actor = await tx.query(
      "SELECT u.id FROM users u JOIN session_families f ON f.user_id=u.id WHERE u.id=$1 AND u.status='active' AND u.credential_state='ready' AND u.auth_version=$2 AND f.id=$3 AND f.revoked_at IS NULL AND f.expires_at>now() FOR SHARE OF u,f",
      [ctx.userId, ctx.authVersion, ctx.familyId],
    );
    if (!actor.rowCount) throw unauthorized();
    await this.policy.principal(tx, ctx);
    if (ctx.contextType !== 'membership') throw denied();
    return root;
  }
  async can(tx: SqlClient, ctx: Context, codes: string[], id?: string) {
    const root = (
      await tx.query('SELECT principal_user_id FROM landlord_accounts WHERE id=$1', [ctx.accountId])
    ).rows[0];
    if (ctx.isSuperAdmin || (ctx.role === 'landlord' && root?.principal_user_id === ctx.userId)) return true;
    return Boolean(
      (
        await tx.query(
          'SELECT 1 FROM membership_grants WHERE account_id=$1 AND membership_id=$2 AND permission_code=ANY($3::text[]) AND (resource_id IS NULL OR resource_id=$4::uuid) LIMIT 1',
          [ctx.accountId, ctx.contextId, codes, id ?? null],
        )
      ).rowCount,
    );
  }
  async allow(tx: SqlClient, ctx: Context, codes: string[], id?: string) {
    if (!(await this.can(tx, ctx, codes, id))) throw denied();
  }
  async property(tx: SqlClient, ctx: Context, id: string, write = false) {
    const row =
      tx.dialect === 'mariadb'
        ? (
            await tx.query(
              'SELECT ' +
                propertyColumns +
                ' FROM properties p WHERE p.account_id=$1 AND p.id=$2 ' +
                (write ? 'FOR UPDATE' : ''),
              [ctx.accountId, id],
            )
          ).rows[0]
        : (
            await tx.query(
              'SELECT ' +
                propertyColumns +
                ', (now() AT TIME ZONE p.timezone)::date::text AS today FROM properties p WHERE p.account_id=$1 AND p.id=$2 ' +
                (write ? 'FOR UPDATE OF p' : ''),
              [ctx.accountId, id],
            )
          ).rows[0];
    if (!row) throw missing();
    if (tx.dialect === 'mariadb') row.today = localDate(row.timezone);
    return row;
  }
  version(actual: number, expected: number) {
    if (actual !== expected)
      throw new Problem(412, 'STALE_VERSION', 'Reload the record before making this change.');
  }
  mutable(row: { state: string }) {
    if (row.state === 'archived') throw conflict('Archived records cannot be changed.');
  }
  async checked<T>(promise: Promise<T>): Promise<T> {
    try {
      return await promise;
    } catch (e) {
      if (e instanceof Problem) throw e;
      const code = (e as { code?: string }).code;
      if (code === '23P01')
        throw conflict(
          'The effective interval overlaps another committed record. Reload and choose a nonconflicting interval.',
        );
      if (code === '23505')
        throw conflict('This record already exists. Room names must be unique within a building.');
      if (code === '23514' || code === '23503')
        throw conflict(
          'The change conflicts with protected ownership, currency, reservation or account history.',
        );
      if (code === '40P01' || code === '40001')
        throw conflict(
          'A concurrent change was detected. Refresh and retry with the same request.',
        );
      throw e;
    }
  }
  async capabilities(ctx: Context) {
    return this.db.tx(async (tx) => {
      const root = await this.scope(tx, ctx);
      const any = (
        await tx.query(
          'SELECT 1 FROM membership_grants WHERE account_id=$1 AND membership_id=$2 AND permission_code=ANY($3::text[]) LIMIT 1',
          [ctx.accountId, ctx.contextId, readCodes],
        )
      ).rowCount;
      const ownershipParties = (
        await tx.query(
          `SELECT DISTINCT o.id,o.legal_name AS "legalName" FROM ownership_parties o
        JOIN ownership_shares s ON s.account_id=o.account_id AND s.party_id=o.id
        JOIN ownership_arrangements a ON a.account_id=s.account_id AND a.id=s.arrangement_id
        JOIN properties p ON p.account_id=a.account_id AND p.id=a.property_id
        WHERE o.account_id=$1 AND a.state IN('active','retired') AND
        ($2::boolean OR EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=p.account_id AND g.membership_id=$3 AND g.permission_code=ANY($4::text[]) AND (g.resource_id IS NULL OR g.resource_id=p.id)))
        ORDER BY o.legal_name,o.id`,
          [
            ctx.accountId,
            Boolean(ctx.isSuperAdmin) || (ctx.role === 'landlord' && root.principal_user_id === ctx.userId),
            ctx.contextId,
            readCodes,
          ],
        )
      ).rows;
      return {
        readProperties:
          Boolean(ctx.isSuperAdmin) || (ctx.role === 'landlord' && root.principal_user_id === ctx.userId) || Boolean(any),
        createProperty: await this.can(tx, ctx, ['properties.manage']),
        canAutoActivateSoleOwner: Boolean(await this.soleParty(tx, ctx, root)),
        landlordPartyId: root.landlord_party_id,
        ownershipParties,
        currencies: (
          await tx.query('SELECT code,minor_units AS "minorUnits" FROM currencies ORDER BY code')
        ).rows,
      };
    }, ctx.accountId);
  }
  async flags(tx: SqlClient, ctx: Context, id: string) {
    return {
      manage: await this.can(tx, ctx, ['properties.manage'], id),
      manageOwnership: await this.can(tx, ctx, ['ownership.activate'], id),
    };
  }
  async list(ctx: Context, f: Filter) {
    return this.db.tx(async (tx) => {
      const root = await this.scope(tx, ctx);
      const principal = Boolean(ctx.isSuperAdmin) || (ctx.role === 'landlord' && root.principal_user_id === ctx.userId);
      const canReadAll = await this.can(tx, ctx, readCodes);
      if (tx.dialect === 'mariadb') {
        const baseRows = (
          await tx.query(
            'SELECT ' +
              propertyColumns +
              `,
      ($7 OR EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=p.account_id AND g.membership_id=$5 AND g.permission_code='properties.manage' AND (g.resource_id IS NULL OR g.resource_id=p.id))) AS manage,
      ($7 OR EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=p.account_id AND g.membership_id=$5 AND g.permission_code='ownership.activate' AND (g.resource_id IS NULL OR g.resource_id=p.id))) AS "manageOwnership",
      ${listDeleteBlocker(tx.dialect)}
      FROM properties p
      WHERE p.account_id=$1 AND ($2 IS NULL OR p.id>$2)
      AND ($3 OR p.state<>'archived')
      AND ($4 IS NULL OR LOCATE(LOWER($4), LOWER(CONCAT(p.address_line1,' ',p.city,' ',p.district)))>0)
      AND ($8 OR EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=p.account_id AND g.membership_id=$5 AND g.permission_code=ANY($6::text[]) AND (g.resource_id IS NULL OR g.resource_id=p.id)))
      ORDER BY p.id LIMIT 100`,
            [
              ctx.accountId,
              f.after ?? null,
              f.includeArchived === 'true',
              f.location ?? null,
              ctx.contextId,
              readCodes,
              principal,
              canReadAll,
            ],
          )
        ).rows;
        const result: any[] = [];
        for (const p of baseRows) {
          const day = f.asOf ?? localDate(p.timezone);
          if (f.ownerId) {
            const owned = await tx.query(
              `SELECT 1 FROM ownership_arrangements a JOIN ownership_shares s ON s.account_id=a.account_id AND s.arrangement_id=a.id
               WHERE a.account_id=$1 AND a.property_id=$2 AND a.state IN('active','retired') AND s.party_id=$3
                 AND a.effective_from<=$4 AND (a.effective_to IS NULL OR a.effective_to>$4) LIMIT 1`,
              [ctx.accountId, p.id, f.ownerId, day],
            );
            if (!owned.rowCount) continue;
          }
          const ownership =
            (
              await tx.query(
                `SELECT (SELECT COUNT(*) FROM ownership_shares s WHERE s.account_id=a.account_id AND s.arrangement_id=a.id) AS share_count
                 FROM ownership_arrangements a
                 WHERE a.account_id=$1 AND a.property_id=$2 AND a.state IN('active','retired')
                   AND a.effective_from<=$3 AND (a.effective_to IS NULL OR a.effective_to>$3) LIMIT 1`,
                [ctx.accountId, p.id, day],
              )
            ).rows[0];
          const unitList = await this.unitRows(tx, ctx, p.id, day);
          const activeUnits = unitList.filter((u: any) => u.state === 'active');
          const units = activeUnits.length;
          const reserved = activeUnits.filter((u: any) => u.occupancy === 'reserved').length;
          const occupied = activeUnits.filter((u: any) => u.occupancy === 'occupied').length;
          const vacant = units - reserved - occupied;
          if (
            f.occupancy &&
            !(
              (f.occupancy === 'vacant' && vacant > 0) ||
              (f.occupancy === 'reserved' && reserved > 0) ||
              (f.occupancy === 'occupied' && occupied > 0)
            )
          )
            continue;
          result.push({
            ...p,
            manage: Boolean(p.manage),
            manageOwnership: Boolean(p.manageOwnership),
            ownershipReady: Boolean(ownership),
            ownershipMode: ownership ? Number(ownership.share_count) > 1 ? 'joint' : 'sole' : null,
            deleteBlocker: p.manage ? p.deleteBlocker : null,
            units,
            vacant,
            reserved,
            occupied,
          });
        }
        return {
          items: result,
          nextAfter: baseRows.length === 100 ? baseRows.at(-1)!.id : null,
          canCreate: principal || (await this.can(tx, ctx, ['properties.manage'])),
          currencies: (
            await tx.query('SELECT code,minor_units AS "minorUnits" FROM currencies ORDER BY code')
          ).rows,
        };
      }
      const rows = (
        await tx.query(
          'SELECT ' +
            propertyColumns +
            `,
    n.units,(n.units-n.reserved-n.occupied) AS vacant,n.reserved,n.occupied,
    ($10::boolean OR EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=p.account_id AND g.membership_id=$8 AND g.permission_code='properties.manage' AND (g.resource_id IS NULL OR g.resource_id=p.id))) AS manage,
    ($10::boolean OR EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=p.account_id AND g.membership_id=$8 AND g.permission_code='ownership.activate' AND (g.resource_id IS NULL OR g.resource_id=p.id))) AS "manageOwnership",
    (owner.mode IS NOT NULL) AS "ownershipReady", owner.mode AS "ownershipMode", ${listDeleteBlocker(tx.dialect)}
    FROM properties p LEFT JOIN LATERAL (
      SELECT CASE WHEN (SELECT COUNT(*) FROM ownership_shares s WHERE s.account_id=a.account_id AND s.arrangement_id=a.id)>1 THEN 'joint' ELSE 'sole' END AS mode
      FROM ownership_arrangements a WHERE a.account_id=p.account_id AND a.property_id=p.id AND a.state IN('active','retired')
      AND a.effective_from<=COALESCE($7::date,(now() AT TIME ZONE p.timezone)::date)
      AND (a.effective_to IS NULL OR a.effective_to>COALESCE($7::date,(now() AT TIME ZONE p.timezone)::date)) LIMIT 1
    ) owner ON true CROSS JOIN LATERAL(
     SELECT count(*)::int AS units,count(*) FILTER(WHERE unit_occupancy(u.account_id,u.id,COALESCE($7::date,(now() AT TIME ZONE p.timezone)::date))='reserved')::int AS reserved,count(*) FILTER(WHERE unit_occupancy(u.account_id,u.id,COALESCE($7::date,(now() AT TIME ZONE p.timezone)::date))='occupied')::int AS occupied
     FROM units u WHERE u.account_id=p.account_id AND u.property_id=p.id AND u.state='active'
    ) n
    WHERE p.account_id=$1 AND ($2::uuid IS NULL OR p.id>$2::uuid)
    AND ($3::boolean OR p.state<>'archived')
    AND ($4::text IS NULL OR position(lower($4) in lower(p.address_line1||' '||p.city||' '||p.district))>0)
    AND ($5::uuid IS NULL OR EXISTS(SELECT 1 FROM ownership_arrangements a JOIN ownership_shares s ON s.account_id=a.account_id AND s.arrangement_id=a.id WHERE a.account_id=p.account_id AND a.property_id=p.id AND a.state IN('active','retired') AND s.party_id=$5 AND a.effective_from<=COALESCE($7::date,(now() AT TIME ZONE p.timezone)::date) AND (a.effective_to IS NULL OR a.effective_to>COALESCE($7::date,(now() AT TIME ZONE p.timezone)::date))))
    AND ($6::boolean OR EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=p.account_id AND g.membership_id=$8 AND g.permission_code=ANY($9::text[]) AND (g.resource_id IS NULL OR g.resource_id=p.id)))
    AND ($11::text IS NULL OR ($11='vacant' AND n.units>n.reserved+n.occupied) OR ($11='reserved' AND n.reserved>0) OR ($11='occupied' AND n.occupied>0))
    ORDER BY p.id LIMIT 100`,
          [
            ctx.accountId,
            f.after ?? null,
            f.includeArchived === 'true',
            f.location ?? null,
            f.ownerId ?? null,
            canReadAll,
            f.asOf ?? null,
            ctx.contextId,
            readCodes,
            principal,
            f.occupancy ?? null,
          ],
        )
      ).rows;
      return {
        items: rows.map((p) => ({ ...p, deleteBlocker: p.manage ? p.deleteBlocker : null })),
        nextAfter: rows.length === 100 ? rows.at(-1)!.id : null,
      };
    }, ctx.accountId);
  }
  async detail(ctx: Context, id: string) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      const p = await this.property(tx, ctx, id);
      await this.allow(tx, ctx, readCodes, id);
      return { ...p, ...(await this.flags(tx, ctx, id)) };
    }, ctx.accountId);
  }
  private async soleParty(
    tx: SqlClient,
    ctx: Context,
    root: { principal_user_id: string; landlord_party_id: string | null },
  ) {
    if ((!ctx.isSuperAdmin && (ctx.role !== 'landlord' || root.principal_user_id !== ctx.userId)) || !root.landlord_party_id)
      return null;
    const parties = (await tx.query(
      'SELECT id,state FROM ownership_parties WHERE account_id=$1 ORDER BY id LIMIT 2',
      [ctx.accountId],
    )).rows;
    if (parties.length !== 1 || parties[0].id !== root.landlord_party_id || parties[0].state !== 'active')
      return null;
    const coowners = await tx.query(
      "SELECT 1 FROM memberships WHERE account_id=$1 AND role_code='coowner' AND state IN ('invited','active') LIMIT 1",
      [ctx.accountId],
    );
    if (coowners.rowCount) return null;
    return root.landlord_party_id;
  }

  private async activateNewSoleBuilding(tx: SqlClient, ctx: Context, id: string, timezone: string) {
    const root = await this.scope(tx, ctx, true);
    const partyId = await this.soleParty(tx, ctx, root);
    if (!partyId)
      return { warning: 'Set up this building’s owners in the Ownership tab before activating it.' };

    await tx.query('SAVEPOINT activate_new_building');
    try {
      await this.allow(tx, ctx, ['ownership.activate'], id);
      await this.allow(tx, ctx, ['properties.manage'], id);
      const building = (await tx.query(
        'SELECT created_at FROM properties WHERE account_id=$1 AND id=$2', [ctx.accountId, id],
      )).rows[0];
      const arrangementId = randomUUID();
      const reason = 'Initial sole ownership recorded when saving the building';
      const draft = await this.saveOwnershipDraft(tx, ctx, id, arrangementId, {
        effectiveFrom: localDate(timezone, new Date(isoString(building.created_at))),
        effectiveTo: null,
        shares: [{ partyId, percentage: '100' }],
      });
      const ownership = await this.commitOwnership(tx, ctx, id, arrangementId, {}, draft.data.version);
      const property = await this.property(tx, ctx, id);
      const activated = await this.activateInTransaction(
        tx, ctx, id, property.version, 'Initial building activated after recording sole ownership',
      );
      await tx.query('RELEASE SAVEPOINT activate_new_building');
      const audit: CommandAudit[] = [
        { ...draft, safeChange: { ...draft.safeChange, reason } },
        { ...ownership, safeChange: { ...ownership.safeChange, reason } },
        activated,
      ];
      return { audit };
    } catch (error) {
      // If the connection or transaction itself failed, rollback propagates and the whole create can be safely retried.
      await tx.query('ROLLBACK TO SAVEPOINT activate_new_building');
      await tx.query('RELEASE SAVEPOINT activate_new_building');
      const warning = error instanceof Problem ? error.message :
        'Automatic ownership setup could not be completed. Open Ownership to review and activate the building.';
      return { warning };
    }
  }

  async create(ctx: Context, input: PropertyCreateInput, key: string, requestId: string) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'properties.create',
        key,
        input,
        async (tx) => {
          await this.scope(tx, ctx, true);
          await this.allow(tx, ctx, ['properties.manage']);
        },
        async (tx) => {
          if (
            !(await tx.query('SELECT code FROM currencies WHERE code=$1', [input.currency]))
              .rowCount
          )
            throw bad('Select a configured currency.');
          const id = randomUUID();
          await tx.query(
            "INSERT INTO protected_resources(id,account_id,parent_kind,display_name,access_class) VALUES($1,$2,'property',$3,'staff')",
            [id, ctx.accountId, input.name],
          );
          await setPropertyDateContext(tx, input.timezone);
          await tx.query(
            'INSERT INTO properties(id,account_id,name,property_type,address_line1,city,district,country_code,currency,timezone,total_floors,total_parking_slots) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
            [
              id,
              ctx.accountId,
              input.name,
              input.propertyType,
              input.addressLine1,
              input.city ?? '',
              input.district ?? '',
              input.countryCode,
              input.currency,
              input.timezone,
              input.totalFloors ?? null,
              input.totalParkingSlots ?? null,
            ],
          );
          const setup = input.autoActivateSoleOwner
            ? await this.activateNewSoleBuilding(tx, ctx, id, input.timezone)
            : null;
          const property = await this.property(tx, ctx, id);
          return {
            data: setup?.warning ? { ...property, activationWarning: setup.warning } : property,
            action: 'property.created',
            targetType: 'property',
            targetId: id,
            additionalAudit: setup?.audit,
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
    input: PropertyInput,
    version: number,
    key: string,
    requestId: string,
  ) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'properties.edit:' + id,
        key,
        { input, version },
        async (tx) => {
          await this.scope(tx, ctx, true);
          await this.allow(tx, ctx, ['properties.manage'], id);
        },
        async (tx) => {
          const row = await this.property(tx, ctx, id, true);
          this.version(row.version, version);
          this.mutable(row);
          await setPropertyDateContext(tx, input.timezone);
          await tx.query(
            'UPDATE properties SET name=$3,property_type=$4,address_line1=$5,city=COALESCE($6,city),district=COALESCE($7,district),country_code=$8,currency=$9,timezone=$10,total_floors=COALESCE($11,total_floors),total_parking_slots=COALESCE($12,total_parking_slots),version=version+1 WHERE account_id=$1 AND id=$2',
            [
              ctx.accountId,
              id,
              input.name,
              input.propertyType,
              input.addressLine1,
              input.city ?? null,
              input.district ?? null,
              input.countryCode,
              input.currency,
              input.timezone,
              input.totalFloors ?? null,
              input.totalParkingSlots ?? null,
            ],
          );
          await tx.query(
            'UPDATE protected_resources SET display_name=$3,version=version+1 WHERE account_id=$1 AND id=$2',
            [ctx.accountId, id, input.name],
          );
          return {
            data: await this.property(tx, ctx, id),
            action: 'property.updated',
            targetType: 'property',
            targetId: id,
            safeChange: { previousVersion: version, fields: Object.keys(input) },
          };
        },
      ),
    );
  }
  private async activateInTransaction(tx: SqlClient, ctx: Context, id: string, version: number, reason: string) {
    const row = await this.property(tx, ctx, id, true);
    this.version(row.version, version);
    this.mutable(row);
    await setPropertyDateContext(tx, row.timezone, row.today);
    await tx.query(
      "UPDATE properties SET state='active',version=version+1 WHERE account_id=$1 AND id=$2",
      [ctx.accountId, id],
    );
    return {
      data: await this.property(tx, ctx, id),
      action: 'property.active',
      targetType: 'property',
      targetId: id,
      safeChange: { reason, previousVersion: version },
    };
  }

  async activate(
    ctx: Context,
    id: string,
    version: number,
    reason: string,
    key: string,
    requestId: string,
  ) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'properties.active:' + id,
        key,
        { version, reason },
        async (tx) => {
          await this.scope(tx, ctx, true);
          await this.allow(tx, ctx, ['properties.manage'], id);
        },
        (tx) => this.activateInTransaction(tx, ctx, id, version, reason),
      ),
    );
  }
  async unitRows(tx: SqlClient, ctx: Context, propertyId: string, asOf?: string) {
    if (tx.dialect === 'mariadb') {
      const prop = (
        await tx.query('SELECT timezone FROM properties WHERE account_id=$1 AND id=$2', [
          ctx.accountId,
          propertyId,
        ])
      ).rows[0];
      const day = asOf ?? (prop ? localDate(prop.timezone) : localDate('UTC'));
      return (
        await tx.query(
          'SELECT ' +
            unitColumns +
            `,
     CASE
       WHEN EXISTS(SELECT 1 FROM occupancy_blocks b WHERE b.account_id=u.account_id AND b.unit_id=u.id AND b.block_state='committed' AND b.lease_id IS NOT NULL AND b.start_on<=$3 AND (b.end_exclusive IS NULL OR b.end_exclusive>$3)) THEN 'occupied'
       WHEN EXISTS(SELECT 1 FROM occupancy_blocks b JOIN unit_reservations r ON r.account_id=b.account_id AND r.id=b.reservation_id WHERE b.account_id=u.account_id AND b.unit_id=u.id AND b.block_state='committed' AND b.reservation_id IS NOT NULL AND r.state='active' AND r.expires_at>UTC_TIMESTAMP(6) AND b.start_on<=$3 AND (b.end_exclusive IS NULL OR b.end_exclusive>$3)) THEN 'reserved'
       ELSE 'vacant'
     END AS occupancy
     FROM units u WHERE u.account_id=$1 AND u.property_id=$2 ORDER BY LOWER(u.name),u.id`,
          [ctx.accountId, propertyId, day],
        )
      ).rows;
    }
    return (
      await tx.query(
        'SELECT ' +
          unitColumns +
          `,
   unit_occupancy(u.account_id,u.id,COALESCE($3::date,(now() AT TIME ZONE p.timezone)::date)) AS occupancy
   FROM units u JOIN properties p ON p.account_id=u.account_id AND p.id=u.property_id WHERE u.account_id=$1 AND u.property_id=$2 ORDER BY lower(u.name),u.id`,
        [ctx.accountId, propertyId, asOf ?? null],
      )
    ).rows;
  }
  async units(ctx: Context, propertyId: string, asOf?: string) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      await this.property(tx, ctx, propertyId);
      await this.allow(tx, ctx, readCodes, propertyId);
      return this.unitRows(tx, ctx, propertyId, asOf);
    }, ctx.accountId);
  }
  async listRooms(ctx: Context, f: z.infer<typeof roomFilter>) {
    return this.db.tx(async (tx) => {
      const root = await this.scope(tx, ctx);
      const principal = Boolean(ctx.isSuperAdmin) || (ctx.role === 'landlord' && root.principal_user_id === ctx.userId);
      const canReadAll = principal || (await this.can(tx, ctx, readCodes));
      const includeArchived = f.includeArchived === 'true';
      const isCoowner = ctx.role === 'coowner';
      const propRows = (
        await tx.query(
          `SELECT p.id, p.name, p.state, p.currency, p.timezone,
            ($5 OR EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=p.account_id AND g.membership_id=$3 AND g.permission_code='properties.manage' AND (g.resource_id IS NULL OR g.resource_id=p.id))) AS manage,
            ($5 OR (NOT $7 AND EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=p.account_id AND g.membership_id=$3 AND g.permission_code IN('leases.read','leases.manage','tenants.read','moveouts.manage') AND (g.resource_id IS NULL OR g.resource_id=p.id)))) AS can_read_leases,
            ($5 OR (NOT $7 AND EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=p.account_id AND g.membership_id=$3 AND g.permission_code='leases.manage' AND (g.resource_id IS NULL OR g.resource_id=p.id)))) AS can_manage_leases,
            ($5 OR (NOT $7 AND EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=p.account_id AND g.membership_id=$3 AND g.permission_code='moveouts.manage' AND (g.resource_id IS NULL OR g.resource_id=p.id)))) AS can_manage_moveouts
           FROM properties p
           WHERE p.account_id=$1
             AND ($2 IS NULL OR p.id=$2)
             AND ($8 OR p.state<>'archived')
             AND ($6 OR EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=p.account_id AND g.membership_id=$3 AND g.permission_code=ANY($4::text[]) AND (g.resource_id IS NULL OR g.resource_id=p.id)))
           ORDER BY LOWER(p.name), p.id`,
          [
            ctx.accountId,
            f.propertyId ?? null,
            ctx.contextId,
            readCodes,
            principal,
            canReadAll,
            isCoowner,
            includeArchived,
          ],
        )
      ).rows;

      const items: Array<Record<string, unknown>> = [];
      const q = (f.search ?? '').trim().toLowerCase();

      for (const p of propRows) {
        const day = localDate(p.timezone);
        const rawUnits = await this.unitRows(tx, ctx, p.id, day);
        const visibleUnits = rawUnits.filter((u: any) => includeArchived || u.state !== 'archived');
        if (!visibleUnits.length) continue;

        const canReadLeases = Boolean(p.can_read_leases);
        const activeByUnit = new Map<
          string,
          { leaseId: string; tenantName: string; endExclusive: string | null; moveOutStarted: boolean }
        >();
        const draftByUnit = new Map<string, string>();

        const activeLeases = (
          await tx.query(
            `SELECT l.id, l.unit_id, l.end_exclusive, t.full_name AS tenant_name,
                    EXISTS(SELECT 1 FROM move_outs m WHERE m.account_id=l.account_id AND m.lease_id=l.id) AS move_out_started
             FROM leases l
             JOIN tenants t ON t.account_id=l.account_id AND t.id=l.tenant_id
             WHERE l.account_id=$1 AND l.property_id=$2 AND l.state='active'
             ORDER BY l.created_at DESC, l.id DESC`,
            [ctx.accountId, p.id],
          )
        ).rows;
        for (const row of activeLeases) {
          if (!activeByUnit.has(row.unit_id)) {
            const endStr = row.end_exclusive
              ? row.end_exclusive instanceof Date
                ? row.end_exclusive.toISOString().slice(0, 10)
                : String(row.end_exclusive).slice(0, 10)
              : null;
            activeByUnit.set(row.unit_id, {
              leaseId: row.id,
              tenantName: row.tenant_name,
              endExclusive: endStr,
              moveOutStarted: Boolean(row.move_out_started),
            });
          }
        }

        if (canReadLeases) {
          const draftLeases = (
            await tx.query(
              `SELECT l.id, l.unit_id
               FROM leases l
               WHERE l.account_id=$1 AND l.property_id=$2 AND l.state='draft'
               ORDER BY l.created_at DESC, l.id DESC`,
              [ctx.accountId, p.id],
            )
          ).rows;
          for (const row of draftLeases) {
            if (!draftByUnit.has(row.unit_id)) draftByUnit.set(row.unit_id, row.id);
          }
        }

        for (const u of visibleUnits) {
          const roomType = (u.roomType ?? 'apartment') as 'apartment' | 'shop' | 'office';
          if (f.roomType && roomType !== f.roomType) continue;

          const activeLease = activeByUnit.get(u.id) ?? null;
          // An active lease that has not completed move-out remains physically occupied even past nominal end date.
          const effectiveOccupancy = activeLease ? 'occupied' : (u.occupancy as string);
          if (f.occupancy && (u.state === 'archived' || effectiveOccupancy !== f.occupancy)) continue;

          const currentTenantName = canReadLeases && activeLease ? activeLease.tenantName : null;
          const activeLeaseId = canReadLeases && activeLease ? activeLease.leaseId : null;
          const moveOutStarted = canReadLeases && activeLease ? activeLease.moveOutStarted : false;
          const leaseExpiredOccupied = Boolean(
            canReadLeases && activeLease?.endExclusive && activeLease.endExclusive <= day,
          );
          const draftLeaseId = canReadLeases ? (draftByUnit.get(u.id) ?? null) : null;

          if (q) {
            const haystack = [u.name, p.name, u.floorWing, roomType, currentTenantName]
              .filter(Boolean)
              .join(' ')
              .toLowerCase();
            if (!haystack.includes(q)) continue;
          }

          items.push({
            ...u,
            roomType,
            occupancy: effectiveOccupancy,
            propertyName: p.name,
            propertyState: p.state,
            propertyTimezone: p.timezone,
            manage: Boolean(p.manage),
            canAssignLease: Boolean(p.can_manage_leases),
            canMoveOut: Boolean(p.can_manage_moveouts),
            currentTenantName,
            activeLeaseId,
            activeLeaseEndExclusive: canReadLeases && activeLease ? activeLease.endExclusive : null,
            moveOutStarted,
            leaseExpiredOccupied,
            draftLeaseId,
          });
        }
      }

      return { items };
    }, ctx.accountId);
  }
  async checkMoney(tx: SqlClient, currency: string, input: UnitInput) {
    const precision = (
      await tx.query('SELECT minor_units FROM currencies WHERE code=$1', [currency])
    ).rows[0]?.minor_units;
    if (precision === undefined) throw bad('Select a configured currency.');
    for (const amount of [input.baseRent, input.defaultDeposit])
      if (decimalUnits(amount, 4) % 10n ** BigInt(4 - precision) !== 0n)
        throw bad('The amount exceeds the currency decimal precision.');
  }
  async unit(
    ctx: Context,
    propertyId: string,
    id: string,
    input: UnitInput,
    version: number | undefined,
    key: string,
    requestId: string,
  ) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        version === undefined ? 'units.create:' + propertyId : 'units.edit:' + id,
        key,
        { input, ...(version === undefined ? {} : { version }) },
        async (tx) => {
          await this.scope(tx, ctx, true);
          await this.allow(tx, ctx, ['properties.manage'], propertyId);
        },
        async (tx) => {
          const p = await this.property(tx, ctx, propertyId, true);
          this.mutable(p);
          await this.checkMoney(tx, p.currency, input);
          if (version === undefined) {
            await canAddUnit(tx,ctx.accountId!);
            const roomType = input.roomType ?? 'apartment';
            await tx.query(
              'INSERT INTO units(id,account_id,property_id,name,floor_wing,bedrooms,bathrooms,base_rent,default_deposit,currency,room_type) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
              [
                id,
                ctx.accountId,
                propertyId,
                input.name,
                input.floorWing,
                roomType === 'apartment' ? input.bedrooms : null,
                roomType === 'apartment' ? input.bathrooms : null,
                input.baseRent,
                input.defaultDeposit,
                p.currency,
                roomType,
              ],
            );
          } else {
            const row = (
              await tx.query(
                'SELECT version,state,room_type,bedrooms,bathrooms::text AS bathrooms FROM units WHERE account_id=$1 AND property_id=$2 AND id=$3 FOR UPDATE',
                [ctx.accountId, propertyId, id],
              )
            ).rows[0];
            if (!row) throw missing();
            this.version(row.version, version);
            this.mutable(row);
            const roomType = input.roomType ?? row.room_type;
            await tx.query(
              'UPDATE units SET name=$4,floor_wing=$5,bedrooms=$6,bathrooms=$7,base_rent=$8,default_deposit=$9,room_type=$10,version=version+1 WHERE account_id=$1 AND property_id=$2 AND id=$3',
              [
                ctx.accountId,
                propertyId,
                id,
                input.name,
                input.floorWing,
                roomType === 'apartment' ? input.bedrooms : row.bedrooms,
                roomType === 'apartment' ? input.bathrooms : row.bathrooms,
                input.baseRent,
                input.defaultDeposit,
                roomType,
              ],
            );
          }
          return {
            data: (await this.unitRows(tx, ctx, propertyId)).find((x) => x.id === id),
            action: version === undefined ? 'unit.created' : 'unit.updated',
            targetType: 'unit',
            targetId: id,
            safeChange: { propertyId, fields: Object.keys(input) },
          };
        },
        version === undefined ? 201 : 200,
      ),
    ).catch(async error => {
      if (error instanceof CapacityDenied) {
        // Commands.run has already rolled back. Commit this denial before returning it.
        await this.db.tx(tx => recordCapacityDenial(tx,ctx.accountId!,ctx.userId,requestId),ctx.accountId);
      }
      throw error;
    });
  }
  async archiveUnit(
    ctx: Context,
    propertyId: string,
    id: string,
    version: number,
    reason: string,
    key: string,
    requestId: string,
  ) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'units.archive:' + id,
        key,
        { version, reason },
        async (tx) => {
          await this.scope(tx, ctx, true);
          await this.allow(tx, ctx, ['properties.manage'], propertyId);
        },
        async (tx) => {
          const row = (
            await tx.query(
              'SELECT version,state FROM units WHERE account_id=$1 AND property_id=$2 AND id=$3 FOR UPDATE',
              [ctx.accountId, propertyId, id],
            )
          ).rows[0];
          if (!row) throw missing();
          this.version(row.version, version);
          this.mutable(row);
          // Active (including future-dated) and draft/pending leases commit the unit; ended/terminated do not.
          const lease = (await tx.query("SELECT id,state FROM leases WHERE account_id=$1 AND unit_id=$2 AND state IN ('active','draft') ORDER BY start_on,id LIMIT 1 FOR UPDATE",[ctx.accountId,id])).rows[0];
          if (lease) throw conflict(`End ${lease.state} lease ${lease.id} before archiving this room.`);
          const reservation = (await tx.query("SELECT id FROM unit_reservations WHERE account_id=$1 AND unit_id=$2 AND state='active' AND expires_at>UTC_TIMESTAMP(6) ORDER BY start_on,id LIMIT 1 FOR UPDATE",[ctx.accountId,id])).rows[0];
          if (reservation) throw conflict('End reservation '+reservation.id+' before archiving this room.');

          await tx.query(
            "UPDATE units SET state='archived',version=version+1 WHERE account_id=$1 AND id=$2",
            [ctx.accountId, id],
          );
          return {
            data: { id, state: 'archived', version: version + 1 },
            action: 'unit.archived',
            targetType: 'unit',
            targetId: id,
            safeChange: { reason, propertyId },
          };
        },
      ),
    );
  }
  async deleteUnit(
    ctx: Context,
    propertyId: string,
    id: string,
    version: number,
    reason: string,
    key: string,
    requestId: string,
  ) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'units.delete:' + id,
        key,
        { version, reason },
        async (tx) => {
          await this.scope(tx, ctx, true);
          await this.allow(tx, ctx, ['properties.manage'], propertyId);
        },
        async (tx) => {
          const row = (
            await tx.query(
              'SELECT version,state,name FROM units WHERE account_id=$1 AND property_id=$2 AND id=$3 FOR UPDATE',
              [ctx.accountId, propertyId, id],
            )
          ).rows[0];
          if (!row) throw missing();
          this.version(row.version, version);
          const refs = (
            await tx.query(
              `SELECT
                 EXISTS(SELECT 1 FROM leases WHERE account_id=$1 AND unit_id=$2) AS has_leases,
                 EXISTS(SELECT 1 FROM unit_reservations WHERE account_id=$1 AND unit_id=$2) AS has_reservations,
                 EXISTS(SELECT 1 FROM property_expenses WHERE account_id=$1 AND unit_id=$2) AS has_expenses`,
              [ctx.accountId, id],
            )
          ).rows[0];
          if (refs.has_leases || refs.has_reservations || refs.has_expenses) {
            throw conflict(
              'This room has lease, reservation, or expense history and cannot be deleted.',
            );
          }
          await tx.query('DELETE FROM units WHERE account_id=$1 AND property_id=$2 AND id=$3', [
            ctx.accountId,
            propertyId,
            id,
          ]);
          return {
            data: { id, deleted: true },
            action: 'unit.deleted',
            targetType: 'unit',
            targetId: id,
            safeChange: { reason, propertyId, name: row.name },
          };
        },
      ),
    );
  }
  async deleteProperty(
    ctx: Context,
    propertyId: string,
    version: number,
    reason: string,
    key: string,
    requestId: string,
  ) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'properties.delete:' + propertyId,
        key,
        { version, reason },
        async (tx) => {
          await this.scope(tx, ctx, true);
          await this.allow(tx, ctx, ['properties.manage'], propertyId);
        },
        async (tx) => {
          const row = (
            await tx.query(
              'SELECT version,state,name FROM properties WHERE account_id=$1 AND id=$2 FOR UPDATE',
              [ctx.accountId, propertyId],
            )
          ).rows[0];
          if (!row) throw missing();
          this.version(row.version, version);
          const refs = (
            await tx.query(
              `SELECT (${propertyRecordCheck('$1', '$2')}) AS has_records`,
              [ctx.accountId, propertyId],
            )
          ).rows[0];
          if (refs.has_records) {
            throw conflict(
              'This building has rooms, leases, financial records, or files and cannot be deleted. Remove unused rooms first or archive the building instead.',
            );
          }
          await tx.query("SELECT set_config('app.deleting_unused_property', 'true', true)");
          await tx.query(
            `DELETE FROM ownership_shares
             WHERE account_id=$1 AND arrangement_id IN (
               SELECT id FROM ownership_arrangements WHERE account_id=$1 AND property_id=$2
             )`,
            [ctx.accountId, propertyId],
          );
          await tx.query(
            'DELETE FROM ownership_arrangements WHERE account_id=$1 AND property_id=$2',
            [ctx.accountId, propertyId],
          );
          await tx.query('DELETE FROM properties WHERE account_id=$1 AND id=$2', [
            ctx.accountId,
            propertyId,
          ]);
          await tx.query('DELETE FROM protected_resources WHERE account_id=$1 AND id=$2', [
            ctx.accountId,
            propertyId,
          ]);
          return {
            data: { id: propertyId, deleted: true },
            action: 'property.deleted',
            targetType: 'property',
            targetId: propertyId,
            safeChange: { reason, name: row.name },
          };
        },
      ),
    );
  }
  async ownership(ctx: Context, propertyId: string) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      await this.property(tx, ctx, propertyId);
      await this.allow(tx, ctx, readCodes, propertyId);
      const rows = (
        await tx.query(
          'SELECT ' +
            arrangementColumns +
            ' FROM ownership_arrangements WHERE account_id=$1 AND property_id=$2 ORDER BY effective_from,id',
          [ctx.accountId, propertyId],
        )
      ).rows;
      for (const row of rows)
        row.shares = (
          await tx.query(
            'SELECT s.party_id AS "partyId",o.legal_name AS "legalName",s.percentage::text FROM ownership_shares s JOIN ownership_parties o ON o.account_id=s.account_id AND o.id=s.party_id WHERE s.account_id=$1 AND s.arrangement_id=$2 ORDER BY s.party_id',
            [ctx.accountId, row.id],
          )
        ).rows;
      return rows;
    }, ctx.accountId);
  }
  async ownershipOptions(ctx: Context, propertyId: string) {
    return this.db.tx(async (tx) => {
      const root = await this.scope(tx, ctx);
      await this.property(tx, ctx, propertyId);
      await this.allow(tx, ctx, ['ownership.activate'], propertyId);
      const parties = (
        await tx.query(
          'SELECT id,legal_name AS "legalName" FROM ownership_parties WHERE account_id=$1 AND state=\'active\' ORDER BY legal_name,id',
          [ctx.accountId],
        )
      ).rows;
      return { landlordPartyId: root.landlord_party_id, parties };
    }, ctx.accountId);
  }
  private async saveOwnershipDraft(tx: SqlClient, ctx: Context, propertyId: string, id: string, input: ArrangementInput, version?: number) {
    this.mutable(await this.property(tx, ctx, propertyId, true));
    if (version === undefined)
      await tx.query(
        'INSERT INTO ownership_arrangements(id,account_id,property_id,effective_from,effective_to) VALUES($1,$2,$3,$4,$5)',
        [id, ctx.accountId, propertyId, input.effectiveFrom, input.effectiveTo],
      );
    else {
      const row = (
        await tx.query(
          'SELECT state,version FROM ownership_arrangements WHERE account_id=$1 AND property_id=$2 AND id=$3 FOR UPDATE',
          [ctx.accountId, propertyId, id],
        )
      ).rows[0];
      if (!row) throw missing();
      this.version(row.version, version);
      if (row.state !== 'draft')
        throw conflict('Committed ownership shares cannot be rewritten.');
      await tx.query(
        'UPDATE ownership_arrangements SET effective_from=$4,effective_to=$5,version=version+1 WHERE account_id=$1 AND property_id=$2 AND id=$3',
        [ctx.accountId, propertyId, id, input.effectiveFrom, input.effectiveTo],
      );
      await tx.query(
        'DELETE FROM ownership_shares WHERE account_id=$1 AND arrangement_id=$2',
        [ctx.accountId, id],
      );
    }
    for (const share of input.shares) {
      if (
        !(
          await tx.query(
            "SELECT id FROM ownership_parties WHERE account_id=$1 AND id=$2 AND state='active' FOR SHARE",
            [ctx.accountId, share.partyId],
          )
        ).rowCount
      )
        throw bad('Select active ownership parties from this account.');
      await tx.query(
        'INSERT INTO ownership_shares(account_id,arrangement_id,party_id,percentage) VALUES($1,$2,$3,$4)',
        [ctx.accountId, id, share.partyId, share.percentage],
      );
    }
    return {
      data: { id, state: 'draft', version: version === undefined ? 1 : version + 1 },
      action: 'ownership.draft_saved',
      targetType: 'ownership_arrangement',
      targetId: id,
      safeChange: {
        propertyId,
        effectiveFrom: input.effectiveFrom,
        effectiveTo: input.effectiveTo,
        shares: input.shares,
      },
    };
  }

  async draft(
    ctx: Context,
    propertyId: string,
    id: string,
    input: ArrangementInput,
    version: number | undefined,
    key: string,
    requestId: string,
  ) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        version === undefined ? 'ownership.create:' + propertyId : 'ownership.edit:' + id,
        key,
        { input, ...(version === undefined ? {} : { version }) },
        async (tx) => {
          await this.scope(tx, ctx, true);
          await this.allow(tx, ctx, ['ownership.activate'], propertyId);
        },
        (tx) => this.saveOwnershipDraft(tx, ctx, propertyId, id, input, version),
        version === undefined ? 201 : 200,
      ),
    );
  }
  private async commitOwnership(tx: SqlClient, ctx: Context, propertyId: string, id: string, input: z.infer<typeof activationInput>, version: number) {
    const p = await this.property(tx, ctx, propertyId, true);
    this.mutable(p);
    await setPropertyDateContext(tx, p.timezone, p.today);
    const row = (
      await tx.query(
        'SELECT ' +
          arrangementColumns +
          ' FROM ownership_arrangements WHERE account_id=$1 AND property_id=$2 AND id=$3 FOR UPDATE',
        [ctx.accountId, propertyId, id],
      )
    ).rows[0];
    if (!row) throw missing();
    this.version(row.version, version);
    if (row.state !== 'draft') throw conflict('Only drafts can be activated.');
    const root = (
      await tx.query('SELECT landlord_party_id FROM landlord_accounts WHERE id=$1', [
        ctx.accountId,
      ])
    ).rows[0];
    const shares = (
      await tx.query(
        'SELECT party_id,percentage::text FROM ownership_shares WHERE account_id=$1 AND arrangement_id=$2',
        [ctx.accountId, id],
      )
    ).rows;
    if (
      shares.reduce((sum, s) => sum + decimalUnits(s.percentage, 6), 0n) !== 100000000n ||
      !shares.some((s) => s.party_id === root.landlord_party_id)
    )
      throw bad(
        'Positive shares must total exactly 100% and include the operating landlord.',
      );
    if (input.previousId) {
      const previous = (
        await tx.query(
          'SELECT ' +
            arrangementColumns +
            ' FROM ownership_arrangements WHERE account_id=$1 AND property_id=$2 AND id=$3 FOR UPDATE',
          [ctx.accountId, propertyId, input.previousId],
        )
      ).rows[0];
      if (!previous) throw missing();
      this.version(previous.version, input.previousVersion!);
      if (
        previous.state !== 'active' ||
        row.effectiveFrom < p.today ||
        row.effectiveFrom <= previous.effectiveFrom ||
        (previous.effectiveTo && row.effectiveFrom > previous.effectiveTo)
      )
        throw bad('A successor must prospectively close an active earlier arrangement.');
      await tx.query(
        "UPDATE ownership_arrangements SET state='retired',effective_to=$3,version=version+1 WHERE account_id=$1 AND id=$2",
        [ctx.accountId, input.previousId, row.effectiveFrom],
      );
    }
    await tx.query(
      "UPDATE ownership_arrangements SET state='active',activated_by=$3,activated_at=now(),version=version+1 WHERE account_id=$1 AND id=$2",
      [ctx.accountId, id, ctx.userId],
    );
    await tx.query('UPDATE properties SET version=version+1 WHERE account_id=$1 AND id=$2', [
      ctx.accountId,
      propertyId,
    ]);
    return {
      data: { id, state: 'active', version: version + 1 },
      action: 'ownership.activated',
      targetType: 'ownership_arrangement',
      targetId: id,
      safeChange: {
        propertyId,
        effectiveFrom: row.effectiveFrom,
        effectiveTo: row.effectiveTo,
        shares,
        previousId: input.previousId ?? null,
      },
    };
  }

  async activateOwnership(
    ctx: Context,
    propertyId: string,
    id: string,
    input: z.infer<typeof activationInput>,
    version: number,
    key: string,
    requestId: string,
  ) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'ownership.activate:' + id,
        key,
        { input, version },
        async (tx) => {
          await this.scope(tx, ctx, true);
          await this.allow(tx, ctx, ['ownership.activate'], propertyId);
        },
        (tx) => this.commitOwnership(tx, ctx, propertyId, id, input, version),
      ),
    );
  }
  async reservations(ctx: Context, propertyId: string, unitId: string) {
    return this.db.tx(async (tx) => {
      await this.scope(tx, ctx);
      await this.property(tx, ctx, propertyId);
      await this.allow(tx, ctx, ['properties.manage'], propertyId);
      return (
        await tx.query(
          'SELECT ' +
            reserveColumns +
            ` FROM unit_reservations r LEFT JOIN tenants t ON t.account_id=r.account_id AND t.id=r.tenant_id
               WHERE r.account_id=$1 AND r.property_id=$2 AND r.unit_id=$3 ORDER BY r.start_on,r.id`,
          [ctx.accountId, propertyId, unitId],
        )
      ).rows;
    }, ctx.accountId);
  }
  async expire(tx: SqlClient, ctx: Context, unitId: string, requestId: string) {
    let rows: Array<{ id: string }>;
    if (tx.dialect === 'mariadb') {
      rows = (
        await tx.query(
          "SELECT id FROM unit_reservations WHERE account_id=$1 AND unit_id=$2 AND state='active' AND expires_at<=UTC_TIMESTAMP(6) FOR UPDATE",
          [ctx.accountId, unitId],
        )
      ).rows;
      if (rows.length) {
        await tx.query(
          "UPDATE unit_reservations SET state='expired',version=version+1 WHERE account_id=$1 AND unit_id=$2 AND state='active' AND expires_at<=UTC_TIMESTAMP(6)",
          [ctx.accountId, unitId],
        );
      }
    } else {
      rows = (
        await tx.query(
          "UPDATE unit_reservations SET state='expired',version=version+1 WHERE account_id=$1 AND unit_id=$2 AND state='active' AND expires_at<=now() RETURNING id",
          [ctx.accountId, unitId],
        )
      ).rows;
    }
    for (const row of rows) {
      await tx.query(
        "UPDATE occupancy_blocks SET block_state='cancelled' WHERE account_id=$1 AND reservation_id=$2",
        [ctx.accountId, row.id],
      );
      await tx.query(
        "INSERT INTO audit_events(account_id,process_identity,action_code,target_type,target_id,request_id,safe_change) VALUES($1,'reservation-expiry','reservation.expired','unit_reservation',$2,$3,'{}')",
        [ctx.accountId, row.id, requestId],
      );
    }
  }
  async reserve(
    ctx: Context,
    propertyId: string,
    unitId: string,
    input: ReservationInput,
    key: string,
    requestId: string,
  ) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'reservations.create:' + unitId,
        key,
        input,
        async (tx) => {
          await this.scope(tx, ctx, true);
          await this.allow(tx, ctx, ['properties.manage'], propertyId);
        },
        async (tx) => {
          const p = await this.property(tx, ctx, propertyId, true);
          if (p.state !== 'active')
            throw conflict('Activate the building before reserving a room.');
          const unit = (
            await tx.query(
              "SELECT id FROM units WHERE account_id=$1 AND property_id=$2 AND id=$3 AND state='active' FOR UPDATE",
              [ctx.accountId, propertyId, unitId],
            )
          ).rows[0];
          if (!unit) throw missing();
          const expiresAt = new Date(input.expiresAt);
          if (expiresAt.getTime() <= Date.now())
            throw bad('Reservation expiry must be in the future.');
          if (
            !(
              await tx.query(
                "SELECT id FROM ownership_arrangements WHERE account_id=$1 AND property_id=$2 AND state IN('active','retired') AND effective_from<=$3 AND (effective_to IS NULL OR effective_to>$3)",
                [ctx.accountId, propertyId, input.startOn],
              )
            ).rowCount
          )
            throw bad('Ownership must cover the reservation start date.');
          await this.reservationTenant(tx, ctx, input.tenantId);
          await this.expire(tx, ctx, unitId, requestId);
          const id = await this.insertReservation(tx, ctx, propertyId, unitId, input);
          return {
            data: { id, state: 'active', version: 1 },
            action: 'reservation.created',
            targetType: 'unit_reservation',
            targetId: id,
            safeChange: {
              unitId,
              tenantId: input.tenantId,
              startOn: input.startOn,
              endExclusive: input.endExclusive,
              expiresAt: input.expiresAt,
              reason: input.reason,
            },
          };
        },
        201,
      ),
    );
  }
  private async reservationTenant(tx: SqlClient, ctx: Context, tenantId: string) {
    await this.allow(tx, ctx, ['tenants.read', 'tenants.manage', 'tenants.identity', 'tenants.verify', 'tenants.invite'], tenantId);
    const tenant = await tx.query(
      "SELECT id FROM tenants WHERE account_id=$1 AND id=$2 AND archived_at IS NULL AND state<>'blacklisted' FOR UPDATE",
      [ctx.accountId, tenantId],
    );
    if (!tenant.rowCount) throw missing();
  }

  private async insertReservation(tx: SqlClient, ctx: Context, propertyId: string, unitId: string, input: ReservationInput) {
    const id = randomUUID();
    await tx.query(
      'INSERT INTO unit_reservations(id,account_id,property_id,unit_id,start_on,end_exclusive,expires_at,reason,tenant_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [id, ctx.accountId, propertyId, unitId, input.startOn, input.endExclusive, new Date(input.expiresAt), input.reason, input.tenantId],
    );
    await tx.query(
      'INSERT INTO occupancy_blocks(account_id,unit_id,reservation_id,start_on,end_exclusive) VALUES($1,$2,$3,$4,$5)',
      [ctx.accountId, unitId, id, input.startOn, input.endExclusive],
    );
    return id;
  }

  async linkReservationTenant(ctx: Context, propertyId: string, unitId: string, id: string, tenantId: string, version: number, key: string, requestId: string) {
    return this.checked(this.commands.run(
      ctx,
      requestId,
      'reservations.link-tenant:' + id,
      key,
      { tenantId, version },
      async (tx) => {
        await this.scope(tx, ctx, true);
        await this.allow(tx, ctx, ['properties.manage'], propertyId);
      },
      async (tx) => {
        const property = await this.property(tx, ctx, propertyId, true);
        if (property.state !== 'active') throw conflict('The building must be active.');
        const row = (await tx.query(
          `SELECT tenant_id,version,start_on::text AS "startOn",end_exclusive::text AS "endExclusive",expires_at,reason
           FROM unit_reservations WHERE account_id=$1 AND property_id=$2 AND unit_id=$3 AND id=$4
             AND state='active' AND expires_at>now() FOR UPDATE`,
          [ctx.accountId, propertyId, unitId, id],
        )).rows[0];
        if (!row || row.tenant_id) throw conflict('Choose an active reservation without a tenant.');
        this.version(row.version, version);
        await this.reservationTenant(tx, ctx, tenantId);
        await tx.query(
          "UPDATE unit_reservations SET state='cancelled',version=version+1 WHERE account_id=$1 AND id=$2",
          [ctx.accountId, id],
        );
        await tx.query(
          "UPDATE occupancy_blocks SET block_state='cancelled' WHERE account_id=$1 AND reservation_id=$2",
          [ctx.accountId, id],
        );
        const replacementId = await this.insertReservation(tx, ctx, propertyId, unitId, {
          tenantId, startOn: row.startOn, endExclusive: row.endExclusive,
          expiresAt: isoString(row.expires_at), reason: row.reason,
        });
        return {
          data: { id: replacementId, state: 'active', version: 1 },
          action: 'reservation.tenant_linked',
          targetType: 'unit_reservation',
          targetId: replacementId,
          safeChange: { previousReservationId: id, unitId, tenantId },
        };
      },
    ));
  }

  async cancel(
    ctx: Context,
    propertyId: string,
    unitId: string,
    id: string,
    version: number,
    reason: string,
    key: string,
    requestId: string,
  ) {
    return this.checked(
      this.commands.run(
        ctx,
        requestId,
        'reservations.cancel:' + id,
        key,
        { version, reason },
        async (tx) => {
          await this.scope(tx, ctx, true);
          await this.allow(tx, ctx, ['properties.manage'], propertyId);
        },
        async (tx) => {
          const row = (
            await tx.query(
              'SELECT state,version FROM unit_reservations WHERE account_id=$1 AND property_id=$2 AND unit_id=$3 AND id=$4 FOR UPDATE',
              [ctx.accountId, propertyId, unitId, id],
            )
          ).rows[0];
          if (!row) throw missing();
          this.version(row.version, version);
          if (row.state !== 'active') throw conflict('This reservation has already ended.');
          await tx.query(
            "UPDATE unit_reservations SET state='cancelled',version=version+1 WHERE account_id=$1 AND id=$2",
            [ctx.accountId, id],
          );
          await tx.query(
            "UPDATE occupancy_blocks SET block_state='cancelled' WHERE account_id=$1 AND reservation_id=$2",
            [ctx.accountId, id],
          );
          return {
            data: { id, state: 'cancelled', version: version + 1 },
            action: 'reservation.cancelled',
            targetType: 'unit_reservation',
            targetId: id,
            safeChange: { unitId, reason },
          };
        },
      ),
    );
  }
}
