import { Pool, type QueryResultRow } from 'pg';
import type { Config } from './config.js';
import type { SqlClient, SqlDialect, SqlResult } from './sql.js';
import { MariaDbDatabase } from './mariadb-database.js';
export interface DatabaseAdapter {
  readonly dialect: SqlDialect;
  query<T = any>(sql: string, values?: readonly unknown[]): Promise<SqlResult<T>>;
  tx<T>(fn: (client: SqlClient) => Promise<T>, accountId?: string): Promise<T>;
  close(): Promise<void>;
}
export class Database implements DatabaseAdapter {
  readonly dialect: SqlDialect;
  readonly pool?: Pool;
  private readonly maria?: MariaDbDatabase;
  constructor(
    readonly config: Pick<Config, 'DATABASE_URL' | 'WORKER_DATABASE_URL'>,
    worker = false,
  ) {
    const url = worker ? config.WORKER_DATABASE_URL : config.DATABASE_URL;
    if (!url) throw new Error('Worker database URL required.');
    if (url.startsWith('mysql://')) {
      this.dialect = 'mariadb';
      this.maria = new MariaDbDatabase(url);
      return;
    }
    this.dialect = 'postgres';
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
    if (this.maria) return this.maria.query<T>(sql, values);
    const result = await this.pool!.query<T & QueryResultRow>(sql, [...values]);
    return {
      rows: result.rows as T[],
      rowCount: result.rowCount ?? result.rows.length,
    };
  }
  async tx<T>(fn: (c: SqlClient) => Promise<T>, accountId?: string): Promise<T> {
    if (this.maria) return this.maria.tx(fn, accountId);
    const c = await this.pool!.connect();
    const client: SqlClient = {
      dialect: 'postgres',
      query: async <Row = any>(text: string, values: readonly unknown[] = []) => {
        const result = await c.query<Row & QueryResultRow>(text, [...values]);
        return { rows: result.rows as Row[], rowCount: result.rowCount ?? result.rows.length };
      },
      lock: async (namespace: number, key: string) => {
        await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,$2))', [key, namespace]);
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
    if (this.maria) await this.maria.close();
    else await this.pool!.end();
  }
}
