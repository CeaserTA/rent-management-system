import { Pool, type PoolClient, type QueryResultRow } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';
import type { Config } from './config.js';
export class Database {
  readonly pool: Pool;
  readonly prisma: PrismaClient;
  constructor(
    readonly config: Pick<Config, 'DATABASE_URL' | 'WORKER_DATABASE_URL'>,
    worker = false,
  ) {
    const url = worker ? config.WORKER_DATABASE_URL : config.DATABASE_URL;
    if (!url) throw new Error('Worker database URL required.');
    this.pool = new Pool({
      connectionString: url,
      max: 10,
      connectionTimeoutMillis: 4000,
      idleTimeoutMillis: 10000,
    });
    this.pool.on('error', (err) => {
      console.error('Idle database pool error:', err instanceof Error ? err.message : String(err));
    });
    this.prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: url, max: 5, connectionTimeoutMillis: 4000 }),
    });
  }
  async query<T extends QueryResultRow = QueryResultRow>(sql: string, values: unknown[] = []) {
    return this.pool.query<T>(sql, values);
  }
  async tx<T>(fn: (c: PoolClient) => Promise<T>, accountId?: string): Promise<T> {
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      await c.query("SET LOCAL statement_timeout='10s'");
      if (accountId) await c.query("SELECT set_config('app.account_id',$1,true)", [accountId]);
      const value = await fn(c);
      await c.query('COMMIT');
      return value;
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    } finally {
      c.release();
    }
  }
  async close() {
    await this.prisma.$disconnect();
    await this.pool.end();
  }
}
