const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
const { Database } = require('../dist/src/database.js');
const { Commands } = require('../dist/src/commands.js');
const { Outbox } = require('../dist/src/jobs.js');
const { localDate, parseJson } = require('../dist/src/sql.js');
const { accountPlan } = require('../dist/src/plan-features.js');
const { createFirstAdmin } = require('../scripts/first-mariadb-admin.cjs');
const { AuthService } = require('../dist/src/auth.js');
const { BillingService } = require('../dist/src/billing.js');
const { PropertiesService } = require('../dist/src/properties.js');
const { ReportsService } = require('../dist/src/reports.js');
const { ExpensesService } = require('../dist/src/expenses.js');
const { PaymentsService } = require('../dist/src/payments.js');
const { LeasesService } = require('../dist/src/leases.js');
const { TenantsService } = require('../dist/src/tenants.js');
const { recordCashInput } = require('../dist/src/payment-contracts.js');
const { config } = require('../dist/src/config.js');

const databaseUrl = process.env.MARIADB_TEST_URL;
if (!databaseUrl) throw new Error('MARIADB_TEST_URL is required for MariaDB integration tests.');
const target = new URL(databaseUrl);
const databaseName = decodeURIComponent(target.pathname.slice(1));
if (!/(?:_ci|_test)$/i.test(databaseName))
  throw new Error('Refusing to run MariaDB integration tests outside a database ending in _ci or _test.');

const database = new Database({ DATABASE_URL: databaseUrl });

function mariaTest(name, run) {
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
      if (process.env.GITHUB_ACTIONS === 'true')
        console.log(`::error title=MariaDB integration test ${name}::${detail}`);
      throw error;
    }
  });
}

async function createAccountFixture(tx, label) {
  const userId = randomUUID();
  const accountId = randomUUID();
  const membershipId = randomUUID();
  await tx.query(
    'INSERT INTO users(id,normalized_login,password_hash,display_name) VALUES($1,$2,$3,$4)',
    [userId, `${label}-${userId}@example.invalid`, 'test-hash', `User ${label}`],
  );
  await tx.query(
    'INSERT INTO landlord_accounts(id,principal_user_id,name,state,default_currency,timezone) VALUES($1,$2,$3,$4,$5,$6)',
    [accountId, userId, `Account ${label}`, 'draft', 'UGX', 'Africa/Kampala'],
  );
  await tx.query(
    'INSERT INTO memberships(id,account_id,user_id,role_code,state) VALUES($1,$2,$3,$4,$5)',
    [membershipId, accountId, userId, 'landlord', 'active'],
  );
  await tx.query("UPDATE landlord_accounts SET state='active' WHERE id=$1", [accountId]);
  return { userId, accountId, membershipId };
}

async function setPropertyDateContext(tx, timezone = 'Africa/Kampala') {
  await tx.query('SET @app_property_timezone=$1,@app_property_local_date=$2', [
    timezone,
    localDate(timezone),
  ]);
}

before(async () => {
  assert.equal(database.dialect, 'mariadb', 'mysql:// runtime URLs must select the MariaDB adapter');
  const version = await database.query('SELECT VERSION() AS version');
  assert.match(String(version.rows[0]?.version), /^10\.6\./, 'test server must be MariaDB 10.6');
});

after(async () => {
  await database.close();
});

mariaTest('PROP-004 OWN-009 LP-16/17: sole building setup is atomic, audited, and idempotent', async () => {
  const rollback = new Error('roll back synthetic building fixture');
  await assert.rejects(database.tx(async (tx) => {
    const account = await createAccountFixture(tx, 'sole-building');
    const partyId = randomUUID();
    const familyId = randomUUID();
    await tx.query("INSERT INTO ownership_parties(id,account_id,party_type,legal_name) VALUES($1,$2,'person','Sole owner')", [partyId, account.accountId]);
    await tx.query('UPDATE landlord_accounts SET landlord_party_id=$2 WHERE id=$1', [account.accountId, partyId]);
    await tx.query('INSERT INTO session_families(id,user_id,expires_at) VALUES($1,$2,DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR))', [familyId, account.userId]);

    const ctx = { ...account, familyId, role: 'landlord', contextType: 'membership', contextId: account.membershipId, authVersion: 1, grantVersion: 1 };
    const service = new PropertiesService({ tx: (run) => run(tx) });
    const input = { name: 'New building', propertyType: 'apartment_building', addressLine1: 'Example street',
      city: 'Kampala', district: '', countryCode: 'UG', currency: 'UGX', timezone: 'Africa/Kampala',
      totalFloors: 1, totalParkingSlots: 0, autoActivateSoleOwner: true };
    assert.equal((await service.capabilities(ctx)).canAutoActivateSoleOwner, true);
    const key = randomUUID();
    const saved = await service.create(ctx, input, key, randomUUID());
    assert.equal(saved.state, 'active');
    assert.equal(saved.version, 3);
    assert.equal((await service.create(ctx, input, key, randomUUID())).id, saved.id);
    const ownership = await service.ownership(ctx, saved.id);
    assert.equal(ownership.length, 1);
    assert.equal(ownership[0].state, 'active');
    assert.equal(ownership[0].effectiveFrom, localDate(input.timezone));
    assert.equal(ownership[0].effectiveTo, null);
    assert.equal(ownership[0].shares[0].partyId, partyId);
    assert.equal(Number(ownership[0].shares[0].percentage), 100);
    const soleRow = (await service.list(ctx, {})).items.find((p) => p.id === saved.id);
    assert.equal(soleRow.ownershipMode, 'sole');
    assert.equal(soleRow.deleteBlocker, 'ownership');
    const audited = (await tx.query('SELECT action_code,safe_change FROM audit_events WHERE account_id=$1 ORDER BY action_code', [account.accountId])).rows;
    assert.deepEqual(audited.map((row) => row.action_code), ['ownership.activated','ownership.draft_saved','property.active','property.created']);
    assert.ok(parseJson(audited[2].safe_change).reason);

    const unitId = randomUUID();
    const tenantId = randomUUID();
    await tx.query("INSERT INTO units(id,account_id,property_id,name,base_rent,default_deposit,currency) VALUES($1,$2,$3,'Reservation unit',100,0,'UGX')", [unitId, account.accountId, saved.id]);
    const occupiedPortfolio = await service.list(ctx, { occupancy: 'vacant' });
    assert.equal(occupiedPortfolio.items.find((p) => p.id === saved.id).deleteBlocker, 'records');
    await tx.query("INSERT INTO protected_resources(id,account_id,parent_kind,display_name,access_class) VALUES($1,$2,'tenant','Reservation tenant','staff')", [tenantId, account.accountId]);
    await tx.query("INSERT INTO tenants(id,account_id,resource_id,full_name,email,preferred_channel,language) VALUES($1,$2,$1,'Reservation tenant','hold@example.invalid','email','en')", [tenantId, account.accountId]);
    const expiresAt = new Date(Date.now() + 3600000).toISOString();
    const reservation = await service.reserve(ctx, saved.id, unitId, {
      tenantId, startOn: localDate(input.timezone), endExclusive: localDate(input.timezone, new Date(Date.now() + 86400000)),
      expiresAt, reason: 'Synthetic hold for the initial lease',
    }, randomUUID(), randomUUID());
    const hold = (await tx.query('SELECT tenant_id,expires_at FROM unit_reservations WHERE id=$1', [reservation.id])).rows[0];
    assert.equal(hold.tenant_id, tenantId);
    assert.equal(new Date(String(hold.expires_at).replace(' ', 'T') + 'Z').toISOString(), expiresAt);

    const [visibleReservation] = await service.reservations(ctx, saved.id, unitId);
    assert.equal(visibleReservation.tenantId, tenantId);
    assert.equal(visibleReservation.tenantName, 'Reservation tenant');
    await service.cancel(ctx, saved.id, unitId, reservation.id, 1, 'Replace with legacy fixture', randomUUID(), randomUUID());

    const legacyId = randomUUID();
    await tx.query(
      'INSERT INTO unit_reservations(id,account_id,property_id,unit_id,start_on,end_exclusive,expires_at,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
      [legacyId, account.accountId, saved.id, unitId, visibleReservation.startOn, visibleReservation.endExclusive, new Date(expiresAt), 'Legacy hold'],
    );
    await tx.query(
      'INSERT INTO occupancy_blocks(account_id,unit_id,reservation_id,start_on,end_exclusive) VALUES($1,$2,$3,$4,$5)',
      [account.accountId, unitId, legacyId, visibleReservation.startOn, visibleReservation.endExclusive],
    );
    const linkKey = randomUUID();
    const linked = await service.linkReservationTenant(ctx, saved.id, unitId, legacyId, tenantId, 1, linkKey, randomUUID());
    assert.equal((await service.linkReservationTenant(ctx, saved.id, unitId, legacyId, tenantId, 1, linkKey, randomUUID())).id, linked.id);
    const holds = await service.reservations(ctx, saved.id, unitId);
    assert.equal(holds.find((row) => row.id === legacyId).state, 'cancelled');
    const replacement = holds.find((row) => row.id === linked.id);
    assert.equal(replacement.tenantId, tenantId);
    assert.equal(replacement.startOn, visibleReservation.startOn);
    assert.equal(replacement.endExclusive, visibleReservation.endExclusive);
    assert.equal(replacement.state, 'active');

    const manual = await service.create(ctx, { ...input, name: 'Review first', autoActivateSoleOwner: false }, randomUUID(), randomUUID());
    assert.equal(manual.state, 'draft');
    assert.deepEqual(await service.ownership(ctx, manual.id), []);
    const unusedRow = (await service.list(ctx, {})).items.find((p) => p.id === manual.id);
    assert.equal(unusedRow.ownershipMode, null);
    assert.equal(unusedRow.deleteBlocker, null);

    const failing = new PropertiesService({ tx: (run) => run({
      dialect: tx.dialect, lock: tx.lock.bind(tx),
      query(sql, params) {
        if (sql.startsWith('UPDATE properties SET state=')) throw new Error('Test blocks final activation');
        return tx.query(sql, params);
      },
    }) });
    const failed = await failing.create(ctx, { ...input, name: 'Activation blocked' }, randomUUID(), randomUUID());
    assert.equal(failed.state, 'draft');
    assert.match(failed.activationWarning, /Automatic ownership setup could not be completed/);
    assert.deepEqual(await service.ownership(ctx, failed.id), []);

    const jointPartyId = randomUUID();
    await tx.query("INSERT INTO ownership_parties(id,account_id,party_type,legal_name) VALUES($1,$2,'person','Joint owner')", [jointPartyId, account.accountId]);
    assert.equal((await service.capabilities(ctx)).canAutoActivateSoleOwner, false);
    const joint = await service.create(ctx, { ...input, name: 'Joint building' }, randomUUID(), randomUUID());
    assert.equal(joint.state, 'draft');
    assert.deepEqual(await service.ownership(ctx, joint.id), []);
    const ownershipAudits = (await tx.query("SELECT action_code FROM audit_events WHERE account_id=$1 AND action_code IN ('ownership.draft_saved','ownership.activated','property.active')", [account.accountId])).rows;
    assert.equal(ownershipAudits.length, 3);
    const jointArrangementId = randomUUID();
    const jointDraft = await service.draft(ctx, joint.id, jointArrangementId, {
      effectiveFrom: localDate(input.timezone), effectiveTo: null,
      shares: [{ partyId, percentage: '60' }, { partyId: jointPartyId, percentage: '40' }],
    }, undefined, randomUUID(), randomUUID());
    await service.activateOwnership(ctx, joint.id, jointArrangementId, {}, jointDraft.version, randomUUID(), randomUUID());
    const jointRow = (await service.list(ctx, { ownerId: jointPartyId })).items.find((p) => p.id === joint.id);
    assert.equal(jointRow.ownershipMode, 'joint');
    assert.equal(jointRow.deleteBlocker, 'ownership');
    throw rollback;
  }), (error) => error === rollback);
});

mariaTest('First administrator can sign in on MariaDB and bootstrap cannot run twice', async () => {
  const c = config({ DATABASE_URL: databaseUrl, WEB_ORIGIN: 'http://localhost:3000',
    AUTH_JWT_SECRET: 'a'.repeat(43), AUTH_TOKEN_PEPPER: 'b'.repeat(43) });
  const email = randomUUID() + '@example.invalid';
  const password = randomUUID();
  const rollback = new Error('rollback login fixture');
  await assert.rejects(database.tx(async (tx) => {
    await createFirstAdmin(tx, email, password);
    await assert.rejects(createFirstAdmin(tx, email, password), /grant history already exists/);
    const auth = new AuthService({ query: tx.query.bind(tx), tx: (run) => run(tx) }, c);
    const login = await auth.login(email, password, '127.0.0.1', randomUUID());
    const me = await auth.me(await auth.authenticate(login.data.accessToken));
    assert.deepEqual(me.platformPermissions, []);
    assert.deepEqual(me.contexts, []);
    const refreshed = await auth.refresh(login.raw, randomUUID());
    assert.ok(refreshed.raw && refreshed.raw !== login.raw);
    const meAfterRefresh = await auth.me(await auth.authenticate(refreshed.data.accessToken));
    assert.equal(meAfterRefresh.user.id, me.user.id);
    assert.deepEqual(meAfterRefresh.platformPermissions, []);
    const refreshedAgain = await auth.refresh(refreshed.raw, randomUUID());
    assert.ok(refreshedAgain.raw && refreshedAgain.raw !== refreshed.raw);
    // Reusing an already rotated refresh token revokes the session family.
    await assert.rejects(auth.refresh(login.raw, randomUUID()), /Sign in again to continue/);
    await assert.rejects(auth.refresh(refreshedAgain.raw, randomUUID()), /Sign in again to continue/);
    throw rollback;
  }), (error) => error === rollback);
});

mariaTest('MariaDB 10.6 migrations 0008-0012 create all domain tables, views, and seeded CR-010 catalog', async () => {
  for (const sql of [
    'SELECT account_id,next_number FROM payment_counters LIMIT 0',
    'SELECT receipt_number,amount_received,state FROM payments LIMIT 0',
    'SELECT purpose,original_amount FROM payment_funds LIMIT 0',
    'SELECT period_start,end_exclusive,reserved_amount,state FROM advance_period_reservations LIMIT 0',
    'SELECT invoice_line_id,amount,direction,recognition_date FROM payment_allocations LIMIT 0',
    'SELECT amount,method,reason,state FROM payment_refunds LIMIT 0',
    'SELECT target_kind,action_kind,expected_version,state FROM financial_correction_requests LIMIT 0',
    'SELECT type,amount,direction,transfer_pair_id FROM deposit_entries LIMIT 0',
    'SELECT receipt_number,payment_id,deposit_entry_id,snapshot FROM receipts LIMIT 0',
    'SELECT provider_code,is_active FROM provider_configs LIMIT 0',
    'SELECT event_reference,transaction_reference,verification_state FROM provider_events LIMIT 0',
    'SELECT deposit_account_id,held_balance,expected_outstanding FROM deposit_balance_projection LIMIT 0',
    'SELECT invoice_id,net_charges,net_allocated,balance FROM invoice_balance_projection LIMIT 0',
    'SELECT provider_driver,test_allowlist,is_active FROM sms_configs LIMIT 0',
    'SELECT event_type,schedule_key,status FROM notifications LIMIT 0',
    'SELECT attempt_number,provider_driver,status FROM notification_attempts LIMIT 0',
    'SELECT category,amount,status,tax_deductible FROM property_expenses LIMIT 0',
    'SELECT report_type,revision_number,snapshot_sha256 FROM issued_reports LIMIT 0',
    'SELECT report_type,format,content_sha256 FROM report_exports LIMIT 0',
    'SELECT sender_name,sender_email,message FROM support_messages LIMIT 0',
    'SELECT support_message_id,responder_id,message FROM support_replies LIMIT 0',
    'SELECT message_id,ticket_number,subject,initial_status FROM support_tickets LIMIT 0',
    'SELECT message_id,version,status,deleted FROM support_ticket_events LIMIT 0',
    'SELECT message_id,ticket_number,status,deleted,version,reply_count FROM support_ticket_state LIMIT 0',
    'SELECT key_hash,request_hash,user_id,account_id FROM public_signup_requests LIMIT 0',
    'SELECT plan_id,access_kind,starts_at,ends_at FROM account_subscriptions LIMIT 0',
    'SELECT plan_id,access_kind,reason,request_id FROM account_subscription_events LIMIT 0',
  ]) {
    const result = await database.query(sql);
    assert.equal(result.rowCount, 0);
  }

  const catalog = await database.query(
    'SELECT version,currency,expiry_mode,plans FROM platform_pricing_catalog WHERE singleton=TRUE',
  );
  assert.equal(catalog.rowCount, 1);
  assert.equal(catalog.rows[0].currency, 'UGX');
  assert.equal(catalog.rows[0].expiry_mode, 'read_only');
  const plans = parseJson(catalog.rows[0].plans);
  assert.equal(Array.isArray(plans), true);
  assert.equal(plans.length, 3);
  const starter = plans.find((p) => p.id === 'starter');
  assert.equal(starter.trialMonths, 1);
  assert.equal(starter.published, true);
});

mariaTest('Unscanned private tenant identity files remain attachable without being marked clean', async () => {
  await assert.rejects(
    database.tx(async (tx) => {
      const account = await createAccountFixture(tx, 'unscanned-file');
      const tenantId = randomUUID();
      const documentId = randomUUID();
      const fileId = randomUUID();
      await tx.query(
        "INSERT INTO protected_resources(account_id,id,parent_kind,display_name,access_class) VALUES($1,$2,'tenant','Tenant File Fixture','staff')",
        [account.accountId, tenantId],
      );
      await tx.query(
        "INSERT INTO tenants(id,account_id,resource_id,full_name,email,preferred_channel,language,state) VALUES($1,$2,$1,'Tenant File Fixture','tenant-file@example.invalid','email','en-UG','active')",
        [tenantId, account.accountId],
      );
      await tx.query(
        "INSERT INTO tenant_identity_documents(id,account_id,tenant_id,document_type,issuing_country,identifier_ciphertext,blind_index,key_version,created_by) VALUES($1,$2,$3,'national_id','UG',$4,$5,1,$6)",
        [documentId, account.accountId, tenantId, 'c'.repeat(48), 'a'.repeat(64), account.userId],
      );
      await tx.query('UPDATE tenants SET current_identity_id=$3 WHERE account_id=$1 AND id=$2', [
        account.accountId,
        tenantId,
        documentId,
      ]);
      await tx.query(
        `INSERT INTO files(id,account_id,parent_id,opaque_object_key,unscanned_object_key,original_name,content_type,byte_size,sha256,sensitivity,scan_state,uploader)
         VALUES($1,$2,$3,$4,$5,'national-id.pdf','application/pdf',64,$6,'identity','unscanned',$7)`,
        [
          fileId,
          account.accountId,
          tenantId,
          `quarantine/${fileId}`,
          `accounts/${account.accountId}/unscanned/${fileId}`,
          'b'.repeat(64),
          account.userId,
        ],
      );
      await tx.query('INSERT INTO document_links(account_id,file_id,parent_id) VALUES($1,$2,$3)', [
        account.accountId,
        fileId,
        tenantId,
      ]);
      await tx.query(
        'INSERT INTO tenant_identity_attachments(id,account_id,tenant_id,identity_document_id,file_id,attached_by) VALUES($1,$2,$3,$4,$5,$6)',
        [randomUUID(), account.accountId, tenantId, documentId, fileId, account.userId],
      );
      const state = await tx.query('SELECT scan_state FROM files WHERE account_id=$1 AND id=$2', [
        account.accountId,
        fileId,
      ]);
      assert.equal(state.rows[0].scan_state, 'unscanned');
      throw new Error('ROLLBACK_UNSCANNED_FILE_FIXTURE');
    }),
    /ROLLBACK_UNSCANNED_FILE_FIXTURE/,
  );
});

mariaTest('Account isolation, immutable financial history, and deposit/expense guards hold on MariaDB 10.6', async () => {
  await assert.rejects(
    database.tx(async (tx) => {
      const a = await createAccountFixture(tx, 'fin-a');
      const b = await createAccountFixture(tx, 'fin-b');

      const propertyA = randomUUID();
      await tx.query(
        "INSERT INTO protected_resources(account_id,id,parent_kind,display_name,access_class) VALUES($1,$2,'property','Building A','staff')",
        [a.accountId, propertyA],
      );
      await setPropertyDateContext(tx);
      await tx.query(
        `INSERT INTO properties(id,account_id,name,property_type,address_line1,city,country_code,currency,timezone,state)
         VALUES($1,$2,'Building A','apartment_building','Plot 1','Kampala','UG','UGX','Africa/Kampala','draft')`,
        [propertyA, a.accountId],
      );

      // Cross-account isolation: Account B cannot record an expense against Account A's property
      await assert.rejects(
        tx.query(
          `INSERT INTO property_expenses(id,account_id,property_id,currency,amount,expense_date,category,description,status,recorded_by,authorized_by,authorized_at)
           VALUES($1,$2,$3,'UGX',50000,'2026-12-01','utilities','Cross-account probe','authorized',$4,$4,UTC_TIMESTAMP(6))`,
          [randomUUID(), b.accountId, propertyA, b.userId],
        ),
        /foreign key constraint fails/i,
      );

      // Currency precision guard: UGX has 0 minor units, so fractional amounts are rejected
      await assert.rejects(
        tx.query(
          `INSERT INTO property_expenses(id,account_id,property_id,currency,amount,expense_date,category,description,status,recorded_by,authorized_by,authorized_at)
           VALUES($1,$2,$3,'UGX',50000.25,'2026-12-01','utilities','Fractional UGX probe','authorized',$4,$4,UTC_TIMESTAMP(6))`,
          [randomUUID(), a.accountId, propertyA, a.userId],
        ),
        /currency precision/i,
      );

      const expenseId = randomUUID();
      await tx.query(
        `INSERT INTO property_expenses(id,account_id,property_id,currency,amount,expense_date,category,description,status,recorded_by,authorized_by,authorized_at)
         VALUES($1,$2,$3,'UGX',50000,'2026-12-01','utilities','Water bill','authorized',$4,$4,UTC_TIMESTAMP(6))`,
        [expenseId, a.accountId, propertyA, a.userId],
      );

      // Immutable expense financial fields & no-delete guard
      await assert.rejects(
        tx.query('UPDATE property_expenses SET amount=60000 WHERE account_id=$1 AND id=$2', [a.accountId, expenseId]),
        /immutable expense financial fields/i,
      );
      await assert.rejects(
        tx.query('DELETE FROM property_expenses WHERE account_id=$1 AND id=$2', [a.accountId, expenseId]),
        /immutable financial history/i,
      );
      // Authorized expense can transition to reversed, then becomes terminal
      await tx.query(
        "UPDATE property_expenses SET status='reversed',version=version+1 WHERE account_id=$1 AND id=$2",
        [a.accountId, expenseId],
      );
      await assert.rejects(
        tx.query(
          "UPDATE property_expenses SET status='authorized',version=version+1 WHERE account_id=$1 AND id=$2",
          [a.accountId, expenseId],
        ),
        /terminal expense status/i,
      );

      // Immutable issued reports & report exports
      const reportId = randomUUID();
      await tx.query(
        `INSERT INTO issued_reports(id,account_id,report_type,property_id,period_start,period_end,currency,snapshot,snapshot_sha256,disclaimer,issued_by)
         VALUES($1,$2,'monthly_landlord_summary',$3,'2026-12-01','2026-12-31','UGX','{"ok":true}',$4,'Informational only',$5)`,
        [reportId, a.accountId, propertyA, 'a'.repeat(64), a.userId],
      );
      await assert.rejects(
        tx.query("UPDATE issued_reports SET disclaimer='changed' WHERE account_id=$1 AND id=$2", [a.accountId, reportId]),
        /immutable financial history/i,
      );
      await assert.rejects(
        tx.query('DELETE FROM issued_reports WHERE account_id=$1 AND id=$2', [a.accountId, reportId]),
        /immutable financial history/i,
      );

      const exportId = randomUUID();
      await tx.query(
        `INSERT INTO report_exports(id,account_id,report_type,format,byte_size,content_sha256,exported_by)
         VALUES($1,$2,'monthly_landlord_summary','pdf',128,$3,$4)`,
        [exportId, a.accountId, 'b'.repeat(64), a.userId],
      );
      await assert.rejects(
        tx.query('DELETE FROM report_exports WHERE account_id=$1 AND id=$2', [a.accountId, exportId]),
        /immutable financial history/i,
      );

      // Deposit balance guard: held balance cannot go negative, entries are immutable
      const unitA = randomUUID();
      const tenantA = randomUUID();
      const leaseA = randomUUID();
      const depositAcctId = randomUUID();
      await tx.query(
        `INSERT INTO units(id,account_id,property_id,name,base_rent,default_deposit,currency,state)
         VALUES($1,$2,$3,'A1',500000,500000,'UGX','active')`,
        [unitA, a.accountId, propertyA],
      );
      await tx.query(
        "INSERT INTO protected_resources(account_id,id,parent_kind,display_name,access_class) VALUES($1,$2,'tenant','Tenant A','staff')",
        [a.accountId, tenantA],
      );
      await tx.query(
        "INSERT INTO tenants(id,account_id,resource_id,full_name,email,preferred_channel,language,state) VALUES($1,$2,$1,'Tenant A','ta@example.invalid','email','en-UG','active')",
        [tenantA, a.accountId],
      );
      await tx.query(
        "INSERT INTO protected_resources(account_id,id,parent_kind,display_name,access_class) VALUES($1,$2,'lease','Lease A','staff')",
        [a.accountId, leaseA],
      );
      await tx.query(
        `INSERT INTO leases(id,account_id,tenant_id,unit_id,property_id,currency,start_on,state)
         VALUES($1,$2,$3,$4,$5,'UGX','2026-12-01','draft')`,
        [leaseA, a.accountId, tenantA, unitA, propertyA],
      );
      await tx.query(
        'INSERT INTO deposit_accounts(id,account_id,lease_id,currency,initial_expected_amount) VALUES($1,$2,$3,$4,$5)',
        [depositAcctId, a.accountId, leaseA, 'UGX', 500000],
      );
      const depEntry1 = randomUUID();
      await tx.query(
        `INSERT INTO deposit_entries(id,account_id,deposit_account_id,type,amount,direction,receipt_method,reason)
         VALUES($1,$2,$3,'receipt',300000,1,'cash','Initial deposit')`,
        [depEntry1, a.accountId, depositAcctId],
      );
      // Over-deducting beyond held balance (300000) must fail
      await assert.rejects(
        tx.query(
          `INSERT INTO deposit_entries(id,account_id,deposit_account_id,type,amount,direction,reason)
           VALUES($1,$2,$3,'deduction',350000,-1,'Excessive deduction')`,
          [randomUUID(), a.accountId, depositAcctId],
        ),
        /deposit held balance cannot be negative/i,
      );
      // Immutable deposit entries
      await assert.rejects(
        tx.query('DELETE FROM deposit_entries WHERE account_id=$1 AND id=$2', [a.accountId, depEntry1]),
        /immutable financial history/i,
      );
      const proj = await tx.query(
        'SELECT held_balance,expected_outstanding FROM deposit_balance_projection WHERE account_id=$1 AND deposit_account_id=$2',
        [a.accountId, depositAcctId],
      );
      assert.equal(Number(proj.rows[0].held_balance), 300000);
      assert.equal(Number(proj.rows[0].expected_outstanding), 200000);

      throw new Error('ROLLBACK_FIN_FIXTURE');
    }),
    /ROLLBACK_FIN_FIXTURE/,
  );
});

mariaTest('Support authority, monotonic ticket versioning, immutability, and public signup history hold on MariaDB 10.6', async () => {
  await assert.rejects(
    database.tx(async (tx) => {
      const landlord = await createAccountFixture(tx, 'sup-landlord');
      const adminId = randomUUID();
      await tx.query(
        'INSERT INTO users(id,normalized_login,password_hash,display_name) VALUES($1,$2,$3,$4)',
        [adminId, `admin-${adminId}@example.invalid`, 'test-hash', 'Platform Admin'],
      );
      await tx.query(
        "INSERT INTO platform_operator_grants(user_id,permission_code,state) VALUES($1,'accounts.provision','active')",
        [adminId],
      );

      const messageId = randomUUID();
      await tx.query(
        'INSERT INTO support_messages(id,account_id,sender_id,sender_name,sender_email,message) VALUES($1,$2,$3,$4,$5,$6)',
        [messageId, landlord.accountId, landlord.userId, 'Landlord', 'l@example.invalid', 'Need help with invoice'],
      );
      await tx.query(
        'INSERT INTO support_tickets(account_id,message_id,subject,initial_status) VALUES($1,$2,$3,$4)',
        [landlord.accountId, messageId, 'Invoice help', 'pending'],
      );

      // Non-admin cannot post support replies or ticket events
      await assert.rejects(
        tx.query(
          'INSERT INTO support_replies(id,account_id,support_message_id,responder_id,responder_name,message) VALUES($1,$2,$3,$4,$5,$6)',
          [randomUUID(), landlord.accountId, messageId, landlord.userId, 'Landlord', 'Unauthorized reply'],
        ),
        /Current platform administrator authority required/i,
      );
      await assert.rejects(
        tx.query(
          "INSERT INTO support_ticket_events(id,account_id,message_id,version,status,deleted,actor_id) VALUES($1,$2,$3,1,'in_progress',FALSE,$4)",
          [randomUUID(), landlord.accountId, messageId, landlord.userId],
        ),
        /Current platform administrator authority required/i,
      );

      // Active platform admin can reply and transition version monotonically
      const replyId = randomUUID();
      await tx.query(
        'INSERT INTO support_replies(id,account_id,support_message_id,responder_id,responder_name,message) VALUES($1,$2,$3,$4,$5,$6)',
        [replyId, landlord.accountId, messageId, adminId, 'Platform Admin', 'We are checking this now.'],
      );
      await tx.query(
        "INSERT INTO support_ticket_events(id,account_id,message_id,version,status,deleted,actor_id) VALUES($1,$2,$3,1,'in_progress',FALSE,$4)",
        [randomUUID(), landlord.accountId, messageId, adminId],
      );
      // Skipping version (e.g. version 3 instead of 2) must fail
      await assert.rejects(
        tx.query(
          "INSERT INTO support_ticket_events(id,account_id,message_id,version,status,deleted,actor_id) VALUES($1,$2,$3,3,'solved',FALSE,$4)",
          [randomUUID(), landlord.accountId, messageId, adminId],
        ),
        /Support ticket version has changed/i,
      );
      // Mark solved & deleted at version 2
      await tx.query(
        "INSERT INTO support_ticket_events(id,account_id,message_id,version,status,deleted,actor_id) VALUES($1,$2,$3,2,'solved',TRUE,$4)",
        [randomUUID(), landlord.accountId, messageId, adminId],
      );
      // Further transitions after delete must fail
      await assert.rejects(
        tx.query(
          "INSERT INTO support_ticket_events(id,account_id,message_id,version,status,deleted,actor_id) VALUES($1,$2,$3,3,'pending',FALSE,$4)",
          [randomUUID(), landlord.accountId, messageId, adminId],
        ),
        /Support ticket version has changed/i,
      );

      const state = await tx.query(
        'SELECT ticket_number,status,deleted,version,reply_count FROM support_ticket_state WHERE account_id=$1 AND message_id=$2',
        [landlord.accountId, messageId],
      );
      assert.equal(state.rowCount, 1);
      assert.ok(Number(state.rows[0].ticket_number) > 0);
      assert.equal(state.rows[0].status, 'solved');
      assert.equal(Number(state.rows[0].deleted), 1);
      assert.equal(Number(state.rows[0].version), 2);
      assert.equal(Number(state.rows[0].reply_count), 1);

      // Immutability checks on support & public signup / subscription events
      await assert.rejects(
        tx.query('DELETE FROM support_messages WHERE account_id=$1 AND id=$2', [landlord.accountId, messageId]),
        /immutable support history/i,
      );
      await assert.rejects(
        tx.query('DELETE FROM support_replies WHERE account_id=$1 AND id=$2', [landlord.accountId, replyId]),
        /immutable support history/i,
      );

      const keyHash = createHash('sha256').update(randomUUID()).digest('hex');
      const reqHash = createHash('sha256').update('signup-req').digest('hex');
      await tx.query(
        'INSERT INTO public_signup_requests(key_hash,request_hash,user_id,account_id) VALUES($1,$2,$3,$4)',
        [keyHash, reqHash, landlord.userId, landlord.accountId],
      );
      await assert.rejects(
        tx.query('DELETE FROM public_signup_requests WHERE key_hash=$1', [keyHash]),
        /immutable signup history/i,
      );

      const subEventId = randomUUID();
      await tx.query(
        `INSERT INTO account_subscription_events(id,account_id,plan_id,access_kind,starts_at,ends_at,actor_user_id,reason,request_id)
         VALUES($1,$2,'starter','trial',UTC_TIMESTAMP(6),DATE_ADD(UTC_TIMESTAMP(6),INTERVAL 1 MONTH),$3,'Initial trial',$4)`,
        [subEventId, landlord.accountId, landlord.userId, randomUUID()],
      );
      await assert.rejects(
        tx.query('DELETE FROM account_subscription_events WHERE id=$1', [subEventId]),
        /immutable subscription history/i,
      );

      throw new Error('ROLLBACK_SUPPORT_FIXTURE');
    }),
    /ROLLBACK_SUPPORT_FIXTURE/,
  );
});

mariaTest('Commands idempotency, conflict rejection, and concurrent MariaDB advisory locking work safely', async () => {
  const fixture = await database.tx((tx) => createAccountFixture(tx, 'cmd'));
  const commands = new Commands(database);
  const ctx = {
    userId: fixture.userId,
    accountId: fixture.accountId,
    role: 'landlord',
    contextType: 'membership',
    familyId: randomUUID(),
    authVersion: 1,
  };
  const key = `mariadb-idem-${randomUUID().slice(0, 12)}`;
  const targetId = randomUUID();
  let executions = 0;

  try {
    const runOnce = () =>
      commands.run(
        ctx,
        randomUUID(),
        'POST /test/mariadb-idempotency',
        key,
        { amount: 1000 },
        async () => true,
        async () => {
          executions++;
          await new Promise((resolve) => setTimeout(resolve, 40));
          return {
            data: { ok: true, execution: executions },
            action: 'test.command',
            targetId,
            targetType: 'account',
          };
        },
      );

    // Concurrent calls with identical key serialize via GET_LOCK and execute mutation exactly once
    const [first, second] = await Promise.all([runOnce(), runOnce()]);
    assert.equal(executions, 1);
    assert.deepEqual(first, { ok: true, execution: 1 });
    assert.deepEqual(second, { ok: true, execution: 1 });

    // Reusing the same key with a different payload must return conflict
    await assert.rejects(
      commands.run(
        ctx,
        randomUUID(),
        'POST /test/mariadb-idempotency',
        key,
        { amount: 2000 },
        async () => true,
        async () => {
          executions++;
          return { data: { ok: true }, action: 'test.command', targetId, targetType: 'account' };
        },
      ),
      /different request/i,
    );
    assert.equal(executions, 1);
  } finally {
    await database.tx(async (tx) => {
      await tx.query('DELETE FROM idempotency_requests WHERE account_id=$1', [fixture.accountId]);
      await tx.query('DELETE FROM audit_events WHERE account_id=$1', [fixture.accountId]).catch(() => {});
      await tx.query('DELETE FROM memberships WHERE account_id=$1', [fixture.accountId]);
      await tx.query('DELETE FROM landlord_accounts WHERE id=$1', [fixture.accountId]);
      await tx.query('DELETE FROM users WHERE id=$1', [fixture.userId]);
    }).catch(() => {});
  }
});

mariaTest('Bounded Outbox.runCronBatch processes MariaDB events idempotently without overlap or Redis', async () => {
  const fixture = await database.tx(async (tx) => {
    const base = await createAccountFixture(tx, 'cron');
    const parentId = randomUUID();
    await tx.query(
      "INSERT INTO protected_resources(account_id,id,parent_kind,display_name,access_class) VALUES($1,$2,'property','Cron Building','staff')",
      [base.accountId, parentId],
    );
    const fileIds = [randomUUID(), randomUUID(), randomUUID()];
    const eventIds = [randomUUID(), randomUUID(), randomUUID()];
    for (let i = 0; i < 3; i++) {
      await tx.query(
        `INSERT INTO files(id,account_id,parent_id,opaque_object_key,original_name,content_type,byte_size,sha256,sensitivity,scan_state,uploader)
         VALUES($1,$2,$3,$4,$5,'application/pdf',1024,$6,'standard','quarantine',$7)`,
        [fileIds[i], base.accountId, parentId, `cron/${fileIds[i]}.pdf`, `doc-${i}.pdf`, 'c'.repeat(64), base.userId],
      );
      await tx.query(
        `INSERT INTO outbox_events(event_id,account_id,aggregate_type,aggregate_id,event_type,payload)
         VALUES($1,$2,'file',$3,'foundation.file.finalized',$4)`,
        [eventIds[i], base.accountId, fileIds[i], JSON.stringify({ fileId: fileIds[i] })],
      );
    }
    return { ...base, parentId, fileIds, eventIds };
  });

  const outboxA = new Outbox(database, undefined);
  const outboxB = new Outbox(database, undefined);

  // Concurrent bounded batches may skip rows locked by the other transaction.
  // A subsequent cron tick must drain any event left queued by SKIP LOCKED.
  const [batchA, batchB] = await Promise.all([outboxA.runCronBatch(2), outboxB.runCronBatch(2)]);
  const concurrentClaimed = batchA.claimed + batchB.claimed;
  assert.ok(concurrentClaimed > 0 && concurrentClaimed <= 3);
  assert.equal(batchA.completed + batchB.completed, concurrentClaimed);
  assert.equal(batchA.retried + batchB.retried, 0);

  // A subsequent cron tick drains any event skipped while another transaction held locks.
  const batchC = await outboxA.runCronBatch(10);
  assert.equal(batchC.claimed, 3 - concurrentClaimed);
  assert.equal(batchC.completed, batchC.claimed);
  assert.equal(batchC.retried, 0);

  // Once drained, another cron run claims nothing.
  const batchD = await outboxA.runCronBatch(10);
  assert.deepEqual(batchD, { claimed: 0, completed: 0, retried: 0 });

  // Direct replay of an already-processed event is idempotent
  const replay = await outboxA.consume({ accountId: fixture.accountId, eventId: fixture.eventIds[0] });
  assert.deepEqual(replay, { duplicate: true });

  const processed = await database.query(
    'SELECT COUNT(*) AS cnt FROM processed_events WHERE account_id=$1',
    [fixture.accountId],
  );
  assert.equal(Number(processed.rows[0].cnt), 3);
});

mariaTest('Guarded lease lifecycle, invoice/payment projections, move-out closure, and CR-010 accountPlan work on MariaDB 10.6', async () => {
  await assert.rejects(
    database.tx(async (tx) => {
      const a = await createAccountFixture(tx, 'lifecycle');
      const partyId = randomUUID();
      const propertyId = randomUUID();
      const arrangementId = randomUUID();
      const unitId = randomUUID();
      const tenantId = randomUUID();
      const leaseId = randomUUID();
      const terms1 = randomUUID();
      const terms2 = randomUUID();

      // Verify CR-012 retired commercial subscriptions: accountPlan() returns unlimited active Ndaru access even with legacy subscription rows
      await tx.query(
        `INSERT INTO account_subscriptions(account_id,plan_id,access_kind,status,starts_at,ends_at,current_period_end,billing_interval,price_at_signup,snapshot_currency)
         VALUES($1,'starter','trial','trial',UTC_TIMESTAMP(6),DATE_ADD(UTC_TIMESTAMP(6), INTERVAL 14 DAY),DATE_ADD(UTC_TIMESTAMP(6), INTERVAL 14 DAY),'monthly',90000,'UGX')`,
        [a.accountId],
      );
      const plan = await accountPlan(tx, a.accountId);
      assert.equal(plan.planId, 'ndaru-internal');
      assert.equal(plan.state, 'active');
      assert.equal(plan.readOnly, false);
      assert.equal(plan.blocked, false);
      assert.equal(plan.effectiveLimit, null);
      assert.ok(plan.features.includes('leases'));
      assert.ok(!plan.features.includes('support'));
      const reports = new ReportsService({ tx: (run) => run(tx) });
      const dashboardContext = { ...a, contextId: a.membershipId, contextType: 'membership', role: 'landlord', grantVersion: 1 };
      const dashboard = (query = {}, day = '2026-12-03') =>
        reports.dashboardTasks(dashboardContext, { offset: 0, ...query }, new Date(day + 'T12:00:00Z'));
      const empty = await dashboard();
      assert.deepEqual(empty.setup, { buildingId: null, unitAdded: false, tenantAdded: false, leaseId: null, paymentAdded: false });
      assert.equal(empty.failedMessages, 0);
      assert.deepEqual(empty.approvals, { expenses: 0, invoices: 0 });
      await assert.rejects(reports.dashboardTasks({ ...dashboardContext, role: 'assistant' }, { offset: 0 }), (error) => error.status === 403);

      // Build active property with 100% sole ownership coverage
      await tx.query(
        "INSERT INTO ownership_parties(id,account_id,party_type,legal_name) VALUES($1,$2,'person','Owner A')",
        [partyId, a.accountId],
      );
      await tx.query(
        'UPDATE landlord_accounts SET landlord_party_id=$2 WHERE id=$1',
        [a.accountId, partyId],
      );
      await tx.query(
        "INSERT INTO protected_resources(account_id,id,parent_kind,display_name,access_class) VALUES($1,$2,'property','Tower 1','staff')",
        [a.accountId, propertyId],
      );
      await setPropertyDateContext(tx);
      await tx.query(
        `INSERT INTO properties(id,account_id,name,property_type,address_line1,city,country_code,currency,timezone,state)
         VALUES($1,$2,'Tower 1','apartment_building','Plot 10','Kampala','UG','UGX','Africa/Kampala','draft')`,
        [propertyId, a.accountId],
      );
      await tx.query(
        "INSERT INTO ownership_arrangements(id,account_id,property_id,effective_from,state) VALUES($1,$2,$3,'2026-01-01','draft')",
        [arrangementId, a.accountId, propertyId],
      );
      await tx.query(
        'INSERT INTO ownership_shares(account_id,arrangement_id,party_id,percentage) VALUES($1,$2,$3,100)',
        [a.accountId, arrangementId, partyId],
      );
      await tx.query(
        "UPDATE ownership_arrangements SET state='active',activated_by=$3,activated_at=UTC_TIMESTAMP(6),version=version+1 WHERE account_id=$1 AND id=$2",
        [a.accountId, arrangementId, a.userId],
      );
      await tx.query(
        "UPDATE properties SET state='active',version=version+1 WHERE account_id=$1 AND id=$2",
        [a.accountId, propertyId],
      );
      await tx.query(
        `INSERT INTO units(id,account_id,property_id,name,base_rent,default_deposit,currency,state)
         VALUES($1,$2,$3,'Unit 101',800000,800000,'UGX','active')`,
        [unitId, a.accountId, propertyId],
      );
      await tx.query(
        "INSERT INTO protected_resources(account_id,id,parent_kind,display_name,access_class) VALUES($1,$2,'tenant','Tenant One','staff')",
        [a.accountId, tenantId],
      );
      await tx.query(
        "INSERT INTO tenants(id,account_id,resource_id,full_name,email,preferred_channel,language,state) VALUES($1,$2,$1,'Tenant One','t1@example.invalid','email','en-UG','active')",
        [tenantId, a.accountId],
      );
      await tx.query(
        "INSERT INTO protected_resources(account_id,id,parent_kind,display_name,access_class) VALUES($1,$2,'lease','Lease 101','staff')",
        [a.accountId, leaseId],
      );
      await tx.query(
        `INSERT INTO leases(id,account_id,tenant_id,unit_id,property_id,currency,start_on,state)
         VALUES($1,$2,$3,$4,$5,'UGX','2026-12-01','draft')`,
        [leaseId, a.accountId, tenantId, unitId, propertyId],
      );
      await tx.query(
        `INSERT INTO lease_terms_versions(id,account_id,lease_id,version_number,source_kind,effective_from,original_anchor,billing_cycle,rent,deposit,currency,due_day,grace_days,fee_enabled,proration_rule,reason,created_by)
         VALUES($1,$2,$3,1,'draft','2026-12-01','2026-12-01','monthly',800000,800000,'UGX',1,5,FALSE,'none','Initial lease terms',$4)`,
        [terms1, a.accountId, leaseId, a.userId],
      );
      await tx.query(
        'UPDATE leases SET current_terms_id=$3,version=version+1 WHERE account_id=$1 AND id=$2',
        [a.accountId, leaseId, terms1],
      );

      // Activate lease via 0013 guarded trigger (no verification required per CR-004)
      await tx.query(
        "UPDATE leases SET state='active',activated_by=$3,activated_at=UTC_TIMESTAMP(6),base_terms_id=current_terms_id,version=version+1 WHERE account_id=$1 AND id=$2",
        [a.accountId, leaseId, a.userId],
      );
      // BillingService.sources() must load active lease + currency precision cleanly on MariaDB 10.6
      const billing = new BillingService(database, {});
      const billingSources = await billing.sources(tx, a.accountId, leaseId);
      assert.equal(Number(billingSources.lease.precision), 0);
      assert.equal(billingSources.terms.length, 1);

      // Prospective amendment on active lease succeeds
      await tx.query(
        `INSERT INTO lease_terms_versions(id,account_id,lease_id,version_number,source_kind,effective_from,original_anchor,billing_cycle,rent,deposit,currency,due_day,grace_days,fee_enabled,proration_rule,reason,created_by)
         VALUES($1,$2,$3,2,'amendment','2027-01-01','2026-12-01','monthly',850000,800000,'UGX',1,5,FALSE,'none','Annual rent adjustment',$4)`,
        [terms2, a.accountId, leaseId, a.userId],
      );
      await tx.query(
        'UPDATE leases SET current_terms_id=$3,version=version+1 WHERE account_id=$1 AND id=$2',
        [a.accountId, leaseId, terms2],
      );

      // Direct termination without completed move-out must fail
      await assert.rejects(
        tx.query(
          "UPDATE leases SET state='terminated',closed_at=UTC_TIMESTAMP(6),version=version+1 WHERE account_id=$1 AND id=$2",
          [a.accountId, leaseId],
        ),
        /authorized move-out completion required/i,
      );

      // Issue an invoice + record a cash payment + allocate + verify invoice_balance_projection
      const periodId = randomUUID();
      const invoiceId = randomUUID();
      const lineId = randomUUID();
      const paymentId = randomUUID();
      const fundId = randomUUID();
      const allocId = randomUUID();
      const receiptId = randomUUID();
      await tx.query(
        `INSERT INTO billing_periods(id,account_id,lease_id,terms_version_id,period_index,period_start,end_exclusive,full_end_exclusive,scheduled_issue_on,due_on,grace_end_on,currency,rent_amount)
         VALUES($1,$2,$3,$4,0,'2026-12-01','2027-01-01','2027-01-01','2026-11-24','2026-12-01','2026-12-06','UGX',800000)`,
        [periodId, a.accountId, leaseId, terms1],
      );
      await tx.query(
        `INSERT INTO rent_invoices(id,account_id,billing_period_id,lease_id,tenant_id,unit_id,property_id,currency,invoice_number,issue_on,due_on,grace_end_on,calculation_snapshot)
         VALUES($1,$2,$3,$4,$5,$6,$7,'UGX','INV-000001','2026-12-01','2026-12-01','2026-12-06','{"cycle":"monthly"}')`,
        [invoiceId, a.accountId, periodId, leaseId, tenantId, unitId, propertyId],
      );
      await tx.query(
        "INSERT INTO invoice_lines(id,account_id,invoice_id,line_number,component,description,amount,currency,source_id) VALUES($1,$2,$3,1,'rent','Contractual rent',800000,'UGX',$4)",
        [lineId, a.accountId, invoiceId, periodId],
      );
      await tx.query(
        `INSERT INTO payments(id,account_id,tenant_id,lease_id,property_id,amount_received,currency,received_at,method,receipt_number,recorded_by)
         VALUES($1,$2,$3,$4,$5,500000,'UGX',UTC_TIMESTAMP(6),'cash','REC-20261201-00001',$6)`,
        [paymentId, a.accountId, tenantId, leaseId, propertyId, a.userId],
      );
      await tx.query(
        `INSERT INTO payment_funds(id,account_id,payment_id,tenant_id,property_id,currency,purpose,original_amount)
         VALUES($1,$2,$3,$4,$5,'UGX','ordinary',500000)`,
        [fundId, a.accountId, paymentId, tenantId, propertyId],
      );
      await tx.query(
        `INSERT INTO payment_allocations(id,account_id,fund_id,invoice_id,invoice_line_id,amount,direction,recognition_date)
         VALUES($1,$2,$3,$4,$5,500000,1,'2026-12-01')`,
        [allocId, a.accountId, fundId, invoiceId, lineId],
      );
      await tx.query(
        `INSERT INTO receipts(id,account_id,receipt_number,payment_id,snapshot)
         VALUES($1,$2,'REC-20261201-00001',$3,'{"amount":500000}')`,
        [receiptId, a.accountId, paymentId],
      );
      // Verify allocation-aware invoice_balance_projection
      const invProj = (
        await tx.query(
          'SELECT net_charges,net_allocated,balance,unpaid_rent FROM invoice_balance_projection WHERE account_id=$1 AND invoice_id=$2',
          [a.accountId, invoiceId],
        )
      ).rows[0];
      assert.equal(Number(invProj.net_charges), 800000);
      assert.equal(Number(invProj.net_allocated), 500000);
      assert.equal(Number(invProj.balance), 300000);
      assert.equal(Number(invProj.unpaid_rent), 300000);
      const expenses = new ExpensesService({ tx: (run) => run(tx) });
      await expenses.create(dashboardContext, {
        propertyId, unitId, amount: 20000, expenseDate: '2026-12-01', category: 'repairs_general',
        taxDeductible: true, vendorName: 'Fixture Repairs', description: 'Replace room latch', confirmed: true,
      }, randomUUID(), randomUUID());
      await expenses.create(dashboardContext, {
        propertyId, amount: 5000, expenseDate: '2026-12-01', category: 'cleaning',
        taxDeductible: true, vendorName: '', description: 'Common areas', confirmed: true,
      }, randomUUID(), randomUUID());
      const report = (reportType) => reports.essentialReport(dashboardContext, {
        reportType, propertyId, periodStart: '2026-12-01', periodEnd: '2026-12-31',
      });
      const profit = await report('profit_and_loss');
      assert.deepEqual(profit.rows[0], ['Tower 1', 'Building total', 'UGX', '500000', '25000', '475000']);
      assert.ok(profit.rows.some((row) => row[1] === 'Unit 101' && row[4] === '20000' && row[5] === '480000'));
      assert.ok(profit.rows.some((row) => row[1] === 'Building-level expenses' && row[4] === '5000'));
      const maintenance = await report('maintenance_cost_roi');
      assert.deepEqual(maintenance.rows[0], ['Tower 1', 'Building total', 'UGX', null, null, null, '500000', '20000', '480000', 4]);
      assert.ok(maintenance.rows.some((row) => row[4] === 'Fixture Repairs' && row[5] === 'Replace room latch'));
      const rentRoll = await report('rent_roll');
      assert.equal(rentRoll.rows.length, 1);
      if (localDate('Africa/Kampala') >= '2026-12-01') {
        assert.equal(rentRoll.rows[0][3], 'Tenant One');
        assert.equal(Number(rentRoll.rows[0][8]), localDate('Africa/Kampala') < '2027-01-01' ? 800000 : 850000);
        assert.equal(Number(rentRoll.rows[0][9]), 300000);
      }
      const aging = await report('receivables_aging');
      if (localDate('Africa/Kampala') > '2026-12-01') {
        assert.equal(aging.rows[0][1], 'Subtotal');
        assert.equal(aging.rows[1][4], 'INV-000001');
        assert.equal(Number(aging.rows[1][8]), 300000);
      }
      const occupancy = (await report('occupancy_utilization')).rows[0];
      assert.equal(occupancy[2], Number(occupancy[3]) + Number(occupancy[4]));
      for (const kind of ['deposit_liability', 'lease_expiration', 'vacancy_turnover', 'tax_summary', 'ownership_share_summary']) {
        const result = await report(kind);
        assert.ok(result.headers.length);
        assert.ok(result.rows.every((row) => row.length === result.headers.length));
      }
      const otherAccount = await createAccountFixture(tx, 'reports-isolation');
      const otherReport = await reports.essentialReport({
        ...otherAccount, contextId: otherAccount.membershipId, contextType: 'membership', role: 'landlord', grantVersion: 1,
      }, { reportType: 'rent_roll', propertyId });
      assert.deepEqual(otherReport.rows, []);
      const csv = await reports.exportReport(dashboardContext, {
        reportType: 'profit_and_loss', format: 'csv', propertyId, periodStart: '2026-12-01', periodEnd: '2026-12-31',
      });
      assert.match(csv.buffer.toString('utf8'), /Tower 1,Unit 101,UGX,500000,20000,480000/);
      const pdf = await reports.exportReport(dashboardContext, { reportType: 'rent_roll', format: 'pdf', propertyId });
      assert.match(pdf.buffer.toString('latin1'), /^%PDF-1.4/);
      assert.match(pdf.buffer.toString('latin1'), /Unit 101/);
      const taskData = await dashboard();
      assert.deepEqual(taskData.setup, { buildingId: propertyId, unitAdded: true, tenantAdded: true, leaseId, paymentAdded: true });
      assert.equal(taskData.overdue.rows.length, 1);
      assert.equal(taskData.overdue.rows[0].id, invoiceId);
      assert.equal(taskData.overdue.rows[0].daysLate, 2);
      assert.equal(taskData.overdue.rows[0].tenantName, 'Tenant One');
      assert.equal(Number(taskData.overdue.rows[0].amount), 300000);
      assert.equal(taskData.overdue.rows[0].canRemind, false);
      assert.equal(taskData.dueSoon.rows.length, 0);
      const upcoming = await dashboard({ list: 'dueSoon' }, '2026-11-28');
      assert.equal(upcoming.dueSoon.rows[0].id, invoiceId);
      assert.equal((await dashboard({ list: 'overdue', offset: 1 })).overdue.rows.length, 0);

      // PAY-004/007/008 LP-28/29. Payment metadata uses the live projection and
      // stays compatible with cash receipts and the existing posting command.
      const familyId = randomUUID();
      await tx.query('INSERT INTO session_families(id,user_id,expires_at) VALUES($1,$2,DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR))', [familyId, a.userId]);
      const paymentContext = { ...dashboardContext, familyId, authVersion: 1 };
      const boundDatabase = { tx: (run) => run(tx) };
      const tenants = new TenantsService({}, { database: boundDatabase }, {});
      const leases = new LeasesService(boundDatabase, tenants, new PropertiesService(boundDatabase));
      const payments = new PaymentsService(boundDatabase, new BillingService(boundDatabase, leases));
      const recordOptions = await payments.recordOptions(paymentContext);
      assert.equal(recordOptions.canRecord, true);
      assert.deepEqual(recordOptions.leases, [{ id: leaseId, tenantName: 'Tenant One', propertyName: 'Tower 1', unitName: 'Unit 101', currency: 'UGX', startOn: '2026-12-01', state: 'active' }]);
      assert.deepEqual(recordOptions.filterLeases, recordOptions.leases);
      assert.deepEqual(await payments.recordOptions({ ...paymentContext, role: 'assistant' }), { canRecord: false, leases: [], filterLeases: [] });
      const initialPaymentView = await payments.recordContext(paymentContext, leaseId, invoiceId);
      assert.equal(initialPaymentView.today, localDate('Africa/Kampala'));
      assert.equal(initialPaymentView.oldestInvoice.id, invoiceId);
      assert.equal(initialPaymentView.invoice.invoiceNumber, 'INV-000001');
      assert.equal(Number(initialPaymentView.totalDue), 300000);
      assert.equal(Number(initialPaymentView.creditAvailable), 0);
      const input = { leaseId, invoiceId, amount: '100000', receivedAt: initialPaymentView.today, confirmed: true };
      assert.equal(recordCashInput.safeParse({ ...input, method: 'crypto' }).success, false);
      const mobile = await payments.recordCash(paymentContext, recordCashInput.parse({ ...input, method: 'mobile_money' }));
      assert.equal(mobile.payment.method, 'mobile_money');
      assert.equal(mobile.tenantName, 'Tenant One');
      assert.equal(mobile.invoice.paymentState, 'part_paid');
      assert.equal(Number(mobile.invoice.balanceDue), 200000);
      const bank = await payments.recordCash(paymentContext, recordCashInput.parse({ ...input, amount: '250000', method: 'bank_transfer' }));
      assert.equal(bank.payment.method, 'bank_transfer');
      assert.equal(bank.invoice.paymentState, 'paid');
      const balanceAfter = await payments.recordContext(paymentContext, leaseId, invoiceId);
      assert.equal(Number(balanceAfter.creditAvailable), 50000);
      assert.equal(Number(balanceAfter.totalDue), 0);
      assert.equal(balanceAfter.oldestInvoice, null);
      await assert.rejects(payments.recordCash(paymentContext, recordCashInput.parse(input)), /invoice no longer has an amount due/i);
      const cashRequest = recordCashInput.parse({
        leaseId, amount: '1000', receivedAt: initialPaymentView.today, confirmed: true,
      });
      const replayKey = randomUUID();
      const cash = await payments.recordCash(paymentContext, cashRequest, replayKey);
      assert.equal(cash.payment.method, 'cash');
      assert.equal((await payments.recordCash(paymentContext, { ...cashRequest, method: 'cash' }, replayKey)).payment.id, cash.payment.id);
      const snapshot = (await tx.query('SELECT snapshot FROM receipts WHERE account_id=$1 AND payment_id=$2', [a.accountId, mobile.payment.id])).rows[0];
      assert.equal(parseJson(snapshot.snapshot).method, 'mobile_money');
      const oldPayment = (await tx.query('SELECT method FROM payments WHERE account_id=$1 AND id=$2', [a.accountId, paymentId])).rows[0];
      assert.equal(oldPayment.method, 'cash');
      const receiptPdf = await payments.exportReceiptPdf(paymentContext, mobile.payment.id);
      assert.match(receiptPdf.buffer.toString('latin1'), /Method: Mobile money/);
      const exportResult = await payments.exportPaymentRegister(paymentContext, { format: 'csv' });
      assert.match(exportResult.buffer.toString('utf8'), /Bank transfer/);
      assert.match(exportResult.buffer.toString('utf8'), /Mobile money/);
      const registerPdf = await payments.exportPaymentRegister(paymentContext, { format: 'pdf' });
      assert.match(registerPdf.buffer.toString('latin1'), /Bank transfer/);

      // Verify immutable receipt and allocation triggers
      await assert.rejects(
        tx.query('DELETE FROM receipts WHERE account_id=$1 AND id=$2', [a.accountId, receiptId]),
        /immutable financial history/i,
      );
      await assert.rejects(
        tx.query('DELETE FROM payment_allocations WHERE account_id=$1 AND id=$2', [a.accountId, allocId]),
        /immutable financial history/i,
      );

      // Move-out with 7 reviewed checks allows completion and lease termination
      const moveOutId = randomUUID();
      await tx.query(
        `INSERT INTO move_outs(id,account_id,lease_id,notice_on,intended_vacating_on,actual_vacating_on,inspection_state,keys_returned,notes)
         VALUES($1,$2,$3,'2026-12-01','2026-12-15','2026-12-15','ready',TRUE,'All cleared')`,
        [moveOutId, a.accountId, leaseId],
      );
      for (const code of ['final_rent','credit','advance','deposit','authorization','remaining_debt','availability']) {
        await tx.query(
          `INSERT INTO move_out_checks(account_id,move_out_id,check_code,state,source_version,notes,reviewed_by,reviewed_at)
           VALUES($1,$2,$3,'reviewed',1,'Reviewed',$4,UTC_TIMESTAMP(6))`,
          [a.accountId, moveOutId, code, a.userId],
        );
      }
      await tx.query(
        "UPDATE move_outs SET state='completed',outcome='settled',completed_by=$3,completed_at=UTC_TIMESTAMP(6),version=version+1 WHERE account_id=$1 AND id=$2",
        [a.accountId, moveOutId, a.userId],
      );
      await tx.query(
        "UPDATE leases SET state='terminated',closed_at=UTC_TIMESTAMP(6),version=version+1 WHERE account_id=$1 AND id=$2",
        [a.accountId, leaseId],
      );
      // Terminated lease must now be immutable
      await assert.rejects(
        tx.query('UPDATE leases SET version=version+1 WHERE account_id=$1 AND id=$2', [a.accountId, leaseId]),
        /terminated lease immutable/i,
      );

      throw new Error('ROLLBACK_LIFECYCLE_FIXTURE');
    }, undefined),
    /ROLLBACK_LIFECYCLE_FIXTURE/,
  );
});

test('Part 3: room_type defaults, legacy create/edit preservation, and scoped listRooms on MariaDB', async () => {
  await assert.rejects(
    database.tx(async (tx) => {
      const a = await createAccountFixture(tx, 'r2part3');
      const partyId = randomUUID();
      const familyId = randomUUID();
      await tx.query("INSERT INTO ownership_parties(id,account_id,party_type,legal_name) VALUES($1,$2,'person','Part3 owner')", [partyId, a.accountId]);
      await tx.query('UPDATE landlord_accounts SET landlord_party_id=$2 WHERE id=$1', [a.accountId, partyId]);
      await tx.query('INSERT INTO session_families(id,user_id,expires_at) VALUES($1,$2,DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR))', [familyId, a.userId]);
      const boundDb = { tx: (fn) => fn(tx), query: (sql, params) => tx.query(sql, params) };
      const props = new PropertiesService(boundDb);
      const { startTrial } = require('../dist/src/plan-features.js');
      await startTrial(tx, a.accountId);
      const { propertyCreateInput, unitInput } = require('../dist/src/property-contracts.js');
      const ctx = {
        ...a,
        familyId,
        contextId: a.membershipId,
        contextType: 'membership',
        role: 'landlord',
        authVersion: 1,
        grantVersion: 1,
      };

      const createdProp = await props.create(
        ctx,
        propertyCreateInput.parse({
          name: 'Part3 Tower',
          propertyType: 'apartment_building',
          addressLine1: 'Plot 3',
          city: 'Kampala',
          district: 'Central',
          countryCode: 'UG',
          currency: 'UGX',
          timezone: 'Africa/Kampala',
          totalFloors: 3,
          totalParkingSlots: 2,
          autoActivateSoleOwner: false,
        }),
        randomUUID(),
        randomUUID(),
      );
      const propId = createdProp.id;
      const ownerPartyId = randomUUID();
      const arrId = randomUUID();
      await tx.query("INSERT INTO ownership_parties(id,account_id,party_type,legal_name) VALUES($1,$2,'person','Part3 Owner')", [ownerPartyId, a.accountId]);
      await tx.query('UPDATE landlord_accounts SET landlord_party_id=$2 WHERE id=$1', [a.accountId, ownerPartyId]);
      await setPropertyDateContext(tx);
      await tx.query("INSERT INTO ownership_arrangements(id,account_id,property_id,effective_from,state) VALUES($1,$2,$3,'2024-01-01','draft')", [arrId, a.accountId, propId]);
      await tx.query('INSERT INTO ownership_shares(account_id,arrangement_id,party_id,percentage) VALUES($1,$2,$3,100)', [a.accountId, arrId, ownerPartyId]);
      await tx.query("UPDATE ownership_arrangements SET state='active',activated_by=$3,activated_at=UTC_TIMESTAMP(6),version=version+1 WHERE account_id=$1 AND id=$2", [a.accountId, arrId, a.userId]);
      await tx.query("UPDATE properties SET state='active',version=version+1 WHERE account_id=$1 AND id=$2", [a.accountId, propId]);

      // 1. Legacy create without roomType defaults to 'apartment'
      const aptId = randomUUID();
      const createdApt = await props.unit(
        ctx,
        propId,
        aptId,
        unitInput.parse({ name: 'Apt 1', floorWing: '1st', bedrooms: 2, bathrooms: '1.5', baseRent: '800000', defaultDeposit: '800000' }),
        undefined,
        randomUUID(),
        randomUUID(),
      );
      assert.equal(createdApt.roomType, 'apartment');
      assert.equal(createdApt.bedrooms, 2);

      // 2. Edit to 'shop' preserves previously stored bedrooms/bathrooms in DB
      const editedShop = await props.unit(
        ctx,
        propId,
        aptId,
        unitInput.parse({ name: 'Apt 1', floorWing: '1st', roomType: 'shop', baseRent: '900000', defaultDeposit: '900000' }),
        createdApt.version,
        randomUUID(),
        randomUUID(),
      );
      assert.equal(editedShop.roomType, 'shop');
      assert.equal(editedShop.bedrooms, 2);
      assert.equal(Number(editedShop.bathrooms), 1.5);

      // 3. Legacy edit without roomType preserves stored 'shop'
      const legacyEdited = await props.unit(
        ctx,
        propId,
        aptId,
        unitInput.parse({ name: 'Apt 1B', floorWing: '1st', baseRent: '950000', defaultDeposit: '950000' }),
        editedShop.version,
        randomUUID(),
        randomUUID(),
      );
      assert.equal(legacyEdited.roomType, 'shop');

      // 4. Create office directly stores null bedrooms/bathrooms
      const officeId = randomUUID();
      const createdOffice = await props.unit(
        ctx,
        propId,
        officeId,
        unitInput.parse({ name: 'Office 1', floorWing: '2nd', roomType: 'office', baseRent: '1100000', defaultDeposit: '1100000' }),
        undefined,
        randomUUID(),
        randomUUID(),
      );
      assert.equal(createdOffice.roomType, 'office');
      assert.equal(createdOffice.bedrooms, null);

      // 5. Expired active lease stays occupied in listRooms (never inferred vacant) + shows tenant & move-out
      const tenantId = randomUUID();
      await tx.query(
        `INSERT INTO protected_resources(id,account_id,parent_kind,display_name,access_class)
         VALUES($1,$2,'tenant','Expired Active Tenant','staff')`,
        [tenantId, a.accountId],
      );
      await tx.query(
        `INSERT INTO tenants(id,account_id,resource_id,full_name,phone,email,preferred_channel,language,state)
         VALUES($1,$2,$1,'Expired Active Tenant','+256700123456','exp@example.test','sms','en-UG','active')`,
        [tenantId, a.accountId],
      );
      const leaseId = randomUUID();
      await tx.query(
        `INSERT INTO protected_resources(id,account_id,parent_kind,display_name,access_class)
         VALUES($1,$2,'lease','Expired Active Lease','staff')`,
        [leaseId, a.accountId],
      );
      const leaseTermsId = randomUUID();
      await tx.query(
        `INSERT INTO leases(id,account_id,property_id,unit_id,tenant_id,currency,start_on,end_exclusive,state)
         VALUES($1,$2,$3,$4,$5,'UGX','2025-01-01','2025-06-01','draft')`,
        [leaseId, a.accountId, propId, officeId, tenantId],
      );
      await tx.query(
        `INSERT INTO lease_terms_versions(id,account_id,lease_id,version_number,source_kind,effective_from,original_anchor,billing_cycle,rent,deposit,currency,due_day,grace_days,fee_enabled,proration_rule,reason,created_by)
         VALUES($1,$2,$3,1,'draft','2025-01-01','2025-01-01','monthly',1100000,1100000,'UGX',1,5,FALSE,'none','Initial terms',$4)`,
        [leaseTermsId, a.accountId, leaseId, a.userId],
      );
      await tx.query(
        'UPDATE leases SET current_terms_id=$3,version=version+1 WHERE account_id=$1 AND id=$2',
        [a.accountId, leaseId, leaseTermsId],
      );
      await setPropertyDateContext(tx);
      await tx.query(
        "UPDATE leases SET state='active',activated_by=$3,activated_at=UTC_TIMESTAMP(6),base_terms_id=current_terms_id,version=version+1 WHERE account_id=$1 AND id=$2",
        [a.accountId, leaseId, a.userId],
      );
      const allRooms = await props.listRooms(ctx, {});
      const officeRow = allRooms.items.find((r) => r.id === officeId);
      assert.equal(officeRow.occupancy, 'occupied');
      assert.equal(officeRow.currentTenantName, 'Expired Active Tenant');
      assert.equal(officeRow.leaseExpiredOccupied, true);
      assert.equal(officeRow.activeLeaseId, leaseId);

      // 6. Co-owner with properties.read only does not see tenant names or lease IDs
      const coownerUserId = randomUUID();
      const coownerMembershipId = randomUUID();
      const coownerFamilyId = randomUUID();
      await tx.query(
        `INSERT INTO users(id,normalized_login,display_name,password_hash)
         VALUES($1,$2,'Coowner User','hash')`,
        [coownerUserId, `coowner-${randomUUID()}@example.test`],
      );
      await tx.query('INSERT INTO session_families(id,user_id,expires_at) VALUES($1,$2,DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR))', [coownerFamilyId, coownerUserId]);
      await tx.query(
        `INSERT INTO memberships(id,account_id,user_id,role_code,ownership_party_id,state)
         VALUES($1,$2,$3,'coowner',$4,'active')`,
        [coownerMembershipId, a.accountId, coownerUserId, ownerPartyId],
      );
      await tx.query(
        `INSERT INTO membership_grants(id,account_id,membership_id,permission_code,resource_id)
         VALUES($1,$2,$3,'properties.read',$4)`,
        [randomUUID(), a.accountId, coownerMembershipId, propId],
      );
      const coRooms = await props.listRooms(
        { userId: coownerUserId, accountId: a.accountId, familyId: coownerFamilyId, contextId: coownerMembershipId, contextType: 'membership', role: 'coowner', authVersion: 1, grantVersion: 1 },
        {},
      );
      const coOffice = coRooms.items.find((r) => r.id === officeId);
      assert.equal(coOffice.occupancy, 'occupied');
      assert.equal(coOffice.currentTenantName, null);
      assert.equal(coOffice.activeLeaseId, null);

      throw new Error('ROLLBACK_PART3_ROOMS');
    }, undefined),
    /ROLLBACK_PART3_ROOMS/,
  );
});


test('Part 6: Contact person nullable columns, legacy/new payloads, validation, and unchanged notification routing on MariaDB', async () => {
  await assert.rejects(
    database.tx(async (tx) => {
      const a = await createAccountFixture(tx, 'r2part6');
      const familyId = randomUUID();
      await tx.query('INSERT INTO session_families(id,user_id,expires_at) VALUES($1,$2,DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR))', [familyId, a.userId]);
      const boundDb = { tx: (fn) => fn(tx), query: (sql, params) => tx.query(sql, params) };
      const { startTrial } = require('../dist/src/plan-features.js');
      await startTrial(tx, a.accountId);
      const { tenantInput } = require('../dist/src/tenant-contracts.js');
      const { TenantsService } = require('../dist/src/tenants.js');
      const tenants = new TenantsService({}, { database: boundDb }, {});
      const ctx = {
        ...a,
        familyId,
        contextId: a.membershipId,
        contextType: 'membership',
        role: 'landlord',
        authVersion: 1,
        grantVersion: 1,
      };

      // 1. Validation rejects invalid contact person phone or email
      assert.throws(() =>
        tenantInput.parse({
          fullName: 'Bad Contact',
          phone: '+256700111222',
          email: '',
          preferredChannel: 'sms',
          language: 'en',
          contactPersonPhone: '0700111222',
        }),
      );
      assert.throws(() =>
        tenantInput.parse({
          fullName: 'Bad Email Contact',
          phone: '+256700111222',
          email: '',
          preferredChannel: 'sms',
          language: 'en',
          contactPersonEmail: 'not-an-email',
        }),
      );

      // 2. Legacy payload without contactPerson* succeeds and stores nulls
      const legacy = await tenants.create(
        ctx,
        tenantInput.parse({
          fullName: 'Legacy Tenant',
          phone: '+256700222333',
          email: '',
          preferredChannel: 'sms',
          language: 'en',
        }),
        randomUUID(),
        randomUUID(),
      );
      assert.equal(legacy.contactPersonName, null);
      assert.equal(legacy.contactPersonPhone, null);
      assert.equal(legacy.contactPersonEmail, null);

      // 3. New payload with contactPerson* persists and returns in list & detail
      const withContact = await tenants.create(
        ctx,
        tenantInput.parse({
          fullName: 'Miriam Kigozi',
          phone: '+256703111222',
          email: 'miriam@example.test',
          preferredChannel: 'sms',
          language: 'en',
          contactPersonName: 'John Kigozi',
          contactPersonPhone: '+256704555666',
          contactPersonEmail: 'john@example.test',
        }),
        randomUUID(),
        randomUUID(),
      );
      assert.equal(withContact.contactPersonName, 'John Kigozi');
      assert.equal(withContact.contactPersonPhone, '+256704555666');
      assert.equal(withContact.contactPersonEmail, 'john@example.test');
      // Tenant's own notification contact remains unchanged
      assert.equal(withContact.phone, '+256703111222');
      assert.equal(withContact.preferredChannel, 'sms');

      const listed = await tenants.list(ctx, {});
      const listedMiriam = listed.items.find((t) => t.id === withContact.id);
      assert.equal(listedMiriam.contactPersonName, 'John Kigozi');
      assert.equal(listedMiriam.contactPersonPhone, '+256704555666');

      // 4. Legacy edit omitting contactPerson* preserves stored contact person details
      const editedLegacy = await tenants.edit(
        ctx,
        withContact.id,
        tenantInput.parse({
          fullName: 'Miriam Kigozi Updated',
          phone: '+256703111222',
          email: 'miriam@example.test',
          preferredChannel: 'sms',
          language: 'en',
        }),
        withContact.version,
        randomUUID(),
        randomUUID(),
      );
      assert.equal(editedLegacy.contactPersonName, 'John Kigozi');
      assert.equal(editedLegacy.contactPersonPhone, '+256704555666');
      assert.equal(editedLegacy.contactPersonEmail, 'john@example.test');

      throw new Error('ROLLBACK_PART6_CONTACT');
    }, undefined),
    /ROLLBACK_PART6_CONTACT/,
  );
});


test('Part 7: Tenant status automatically transitions prospect -> active on rent payment and active -> past on move-out completion', async () => {
  await assert.rejects(
    database.tx(async (tx) => {
      const a = await createAccountFixture(tx, 'r2part7');
      const partyId = randomUUID();
      const propId = randomUUID();
      const arrId = randomUUID();
      const unitId = randomUUID();
      const tenantId = randomUUID();
      const leaseId = randomUUID();
      const termsId = randomUUID();
      const familyId = randomUUID();

      await tx.query("INSERT INTO ownership_parties(id,account_id,party_type,legal_name) VALUES($1,$2,'person','Part7 Owner')", [partyId, a.accountId]);
      await tx.query('UPDATE landlord_accounts SET landlord_party_id=$2 WHERE id=$1', [a.accountId, partyId]);
      await tx.query('INSERT INTO session_families(id,user_id,expires_at) VALUES($1,$2,DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR))', [familyId, a.userId]);
      const { startTrial } = require('../dist/src/plan-features.js');
      await startTrial(tx, a.accountId);
      await tx.query("INSERT INTO protected_resources(account_id,id,parent_kind,display_name,access_class) VALUES($1,$2,'property','Part7 Tower','staff')", [a.accountId, propId]);
      await setPropertyDateContext(tx);
      await tx.query("INSERT INTO properties(id,account_id,name,property_type,address_line1,city,country_code,currency,timezone,state) VALUES($1,$2,'Part7 Tower','apartment_building','Plot 7','Kampala','UG','UGX','Africa/Kampala','draft')", [propId, a.accountId]);
      await tx.query("INSERT INTO ownership_arrangements(id,account_id,property_id,effective_from,state) VALUES($1,$2,$3,'2025-01-01','draft')", [arrId, a.accountId, propId]);
      await tx.query('INSERT INTO ownership_shares(account_id,arrangement_id,party_id,percentage) VALUES($1,$2,$3,100)', [a.accountId, arrId, partyId]);
      await tx.query("UPDATE ownership_arrangements SET state='active',activated_by=$3,activated_at=UTC_TIMESTAMP(6),version=version+1 WHERE account_id=$1 AND id=$2", [a.accountId, arrId, a.userId]);
      await tx.query("UPDATE properties SET state='active',version=version+1 WHERE account_id=$1 AND id=$2", [a.accountId, propId]);
      await tx.query("INSERT INTO units(id,account_id,property_id,name,currency,base_rent,default_deposit,state) VALUES($1,$2,$3,'P7-1','UGX',500000,500000,'active')", [unitId, a.accountId, propId]);

      // Create prospect tenant
      await tx.query("INSERT INTO protected_resources(account_id,id,parent_kind,display_name,access_class) VALUES($1,$2,'tenant','Prospect Payer','staff')", [a.accountId, tenantId]);
      await tx.query("INSERT INTO tenants(id,account_id,resource_id,full_name,phone,preferred_channel,language,state) VALUES($1,$2,$1,'Prospect Payer','+256700777888','sms','en','prospect')", [tenantId, a.accountId]);

      // Active lease on that prospect tenant
      await tx.query("INSERT INTO protected_resources(account_id,id,parent_kind,display_name,access_class) VALUES($1,$2,'lease','Part7 Lease','staff')", [a.accountId, leaseId]);
      await tx.query("INSERT INTO leases(id,account_id,tenant_id,unit_id,property_id,currency,start_on,state) VALUES($1,$2,$3,$4,$5,'UGX','2026-12-01','draft')", [leaseId, a.accountId, tenantId, unitId, propId]);
      await tx.query("INSERT INTO lease_terms_versions(id,account_id,lease_id,version_number,source_kind,effective_from,original_anchor,billing_cycle,rent,deposit,currency,due_day,grace_days,fee_enabled,proration_rule,reason,created_by) VALUES($1,$2,$3,1,'draft','2026-12-01','2026-12-01','monthly',500000,500000,'UGX',1,5,FALSE,'none','Initial terms',$4)", [termsId, a.accountId, leaseId, a.userId]);
      await tx.query('UPDATE leases SET current_terms_id=$3,version=version+1 WHERE account_id=$1 AND id=$2', [a.accountId, leaseId, termsId]);
      await tx.query("UPDATE leases SET state='active',activated_by=$3,activated_at=UTC_TIMESTAMP(6),base_terms_id=current_terms_id,version=version+1 WHERE account_id=$1 AND id=$2", [a.accountId, leaseId, a.userId]);

      const boundDb = { tx: (fn) => fn(tx), query: (sql, params) => tx.query(sql, params) };
      const { PaymentsService } = require('../dist/src/payments.js');
      const { recordCashInput } = require('../dist/src/payment-contracts.js');
      const billingStub = {
        security: {
          scope: async () => ({ principal_user_id: a.userId }),
          tenants: { principal: async () => true },
        },
      };
      const payments = new PaymentsService(boundDb, billingStub);
      const ctx = {
        ...a,
        familyId,
        contextId: a.membershipId,
        contextType: 'membership',
        role: 'landlord',
        authVersion: 1,
        grantVersion: 1,
      };

      // Recording a rent payment automatically promotes prospect -> active
      await payments.recordCash(
        ctx,
        recordCashInput.parse({
          leaseId,
          amount: '500000',
          receivedAt: '2026-12-07',
          method: 'cash',
          purpose: 'ordinary',
          notes: 'First rent payment',
          confirmed: true,
        }),
        randomUUID(),
        randomUUID(),
      );

      const tAfterPay = (await tx.query('SELECT state FROM tenants WHERE account_id=$1 AND id=$2', [a.accountId, tenantId])).rows[0];
      assert.equal(tAfterPay.state, 'active');
      const auditAuto = (await tx.query("SELECT action_code FROM audit_events WHERE account_id=$1 AND target_id=$2 AND action_code='tenant.status_auto_activated'", [a.accountId, tenantId])).rows;
      assert.equal(auditAuto.length, 1);

      // Completing move-out with no other active leases automatically marks active -> past
      const moveOutId = randomUUID();
      await tx.query(
        `INSERT INTO move_outs(id,account_id,lease_id,notice_on,intended_vacating_on,actual_vacating_on,inspection_state,keys_returned,notes)
         VALUES($1,$2,$3,'2026-12-01','2026-12-07','2026-12-07','ready',TRUE,'Ready')`,
        [moveOutId, a.accountId, leaseId],
      );
      for (const code of ['final_rent', 'credit', 'advance', 'deposit', 'authorization', 'remaining_debt', 'availability']) {
        await tx.query(
          `INSERT INTO move_out_checks(account_id,move_out_id,check_code,state,source_version,notes,reviewed_by,reviewed_at)
           VALUES($1,$2,$3,'reviewed',1,'OK',$4,UTC_TIMESTAMP(6))`,
          [a.accountId, moveOutId, code, a.userId],
        );
      }
      await payments.completeMoveOut(ctx, leaseId, { outcome: 'Settled and vacated', residualDebtDisposition: 'none', confirmed: true });

      const tAfterMoveOut = (await tx.query('SELECT state FROM tenants WHERE account_id=$1 AND id=$2', [a.accountId, tenantId])).rows[0];
      assert.equal(tAfterMoveOut.state, 'past');
      const auditPast = (await tx.query("SELECT action_code FROM audit_events WHERE account_id=$1 AND target_id=$2 AND action_code='tenant.status_auto_past'", [a.accountId, tenantId])).rows;
      assert.equal(auditPast.length, 1);

      throw new Error('ROLLBACK_PART7_STATUS');
    }, undefined),
    /ROLLBACK_PART7_STATUS/,
  );
});
