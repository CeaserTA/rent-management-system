const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
const { MariaDbDatabase } = require('../dist/src/mariadb-database.js');
const { Commands } = require('../dist/src/commands.js');
const { Outbox } = require('../dist/src/jobs.js');
const { parseJson } = require('../dist/src/sql.js');

const databaseUrl = process.env.MARIADB_TEST_URL;
if (!databaseUrl) throw new Error('MARIADB_TEST_URL is required for MariaDB integration tests.');
const target = new URL(databaseUrl);
const databaseName = decodeURIComponent(target.pathname.slice(1));
if (!/(?:_ci|_test)$/i.test(databaseName))
  throw new Error('Refusing to run MariaDB integration tests outside a database ending in _ci or _test.');

const database = new MariaDbDatabase(databaseUrl);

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

before(async () => {
  const version = await database.query('SELECT VERSION() AS version');
  assert.match(String(version.rows[0]?.version), /^10\.6\./, 'test server must be MariaDB 10.6');
});

after(async () => {
  await database.close();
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
      await tx.query(
        `INSERT INTO properties(id,account_id,name,property_type,address_line1,city,country_code,currency,timezone,state)
         VALUES($1,$2,'Building A','apartment_building','Plot 1','Kampala','UG','UGX','Africa/Kampala','active')`,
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

  // Concurrent bounded batches (limit 2 each) over 3 queued events must not double-claim or double-process
  const [batchA, batchB] = await Promise.all([outboxA.runCronBatch(2), outboxB.runCronBatch(2)]);
  assert.equal(batchA.claimed + batchB.claimed, 3);
  assert.equal(batchA.completed + batchB.completed, 3);
  assert.equal(batchA.retried + batchB.retried, 0);

  // A subsequent cron run claims nothing
  const batchC = await outboxA.runCronBatch(10);
  assert.deepEqual(batchC, { claimed: 0, completed: 0, retried: 0 });

  // Direct replay of an already-processed event is idempotent
  const replay = await outboxA.consume({ accountId: fixture.accountId, eventId: fixture.eventIds[0] });
  assert.deepEqual(replay, { duplicate: true });

  const processed = await database.query(
    'SELECT COUNT(*) AS cnt FROM processed_events WHERE account_id=$1',
    [fixture.accountId],
  );
  assert.equal(Number(processed.rows[0].cnt), 3);
});
