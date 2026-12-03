const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const path = require('node:path');

const { MariaDbDatabase } = require(path.resolve(__dirname, '../dist/src/mariadb-database.js'));
const { PlatformBillingService } = require(path.resolve(__dirname, '../dist/src/platform-billing.js'));
const { AccountsService } = require(path.resolve(__dirname, '../dist/src/accounts.js'));
const { AuthService } = require(path.resolve(__dirname, '../dist/src/auth.js'));

const testUrl = process.env.MARIADB_TEST_URL;
const mariaTest = testUrl?.startsWith('mysql://') ? test : test.skip;

let db, billing, accounts, opCtx, nonAdminCtx;
const createdAccounts = [];
const createdUsers = [];
const createdPlans = [];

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

async function makeUser(isOperator) {
  const userId = randomUUID();
  const familyId = randomUUID();
  await db.query(
    "INSERT INTO users(id,normalized_login,password_hash,display_name,status,auth_version,credential_state) VALUES($1,$2,'hash',$3,'active',1,'ready')",
    [userId, `${isOperator ? 'op' : 'usr'}-${userId.slice(0, 8)}@stagec.invalid`, isOperator ? 'StageC Op' : 'StageC User'],
  );
  if (isOperator) {
    await db.query(
      "INSERT INTO platform_operator_grants(user_id,permission_code,state) VALUES($1,'accounts.provision','active')",
      [userId],
    );
  }
  await db.query(
    'INSERT INTO session_families(id,user_id,expires_at) VALUES($1,$2,DATE_ADD(UTC_TIMESTAMP(6), INTERVAL 7 DAY))',
    [familyId, userId],
  );
  createdUsers.push(userId);
  return { userId, familyId, authVersion: 1, contextType: isOperator ? 'platform' : 'membership' };
}

test.before(async () => {
  if (!testUrl?.startsWith('mysql://')) return;
  db = new MariaDbDatabase(testUrl);
  billing = new PlatformBillingService(db);
  const auth = new AuthService(db, dummyConfig, { send: async () => {} });
  accounts = new AccountsService(dummyConfig, auth, db);
  opCtx = await makeUser(true);
  nonAdminCtx = await makeUser(false);
});

test.after(async () => {
  if (!db) return;
  try {
    // Restore default plans & billing_settings state
    await db.query('UPDATE billing_settings SET upgrade_warning_threshold_percent=90,trial_days=14,past_due_grace_days=7 WHERE singleton=1').catch(() => {});
    await db.query('UPDATE plans SET is_featured=0,unit_limit=30 WHERE id="starter"').catch(() => {});
    await db.query('UPDATE plans SET is_featured=0,unit_limit=70 WHERE id="growth"').catch(() => {});
    await db.query('SET FOREIGN_KEY_CHECKS=0');
    for (const pid of createdPlans) {
      await db.query('DELETE FROM plans WHERE id=$1', [pid]).catch(() => {});
    }
    for (const accId of createdAccounts) {
      for (const tbl of [
        'subscription_payment_references', 'account_subscription_events', 'account_subscriptions',
        'units', 'properties', 'ownership_parties', 'memberships', 'protected_resources',
        'account_policy_versions', 'audit_events', 'public_signup_requests', 'landlord_accounts',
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

mariaTest('Non-admin users are denied access to all platform billing endpoints', async () => {
  await assert.rejects(billing.listPlans(nonAdminCtx), (e) => e.status === 403);
  await assert.rejects(billing.getSettings(nonAdminCtx), (e) => e.status === 403);
  await assert.rejects(billing.updateSettings(nonAdminCtx, { upgradeWarningThresholdPercent: 85, trialDays: 14, pastDueGraceDays: 7 }, randomUUID()), (e) => e.status === 403);
  await assert.rejects(billing.listSubscriptions(nonAdminCtx), (e) => e.status === 403);
  await assert.rejects(billing.listAuditLog(nonAdminCtx, { limit: 50 }), (e) => e.status === 403);
  await assert.rejects(billing.deletePlan(nonAdminCtx, 'starter', randomUUID()), (e) => e.status === 403);
});

mariaTest('Plans CRUD validates monotonic limits, warns on non-10x yearly price, manages featured flag, and blocks deleting subscribed plans', async () => {
  const customId = 'plus_' + randomUUID().slice(0, 6);
  createdPlans.push(customId);

  // Rejects non-monotonic limit (15 units placed after Starter's 30 at sortOrder 15)
  await assert.rejects(
    billing.createPlan(
      opCtx,
      { id: customId, name: 'Plus', description: 'Mid tier', unitLimit: 15, priceMonthly: 120000, priceYearly: 1200000, currency: 'UGX', isActive: true, isFeatured: false, isContactOnly: false, sortOrder: 15 },
      randomUUID(),
    ),
    /strictly increase with sort order/i,
  );

  // Creates valid mid-tier plan (50 units at sortOrder 15) with non-10x yearly price -> emits warning
  const created = await billing.createPlan(
    opCtx,
    { id: customId, name: 'Plus', description: 'Mid tier', unitLimit: 50, priceMonthly: 120000, priceYearly: 1350000, currency: 'UGX', isActive: true, isFeatured: true, isContactOnly: false, sortOrder: 15 },
    randomUUID(),
  );
  assert.equal(created.plan.id, customId);
  assert.equal(created.plan.isFeatured, true);
  assert.equal(created.warnings.length, 1);
  assert.match(created.warnings[0], /10x monthly/i);

  // Setting Growth as featured clears featured on customId
  const feat = await billing.updatePlan(opCtx, 'growth', { isFeatured: true }, randomUUID());
  assert.equal(feat.plan.isFeatured, true);
  assert.equal(feat.plans.find((p) => p.id === customId).isFeatured, false);

  // Reorder putting Growth (70) before Plus (50) is rejected
  const allIds = feat.plans.map((p) => p.id);
  const badOrder = [...allIds];
  const iPlus = badOrder.indexOf(customId);
  const iGrowth = badOrder.indexOf('growth');
  [badOrder[iPlus], badOrder[iGrowth]] = [badOrder[iGrowth], badOrder[iPlus]];
  await assert.rejects(billing.reorderPlans(opCtx, { orderedIds: badOrder }, randomUUID()), /strictly increase/i);

  // Deleting customId with 0 subscribers succeeds
  const del = await billing.deletePlan(opCtx, customId, randomUUID());
  assert.equal(del.deleted, customId);
  assert.equal(del.plans.some((p) => p.id === customId), false);
});

mariaTest('Lowering a plan unit limit checks affected subscribers, requires confirmation, and blocks deleting subscribed plans', async () => {
  const suffix = randomUUID().slice(0, 8);
  const res = await accounts.signup(
    { name: `StageC Acc ${suffix}`, email: `sc-${suffix}@stagec.invalid`, phone: '+256700999888', planId: 'starter', billingInterval: 'monthly', password: 'ValidPassword123!' },
    `sc-signup-${suffix}`,
    '127.0.0.1',
    randomUUID(),
  );
  const accId = res.accountId;
  createdAccounts.push(accId);
  const mem = (await db.query('SELECT user_id FROM memberships WHERE account_id=$1', [accId])).rows[0];
  createdUsers.push(mem.user_id);

  // Add a building and 25 active units
  const bId = randomUUID();
  await db.tx(async (tx) => {
    await tx.query("INSERT INTO protected_resources(account_id,id,parent_kind,display_name,access_class) VALUES($1,$2,'property','B1','staff')", [accId, bId]);
    await tx.query("SET @app_property_timezone='Africa/Kampala', @app_property_local_date=CURRENT_DATE");
    await tx.query("INSERT INTO properties(id,account_id,name,property_type,address_line1,city,country_code,currency,timezone,state) VALUES($1,$2,'B1','apartment_building','P1','Kampala','UG','UGX','Africa/Kampala','draft')", [bId, accId]);
    for (let i = 0; i < 25; i++) {
      await tx.query("INSERT INTO units(id,account_id,property_id,name,base_rent,default_deposit,currency,state) VALUES($1,$2,$3,$4,100000,100000,'UGX','active')", [randomUUID(), accId, bId, `U-${i}`]);
    }
  }, accId);

  // Cannot delete Starter while it has subscribers
  await assert.rejects(
    billing.deletePlan(opCtx, 'starter', randomUUID()),
    (e) => e.status === 409 && e.code === 'PLAN_HAS_SUBSCRIBERS',
  );

  // Preview affected accounts when lowering Starter from 30 -> 20
  const affected = await billing.affectedAccountsForLimit(opCtx, 'starter', 20);
  assert.ok(affected.affectedCount >= 1);
  assert.ok(affected.affectedAccounts.some((a) => a.accountId === accId && a.activeUnits === 25));

  // Lowering without confirmLowerLimit is rejected with 409 LIMIT_REDUCTION_CONFIRMATION_REQUIRED
  await assert.rejects(
    billing.updatePlan(opCtx, 'starter', { unitLimit: 20 }, randomUUID()),
    (e) => e.status === 409 && e.code === 'LIMIT_REDUCTION_CONFIRMATION_REQUIRED',
  );

  // Lowering WITH confirmLowerLimit: true succeeds, then restore to 30
  const lowered = await billing.updatePlan(opCtx, 'starter', { unitLimit: 20, confirmLowerLimit: true }, randomUUID());
  assert.equal(lowered.plan.unitLimit, 20);
  await billing.updatePlan(opCtx, 'starter', { unitLimit: 30 }, randomUUID());

  // Subscriptions list includes this account with usage = 25
  const subs = await billing.listSubscriptions(opCtx);
  const found = subs.items.find((s) => s.accountId === accId);
  assert.ok(found);
  assert.equal(found.usage, 25);
  assert.equal(found.planId, 'starter');
});

mariaTest('Billing settings update and audit log filtering work with before/after values', async () => {
  const before = await billing.getSettings(opCtx);
  assert.equal(before.upgradeWarningThresholdPercent, 90);
  assert.equal(before.trialDays, 14);
  assert.equal(before.pastDueGraceDays, 7);

  const updated = await billing.updateSettings(
    opCtx,
    { upgradeWarningThresholdPercent: 85, trialDays: 21, pastDueGraceDays: 10 },
    randomUUID(),
  );
  assert.equal(updated.upgradeWarningThresholdPercent, 85);
  assert.equal(updated.trialDays, 21);
  assert.equal(updated.pastDueGraceDays, 10);

  const audit = await billing.listAuditLog(opCtx, { actor: 'manual', entity: 'billing_settings', limit: 20 });
  assert.ok(audit.items.some((r) => r.field === 'trialDays' && r.oldValue === 14 && r.newValue === 21));

  // Restore defaults
  await billing.updateSettings(opCtx, { upgradeWarningThresholdPercent: 90, trialDays: 14, pastDueGraceDays: 7 }, randomUUID());
});
