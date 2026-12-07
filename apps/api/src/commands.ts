import { randomUUID } from 'node:crypto';
import { parseJson, type SqlClient } from './sql.js';
import type { DatabaseAdapter } from './database.js';
import type { Context } from './auth.js';
import { bad, conflict } from './errors.js';
import { canonical, digest } from './crypto.js';

export type CommandAudit = {
  action: string;
  targetId: string;
  targetType: string;
  safeChange?: Record<string, unknown>;
};

export class Commands {
  constructor(readonly db: DatabaseAdapter) {}
  async replay(
    ctx: Context,
    route: string,
    key: string,
    input: unknown,
    authorize: (tx: SqlClient) => Promise<unknown>,
  ) {
    return this.db.tx(async (tx) => {
      await authorize(tx);
      return this.cached(tx, ctx, route, key, input);
    }, ctx.accountId);
  }
  async cached(tx: SqlClient, ctx: Context, route: string, key: string, input: unknown) {
    if (!/^[A-Za-z0-9._:-]{8,128}$/.test(key))
      throw bad('Idempotency-Key of 8–128 safe characters is required.');
    const r = await tx.query(
      'SELECT request_hash,protected_result FROM idempotency_requests WHERE account_id=$1 AND principal_id=$2 AND route_key=$3 AND client_key=$4',
      [ctx.accountId, ctx.userId, route, key],
    );
    if (!r.rowCount) return null;
    if (r.rows[0].request_hash !== digest(canonical(input)))
      throw conflict('This idempotency key was used with a different request.');
    return parseJson(r.rows[0].protected_result);
  }
  async run<T>(
    ctx: Context,
    requestId: string,
    route: string,
    key: string,
    input: unknown,
    authorize: (tx: SqlClient) => Promise<unknown>,
    mutation: (tx: SqlClient) => Promise<CommandAudit & {
      data: T;
      additionalAudit?: CommandAudit[];
      event?: { type: string; payload: Record<string, unknown> };
    }>,
    status = 200,
  ) {
    return this.db.tx(async (tx) => {
      await tx.lock(67415, ctx.accountId + ':' + ctx.userId + ':' + route + ':' + key);
      await authorize(tx);
      const prior = await this.cached(tx, ctx, route, key, input);
      if (prior) return prior as T;
      const result = await mutation(tx);
      for (const entry of [result, ...(result.additionalAudit ?? [])]) {
        await tx.query(
          'INSERT INTO audit_events(account_id,actor_user_id,action_code,target_type,target_id,request_id,safe_change) VALUES($1,$2,$3,$4,$5,$6,$7)',
          [ctx.accountId, ctx.userId, entry.action, entry.targetType, entry.targetId,
            requestId, JSON.stringify(entry.safeChange ?? {})],
        );
      }
      if (result.event)
        await tx.query(
          'INSERT INTO outbox_events(event_id,account_id,aggregate_type,aggregate_id,event_type,payload) VALUES($1,$2,$3,$4,$5,$6)',
          [
            randomUUID(),
            ctx.accountId,
            result.targetType,
            result.targetId,
            result.event.type,
            JSON.stringify(result.event.payload),
          ],
        );
      await tx.query(
        'INSERT INTO idempotency_requests(account_id,principal_id,route_key,client_key,request_hash,status,protected_result) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [
          ctx.accountId,
          ctx.userId,
          route,
          key,
          digest(canonical(input)),
          status,
          JSON.stringify(result.data),
        ],
      );
      return result.data;
    }, ctx.accountId);
  }
}
