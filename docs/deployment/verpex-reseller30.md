# Verpex Reseller 30 deployment plan

Status: runtime and deployment preparation in progress; no deployment has occurred.

## Intended URLs

- `rent.dsmpride.com`: static landing page export.
- `app.rent.dsmpride.com`: server-rendered landlord and administrator dashboard.
- `api.rent.dsmpride.com`: NestJS API.
- No staging domain is required by the owner.

The two application subdomains are proposed names, subject to cPanel DNS and TLS configuration. The dashboard and API currently run as separate workspace apps. The landing workspace is already configured for static export.

## cPanel layout

1. Use Node.js 24.22.3 for the dashboard and API applications. Keep each app root and its environment files outside `public_html`; only the exported landing assets belong in the landing subdomain's document root.
2. Create the MariaDB 10.6 database and a dedicated least-privilege database user in cPanel. Do not import the PostgreSQL migration history as if it were MySQL-compatible. The independent migration runner accepts `MARIADB_MIGRATION_URL` (or a private `.env.mariadb.migration` file) and verifies server version, migration checksums and interrupted migration state. The MariaDB migration path now extends through `0016`; local 10.6.28 migrations and integration checks pass, while the latest changes still need CI confirmation.
3. Configure each Node app through Setup Node.js App / Passenger with `apps/web/app.js` and `apps/api/app.js` as startup files. These entrypoints use the Passenger-provided `PORT` (the API falls back to its local port when no Passenger port exists). Use Passenger's `tmp/restart.txt` restart mechanism after deployment, as described in [cPanel's Node.js application guide](https://docs.cpanel.net/knowledge-base/web-services/how-to-install-a-node.js-application/).
4. Configure HTTPS and exact production origins for all three hostnames before enabling secure session cookies.
5. Keep uploaded identity and lease files in an absolute private directory under the cPanel home directory and outside `public_html`. Verpex has no application-visible scanner verdict; the API supports explicitly labeled `unscanned` uploads if the business owner accepts the malware risk.

## Remaining application validation before installation

- The API runtime selects MariaDB for `mysql://` database URLs while preserving PostgreSQL support. MariaDB production configuration requires `BACKGROUND_JOBS=database-cron` so Passenger does not depend on Redis or persistent workers.
- MariaDB property and ownership guards no longer depend on server timezone tables. The API supplies its validated property-local date within the transaction and database triggers fail closed if that context is missing or mismatched.
- The one-shot `apps/api` cron entrypoint processes at most 10 outbox events per invocation and attempts queued recovery/invitation delivery. Configure and verify the cPanel schedule and overlap prevention.
- Production configuration requires SMTP delivery, secure cookies, HTTPS, a protected tenant identity key, and private storage. Verpex can use a restricted home-directory storage path; S3 is optional.
- Confirm cPanel SMTP host/port/TLS/sender/rate limits and API/dashboard Passenger startup and restart behavior.
- Production starts with an empty MariaDB database. The user confirmed on 2 December 2026 that the PostgreSQL database contains only sample data and should not be migrated. Do not copy local/synthetic records into production.

## CI and deployment

The Foundation checks workflow includes an opt-in deployment job for pushes to main after both CI jobs pass. On commit `ca132aa`, MariaDB 10.6.28 migrations, smoke checks and integration tests pass; `local-contracts` still fails on the pre-existing `/cash` color-contrast E2E check, which remains frozen from edits.

### Prepared cPanel deployment & rollback path (pending SSH/provider confirmation)

Once cPanel SSH access, hostnames, TLS, and SMTP are confirmed:

1. **Pre-release database backup**: Run `mysqldump --single-transaction --routines --triggers` against the production MariaDB database into a private backup directory outside `public_html` before applying any migration. Because MariaDB DDL auto-commits, schema rollback requires restoring this dump.
2. **Release staging**: Upload the built workspace artifact (`apps/api/dist`, `apps/web/.next`, `apps/landing/out`, production `node_modules`) into a timestamped release directory outside `public_html` (e.g., `~/releases/<sha>`).
3. **Database migration**: Run `npm run db:migrate:mariadb --workspace @rental/api` using `MARIADB_MIGRATION_URL` (private `.env.mariadb.migration`). The runner verifies MariaDB 10.6.x, acquires a `GET_LOCK` migration lock, validates checksums, and stops on any interrupted migration.
4. **Atomic switch & Passenger restart**: Repoint the `~/current` symlink to `~/releases/<sha>`, sync `apps/landing/out` to the `rent.dsmpride.com` document root, and `touch tmp/restart.txt` in both the API and dashboard Passenger roots.
5. **Bounded cPanel cron**: Configure a once-per-minute cPanel cron job with `flock -n ~/tmp/rental-cron.lock` invoking `node ~/current/apps/api/dist/src/cron.js` with `BACKGROUND_JOBS=database-cron` in its private environment.
6. **Rollback**: Repoint `~/current` to the previous release directory, `touch tmp/restart.txt` for API and dashboard, restore the previous static landing directory, and—if a schema migration was applied—restore the pre-release `mysqldump` snapshot.

Store deployment credentials as GitHub Actions secrets; never put them in this repository.

The dashboard startup file uses Next.js' documented custom-server interface to let Passenger launch it. Next.js documents that a custom server may remove some framework optimizations; this startup choice should be confirmed with a live cPanel smoke test before production release. [Next.js custom server guide](https://nextjs.org/docs/app/guides/custom-server)

## Provider capabilities confirmed and remaining release checks

The provider confirmed: SSH access can be enabled, GitHub Actions can deploy by SSH, `/bin/flock` is installed, cPanel cron can run every minute, SMTP is available on TLS ports 465/587 with a 100/hour account limit, `mysqldump` supports routines/triggers, and subdomains can receive AutoSSL certificates. Passenger account limits are 2 GB RAM, 1 CPU core, 30 entry processes, and 100 total processes. These are provider statements, not yet live-account deployment verification.

1. **Unscanned private uploads**: Verpex has no synchronous scan verdict. `FILE_SCAN_MODE=unscanned` explicitly accepts private files on MariaDB, but they remain labeled unscanned and therefore carry malware risk. The business owner must accept this before enabling uploads in production.
2. **Account setup**: Create the MariaDB database/user, SSH deployment key, SMTP credentials, subdomains and TLS certificates; configure Passenger and the once-per-minute locked cron job.
3. **Live operational checks**: Verify actual Passenger startup/restart, SMTP delivery/rate behavior, database backup/restore, DNS/TLS, and cPanel resource limits on the account.
4. **CI and release**: Push the latest backend changes and require MariaDB 10.6.28 migration/integration CI to pass. The existing frontend E2E contrast failure remains outside the frozen backend hosting scope.

## Release gates

- MariaDB 10.6 schema install, migration and restore verification pass.
- Account isolation, authority, immutable financial history, idempotency and concurrency checks pass against MariaDB.
- Cron processing is bounded, retry-safe and verified without Redis or a persistent worker.
- Private file access is verified; production explicitly chooses either a real scanner verdict or owner-accepted `unscanned` mode.
- SMTP, DNS/TLS, resource limits, SSH deployment, backups/restore, rollback and owner UAT are verified.
- The confirmed fresh-start data disposition is honored; sample data is not copied into production.

Until these gates pass, do not expose the application as a production system.

## Enable the production workflow

After migrations, create the first platform administrator once from a private cPanel terminal with the deployment Node environment active. The command creates a new login and refuses existing email addresses or earlier administrator grant history. Keep this manual step outside recurring deployments.

```bash
(
  set -e
  source "$HOME/rental/shared/deploy.env"
  read -rp 'Administrator email: ' ADMIN_EMAIL
  read -rsp 'New administrator password (12–128 characters): ' ADMIN_INITIAL_PASSWORD
  echo
  export ADMIN_EMAIL ADMIN_INITIAL_PASSWORD
  node "$HOME/rental/current/apps/api/scripts/first-mariadb-admin.cjs"
)
```

Create ~/rental/releases and ~/rental/shared outside public_html. Restrict shared to mode 700. In shared/deploy.env activate the cPanel Node 24 environment and export MARIADB_MIGRATION_URL and VERPEX_DATABASE. In shared/backup.cnf put mysqldump client credentials for the same host and schema under [client]. Set both files to mode 600. Configure the runtime secrets separately in Passenger and the cron environment.

Use ~/rental/current/apps/api and ~/rental/current/apps/web for the two Passenger roots. Set the landing document root to ~/public_html/rental-live, a managed symlink. For the first deployment arrange these stable paths and the Passenger registrations in cPanel before checking public readiness. The workflow creates the release targets. Confirm that the host permits these document-root and app-root symlinks.

Set repository variable VERPEX_DEPLOY_ENABLED to true when the account is configured. In the production GitHub environment set variables VERPEX_SSH_HOST, VERPEX_SSH_USER and optionally VERPEX_SSH_PORT. Add secrets VERPEX_SSH_KEY and VERPEX_KNOWN_HOSTS using a dedicated deployment key and a host key verified through Verpex. Merge the reviewed hosting changes to main to trigger deployment. The job creates a private database dump, installs production dependencies, migrates, switches the two links, restarts Passenger and checks the public endpoints. A failed post-switch check requires operator inspection. To roll back, point both links at their previous releases and restart Passenger. Restore the database only after accounting for writes since the backup.
