const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  { randomUUID } = require('node:crypto'),
  { applyMigrations, safeDiagnostic } = require(path.resolve(process.cwd(), 'scripts/migrate-mariadb.cjs'));

test('MariaDB workflow diagnostics redact credentials, escape annotation controls and stay bounded', () => {
  assert.equal(safeDiagnostic('Failure mysql://user:password@db.example/schema'), 'Failure mysql://[redacted]@db.example/schema');
  assert.equal(safeDiagnostic('line one\nline two\r100%'), 'line one%0Aline two%0D100%25');
  assert.equal(safeDiagnostic('x'.repeat(900)).length, 800);
});

function setup() {
  const directory = path.resolve(__dirname, '..', 'mariadb-test-' + randomUUID());
  fs.mkdirSync(directory, { recursive: true });
  const hashes = new Map();
  const statements = [];
  const connection = {
    async query(sql, values = []) {
      if (sql.includes('CREATE TABLE IF NOT EXISTS schema_migrations')) return [[], []];
      if (sql.startsWith('SELECT sha256,state FROM schema_migrations')) {
        const row = hashes.get(values[0]);
        return [row ? [{ sha256: row.sha256, state: row.state }] : [], []];
      }
      if (sql.startsWith('INSERT INTO schema_migrations')) {
        hashes.set(values[0], { sha256: values[1], state: values[2] });
        return [{ affectedRows: 1 }, []];
      }
      if (sql.startsWith('UPDATE schema_migrations SET state=?')) {
        const row = hashes.get(values[1]);
        if (row?.sha256 === values[2] && row.state === values[3]) row.state = values[0];
        return [{ affectedRows: 1 }, []];
      }
      statements.push(sql);
      return [[], []];
    },
  };
  return {
    directory,
    hashes,
    statements,
    connection,
    cleanup: () => fs.rmSync(directory, { recursive: true, force: true }),
  };
}

test('MariaDB migration runner refuses an empty migration directory', async () => {
  const fixture = setup();
  try {
    await assert.rejects(() => applyMigrations(fixture.connection, fixture.directory), /No reviewed/);
    assert.equal(fixture.statements.length, 0);
  } finally {
    fixture.cleanup();
  }
});

test('MariaDB migration runner applies ordered SQL and records immutable checksums', async () => {
  const fixture = setup();
  try {
    fs.writeFileSync(path.join(fixture.directory, '0002_second.sql'), 'CREATE TABLE second(id CHAR(36));');
    fs.writeFileSync(path.join(fixture.directory, '0001_first.sql'), 'CREATE TABLE first(id CHAR(36));');
    fs.writeFileSync(path.join(fixture.directory, 'notes.md'), 'ignored');

    const firstRun = await applyMigrations(fixture.connection, fixture.directory);
    const secondRun = await applyMigrations(fixture.connection, fixture.directory);

    assert.deepEqual(firstRun, ['0001_first.sql', '0002_second.sql']);
    assert.deepEqual(secondRun, []);
    assert.deepEqual(fixture.statements, [
      'CREATE TABLE first(id CHAR(36));',
      'CREATE TABLE second(id CHAR(36));',
    ]);
    assert.equal(fixture.hashes.size, 2);
  } finally {
    fixture.cleanup();
  }
});

test('MariaDB migration runner stops if an applied migration checksum changes', async () => {
  const fixture = setup();
  try {
    const file = path.join(fixture.directory, '0001_initial.sql');
    fs.writeFileSync(file, 'CREATE TABLE initial(id CHAR(36));');
    await applyMigrations(fixture.connection, fixture.directory);
    fs.writeFileSync(file, 'CREATE TABLE changed(id CHAR(36));');

    await assert.rejects(
      () => applyMigrations(fixture.connection, fixture.directory),
      /Previously applied MariaDB migration changed/,
    );
    assert.equal(fixture.statements.length, 1);
  } finally {
    fixture.cleanup();
  }
});

test('MariaDB migration runner refuses automatic re-execution after a recorded partial attempt', async () => {
  const fixture = setup();
  try {
    const file = path.join(fixture.directory, '0001_initial.sql');
    fs.writeFileSync(file, 'CREATE TABLE initial(id CHAR(36));');
    const crypto = require('node:crypto');
    const sha256 = crypto.createHash('sha256').update(fs.readFileSync(file, 'utf8')).digest('hex');
    fixture.hashes.set('0001_initial.sql', { sha256, state: 'started' });
    await assert.rejects(
      () => applyMigrations(fixture.connection, fixture.directory),
      /interrupted; refusing automatic re-execution/,
    );
    assert.equal(fixture.statements.length, 0);
  } finally {
    fixture.cleanup();
  }
});

test('MariaDB migration runner reports the failed migration and bounded database detail', async () => {
  const fixture = setup();
  try {
    fs.writeFileSync(path.join(fixture.directory, '0001_initial.sql'), 'CREATE TABLE initial(id CHAR(36));');
    fixture.connection.query = async (sql, values = []) => {
      if (sql.includes('CREATE TABLE IF NOT EXISTS schema_migrations')) return [[], []];
      if (sql.startsWith('SELECT sha256,state FROM schema_migrations')) return [[], []];
      if (sql.startsWith('INSERT INTO schema_migrations')) {
        fixture.hashes.set(values[0], { sha256: values[1], state: values[2] });
        return [{ affectedRows: 1 }, []];
      }
      const error = new Error('SQL syntax error near mysql://someone:secret@db.example/schema');
      error.code = 'ER_PARSE_ERROR';
      error.sqlState = '42000';
      throw error;
    };

    await assert.rejects(
      () => applyMigrations(fixture.connection, fixture.directory),
      (error) => {
        assert.match(error.message, /0001_initial\.sql failed/);
        assert.equal(error.code, 'ER_PARSE_ERROR');
        assert.match(error.message, /mysql:\/\/\[redacted\]@db\.example/);
        assert.doesNotMatch(error.message, /secret/);
        return true;
      },
    );
    assert.equal(fixture.hashes.get('0001_initial.sql')?.state, 'started');
  } finally {
    fixture.cleanup();
  }
});
