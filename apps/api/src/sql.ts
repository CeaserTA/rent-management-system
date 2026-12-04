import { createHash } from 'node:crypto';
import type { PoolConnection } from 'mysql2/promise';

/** Minimal query/transaction surface shared by the PostgreSQL and MariaDB adapters. */
// Existing raw-query code follows node-postgres' row typing. Keep parity while adapters change;
// domain contracts and validated request inputs remain explicitly typed.
export type SqlDialect = 'postgres' | 'mariadb';
export type SqlRow = Record<string, any>;

export type SqlResult<Row = any> = {
  rows: Row[];
  rowCount: number;
};

export interface SqlClient {
  readonly dialect: SqlDialect;
  query<Row = any>(
    text: string,
    values?: readonly unknown[],
  ): Promise<SqlResult<Row>>;
  lock(namespace: number, key: string): Promise<void>;
  release(): void;
}

export function parseJson<T = any>(value: unknown): T {
  if (typeof value === 'string') return JSON.parse(value) as T;
  return value as T;
}

export function isoString(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  const s = String(value);
  if (/^\d{4}-\d{2}-\d{2} /.test(s)) return new Date(s.replace(' ', 'T') + 'Z').toISOString();
  return new Date(s).toISOString();
}

export function nowSql(tx: Pick<SqlClient, 'dialect'>): string {
  return tx.dialect === 'mariadb' ? 'UTC_TIMESTAMP(6)' : 'clock_timestamp()';
}

export function localDate(timezone: string, at: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(at);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  if (!year || !month || !day) throw new Error(`Unable to resolve local date for timezone: ${timezone}`);
  return `${year}-${month}-${day}`;
}

/** Supply the app-validated property-local day to MariaDB triggers without timezone tables. */
export async function setPropertyDateContext(
  tx: SqlClient,
  timezone: string,
  date = localDate(timezone),
): Promise<void> {
  if (tx.dialect === 'mariadb') {
    await tx.query('SET @app_property_timezone=$1,@app_property_local_date=$2', [timezone, date]);
  }
}

export function addSecondsSql(tx: Pick<SqlClient, 'dialect'>, seconds: number): string {
  if (!Number.isInteger(seconds)) throw new Error('Interval seconds must be an integer.');
  return tx.dialect === 'mariadb'
    ? `DATE_ADD(UTC_TIMESTAMP(6), INTERVAL ${seconds} SECOND)`
    : `now() + interval '${seconds} seconds'`;
}

export function addMinutesSql(tx: Pick<SqlClient, 'dialect'>, minutes: number): string {
  if (!Number.isInteger(minutes)) throw new Error('Interval minutes must be an integer.');
  return tx.dialect === 'mariadb'
    ? `DATE_ADD(UTC_TIMESTAMP(6), INTERVAL ${minutes} MINUTE)`
    : `now() + interval '${minutes} minutes'`;
}

export function addDaysSql(tx: Pick<SqlClient, 'dialect'>, days: number): string {
  if (!Number.isInteger(days)) throw new Error('Interval days must be an integer.');
  return tx.dialect === 'mariadb'
    ? `DATE_ADD(UTC_TIMESTAMP(6), INTERVAL ${days} DAY)`
    : `now() + interval '${days} days'`;
}

/**
 * Translates the small, mechanical part of this codebase's PostgreSQL query
 * notation for mysql2's text-query protocol. It is not a general SQL port:
 * callers must still review dialect-specific statements and transaction
 * semantics before using a MariaDB connection.
 */
export function mariaDbBindings(sql: string, values: readonly unknown[] = []) {
  let output = '';
  const bound: unknown[] = [];
  const bind = (index: number) => {
    if (index < 0 || index >= values.length)
      throw new Error(`SQL parameter $${index + 1} has no bound value.`);
    bound.push(values[index]);
  };

  for (let i = 0; i < sql.length; ) {
    const char = sql[i];
    if (char === "'" || char === '"' || char === '`') {
      const quote = char;
      output += char;
      i++;
      while (i < sql.length) {
        const current = sql[i];
        output += current;
        i++;
        if (current === '\\' && i < sql.length) {
          output += sql[i++];
        } else if (current === quote) {
          if (sql[i] === quote) output += sql[i++];
          else break;
        }
      }
      continue;
    }
    if (
      (char === '-' && sql[i + 1] === '-' && /\s/.test(sql[i + 2] ?? ' ')) ||
      char === '#'
    ) {
      const end = sql.indexOf('\n', i);
      if (end < 0) {
        output += sql.slice(i);
        break;
      }
      output += sql.slice(i, end + 1);
      i = end + 1;
      continue;
    }
    if (char === '/' && sql[i + 1] === '*') {
      const end = sql.indexOf('*/', i + 2);
      if (end < 0) throw new Error('Unterminated SQL block comment.');
      output += sql.slice(i, end + 2);
      i = end + 2;
      continue;
    }

    // MariaDB locks all matching joined rows for a shared read or update lock;
    // PostgreSQL's `OF <table_list>` qualifier is not supported in MariaDB 10.6.
    const sharedLock = /^FOR\s+SHARE(?:\s+OF\s+\w+(?:\s*,\s*\w+)*)?\s*$/i;
    if ((char === 'F' || char === 'f') && sharedLock.test(sql.slice(i))) {
      output += 'LOCK IN SHARE MODE';
      break;
    }
    const updateLock =
      (i === 0 || !/[A-Za-z0-9_$]/.test(sql[i - 1])) &&
      (char === 'F' || char === 'f')
        ? sql.slice(i).match(/^FOR\s+UPDATE\s+OF\s+\w+(?:\s*,\s*\w+)*(?=\s*(?:$|;|NOWAIT\b|SKIP\s+LOCKED\b|\)))/i)
        : null;
    if (updateLock) {
      output += 'FOR UPDATE';
      i += updateLock[0].length;
      continue;
    }
    const deleteGuard = sql.slice(i).match(/^SELECT\s+set_config\s*\(\s*'app\.deleting_unused_property'\s*,\s*'true'\s*,\s*true\s*\)/i);
    if (deleteGuard) {
      output += "SET @app_deleting_unused_property = 'true'";
      i += deleteGuard[0].length;
      continue;
    }
    const accountContext = sql.slice(i).match(/^SELECT\s+set_config\s*\(\s*'app\.account_id'\s*,\s*\$(\d+)\s*,\s*true\s*\)/i);
    if (accountContext) {
      bind(Number(accountContext[1]) - 1);
      output += 'SET @app_account_id = ?';
      i += accountContext[0].length;
      continue;
    }

    // PostgreSQL's account-scoped filters commonly use `column = ANY($n::type[])`.
    // mysql2's query formatter expands an array value inside `IN (?)`.
    const arrayMatch = sql.slice(i).match(/^=\s*ANY\s*\(\s*\$(\d+)::[a-z_][a-z0-9_]*\[\]\s*\)/i);
    if (arrayMatch) {
      const value = values[Number(arrayMatch[1]) - 1];
      if (!Array.isArray(value)) throw new Error('SQL ANY parameter must be an array.');
      bound.push(value.length ? value : [null]);
      output = output.replace(/\s+$/, '');
      output += ' IN (?)';
      i += arrayMatch[0].length;
      continue;
    }

    // Remove PostgreSQL casts used to type bound values; MySQL infers types from bindings.
    if (char === ':' && sql[i + 1] === ':') {
      const cast = sql.slice(i + 2).match(/^[a-z_][a-z0-9_]*(?:\[\])?/i);
      if (!cast) throw new Error('Unsupported PostgreSQL cast syntax.');
      i += 2 + cast[0].length;
      continue;
    }

    if (char === '$' && /\d/.test(sql[i + 1] ?? '')) {
      let end = i + 1;
      while (end < sql.length && /\d/.test(sql[end])) end++;
      bind(Number(sql.slice(i + 1, end)) - 1);
      output += '?';
      i = end;
      continue;
    }
    output += char;
    i++;
  }
  return { sql: output, values: bound };
}
/** Query adapter for mysql2 connections; not yet selected by the API database runtime. */
export class MariaDbSqlClient implements SqlClient {
  readonly dialect = 'mariadb' as const;
  private readonly heldLocks = new Set<string>();
  constructor(readonly connection: PoolConnection) {}

  async query<Row = any>(text: string, values: readonly unknown[] = []): Promise<SqlResult<Row>> {
    const bindings = mariaDbBindings(text, values);
    const [result] = await this.connection.query(bindings.sql, bindings.values as any[]);
    if (Array.isArray(result))
      return { rows: result as Row[], rowCount: result.length };
    const rowCount =
      result && typeof result === 'object' && 'affectedRows' in result
        ? Number((result as { affectedRows: number }).affectedRows)
        : 0;
    return { rows: [], rowCount };
  }

  async lock(namespace: number, key: string): Promise<void> {
    const lockName =
      'rp_' +
      createHash('sha256')
        .update(`${namespace}:${key}`)
        .digest('hex')
        .slice(0, 60);
    const [rows] = await this.connection.query('SELECT GET_LOCK(?, 10) AS acquired', [lockName]);
    const acquired = Array.isArray(rows) ? Number((rows[0] as { acquired?: unknown })?.acquired) : 0;
    if (acquired !== 1) throw new Error('Could not acquire MariaDB transaction advisory lock.');
    this.heldLocks.add(lockName);
  }

  async releaseLocks(): Promise<void> {
    for (const lockName of this.heldLocks) {
      await this.connection.query('SELECT RELEASE_LOCK(?)', [lockName]).catch(() => {});
    }
    this.heldLocks.clear();
  }

  release() {
    this.connection.release();
  }
}
