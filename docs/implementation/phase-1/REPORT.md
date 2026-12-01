# Phase 1 — backend foundation delivery

Recorded: 21 November 2026. Authority: the user's instruction to begin backend implementation after the frontend-first milestone. Scope: **LP-06–LP-12** under the approved PRD/FRS 1.2 and technical/planning 1.1 package, CR-001 and final R-01–R-10 policies.

**Local foundation implemented and verified; integrated gate G1 remains incomplete.** The current continuation adds a portable service setup and hardened service adapters; [LIVE_SERVICES.md](LIVE_SERVICES.md) gives the exact setup and acceptance commands. This report stops before Phase 2. User review is pending; no new stakeholder approval, external service acceptance or deployment is asserted.

## Delivered

- A NestJS/TypeScript backend workspace with strict request allowlists, credentialed exact-origin CORS, request IDs, safe error envelopes, health checks and development OpenAPI routes. Source: [apps/api](../../../apps/api).
- An actual, isolated PostgreSQL 18.6 development cluster on loopback port 55437. A checksummed SQL migration creates identity, landlord contexts, grants, sessions/recovery, protected parent/file metadata, immutable audit, idempotency, outbox and consumer infrastructure. Runtime and worker roles have restricted grants; composite account keys and transaction-local RLS enforce foundation boundaries. Prisma was generated from this project's schema.
- Real login with salted scrypt, signed access JWTs, hashed rotated refresh tokens, reuse detection, session listing/revocation and current permission-version checks. Protected operations reject missing, foreign, revoked or stale account context. A platform provisioning grant does not imply portfolio access.
- Included recovery core under R-10: generic rate-limited requests, encrypted durable delivery records, hashed expiring single-use tokens and revocation of previous sessions. A local development mailbox and SMTP TLS adapter exist; live recovery email has not been verified.
- Atomic command/audit/outbox/idempotent-result writes, conflict checks and duplicate-consumer handling. The broker adapter and worker entry point are implemented, but BullMQ/Redis are unavailable in this environment.
- Private file upload intents, opaque expiring access tickets with fresh authorization, byte/signature/checksum validation, quarantine, clean-only links/downloads and immutable object writes. Local storage is real; S3 and ClamAV adapters need live acceptance. A missing scanner leaves files quarantined.
- Real browser sign-in, account switching, session handling and tenant/staff file scopes at [the connected workspace](http://127.0.0.1:3000/connected). Access JWTs stay in memory. Switching clears scoped data; concurrent restoration is coalesced. The original rental modules remain the separately completed sample-data frontend until their backend phases.
- A guarded synthetic seed, separate ignored API/migration/worker env files, local service scripts, a prepared CI workflow, setup/API/technical decision records and source-traced requirement/work-package overlays.
- A portable Redis/S3-compatible storage/ClamAV/Mailpit Compose bundle with random local credentials, a localhost TLS certificate and separate API/worker service overlays. The launcher resolves real immutable image digests before startup, preserves prior locks on failed pulls, binds ports only to loopback and retains data volumes on stop. Setup ran locally; Docker parsing, pulls and containers could not run because Docker is absent.
- Corrected queue URL database handling, current-connection readiness checks, bounded producer failures and concurrent initialization. Readiness probes run concurrently within a configured bound. ClamAV handles complete null-terminated replies without waiting for EOF, rejects malformed success-like responses and fails closed on closure/timeout. SMTP supports an explicit private CA while keeping certificate validation enabled.
- A real-service acceptance harness with no service mocks. Its actual current result is NOT_RUN_BLOCKED, zero provider cases passed, because BullMQ and the service environment are missing. It cannot turn prepared configuration into a live-service pass.

## Executed verification

| Check | Actual result | Evidence boundary |
|---|---|---|
| Backend unit/adapter checks | 20 passed | Crypto/configuration plus Redis doubles and loopback ClamAV, S3 SDK and SMTP STARTTLS protocol fixtures; no provider acceptance inferred |
| Backend integration checks | 24 passed | Actual NestJS HTTP, PostgreSQL, runtime/worker roles and private local files; scanner, queue and delivery are injected test doubles |
| Local service setup safety | 4 passed | Digest pinning, interrupted pulls, preserved secrets/native env and loopback-only configuration; Docker execution remains pending |
| Frontend workflow regression | 27 passed | Fictional local workflow adapter |
| Existing frontend browser suite | 17 passed | Preview workflows and selected accessibility scans; recovery form API explicitly stubbed |
| Browser against real backend | 3 passed | Real login/account switching/restoration, session revocation, restricted tenant parent and mobile accessibility |
| Backend build, frontend type check and production build | Passed | Actual local compiler/build execution |
| Prisma generation and migration | Passed | Own generated client; real migration/role grants applied and checksum checked |
| Local backup and restore | Passed | Native database dump restored into a separate database; private-object copy verified against 15 clean-file SHA-256 checksums |
| Runtime probe | Passed for expected current state | Web/API liveness 200, anonymous account access 401, development OpenAPI 200; readiness correctly 503 |
| Source/archive preservation | 53 hash checks passed | Six approved working source files, original client source and historical archives preserved |

**95 automated cases passed in total.** The current continuation ran 20 backend unit/adapter, 24 API/PostgreSQL, 4 setup-safety and 3 connected browser cases. The 27 workflow and 17 preview browser results are retained evidence for the unchanged frontend. These counts combine the six test rows above; source integrity/build/restore probes are recorded separately. They do not establish acceptance of entire source requirements or future financial operations.

The restore snapshot contained 7 synthetic users, 4 memberships, 36 files, 114 audit rows, 54 outbox events and 2 processed events. It was restored to a separate development database, with no changes to the source database. This proves that local snapshot and its private file copy only; encrypted offsite and staging recovery remain open.

An early outbox test applied its simulated acknowledgement failure to an older pending event; the test now targets its own event. Earlier concurrent Playwright runners collided in their trace directory and a cold development compilation exceeded one test timeout. The foundation suite now has its own artifact directory. Final browser suites ran sequentially and passed without retries. During this continuation, a cold development page load again exceeded 60 seconds; the warmed full connected suite was rerun. The S3 protocol fixture also initially treated SDK operation query strings as object keys; its corrected pathname handling passes. These fixture/development-startup issues are not hidden as provider successes.

[validation.json](validation.json) records counts, limitations and evidence hashes. [source-integrity.json](source-integrity.json) records unchanged baselines. [requirements-coverage.csv](requirements-coverage.csv) maps 31 relevant source IDs individually; [work-packages.csv](work-packages.csv) overlays LP-06–LP-12 without rewriting the Phase 0 baseline backlog. Original baseline status columns remain historical; the phase_1_status column is the current overlay. A [tenant mobile screenshot](screenshots/connected-tenant-mobile.png) shows the connected shell with synthetic data.

## Open G1 items

[GATES.md](GATES.md) records each package and required evidence. Remaining items are:

1. A clean network dependency install/security audit, a compatible exact BullMQ dependency in the lockfile and an executed remote CI run. Registry access was denied here; public package code already cached locally was used for the current build.
2. Actual Redis/BullMQ delivery, worker retry/restart and acknowledgement-loss verification.
3. A configured private S3-compatible service and ClamAV, with live conditional-write/access and clean/infected/outage tests.
4. Configured SMTP recovery delivery to an authorized synthetic recipient.
5. A staging target and actual staging TLS/secrets/migration/auth/file/queue/recovery/restore evidence.

The service doctor confirms Docker/Compose are absent, image digests are unresolved and all five selected service ports are free. The new real-service harness exited nonzero with NOT_RUN_BLOCKED. SMTP STARTTLS and S3/ClamAV protocol fixtures pass, but actual provider and staging acceptance remains open. A local capture mailbox test, when available, will still not prove delivery to an external recipient.

These are CFG-L01/service inputs and execution gates, not unresolved product policies. The accepted R-01–R-10 decisions remain final. No service credentials, cloud account, real customer data, delivery result or production deployment has been invented.

The initial local delivery report and evidence are preserved in [history/initial-local-delivery](history/initial-local-delivery).

## Phase boundary and count

The backend does not yet implement landlord provisioning/invitations, property ownership records, tenants, leases, invoices, cash posting, deposits, expenses, reports or rent messaging. Existing preview screens and synthetic foundation parents are not those backend workflows. [HANDOFF.md](HANDOFF.md) records the next-phase boundary.

**11 original implementation phases (0–10): 1 complete (Phase 0), 10 still open (Phases 1–10).** Phase 1 has substantial verified local delivery but remains open at G1; the frontend milestone is complete separately. Phase 2 has not started. Close the service/staging gate and receive the user's continuation before proceeding.

## User delivery correction � software before hosting

The user disallowed Docker on this laptop and instructed that hosting and server-dependent work be done last. Active local-service startup commands are disabled; the existing frontend/API/PostgreSQL development commands remain available. The earlier Compose implementation is preserved as an inactive historical option, not a local requirement.

See [CR-003](../../changes/CR-003-software-before-hosting.md) and the [deferred release checklist](../release/deferred-checks.json). No live check is marked passed. A clarification is pending because the latest user-supplied AGENTS.md still explicitly prohibits Phase 2 while G1 is open. No Phase 2 implementation has started.

Phase count remains **11 total; Phase 0 complete; 10 integrated phases remain** until that boundary is resolved.
