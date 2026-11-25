const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto');
process.loadEnvFile?.('.env.migration');
const { Pool } = require('pg');
(async () => {
  if (!process.env.MIGRATION_DATABASE_URL) throw new Error('MIGRATION_DATABASE_URL required');
  const pool = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  const c = await pool.connect();
  try {
    await c.query('SELECT pg_advisory_lock(674012348)');
    await c.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY,sha256 text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())',
    );
    for (const name of fs.readdirSync('prisma/migrations').sort()) {
      const p = path.join('prisma/migrations', name, 'migration.sql');
      if (!fs.existsSync(p)) continue;
      const sql = fs.readFileSync(p, 'utf8'),
        hash = crypto.createHash('sha256').update(sql).digest('hex'),
        existing = await c.query('SELECT sha256 FROM schema_migrations WHERE name=$1', [name]);
      if (existing.rowCount) {
        if (existing.rows[0].sha256 !== hash)
          throw new Error('Previously applied migration changed: ' + name);
        continue;
      }
      await c.query('BEGIN');
      try {
        await c.query(sql);
        await c.query('INSERT INTO schema_migrations(name,sha256) VALUES($1,$2)', [name, hash]);
        await c.query('COMMIT');
        console.log('Applied', name);
      } catch (e) {
        await c.query('ROLLBACK');
        throw e;
      }
    }
    const roles = (
      await c.query(
        "SELECT rolname FROM pg_roles WHERE rolname IN ('rental_api','rental_worker','rental_backup','rental_accounts')",
      )
    ).rows.map((x) => x.rolname);
    if (roles.includes('rental_api')) {
      await c.query('GRANT USAGE ON SCHEMA public TO rental_api');
      await c.query(
        'GRANT SELECT,INSERT,UPDATE ON users,session_families,refresh_sessions,recovery_tokens,recovery_deliveries,auth_rate_limits TO rental_api',
      );
      await c.query(
        'GRANT SELECT ON landlord_accounts,memberships,tenant_links,platform_operator_grants,currencies,membership_grants,protected_resources,account_policy_versions TO rental_api',
      );
      await c.query('GRANT UPDATE(version) ON landlord_accounts,protected_resources TO rental_api');
      await c.query('GRANT UPDATE(grant_version) ON memberships,tenant_links TO rental_api');
      await c.query(
        'GRANT SELECT,INSERT ON identity_audit_events,audit_events,idempotency_requests,outbox_events,document_links,file_tickets TO rental_api',
      );
      await c.query('GRANT SELECT,INSERT,UPDATE ON files TO rental_api');
    }
    if (roles.includes('rental_accounts')) {
      await c.query('GRANT USAGE ON SCHEMA public TO rental_accounts');
      await c.query(
        'GRANT SELECT ON users,session_families,platform_operator_grants,currencies,landlord_accounts,memberships,membership_grants,protected_resources,tenant_links,account_policy_versions TO rental_accounts',
      );
      await c.query(
        'GRANT INSERT ON users,landlord_accounts,memberships,membership_grants,account_policy_versions,identity_audit_events,audit_events,idempotency_requests,outbox_events,provisioning_requests TO rental_accounts',
      );
      await c.query(
        'GRANT UPDATE(password_hash,display_name,credential_state,auth_version) ON users TO rental_accounts',
      );
      await c.query(
        'GRANT UPDATE(name,state,default_currency,timezone,locale,version,landlord_party_id) ON landlord_accounts TO rental_accounts',
      );
      await c.query(
        'GRANT UPDATE(role_code,state,grant_version,revoked_at,ownership_party_id) ON memberships TO rental_accounts',
      );
      await c.query(
        'GRANT UPDATE(revoked_at,revoke_reason) ON session_families TO rental_accounts',
      );
      await c.query('GRANT UPDATE(version) ON protected_resources TO rental_accounts');
      await c.query('GRANT UPDATE(grant_version) ON tenant_links TO rental_accounts');
      await c.query(
        'GRANT SELECT,INSERT,UPDATE ON ownership_parties,account_invitations,invitation_deliveries TO rental_accounts',
      );
      await c.query(
        'GRANT SELECT ON audit_events,idempotency_requests,provisioning_requests TO rental_accounts',
      );
      await c.query('GRANT DELETE ON membership_grants TO rental_accounts');
      await c.query(
        'GRANT EXECUTE ON FUNCTION invitation_scope(text),claim_invitation_deliveries(integer,text) TO rental_accounts',
      );
    }
    if (roles.includes('rental_accounts'))
      await c.query(
        'REVOKE EXECUTE ON FUNCTION claim_invitation_deliveries(integer) FROM rental_accounts',
      );
    if (roles.includes('rental_api')) {
      await c.query(
        'GRANT SELECT,INSERT,UPDATE,DELETE ON properties,units,ownership_arrangements,unit_reservations,occupancy_blocks TO rental_api',
      );
      await c.query('GRANT SELECT,INSERT,UPDATE,DELETE ON ownership_shares TO rental_api');
      await c.query('GRANT SELECT ON ownership_parties TO rental_api');
      await c.query('GRANT INSERT ON protected_resources TO rental_api');
      await c.query('GRANT UPDATE(display_name,state) ON protected_resources TO rental_api');
      await c.query('GRANT UPDATE(version) ON ownership_parties TO rental_api');
    }
    if (roles.includes('rental_accounts')) {
      await c.query(
        'GRANT SELECT ON properties,ownership_arrangements,ownership_shares TO rental_accounts',
      );
    }
    if (roles.includes('rental_accounts')) {
      await c.query(
        'GRANT SELECT,INSERT,UPDATE ON tenants,identity_exceptions,tenant_portal_invitations,tenant_portal_deliveries TO rental_accounts',
      );
      await c.query(
        'GRANT SELECT,INSERT ON tenant_identity_documents,identity_verifications,tenant_identity_attachments TO rental_accounts',
      );
      await c.query('GRANT SELECT,INSERT ON tenant_links TO rental_accounts');
      await c.query('GRANT UPDATE(state,grant_version) ON tenant_links TO rental_accounts');
      await c.query('GRANT SELECT ON files,document_links TO rental_accounts');
      await c.query('GRANT UPDATE(version) ON files TO rental_accounts');
      await c.query('GRANT UPDATE(display_name,state) ON protected_resources TO rental_accounts');
      await c.query('GRANT INSERT ON protected_resources TO rental_accounts');
      await c.query(
        'GRANT USAGE ON SEQUENCE identity_verifications_sequence_seq TO rental_accounts',
      );
      await c.query(
        'GRANT EXECUTE ON FUNCTION tenant_identity_ready(uuid,uuid),tenant_invitation_scope(text),claim_tenant_deliveries(integer,text) TO rental_accounts',
      );
    }
    if (roles.includes('rental_api')) {
      await c.query(
        'GRANT SELECT ON tenants,tenant_identity_documents,identity_verifications,identity_exceptions TO rental_api',
      );
      await c.query('GRANT EXECUTE ON FUNCTION tenant_identity_ready(uuid,uuid) TO rental_api');
    }
    if (roles.includes('rental_api')) {
      await c.query('GRANT SELECT,INSERT,UPDATE ON leases,move_outs,move_out_checks TO rental_api');
      await c.query(
        'GRANT SELECT,INSERT,UPDATE ON deposit_accounts TO rental_api',
      );
      await c.query(
        'GRANT SELECT,INSERT ON lease_terms_versions,lease_events,lease_attachments TO rental_api',
      );
      await c.query('GRANT EXECUTE ON FUNCTION unit_occupancy(uuid,uuid,date) TO rental_api');
      await c.query('GRANT SELECT ON lease_attachments TO rental_api');
    }
    if (roles.includes('rental_accounts')) {
      await c.query(
        'GRANT SELECT ON leases,lease_terms_versions,deposit_accounts TO rental_accounts',
      );
      await c.query('GRANT SELECT ON units TO rental_accounts');
    }
    for (const role of ['rental_api', 'rental_worker'].filter((r) => roles.includes(r))) {
      await c.query('GRANT SELECT,INSERT,UPDATE ON billing_work,invoice_counters TO ' + role);
      await c.query(
        'GRANT SELECT,INSERT ON billing_periods,invoice_lines,late_fee_assessments,invoice_events TO ' +
          role,
      );
      if (role === 'rental_api') {
        await c.query('GRANT UPDATE ON invoice_lines TO rental_api');
      }
      await c.query('GRANT SELECT,INSERT ON rent_invoices TO ' + role);
      await c.query('GRANT UPDATE(version) ON rent_invoices TO ' + role);
      await c.query(
        'GRANT SELECT ON invoice_adjustments,invoice_correction_requests,invoice_balance_projection TO ' +
          role,
      );
      await c.query('GRANT EXECUTE ON FUNCTION claim_billing_work(integer,uuid) TO ' + role);
    }
    if (roles.includes('rental_api')) {
      await c.query('GRANT INSERT,UPDATE ON invoice_correction_requests TO rental_api');
      await c.query('GRANT INSERT ON invoice_adjustments TO rental_api');
      await c.query('GRANT UPDATE(document_state) ON rent_invoices TO rental_api');
    }
    if (roles.includes('rental_accounts'))
      await c.query('GRANT SELECT ON rent_invoices,billing_periods TO rental_accounts');
    if (roles.includes('rental_api')) {
      await c.query(
        'GRANT SELECT,INSERT,UPDATE ON payments,payment_counters,payment_funds,advance_period_reservations,payment_allocations,payment_refunds,financial_correction_requests,deposit_entries,receipts,provider_configs,provider_events TO rental_api',
      );
      await c.query(
        'GRANT SELECT,INSERT,UPDATE ON sms_configs,notifications,notification_attempts TO rental_api',
      );
      await c.query(
        'GRANT SELECT ON deposit_balance_projection,invoice_balance_projection TO rental_api',
      );
    }
    if (roles.includes('rental_accounts')) {
      await c.query(
        'GRANT SELECT ON payments,payment_funds,deposit_entries,receipts,deposit_balance_projection TO rental_accounts',
      );
      await c.query(
        'GRANT SELECT ON sms_configs,notifications,notification_attempts TO rental_accounts',
      );
    }
    if (roles.includes('rental_worker')) {
      await c.query(
        'GRANT SELECT ON payments,payment_funds,payment_allocations,advance_period_reservations,invoice_balance_projection TO rental_worker',
      );
      await c.query(
        'GRANT SELECT,INSERT,UPDATE ON sms_configs,notifications,notification_attempts TO rental_worker',
      );
    }
    if (roles.includes('rental_worker')) {
      await c.query(
        'GRANT SELECT ON leases,lease_terms_versions,properties,units,tenants,currencies TO rental_worker',
      );
      await c.query('GRANT UPDATE(version) ON landlord_accounts,leases TO rental_worker');
    }
    if (roles.includes('rental_worker')) {
      await c.query('GRANT USAGE ON SCHEMA public TO rental_worker');
      await c.query('GRANT SELECT ON outbox_events,files,landlord_accounts TO rental_worker');
      await c.query(
        'GRANT SELECT,INSERT ON processed_events,job_runs,audit_events TO rental_worker',
      );
      await c.query(
        'GRANT UPDATE(published_at,next_attempt_at,lease_owner,leased_until,attempt_count) ON outbox_events TO rental_worker',
      );
      await c.query('GRANT EXECUTE ON FUNCTION claim_outbox(integer,uuid) TO rental_worker');
    }
    if (roles.includes('rental_backup')) await c.query('ALTER ROLE rental_backup BYPASSRLS');
    if (roles.includes('rental_backup'))
      await c.query(
        'GRANT USAGE ON SCHEMA public TO rental_backup; GRANT SELECT ON ALL TABLES IN SCHEMA public TO rental_backup; GRANT SELECT ON SEQUENCE identity_verifications_sequence_seq TO rental_backup',
      );
    console.log('Migrations and least-privilege runtime grants ready');
  } finally {
    await c.query('SELECT pg_advisory_unlock(674012348)');
    c.release();
    await pool.end();
  }
})().catch((e) => {
  console.error('Migration failed:', e.code ?? e.message);
  process.exitCode = 1;
});
