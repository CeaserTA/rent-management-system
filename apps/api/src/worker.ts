import 'reflect-metadata';
import { z } from 'zod';
import { BillingService } from './billing.js';
import { Database } from './database.js';
import { BullMqTransport, Outbox } from './jobs.js';
import type { BullWorker } from './queue.js';
import { serviceDeadline } from './service-timeout.js';
async function main() {
  const c = z
    .object({
      WORKER_DATABASE_URL: z.string().startsWith('postgresql://'),
      BACKGROUND_JOBS: z.enum(['bullmq', 'database-cron']).default('bullmq'),
      REDIS_URL: z.string().optional(),
      QUEUE_NAME: z
        .string()
        .regex(/^[A-Za-z0-9_-]{1,64}$/)
        .default('rental-foundation'),
      QUEUE_PREFIX: z
        .string()
        .regex(/^[A-Za-z0-9_-]{1,64}$/)
        .default('rental'),
      QUEUE_READY_TIMEOUT_MS: z.coerce.number().int().min(100).max(30000).default(3000),
    })
    .parse(process.env);
  if (c.BACKGROUND_JOBS === 'database-cron')
    throw new Error('Persistent worker startup is disabled in database-cron mode.');
  const redisUrl = c.REDIS_URL;
  if (!redisUrl) throw new Error('REDIS_URL is required for the BullMQ worker.');
  const db = new Database({ ...c, DATABASE_URL: c.WORKER_DATABASE_URL }, true),
    transport = new BullMqTransport({ ...c, REDIS_URL: redisUrl }),
    billing = new BillingService(db),
    outbox = new Outbox(db, transport, (tx, account, lease, work) =>
      billing.queued(tx, account, lease, work),
    );
  let worker: BullWorker | undefined,
    timer: ReturnType<typeof setInterval> | undefined,
    stopping: Promise<void> | undefined,
    dispatching = false;
  const stop = () =>
    (stopping ??= (async () => {
      if (timer) clearInterval(timer);
      if (worker)
        try {
          await serviceDeadline(worker.close(), c.QUEUE_READY_TIMEOUT_MS);
        } catch {
          await worker.close(true).catch(() => {});
        }
      await transport.close();
      await db.close();
    })());
  const dispatch = async () => {
    if (dispatching || stopping) return;
    dispatching = true;
    try {
      await outbox.dispatch();
    } finally {
      dispatching = false;
    }
  };
  try {
    worker = await transport.worker((job) => outbox.consume(job).then(() => {}));
    await serviceDeadline(worker.waitUntilReady(), c.QUEUE_READY_TIMEOUT_MS);
    await dispatch();
    timer = setInterval(
      () =>
        void dispatch().catch(() => console.error('Outbox dispatch unavailable; events retained.')),
      1000,
    );
    process.once('SIGINT', () => void stop());
    process.once('SIGTERM', () => void stop());
    console.log('Foundation worker ready.');
  } catch (error) {
    await stop();
    throw error;
  }
}
void main().catch(() => {
  console.error('Worker could not start. Check configured queue and database services.');
  process.exitCode = 1;
});
