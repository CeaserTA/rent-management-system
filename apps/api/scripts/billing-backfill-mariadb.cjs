const mysql = require('mysql2/promise');

// Dry run is a database-enforced read-only snapshot. The only writable CLI
// mode in Stage A is explicitly restricted to named loopback test databases.
async function backfill(connection, apply = false) {
  const summary = { accounts: 0, existing: 0, newTrials: 0, overrides: 0, alreadyReviewed: 0, exceptions: 0, byPlan: {} };
  await connection.query("SET time_zone = '+00:00'");
  await connection.query(apply ? 'SET TRANSACTION ISOLATION LEVEL READ COMMITTED' : 'SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
  await connection.query(apply ? 'START TRANSACTION' : 'START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
  try {
    const [[settings]] = await connection.query(`SELECT UTC_TIMESTAMP(6) AS as_of,
      DATE_ADD(UTC_TIMESTAMP(6), INTERVAL trial_days DAY) AS trial_end FROM billing_settings WHERE singleton=1`);
    const [plans] = await connection.query('SELECT * FROM plans ORDER BY sort_order');
    const [accounts] = await connection.query('SELECT id FROM landlord_accounts ORDER BY id' + (apply ? ' FOR UPDATE' : ''));
    summary.accounts = accounts.length;
    for (const { id } of accounts) {
      const [[sub]] = await connection.query('SELECT * FROM account_subscriptions WHERE account_id=?' + (apply ? ' FOR UPDATE' : ''), [id]);
      if (sub && [sub.billing_interval, sub.price_at_signup, sub.snapshot_currency, sub.status, sub.current_period_end,
        sub.unit_limit_override].some(value => value !== null)) {
        if (sub.billing_interval && sub.price_at_signup !== null && sub.snapshot_currency && sub.status && sub.current_period_end) {
          summary.alreadyReviewed++;
        } else {
          summary.exceptions++;
        }
        continue;
      }
      const [[{ usage }]] = await connection.query("SELECT COUNT(*) AS `usage` FROM units WHERE account_id=? AND state='active'", [id]);
      const plan = sub ? plans.find(p => p.id === sub.plan_id) :
        plans.find(p => p.is_active && !p.is_contact_only && (p.unit_limit === null || usage <= p.unit_limit));
      if (!plan || plan.price_monthly === null) {
        summary.exceptions++;
        continue;
      }
      const override = plan.unit_limit !== null && usage > plan.unit_limit ? usage : null;
      const status = !sub ? 'trial' : sub.ends_at <= settings.as_of ? 'past_due' : sub.access_kind;
      const end = sub?.ends_at ?? settings.trial_end;
      if (sub) summary.existing++;
      else summary.newTrials++;
      if (override !== null) summary.overrides++;
      summary.byPlan[plan.id] = (summary.byPlan[plan.id] ?? 0) + 1;
      if (!apply) continue;
      if (!sub) {
        await connection.query(`INSERT INTO account_subscriptions(account_id,plan_id,access_kind,starts_at,ends_at)
          VALUES(?,?,'trial',?,?)`, [id, plan.id, settings.as_of, end]);
      }
      await connection.query(`UPDATE account_subscriptions SET billing_interval='monthly',price_at_signup=?,
        snapshot_currency=?,status=?,current_period_end=?,unit_limit_override=?,is_test_backfill=1 WHERE account_id=?`,
      [plan.price_monthly, plan.currency, status, end, override, id]);
      const changes = {
        billing_interval: 'monthly', price_at_signup: plan.price_monthly, snapshot_currency: plan.currency,
        status, current_period_end: end, is_test_backfill: true,
      };
      if (!sub) changes.plan_id = plan.id;
      if (override !== null) changes.unit_limit_override = override;
      for (const [field, value] of Object.entries(changes)) {
        await connection.query(`INSERT INTO billing_audit_log(actor,entity,entity_id,field,new_value,request_id)
          VALUES('migration','subscription',?,?,?,'stage-a-test-backfill-v1')`, [id, field, JSON.stringify(value)]);
      }
    }
    if (apply && summary.exceptions) throw new Error('Unresolved assignments or partial subscriptions; entire backfill rolled back.');
    if (apply) await connection.commit();
    else await connection.rollback();
    return summary;
  } catch (error) {
    await connection.rollback();
    throw error;
  }
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.length === 1 && args[0] === '--apply-local-test-data';
  if (args.length && !apply) throw new Error('Use no arguments for a dry run, or --apply-local-test-data.');
  const url = new URL(process.env.MARIADB_MIGRATION_URL);
  if (!['127.0.0.1', 'localhost'].includes(url.hostname) ||
      !/^\/(rental_dev_mariadb|rental_stagea_[a-z0-9_]+)$/.test(url.pathname)) throw new Error('Stage A CLI requires a local development or disposable Stage A database.');
  const connection = await mysql.createConnection({ uri: url.href, dateStrings: true, timezone: 'Z' });
  try {
    console.log(JSON.stringify({ mode: apply ? 'local test backfill' : 'dry run', ...await backfill(connection, apply) }, null, 2));
  } finally {
    await connection.end();
  }
}

module.exports = { backfill };
if (require.main === module) main().catch(error => { console.error(error.code || error.message); process.exitCode = 1; });
