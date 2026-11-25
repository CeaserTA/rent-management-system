# Property Management System — End-to-End Implementation Plan

**Version:** 1.1  
**Document ID:** PMS-E2E-001  
**Status:** APPROVED  
**Date:** 20 November 2026  
**Approved by:** User, explicit instruction in this conversation  
**Approval date:** 20 November 2026  
**Change:** CR-001 — shared landlord platform, optional staff, sole and joint ownership.

## Document control

The user explicitly approved this revised document on 20 November 2026. The user has now accepted R-01–R-10 as final policies; finalization was recorded on 21 November 2026. R-09 explicitly defers actual deployment values until their phase gates. Confirmed requirements, final accepted policies, retained rental rules and remaining operational configuration values are identified separately. No application implementation, passed acceptance test or specialist signature is asserted.

Current package: [PRD 1.2](Property_Management_System_PRD_v1.2.md), [FRS 1.2](Property_Management_System_FRS_v1.2.md), [Architecture 1.1](01_Technical_Architecture_Document_v1.1.md), [Database 1.1](02_Database_Design_Document_v1.1.md), [Phases 1.1](03_Implementation_Phases_v1.1.md), [End-to-End Plan 1.1](04_End_to_End_Implementation_Plan_v1.1.md). [CR-001](../docs/changes/CR-001-landlord-operating-model.md) records the explicit user choices. Prior PRD/FRS 1.1 and technical/planning 1.0 remain unchanged as historical sources.

Historical files are preserved in [Old_Versions](../Old_Versions/README.md). [The policy decision chart](../docs/changes/POLICY_DECISIONS.md) records all ten final policies accepted by the user, with deployment-value deferral distinguished from undecided policy.

## 1. Execution and traceability

Phase count: **11 total (0–10)**; Phase 0 is the completed baseline/readiness stage, followed by 10 development/delivery phases (1–10). Final R-01–R-10 policies are accepted; Phase 1 can begin from the finalized handoff after this report. Later actual service, hosting, SMS, lease and retention values remain operational inputs at their phase gates.

Execute the revised phases one at a time and stop after each report. LP-01–LP-44 are new revision package IDs; old WP-01–WP-51 remain historical and are not relabelled as completed new work. Current requirement-change and implementation registers account for every legacy ID, all retired agency behavior and new ACC/SHR rows. A linked requirement’s existence is not implementation evidence.

Each package requires a responsible engineer, accepted policy inputs, versioned API/schema/UI contract, synthetic acceptance fixture, denial/failure/retry scenario, actual evidence and reviewer decision. Role owners below are planning responsibility, not assigned people or an asserted capacity. Exact schedule and effort must be refined; no inherited 32-week promise is made.

## 2. Work breakdown and prerequisites

| Phase | Package | Work | Responsible role | Depends on | Evidence |
| --- | --- | --- | --- | --- | --- |
| 0 | LP-01 | Record CR-001 and preserve historical baseline | PO / TL | Source documents / user choices | User choices, version manifest and requirement change register. |
| 0 | LP-02 | Revise PRD and FRS | PO / TL | LP-01 | Sole/joint ownership, accounts, roles and retained rental rules; R-01–R-10 visible. |
| 0 | LP-03 | Revise architecture and database design | TL | LP-02 | API/UI/tests and account-safe schema with agency modules removed. |
| 0 | LP-04 | Revise delivery plans and requirement backlog | TL / QA | LP-02;LP-03 | All active requirements mapped to packages and tests; old IDs explicitly retired. |
| 0 | LP-05 | Refresh fixtures, prototypes and readiness validation | FE / QA | LP-04 | Sole and joint examples; independent-account previews; no agency fee/remittance; review report. |
| 1 | LP-06 | Monorepo, compatible dependencies and CI | TL / DO | LP-03 | Exact runtime/lockfile/image manifest and reproducible checks/build. |
| 1 | LP-07 | Database, queue, storage and environment baseline | BE / DO | LP-06 | Real PostgreSQL/Redis/S3 dev services, grants and migrations; staging target recorded. |
| 1 | LP-08 | Authentication and account-scoped session context | BE / QA | LP-07 | JWT/refresh rotation; active account membership checked on every protected operation. |
| 1 | LP-09 | Audit, idempotency and transactional outbox | BE / QA | LP-08 | Keys and consumers scoped per account; crash/retry with one financial effect. |
| 1 | LP-10 | Private file/quarantine interfaces and tests | BE / DO | LP-08 | Parent record and account checks, scan state, signed downloads, isolated test buckets. |
| 1 | LP-11 | Landlord/tenant shells and safe account switching | FE / BE | LP-08 | Clear account context; no stale cross-account cache or role UI leakage. |
| 1 | LP-12 | Foundation verification, backup and staging evidence | TL / QA / DO | LP-09;LP-10;LP-11 | Build/migration/auth/file/outbox/account isolation and actual staging evidence or honest blocked gate. |
| 2 | LP-13 | Landlord account provisioning and principal profile | BE / FE | LP-12 | Accepted R-01 route, one authorized principal and isolated account context. |
| 2 | LP-14 | Optional staff invitations, permissions and revocation | BE / FE / QA | LP-13 | Accountant/assistant roles, correct invitations, revoked access denied next request. |
| 2 | LP-15 | Ownership party records and authority settings | BE / FE | LP-13 | Owner/co-owner profiles; staff permissions and R-02/R-04 decision records; no management agreements. |
| 3 | LP-16 | Account-scoped properties and units | BE / FE | LP-15 | Currency/timezone/defaults, unique unit names per property, filters and private data. |
| 3 | LP-17 | Sole/joint ownership activation and occupancy views | BE / FE / QA | LP-16 | One 100% or positive joint shares totaling 100%; historical intervals and account-safe reporting. |
| 4 | LP-18 | Tenant records and protected identity evidence | BE / FE | LP-10;LP-16 | Usable contacts, encrypted identity, restricted optional copies and verification history. |
| 4 | LP-19 | Identity exceptions and tenant invitations | BE / QA | LP-14;LP-18 | Landlord-authorized exception and account/tenant-linked portal access. |
| 4 | LP-20 | Tenant self-profile and responsive portal | FE / BE | LP-19 | Own contact allowlist; landlord account scope; no financial edits. |
| 5 | LP-21 | Lease draft/terms and schedule preview | BE / FE | LP-17;LP-19 | One tenant/unit/account/currency, date rules, explicit proration setting. |
| 5 | LP-22 | Activation, occupancy and overlap constraints | BE / QA | LP-21 | Identity gate, actual occupancy checks and concurrent range exclusion. |
| 5 | LP-23 | Private documents, amendments and linked renewals | BE / FE | LP-22 | Old terms immutable; authorized attachments; no overlap at continuation. |
| 5 | LP-24 | Move-out framework and expected deposit account | BE / FE | LP-22 | Notice/checklist, expected deposit; final closure deferred until LP-31/32. |
| 6 | LP-25 | Five-cycle billing calculator | BE / QA | LP-21 | Anchor/calendar/leap/short-month/proration examples and seven-day lead. |
| 6 | LP-26 | Invoice posting, line charges and one-time fees | BE / QA | LP-25;LP-09 | Canonical uniqueness, calculation snapshot, grace gate and permanent fee marker. |
| 6 | LP-27 | Invoice UI, corrections and scheduled runs | BE / FE | LP-26 | Account-safe filters, tenant views, controlled adjustments and idempotent catch-up. |
| 7 | LP-28 | Cash receipts, funds and allocations | BE / QA | LP-27 | Oldest-first partial/multi-invoice line allocations; no cross-account funds. |
| 7 | LP-29 | Cash wizard, receipt and credit automation | FE / BE | LP-28 | Retry key, authorized override, credit carryforward and no extra cash. |
| 7 | LP-30 | Designated future advance rent | BE / FE | LP-28 | Reservations and consumption stay separate from ordinary credit/deposit. |
| 7 | LP-31 | Refund/reversal/write-off and deposit ledger | BE / QA | LP-24;LP-28;LP-30 | Accepted R-02 policy; inverse history; held deposit bounds; paired renewal transfer. |
| 7 | LP-32 | Move-out financial closure and vacancy gate | BE / FE | LP-29;LP-30;LP-31 | Final charges/credit/advance/deposit reviewed, residual debt recorded, actual closure. |
| 7 | LP-33 | Disabled future payment adapter contract | BE / QA | LP-28 | Fake callback verification/uniqueness; live provider explicitly deferred. |
| 8 | LP-34 | SMS account credentials/sender and adapter | BE / DO / PO | LP-27;LP-29 | Chosen provider, test allowlist and callback verification; sender/credential scope resolved. |
| 8 | LP-35 | Reminder schedules, delivery attempts and retries | BE / FE / QA | LP-34;LP-09 | Account-scoped events, balance recheck, unknown outcome handling and controlled retry. |
| 9 | LP-36 | Property expense evidence and landlord authorization | BE / FE | LP-15;LP-17;LP-31 | Accepted R-04 route; expense categories and source evidence; no management-agreement prerequisite. |
| 9 | LP-37 | Rental source summaries and historical ownership shares | BE / QA | LP-28;LP-36 | Separate invoiced/received/allocated/deposit/advance values; no commission or remittance. |
| 9 | LP-38 | Monthly landlord and sole/joint share reports | BE / FE | LP-37 | 100% sole allocation, reconciled joint rounding and preserved source/share snapshots. |
| 9 | LP-39 | Complete dashboards, scoped exports and history | FE / BE | LP-20;LP-27;LP-32;LP-35;LP-38 | Account- and property-scoped totals; consistent dates/currency and authorized downloads. |
| 10 | LP-40 | Integrated regression, isolation and accessibility | QA / TL | LP-39 | All launch Must tests and cross-account staff/tenant/file/export/job checks; browser evidence. |
| 10 | LP-41 | Multi-account load, capacity and recovery validation | QA / DO | LP-40 | Measured workload/RPO/RTO, no noisy-account starvation and safe restored scope. |
| 10 | LP-42 | Conditional data import and opening control totals | BE / FIN | LP-38 | Actual source mapping per account or signed fresh state; no invented balances. |
| 10 | LP-43 | UAT, operational training and release decision | PO / OPS / QA | LP-40;LP-41;LP-42 | Observed UAT, configuration/decision completion and concrete go/no-go record. |
| 10 | LP-44 | Controlled deployment, rollback and hypercare handoff | DO / TL / OPS | LP-43 | Actual artifact and migration IDs, reconciliation, alerts, tested restore and support ownership. |

## 3. Implementation workflow per package

Read source requirement and change lineage → settle required R/config decision → review scope/permissions/state and typed API/DB contract → add safe migration and invariant tests → implement server service/failure paths → generate client and compose UI states → exercise real service integration → run relevant browser/scope/financial checks → stage matching immutable artifact → demonstrate and retain actual outcomes → update report and stop at phase gate.

Core invariant checklist: account and parent relationship always match; current membership/tenant scope checked; source money cannot be duplicated/overdrawn; ownership totals exact100 with history; deposits/credit/advance distinct; one invoice/fee/receipt result per logical operation; invalid/denied actions roll back; corrections preserve original history; callbacks/events cannot choose account arbitrarily; issued outputs and downloads obey current access. No actual production transfer, provider send or release is implied by plan approval.

## 4. Acceptance/UAT journeys

| Journey | Steps and observed expected outcome | Cases |
| --- | --- | --- |
| Independent accounts and staff | Create separate landlord contexts A/B using accepted provisioning; optional accountant/assistant joins A only; scoped access works and B IDs/files/totals denied; revoke next request. | AT-01/02/33/34/35/37 |
| Sole-owned property | Within A create owner party and arrangement [100%], unit, verified tenant and lease. Financial share result equals exact source; no mandatory second owner. | AT-03/04/05/36 |
| Joint-owned property | Create distinct60/40 parties in one operational account; activate effective arrangement; invalid90/110/negative/duplicates and overlap rejected; later changes preserve prior percentages. | AT-03/22/31 |
| Lease → invoice → cash | All five cycles/date/grace/one-time fee; invoice400,000+300,000; cash800,000 allocates700,000 and credit100,000. Next invoice250,000 uses credit, balance150,000. Retry once outcome. | AT-06–14/32 |
| Advance and deposit | Reserve900,000 for3future periods; do not sweep arrears. Separate deposit600,000, authorized deduction150,000, refund450,000 → held0; no rent income from deposit. | AT-13/17 |
| Expense and rental/share reporting | Authorized property expense500,000; allocated rent10,000,000 → named collected-less-expense measure9,500,000; sole100%=9,500,000; joint60/40=5,700,000+3,800,000. No commission or transfer event. | AT-20/21/26/31/36 |
| Controlled corrections | With accepted R-02/R-04 policy test authorized landlord route, staff cannot self-approve, stale target/amount and foreign account denied; inverse history and revised report explicit. | AT-16/23 |
| Renew / move out | Linked new lease, old terms retained, paired deposit transfer no cash. Actual vacating plus final credit/advance/deposit/debt/approval review gates vacancy. | AT-18/19 |
| SMS / asynchronous work | Authorized test recipients only, account-bound config/callback, retry/unknown reconciliation, no stale debt notice, worker crash/outbox recovery one business effect. | AT-24/32/38 |
| Production quality / recovery | Direct-ID/aggregate/file/export/queue isolation, responsive keyboard/browser review, multi-account/noisy-neighbor load, migration and database/object/key restore. | AT-25/27/28/29/33/37 |

Evidence record: requirement/test/version/fixture revision, source commit/image/schema/config IDs, environment, user/account/persona, operator/time, expected and actual result, sanitized screenshot/API/log reference, reconciliation controls, defect/retest and review decision. The Phase 0 expected fixtures are specifications only; no test is passed until the corresponding application behavior is observed. Live payment-provider acceptance stays deferred; fake adapter checks do not imply a production provider integration.

## 5. Data inventory and conditional migration

No production dataset has been supplied. If one arrives, preserve originals/hashes in a restricted intake; map every owner party/property/unit/tenant/lease/invoice/fund/deposit/expense to a specific landlord account before import. Do not treat repeated contacts or co-ownership as permission to merge independent portfolios. Stage/import batches are account-scoped and idempotent; quarantine missing account/currency/period/source/share/identity mapping.

| Control group | Required review |
| --- | --- |
| Accounts and identity | Correct principal, memberships/invitations/tenant links and property grants; no unknown accounts or arbitrary staff privileges. |
| Assets and ownership | One operational property account; sole100 or joint positive100; interval nonoverlap, valid coverage and unique units. |
| Lease and invoice | One tenant/unit/currency, no occupancy overlap, correct periods/terms/history and unique canonical billing. |
| Receipt/credit/advance/deposit | Source amount vs allocations/refunds/ordinary remainder/designated advance; deposit expected/received/deductions/refunds/held separately. |
| Expenses and reports | Authorized expenses vs declared source/date measures; historical sole/joint percentage and deterministic residual. No agency fees or payable balances imported as landlord rent. |

Rehearse with the exact importer/version planned for production; record duration and per-account/currency control totals and exceptions. The landlord/account-authorized financial reviewer signs opening state. No dataset means a documented fresh start, not fictitious historical receipts or automatically asserted zero liabilities. Retain mapping/source/version evidence; production cutover freezes old source updates and reruns only reviewed changes.

## 6. Go-live readiness and staged cutover

Required before release: all active initial Must outcomes demonstrated; no known financial/account/tenant/file leakage or unauthorized corrections; R-01–R-10 decisions/config values resolved where live; real hosting/staging and tested sender/storage/secrets; observed load/recovery/accessibility; migration/opening controls; named support and concrete authorized artifact/release window. New version document approval alone does not satisfy these controls.

| Sequence | Executor / action / evidence |
| --- | --- |
| 1. Decide | User/landlord, TL and Operations record go/no-go, exact artifact/schema/config, account/data cut-off and rollback authority. No silent approval. |
| 2. Freeze and capture | Pause source edits and financial writers as applicable; drain/pause workers/outbound messages; capture per-account/currency controls and last receipt/event cut-off. |
| 3. Back up | Verify encrypted database/object-version/config recovery plus separately controlled key availability; retain previous tested artifact. |
| 4. Migrate/import | Controlled one-time migration role job and accepted importer; validate account references/grants/constraints and reconcile counts/totals independently per account. |
| 5. Deploy with outbound paused | Start immutable web/API/worker versions; verify health, sessions, authorized membership and negative account/tenant reads; inspect representative private documents and balances. |
| 6. Resume in order | Outbox reconciliation → bounded billing catch-up → credit/advance processing → reviewed eligible notifications. Live collection callbacks remain disabled. |
| 7. Verify and open | Authorized nonmutating production smoke plus controlled legitimate operational record only if actually approved. Never create fictitious cash/transfer data to satisfy smoke tests. Record actual results, then open users and hypercare. |

## 7. Rollback and recovery

Before real writes, keep application/workers/outbound paused and roll back a compatible artifact or verified data snapshot as required. After real receipts exist, capture post-cutoff account/source evidence and prefer a compatible code rollback retaining valid money data. Destructive down-migrations or blind queue replay are not a recovery strategy. If restore is necessary, isolate DB/object/key recovery, reconcile every valid post-cutoff receipt/refund and account membership change, suppress outbound sends, rebuild idempotently and verify account boundaries before reopening.

SMS outage pauses affected deliveries, not accounting; an unknown send is investigated rather than blindly repeated. Any cross-account leak or fund mismatch suspends the affected operation, preserves evidence and blocks reopening until correction and retest. Measure actual recovery point/time against accepted targets, report gaps and retain backup/object/artifact IDs and reopening decision. Global recovery aggregates cannot hide one landlord’s shortfall offset by another’s excess.

## 8. Hypercare, reporting and completion

Daily at launch: receipt/fund/invoice/deposit/source/share reconciliation per account/currency, API/queue/outbox failures, provider unknowns, private-file incidents, membership changes and backup freshness. First monthly report: validate actual expense policy, source cut-off, historical shares and landlord report interpretation. Support duration/response commitments and actual people are configured rather than inherited from an imaginary agency team.

Handoff: current six-document baseline, source/version manifest, migration/OpenAPI artifacts, deployment/config secret references, private-file/identity procedures, correction examples, account isolation incident response, SMS callback/retry runbook, measured recovery, role-based guides, remaining issue owners and user acceptance. Finish a phase only with its executed evidence; report and stop before the next. This revision changes documents/readiness only and does not complete future engineering packages.

## 9. Final policies and change control

| ID | Topic | Status | Final accepted policy |
| --- | --- | --- | --- |
| R-01 | Account provisioning | FINAL — approved policy | A platform administrator creates independent landlord accounts initially. Each landlord invites their own accountant/assistant. Public landlord self-registration and subscription billing are excluded from launch. |
| R-02 | Landlord acting alone | FINAL — approved policy | The landlord may initiate and confirm their own refunds, reversals and debt write-offs with explicit confirmation, a reason and immutable audit. Accountant/assistant requests require landlord approval; staff cannot approve their own requests. Authority, account, target version and available funds are checked on execution. |
| R-03 | Joint ownership versus access | FINAL — approved policy | Co-owners are ownership-party records with effective percentages by default. Login access requires explicit invitation and property-scoped permissions; a percentage alone grants no access. No automatic cross-account sharing, shared-property synchronization or co-owner payouts are included. |
| R-04 | Expense authorization | FINAL — approved policy | Landlord-entered expenses are authorized when explicitly saved/confirmed. Accountant/assistant expenses require landlord approval. Delegated spending authority is inactive unless configured later with explicit limits; an absent limit is not unlimited authority. |
| R-05 | Billing detail | FINAL — approved policy | Weekly rent is due at period start (offset zero). Monthly/quarterly/semi-annual/annual cycles use the configured due day in the period-start month, clamped to month end. Default line allocation is rent, then other charges, then late fees. Actual-days proration is used only when explicitly selected in the lease; no silent universal proration default. |
| R-06 | Recognition and ownership changes | FINAL — approved policy | Attribute rent to the effective ownership arrangement on the later of cash receipt and invoice allocation date, interpreted in the property timezone. Authorized expenses use their effective expense date. Preserve source/share history and issued reports; corrections use linked new revisions rather than silent rewrites. |
| R-07 | Credit and renewal deposits | FINAL — approved policy | Ordinary credit stays within the same landlord account, tenant, property and currency. Designated advance remains bound to its future periods. Renewal deposit carryover uses a linked same-account/currency transfer with no new cash receipt; no automatic cross-property/account credit transfer. |
| R-08 | Rounding and currency | FINAL — approved policy | Follow configured currency precision, round each posted line half-up and allocate joint-share residuals deterministically using largest remainders and stable ownership-party ID tie-breaks. Shares must equal the posted source total; a sole owner receives exactly 100%. |
| R-09 | Performance, recovery and retention | FINAL — approved deferral | Actual hosting capacity, workload, response/recovery targets and retention durations are deployment inputs. Supply and validate them before their affected phase/release gates. No numeric SLA, credential, retention period or measured result is invented; these later inputs do not block completion of the Phase 0 policy baseline. |
| R-10 | Launch scope | FINAL — approved policy | Include secure password reset and PDF/CSV exports at launch. Defer optional MFA, extra tenant screening/profile fields, optional email messaging and lease-expiry SMS. Required rent SMS reminders/receipts, identity verification and lease-expiry visibility remain included. |

## Final policy adoption

R-01–R-10 were accepted by the user and finalized in Markdown on 21 November 2026. The original baseline approval date remains 20 November 2026. There are no unanswered product-policy choices in this set. Actual lease/portfolio values, hosting, credentials, service targets and retention periods remain operational inputs under final R-09, to be supplied and validated at their affected phase gates.

Launch scope is fixed: password reset and authorized PDF/CSV exports included; optional MFA, extended tenant screening/profile capture, optional email messaging and lease-expiry SMS deferred. Mandatory tenant identity verification, rent SMS reminders/receipts, private files and lease-expiry visibility remain included.

## Revision and review record

| Record | Status |
| --- | --- |
| Change authority | User explicitly confirmed multiple independent landlord accounts, optional accountant/assistant, jointly owned percentages and sole ownership. |
| This document revision | APPROVED by the user on 20 November 2026; no individual specialist signature asserted. |
| Final policy record | R-01–R-10 are accepted final policies; deployment values and application execution evidence remain separate. |
| Implementation | Phase 1 not started. Continue one phase at a time only after the baseline handoff. |
