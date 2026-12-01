# G1 gate checklist

> Current instruction: no Docker on this laptop; hosting/server work is deferred until final release. Earlier local-stack commands below are historical and inactive. See [CR-003](../../changes/CR-003-software-before-hosting.md).

**G1 incomplete.** A [portable local service setup](LIVE_SERVICES.md) is prepared. Its live acceptance result is NOT_RUN_BLOCKED (Docker/BullMQ absent); no provider or staging gate was marked passed. Local implementation and evidence can be reviewed; Phase 2 is not started. Source policies are final. The items below are operational/service evidence, not unresolved business policies.

| Work package | Delivered locally | Remaining before the integrated gate closes |
|---|---|---|
| LP-06 — monorepo/runtime/CI | NestJS/TypeScript API workspace, pinned dependency lock, Prisma generation, builds, unit checks, prepared CI workflow | Clean registry installation, dependency/security audit, compatible pinned BullMQ package and executed remote CI |
| LP-07 — database/queue/storage | Isolated PostgreSQL 18.6, actual migration, distinct role grants, RLS and composite account constraints; storage/queue/scanner adapters and prepared Compose/TLS setup | Actual Redis/BullMQ worker, private S3-compatible bucket and ClamAV services, their credentials/secret references and live failure checks; staging target |
| LP-08 — authentication | Real login, JWT/refresh rotation/reuse detection, context authorization, revocation, recovery token lifecycle, rate limiting and origin/CSRF checks | Configured SMTP recovery transport tested with an authorized synthetic recipient; later account/invitation workflows remain Phase 2/4 |
| LP-09 — audit/idempotency/outbox | Real atomic PostgreSQL command/audit/outbox writes, immutable audit, concurrent duplicate requests and once-only database consumer | Broker-backed retry/restart/crash tests; later financial commands must use this infrastructure and prove financial conservation in their phases |
| LP-10 — private files | Real local private storage/HTTP flows, immutable content, parent/account/sensitive access and quarantine tests | Live S3 conditional-write/version/access checks and live malware scanner clean/infected/outage checks; no real identity documents needed |
| LP-11 — connected shells | Real authorized account selection, current-session handling and tenant/staff file scopes; preview remains separate | Review connected shell and complete service-dependent upload/scan/download checks; business module integration follows its phases |
| LP-12 — verification/recovery/staging | Local automated checks and native database/private-object restore to a separate database | Staging environment, verified TLS/secrets/service access, actual staging migration/auth/file/queue/recovery evidence and recovery drill; no deployment performed here |

## Inputs needed

- A usable development/staging service environment, or the existing configuration location for Redis, private S3-compatible storage and ClamAV. Docker is absent on this machine.
- SMTP recovery host/sender and secret references plus an authorized synthetic test recipient. Optional rent emails remain deferred under R-10.
- Staging target, deployment access and the agreed release configuration for CFG-L01. No production deployment is implied.

Network access to the package registry is denied in the current sandbox; no automatic approval escalation is available. This is recorded as an environment limitation, not a passed install/audit. No customer or cloud account is assumed.

**Phase count: 11 total (0–10); Phase 0 complete; 10 integrated phases remain, including open Phase 1.** Frontend engineering is a separate completed milestone. Further backend phases require closing this gate and the user's continuation.
