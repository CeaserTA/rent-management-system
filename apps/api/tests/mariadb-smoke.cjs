const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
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

function smokeTest(name, run) {
  test(name, async (context) => {
    try {
      await run(context);
    } catch (error) {
      const detail = String(error?.message || error)
        .replace(/mysql:\/\/[^@\s]+@/gi, 'mysql://[redacted]@')
        .replace(/%/g, '%25')
        .replace(/\r/g, '%0D')
        .replace(/\n/g, '%0A')
        .slice(0, 800);
      if (process.env.GITHUB_ACTIONS === 'true') console.log(`::error title=MariaDB smoke test ${name}::${detail}`);
      throw error;
    }
  });
}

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

smokeTest('MariaDB 10.6 adapter binds values, scopes the requested rows and uses UTC sessions', async () => {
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

smokeTest('MariaDB adapter commits and rolls back InnoDB transactions', async () => {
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

smokeTest('PROP-004 LP-16: rental currencies retain their configured precision', async () => {
  const { rows } = await database.query(
    "SELECT code, minor_units FROM currencies WHERE code IN ('RWF', 'UGX', 'USD') ORDER BY code",
  );
  assert.deepEqual(rows.map(({ code, minor_units }) => [code, minor_units]), [
    ['RWF', 0], ['UGX', 0], ['USD', 2],
  ]);
});

smokeTest('MariaDB 10.6 schema includes building capacity, tenant portal, delivery and lease lifecycle fields', async () => {
  for (const sql of [
    'SELECT total_floors,total_parking_slots FROM properties LIMIT 0',
    'SELECT tenant_id FROM unit_reservations LIMIT 0',
    'SELECT transport_code FROM invitation_deliveries LIMIT 0',
    'SELECT current_identity_id FROM tenants LIMIT 0',
    'SELECT nin_ciphertext,tin_ciphertext FROM tenant_identifier_revisions LIMIT 0',
    'SELECT state FROM tenant_portal_invitations LIMIT 0',
    'SELECT state FROM tenant_portal_deliveries LIMIT 0',
    'SELECT state,previous_lease_id,current_terms_id,base_terms_id FROM leases LIMIT 0',
    'SELECT billing_cycle,original_anchor,effective_from FROM lease_terms_versions LIMIT 0',
    'SELECT terms_version_id,snapshot FROM lease_events LIMIT 0',
    'SELECT initial_expected_amount FROM deposit_accounts LIMIT 0',
    'SELECT state,actual_vacating_on FROM move_outs LIMIT 0',
    'SELECT check_code,source_version FROM move_out_checks LIMIT 0',
    'SELECT reservation_id,lease_id,end_exclusive FROM occupancy_blocks LIMIT 0',
    'SELECT period_start,end_exclusive,full_end_exclusive,rent_amount FROM billing_periods LIMIT 0',
    'SELECT document_state,calculation_snapshot FROM rent_invoices LIMIT 0',
    'SELECT component,amount,rent_slot,fee_slot FROM invoice_lines LIMIT 0',
    'SELECT expected_invoice_version,state FROM invoice_correction_requests LIMIT 0',
    'SELECT signed_amount,authorization_request_id FROM invoice_adjustments LIMIT 0',
    'SELECT net_charges,net_allocated,balance FROM invoice_balance_projection LIMIT 0',
    'SELECT requested_revision,state,leased_until FROM billing_work LIMIT 0',
  ]) {
    const result = await database.query(sql);
    assert.equal(result.rowCount, 0);
  }
});

smokeTest('MariaDB membership-grant triggers preserve NULLS NOT DISTINCT scope uniqueness', async () => {
  const userId = randomUUID();
  const recipientId = randomUUID();
  const accountId = randomUUID();
  const membershipId = randomUUID();
  const recipientMembershipId = randomUUID();
  const resourceA = randomUUID();
  const resourceB = randomUUID();
  try {
    await database.tx(async (tx) => {
      await tx.query(
        'INSERT INTO users(id,normalized_login,password_hash,display_name) VALUES($1,$2,$3,$4)',
        [userId, `${userId}@example.invalid`, 'test-hash', 'MariaDB smoke'],
      );
      await tx.query(
        'INSERT INTO landlord_accounts(id,principal_user_id,name,state,default_currency,timezone) VALUES($1,$2,$3,$4,$5,$6)',
        [accountId, userId, 'MariaDB smoke account', 'draft', 'UGX', 'Africa/Kampala'],
      );
      await tx.query(
        'INSERT INTO memberships(id,account_id,user_id,role_code,state) VALUES($1,$2,$3,$4,$5)',
        [membershipId, accountId, userId, 'landlord', 'active'],
      );
      await tx.query(
        'INSERT INTO users(id,normalized_login,password_hash,display_name) VALUES($1,$2,$3,$4)',
        [recipientId, `${recipientId}@example.invalid`, 'test-hash', 'Invitation smoke'],
      );
      await tx.query(
        'INSERT INTO memberships(id,account_id,user_id,role_code,state) VALUES($1,$2,$3,$4,$5)',
        [recipientMembershipId, accountId, recipientId, 'assistant', 'invited'],
      );
      await tx.query(
        'INSERT INTO membership_grants(account_id,membership_id,permission_code) VALUES($1,$2,$3)',
        [accountId, membershipId, 'files.read'],
      );
      await assert.rejects(
        tx.query(
          'INSERT INTO membership_grants(account_id,membership_id,permission_code) VALUES($1,$2,$3)',
          [accountId, membershipId, 'files.read'],
        ),
        /duplicate membership grant scope/i,
      );

      for (const [resourceId, displayName] of [[resourceA, 'Resource A'], [resourceB, 'Resource B']]) {
        await tx.query(
          'INSERT INTO protected_resources(account_id,id,parent_kind,display_name,access_class) VALUES($1,$2,$3,$4,$5)',
          [accountId, resourceId, 'property', displayName, 'staff'],
        );
      }
      await tx.query(
        'INSERT INTO membership_grants(account_id,membership_id,permission_code,resource_id) VALUES($1,$2,$3,$4)',
        [accountId, membershipId, 'files.read', resourceA],
      );
      await assert.rejects(
        tx.query(
          'INSERT INTO membership_grants(account_id,membership_id,permission_code,resource_id) VALUES($1,$2,$3,$4)',
          [accountId, membershipId, 'files.read', resourceA],
        ),
        /duplicate membership grant scope/i,
      );
      await tx.query(
        'INSERT INTO membership_grants(account_id,membership_id,permission_code,resource_id) VALUES($1,$2,$3,$4)',
        [accountId, membershipId, 'files.read', resourceB],
      );

      const createInvitation = (id, tokenHash) => tx.query(
        `INSERT INTO account_invitations(
          id,account_id,membership_id,to_user_id,role_code,email_ciphertext,recipient_lookup,token_hash,grants,
          expires_at,invited_by
        ) VALUES($1,$2,$3,$4,'assistant','encrypted','${'a'.repeat(64)}',$5,'[]',DATE_ADD(UTC_TIMESTAMP(6),INTERVAL 30 DAY),$6)`,
        [id, accountId, recipientMembershipId, recipientId, tokenHash, userId],
      );
      await createInvitation(randomUUID(), randomUUID());
      await assert.rejects(
        createInvitation(randomUUID(), randomUUID()),
        /recipient already has a pending invitation/i,
      );
      await tx.query(
        "UPDATE account_invitations SET state='revoked',revoked_at=UTC_TIMESTAMP(6),version=version+1 WHERE account_id=$1 AND to_user_id=$2 AND state='pending'",
        [accountId, recipientId],
      );
      await createInvitation(randomUUID(), randomUUID());
      await assert.rejects(
        createInvitation(randomUUID(), randomUUID()),
        /recipient already has a pending invitation/i,
      );
    });
  } finally {
    await database.tx(async (tx) => {
      await tx.query('DELETE FROM account_invitations WHERE account_id=$1', [accountId]);
      await tx.query('DELETE FROM membership_grants WHERE account_id=$1', [accountId]);
      await tx.query('DELETE FROM protected_resources WHERE account_id=$1', [accountId]);
      await tx.query('DELETE FROM memberships WHERE account_id=$1', [accountId]);
      await tx.query('DELETE FROM landlord_accounts WHERE id=$1', [accountId]);
      await tx.query('DELETE FROM users WHERE id=$1', [recipientId]);
      await tx.query('DELETE FROM users WHERE id=$1', [userId]);
    });
  }
});

smokeTest('MariaDB tenant identifiers, portal uniqueness and archive revocation preserve tenant safeguards', async () => {
  const userId = randomUUID();
  const recipientId = randomUUID();
  const accountId = randomUUID();
  const membershipId = randomUUID();
  const tenantId = randomUUID();
  const portalLinkId = randomUUID();
  const invitationId = randomUUID();

  await assert.rejects(
    database.tx(async (tx) => {
      await tx.query(
        'INSERT INTO users(id,normalized_login,password_hash,display_name) VALUES($1,$2,$3,$4)',
        [userId, `${userId}@example.invalid`, 'test-hash', 'Tenant smoke'],
      );
      await tx.query(
        'INSERT INTO users(id,normalized_login,password_hash,display_name) VALUES($1,$2,$3,$4)',
        [recipientId, `${recipientId}@example.invalid`, 'test-hash', 'Portal smoke'],
      );
      await tx.query(
        'INSERT INTO landlord_accounts(id,principal_user_id,name,state,default_currency,timezone) VALUES($1,$2,$3,$4,$5,$6)',
        [accountId, userId, 'Tenant smoke account', 'draft', 'UGX', 'Africa/Kampala'],
      );
      await tx.query(
        'INSERT INTO memberships(id,account_id,user_id,role_code,state) VALUES($1,$2,$3,$4,$5)',
        [membershipId, accountId, userId, 'landlord', 'active'],
      );
      await tx.query(
        "INSERT INTO protected_resources(account_id,id,parent_kind,display_name,access_class) VALUES($1,$2,'tenant',$3,'staff')",
        [accountId, tenantId, 'Tenant smoke'],
      );
      await tx.query(
        'INSERT INTO tenants(id,account_id,resource_id,full_name,email,preferred_channel,language) VALUES($1,$2,$1,$3,$4,$5,$6)',
        [tenantId, accountId, 'Tenant smoke', 'tenant@example.invalid', 'email', 'en-UG'],
      );
      // This later operating-model amendment removed identity verification as an activation gate.
      await tx.query("UPDATE tenants SET state='active',version=version+1 WHERE account_id=$1 AND id=$2", [accountId, tenantId]);

      const identifierId = randomUUID();
      await tx.query(
        'INSERT INTO tenant_identifier_revisions(id,account_id,tenant_id,nin_ciphertext,tin_ciphertext,created_by) VALUES($1,$2,$3,$4,$5,$6)',
        [identifierId, accountId, tenantId, 'sealed-nin-value', 'sealed-tin-value', userId],
      );
      const identifiers = await tx.query(
        'SELECT nin_ciphertext AS ninCiphertext,tin_ciphertext AS tinCiphertext,sequence FROM tenant_identifier_revisions WHERE account_id=$1 AND tenant_id=$2 ORDER BY sequence DESC LIMIT 1',
        [accountId, tenantId],
      );
      assert.equal(identifiers.rows[0]?.ninCiphertext, 'sealed-nin-value');
      assert.equal(identifiers.rows[0]?.tinCiphertext, 'sealed-tin-value');
      assert.ok(Number(identifiers.rows[0]?.sequence) > 0);
      await assert.rejects(
        tx.query('DELETE FROM tenant_identifier_revisions WHERE account_id=$1 AND id=$2', [accountId, identifierId]),
        /append-only tenant identifier history/i,
      );

      await tx.query(
        'INSERT INTO tenant_links(id,account_id,user_id,resource_id,tenant_id,state) VALUES($1,$2,$3,$4,$5,$6)',
        [portalLinkId, accountId, recipientId, tenantId, tenantId, 'invited'],
      );
      await assert.rejects(
        tx.query(
          'INSERT INTO tenant_links(id,account_id,user_id,resource_id,tenant_id,state) VALUES($1,$2,$3,$4,$5,$6)',
          [randomUUID(), accountId, userId, tenantId, tenantId, 'active'],
        ),
        /tenant already has a live portal link/i,
      );

      const createPortalInvite = (id, token) => tx.query(
        'INSERT INTO tenant_portal_invitations(id,account_id,tenant_id,link_id,to_user_id,token_hash,email_ciphertext,expires_at,invited_by) VALUES($1,$2,$3,$4,$5,$6,$7,DATE_ADD(UTC_TIMESTAMP(6),INTERVAL 30 DAY),$8)',
        [id, accountId, tenantId, portalLinkId, recipientId, token, 'sealed-email', userId],
      );
      await createPortalInvite(invitationId, 'a'.repeat(64));
      await assert.rejects(
        createPortalInvite(randomUUID(), 'b'.repeat(64)),
        /tenant already has a pending portal invitation/i,
      );

      await tx.query(
        'UPDATE tenants SET archived_at=UTC_TIMESTAMP(6),version=version+1 WHERE account_id=$1 AND id=$2',
        [accountId, tenantId],
      );
      const [link] = (await tx.query('SELECT state FROM tenant_links WHERE account_id=$1 AND id=$2', [accountId, portalLinkId])).rows;
      const [invite] = (await tx.query('SELECT state FROM tenant_portal_invitations WHERE account_id=$1 AND id=$2', [accountId, invitationId])).rows;
      const [resource] = (await tx.query('SELECT state FROM protected_resources WHERE account_id=$1 AND id=$2', [accountId, tenantId])).rows;
      assert.equal(link?.state, 'revoked');
      assert.equal(invite?.state, 'revoked');
      assert.equal(resource?.state, 'archived');
      throw new Error('ROLLBACK_TENANT_SMOKE_FIXTURE');
    }, accountId),
    /ROLLBACK_TENANT_SMOKE_FIXTURE/,
  );
});
