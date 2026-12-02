# Verpex Reseller 30 deployment plan

Status: preparation only. This runbook reflects provider capabilities reported by the account owner; it does not claim the application has been ported, installed or deployed.

## Intended URLs

- `rent.dsmpride.com`: static landing page export.
- `app.rent.dsmpride.com`: server-rendered landlord and administrator dashboard.
- `api.rent.dsmpride.com`: NestJS API.
- No staging domain is required by the owner.

The two application subdomains are proposed names, subject to cPanel DNS and TLS configuration. The dashboard and API currently run as separate workspace apps. The landing workspace is already configured for static export.

## cPanel layout

1. Use Node.js 24.22.3 for the dashboard and API applications. Keep each app root and its environment files outside `public_html`; only the exported landing assets belong in the landing subdomain's document root.
2. Create the MariaDB 10.6 database and a dedicated least-privilege database user in cPanel. Do not import the PostgreSQL migration history as if it were MySQL-compatible. The independent migration runner accepts `MARIADB_MIGRATION_URL` (or a private `.env.mariadb.migration` file) and verifies the server version, migration checksums and interrupted migration state. Six MariaDB migration files currently cover foundation, accounts, buildings/units/ownership, tenant identities/portal links, and lease/move-out schema. GitHub's MariaDB 10.6.28 migration/smoke job passed through migration 0006. The full domain schema and API query port are incomplete; do not initialize production from this partial history.
3. Configure each Node app through Setup Node.js App / Passenger with `apps/web/app.js` and `apps/api/app.js` as startup files. These entrypoints use the Passenger-provided `PORT` (the API falls back to its local port when no Passenger port exists). Use Passenger's `tmp/restart.txt` restart mechanism after deployment, as described in [cPanel's Node.js application guide](https://docs.cpanel.net/knowledge-base/web-services/how-to-install-a-node.js-application/).
4. Configure HTTPS and exact production origins for all three hostnames before enabling secure session cookies.
5. Keep uploaded identity and lease files in a private directory outside the web root. Do not enable file release until an application-visible scanner can return a clean verdict; host-wide real-time scanning alone does not establish that verdict.

## Application work required before installation

- Port the API from PostgreSQL 18 to MariaDB 10.6.28 using a new, independently versioned schema and migration path. Preserve PostgreSQL migrations unchanged. This requires replacing PostgreSQL-only functions, triggers, advisory locks, row-level security, array parameters, casts, and `RETURNING` usage; a connection-string or query-placeholder change is not sufficient.
- The code currently includes a tested mechanical binding helper for numbered parameters, simple PostgreSQL casts and `= ANY(array)` filters, but the API database runtime still uses `pg` and accepts PostgreSQL URLs only. This helper does not translate PostgreSQL statements or establish MariaDB runtime compatibility.
- Re-establish tenant/account isolation in application-level SQL and validate cross-account reads and writes against MariaDB. MariaDB will not enforce the current PostgreSQL RLS policies.
- Replace Redis/BullMQ worker assumptions with bounded, idempotent database-backed jobs invoked by cPanel cron. Keep invocations short and prevent overlapping runs.
- A one-shot `apps/api` cron entrypoint now processes at most 10 outbox events per invocation and attempts queued recovery/invitation delivery; `BILLING_ENGINE=native` also runs its existing bounded billing poll. Set `BACKGROUND_JOBS=database-cron` to keep Passenger API instances from starting background intervals or requiring Redis; the separate `npm run cron` invocation consumes the work. It still uses PostgreSQL's `claim_outbox` function today, so it is not usable against MariaDB until that schema/query is ported and verified.
- Adapt local private file storage to production-safe paths and permissions only after the scanner/verdict requirement is resolved. The current production configuration requires S3.
- Confirm cPanel SMTP host, port, TLS mode, sender identity and rate limits for recovery and invitations.
- Adapt the API and dashboard process startup to Passenger's assigned port and restart lifecycle.
- Production starts with an empty MariaDB database. The user confirmed on 2 December 2026 that the PostgreSQL database contains only sample data and should not be migrated. Do not copy local/synthetic records into production.

## CI and deployment

The current GitHub Actions workflow runs validation/build checks, including the landing app. It does not deploy. The API package includes a one-shot `cron` script for a once-per-minute cPanel schedule after build, but it currently expects the PostgreSQL runtime. Add an automatic production deploy only after SSH/Terminal availability and the account's supported deployment method are confirmed. Store deployment credentials as GitHub Actions secrets; never put them in this repository. The release workflow must deploy the API, dashboard and static landing output, apply only reviewed MariaDB migrations, restart Passenger apps and retain a documented rollback path.

The dashboard startup file uses Next.js' documented custom-server interface to let Passenger launch it. Next.js documents that a custom server may remove some framework optimizations; this startup choice should be confirmed with a live cPanel smoke test before production release. [Next.js custom server guide](https://nextjs.org/docs/app/guides/custom-server)

## Release gates

- MariaDB 10.6 schema install, migration and restore verification pass.
- Account isolation, authority, immutable financial history, idempotency and concurrency checks pass against MariaDB.
- Cron processing is bounded, retry-safe and verified without Redis or a persistent worker.
- Private file access and clean-scan release are verified with the actual cPanel scanner interface.
- SMTP, DNS/TLS, resource limits, SSH deployment, backups/restore, rollback and owner UAT are verified.
- The confirmed fresh-start data disposition is honored; sample data is not copied into production.

Until these gates pass, the PostgreSQL application should not be pointed at the Verpex MariaDB service or exposed as a production system.
