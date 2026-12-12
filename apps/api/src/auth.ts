import { randomUUID } from 'node:crypto';
import { isoString, type SqlClient } from './sql.js';
import type { DatabaseAdapter } from './database.js';
import type { Config } from './config.js';
import {
  accessToken,
  opaque,
  passwordHash,
  verifyPassword,
  tokenHash,
  verifyAccess,
  encrypt,
  decrypt,
  type Claims,
} from './crypto.js';
import { unauthorized, missing, Problem } from './errors.js';
import type { RecoveryDelivery } from './recovery.js';
export type Context = {
  userId: string;
  familyId: string;
  authVersion: number;
  accountId?: string;
  contextId?: string;
  contextType?: 'membership' | 'tenant';
  role?: string;
  grantVersion?: number;
  isSuperAdmin?: boolean;
};
type UserRecord = {
  id: string;
  normalizedLogin: string;
  passwordHash: string;
  displayName: string;
  credentialState: string;
  status: string;
  authVersion: number;
};
type SessionFamilyRecord = {
  id: string;
  userId: string;
  expiresAt: Date;
  revokedAt: Date | null;
};
export class AuthService {
  constructor(
    readonly db: DatabaseAdapter,
    readonly c: Config,
    readonly delivery: RecoveryDelivery,
  ) {}
  private async userByLogin(login: string): Promise<UserRecord | null> {
    const row = (
      await this.db.query(
        'SELECT id,normalized_login,password_hash,display_name,credential_state,status,auth_version FROM users WHERE normalized_login=$1',
        [login],
      )
    ).rows[0];
    return row
      ? {
          id: row.id,
          normalizedLogin: row.normalized_login,
          passwordHash: row.password_hash,
          displayName: row.display_name,
          credentialState: row.credential_state,
          status: row.status,
          authVersion: Number(row.auth_version),
        }
      : null;
  }
  private async userById(id: string): Promise<UserRecord | null> {
    const row = (
      await this.db.query(
        'SELECT id,normalized_login,password_hash,display_name,credential_state,status,auth_version FROM users WHERE id=$1',
        [id],
      )
    ).rows[0];
    return row
      ? {
          id: row.id,
          normalizedLogin: row.normalized_login,
          passwordHash: row.password_hash,
          displayName: row.display_name,
          credentialState: row.credential_state,
          status: row.status,
          authVersion: Number(row.auth_version),
        }
      : null;
  }
  private async sessionFamilyById(id: string): Promise<SessionFamilyRecord | null> {
    const row = (
      await this.db.query(
        'SELECT id,user_id,expires_at,revoked_at FROM session_families WHERE id=$1',
        [id],
      )
    ).rows[0];
    return row
      ? {
          id: row.id,
          userId: row.user_id,
          expiresAt: new Date(isoString(row.expires_at)),
          revokedAt: row.revoked_at ? new Date(isoString(row.revoked_at)) : null,
        }
      : null;
  }
  async limit(kind: string, identity: string, ip: string, identityMax = 10) {
    await this.db
      .tx(async (tx) => {
        for (const [part, max] of [
          [ip, 60],
          [identity, identityMax],
        ] as const) {
          const key = tokenHash(kind + ':' + part, this.c);
          let hits: number;
          if (tx.dialect === 'mariadb') {
            await tx.query(
              `INSERT INTO auth_rate_limits(key_hash,window_start,hits) VALUES($1,UTC_TIMESTAMP(6),1)
               ON DUPLICATE KEY UPDATE
                 hits=CASE WHEN window_start < DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 5 MINUTE) THEN 1 ELSE hits+1 END,
                 window_start=CASE WHEN window_start < DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 5 MINUTE) THEN UTC_TIMESTAMP(6) ELSE window_start END`,
              [key],
            );
            hits = Number(
              (await tx.query('SELECT hits FROM auth_rate_limits WHERE key_hash=$1', [key])).rows[0]
                ?.hits ?? 0,
            );
          } else {
            const r = await tx.query(
              `INSERT INTO auth_rate_limits(key_hash,window_start,hits) VALUES($1,now(),1)
   ON CONFLICT(key_hash) DO UPDATE SET window_start=CASE WHEN auth_rate_limits.window_start<now()-interval '5 minutes' THEN now() ELSE auth_rate_limits.window_start END,
   hits=CASE WHEN auth_rate_limits.window_start<now()-interval '5 minutes' THEN 1 ELSE auth_rate_limits.hits+1 END RETURNING hits`,
              [key],
            );
            hits = r.rows[0].hits;
          }
          // Commit the counter, then reject outside the transaction.
          if (hits > max) return true;
        }
        return false;
      })
      .then((blocked) => {
        if (blocked) throw new Problem(429, 'RATE_LIMITED', 'Too many attempts. Try again later.');
      });
  }
  async lock(tx: SqlClient, userId: string) {
    await tx.lock(92371, userId);
  }
  async login(email: string, password: string, ip: string, requestId: string) {
    await this.limit('login', email, ip);
    const user = await this.userByLogin(email);
    const valid = await verifyPassword(password, user?.passwordHash);
    if (!valid || !user || user.status !== 'active' || user.credentialState !== 'ready')
      throw unauthorized();
    const familyId = randomUUID(),
      raw = opaque(),
      expires = new Date(Date.now() + this.c.REFRESH_TTL_DAYS * 86400000);
    await this.db.tx(async (tx) => {
      await this.lock(tx, user.id);
      const current = await tx.query(
        'SELECT password_hash,status FROM users WHERE id=$1 FOR UPDATE',
        [user.id],
      );
      if (
        current.rows[0]?.password_hash !== user.passwordHash ||
        current.rows[0]?.status !== 'active'
      )
        throw unauthorized();
      await tx.query('INSERT INTO session_families(id,user_id,expires_at) VALUES($1,$2,$3)', [
        familyId,
        user.id,
        expires,
      ]);
      await tx.query(
        'INSERT INTO refresh_sessions(family_id,token_hash,expires_at) VALUES($1,$2,$3)',
        [familyId, tokenHash(raw, this.c), expires],
      );
      await tx.query(
        'INSERT INTO identity_audit_events(actor_user_id,action_code,session_id,request_id) VALUES($1,$2,$3,$4)',
        [user.id, 'auth.login', familyId, requestId],
      );
    });
    return {
      raw,
      expires,
      data: {
        accessToken: await accessToken(
          { sub: user.id, sid: familyId, uv: user.authVersion },
          this.c,
        ),
        expiresIn: this.c.ACCESS_TTL_SECONDS,
        user: { id: user.id, displayName: user.displayName },
        contexts: await this.contexts(user.id),
        activeContext: null,
      },
    };
  }
  async authenticate(raw: string): Promise<Context> {
    return this.validateClaims(await verifyAccess(raw, this.c));
  }
  async validateClaims(claims: Claims): Promise<Context> {
    const [user, family] = await Promise.all([
      this.userById(claims.sub),
      this.sessionFamilyById(claims.sid),
    ]);
    if (
      !user ||
      user.status !== 'active' ||
      user.credentialState !== 'ready' ||
      user.authVersion !== claims.uv ||
      !family ||
      family.userId !== user.id ||
      family.revokedAt ||
      family.expiresAt.getTime() <= Date.now()
    )
      throw unauthorized();
    const ctx: Context = { userId: user.id, familyId: family.id, authVersion: user.authVersion };
    if (claims.accountId) {
      const context = await this.currentContext(
        user.id,
        claims.accountId,
        claims.contextType!,
        claims.contextId!,
      );
      if (!context || context.grant_version !== claims.gv || context.role !== claims.role)
        throw unauthorized();
      Object.assign(ctx, {
        accountId: claims.accountId.toLowerCase(),
        contextType: claims.contextType,
        contextId: claims.contextId!.toLowerCase(),
        role: context.role,
        grantVersion: context.grant_version,
        isSuperAdmin: Boolean(context.is_super_admin),
      });
    }
    return ctx;
  }
  async contexts(userId: string) {
    const orgId = this.c.NDARU_ORGANIZATION_ID?.toLowerCase() ?? null;
    const result = await this.db.query(
      `SELECT a.id AS "accountId",a.name AS "accountName",m.id AS "contextId",'membership' AS "contextType",m.role_code AS role,NULL::uuid AS "tenantId",
        (COALESCE(m.is_super_admin, FALSE) OR (m.role_code = 'landlord' AND a.principal_user_id = m.user_id)) AS "isSuperAdmin"
   FROM memberships m JOIN landlord_accounts a ON a.id=m.account_id WHERE m.user_id=$1 AND m.state='active' AND a.state='active' AND ($2::uuid IS NULL OR a.id=$2::uuid)
   UNION ALL SELECT a.id,a.name,t.id,'tenant','tenant',t.tenant_id,FALSE FROM tenant_links t JOIN landlord_accounts a ON a.id=t.account_id WHERE t.user_id=$1 AND t.state='active' AND a.state='active' AND ($2::uuid IS NULL OR a.id=$2::uuid) ORDER BY "accountName",role`,
      [userId, orgId],
    );
    return result.rows.map((r) => ({ ...r, isSuperAdmin: Boolean(r.isSuperAdmin) }));
  }
  async currentContext(userId: string, accountId: string, type: string, contextId: string) {
    const orgId = this.c.NDARU_ORGANIZATION_ID?.toLowerCase();
    if (orgId && accountId.toLowerCase() !== orgId) return undefined;
    if (type === 'membership') {
      const r = await this.db.query(
        `SELECT m.role_code AS role,m.grant_version,(COALESCE(m.is_super_admin, FALSE) OR (m.role_code = 'landlord' AND a.principal_user_id = m.user_id)) AS is_super_admin FROM memberships m JOIN landlord_accounts a ON a.id=m.account_id WHERE m.account_id=$1 AND m.id=$2 AND m.user_id=$3 AND m.state='active' AND a.state='active'`,
        [accountId, contextId, userId],
      );
      return r.rows[0];
    }
    if (type === 'tenant') {
      const r = await this.db.query(
        `SELECT 'tenant' AS role,t.grant_version,FALSE AS is_super_admin FROM tenant_links t JOIN landlord_accounts a ON a.id=t.account_id WHERE t.account_id=$1 AND t.id=$2 AND t.user_id=$3 AND t.state='active' AND a.state='active'`,
        [accountId, contextId, userId],
      );
      return r.rows[0];
    }
    return undefined;
  }
  async select(
    ctx: Context,
    input: { accountId: string; contextType: 'membership' | 'tenant'; contextId: string },
    requestId: string,
  ) {
    input = {
      ...input,
      accountId: input.accountId.toLowerCase(),
      contextId: input.contextId.toLowerCase(),
    };
    const current = await this.currentContext(
      ctx.userId,
      input.accountId,
      input.contextType,
      input.contextId,
    );
    if (!current) throw missing();
    const claims: Claims = {
      sub: ctx.userId,
      sid: ctx.familyId,
      uv: ctx.authVersion,
      accountId: input.accountId,
      contextId: input.contextId,
      contextType: input.contextType,
      role: current.role,
      gv: current.grant_version,
    };
    await this.db.tx(async (tx) => {
      await tx.query(
        'INSERT INTO audit_events(account_id,actor_user_id,action_code,target_type,target_id,request_id) VALUES($1,$2,$3,$4,$5,$6)',
        [
          input.accountId,
          ctx.userId,
          'auth.account_selected',
          'membership',
          input.contextId,
          requestId,
        ],
      );
    }, input.accountId);
    return {
      accessToken: await accessToken(claims, this.c),
      expiresIn: this.c.ACCESS_TTL_SECONDS,
      activeContext: input,
    };
  }
  async refresh(raw: string | undefined, requestId: string) {
    if (!raw || raw.length > 200) throw unauthorized();
    const next = opaque(),
      newId = randomUUID();
    const result = await this.db.tx(async (tx) => {
      const lookup = await tx.query(
        'SELECT f.user_id FROM refresh_sessions r JOIN session_families f ON f.id=r.family_id WHERE r.token_hash=$1',
        [tokenHash(raw, this.c)],
      );
      if (!lookup.rowCount) return null;
      const userId = lookup.rows[0].user_id;
      await this.lock(tx, userId);
      const r = await tx.query(
        `SELECT r.id,r.used_at,r.family_id,r.expires_at,f.revoked_at,u.auth_version,u.status,u.display_name FROM refresh_sessions r JOIN session_families f ON f.id=r.family_id JOIN users u ON u.id=f.user_id WHERE r.token_hash=$1 FOR UPDATE OF r,f,u`,
        [tokenHash(raw, this.c)],
      );
      const row = r.rows[0];
      if (row.used_at) {
        await tx.query(
          "UPDATE session_families SET revoked_at=now(),revoke_reason='refresh_reuse' WHERE id=$1",
          [row.family_id],
        );
        await tx.query(
          'INSERT INTO identity_audit_events(actor_user_id,action_code,session_id,request_id) VALUES($1,$2,$3,$4)',
          [userId, 'auth.refresh_reuse', row.family_id, requestId],
        );
        return { reuse: true };
      }
      if (
        row.revoked_at ||
        row.status !== 'active' ||
        new Date(isoString(row.expires_at)).getTime() <= Date.now()
      )
        return null;
      await tx.query(
        'INSERT INTO refresh_sessions(id,family_id,token_hash,expires_at) VALUES($1,$2,$3,$4)',
        [newId, row.family_id, tokenHash(next, this.c), row.expires_at],
      );
      await tx.query('UPDATE refresh_sessions SET used_at=now(),replaced_by_id=$2 WHERE id=$1', [
        row.id,
        newId,
      ]);
      return {
        reuse: false,
        userId,
        familyId: row.family_id,
        version: row.auth_version,
        displayName: row.display_name,
        expires: row.expires_at,
      };
    });
    if (!result || result.reuse) throw unauthorized();
    return {
      raw: next,
      expires: new Date(isoString(result.expires)),
      data: {
        accessToken: await accessToken(
          { sub: result.userId, sid: result.familyId, uv: result.version },
          this.c,
        ),
        expiresIn: this.c.ACCESS_TTL_SECONDS,
        user: { id: result.userId, displayName: result.displayName },
        contexts: await this.contexts(result.userId),
        activeContext: null,
      },
    };
  }
  async logout(raw: string | undefined, requestId: string) {
    if (!raw) return;
    await this.db.tx(async (tx) => {
      const r = await tx.query(
        'SELECT f.id,f.user_id FROM session_families f JOIN refresh_sessions r ON r.family_id=f.id WHERE r.token_hash=$1',
        [tokenHash(raw, this.c)],
      );
      if (r.rowCount) {
        await this.lock(tx, r.rows[0].user_id);
        await tx.query(
          "UPDATE session_families SET revoked_at=COALESCE(revoked_at,now()),revoke_reason='logout' WHERE id=$1",
          [r.rows[0].id],
        );
        await tx.query(
          'INSERT INTO identity_audit_events(actor_user_id,action_code,session_id,request_id) VALUES($1,$2,$3,$4)',
          [r.rows[0].user_id, 'auth.logout', r.rows[0].id, requestId],
        );
      }
    });
  }
  async me(ctx: Context) {
    const user = await this.userById(ctx.userId);
    const profile = user
      ? {
          id: user.id,
          displayName: user.displayName,
          normalizedLogin: user.normalizedLogin,
          email: user.normalizedLogin,
        }
      : null;
    return {
      user: profile,
      contexts: await this.contexts(ctx.userId),
      platformPermissions: [],
      activeContext: ctx.accountId
        ? {
            accountId: ctx.accountId,
            contextId: ctx.contextId,
            contextType: ctx.contextType,
            role: ctx.role,
            isSuperAdmin: Boolean(ctx.isSuperAdmin),
          }
        : null,
    };
  }
  async updateMyProfile(ctx: Context, displayName: string, requestId: string) {
    const trimmed = displayName.trim();
    return this.db.tx(async (tx) => {
      await this.lock(tx, ctx.userId);
      const existing = await tx.query(
        "SELECT id, normalized_login FROM users WHERE id=$1 AND status='active'",
        [ctx.userId],
      );
      if (!existing.rowCount) throw unauthorized();
      await tx.query('UPDATE users SET display_name=$2 WHERE id=$1', [ctx.userId, trimmed]);
      await tx.query(
        'INSERT INTO identity_audit_events(actor_user_id,action_code,session_id,request_id) VALUES($1,$2,$3,$4)',
        [ctx.userId, 'auth.profile_updated', ctx.familyId, requestId],
      );
      return {
        id: ctx.userId,
        displayName: trimmed,
        email: existing.rows[0].normalized_login,
      };
    });
  }
  async changeMyPassword(
    ctx: Context,
    currentPassword: string,
    newPassword: string,
    requestId: string,
  ) {
    const nextHash = await passwordHash(newPassword);
    return this.db.tx(async (tx) => {
      await this.lock(tx, ctx.userId);
      const userRow = (
        await tx.query(
          "SELECT id, password_hash, auth_version FROM users WHERE id=$1 AND status='active' AND credential_state='ready'",
          [ctx.userId],
        )
      ).rows[0];
      if (!userRow) throw unauthorized();
      const matches = await verifyPassword(currentPassword, userRow.password_hash);
      if (!matches) {
        throw new Problem(400, 'INVALID_PASSWORD', 'Current password is incorrect.', {
          currentPassword: 'Current password is incorrect.',
        });
      }
      const nextVersion = Number(userRow.auth_version) + 1;
      await tx.query('UPDATE users SET password_hash=$2, auth_version=$3 WHERE id=$1', [
        ctx.userId,
        nextHash,
        nextVersion,
      ]);
      await tx.query(
        tx.dialect === 'mariadb'
          ? "UPDATE session_families SET revoked_at=COALESCE(revoked_at,UTC_TIMESTAMP(6)), revoke_reason='password_changed' WHERE user_id=$1 AND id<>$2 AND revoked_at IS NULL"
          : "UPDATE session_families SET revoked_at=COALESCE(revoked_at,now()), revoke_reason='password_changed' WHERE user_id=$1 AND id<>$2 AND revoked_at IS NULL",
        [ctx.userId, ctx.familyId],
      );
      await tx.query(
        'INSERT INTO identity_audit_events(actor_user_id,action_code,session_id,request_id) VALUES($1,$2,$3,$4)',
        [ctx.userId, 'auth.password_changed', ctx.familyId, requestId],
      );
      const claims: Claims = {
        sub: ctx.userId,
        sid: ctx.familyId,
        uv: nextVersion,
        ...(ctx.accountId
          ? {
              accountId: ctx.accountId,
              contextId: ctx.contextId,
              contextType: ctx.contextType,
              role: ctx.role,
              gv: ctx.grantVersion,
            }
          : {}),
      };
      return {
        updated: true,
        accessToken: await accessToken(claims, this.c),
        expiresIn: this.c.ACCESS_TTL_SECONDS,
      };
    });
  }
  async sessions(ctx: Context) {
    return (
      await this.db.query(
        'SELECT id,created_at AS "createdAt",expires_at AS "expiresAt",revoked_at AS "revokedAt" FROM session_families WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100',
        [ctx.userId],
      )
    ).rows.map((s) => ({ ...s, current: s.id === ctx.familyId }));
  }
  async revoke(ctx: Context, id: string, requestId: string) {
    await this.db.tx(async (tx) => {
      await this.lock(tx, ctx.userId);
      const r = await tx.query(
        tx.dialect === 'mariadb'
          ? "UPDATE session_families SET revoked_at=COALESCE(revoked_at,UTC_TIMESTAMP(6)),revoke_reason='user_revoked' WHERE id=$1 AND user_id=$2"
          : "UPDATE session_families SET revoked_at=COALESCE(revoked_at,now()),revoke_reason='user_revoked' WHERE id=$1 AND user_id=$2 RETURNING id",
        [id, ctx.userId],
      );
      if (!r.rowCount) throw missing();
      await tx.query(
        'INSERT INTO identity_audit_events(actor_user_id,action_code,session_id,request_id) VALUES($1,$2,$3,$4)',
        [ctx.userId, 'auth.session_revoked', id, requestId],
      );
    });
  }
  async requestRecovery(email: string, ip: string, requestId: string) {
    await this.limit('recovery', email, ip, 5);
    const user = await this.userByLogin(email);
    if (user?.status === 'active' && user.credentialState === 'ready') {
      const raw = opaque(),
        expires = new Date(Date.now() + this.c.RECOVERY_TTL_MINUTES * 60000);
      await this.db.tx(async (tx) => {
        await this.lock(tx, user.id);
        await tx.query(
          'UPDATE recovery_tokens SET consumed_at=now() WHERE user_id=$1 AND consumed_at IS NULL',
          [user.id],
        );
        const r = await tx.query(
          'INSERT INTO recovery_tokens(user_id,token_hash,expires_at) VALUES($1,$2,$3) RETURNING id',
          [user.id, tokenHash(raw, this.c), expires],
        );
        await tx.query(
          'INSERT INTO recovery_deliveries(user_id,token_id,encrypted_token) VALUES($1,$2,$3)',
          [user.id, r.rows[0].id, encrypt(raw, this.c)],
        );
        await tx.query(
          'INSERT INTO identity_audit_events(actor_user_id,action_code,request_id) VALUES($1,$2,$3)',
          [user.id, 'auth.recovery_requested', requestId],
        );
      });
      setImmediate(() => void this.deliverRecovery().catch(() => {}));
    }
    return { message: 'If an active account matches, recovery instructions will be delivered.' };
  }
  async deliverRecovery() {
    const rows = await this.db.tx(async (tx) => {
      if (tx.dialect === 'mariadb') {
        const picked = (
          await tx.query(
            `SELECT * FROM recovery_deliveries
             WHERE state='queued' AND (leased_until IS NULL OR leased_until < UTC_TIMESTAMP(6))
             ORDER BY created_at ASC
             LIMIT 10
             FOR UPDATE SKIP LOCKED`,
          )
        ).rows;
        for (const row of picked) {
          await tx.query(
            `UPDATE recovery_deliveries
             SET attempts=attempts+1, leased_until=DATE_ADD(UTC_TIMESTAMP(6), INTERVAL 60 SECOND)
             WHERE id=$1`,
            [row.id],
          );
          row.attempts = Number(row.attempts) + 1;
        }
        return picked;
      }
      return (
        await tx.query(
          `UPDATE recovery_deliveries d SET attempts=d.attempts+1,leased_until=now()+interval '60 seconds' FROM (SELECT id FROM recovery_deliveries WHERE state='queued' AND (leased_until IS NULL OR leased_until<now()) ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 10) picked WHERE d.id=picked.id RETURNING d.*`,
        )
      ).rows;
    });
    for (const row of rows) {
      const t = await this.db.query(
        'SELECT t.expires_at,t.consumed_at,u.normalized_login FROM recovery_tokens t JOIN users u ON u.id=t.user_id WHERE t.id=$1',
        [row.token_id],
      );
      const token = t.rows[0];
      if (!token || token.consumed_at || new Date(isoString(token.expires_at)).getTime() <= Date.now()) {
        await this.db.query(
          "UPDATE recovery_deliveries SET state='expired',encrypted_token='' WHERE id=$1",
          [row.id],
        );
        continue;
      }
      try {
        await this.delivery.send({
          id: row.id,
          to: token.normalized_login,
          url: this.c.WEB_ORIGIN + '/reset-password#token=' + decrypt(row.encrypted_token, this.c),
        });
        await this.db.query(
          "UPDATE recovery_deliveries SET state='delivered',delivered_at=now(),encrypted_token='' WHERE id=$1",
          [row.id],
        );
      } catch {
        await this.db.query(
          "UPDATE recovery_deliveries SET last_error_code='delivery_unavailable' WHERE id=$1",
          [row.id],
        );
      }
    }
  }
  async completeRecovery(raw: string, password: string, requestId: string) {
    const hash = await passwordHash(password);
    await this.db.tx(async (tx) => {
      const known = await tx.query('SELECT user_id FROM recovery_tokens WHERE token_hash=$1', [
        tokenHash(raw, this.c),
      ]);
      if (!known.rowCount)
        throw new Problem(422, 'INVALID_RECOVERY', 'Recovery link is invalid or expired.');
      const uid = known.rows[0].user_id;
      await this.lock(tx, uid);
      const r = await tx.query('SELECT * FROM recovery_tokens WHERE token_hash=$1 FOR UPDATE', [
        tokenHash(raw, this.c),
      ]);
      const t = r.rows[0];
      if (t.consumed_at || new Date(isoString(t.expires_at)).getTime() <= Date.now())
        throw new Problem(422, 'INVALID_RECOVERY', 'Recovery link is invalid or expired.');
      const updated = await tx.query(
        "UPDATE users SET password_hash=$2,auth_version=auth_version+1 WHERE id=$1 AND status='active'",
        [uid, hash],
      );
      if (!updated.rowCount)
        throw new Problem(422, 'INVALID_RECOVERY', 'Recovery link is invalid or expired.');
      await tx.query(
        'UPDATE recovery_tokens SET consumed_at=now() WHERE user_id=$1 AND consumed_at IS NULL',
        [uid],
      );
      await tx.query(
        "UPDATE session_families SET revoked_at=COALESCE(revoked_at,now()),revoke_reason='password_reset' WHERE user_id=$1",
        [uid],
      );
      await tx.query(
        'INSERT INTO identity_audit_events(actor_user_id,action_code,request_id) VALUES($1,$2,$3)',
        [uid, 'auth.password_reset', requestId],
      );
    });
    return { message: 'Password changed. Sign in with your new password.' };
  }
}
