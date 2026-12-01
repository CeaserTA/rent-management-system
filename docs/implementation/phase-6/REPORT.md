# Phase 6 — billing and invoicing

Status: **local software complete for user review**. The user explicitly approved Phase 5 and authorized Phase 6; see [approval](../phase-5/APPROVAL.md). LP-25–LP-27 are delivered locally. Phase 6 acceptance remains pending and Phase 7 has not started.

**11 phases total (0–10): 7 software phases delivered locally (0–6); 4 remain (7–10).** Frontend delivery is separately tracked. Integrated live operational gates G1–G6 remain unpassed and deferred to the final release phase.

| Package | Delivered local behavior |
| --- | --- |
| LP-25 | Five-cycle exact-money calculator with original anchors, leap/short-month rules, half-open periods, due/grace, explicit proration, half-up currency rounding and seven-day issue lead. |
| LP-26 | Actual canonical invoice posting from committed effective lease terms; immutable calculation snapshot, source bindings, unique account invoice numbers, original itemized rent/extra/fee lines, permanent one-time after-grace fee assessment. |
| LP-27 | Connected landlord/staff/own-tenant invoices, independent status/date filters and complete pagination; controlled corrections and principal decisions; durable native scheduled/manual/catch-up processing and outbox integration contract. |

Activation posts eligible invoices immediately in the lease transaction. Future periods wait until seven days before their start; late activation catches up. Actual issue date is retained separately from scheduled issue date. Bounded work continues after 100 periods; account generation traverses 20 leases at a time. A 121-period backlog and more-than-20-lease traversal were tested. Indexed balance projections avoid repeatedly scanning unrelated adjustment history.

Fixed/percentage fees apply once after grace on unpaid rent, excluding extra charges/fees. A permanent assessment record survives fee waiver and zero rounding. Original amounts and calculation snapshots remain immutable. Corrections append approved signed adjustments; principal confirmations need a reason, while staff requests wait for a current principal decision. Stale source versions cannot be applied; they can be rejected.

Permissions are explicit at account/property/committed-lease scope. Tenant links restrict invoices to the actual tenant; internal requests/reasons stay private. Co-owner ownership/property access does not expose invoices. Revocation/current grants are checked before replay. Context changes discard delayed invoice responses.

Invoice document, payment and delinquency states are separate. Zero collectible after waiver is settled without claiming cash was received. **Actual payment allocations, cash receipts, credit/advance/deposit transactions and final financial move-out closure remain Phase 7.** The current allocation projection is explicitly zero; pure partial/overdue calculator scenarios do not establish integrated paid/part-paid behavior. Exported financial reports remain Phase 9.

Validation completed locally:

- **262 unique automated cases passed:** 20 base unit/adapter, 13 billing calculator, 24 foundation API, 18 account API, 21 property API, 27 tenant API, 30 lease API, 32 billing API, 27 preview workflow, 33 connected browser and 17 preview browser cases. No final-suite failures, skipped or flaky browser cases.
- Backend/frontend type checks, Prisma generation, API compilation and optimized Next.js build passed.
- Actual native API timer work completion observed with canonical invoice count unchanged; worker replacement and outbox duplicates/failure rollback tested locally. Real Redis/BullMQ delivery is deferred.
- Eleven checksummed applied migrations; 29 domain tables with forced row-level security. Earlier migrations 0001–0009 remain unchanged.
- Consistent local database restore verified **42 tables**, **73 clean private files** and **65 encrypted identity rows** using the available development key. Concurrent synthetic audit writes overlapped the dump; source business records were not modified by that probe. Independent key/offsite/staging recovery remains untested.
- 53 source/archive hashes unchanged. Exact current ignored credentials/identity key were checked against public text without disclosure. Selected desktop/mobile invoice accessibility checks passed; screenshots were visually reviewed. This is not full accessibility/security certification.

During validation, a large invoice backlog exposed an inefficient balance-view query; new migration 0011 adds indexes and per-invoice aggregation without editing applied migration 0010. Mobile accessibility checks found horizontally scrollable tables lacked keyboard focus; the shared table container now permits focus. Both cases pass in the final regression.

See [validation and evidence hashes](validation.json), [requirement-level coverage](requirements-coverage.csv), [work packages](work-packages.csv), [API contract](API_CONTRACT.md), [local review](README.md), [desktop screenshot](invoices-desktop.png) and [tenant mobile screenshot](invoices-tenant-mobile.png).

No production data/provider accounts, public signup, maintenance, online collection, Docker installation or deployment were introduced. Live SMTP/Redis/S3/ClamAV, staging, remote CI/security/load, independent key recovery, hosting and image packaging remain final-phase checks under [CR-003](../../changes/CR-003-software-before-hosting.md). Actual operational values stay under R-09.

Stop here for user review. [Phase 7 handoff](HANDOFF.md) records cash/funds/allocations/deposits/closure scope without starting it.
