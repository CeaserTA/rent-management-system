const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mysql = require('mysql2/promise');
const { backfill } = require('../scripts/billing-backfill-mariadb.cjs');

// Requires a newly migrated, empty, disposable local database. Keeps the
// committed fixtures available for inspection without deleting existing data.
test('MariaDB billing backfill previews, preserves dates, audits overrides and safely replays', async () => {
  const url = new URL(process.env.STAGE_A_FIXTURE_URL);
  assert.equal(url.hostname, '127.0.0.1');
  assert.match(url.pathname, /^\/rental_stagea_fixture_[0-9]+$/);
  const c = await mysql.createConnection({ uri: url.href, dateStrings: true, timezone: 'Z' });
  try {
    const rows = async (sql, args = []) => (await c.query(sql, args))[0];
    const first = async (sql, args) => (await rows(sql, args))[0];
    assert.equal((await first('SELECT COUNT(*) n FROM landlord_accounts')).n, 0);
    const actor = randomUUID();
    await c.query("INSERT INTO users(id,normalized_login,password_hash,display_name) VALUES(?,'stage-a@example.invalid','fixture','Test fixture')", [actor]);
    async function fixture(units) {
      const id = randomUUID();
      const building = randomUUID();
      await c.query("INSERT INTO landlord_accounts(id,principal_user_id,name,default_currency,timezone) VALUES(?,?,'Test account','UGX','Africa/Kampala')", [id, actor]);
      await c.query("INSERT INTO protected_resources(account_id,id,parent_kind,display_name,access_class) VALUES(?,?,'property','Test building','staff')", [id, building]);
      await c.query("SET @app_property_timezone='Africa/Kampala', @app_property_local_date=CURRENT_DATE");
      await c.query(`INSERT INTO properties(id,account_id,name,property_type,address_line1,city,country_code,currency,timezone)
        VALUES(?,?,'Test building','other','Test address','Test city','UG','UGX','Africa/Kampala')`, [building, id]);
      // Plus one archived unit, which must never increase the override.
      const records = Array.from({ length: units + 1 }, (_, i) =>
        [id, building, String(i), 0, 0, 'UGX', i === units ? 'archived' : 'active']);
      await c.query('INSERT INTO units(account_id,property_id,name,base_rent,default_deposit,currency,state) VALUES ?', [records]);
      return id;
    }
    const existing = await fixture(31);
    const missing = await fixture(31);
    const trial = await fixture(0);
    await c.query(`INSERT INTO account_subscriptions(account_id,plan_id,access_kind,starts_at,ends_at)
      VALUES(?,'starter','active','2000-01-01','2000-02-01'),(?,'portfolio','trial','2020-01-01','2099-02-01')`, [existing,trial]);
    const preview = await backfill(c);
    assert.deepEqual(preview, { accounts: 3, existing: 2, newTrials: 1, overrides: 1, alreadyReviewed: 0, exceptions: 0,
      byPlan: { starter: 1, growth: 1, portfolio: 1 } });
    assert.equal((await first('SELECT COUNT(*) n FROM billing_audit_log')).n, 0);
    assert.equal((await first('SELECT COUNT(*) n FROM account_subscriptions')).n, 2);
    assert.deepEqual(await backfill(c, true), preview);
    const snapshot = () => rows('SELECT * FROM account_subscriptions ORDER BY account_id');
    const before = await snapshot();
    const old = before.find(s => s.account_id === existing);
    assert.equal(old.current_period_end, old.ends_at);
    assert.equal(old.status, 'past_due');
    assert.equal(old.unit_limit_override, 31);
    assert.equal(Number(old.price_at_signup), 90000);
    assert.equal(before.find(s => s.account_id === trial).status, 'trial');
    const newSub = before.find(s => s.account_id === missing);
    assert.equal(newSub.plan_id, 'growth');
    assert.equal(newSub.current_period_end, newSub.ends_at);
    assert.equal((await first('SELECT DATEDIFF(ends_at,starts_at) days FROM account_subscriptions WHERE account_id=?',[missing])).days,14);
    assert.ok(before.every(s => s.is_test_backfill && s.billing_interval === 'monthly' && s.snapshot_currency === 'UGX'));
    assert.equal((await first('SELECT COUNT(*) n FROM subscription_payment_references')).n,0);
    const audit = await rows('SELECT * FROM billing_audit_log ORDER BY id');
    assert.ok(audit.some(e => e.field === 'unit_limit_override' && e.entity_id === existing));
    assert.equal((await backfill(c,true)).alreadyReviewed, 3);
    assert.deepEqual(await snapshot(),before);
    assert.deepEqual(await rows('SELECT * FROM billing_audit_log ORDER BY id'),audit);
    await assert.rejects(c.query("UPDATE billing_audit_log SET field='changed'"),/immutable billing audit/);
    assert.equal((await first("SELECT COUNT(*) n FROM plans WHERE is_contact_only AND unit_limit IS NULL AND price_monthly IS NULL AND price_yearly IS NULL")).n,1);
    await fixture(0);
    await fixture(121);
    assert.equal((await backfill(c)).exceptions,1);
    await assert.rejects(backfill(c,true),/entire backfill rolled back/);
    assert.deepEqual(await snapshot(),before);
    assert.deepEqual(await rows('SELECT * FROM billing_audit_log ORDER BY id'),audit);
  } finally {
    await c.end();
  }
});
