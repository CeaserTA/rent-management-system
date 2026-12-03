const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  { MariaDbDatabase, mariaDbPoolOptions } = require('../src/mariadb-database.js');

test('MariaDB pool options validate the URL and decode credentials', () => {
  const options = mariaDbPoolOptions('mysql://rent%40api:p%3Ass@db.example.test:3307/rent_prod');
  assert.equal(options.host, 'db.example.test');
  assert.equal(options.port, 3307);
  assert.equal(options.user, 'rent@api');
  assert.equal(options.password, 'p:ss');
  assert.equal(options.database, 'rent_prod');
  assert.equal(options.timezone, 'Z');
  assert.equal(options.connectionLimit, 10);
  assert.throws(() => mariaDbPoolOptions('postgresql://db/rent'), /mysql:\/\//);
  assert.throws(() => mariaDbPoolOptions('mysql://db/rent?ssl=false'), /query options/);
});

function fakePool() {
  const log = [];
  const connection = {
    async beginTransaction() { log.push('begin'); },
    async commit() { log.push('commit'); },
    async rollback() { log.push('rollback'); },
    async query(sql, values) {
      log.push({ sql, values });
      return [[{ id: 'row-1' }], []];
    },
    release() { log.push('release'); },
  };
  return {
    log,
    async getConnection() { return connection; },
    on() {},
    async end() { log.push('end'); },
  };
}

test('MariaDB database adapter uses one connection and commits a transaction', async () => {
  const pool = fakePool();
  const database = new MariaDbDatabase('mysql://local/rent', pool);
  const result = await database.tx(async (tx) => {
    const rows = await tx.query('SELECT id FROM tenants WHERE account_id=$1::uuid', ['account-a']);
    return rows.rows;
  }, 'account-a');

  assert.deepEqual(result, [{ id: 'row-1' }]);
  assert.deepEqual(pool.log, [
    { sql: "SET time_zone = '+00:00'", values: undefined },
    { sql: 'SET @app_deleting_unused_property = NULL, @app_account_id = NULL, @app_property_timezone = NULL, @app_property_local_date = NULL', values: undefined },
    'begin',
    { sql: 'SET @app_account_id = ?', values: ['account-a'] },
    { sql: 'SELECT id FROM tenants WHERE account_id=?', values: ['account-a'] },
    'commit',
    { sql: 'SET @app_deleting_unused_property = NULL, @app_account_id = NULL, @app_property_timezone = NULL, @app_property_local_date = NULL', values: undefined },
    'release',
  ]);
});

test('MariaDB database adapter rolls back failed operations and still releases the connection', async () => {
  const pool = fakePool();
  const database = new MariaDbDatabase('mysql://local/rent', pool);
  await assert.rejects(
    () => database.tx(async () => { throw new Error('operation failed'); }),
    /operation failed/,
  );
  assert.deepEqual(pool.log, [
    { sql: "SET time_zone = '+00:00'", values: undefined },
    { sql: 'SET @app_deleting_unused_property = NULL, @app_account_id = NULL, @app_property_timezone = NULL, @app_property_local_date = NULL', values: undefined },
    'begin',
    'rollback',
    { sql: 'SET @app_deleting_unused_property = NULL, @app_account_id = NULL, @app_property_timezone = NULL, @app_property_local_date = NULL', values: undefined },
    'release',
  ]);
  await database.close();
  assert.equal(pool.log.at(-1), 'end');
});
