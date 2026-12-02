# CR-011 — Verpex Reseller 30 deployment compatibility

**Authority:** The user selected the existing Verpex Reseller 30 account as the required host and authorized changing the database to MariaDB/MySQL if necessary. The user supplied these account details: MariaDB 10.6.28; cPanel cron jobs as frequently as once per minute with short-run limits; Node.js 24.22.3 apps managed by Phusion Passenger; private files may be stored outside `public_html`; Imunify360 scans files in real time. Persistent worker daemons and standalone Redis are unavailable on the plan.

## Decisions

- Keep the application and its public URLs on the user's Verpex account. Do not require a hosting-provider change or an external database/queue service.
- Use `rent.dsmpride.com` for the static landing page, `app.rent.dsmpride.com` for the dashboard, and `api.rent.dsmpride.com` for the API, subject to cPanel DNS/SSL confirmation. Do not require a staging domain.
- Retain the static-exported landing page and configure the dashboard and API as separate cPanel Node applications.
- Port the backend to MariaDB 10.6.28. Preserve the existing PostgreSQL migrations and implementation history unchanged; add an independently versioned MariaDB schema/migration path.
- Preserve account isolation, authority checks, financial invariants, append-only records, private identity handling, idempotency and transactional behavior. MariaDB does not provide PostgreSQL row-level security; equivalent account scoping must be explicit, tested and reviewed before deployment.
- Replace Redis/BullMQ and persistent worker processes with durable database-backed work and short, idempotent cron invocations. Avoid overlapping runs and retain retry/idempotency behavior.
- Store uploads privately outside the web root. Keep files quarantined until the application has a verifiable clean scan result; Imunify360 real-time server scanning alone is not evidence of a synchronous application verdict.
- Use the account's TLS SMTP service for recovery and invitation delivery if verified. Do not place credentials in the repository or chat.
- GitHub Actions should run checks on pull requests and automatically deploy successful pushes to the selected production branch after the cPanel SSH/deployment mechanism is confirmed. The user does not require a staging domain.

## Acceptance gates

1. Fresh MariaDB schema creation and migration checks pass on MariaDB 10.6.28; historical PostgreSQL migration files remain byte-for-byte unchanged.
2. API, dashboard and landing builds run under supported Node.js 24/cPanel process startup conventions.
3. Tenant/account isolation, operator authority, append-only histories, billing/payment invariants, retries and concurrent commands pass against MariaDB-specific integration tests.
4. Database-backed cron work is bounded, idempotent, restart-safe, and does not silently depend on a daemon.
5. Private upload authorization and quarantine/release behavior pass with the confirmed scanner interface. No file is released solely because host-wide real-time scanning is enabled.
6. SMTP, database backups/restores, cPanel resource limits, DNS/TLS, GitHub Actions deployment and rollback are verified before production use.
7. A production data disposition is recorded: an authorized transfer or a confirmed fresh start. Synthetic/local data is never copied as production data.

This change records the hosting target and implementation constraints. It does not assert that the application is deployed or that any release gate has passed.

## Implementation progress (2 December 2026)

- Added a shared SQL client interface and a mysql2 query adapter foundation. Unit coverage exercises numbered parameter conversion, simple PostgreSQL casts, `ANY(array)` binding, result normalization and failure cases. This is a mechanical subset only; it does not establish full MariaDB query compatibility.
- Added a separate MariaDB pool/transaction adapter behind the shared database interface. It is deliberately not selected by the API runtime because it does not provide row-level security; service queries still need an account-scope and constraint audit before it can be wired in.
- Added cPanel/Passenger startup files for the dashboard and API, and the API now honors the Passenger-provided `PORT`. These entrypoints have only been syntax/type checked locally; Passenger behavior is unverified on the user's cPanel account.
- Added a bounded one-shot cron processor for outbox, billing (when the native engine is selected), recovery, and account/tenant invitation delivery. `BACKGROUND_JOBS=database-cron` prevents Passenger API instances from starting the current background timers or requiring Redis. BullMQ remains the default mode.
- Added a separate MariaDB 10.6 migration runner with server-version validation, migration locking, ordered checksum verification, and a fail-closed empty-schema guard. It records `started` before DDL and refuses automatic re-execution after interruption. It now reports the failed migration and a bounded, credential-redacted database error for diagnosis.
- Ported the foundation and account schema into new MariaDB migrations `0001_foundation.sql` and `0002_accounts.sql`, retaining the core account/member/file/outbox relationships, constrained values, append-only history guards and principal-membership rules. Public signup now creates a draft account and activates it only after its principal membership is written, preserving the transaction's final visible state while satisfying the immediate MariaDB invariant. GitHub check annotations showed MariaDB 10.6 rejects expressions in the generated `resource_key` column. The generated column was removed; null-safe grant uniqueness is now enforced by serialized trigger checks on the membership row. This change is awaiting target-version validation and concurrency tests. RLS replacement and domain migrations remain required.
- A later target-version run exposed the same generated-column restriction on `pending_recipient`. That generated column is now replaced by a membership-row serialized trigger check, preserving one pending invitation per account recipient and allowing a new invitation after revocation. The MariaDB smoke test covers grant uniqueness and this invitation lifecycle. GitHub Actions run `46895794536` passed the MariaDB 10.6.28 migration and smoke job for migrations `0001`–`0003` on commit `b098f5c`.
- Added MariaDB migration `0004_invitation_transport.sql` for the delivery transport selector and claim index. It has not yet run against MariaDB 10.6.28.
- Added MariaDB migration `0003_properties_units_reservations.sql` for buildings/properties, units, ownership shares, reservations and occupancy blocks. It ports the later floor/parking capacity columns into the fresh-install schema and uses serialized trigger checks for date-range overlap in place of PostgreSQL exclusion constraints. The property-delete context uses a transaction-cleaned MariaDB session variable. The MariaDB 10.6.28 job failed again on commit `3194326`; because the earlier run also failed before `0003`, that earlier failure is not caused by this schema slice. Domain runtime queries remain PostgreSQL-specific.
- Hardened the migration journal to record `started` before DDL and stop rather than automatically replaying an interrupted migration. This avoids unsafe retries across MariaDB's auto-committing DDL behavior.
- Converted authentication's remaining Prisma reads to the existing SQL query layer and removed the Prisma adapter/client instance from API startup. Prisma generation tooling remains as a development dependency for the preserved PostgreSQL migration/model artifacts. PostgreSQL remains the active database driver and all production SQL/migrations remain PostgreSQL-specific.
- API unit tests: 44/44 passed after adding bounded, credential-redacted migration failure diagnostics and CI annotations. API type-check and build passed; dashboard and landing production builds passed in earlier local validation. These checks use local code and unit fixtures; no MariaDB domain integration, account-isolation regression, or Verpex deployment has been performed.
- The GitHub Actions MariaDB job passed for commit `b098f5c`, applying migrations `0001`–`0003` to MariaDB 10.6.28 and passing the adapter/grant/invitation smoke tests. Migration `0004` and the remaining domain schema are not covered by that pass. The separate remote local-contracts service-setup test failed on this and prior runs, while the same four safety tests pass locally. The development machine exposes MySQL 8.4, not MariaDB 10.6.28, so it is not treated as a substitute for target-server checks.

## Database-port inventory (2 December 2026)

A source scan found 10 advisory-lock calls, 8 PostgreSQL session account-context calls, 36 `ANY(...)` filters, 33 `RETURNING` clauses, 13 `ON CONFLICT` clauses, 32 `clock_timestamp()` calls, and one `SKIP LOCKED` clause across API source. These are textual occurrence counts, not unique query counts. The PostgreSQL migrations also install forced row-level-security policies (42 matching policy/RLS statements in the current migration history). This confirms that a placeholder adapter alone cannot make this API safe or operational on MariaDB. Each behavior needs an explicit MariaDB equivalent or reviewed application-level replacement, followed by tests against MariaDB 10.6.28.

Outstanding: remaining MariaDB domain migrations and dialect-specific query port, application-level account-scope audit in place of RLS, MariaDB service/financial integration tests, live scanner/SMTP confirmation, cPanel SSH/deployment method, and production data disposition.
