# Phase 5 — lease lifecycle and closure framework

Status: **local software explicitly approved by the user**; see [Phase 5 approval](APPROVAL.md). Historical validation below records the original delivery checks. The user explicitly approved Phase 4 and authorized Phase 5; see [the approval record](../phase-4/APPROVAL.md). LP-21–LP-24 are delivered locally. Phase 6 continuation is now separately recorded in the [current report](../phase-6/REPORT.md).

**11 phases total (0–10): 6 software phases delivered locally (0–5); 5 remain (6–10).** The frontend milestone is separately tracked. Integrated live operational gates G1–G5 remain unpassed and deferred to the final release phase.

## Delivered

| Package | Working local behavior |
| --- | --- |
| LP-21 | Actual account-scoped one-tenant/unit leases, immutable draft revisions, explicit cycle/due/grace/fee/proration/advance settings, five-cycle schedule previews, complete pagination and expiry filtering. The own tenant portal reads committed lease terms/history. |
| LP-22 | Current identity/exception recheck after account locking; active property/unit/tenant and effective ownership checks; explicit same-tenant reservation conversion; atomic occupancy/expected deposit/history/audit; concurrent conflict protection and physical occupancy retained after contractual expiry. |
| LP-23 | Private clean lease documents, explicit staff/own-tenant attachment permissions and current-context download tickets; prospective canonical-boundary amendments; adjacent linked renewals preserving the predecessor and prohibiting duplicate committed successors. |
| LP-24 | Initial/current contractual deposit expectation, operational notice/actual-vacating/inspection/keys/notes and versioned review checklist. Six financial checks remain blocked; no premature termination, refund or false vacancy is allowed. |

The landlord has authority in their own account; optional staff need explicit lease read/manage/activate/documents/move-out grants, either account-wide or scoped to an actual property/lease. Selecting a tenant for a new draft also needs tenant access. Co-owner percentages/property access do not grant sensitive lease access. The actual tenant context reads only its own committed leases and attached clean documents, without abandoned draft terms or internal reasons.

Draft editing appends saved versions. Activated anchor, cycle, binding and contractual dates remain stable; prospective amendments apply at increasing future canonical billing boundaries. A finite lease can have an adjacent same-tenant/unit renewal. Expected deposits remain contractual: no cash or deposit carryover is fabricated. Invoice posting is Phase 6; actual deposit transactions and financial closure are LP-31/LP-32 in Phase 7.

One new checksummed migration, 0009, adds seven forced-RLS tables and extends reservation blocks to typed lease/reservation sources. Deferred guards require matching terms, occupancy and expected deposit records. Original migrations 0001–0008 and the approved source documents/archives are unchanged.

## Validation

**210 local automated cases passed, with no failures, skipped cases or retries in the final suites:** 20 backend unit/adapter, 24 foundation API, 18 account API, 21 property API, 27 tenant API, **30 lease API**, 27 fictional preview workflow, 17 preview browser and **26 connected browser** cases. Phase 5 adds 30 API and 7 connected browser cases. Repeated visual captures are the same cases and are not counted twice.

Checks cover actual PostgreSQL/HTTP authorization/RLS, stale versions/idempotency, current-document replacement, exception expiry while activation waits on a lock, concurrent unit activation, explicit reservation conversion, anchored calendar/leap/short-month previews, exact half-up rounding, immutable history, own-tenant isolation, lease document/ticket boundaries, linked renewal/amendment and blocked financial closure.

Both TypeScript checks, NestJS build, Prisma generation and optimized Next.js build passed. Runtime inspection found 16 lease operations across 12 paths, nine applied migrations and forced RLS on all 20 property/tenant/lease domain tables. Web/API liveness respond; readiness remains 503 while required live providers are absent.

A native dump restored into a separate local database with all **33 checked table counts** matching the exported source snapshot, **66 clean private-object checksums** matching, and **47 restored protected identifiers** decrypting with the current available development key. An initial comparison overlapped a test write and exposed inconsistent verifier counts; the verifier now shares an exported read-only snapshot with pg_dump, using its [documented snapshot option](https://www.postgresql.org/docs/18/app-pgdump.html). A controlled rerun passed during 123 synthetic audit writes, including 7 observed while pg_dump was active. The backup procedure does not modify source business records. Independent key recovery, offsite/encrypted backup and staging recovery remain untested.

All 53 recorded source/archive hash checks passed. The exact current development credential/key-value scan found no values in public text. See [validation](validation.json), [requirement coverage](requirements-coverage.csv), [work packages](work-packages.csv), [API contract](API_CONTRACT.md) and [local review instructions](README.md). Reviewed [desktop](lease-desktop.png) and [mobile own-lease](lease-portal-mobile.png) captures use fictional data and focus on the lease workspace.

## Limits and remaining inputs

The approved plan explicitly defers final charge/credit/advance/deposit/debt review, financial authorization and actual move-out completion to Phase 7. The operational checklist does not mark these passed. Held/outstanding deposit values are null until the ledger exists. Invoice/payment portions of tenant history remain later phases.

Clean/infected document checks use an explicit scanner double. Actual browser uploads remain quarantined without ClamAV, show the outage, remain visible and offer a retry. No live scanning/storage acceptance is claimed. Invitation tests use the ignored development inbox and send no emails.

Docker was neither installed nor run. Hosting, Redis/BullMQ, SMTP/TLS, S3/ClamAV, staging, independent key recovery/retention/rotation, image packaging, remote CI/security/load and production release remain unpassed [final-phase checks](../release/deferred-checks.json). No new product-policy decisions are pending; actual runtime/service/portfolio values remain phase-gated inputs under R-09.

Phase 5 awaits user review. Next is **Phase 6 — billing and invoicing, LP-25–LP-27**, only after the user continues.
