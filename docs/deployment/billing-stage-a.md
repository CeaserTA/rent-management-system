# Billing Stage A on MariaDB 10.6

Migrations 0018–0020 expand the schema and seed the relational catalog. Applying
them does not backfill a landlord. The current API still uses the old catalog.
Do not deploy the migration files through the automatic Verpex release job
before the hosted inventory, test-data confirmation, backup restore and review.

## Local review

The development database is `rental_dev_mariadb`. From the repository root,
run the read-only preview after migration:

```powershell
node --env-file=apps/api/.env.mariadb.migration apps/api/scripts/billing-backfill-mariadb.cjs
```

Only the explicit `--apply-local-test-data` option writes. Keep it off for the
review. The script refuses remote targets. It preserves saved ends, classifies
elapsed periods as past due, records test prices with the monthly interval, and
audits any required capacity override. A new trial uses the settings row.
An unassigned account beyond all self-serve limits or a partially populated
subscription requires review. Apply rolls back the entire batch on an exception.
Future subscription reports must exclude `is_test_backfill=1`.

For the populated fixture test, point `STAGE_A_FIXTURE_URL` at a **freshly
migrated empty local** database named `rental_stagea_fixture_<digits>` on
127.0.0.1. Run `node --test apps/api/tests/mariadb-billing-stage-a.cjs`.
It commits synthetic records in that disposable database so replay can be tested.

## Hosted review and rollback

1. In phpMyAdmin, select the existing rental database. Run the complete
   [counts-only inventory](billing-stage-a-hosted-inventory.sql) in the SQL tab.
   Return the three results, including an empty cohort result. The expected
   baseline has migrations through 0017, zero interrupted migrations and zero
   Stage A tables. Investigate any different baseline before planning application.
2. Confirm any nonzero cohorts belong to known fixtures. Aggregates cannot
   establish whether a person is a real customer. Stop on unexpected activity.
3. Export a consistent SQL backup privately from the hosting panel including
   structure, data, views, triggers, routines and events. Record its SHA-256.
   Restore it into a separate disposable MariaDB database with the required
   privileges. Verify object inventories, applied migration names/checksums,
   legacy catalog content and table counts against the backup snapshot. A
   successful download or a checksum alone does not verify restoration.
4. Review the counts-based dry run and backup evidence before authorizing hosted
   writes. Recheck immediately before any later release, since writes continue.
5. Local rollback target is the verified pre-0018 backup. Restore to a new
   database, check it, then repoint the local app if rollback is requested.
   After any new writes, reconcile those writes before switching databases.
   Never rerun a partially applied DDL migration blindly.

## Follow-up boundaries

* Stage B includes an account-locked archive guard for active leases, future
  or pending leases that already commit the unit, and live reservations.
  Completed historical leases alone must allow archival. Include the blocking
  lease or reservation in the response and cover each case on MariaDB.
* Keep the legacy catalog during the transition. At the first cleanup release
  after Stage E, verify zero old readers/writers (including cron and public
  pricing), move and verify the expiry setting independently, reconcile every
  account to one complete subscription and verify the backup. Then request
  approval for a forward migration retiring the JSON catalog and tightening
  subscription fields. No old migration needs editing.
* PostgreSQL cleanup is separate after Stage E. In particular,
  `apps/api/tests/mariadb-integration.cjs` imports the shared legacy plan reader,
  `apps/api/tests/plan-contracts.cjs` asserts the former feature contract, and
  `apps/api/scripts/test.cjs` assembles shared SQL and entitlement test modules.
  Preserve the MariaDB coverage when replacing or separating these tests.
