import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { isoString, parseJson, type SqlClient } from './sql.js';
import type { DatabaseAdapter } from './database.js';
import type { Context } from './auth.js';
import type { Config } from './config.js';
import { bad, denied, missing, Problem, unauthorized } from './errors.js';

export const publicEnquiryInput = z
  .object({
    source: z.enum(['general', 'enterprise']).default('general'),
    name: z.string().trim().min(2, 'Enter your name (at least 2 characters).').max(200),
    email: z.string().trim().email('Enter a valid email address.').max(254).transform((v) => v.toLowerCase()),
    phone: z
      .string()
      .trim()
      .max(40)
      .optional()
      .transform((v) => (v && v.length ? v : null)),
    company: z
      .string()
      .trim()
      .max(200)
      .optional()
      .transform((v) => (v && v.length ? v : null)),
    unitCount: z
      .number()
      .int()
      .min(0)
      .max(1000000)
      .nullable()
      .optional()
      .transform((v) => v ?? null),
    message: z.string().trim().min(10, 'Write a message of at least 10 characters.').max(4000),
    website: z.string().max(200).optional(), // honeypot field
  })
  .strict();

export const enquiryListQuery = z
  .object({
    status: z.enum(['new', 'in_progress', 'resolved', 'spam']).optional(),
    source: z.enum(['general', 'enterprise']).optional(),
    q: z.string().trim().max(120).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

export const enquiryUpdateInput = z
  .object({
    status: z.enum(['new', 'in_progress', 'resolved', 'spam']).optional(),
    assignedTo: z.string().uuid().nullable().optional(),
    internalNotes: z.string().max(8000).nullable().optional(),
  })
  .strict();

// Rate-limit policy: 5 enquiries per IP per 15 minutes, 15 per IP per 24 hours.
export const ENQUIRY_RATE_15M = 5;
export const ENQUIRY_RATE_24H = 15;

export class EnquiriesService {
  constructor(
    private readonly db: DatabaseAdapter,
    private readonly c: Config,
  ) {}

  private hashIp(ip: string): Buffer {
    return createHash('sha256')
      .update(this.c.AUTH_TOKEN_PEPPER + ':' + (ip || 'unknown'))
      .digest();
  }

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

  async submitPublic(
    input: z.infer<typeof publicEnquiryInput>,
    ip: string,
    userAgent: string | undefined,
  ) {
    // Honeypot: silently accept without storing so bots get no feedback.
    if (input.website && input.website.trim().length > 0) {
      return { accepted: true, id: null };
    }
    const ipHash = this.hashIp(ip);
    const ua = userAgent ? userAgent.slice(0, 512) : null;

    return this.db.tx(async (tx) => {
      const recent15m = Number(
        (
          await tx.query(
            'SELECT COUNT(*) AS n FROM contact_enquiries WHERE request_ip_hash=$1 AND created_at>=DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 15 MINUTE)',
            [ipHash],
          )
        ).rows[0]?.n ?? 0,
      );
      if (recent15m >= ENQUIRY_RATE_15M) {
        throw new Problem(429, 'RATE_LIMITED', 'Too many messages sent recently. Please try again in 15 minutes.');
      }
      const recent24h = Number(
        (
          await tx.query(
            'SELECT COUNT(*) AS n FROM contact_enquiries WHERE request_ip_hash=$1 AND created_at>=DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 24 HOUR)',
            [ipHash],
          )
        ).rows[0]?.n ?? 0,
      );
      if (recent24h >= ENQUIRY_RATE_24H) {
        throw new Problem(429, 'RATE_LIMITED', 'Daily message limit reached. Please try again tomorrow.');
      }

      const id = randomUUID();
      await tx.query(
        `INSERT INTO contact_enquiries(id,source,name,email,phone,company,unit_count,message,status,request_ip_hash,user_agent)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,'new',$9,$10)`,
        [
          id,
          input.source,
          input.name,
          input.email,
          input.phone,
          input.company,
          input.unitCount,
          input.message,
          ipHash,
          ua,
        ],
      );
      return { accepted: true, id };
    });
  }

  async summary(ctx: Context) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      const row = (await tx.query("SELECT COUNT(*) AS n FROM contact_enquiries WHERE status='new'")).rows[0];
      return { newCount: Number(row?.n ?? 0) };
    });
  }

  async list(ctx: Context, query: z.infer<typeof enquiryListQuery>) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      const clauses: string[] = [];
      const values: unknown[] = [];
      if (query.status) {
        values.push(query.status);
        clauses.push(`e.status=$${values.length}`);
      }
      if (query.source) {
        values.push(query.source);
        clauses.push(`e.source=$${values.length}`);
      }
      if (query.q) {
        const pattern = `%${query.q.replace(/[%_\\]/g, '\\$&')}%`;
        values.push(pattern);
        const p = `$${values.length}`;
        clauses.push(`(e.name LIKE ${p} OR e.email LIKE ${p} OR COALESCE(e.company,'') LIKE ${p} OR e.message LIKE ${p})`);
      }
      values.push(query.limit);
      const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';
      const rows = (
        await tx.query(
          `SELECT e.id,e.source,e.name,e.email,e.phone,e.company,e.unit_count,e.message,e.status,
             e.assigned_to,u.display_name AS assigned_name,u.normalized_login AS assigned_email,
             e.internal_notes,e.created_at,e.updated_at,e.resolved_at
           FROM contact_enquiries e
           LEFT JOIN users u ON u.id=e.assigned_to
           ${where}
           ORDER BY e.created_at DESC, e.id DESC
           LIMIT $${values.length}`,
          values,
        )
      ).rows;
      const newCount = Number(
        (await tx.query("SELECT COUNT(*) AS n FROM contact_enquiries WHERE status='new'")).rows[0]?.n ?? 0,
      );
      return {
        newCount,
        items: rows.map((r: any) => ({
          id: r.id,
          source: r.source,
          name: r.name,
          email: r.email,
          phone: r.phone ?? null,
          company: r.company ?? null,
          unitCount: r.unit_count === null || r.unit_count === undefined ? null : Number(r.unit_count),
          message: r.message,
          status: r.status,
          assignedTo: r.assigned_to ?? null,
          assignedName: r.assigned_name ?? null,
          assignedEmail: r.assigned_email ?? null,
          internalNotes: r.internal_notes ?? null,
          createdAt: isoString(r.created_at),
          updatedAt: isoString(r.updated_at),
          resolvedAt: r.resolved_at ? isoString(r.resolved_at) : null,
        })),
      };
    });
  }

  async detail(ctx: Context, id: string) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      const r = (
        await tx.query(
          `SELECT e.id,e.source,e.name,e.email,e.phone,e.company,e.unit_count,e.message,e.status,
             e.assigned_to,u.display_name AS assigned_name,u.normalized_login AS assigned_email,
             e.internal_notes,e.created_at,e.updated_at,e.resolved_at
           FROM contact_enquiries e
           LEFT JOIN users u ON u.id=e.assigned_to
           WHERE e.id=$1`,
          [id],
        )
      ).rows[0];
      if (!r) throw missing();
      const auditRows = (
        await tx.query(
          `SELECT l.id,l.field,l.old_value,l.new_value,l.created_at,u.display_name AS actor_name
           FROM billing_audit_log l
           LEFT JOIN users u ON u.id=l.actor_user_id
           WHERE l.entity='contact_enquiry' AND l.entity_id=$1
           ORDER BY l.created_at DESC, l.id DESC LIMIT 50`,
          [id],
        )
      ).rows;
      return {
        id: r.id,
        source: r.source,
        name: r.name,
        email: r.email,
        phone: r.phone ?? null,
        company: r.company ?? null,
        unitCount: r.unit_count === null || r.unit_count === undefined ? null : Number(r.unit_count),
        message: r.message,
        status: r.status,
        assignedTo: r.assigned_to ?? null,
        assignedName: r.assigned_name ?? null,
        assignedEmail: r.assigned_email ?? null,
        internalNotes: r.internal_notes ?? null,
        createdAt: isoString(r.created_at),
        updatedAt: isoString(r.updated_at),
        resolvedAt: r.resolved_at ? isoString(r.resolved_at) : null,
        audit: auditRows.map((a: any) => ({
          id: Number(a.id),
          field: a.field,
          oldValue: a.old_value === null || a.old_value === undefined ? null : (() => { try { return typeof a.old_value === 'string' ? JSON.parse(a.old_value) : a.old_value; } catch { return a.old_value; } })(),
          newValue: a.new_value === null || a.new_value === undefined ? null : (() => { try { return typeof a.new_value === 'string' ? JSON.parse(a.new_value) : a.new_value; } catch { return a.new_value; } })(),
          actorName: a.actor_name ?? null,
          createdAt: isoString(a.created_at),
        })),
      };
    });
  }

  async update(ctx: Context, id: string, input: z.infer<typeof enquiryUpdateInput>, requestId: string) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      const current = (
        await tx.query('SELECT status,assigned_to,internal_notes,resolved_at FROM contact_enquiries WHERE id=$1 FOR UPDATE', [id])
      ).rows[0];
      if (!current) throw missing();

      if (input.assignedTo) {
        const assignee = await tx.query(
          "SELECT user_id FROM platform_operator_grants WHERE user_id=$1 AND state='active'",
          [input.assignedTo],
        );
        if (!assignee.rowCount) throw bad('Assigned user must be an active platform administrator.');
      }

      const nextStatus = input.status ?? current.status;
      const nextAssigned = input.assignedTo !== undefined ? input.assignedTo : current.assigned_to;
      const nextNotes = input.internalNotes !== undefined ? input.internalNotes : current.internal_notes;
      const setResolved =
        nextStatus === 'resolved' && current.status !== 'resolved'
          ? 'UTC_TIMESTAMP(6)'
          : nextStatus !== 'resolved'
            ? 'NULL'
            : 'resolved_at';

      await tx.query(
        `UPDATE contact_enquiries SET status=$2, assigned_to=$3, internal_notes=$4, resolved_at=${setResolved} WHERE id=$1`,
        [id, nextStatus, nextAssigned, nextNotes],
      );

      const auditReq = requestId || randomUUID();
      const changes: Array<[string, unknown, unknown]> = [];
      if (current.status !== nextStatus) changes.push(['status', current.status, nextStatus]);
      if ((current.assigned_to ?? null) !== (nextAssigned ?? null))
        changes.push(['assignedTo', current.assigned_to ?? null, nextAssigned ?? null]);
      if ((current.internal_notes ?? null) !== (nextNotes ?? null))
        changes.push(['internalNotes', current.internal_notes ?? null, nextNotes ?? null]);

      for (const [field, oldVal, newVal] of changes) {
        await tx.query(
          `INSERT INTO billing_audit_log(actor,actor_user_id,entity,entity_id,field,old_value,new_value,request_id)
           VALUES('manual',$1,'contact_enquiry',$2,$3,$4,$5,$6)`,
          [ctx.userId, id, field, JSON.stringify(oldVal), JSON.stringify(newVal), auditReq],
        );
      }

      const updated = (
        await tx.query(
          `SELECT e.id,e.source,e.name,e.email,e.phone,e.company,e.unit_count,e.message,e.status,
             e.assigned_to,u.display_name AS assigned_name,u.normalized_login AS assigned_email,
             e.internal_notes,e.created_at,e.updated_at,e.resolved_at
           FROM contact_enquiries e LEFT JOIN users u ON u.id=e.assigned_to WHERE e.id=$1`,
          [id],
        )
      ).rows[0];
      return {
        id: updated.id,
        source: updated.source,
        name: updated.name,
        email: updated.email,
        phone: updated.phone ?? null,
        company: updated.company ?? null,
        unitCount: updated.unit_count === null || updated.unit_count === undefined ? null : Number(updated.unit_count),
        message: updated.message,
        status: updated.status,
        assignedTo: updated.assigned_to ?? null,
        assignedName: updated.assigned_name ?? null,
        assignedEmail: updated.assigned_email ?? null,
        internalNotes: updated.internal_notes ?? null,
        createdAt: isoString(updated.created_at),
        updatedAt: isoString(updated.updated_at),
        resolvedAt: updated.resolved_at ? isoString(updated.resolved_at) : null,
      };
    });
  }
}
