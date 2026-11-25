import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { Database } from './database.js';
import { dependency, missing } from './errors.js';
import type { JobEnvelope, JobTransport } from './queue.js';
export { BullMqTransport, type JobEnvelope, type JobTransport } from './queue.js';
export class Outbox {
  readonly owner = randomUUID();
  constructor(
    readonly db: Database,
    readonly transport: JobTransport,
    readonly billing?: (
      tx: PoolClient,
      account: string,
      leaseId: string,
      workId: string,
    ) => Promise<unknown>,
  ) {}
  async dispatch() {
    if (!(await this.transport.ready()))
      throw dependency('Queue transport is unavailable; durable outbox remains pending.');
    const claimed = (await this.db.query('SELECT * FROM claim_outbox($1,$2)', [25, this.owner]))
      .rows;
    let published = 0;
    for (const e of claimed) {
      try {
        await this.transport.enqueue({ accountId: e.account_id, eventId: e.event_id });
        await this.db.tx(async (tx) => {
          await tx.query(
            'UPDATE outbox_events SET published_at=now(),leased_until=NULL WHERE account_id=$1 AND event_id=$2 AND lease_owner=$3',
            [e.account_id, e.event_id, this.owner],
          );
        }, e.account_id);
        published++;
      } catch {
        await this.db.tx(async (tx) => {
          await tx.query(
            "UPDATE outbox_events SET leased_until=NULL,next_attempt_at=now()+interval '10 seconds' WHERE account_id=$1 AND event_id=$2 AND lease_owner=$3",
            [e.account_id, e.event_id, this.owner],
          );
        }, e.account_id);
      }
    }
    return published;
  }
  async consume(job: JobEnvelope) {
    return this.db.tx(async (tx) => {
      const event = (
        await tx.query('SELECT * FROM outbox_events WHERE account_id=$1 AND event_id=$2', [
          job.accountId,
          job.eventId,
        ])
      ).rows[0];
      if (!event) throw missing();
      if (event.event_type === 'billing.requested') {
        const source = await tx.query(
          "SELECT l.id FROM leases l JOIN landlord_accounts a ON a.id=l.account_id JOIN billing_work w ON w.account_id=l.account_id AND w.lease_id=l.id WHERE l.account_id=$1 AND l.id=$2 AND w.id=$3 AND l.state='active' AND a.state='active'",
          [job.accountId, event.aggregate_id, event.payload.workId],
        );
        if (
          !this.billing ||
          event.aggregate_type !== 'lease' ||
          event.payload.leaseId !== event.aggregate_id ||
          !source.rowCount
        )
          throw missing();
        const inserted = await tx.query(
          "INSERT INTO processed_events(account_id,event_id,consumer_code) VALUES($1,$2,'billing.v1') ON CONFLICT DO NOTHING RETURNING event_id",
          [job.accountId, job.eventId],
        );
        if (!inserted.rowCount) return { duplicate: true };
        await this.billing(tx, job.accountId, event.aggregate_id, event.payload.workId);
        await tx.query(
          "INSERT INTO job_runs(account_id,event_id,consumer_code,state) VALUES($1,$2,'billing.v1','completed')",
          [job.accountId, job.eventId],
        );
        return { duplicate: false };
      }
      const source = await tx.query(
        "SELECT f.id FROM files f JOIN landlord_accounts a ON a.id=f.account_id WHERE f.account_id=$1 AND f.id=$2 AND a.state='active'",
        [job.accountId, event.aggregate_id],
      );
      if (
        event.aggregate_type !== 'file' ||
        event.payload.fileId !== event.aggregate_id ||
        !source.rowCount
      )
        throw missing();
      const allowed = ['foundation.file.requested', 'foundation.file.finalized'];
      if (!allowed.includes(event.event_type)) throw new Error('Unregistered event consumer.');
      const inserted = await tx.query(
        "INSERT INTO processed_events(account_id,event_id,consumer_code) VALUES($1,$2,'foundation.v1') ON CONFLICT DO NOTHING RETURNING event_id",
        [job.accountId, job.eventId],
      );
      if (!inserted.rowCount) return { duplicate: true };
      await tx.query(
        "INSERT INTO job_runs(account_id,event_id,consumer_code,state) VALUES($1,$2,'foundation.v1','completed')",
        [job.accountId, job.eventId],
      );
      await tx.query(
        'INSERT INTO audit_events(account_id,process_identity,action_code,target_type,target_id,request_id,safe_change) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [
          job.accountId,
          'foundation-worker',
          'job.event_processed',
          event.aggregate_type,
          event.aggregate_id,
          randomUUID(),
          JSON.stringify({ eventId: job.eventId }),
        ],
      );
      return { duplicate: false };
    }, job.accountId);
  }
}
