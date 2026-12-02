const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');

const migrationDirectory = path.resolve(__dirname, '..', 'mariadb', 'migrations');
const lockName = 'rent_platform_schema_migrations';

function safeDiagnostic(value) {
  return String(value || 'Unknown error')
    .replace(/mysql:\/\/[^@\s]+@/gi, 'mysql://[redacted]@')
    .replace(/%/g, '%25')
    .replace(/\r/g, '%0D')
    .replace(/\n/g, '%0A')
    .slice(0, 800);
}
try {
  process.loadEnvFile?.(path.resolve(__dirname, '..', '.env.mariadb.migration'));
} catch (error) {
  if (error?.code !== 'ENOENT') throw error;
}

async function applyMigrations(connection, directory = migrationDirectory) {
  const files = fs.existsSync(directory)
    ? fs.readdirSync(directory).filter((name) => /^\d{4}_[a-z0-9_-]+\.sql$/.test(name)).sort()
    : [];
  if (!files.length) throw new Error('No reviewed MariaDB migrations exist; refusing to initialize an empty schema.');

  await connection.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name VARCHAR(160) NOT NULL PRIMARY KEY,
        sha256 CHAR(64) NOT NULL,
        state VARCHAR(16) NOT NULL CHECK (state IN ('started','applied')),
        applied_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

  const applied = [];
  for (const name of files) {
    const filePath = path.join(directory, name);
    const sql = fs.readFileSync(filePath, 'utf8');
    const sha256 = crypto.createHash('sha256').update(sql).digest('hex');
    const [existing] = await connection.query('SELECT sha256,state FROM schema_migrations WHERE name=?', [name]);
    if (existing.length) {
      if (existing[0].sha256 !== sha256) throw new Error(`Previously applied MariaDB migration changed: ${name}`);
      if (existing[0].state !== 'applied')
        throw new Error(`MariaDB migration was interrupted; refusing automatic re-execution: ${name}`);
      continue;
    }

    // MariaDB DDL may auto-commit. Each migration must therefore be authored to resume safely
    // after a partial failure; never assume a surrounding transaction can roll DDL back. Record
    // intent first so a crash is detected and stops for manual inspection/repair instead of
    // silently re-executing a partially applied migration.
    await connection.query('INSERT INTO schema_migrations(name,sha256,state) VALUES(?,?,?)', [name, sha256, 'started']);
    try {
      await connection.query(sql);
    } catch (error) {
      const detail = safeDiagnostic(error?.sqlMessage || error?.message);
      const migrationError = new Error(`MariaDB migration ${name} failed: ${detail}`);
      if (typeof error?.code === 'string') migrationError.code = error.code;
      if (typeof error?.sqlState === 'string') migrationError.sqlState = error.sqlState;
      throw migrationError;
    }
    const [updated] = await connection.query('UPDATE schema_migrations SET state=? WHERE name=? AND sha256=? AND state=?', ['applied', name, sha256, 'started']);
    if (updated.affectedRows !== 1) throw new Error(`Could not finalize migration journal entry: ${name}`);
    applied.push(name);
  }
  return applied;
}

async function main() {
  const uri = process.env.MARIADB_MIGRATION_URL;
  if (!uri) throw new Error('MARIADB_MIGRATION_URL is required.');
  let parsed;
  try {
    parsed = new URL(uri);
  } catch {
    throw new Error('MARIADB_MIGRATION_URL is invalid.');
  }
  if (parsed.protocol !== 'mysql:' || !parsed.hostname || !parsed.pathname.slice(1))
    throw new Error('MARIADB_MIGRATION_URL must be a mysql:// URL with a host and database.');
  const connection = await mysql.createConnection({
    host: parsed.hostname,
    port: Number(parsed.port) || 3306,
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: decodeURIComponent(parsed.pathname.slice(1)),
    multipleStatements: true,
    timezone: 'Z',
    dateStrings: true,
    charset: 'utf8mb4',
    connectTimeout: 10000,
  });
  let lockAcquired = false;
  try {
    await connection.query("SET time_zone = '+00:00'");
    const [versionRows] = await connection.query('SELECT VERSION() AS version');
    const version = versionRows[0]?.version;
    if (typeof version !== 'string' || !/^10\.6\./.test(version))
      throw new Error('Migrations require the confirmed MariaDB 10.6 server.');

    const [lockRows] = await connection.query('SELECT GET_LOCK(?, 10) AS acquired', [lockName]);
    if (Number(lockRows[0]?.acquired) !== 1) throw new Error('Could not acquire schema migration lock.');
    lockAcquired = true;

    for (const name of await applyMigrations(connection)) console.log('Applied MariaDB migration', name);
  } finally {
    if (lockAcquired) await connection.query('SELECT RELEASE_LOCK(?)', [lockName]).catch(() => {});
    await connection.end();
  }
}

if (require.main === module)
  main().catch((error) => {
    const safeCode = error && typeof error.code === 'string' ? error.code : 'MIGRATION_FAILED';
    const detail = safeDiagnostic(error instanceof Error ? error.message : 'Unknown error');
    console.error('MariaDB migration stopped:', safeCode, detail);
    if (process.env.GITHUB_ACTIONS === 'true') console.log(`::error title=MariaDB migration::${detail}`);
    process.exitCode = 1;
  });

module.exports = { applyMigrations, safeDiagnostic };
