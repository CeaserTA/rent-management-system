const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const path = require('node:path');

const { MariaDbDatabase } = require(path.resolve(__dirname, '../dist/src/mariadb-database.js'));
const { AccountsService } = require(path.resolve(__dirname, '../dist/src/accounts.js'));
const { AuthService } = require(path.resolve(__dirname, '../dist/src/auth.js'));
const { PropertiesService } = require(path.resolve(__dirname, '../dist/src/properties.js'));
const { Commands } = require(path.resolve(__dirname, '../dist/src/commands.js'));
const { Policy } = require(path.resolve(__dirname, '../dist/src/policy.js'));
const { getLimits, canAddUnit, CapacityDenied } = require(path.resolve(__dirname, '../dist/src/plan-features.js'));

const testUrl = process.env.MARIADB_TEST_URL;
const mariaTest = testUrl?.startsWith('mysql://') ? test : test.skip;

let db, auth, accounts, properties;
const createdAccounts = [];
const createdUsers = [];

const dummyConfig = {
  NODE_ENV: 'test',
  API_HOST: '127.0.0.1',
  API_PORT: 4000,
  WEB_ORIGIN: 'http://127.0.0.1:3000',
  DATABASE_URL: testUrl || 'mysql://root:@127.0.0.1:3307/rental_test',
  ACCOUNTS_DATABASE_URL: testUrl || 'mysql://root:@127.0.0.1:3307/rental_test',
  AUTH_JWT_SECRET: 'test-jwt-secret-must-be-at-least-32-chars-long',
  AUTH_TOKEN_PEPPER: 'test-pepper-must-be-at-least-32-chars-long-diff',
  TENANT_IDENTITY_KEY: 'J61GFmbgoR0RWm8zN7_IP2jzU_u4hAncteUVTcyr4FU',
  JWT_ISSUER: 'rental-api',
  JWT_AUDIENCE: 'rental-web',
  ACCESS_TTL_SECONDS: 600,
  REFRESH_TTL_DAYS: 7,
  RECOVERY_TTL_MINUTES: 15,
  INVITATION_TTL_HOURS: 48,
  COOKIE_SECURE: false,
  RECOVERY_TRANSPORT: 'dev-spool',
  RECOVERY_SPOOL_DIR: '../../.cache/test/recovery',
  INVITATION_TRANSPORT: 'dev-spool',
  INVITATION_SPOOL_DIR: '../../.cache/test/invitations',
  STORAGE_DRIVER: 'local',
  STORAGE_DIR: '../../.cache/test/objects',
  FILE_SCAN_MODE: 'unscanned',
  MAX_UPLOAD_BYTES: 10485760,
  FILE_URL_TTL_SECONDS: 300,
  SCANNER_DRIVER: 'clamav',
  CLAMAV_HOST: '127.0.0.1',
  CLAMAV_PORT: 3310,
  REDIS_URL: 'redis://127.0.0.1:6379',
  BACKGROUND_JOBS: 'database-cron',
  QUEUE_NAME: 'rental-test',
  QUEUE_PREFIX: 'rental',
  QUEUE_READY_TIMEOUT_MS: 3000,
  WORKER_ENABLED: false,
  BILLING_ENGINE: 'disabled',
  BILLING_POLL_MS: 60000,
};

const noopDelivery = { send: async () => {} };

test.before(async () => {
  if (!testUrl?.startsWith('mysql://')) return;
  db = new MariaDbDatabase(testUrl);
  auth = new AuthService(db, dummyConfig, noopDelivery);
  const policy = new Policy();
  const cmd = new Commands(db);
  accounts = new AccountsService(dummyConfig, auth, db);
  properties = new PropertiesService(db, cmd, policy);
});

test.after(async () => {
  if (!db) return;
  try {
    await db.query('SET FOREIGN_KEY_CHECKS=0');
    for (const accId of createdAccounts) {
      for (const tbl of [
        'capacity_denial_counts', 'subscription_payment_references', 'account_subscription_events',
        'account_subscriptions', 'move_out_checks', 'move_outs', 'lease_terms_versions', 'leases', 'unit_reservations', 'units',
        'ownership_shares', 'ownership_arrangements', 'properties', 'tenants', 'ownership_parties',
        'memberships', 'protected_resources', 'account_policy_versions',
        'audit_events', 'command_requests', 'outbox_events', 'public_signup_requests', 'landlord_accounts',
      ]) {
        const col = tbl === 'landlord_accounts' ? 'id' : 'account_id';
        await db.query(`DELETE FROM ${tbl} WHERE ${col}=$1`, [accId]).catch(() => {});
      }
    }
    for (const uid of createdUsers) {
      await db.query('DELETE FROM provisioning_requests WHERE actor_user_id=$1', [uid]).catch(() => {});
      await db.query('DELETE FROM platform_operator_grants WHERE user_id=$1', [uid]).catch(() => {});
      await db.query('DELETE FROM identity_audit_events WHERE actor_user_id=$1', [uid]).catch(() => {});
      await db.query('DELETE FROM session_families WHERE user_id=$1', [uid]).catch(() => {});
      await db.query('DELETE FROM users WHERE id=$1', [uid]).catch(() => {});
    }
    await db.query('SET FOREIGN_KEY_CHECKS=1');
  } finally {
    await accounts.close();
    await db.close();
  }
});

async function createSessionFamily(userId) {
  const familyId = randomUUID();
  await db.query(
    'INSERT INTO session_families(id,user_id,expires_at) VALUES($1,$2,DATE_ADD(UTC_TIMESTAMP(6), INTERVAL 7 DAY))',
    [familyId, userId],
  );
  return familyId;
}

async function createOperatorCtx() {
  const userId = randomUUID();
  const email = `op-${userId.slice(0, 8)}@stageb.invalid`;
  await db.query(
    "INSERT INTO users(id,normalized_login,password_hash,display_name,status,auth_version,credential_state) VALUES($1,$2,'hash','Platform Op','active',1,'ready')",
    [userId, email],
  );
  await db.query(
    "INSERT INTO platform_operator_grants(user_id,permission_code,state) VALUES($1,'accounts.provision','active')",
    [userId],
  );
  const familyId = await createSessionFamily(userId);
  createdUsers.push(userId);
  return { userId, familyId, authVersion: 1, contextType: 'platform' };
}

async function createLandlordWithBuildings(planId = 'starter', billingInterval = 'monthly', buildingCount = 1, activateBuildings = false) {
  const suffix = randomUUID().slice(0, 8);
  const res = await accounts.signup(
    {
      name: `StageB Landlord ${suffix}`,
      email: `ll-${suffix}@stageb.invalid`,
      phone: '+256700123456',
      planId,
      billingInterval,
      password: 'ValidPassword123!',
    },
    `signup-${suffix}`,
    '127.0.0.1',
    randomUUID(),
  );
  const accountId = res.accountId;
  createdAccounts.push(accountId);
  const mem = (await db.query('SELECT id,user_id FROM memberships WHERE account_id=$1', [accountId])).rows[0];
  createdUsers.push(mem.user_id);
  const familyId = await createSessionFamily(mem.user_id);
  const ctx = {
    userId: mem.user_id,
    familyId,
    authVersion: 1,
    grantVersion: 1,
    accountId,
    contextType: 'membership',
    contextId: mem.id,
    role: 'landlord',
  };
  const partyId = (await db.query('SELECT landlord_party_id FROM landlord_accounts WHERE id=$1', [accountId])).rows[0].landlord_party_id;
  const buildings = [];
  for (let i = 0; i < buildingCount; i++) {
    const bId = randomUUID();
    await db.tx(async (tx) => {
      await tx.query(
        "INSERT INTO protected_resources(account_id,id,parent_kind,display_name,access_class) VALUES($1,$2,'property',$3,'staff')",
        [accountId, bId, `Building ${i + 1}`],
      );
      await tx.query("SET @app_property_timezone='Africa/Kampala', @app_property_local_date=CURRENT_DATE");
      await tx.query(
        `INSERT INTO properties(id,account_id,name,property_type,address_line1,city,country_code,currency,timezone,state)
         VALUES($1,$2,$3,'apartment_building','Plot 1','Kampala','UG','UGX','Africa/Kampala','draft')`,
        [bId, accountId, `Building ${i + 1}`],
      );
      if (activateBuildings) {
        const arrId = randomUUID();
        await tx.query(
          "INSERT INTO ownership_arrangements(id,account_id,property_id,effective_from,state) VALUES($1,$2,$3,'2020-01-01','draft')",
          [arrId, accountId, bId],
        );
        await tx.query(
          'INSERT INTO ownership_shares(account_id,arrangement_id,party_id,percentage) VALUES($1,$2,$3,100)',
          [accountId, arrId, partyId],
        );
        await tx.query(
          "UPDATE ownership_arrangements SET state='active',activated_by=$3,activated_at=UTC_TIMESTAMP(6),version=version+1 WHERE account_id=$1 AND id=$2",
          [accountId, arrId, mem.user_id],
        );
        await tx.query(
          "UPDATE properties SET state='active',version=version+1 WHERE account_id=$1 AND id=$2",
          [accountId, bId],
        );
      }
    }, accountId);
    buildings.push(bId);
  }
  return { accountId, ctx, buildings };
}

async function seedUnitsDirect(accountId, propertyId, count, state = 'active') {
  const ids = [];
  for (let i = 0; i < count; i++) {
    const id = randomUUID();
    await db.query(
      `INSERT INTO units(id,account_id,property_id,name,base_rent,default_deposit,currency,state)
       VALUES($1,$2,$3,$4,500000,500000,'UGX',$5)`,
      [id, accountId, propertyId, `U-${state}-${i}-${id.slice(0, 4)}`, state],
    );
    ids.push(id);
  }
  return ids;
}

mariaTest('Signup starts 14-day trial on chosen plan, snapshots interval price, and rejects contact-only enterprise', async () => {
  const suffix = randomUUID().slice(0, 8);
  await assert.rejects(
    accounts.signup(
      { name: 'Ent', email: `ent-${suffix}@stageb.invalid`, phone: '+256700111222', planId: 'enterprise', password: 'ValidPassword123!' },
      `ent-key-${suffix}`,
      '127.0.0.1',
      randomUUID(),
    ),
    /available self-service plan/i,
  );

  const { accountId } = await createLandlordWithBuildings('growth', 'yearly', 1);
  const limits = await db.tx((tx) => getLimits(tx, accountId), accountId);
  assert.equal(limits.planId, 'growth');
  assert.equal(limits.status, 'trial');
  assert.equal(limits.billingInterval, 'yearly');
  assert.equal(Number(limits.priceAtSignup), 1800000);
  assert.equal(limits.effectiveLimit, 70);
  assert.equal(limits.usage, 0);
  assert.equal(limits.warningThreshold, 90);
  assert.equal(limits.nearLimit, false);
  const diffDays = (await db.query('SELECT DATEDIFF(current_period_end, starts_at) AS d FROM account_subscriptions WHERE account_id=$1', [accountId])).rows[0].d;
  assert.equal(Number(diffDays), 14);
});

mariaTest('Starter 30/31 limit, 90% warning, capacity-denial audit surviving rollback, and archived units excluded', async () => {
  const { accountId, ctx, buildings } = await createLandlordWithBuildings('starter', 'monthly', 1);
  const bId = buildings[0];

  // 26 active units -> below 90% warning threshold (27/30)
  await seedUnitsDirect(accountId, bId, 26, 'active');
  // Plus 5 archived units -> must NOT count toward limit
  await seedUnitsDirect(accountId, bId, 5, 'archived');
  let limits = await db.tx((tx) => getLimits(tx, accountId), accountId);
  assert.equal(limits.usage, 26);
  assert.equal(limits.nearLimit, false);

  // 27th unit -> at 90% warning threshold
  await seedUnitsDirect(accountId, bId, 1, 'active');
  limits = await db.tx((tx) => getLimits(tx, accountId), accountId);
  assert.equal(limits.usage, 27);
  assert.equal(limits.nearLimit, true);

  // Reach 30/30
  await seedUnitsDirect(accountId, bId, 3, 'active');

  // 31st unit via PropertiesService.unit -> blocked with 409 UNIT_LIMIT_REACHED + Growth upgrade info
  const unitInput = { name: 'Unit 31', floorWing: 'F1', bedrooms: 1, bathrooms: 1, baseRent: '500000', defaultDeposit: '500000' };
  await assert.rejects(
    properties.unit(ctx, bId, randomUUID(), unitInput, undefined, `u31-a-${randomUUID()}`, randomUUID()),
    (err) => {
      assert.ok(err instanceof CapacityDenied);
      assert.equal(err.status, 409);
      assert.equal(err.code, 'UNIT_LIMIT_REACHED');
      assert.equal(err.upgrade.planId, 'growth');
      assert.equal(err.upgrade.contactSales, false);
      assert.ok(Number(err.upgrade.savingPerIncludedUnit) > 0);
      return true;
    },
  );

  // Unit count must still be 30, and capacity denial audit + hourly counter must have committed despite rollback
  limits = await db.tx((tx) => getLimits(tx, accountId), accountId);
  assert.equal(limits.usage, 30);
  let bucket = (await db.query('SELECT denial_count, audit_id FROM capacity_denial_counts WHERE account_id=$1', [accountId])).rows[0];
  assert.equal(Number(bucket.denial_count), 1);
  assert.ok(bucket.audit_id !== null);

  // Second denial in the same hour increments counter to 2 without creating a duplicate audit row
  await assert.rejects(
    properties.unit(ctx, bId, randomUUID(), { ...unitInput, name: 'Unit 31b' }, undefined, `u31-b-${randomUUID()}`, randomUUID()),
    (err) => err instanceof CapacityDenied,
  );
  bucket = (await db.query('SELECT denial_count, audit_id FROM capacity_denial_counts WHERE account_id=$1', [accountId])).rows[0];
  assert.equal(Number(bucket.denial_count), 2);
  const auditCount = (await db.query("SELECT COUNT(*) AS n FROM billing_audit_log WHERE entity='capacity' AND entity_id=$1", [accountId])).rows[0].n;
  assert.equal(Number(auditCount), 1);

  // Capacity block never blocks viewing or non-unit endpoints (tenants, invoices, payments, editing existing unit)
  await accounts.enforcePlan(ctx, `/api/v1/accounts/${accountId}/tenants`, 'POST', {}, {});
  await accounts.enforcePlan(ctx, `/api/v1/accounts/${accountId}/invoices`, 'POST', {}, {});
  await accounts.enforcePlan(ctx, `/api/v1/accounts/${accountId}/payments`, 'POST', {}, {});

  // Archiving one active unit drops usage to 29/30 and allows creating a new unit
  const existingUnit = (await db.query("SELECT id,version FROM units WHERE account_id=$1 AND state='active' LIMIT 1", [accountId])).rows[0];
  await properties.archiveUnit(ctx, bId, existingUnit.id, existingUnit.version, 'Renovation', `arch-${randomUUID()}`, randomUUID());
  const created = await properties.unit(ctx, bId, randomUUID(), { ...unitInput, name: 'Unit Replacement' }, undefined, `urep-${randomUUID()}`, randomUUID());
  assert.ok(created?.id);
});

mariaTest('Concurrent unit creates across DIFFERENT buildings of one account respect 30-unit cap under account lock', async () => {
  const { accountId, ctx, buildings } = await createLandlordWithBuildings('starter', 'monthly', 2);
  const [b1, b2] = buildings;
  await seedUnitsDirect(accountId, b1, 15, 'active');
  await seedUnitsDirect(accountId, b2, 14, 'active'); // Total = 29/30

  const unitInput = { floorWing: 'F1', bedrooms: 1, bathrooms: 1, baseRent: '500000', defaultDeposit: '500000' };
  const results = await Promise.allSettled([
    properties.unit(ctx, b1, randomUUID(), { ...unitInput, name: 'Race-B1' }, undefined, `race1-${randomUUID()}`, randomUUID()),
    properties.unit(ctx, b2, randomUUID(), { ...unitInput, name: 'Race-B2' }, undefined, `race2-${randomUUID()}`, randomUUID()),
  ]);

  const fulfilled = results.filter((r) => r.status === 'fulfilled');
  const rejected = results.filter((r) => r.status === 'rejected');
  assert.equal(fulfilled.length, 1, 'Exactly one concurrent unit create must succeed');
  assert.equal(rejected.length, 1, 'Exactly one concurrent unit create must be rejected');
  assert.equal(rejected[0].reason.code, 'UNIT_LIMIT_REACHED');

  const limits = await db.tx((tx) => getLimits(tx, accountId), accountId);
  assert.equal(limits.usage, 30);
});

mariaTest('Override beats plan limit, undersized downgrade/override is rejected, Enterprise is unlimited, and non-admins are denied', async () => {
  const opCtx = await createOperatorCtx();
  const { accountId, ctx, buildings } = await createLandlordWithBuildings('starter', 'monthly', 1);
  const bId = buildings[0];
  await seedUnitsDirect(accountId, bId, 30, 'active');

  // Non-admin cannot assign or renew subscription
  await assert.rejects(
    accounts.assignPlan(ctx, accountId, { version: 1, planId: 'growth', months: 1, reason: 'Unauthorized attempt' }, `nonadmin-${randomUUID()}`, randomUUID()),
    (err) => err.status === 403,
  );
  await assert.rejects(
    accounts.renewSubscription(ctx, accountId, { version: 1, paymentReference: 'REF-NA' }, `nonadmin-r-${randomUUID()}`, randomUUID()),
    (err) => err.status === 403,
  );

  // Override below current usage (25 < 30) is rejected with exact excess count (5)
  await assert.rejects(
    accounts.assignPlan(opCtx, accountId, { version: 1, planId: 'starter', unitLimitOverride: 25, months: 1, reason: 'Too small' }, `small-${randomUUID()}`, randomUUID()),
    (err) => err.status === 409 && err.code === 'PLAN_LIMIT_TOO_SMALL' && /5 rooms/.test(err.message),
  );

  // Override above plan limit (32) beats Starter's 30-unit limit
  const updated = await accounts.assignPlan(opCtx, accountId, { version: 1, planId: 'starter', unitLimitOverride: 32, months: 1, reason: 'Approved override' }, `ovr-${randomUUID()}`, randomUUID());
  assert.equal(updated.effectiveLimit, 32);
  const u31 = await properties.unit(ctx, bId, randomUUID(), { name: 'U31-Override', floorWing: 'F1', bedrooms: 1, bathrooms: 1, baseRent: '500000', defaultDeposit: '500000' }, undefined, `u31o-${randomUUID()}`, randomUUID());
  assert.ok(u31?.id);

  // Removing override (null) while at 31 units on Starter (30) is rejected saying 1 unit exceeds limit
  await assert.rejects(
    accounts.assignPlan(opCtx, accountId, { version: updated.version, planId: 'starter', unitLimitOverride: null, months: 1, reason: 'Drop override' }, `drop-${randomUUID()}`, randomUUID()),
    (err) => err.status === 409 && err.code === 'PLAN_LIMIT_TOO_SMALL' && /1 room\./.test(err.message),
  );

  // Assigning Enterprise makes effectiveLimit null (unlimited)
  const ent = await accounts.assignPlan(opCtx, accountId, { version: updated.version, planId: 'enterprise', months: 12, reason: 'Enterprise agreement' }, `ent-${randomUUID()}`, randomUUID());
  assert.equal(ent.planId, 'enterprise');
  assert.equal(ent.effectiveLimit, null);
  await db.tx((tx) => canAddUnit(tx, accountId), accountId);
});

mariaTest('Manual renewal retried twice renews once, and expired past grace beats capacity', async () => {
  const opCtx = await createOperatorCtx();
  const { accountId, ctx, buildings } = await createLandlordWithBuildings('starter', 'monthly', 1);
  const bId = buildings[0];
  await seedUnitsDirect(accountId, bId, 30, 'active');

  // Manual renewal retried twice with same Idempotency-Key renews exactly once
  const idemKey = `renew-key-${randomUUID()}`;
  const payRef = `MOMO-${randomUUID().slice(0, 8)}`;
  const r1 = await accounts.renewSubscription(opCtx, accountId, { version: 1, billingInterval: 'monthly', paymentReference: payRef, reason: 'Bank slip verified' }, idemKey, randomUUID());
  const r2 = await accounts.renewSubscription(opCtx, accountId, { version: 1, billingInterval: 'monthly', paymentReference: payRef, reason: 'Bank slip verified' }, idemKey, randomUUID());
  assert.equal(r1.status, 'active');
  assert.equal(r1.version, 2);
  assert.equal(r2.version, 2);
  assert.equal(r2.endsAt, r1.endsAt);
  const refCount = (await db.query('SELECT COUNT(*) AS n FROM subscription_payment_references WHERE account_id=$1', [accountId])).rows[0].n;
  assert.equal(Number(refCount), 1);

  // Reusing the same payment reference with a new Idempotency-Key is rejected
  await assert.rejects(
    accounts.renewSubscription(opCtx, accountId, { version: 2, billingInterval: 'monthly', paymentReference: payRef }, `renew-dup-${randomUUID()}`, randomUUID()),
    (err) => err.status === 409,
  );

  // Force subscription past grace (10 days ago, grace is 7 days) while at 30/30 units -> PLAN_EXPIRED beats UNIT_LIMIT_REACHED
  await db.query(
    "UPDATE account_subscriptions SET starts_at=DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 40 DAY), ends_at=DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 10 DAY), current_period_end=DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 10 DAY) WHERE account_id=$1",
    [accountId],
  );
  await assert.rejects(
    properties.unit(ctx, bId, randomUUID(), { name: 'Expired-Unit', floorWing: 'F1', bedrooms: 1, bathrooms: 1, baseRent: '500000', defaultDeposit: '500000' }, undefined, `exp-${randomUUID()}`, randomUUID()),
    (err) => err.status === 403 && err.code === 'PLAN_EXPIRED',
  );
});

mariaTest('Archive guard blocks active, future-dated active, draft leases, and live reservations; allows completed leases', async () => {
  const { accountId, ctx, buildings } = await createLandlordWithBuildings('starter', 'monthly', 1, true);
  const bId = buildings[0];
  const [uActive, uDraft, uReserved, uHistorical] = await seedUnitsDirect(accountId, bId, 4, 'active');

  const tenantId = randomUUID();
  await db.tx(async (tx) => {
    await tx.query("INSERT INTO protected_resources(account_id,id,parent_kind,display_name,access_class) VALUES($1,$2,'tenant','T1','staff')", [accountId, tenantId]);
    await tx.query("INSERT INTO tenants(id,account_id,resource_id,full_name,email,preferred_channel,language,state) VALUES($1,$2,$1,'T1','t1@stageb.invalid','email','en-UG','active')", [tenantId, accountId]);
  }, accountId);

  async function addLease(unitId, targetState, startOn) {
    const leaseId = randomUUID();
    const termsId = randomUUID();
    await db.tx(async (tx) => {
      await tx.query("INSERT INTO protected_resources(account_id,id,parent_kind,display_name,access_class) VALUES($1,$2,'lease','L','staff')", [accountId, leaseId]);
      await tx.query("INSERT INTO leases(id,account_id,tenant_id,unit_id,property_id,currency,start_on,state) VALUES($1,$2,$3,$4,$5,'UGX',$6,'draft')", [leaseId, accountId, tenantId, unitId, bId, startOn]);
      if (targetState !== 'draft') {
        await tx.query(
          `INSERT INTO lease_terms_versions(id,account_id,lease_id,version_number,source_kind,effective_from,original_anchor,billing_cycle,rent,deposit,currency,due_day,grace_days,fee_enabled,proration_rule,reason,created_by)
           VALUES($1,$2,$3,1,'draft',$4,$4,'monthly',500000,500000,'UGX',1,5,FALSE,'none','Init',$5)`,
          [termsId, accountId, leaseId, startOn, ctx.userId],
        );
        await tx.query(
          "UPDATE leases SET current_terms_id=$3,base_terms_id=$3,state='active',activated_at=UTC_TIMESTAMP(6),activated_by=$4,version=version+1 WHERE account_id=$1 AND id=$2",
          [accountId, leaseId, termsId, ctx.userId],
        );
        if (targetState === 'terminated') {
          const moveOutId = randomUUID();
          await tx.query(
            `INSERT INTO move_outs(id,account_id,lease_id,notice_on,intended_vacating_on,actual_vacating_on,inspection_state,keys_returned,notes)
             VALUES($1,$2,$3,'2025-12-01','2025-12-15','2025-12-15','ready',TRUE,'Cleared')`,
            [moveOutId, accountId, leaseId],
          );
          for (const code of ['final_rent','credit','advance','deposit','authorization','remaining_debt','availability']) {
            await tx.query(
              `INSERT INTO move_out_checks(account_id,move_out_id,check_code,state,source_version,notes,reviewed_by,reviewed_at)
               VALUES($1,$2,$3,'reviewed',1,'Reviewed',$4,UTC_TIMESTAMP(6))`,
              [accountId, moveOutId, code, ctx.userId],
            );
          }
          await tx.query(
            "UPDATE move_outs SET state='completed',outcome='settled',completed_by=$3,completed_at=UTC_TIMESTAMP(6),version=version+1 WHERE account_id=$1 AND id=$2",
            [accountId, moveOutId, ctx.userId],
          );
          await tx.query(
            "UPDATE leases SET state='terminated',closed_at=UTC_TIMESTAMP(6),version=version+1 WHERE account_id=$1 AND id=$2",
            [accountId, leaseId],
          );
        }
      }
    }, accountId);
    return leaseId;
  }

  // 1. Future-dated active lease blocks archiving and names the lease ID
  const activeLeaseId = await addLease(uActive, 'active', '2099-01-01');
  await assert.rejects(
    properties.archiveUnit(ctx, bId, uActive, 1, 'Try archive active', `ga-${randomUUID()}`, randomUUID()),
    (err) => err.status === 409 && err.message.includes(activeLeaseId),
  );

  // 2. Draft lease blocks archiving and names the lease ID
  const draftLeaseId = await addLease(uDraft, 'draft', '2099-02-01');
  await assert.rejects(
    properties.archiveUnit(ctx, bId, uDraft, 1, 'Try archive draft', `gd-${randomUUID()}`, randomUUID()),
    (err) => err.status === 409 && err.message.includes(draftLeaseId),
  );

  // 3. Live reservation blocks archiving and names the reservation ID
  const resId = randomUUID();
  await db.query(
    `INSERT INTO unit_reservations(id,account_id,property_id,unit_id,tenant_id,start_on,end_exclusive,expires_at,state,reason)
     VALUES($1,$2,$3,$4,$5,'2099-03-01','2099-04-01',DATE_ADD(UTC_TIMESTAMP(6), INTERVAL 7 DAY),'active','Holding for applicant')`,
    [resId, accountId, bId, uReserved, tenantId],
  );
  await assert.rejects(
    properties.archiveUnit(ctx, bId, uReserved, 1, 'Try archive reserved', `gr-${randomUUID()}`, randomUUID()),
    (err) => err.status === 409 && err.message.includes(resId),
  );

  // 4. Completed historical lease (terminated via move-out) does NOT block archiving
  await addLease(uHistorical, 'terminated', '2025-01-01');
  const archived = await properties.archiveUnit(ctx, bId, uHistorical, 1, 'Retire old unit', `gh-${randomUUID()}`, randomUUID());
  assert.equal(archived?.state, 'archived');
});
