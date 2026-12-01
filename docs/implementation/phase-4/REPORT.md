# Phase 4 — tenant identity and tenant portal

Status: **local software approved by the user**. See [the explicit approval and Phase 5 authorization](APPROVAL.md). The user instructed “implement phase 4”, authorizing LP-18–LP-20. Phase 2 approval is preserved; continuation from Phase 3 is recorded separately and does not invent an explicit acceptance. No Phase 5 work has started.

**11 phases total (0–10): 5 software phases delivered locally (0–4); 6 remain (5–10).** The frontend milestone is separate. Integrated live operational gates G1–G4 remain unpassed and deferred to Phase 10 under CR-003.

## Delivered

| Package | Working local behavior |
| --- | --- |
| LP-18 | Persistent, account-scoped tenant profiles with validated contacts/preferences; status/archive; search and complete pagination; national ID/passport revisions encrypted separately from ordinary contact records; explicit audited reveal and protected optional copies. |
| LP-19 | Verification result/date/actor and immutable history; principal-landlord exceptions with protected reason, explicit expiry or no expiry, and one-way revocation; activation gate enforced in HTTP and the database; intended-recipient portal invitation, consent, reissue and revocation. |
| LP-20 | A real authenticated tenant context with only its own profile and verification metadata; versioned contact/channel/language edits; isolated account switching and no permission to change name, identity, verification, role or financial fields. |

Landlords can manage their own tenants. Accountants/assistants need explicit account-wide or tenant-record permissions; contact management, sensitive evidence, verification and invitations are separate permissions. Co-owner access never implies tenant or protected-identity access. Revocation and current grants are checked against the database.

Identifiers and private verification/exception notes use a separate AES-256-GCM development key with account/tenant/document binding. An account-scoped keyed index detects normalized duplicate identifiers without exposing them in searches. Ordinary DTOs, audit records and idempotency results contain no raw identifier. Sensitive reveal is audited and uncached. Changing a tenant contact email invalidates pending invitations and leaves the existing login identity unchanged.

Two new checksummed migrations, 0007–0008, add seven tables with forced row-level security, typed references, immutable histories and execution-time exception expiry. Applied migrations 0001–0006 are unchanged. The expiry regression holds a database lock until an exception expires and proves delayed activation is rejected.

## Validation

**173 local automated cases passed, with no failures or skipped cases:** 20 backend unit/adapter, 24 foundation API, 18 account API, 21 property API, **27 tenant API**, 27 preview workflow, 17 preview browser and **19 connected browser** cases. Phase 4 adds 27 API and 6 connected browser cases.

Both TypeScript checks, NestJS build, Prisma generation and optimized Next.js build passed. The running web/API respond locally; readiness intentionally remains 503 while required providers are unavailable. Runtime checks found 21 tenant/portal API operations across 17 paths, eight applied migrations and forced RLS on all 13 property/tenant domain tables.

A native PostgreSQL dump was restored into a separate local database. All 26 checked table counts matched, 55 clean private objects matched their checksums, and 24 restored encrypted identifiers decrypted with the current development key. This demonstrates local restore consistency with an available key; independent key recovery, offsite/encrypted backups and staging recovery remain untested. A missing read permission on the new verification sequence was found during this check, corrected, and the restore passed on rerun.

All 53 recorded approved-source/archive hash checks passed. See [validation](validation.json), [requirement coverage](requirements-coverage.csv), [API contract](API_CONTRACT.md) and [local review instructions](README.md). Reviewed screenshots show the [landlord workspace](tenants-desktop.png) and [mobile tenant portal](tenant-portal-mobile.png), using fictional data with identifiers hidden.

## Boundaries and remaining inputs

TEN-009 lease/invoice/payment history requires later phases; the portal describes its availability without fabricating balances or transaction history. TEN-011 is verified for retained profile/identity/access history; tenancy closure history remains cross-phase work. Optional date-of-birth/photo/employment/income fields remain deferred by approved R-10 policy.

Identity-copy clean/infected checks use an explicit scanner test double. Actual native-browser uploads stay quarantined because ClamAV is unavailable. Invitations use the ignored local development inbox; no real email was sent. Real SMTP/TLS, Redis/BullMQ, private S3/ClamAV, staging, key recovery/rotation/retention, remote CI/security/load checks and hosting remain unpassed final-phase checks. Docker was neither installed nor run.

There are no new product-policy decisions awaiting a response. Operational configuration inputs remain under R-09 and [the release register](../release/deferred-checks.json). Phase 4 local software was subsequently approved by the user; see the dated approval record. Next is **Phase 5: lease lifecycle and closure framework, LP-21–LP-24**, only after user continuation.
