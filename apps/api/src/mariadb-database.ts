import { createPool, type Pool } from 'mysql2/promise';
import type { DatabaseAdapter } from './database.js';
import { MariaDbSqlClient } from './sql.js';
import type { SqlClient, SqlResult } from './sql.js';

export function mariaDbPoolOptions(connectionString: string) {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error('MariaDB connection URL is invalid.');
  }
  if (url.protocol !== 'mysql:' || !url.hostname || !url.pathname.slice(1))
    throw new Error('MariaDB connection URL must be mysql:// with a host and database.');
  if (url.search || url.hash) throw new Error('MariaDB connection URL must not contain query options.');
  return {
    host: url.hostname,
    port: Number(url.port) || 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
    waitForConnections: true,
    connectionLimit: 10,
    connectTimeout: 4000,
    timezone: 'Z' as const,
    dateStrings: true as const,
    supportBigNumbers: true,
    bigNumberStrings: true,
    charset: 'utf8mb4',
  };
}

/**
 * MariaDB transport/transaction adapter. Database selects it for mysql:// URLs.
 * MariaDB does not apply PostgreSQL account RLS policies, so service SQL and
 * database constraints must keep their explicit account scoping and guards.
 */
export class MariaDbDatabase implements DatabaseAdapter {
  readonly dialect = 'mariadb' as const;
  readonly pool: Pool;

  constructor(connectionString: string, pool?: Pool) {
    this.pool = pool ?? createPool(mariaDbPoolOptions(connectionString));
    this.pool.on('connection', (connection) => {
      connection.on('error', (error) => {
        console.error('MariaDB connection error:', 'code' in error ? error.code : 'UNKNOWN');
      });
    });
  }

  async query<Row = any>(sql: string, values: readonly unknown[] = []): Promise<SqlResult<Row>> {
    const connection = await this.pool.getConnection();
    const client = new MariaDbSqlClient(connection);
    try {
      await connection.query("SET time_zone = '+00:00'");
      await connection.query('SET @app_deleting_unused_property = NULL, @app_account_id = NULL, @app_property_timezone = NULL, @app_property_local_date = NULL');
      return await client.query<Row>(sql, values);
    } finally {
      await client.releaseLocks();
      await connection.query('SET @app_deleting_unused_property = NULL, @app_account_id = NULL, @app_property_timezone = NULL, @app_property_local_date = NULL').catch(() => {});
      client.release();
    }
  }

  async tx<T>(operation: (client: SqlClient) => Promise<T>, accountId?: string): Promise<T> {
    const connection = await this.pool.getConnection();
    const client = new MariaDbSqlClient(connection);
    try {
      await connection.query("SET time_zone = '+00:00'");
      await connection.query('SET @app_deleting_unused_property = NULL, @app_account_id = NULL, @app_property_timezone = NULL, @app_property_local_date = NULL');
      await connection.beginTransaction();
      if (accountId) await connection.query('SET @app_account_id = ?', [accountId]);
      const result = await operation(client);
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback().catch(() => {});
      throw error;
    } finally {
      await client.releaseLocks();
      await connection.query('SET @app_deleting_unused_property = NULL, @app_account_id = NULL, @app_property_timezone = NULL, @app_property_local_date = NULL').catch(() => {});
      client.release();
    }
  }

  async close() {
    await this.pool.end();
  }
}
