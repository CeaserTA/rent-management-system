-- Run the whole file in the existing Verpex rental database before Stage A.
-- Outputs only counts and plan/status categories. No IDs, names, contacts,
-- documents, payment references, free text or per-account records.
START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY;

SELECT
  (SELECT COUNT(*) FROM schema_migrations WHERE state='applied') AS applied_migrations,
  (SELECT COUNT(*) FROM schema_migrations WHERE state<>'applied') AS interrupted_migrations,
  (SELECT COUNT(*) FROM schema_migrations WHERE name='0017_timezone_context_collation.sql' AND state='applied') AS has_0017,
  (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()
    AND table_name IN ('plans','billing_settings','billing_audit_log','subscription_payment_references','contact_enquiries')) AS stage_a_tables;

SELECT
  (SELECT COUNT(*) FROM users) AS users_total,
  (SELECT COUNT(DISTINCT user_id) FROM platform_operator_grants WHERE state='active') AS current_operators,
  (SELECT COUNT(*) FROM landlord_accounts) AS accounts_total,
  (SELECT COUNT(*) FROM account_subscriptions) AS subscriptions_total,
  (SELECT COUNT(*) FROM public_signup_requests) AS public_signups,
  (SELECT COUNT(*) FROM properties) AS buildings,
  (SELECT COUNT(*) FROM units WHERE state='active') AS active_units,
  (SELECT COUNT(*) FROM units WHERE state='archived') AS archived_units,
  (SELECT COUNT(*) FROM tenants) AS tenants_total,
  (SELECT COUNT(*) FROM tenant_identity_documents) AS identity_documents,
  (SELECT COUNT(*) FROM leases) AS leases_total,
  (SELECT COUNT(*) FROM rent_invoices) AS rent_invoices,
  (SELECT COUNT(*) FROM payments) AS rent_payments,
  (SELECT COUNT(*) FROM receipts) AS receipts_total,
  (SELECT COUNT(*) FROM deposit_entries) AS deposit_entries,
  (SELECT COUNT(*) FROM property_expenses) AS expenses,
  (SELECT COUNT(*) FROM files) AS files_total,
  (SELECT COUNT(*) FROM support_messages) AS support_messages;

-- Cohort counts allow the reviewer to calculate the smallest fitting plan,
-- overrides, missing-plan exceptions, and preserved/expired trial periods
-- against the proposed seed before any new table exists on the host.
WITH unit_counts AS (
  SELECT account_id,COUNT(*) AS active_units FROM units WHERE state='active' GROUP BY account_id
), cohorts AS (
  SELECT COALESCE(s.plan_id,'unassigned') AS old_plan,
    CASE WHEN s.account_id IS NULL THEN 'missing'
         WHEN s.ends_at<=UTC_TIMESTAMP(6) THEN 'past_due'
         ELSE s.access_kind END AS proposed_status,
    COALESCE(u.active_units,0) AS active_units
  FROM landlord_accounts a
  LEFT JOIN account_subscriptions s ON s.account_id=a.id
  LEFT JOIN unit_counts u ON u.account_id=a.id
)
SELECT old_plan,proposed_status,active_units,COUNT(*) AS account_count
FROM cohorts GROUP BY old_plan,proposed_status,active_units ORDER BY old_plan,proposed_status,active_units;

ROLLBACK;
