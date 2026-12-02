const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { MariaDbDatabase } = require('../dist/src/mariadb-database.js');

const databaseUrl = process.env.MARIADB_TEST_URL;
if (!databaseUrl) throw new Error('MARIADB_TEST_URL is required for this integration smoke test.');
const target = new URL(databaseUrl);
const databaseName = decodeURIComponent(target.pathname.slice(1));
if (!/(?:_ci|_test)$/i.test(databaseName))
  throw new Error('Refusing to run MariaDB smoke tests outside a database ending in _ci or _test.');

const database = new MariaDbDatabase(databaseUrl);
const tableName = `verpex_adapter_smoke_${process.pid}_${randomBytes(4).toString('hex')}`;
let tableCreated = false;

before(async () => {
  const version = await database.query('SELECT VERSION() AS version');
  assert.match(String(version.rows[0]?.version), /^10\.6\./, 'test server must be MariaDB 10.6');
  await database.query(
    `CREATE TABLE ${tableName} (id INT NOT NULL PRIMARY KEY, account_id VARCHAR(64) NOT NULL, value_text VARCHAR(100) NOT NULL) ENGINE=InnoDB`,
  );
  tableCreated = true;
});

after(async () => {
  try { if (tableCreated) await database.query(`DROP TABLE ${tableName}`); }
  finally { await database.close(); }
});

test('MariaDB 10.6 adapter binds values, scopes the requested rows and uses UTC sessions', async () => {
  const result = await database.query(
    `INSERT INTO ${tableName} (id, account_id, value_text) VALUES ($1, $2, $3)`,
    [1, 'account-a', "<b>plain text</b>"],
  );
  assert.equal(result.rowCount, 1);

  const rows = await database.query(
    `SELECT value_text AS valueText FROM ${tableName} WHERE account_id = $1 AND id = $2`,
    ['account-a', 1],
  );
  assert.equal(rows.rows[0]?.valueText, '<b>plain text</b>');
  assert.equal(rows.rowCount, 1);

  const timezone = await database.query('SELECT @@session.time_zone AS timeZone');
  assert.equal(timezone.rows[0]?.timeZone, '+00:00');
});

test('MariaDB adapter commits and rolls back InnoDB transactions', async () => {
  await assert.rejects(
    database.tx(async (tx) => {
      await tx.query(
        `INSERT INTO ${tableName} (id, account_id, value_text) VALUES ($1, $2, $3)`,
        [2, 'account-a', 'must roll back'],
      );
      throw new Error('rollback probe');
    }),
    /rollback probe/,
  );
  const rolledBack = await database.query(`SELECT id FROM ${tableName} WHERE id = $1`, [2]);
  assert.equal(rolledBack.rowCount, 0);

  await database.tx(async (tx) => {
    await tx.query(
      `INSERT INTO ${tableName} (id, account_id, value_text) VALUES ($1, $2, $3)`,
      [3, 'account-b', 'committed'],
    );
  });
  const committed = await database.query(`SELECT id FROM ${tableName} WHERE id = $1`, [3]);
  assert.equal(committed.rowCount, 1);
});
