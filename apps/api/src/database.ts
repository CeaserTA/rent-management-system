import { Pool, type QueryResultRow } from 'pg';
import type { Config } from './config.js';
import type { SqlClient, SqlResult } from './sql.js';
export interface DatabaseAdapter {
  query<T = any>(sql: string, values?: readonly unknown[]): Promise<SqlResult<T>>;
  tx<T>(fn: (client: SqlClient) => Promise<T>, accountId?: string): Promise<T>;
  close(): Promise<void>;
}
export class Database implements DatabaseAdapter {
  readonly pool: Pool;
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
  }
  async query<T = any>(
    sql: string,
    values: readonly unknown[] = [],
  ): Promise<SqlResult<T>> {
    const result = await this.pool.query<T & QueryResultRow>(sql, [...values]);
    return {
      rows: result.rows as T[],
      rowCount: result.rowCount ?? result.rows.length,
    };
  }
  async tx<T>(fn: (c: SqlClient) => Promise<T>, accountId?: string): Promise<T> {
    const c = await this.pool.connect();
    const client: SqlClient = {
      query: async <Row = any>(text: string, values: readonly unknown[] = []) => {
        const result = await c.query<Row & QueryResultRow>(text, [...values]);
        return { rows: result.rows as Row[], rowCount: result.rowCount ?? result.rows.length };
      },
      release: () => c.release(),
    };
    try {
      await c.query('BEGIN');
      await c.query("SET LOCAL statement_timeout='10s'");
      if (accountId) await c.query("SELECT set_config('app.account_id',$1,true)", [accountId]);
      const value = await fn(client);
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
    await this.pool.end();
  }
}
