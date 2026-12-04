const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  mysql = require('mysql2'),
  { MariaDbSqlClient, mariaDbBindings } = require('../src/sql.js');

test('MariaDB query binding translates numbered placeholders and PostgreSQL casts', () => {
  const query = mariaDbBindings(
    'SELECT * FROM tenants WHERE account_id=$1::uuid AND state=$2::text',
    ['account-1', 'active'],
  );
  assert.equal(query.sql, 'SELECT * FROM tenants WHERE account_id=? AND state=?');
  assert.deepEqual(query.values, ['account-1', 'active']);
});

test('MariaDB query binding preserves repeated and reordered parameter references', () => {
  const query = mariaDbBindings('SELECT $2 WHERE id=$1 OR parent_id=$1', ['first', 'second']);
  assert.equal(query.sql, 'SELECT ? WHERE id=? OR parent_id=?');
  assert.deepEqual(query.values, ['second', 'first', 'first']);
});

test('MariaDB query binding expands PostgreSQL ANY array filters through mysql2', () => {
  const query = mariaDbBindings('SELECT id FROM leases WHERE property_id = ANY($1::uuid[])', [
    ['unit-a', 'unit-b'],
  ]);
  assert.equal(query.sql, 'SELECT id FROM leases WHERE property_id IN (?)');
  assert.equal(
    mysql.format(query.sql, query.values),
    "SELECT id FROM leases WHERE property_id IN ('unit-a', 'unit-b')",
  );
});

test('MariaDB query binding makes empty ANY arrays match no rows', () => {
  const query = mariaDbBindings('SELECT id FROM leases WHERE property_id=ANY($1::uuid[])', [[]]);
  assert.deepEqual(query.values, [[null]]);
  assert.equal(mysql.format(query.sql, query.values), 'SELECT id FROM leases WHERE property_id IN (NULL)');
});

test('MariaDB query binding leaves placeholders inside strings, identifiers and comments untouched', () => {
  const query = mariaDbBindings("SELECT '$1', \"$2\", `$3`, $1 -- $2\n/* $4 */", ['bound']);
  assert.equal(query.sql, "SELECT '$1', \"$2\", `$3`, ? -- $2\n/* $4 */");
  assert.deepEqual(query.values, ['bound']);
});

test('MariaDB query binding rejects missing parameters and non-array ANY bindings', () => {
  assert.throws(() => mariaDbBindings('SELECT $2', ['only-one']), /no bound value/);
  assert.throws(() => mariaDbBindings('SELECT id=ANY($1::text[])', ['scalar']), /must be an array/);
});

test('MariaDB query binding maps transaction-local account and guarded-delete context', () => {
  const account = mariaDbBindings("SELECT set_config('app.account_id',$1,true)", ['acct-1']);
  assert.deepEqual(account, { sql: 'SET @app_account_id = ?', values: ['acct-1'] });
  const deletion = mariaDbBindings("SELECT set_config('app.deleting_unused_property', 'true', true)");
  assert.deepEqual(deletion, { sql: "SET @app_deleting_unused_property = 'true'", values: [] });
  const literal = mariaDbBindings("SELECT 'SELECT set_config(''app.account_id'',$1,true)'");
  assert.equal(literal.sql, "SELECT 'SELECT set_config(''app.account_id'',$1,true)'");
});

test('MariaDB query binding strips PostgreSQL FOR UPDATE OF table qualifiers', () => {
  const refresh = mariaDbBindings(
    'SELECT r.id FROM refresh_sessions r JOIN session_families f ON f.id=r.family_id WHERE r.token_hash=$1 FOR UPDATE OF r,f,u',
    ['hash-1'],
  );
  assert.equal(
    refresh.sql,
    'SELECT r.id FROM refresh_sessions r JOIN session_families f ON f.id=r.family_id WHERE r.token_hash=? FOR UPDATE',
  );
  assert.deepEqual(refresh.values, ['hash-1']);
  const single = mariaDbBindings('SELECT id FROM properties p WHERE p.id=$1 FOR UPDATE OF p', ['p1']);
  assert.equal(single.sql, 'SELECT id FROM properties p WHERE p.id=? FOR UPDATE');
  const literal = mariaDbBindings("SELECT 'FOR UPDATE OF r,f,u'");
  assert.equal(literal.sql, "SELECT 'FOR UPDATE OF r,f,u'");
});

test('MariaDB client binds converted SQL and normalizes rows and affected row counts', async () => {
  const calls = [];
  let released = false;
  const connection = {
    async query(sql, values) {
      calls.push({ sql, values });
      return [[{ id: 'tenant-1' }], []];
    },
    release() {
      released = true;
    },
  };
  const client = new MariaDbSqlClient(connection);
  const selected = await client.query('SELECT id FROM tenants WHERE account_id=$1::uuid', ['a']);
  assert.deepEqual(selected.rows, [{ id: 'tenant-1' }]);
  assert.equal(selected.rowCount, 1);
  assert.deepEqual(calls[0], {
    sql: 'SELECT id FROM tenants WHERE account_id=?',
    values: ['a'],
  });

  connection.query = async () => [{ affectedRows: 2 }, []];
  const updated = await client.query('UPDATE tenants SET state=$1 WHERE account_id=$2', ['active', 'a']);
  assert.deepEqual(updated, { rows: [], rowCount: 2 });
  client.release();
  assert.equal(released, true);
});
