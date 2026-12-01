# Buildings and tenant onboarding — local follow-up

Recorded 26 November 2026. Authority: the user's terminology, building-capacity and tenant-onboarding request, followed by an instruction to proceed with implementation. Scope and requirement conflicts are recorded in [CR-004](../../changes/CR-004-buildings-tenant-details.md); original source approvals are unchanged. Local delivery is ready for user review, not recorded as accepted.

## Delivered behavior

- Navigation, forms, filters, help, connected/preview workspaces and new export headings use Building/Buildings. Existing internal property IDs, routes, audit codes and saved report snapshots continue to identify the same records.
- Building creation/editing captures **Total floors** and **Total parking slots**. New forms require whole-number floors above zero and parking at or above zero. Capacities persist in PostgreSQL and appear in the building register and detail header. Unknown historical capacities remain “Not recorded.” Older API clients can omit the fields without erasing saved values.
- Tenant forms capture **NIN** and newly requested **TIN**, plus an **optional national ID copy**. TIN/NIN are currently optional under an announced implementation assumption; mandatory-field policy has not been confirmed by the user. Existing contact/preferred-channel validation remains applicable.
- The separate Identity tab, verification/exception drawers, verification status notices and new verifier-grant selection are removed from normal screens. Tenant and lease activation no longer require identity verification or an exception. Ownership, tenant eligibility, authority, terms, currency, overlap and financial move-out safeguards remain enforced.
- Identifiers are encrypted in immutable account-scoped revisions and revealed explicitly to authorized users with audit. Contact-only edits keep identifiers; identifiers do not appear in generic lists/details, financial exports or raw audit/idempotency records. Existing national ID identifiers and verification history are preserved. Historical compatibility APIs remain, without controlling activation.
- Optional copies may be selected during creation/editing or uploaded later from the profile. Tenant saving happens before file upload, with a clear saved-profile message if file processing fails. Existing private-file permissions, scan quarantine and clean-only downloads remain; the profile offers scan retry. Local ClamAV acceptance remains unpassed, so actual local uploads remain quarantined.

Forward migrations **0018** and **0019** add capacity fields, protected identifier revisions and updated guards/grants. Applied migrations 0001–0017 remain unchanged. Regression also exposed a physical-possession check omitted by migration 0012's lease-guard replacement; 0019 restores that original check so contractual expiry cannot release a still-occupied unit.

## Validation

Detailed observed results, case titles and evidence hashes are in [validation](buildings-tenants-validation.json), with [requirement-level coverage](buildings-tenants-coverage.csv) and [source integrity](buildings-tenants-source-integrity.json).

| Check | Result |
| --- | --- |
| Building API integration | 23 passed |
| Tenant API integration | 29 passed |
| Lease API integration | 30 passed |
| Frontend unit/domain cases | 30 passed |
| Connected browser cases | 46 unique cases passed across original runs and focused rechecks |
| Preview browser cases | 17 unique cases passed across original run and focused recheck |
| API compilation; frontend typecheck and production build | Passed |
| Approved source/archive hashes | 47 unique manifest entries unchanged |
| Runtime | Login and API liveness HTTP 200 on ports 3000 and 4000 |

Browser results are **not** a claim of one clean full-suite execution. Earlier executions found stale selectors for duplicate action buttons, capitalized statuses, the export menu and the renamed dashboard; a test string encoding error and dashboard loading wait were corrected. Those failed cases were subsequently re-executed successfully. One inadvertently broad connected rerun was interrupted after emitting its case output; passing observations and focused rechecks are individually recorded. Selected desktop/mobile accessibility checks passed, and tenant desktop/building mobile screenshots were visually reviewed. This is not production security or full accessibility certification.

## Phase accounting and remaining inputs

**11 original phases (0–10). This follow-up completes zero additional original phases or live gates.** The current LP-40 report records phases 0–9 software and Phase 10 LP-40 delivered locally; Phase 10 retains unpassed LP-41–LP-44 release work. Existing status fields also contain older conflicting counters: `completed_phases` lists 0–8, its count says 7, and `software_completed_phases` lists 0–6. This change records that discrepancy and preserves original completion/acceptance fields instead of inventing phase approval. Frontend milestone accounting remains separate.

Remaining product input: whether NIN and/or TIN must be mandatory. Optional national ID upload is explicitly requested. Existing runtime/provider, hosting, load, import/fresh-start, UAT and production gates remain unpassed under CR-003. No Docker, maintenance, public signup, online collection, external integration or deployment was added.

Local review: [login](http://127.0.0.1:3000/login). Stop here for user review; no next delivery phase is started by this follow-up.
