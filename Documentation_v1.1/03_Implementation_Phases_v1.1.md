# Property Management System — Implementation Phases

**Version:** 1.1  
**Document ID:** PMS-PHS-001  
**Status:** APPROVED  
**Date:** 20 November 2026  
**Approved by:** User, explicit instruction in this conversation  
**Approval date:** 20 November 2026  
**Change:** CR-001 — shared landlord platform, optional staff, sole and joint ownership.

## Document control

The user explicitly approved this revised document on 20 November 2026. The user has now accepted R-01–R-10 as final policies; finalization was recorded on 21 November 2026. R-09 explicitly defers actual deployment values until their phase gates. Confirmed requirements, final accepted policies, retained rental rules and remaining operational configuration values are identified separately. No application implementation, passed acceptance test or specialist signature is asserted.

Current package: [PRD 1.2](Property_Management_System_PRD_v1.2.md), [FRS 1.2](Property_Management_System_FRS_v1.2.md), [Architecture 1.1](01_Technical_Architecture_Document_v1.1.md), [Database 1.1](02_Database_Design_Document_v1.1.md), [Phases 1.1](03_Implementation_Phases_v1.1.md), [End-to-End Plan 1.1](04_End_to_End_Implementation_Plan_v1.1.md). [CR-001](../docs/changes/CR-001-landlord-operating-model.md) records the explicit user choices. Prior PRD/FRS 1.1 and technical/planning 1.0 remain unchanged as historical sources.

Historical files are preserved in [Old_Versions](../Old_Versions/README.md). [The policy decision chart](../docs/changes/POLICY_DECISIONS.md) records all ten final policies accepted by the user, with deployment-value deferral distinguished from undecided policy.

## 1. Delivery boundaries

There are **11 implementation phases in total, numbered 0–10**. At final policy adoption, Phase 0 (requirements/readiness) is complete and **10 implementation/delivery phases remain (1–10)**. The next phase is Phase 1 — Technical foundation. No Phase 1 application work is asserted by this policy finalization.

Retain phases0–10 to preserve the user’s phased delivery convention. CR-001 revises their content: Phase 2 is landlord accounts/staff/ownership parties; Phase 9 is expense/rental/share reporting. Management agreements, agency commissions and remittance settlements are removed. Do not estimate by merely deleting a few old agency tasks: shared account isolation adds foundation, API, schema, UI and test work.

Work stops after each phase report and waits for the user’s continuation. This run revises the Phase 0 baseline only; Phase 1 is not started. The old 32-week/sixteen-sprint envelope and assumed team size are historical planning proposals. They are not repeated as a new commitment; re-estimate after the revised backlog, staffing and foundation compatibility are understood.

## 2. Phase map

| Phase | Focus | Work packages |
| --- | --- | --- |
| 0 | Requirements and baseline revision | LP-01–LP-05 |
| 1 | Technical foundation | LP-06–LP-12 |
| 2 | Landlord accounts, optional staff and ownership parties | LP-13–LP-15 |
| 3 | Properties, units and sole/joint ownership | LP-16–LP-17 |
| 4 | Tenant identity and tenant portal | LP-18–LP-20 |
| 5 | Lease lifecycle and closure framework | LP-21–LP-24 |
| 6 | Billing and invoices | LP-25–LP-27 |
| 7 | Cash, credit, advance, deposits and final move-out | LP-28–LP-33 |
| 8 | SMS notifications and reliable automation | LP-34–LP-35 |
| 9 | Expenses, rental reports and ownership-share summaries | LP-36–LP-39 |
| 10 | Integrated quality, import and production readiness | LP-40–LP-44 |

## 3. Detailed phase gates

### 3.1 Phase 0 — Requirements and baseline revision

| Item | Definition |
| --- | --- |
| Packages | LP-01–LP-05 |
| Entry | User choices and historical sources |
| Deliverables | Six revised specifications, complete old/new requirement dispositions, account/sole/joint scenarios, updated prototypes and readiness report. |
| Exit | G0: confirmed operating model; reviewable design and test lineage; all ten R policies are accepted; later configuration values retain affected-phase gates. No FRS/specialist approval or application test execution invented. |
| Required handoff | Changes and affected requirements; actual check results; missing inputs/limitations; gate decision; explicit stop before next phase. |

### 3.2 Phase 1 — Technical foundation

| Item | Definition |
| --- | --- |
| Packages | LP-06–LP-12 |
| Entry | G0 handoff and available runtime/infrastructure |
| Deliverables | Monorepo, compatible pinned stack, private development services, migrations, account-aware authentication/sessions, scope middleware, audit/idempotency/outbox, private file adapters and portal shells. |
| Exit | G1: reproducible builds and actual auth/revocation/account/file/outbox/migration/recovery checks; actual staging evidence or an explicit unresolved gate. No business modules slipped in. |
| Required handoff | Changes and affected requirements; actual check results; missing inputs/limitations; gate decision; explicit stop before next phase. |

### 3.3 Phase 2 — Landlord accounts, optional staff and ownership parties

| Item | Definition |
| --- | --- |
| Packages | LP-13–LP-15 |
| Entry | G1; R-01 provisioning route; reviewed grants |
| Deliverables | Account principal/profile/provisioning, optional accountant/assistant invitations, property-grant design, revoke flow and ownership-party profiles. Configure and enforce final R-02/R-04 rules without agency agreements. |
| Exit | G2: independent accounts and correct principal binding; invitation/role/revocation isolation; no staff access outside grant. Property percentage never acts as login grant. |
| Required handoff | Changes and affected requirements; actual check results; missing inputs/limitations; gate decision; explicit stop before next phase. |

### 3.4 Phase 3 — Properties, units and sole/joint ownership

| Item | Definition |
| --- | --- |
| Packages | LP-16–LP-17 |
| Entry | G2; property currency/timezone settings |
| Deliverables | Account-scoped assets/defaults/reservations and effective ownership editor. Same schema/flow supports one100% and positive distinct joint shares100%. |
| Exit | G3: rejects invalid total/party/account/overlap concurrently; sole and joint activation and occupancy views work; no silent currency rewrite. |
| Required handoff | Changes and affected requirements; actual check results; missing inputs/limitations; gate decision; explicit stop before next phase. |

### 3.5 Phase 4 — Tenant identity and tenant portal

| Item | Definition |
| --- | --- |
| Packages | LP-18–LP-20 |
| Entry | G1/G3; identity collection and access policy |
| Deliverables | Tenant profile/contact/status, encrypted identity, optional private copies, verification/exception and tenant invitation/self-profile. |
| Exit | G4: pending/rejected verification blocks ordinary activation; authorized exceptions recorded; tenant/contact/file scopes correct across landlords. |
| Required handoff | Changes and affected requirements; actual check results; missing inputs/limitations; gate decision; explicit stop before next phase. |

### 3.6 Phase 5 — Lease lifecycle and closure framework

| Item | Definition |
| --- | --- |
| Packages | LP-21–LP-24 |
| Entry | G3/G4; R-05 schedule and lease terms inputs |
| Deliverables | Draft/schedule/activation, no-overlap commitment, term versions, documents, linked renewal, expected deposit and move-out checklist. |
| Exit | G5: one tenant/unit/account/currency; overlap and identity controls pass; old terms preserved. Financial move-out completion explicitly continues at G7. |
| Required handoff | Changes and affected requirements; actual check results; missing inputs/limitations; gate decision; explicit stop before next phase. |

### 3.7 Phase 6 — Billing and invoices

| Item | Definition |
| --- | --- |
| Packages | LP-25–LP-27 |
| Entry | G5; accepted date/proration examples |
| Deliverables | Five cycles, seven-day lead/catch-up, clamping/grace/single late fee, immutable calculation lines, account-scoped invoice register/tenant views and correction requests. |
| Exit | G6: canonical invoice/fee once under retry/race; date/amount fixtures pass; incomplete terms blocked; partial+overdue dimensions work. |
| Required handoff | Changes and affected requirements; actual check results; missing inputs/limitations; gate decision; explicit stop before next phase. |

### 3.8 Phase 7 — Cash, credit, advance, deposits and final move-out

| Item | Definition |
| --- | --- |
| Packages | LP-28–LP-33 |
| Entry | G6; R-02 authorization policy; currency rules |
| Deliverables | Cash/receipt/original tagged funds, oldest allocations/credit/advance, approved immutable corrections, separate deposit entries/renewal transfer, final closure and future-payment fake adapter. |
| Exit | G7: received value reconciles, no overspend under races, scope boundaries hold; deposit not rent; vacancy only after closure. Live payment integration remains deferred. |
| Required handoff | Changes and affected requirements; actual check results; missing inputs/limitations; gate decision; explicit stop before next phase. |

### 3.9 Phase 8 — SMS notifications and reliable automation

| Item | Definition |
| --- | --- |
| Packages | LP-34–LP-35 |
| Entry | G6/G7; supplied provider/sender/test recipient settings |
| Deliverables | Account-safe SMS configuration/template/recipient binding, reminders and receipts, callback/attempt history, duplicate protection and failed/unknown outcome controls. |
| Exit | G8: selected-provider evidence, recipient and callback account isolation, no obsolete/duplicate debt events and durable retry recovery. |
| Required handoff | Changes and affected requirements; actual check results; missing inputs/limitations; gate decision; explicit stop before next phase. |

### 3.10 Phase 9 — Expenses, rental reports and ownership-share summaries

| Item | Definition |
| --- | --- |
| Packages | LP-36–LP-39 |
| Entry | G3/G7/G8; R-04/R-06/R-08 report/authorization decisions |
| Deliverables | Property expenses/evidence, landlord-account review, declared rental measures, monthly account/property and sole/joint share reports, histories, dashboards and selected exports. |
| Exit | G9: source/expense/share/currency reconciliation; sole100 equals source; joint shares total source; issued history preserved. No agency commission, client-owner payable or remittance action. |
| Required handoff | Changes and affected requirements; actual check results; missing inputs/limitations; gate decision; explicit stop before next phase. |

### 3.11 Phase 10 — Integrated quality, import and production readiness

| Item | Definition |
| --- | --- |
| Packages | LP-40–LP-44 |
| Entry | G0–G9; hosting, measured targets, accounts and operational inputs |
| Deliverables | Cross-account regression/security, accessibility, load/noisy-neighbor checks, import/opening state, restore/rollback, UAT/training, actual release and hypercare. |
| Exit | G10: active launch Must evidence complete, no known money/isolation/authorization failure, recovery proven, concrete user/Operations release decision and named support handoff. |
| Required handoff | Changes and affected requirements; actual check results; missing inputs/limitations; gate decision; explicit stop before next phase. |

## 4. Shared controls and dependencies

Account scope is a Phase 1 foundation, not an end-stage patch. Every subsequent phase implements composite account references and negative isolation tests. Audit/private documents/idempotency/outbox begin early and are exercised in every affected module. Property ownership is established before lease use; deposit/move-out framework at Phase 5 is not financially complete until Phase 7; report recognition at Phase 9 depends on actual immutable payment/expense sources.

Critical dependency chain: current reviewed baseline → scoped foundation → accounts/roles → properties/valid ownership and verified tenants → leases → billing → cash/deposit/closure → expense/share reporting → full production gates. SMS provider setup can proceed independently but cannot pass G8 with only a fake adapter. Optional launch scope is fixed by R-10; R-10 explicitly includes password reset/PDF/CSV and defers MFA, extra screening, email and expiry SMS; mandatory controls remain required.

## 5. Ready/done and role accountability

| Ready | Done |
| --- | --- |
| Requirement and CR origin identified; policy/config dependencies recorded | Observable UI/API/data behavior and negative scoped case implemented. |
| DTO/state/permissions/sensitive fields understood | Reviewed migration/API/client, audit/history and relevant constraint/concurrency tests. |
| Expected money/date values and synthetic fixtures available | Actual CI/staging output retained; all affected fund/source/share totals reconcile. |
| Responsible engineering role and reviewer available | User/landlord review record and operational handoff; no invented specialist approval. |

Role abbreviations describe responsibility, not confirmed staffing: PO=user/Product Owner; TL=Technical Lead; BE/FE=backend/frontend; QA=quality; DO=deployment/operations; FIN=landlord or optional accountant validating numeric examples; OPS=landlord/authorized operator. A solo landlord must not need a fictitious second employee merely because the previous plan had agency manager roles. Final R-02 permits landlord own confirmation with reason/audit and requires landlord approval for staff requests; final R-04 defines expense confirmation/approval.

## 6. Risks and operational configuration gates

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

Additional risks: cross-account leakage through global identity or cache; membership revoke delayed in async results; property shares mistakenly treated as access permissions; duplicate co-owned assets/cash across accounts; provider reference collisions; old agency files/regeneration scripts reused as current baseline. Mitigate with current-document pointers, composite keys, mandatory scope APIs, targeted tests and preserved historical artifacts. Any scope expansion into live provider collection, public signup/subscriptions or joint-owner transfer automation needs explicit change assessment.

## 7. Acceptance reporting

A report distinguishes engineering artifact completion, actual application evidence and review-gate state. Phase 0 document/readiness validation cannot mark G1 or financial/security tests passed. Later failures block the affected gate; a calendar or token/time budget is not evidence of completion. All unresolved required inputs have a responsible role and first affected phase. The End-to-End Plan supplies current LP package IDs, acceptance journeys and cutover responsibilities.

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
