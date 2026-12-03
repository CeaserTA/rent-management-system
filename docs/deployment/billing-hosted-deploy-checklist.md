# Hosted Deploy Checklist — Unit-Based Billing & Contact Enquiries (Stages A–E)

Do **not** push or merge `feat/unit-based-billing` to `main` until all local verification passes and you are ready to run the hosted steps below in order.

---

## 1. Pre-Deploy Read-Only Hosted Inventory

Connect to the hosted Verpex MariaDB 10.6 database (`wwwdsmpr_rental`) in read-only mode and stream [billing-stage-a-hosted-inventory.sql](billing-stage-a-hosted-inventory.sql):

```powershell
Get-Content -Raw "docs/deployment/billing-stage-a-hosted-inventory.sql" | ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -i "$HOME\.ssh\verpex_deploy_key" -p 22 wwwdsmpr@192.250.234.71 'mysql --defaults-extra-file="$HOME/rental/shared/backup.cnf" --table wwwdsmpr_rental'
```

Verify:
- `applied_migrations = 17`, `interrupted_migrations = 0`, `has_0017 = 1`, `stage_a_tables = 0`.
- Confirm all nonzero accounts/records match expected test data (or review customer impact if real accounts exist).

---

## 2. Private Pre-Migration Backup & Disposable Restore Verification

1. Export a consistent backup privately outside `public_html` (`chmod 600`):
   ```bash
   umask 077
   STAMP=$(date -u +%Y%m%dT%H%M%SZ)
   FILE="$HOME/rental/backups/pre-stage-a-$STAMP.sql"
   mysqldump --defaults-extra-file="$HOME/rental/shared/backup.cnf" \
     --single-transaction --quick --hex-blob --routines --triggers --events \
     wwwdsmpr_rental > "$FILE"
   sha256sum "$FILE"
   ls -lh "$FILE"
   ```
2. Inspect the dump to verify it contains no `USE <other_db>;` or cross-database statements.
3. Restore into a **separate disposable MariaDB 10.6 database** (never `wwwdsmpr_rental`):
   - Verify `schema_migrations` count/names/checksums/states (`17` applied, `0` interrupted).
   - Verify table, view, trigger, routine, and event inventories plus aggregate row counts.

---

## 3. Merge, Deploy & Migration Order

1. Merge `feat/unit-based-billing` into `main` and push `origin main`.
2. GitHub Actions (`deploy-verpex`) will:
   - Create an automatic pre-release `mysqldump` in `~/rental/backups/`.
   - Install production dependencies.
   - Apply MariaDB migrations `0018_relational_plans.sql`, `0019_billing_history.sql`, `0020_contact_enquiries.sql`, and `0021_capacity_denial_counts.sql`.
   - Switch `~/rental/current` and `~/public_html/rental-live`, restart both Passenger apps, and verify all 3 HTTPS URLs.
3. Run the **backfill dry-run** on the hosted database (read-only), then apply the backfill once reviewed:
   - Keep existing subscription plans and end dates; assign 14-day Starter/Growth/Portfolio trials to unassigned accounts; set audited overrides for any over-limit accounts; mark `is_test_backfill = 1` on backfilled rows.
   - Re-run the backfill script once to confirm idempotency (`alreadyReviewed` equals total accounts, `0` new audit rows).

---

## 4. Post-Deploy Reconciliation Checks

Run read-only verification on `wwwdsmpr_rental`:
- `SELECT COUNT(*) FROM schema_migrations WHERE state='applied';` → `21` (`0` interrupted).
- `SELECT id, name, unit_limit, price_monthly, price_yearly, is_active, is_featured, is_contact_only, sort_order FROM plans ORDER BY sort_order;` → 4 plans (`starter`, `growth`, `portfolio`, `enterprise`).
- `SELECT COUNT(*) FROM landlord_accounts;` equals `SELECT COUNT(*) FROM account_subscriptions WHERE status IS NOT NULL AND current_period_end IS NOT NULL;` (0 unassigned or partial subscriptions).
- Live smoke tests:
  - `GET https://api.rent.dsmpride.com/api/v1/public/billing` returns the 4 DB-driven plans.
  - `https://rent.dsmpride.com/#pricing` shows the 4 pricing cards, featured badge (once set by admin), dark Enterprise card, and footer note.
  - `https://rent.dsmpride.com/#contact` submits a test enquiry and appears in Platform Admin → **Enquiries** with the `new` badge.
  - Platform Admin → **Billing & pricing** loads Plans & Preview, Settings, Subscriptions, and Audit Log cleanly.

---

## 5. Rollback Note

- Because MariaDB DDL auto-commits, rolling back `0018`–`0021` requires restoring the pre-migration backup from Step 2 (accounting for any writes made after the backup), repointing `~/rental/current` and `~/public_html/rental-live` to the previous release directories, and touching `tmp/restart.txt` on both Passenger apps.

---

## 6. Proposed Enquiry Retention & Spam Purge Policy

- **Spam enquiries (`status = 'spam'`):** Purge after **30 days** from `updated_at`.
- **Resolved enquiries (`status = 'resolved'`):** Retain for **24 months** from `resolved_at` for sales/audit reference, then archive or purge.
- **Rate-limit IP hashes (`request_ip_hash`):** Stored as keyed SHA-256 `BINARY(32)` only (raw IP is never stored); rows older than retention are removed on purge.
- **Rate limits enforced:** `5` submissions per IP per `15 minutes`, `15` per IP per `24 hours`, `64 KB` max JSON payload, honeypot field (`website`) silently dropped.

---

## 7. Post-Stage E Cleanup Inventory (Separate Follow-Up — Do Not Delete Now)

1. **Legacy JSON catalog retirement (forward migration after verifying zero old readers/writers):**
   - Move `expiry_mode` into `billing_settings`, remove `platform_pricing_catalog` join in `apps/api/src/plan-features.ts`, remove legacy `pricingCatalog()` / `savePricing()` in `apps/api/src/accounts.ts`, remove unused `requestFeatures()` in `apps/api/src/plan-features.ts`, and tighten `account_subscriptions` new columns to `NOT NULL`.
2. **Leftover PostgreSQL code cleanup:**
   - `apps/api/prisma/`, `apps/api/scripts/migrate.cjs`, `pg` pool in `apps/api/src/database.ts`, `tx.dialect` branches across `apps/api/src/*.ts`, and Postgres-only integration test files (`accounts.cjs`, `properties.cjs`, `tenants.cjs`, `leases.cjs`, `billing.cjs`, `payments.cjs`, `notifications.cjs`, `reports.cjs`, `public-access.cjs`, `support-tickets.cjs`, `integration.cjs`).
