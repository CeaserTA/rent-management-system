import type { Config } from './config.js';
import type { DatabaseAdapter } from './database.js';
import { dependency } from './errors.js';
import { redisConnection, serviceDeadline } from './service-timeout.js';
export type JobEnvelope = { accountId: string; eventId: string };
export interface JobTransport {
  enqueue(job: JobEnvelope): Promise<void>;
  ready(): Promise<boolean>;
  close(): Promise<void>;
}
/** API-side health adapter for deployments where cPanel cron consumes the durable outbox. */
export class DatabaseCronTransport implements JobTransport {
  constructor(readonly db: Pick<DatabaseAdapter, 'query'>) {}
  async enqueue(_job: JobEnvelope) {
    throw dependency('Database cron mode does not publish directly; scheduled processing owns the outbox.');
  }
  async ready() {
    try {
      await this.db.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  }
  async close() {}
}
export interface BullQueue {
  add(name: string, data: JobEnvelope, options: Record<string, unknown>): Promise<unknown>;
  waitUntilReady(): Promise<unknown>;
  readonly client: Promise<{ ping(): Promise<string> }>;
  on(event: string, handler: (...args: unknown[]) => void): unknown;
  close(): Promise<void>;
  disconnect(): Promise<void>;
}
export interface BullWorker {
  waitUntilReady(): Promise<unknown>;
  on(event: string, handler: (...args: unknown[]) => void): unknown;
  close(force?: boolean): Promise<void>;
}
export interface BullRuntime {
  Queue: new (name: string, options: Record<string, unknown>) => BullQueue;
  Worker: new (
    name: string,
    processor: (job: { data: JobEnvelope }) => Promise<void>,
    options: Record<string, unknown>,
  ) => BullWorker;
}
type Settings = Pick<Config, 'REDIS_URL'> &
  Partial<Pick<Config, 'QUEUE_NAME' | 'QUEUE_PREFIX' | 'QUEUE_READY_TIMEOUT_MS'>>;
export class BullMqTransport implements JobTransport {
  private queue?: BullQueue;
  private initializing?: Promise<BullQueue>;
  private closed = false;
  readonly deadline: number;
  readonly name: string;
  readonly prefix: string;
  constructor(
    readonly c: Settings,
    private readonly runtime: () => Promise<BullRuntime> = async () => {
      const packageName = 'bullmq';
      return import(packageName);
    },
  ) {
    redisConnection(c.REDIS_URL);
    this.deadline = c.QUEUE_READY_TIMEOUT_MS ?? 3000;
    this.name = c.QUEUE_NAME ?? 'rental-foundation';
    this.prefix = c.QUEUE_PREFIX ?? 'rental';
  }
  async getQueue() {
    if (this.closed) throw dependency('Queue transport is closed.');
    if (this.queue) return this.queue;
    if (!this.initializing)
      this.initializing = (async () => {
        let engine: BullRuntime;
        try {
          engine = await this.runtime();
        } catch {
          throw dependency('BullMQ/Redis runtime is not installed or configured.');
        }
        const queue = new engine.Queue(this.name, {
          connection: redisConnection(this.c.REDIS_URL),
          prefix: this.prefix,
        });
        // EventEmitter errors must not crash the API or print a credential-bearing connection error.
        queue.on('error', () => {});
        this.queue = queue;
        return queue;
      })().finally(() => {
        this.initializing = undefined;
      });
    return this.initializing;
  }
  async enqueue(job: JobEnvelope) {
    const queue = await this.getQueue();
    await serviceDeadline(
      queue.add('foundation', job, {
        jobId: job.accountId + '-' + job.eventId,
        attempts: 8,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: { age: 86400, count: 10000 },
        removeOnFail: { count: 10000 },
      }),
      this.deadline,
      'Queue publication timed out; the durable event remains pending.',
    );
  }
  async ready() {
    try {
      const queue = await this.getQueue();
      return await serviceDeadline(
        (async () => {
          await queue.waitUntilReady();
          const client = await queue.client;
          return (await client.ping()) === 'PONG';
        })(),
        this.deadline,
      );
    } catch {
      return false;
    }
  }
  async worker(consumer: (job: JobEnvelope) => Promise<void>) {
    let engine: BullRuntime;
    try {
      engine = await this.runtime();
    } catch {
      throw dependency('BullMQ/Redis runtime is not installed or configured.');
    }
    const worker = new engine.Worker(this.name, async (job) => consumer(job.data), {
      connection: redisConnection(this.c.REDIS_URL, true),
      prefix: this.prefix,
      concurrency: 4,
    });
    worker.on('error', () => {});
    return worker;
  }
  async close() {
    if (this.closed) return;
    this.closed = true;
    const queue = this.queue ?? (await this.initializing?.catch(() => undefined));
    if (queue)
      try {
        await serviceDeadline(queue.close(), this.deadline);
      } catch {
        await queue.disconnect().catch(() => {});
      }
  }
}
