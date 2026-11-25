# Property Management System — Technical Architecture

**Version:** 1.1  
**Document ID:** PMS-TAD-001  
**Status:** APPROVED  
**Date:** 20 November 2026  
**Approved by:** User, explicit instruction in this conversation  
**Approval date:** 20 November 2026  
**Change:** CR-001 — shared landlord platform, optional staff, sole and joint ownership.

## Document control

The user explicitly approved this revised document on 20 November 2026. The user has now accepted R-01–R-10 as final policies; finalization was recorded on 21 November 2026. R-09 explicitly defers actual deployment values until their phase gates. Confirmed requirements, final accepted policies, retained rental rules and remaining operational configuration values are identified separately. No application implementation, passed acceptance test or specialist signature is asserted.

Current package: [PRD 1.2](Property_Management_System_PRD_v1.2.md), [FRS 1.2](Property_Management_System_FRS_v1.2.md), [Architecture 1.1](01_Technical_Architecture_Document_v1.1.md), [Database 1.1](02_Database_Design_Document_v1.1.md), [Phases 1.1](03_Implementation_Phases_v1.1.md), [End-to-End Plan 1.1](04_End_to_End_Implementation_Plan_v1.1.md). [CR-001](../docs/changes/CR-001-landlord-operating-model.md) records the explicit user choices. Prior PRD/FRS 1.1 and technical/planning 1.0 remain unchanged as historical sources.

Historical files are preserved in [Old_Versions](../Old_Versions/README.md). [The policy decision chart](../docs/changes/POLICY_DECISIONS.md) records all ten final policies accepted by the user, with deployment-value deferral distinguished from undecided policy.

## 1. Architecture direction and changes

Retain a TypeScript modular NestJS backend, Next.js/React frontend, PostgreSQL/Prisma persistence, Redis/BullMQ workers and private S3-compatible storage. One shared platform serves many isolated landlord accounts. No management-company business entity, agency fee service or agency-owner payout module remains. Exact patched versions and ESM/driver compatibility are verified and frozen in Phase 1; the prior stack direction does not mean new compatibility checks have run.

## 2. Runtime topology

```mermaid
flowchart TD
  A[Landlord and optional staff workspace] --> E[HTTPS edge and Next.js]
  B[Tenant self-service portal] --> E
  E --> C[NestJS account-scoped API]
  C --> P[(PostgreSQL)]
  C --> S[Private object storage and quarantine]
  P --> O[Durable outbox dispatcher]
  O --> Q[Redis and BullMQ workers]
  Q --> P
  Q --> N[Account-scoped SMS adapter]
  Q --> S
```

Public entry is HTTPS. API, database, Redis and workers use private service connections and least-privilege credentials. Separate API/worker processes share reviewed domain services, not alternate accounting implementations. Production, staging and test have separate secrets/data and provider controls. Hosting remains VPS/cloud; this revision does not switch to a different platform runtime.

| Module | Responsibility |
| --- | --- |
| Identity/accounts/memberships | Global login identity, active portfolio selection, account provisioning, invitations and staff permission grants. |
| Ownership/property/unit | Operational account scope, ownership-party history, sole/joint shares, units and occupancy. |
| Tenant/lease | Identity verification, own-tenant links, one-tenant/unit terms, linked renewal and move-out. |
| Billing/cash/deposit | Canonical periods, invoice lines, tagged funds/allocations and separate deposit entries with transactions. |
| Expenses/authorization | Property expenses, evidence, landlord authority policy and immutable controlled decisions. |
| Rental reporting/share calculation | Declared cash/allocated/expense measures and source-linked 100%/joint share snapshots; informational output. |
| Files/notifications/audit/jobs | Private evidence, account-scoped SMS events, append-only audit, durable outbox and restricted exports. |

## 3. Account and ownership boundaries

Use landlord_accounts as portfolio boundaries and account_id on all business aggregates, junctions, events, idempotency records, jobs and exports. Global users contain authentication identity only; memberships and tenant_links determine business access. A signed account context is checked against current membership on every protected call. Server rejects a path/header/body account ID that does not match the authorized context. Property ownership percentages do not confer an application session or other account’s access.

Composite keys/FKs enforce account-safe relationships in PostgreSQL. Query repositories require a nonoptional authorized scope, and aggregate/report queries never bypass it. Every worker event carries account_id and source IDs; workers validate source/account consistency and current authorization for user-requested exports. Scheduled financial processing uses a restricted service identity and correct account policy. Cache keys, queue job IDs, provider mappings, object keys and deduplication include account scope. No in-process global “current account” variable is used.

Sole/joint ownership share the same versioned ownership arrangements: one row at 100%, or several distinct positive rows summing 100%. Activation locks the property and validates effective-date coverage/nonoverlap atomically. A user can be authorized across portfolios through distinct memberships; account switching clears prior private UI caches and establishes a fresh scoped access context. Final R-03 excludes automatic cross-account sharing/synchronization; explicit invitations/property grants control any login access. Never duplicate one physical payment across accounts.

## 4. Authentication, permissions and private data

Carry forward short-lived JWT access plus hashed, rotated refresh-session records, family reuse revocation and active-user checks. Prior token lifetimes remain technical configuration defaults, not implemented or measured settings. JWT claims include subject, session, authorized account, role/grant version and issuer/audience/expiry; no identity numbers or balances. Refresh cookies are HttpOnly/Secure with CSRF/Origin checks; private responses are no-store. Password hashing, input allowlists, rate limits and secret separation remain required.

| Capability | Landlord | Accountant | Assistant | Tenant |
| --- | --- | --- | --- | --- |
| Account and staff administration | Own profile and staff invitations; platform administrator provisions new accounts | No by default | No | No |
| Properties/units/ownership | Own account with record grants | Read for financial work | Operational grant | Own lease context only |
| Tenant identity evidence | Explicit sensitive permission | No by default | Verification permission only | Own permitted metadata |
| Lease/billing operations | Authorized within account | Financial grant | Operational grant | Own read |
| Cash/allocations/deposits | Authorized; policy gates | Prepare/post by grant | No by default | Own read |
| Refund/reversal/write-off | Own confirmation with reason/audit; approve staff requests | Request only; cannot self-approve | Request only if explicitly granted; cannot self-approve | No |
| Expenses | Authorized on explicit save/confirmation | Prepare by grant; landlord approval required | Record by grant; landlord approval required | No |
| Reports/share summaries | Own account/property scope | Financial grant | Operational subset | Own financial history only |
| Audit/settings/exports | Restricted explicit permissions | Restricted finance evidence | Restricted subset | Own receipts/notices |

This permission matrix is part of the approved baseline; final R-02/R-04 govern confirmation and landlord approval. Owner percentages are never used as role grants. A platform provisioning operator cannot automatically read all portfolios; any exceptional support access requires a separate reviewed, time-limited and audited mechanism. Identity identifiers use application encryption and keyed normalized blind indexes, scoped per account; tenant profiles may legitimately recur in independent accounts without cross-account disclosure.

Private upload: authorize active account + parent + sensitivity → server-generated opaque key → upload quarantine → content type/size/checksum verification and scanning → mark clean → associate. Download performs a fresh account/parent/sensitivity check and returns a short-lived private URL. Reject foreign parent/file links; evidence replacement preserves prior versions. Prior PDF/JPEG/PNG and size/expiry proposals remain configurable technical defaults, not new user business requirements.

## 5. REST API and UI/UX specification

Base /api/v1. Money/rates are decimal strings; dates YYYY-MM-DD and timestamps UTC ISO-8601. Global auth establishes identity; account-scoped commands follow verified active account. Prefer explicit /accounts/{accountId}/... paths so the context is visible, while backend still verifies membership and ignores untrusted scope overrides. Document all DTOs, permission/precondition/status/error examples with OpenAPI and generate the typed client. Require idempotency for monetary/approval/batch commands and If-Match/version for mutable lifecycle operations.

| Contract | Specification |
| --- | --- |
| Response | Single {data,meta:{requestId}}; list adds nextCursor. 201 create, 200 command/query, 202 job + Location. Limit default 25/max 100; stable allowlisted filtering/sorting. |
| Errors | 400 malformed; 401 unauthenticated; 403 forbidden action on visible record; 404 unknown/out-of-scope; 409 conflict/idempotency/invariant; 412 stale version; 422 business validation; 429 rate limit; 503 dependency unavailable. No existence leak in another account. |
| Idempotency | Unique account + principal + method/path + client key, canonical request hash and result in the same commit; a different body conflicts. Recheck authorization before replaying a private response. Business uniqueness persists after response-cache expiry. |
| Concurrency | Deterministic account/property/tenant/fund/invoice lock order and bounded serialization retry. Financial checks are not UI-only; external SMS/storage calls stay outside transactions. |

Paths below omit /api/v1. A = /accounts/{accountId}. All A paths are account-scoped; tenant access additionally checks its own tenant/lease relationship. No route exposes a generic cross-account query. “By grant” always includes lifecycle, sensitivity and approval conditions.

| Method / route family | Permission/scope | Input / effect |
| --- | --- | --- |
| POST /auth/login; /auth/refresh; /auth/logout | Credentials/refresh cookie; current session | Identity/session rotation; no financial posting. |
| GET /auth/me; GET /auth/sessions; POST /auth/sessions/{id}/revoke | Authenticated self | Authorized context list and session management. |
| POST /auth/recovery/request; POST /auth/recovery/complete | Verified recovery flow; generic request response | R-10 launch scope: single-use expiring hashed recovery token, rate limits, secure configured delivery and session revocation; deferred optional rent email messaging is separate. |
| GET /accounts; POST /auth/active-account | User with existing grants | List own memberships; switch only to authorized account and issue correct context. |
| POST /accounts; POST /account-invitations/{token}/accept | Platform administrator only under R-01 | Final R-01: platform administrator creates landlord accounts; public self-registration is not offered. Bind principal and actor securely. |
| GET/PATCH A/profile; GET A/memberships | Landlord / own permitted profile | Profile/status and active membership list, scoped redaction. |
| POST A/invitations; PATCH A/memberships/{id}; POST A/memberships/{id}/revoke | Landlord with account authority | Invite accountant/assistant, allowlisted grants/property scope, immediate revoke. |
| GET/POST A/ownership-parties; GET/PATCH A/ownership-parties/{id} | Landlord or explicit grant | Owner/co-owner data inside account; no automatic login link. |
| GET/POST A/properties; GET/PATCH A/properties/{id}; POST A/properties/{id}/archive | Property grant | Address/type/currency/timezone; block unsafe financial currency rewrite. |
| GET/POST A/properties/{id}/ownership-arrangements; POST A/ownership-arrangements/{id}/activate | Ownership grant | Effective dates + shares[{partyId,percentage}]; one100 or joint100 and nonoverlap. |
| GET/POST A/properties/{id}/units; GET/PATCH A/units/{id} | Unit grant | Defaults and details; occupied/vacant status not arbitrary input. |
| POST A/units/{id}/reservations; POST A/reservations/{id}/cancel | Operational grant | Reviewed expiry/availability policy, audit. |
| GET/POST A/tenants; GET/PATCH A/tenants/{id} | Tenant-record grant | Contacts/profile; restricted identity DTO separate. |
| POST A/tenants/{id}/identity-verifications; /identity-exceptions | Verifier / authorized landlord exception | Status/date/verifier/document and reason; exception scope/expiry. |
| GET/PATCH A/tenant/me/profile | Linked tenant | Permitted own contact/preferences fields only. |
| GET/POST A/leases; GET/PATCH A/leases/{id} | Lease grant; own tenant read | Draft terms and lease context; material active changes via versions. |
| POST A/leases/{id}/schedule-preview; /activate; /renewals; /amendments | Lease command grant | Identity/date/currency/occupancy checks and historical terms. |
| POST A/leases/{id}/move-outs; GET/PATCH A/move-outs/{id}; POST A/move-outs/{id}/complete | Move-out grant | Actual vacating and final charge/credit/advance/deposit/approval gate. |
| POST A/billing/runs; GET A/billing/runs/{id} | Billing grant | Canonical periods, async run results and safe retries. |
| GET A/invoices; GET A/invoices/{id}; GET A/invoices/{id}/calculation | Invoice grant / own tenant | Lines/allocations/status dimensions and terms snapshot. |
| POST A/invoices/{id}/adjustments; /void-requests; /waiver-requests | Correction request grant | Reason/evidence and R-02 authorization; never silent delete. |
| GET/POST A/payments; GET A/payments/{id}; POST A/payments/{id}/allocations | Cash/allocate grant | Cash source, tagged funds and line allocations; override requires reason/grant. |
| GET A/tenants/{id}/credit; POST A/payments/{id}/advance-reservations | Financial grant; own tenant read | Separate ordinary funds and designated future periods. |
| POST A/payments/{id}/reversal-requests; POST A/credit/refund-requests | Controlled request grant | R-02 route; source/version/available funds, immutable inverse history. |
| GET A/payments/{id}/receipt; POST A/payments/{id}/receipt/resend | Financial grant / own tenant receipt | Unique receipt; notification attempt logged, no new cash. |
| GET A/leases/{id}/deposit; POST A/leases/{id}/deposit/receipts; /deduction-requests; /refund-requests; /transfer-requests | Deposit grant / own tenant read | Held balance lock, explicit authorization and paired renewal transfer. |
| GET/POST A/expenses; GET/PATCH A/expenses/{id}; POST A/expenses/{id}/submit | Expense grant | Property/currency/category/date/vendor/evidence; R-04 review route. |
| GET A/authorization-requests; POST A/authorization-requests/{id}/decisions | Assigned authority under accepted policy | Account/source/target-version/reason check; no staff self-approval. |
| GET A/dashboard; GET A/tenant/me/dashboard | Own scoped persona | Date/currency/basis/asOf; no cached totals from another account. |
| GET A/reports/{key}; POST A/reports/{key}/exports; GET A/exports/{id} | Report grant | Allowlisted report type, private job/result and current-scope recheck. |
| GET/POST A/ownership-share-reports; GET A/ownership-share-reports/{id}; POST A/ownership-share-reports/{id}/issue | Financial report grant | Declared source measure and ownership versions; informational immutable issued output. |
| POST A/files/upload-intents; POST A/files/{id}/complete; GET A/files/{id}/download | Parent/sensitivity grant | Quarantine and opaque keys; account-authorized private retrieval. |
| GET A/notifications; POST A/notifications/{id}/retry; GET A/job-runs | Restricted operational grant | Own recipient and sanitized run/attempt details. |
| GET A/audit-events; PATCH A/settings/{key} | Restricted landlord grant | Allowlisted versioned policy/settings; no raw secrets. |
| POST /webhooks/sms/{adapter} | Verified provider signature/config binding | Determine account from verified message/config mapping, never arbitrary callback accountId. |
| Future POST /webhooks/payments/{adapter} | Disabled until separate live rollout | Verify provider transaction plus account, amount/currency/reference and dedup before posting. |

Withdrawn agency route families: /owners as external clients, /agreements, /owner-accounting/fee-runs, /owner-statements as agency remittances, /settlements and record-transfer. Ownership-party and ownership-share-report routes are distinct replacements with no payout behavior. Their machine-readable DTO/OpenAPI schemas will be implementation artifacts, not assumed to exist already.

```text
POST /api/v1/accounts/<authorized-account-UUID>/payments
Authorization: Bearer <scoped access token>
Idempotency-Key: <request key>
{
  "tenantId":"<same-account tenant UUID>",
  "leaseId":"<same-account lease UUID>",
  "amount":"800000", "currency":"UGX", "method":"cash",
  "receivedAt":"2026-11-10T09:00:00Z",
  "purpose":"ordinary", "allocationMode":"oldest_first"
}
// Server derives actor/account and returns one receipt, allocations and residual credit.
// Account IDs, balances, roles and statuses supplied by a client do not authorize writes.
```

| UI surface | Required screen/state behavior |
| --- | --- |
| Login/account selection | Show authorized contexts only; explicit switch clears previous private state. No public signup assumed; invitation/error/expired-session states. |
| Landlord workspace | Account label; assets, tenants, leases, invoices, cash, deposits, expenses, reports, notifications, staff/settings/audit by grant. No agency fee or remittance navigation. |
| Property ownership editor | Sole option sets one party at 100%; joint editor validates positive distinct shares total100; date/version preview and rejected activation messages. |
| Staff invitation/settings | Optional accountant/assistant, permission scope, membership state/revoke; not economic ownership editing. |
| Cash/invoice workflow | Amount/date/currency, allocation/credit/advance preview, explicit confirm, same-key timeout retry, stale/permission errors and source history. |
| Expenses and financial review | Visible authorization policy/status, evidence, reason and actor; final R-02/R-04 confirmation and landlord approval routes, with reason and audit visible; no staff self-approval. |
| Rental/share reports | Separate property totals and owner share, explicit source/date/currency; 100% sole result; no commission or transfer-confirmation action. |
| Tenant portal | Own lease/invoices/payments/receipts/deposit/notices and contact edit; never another tenant’s or landlord’s financial workspace. |

Retain responsive desktop staff workflows and mobile tenant/landlord views. Design target remains WCAG 2.2 AA as a recommendation: semantic headings/tables, labels, visible keyboard focus, non-color status, error summary and live outcome announcements. Proposed review sizes are 360/390/768/1440 CSS pixels. Every form needs initial/loading/empty/field error/submitting/success/permission/stale/network/session-expired states. Local Phase 0 prototypes are fictional review aids and do not implement authorization.

## 6. Domain integrity and reporting specifications

Billing uses local DATE values, IANA property timezone and half-open [start,end) periods. Add calendar months to the original anchor rather than repeatedly clamped dates. Weekly adds seven days; final R-05 sets weekly offset0 and longer-cycle configured due day in the period-start month, clamped at month end. Eligible issue date is period start minus seven days; activate late and catch up immediately. Invoice and permanent late-fee uniqueness include account context. Store term/rule/input snapshots.

Payment posting transaction: authorize account/tenant/property/currency → claim idempotency → lock scoped credit/funds/invoice lines deterministically → insert receipt/funds → allocate oldest collectible invoices → retain tagged residual credit/advance → update projections → append audit/outbox/result → commit. Never perform provider send or scan inside the transaction. Available funds and invoice line balances cannot be overdrawn by concurrent allocation/refund. Reversals retain source links and append inverse entries; R-02 controls approval.

Deposits remain separate receipts/deductions/refunds/transfers. Renewal carryover is a paired balanced transfer between same-account deposit accounts, not a new rent receipt. Move-out must review unpaid rent, credit, designated advance, expected/held deposit, actual vacating, authorization and explicit residual debt outcome before vacancy.

Property report example: allocated rent 10,000,000 less authorized operating expenses 500,000 = 9,500,000 collection-less-expense amount. Sole owner100%=9,500,000. Joint60/40%=5,700,000 and3,800,000. There is no 1,000,000 agency fee. The example is a fixture and named cash/allocated view, not a universal tax/accrual-profit formula. Source rows use effective historical shares under final R-06; deposits, unused credit/future advance and non-rent components are labelled separately. Issued snapshots are immutable, with linked correction/reissue rather than silent recomputation.

## 7. Jobs, provider boundaries, operations and recovery

Write durable outbox events with the source transaction. Dispatcher claims safely, queues with account-prefixed event/job IDs and marks delivery after acknowledgement; consumers deduplicate on account/consumer/event. Jobs are at least once. Scheduler scans eligibility per account/property timezone and catches up missed periods; bounded batches and rate limits prevent one large account from starving others. Recheck stale balances/contact/preferences before SMS. Unknown provider timeout is not proof of failure: reconcile using provider idempotency/status lookup, otherwise investigate before resend.

Provider configuration may be platform-managed or account-specific; this is an explicit deployment/configuration decision. Verified callback mapping binds provider configuration/message reference to account_id. Do not trust the callback’s account/user field to select customer records. Future payments remain a port/fake contract, disabled for live collection until separately approved.

Build pipeline: locked install → type/lint/security checks → pure/unit/API/constraint/contract tests → web/API/worker build → migration validation → immutable staging artifact → scoped smoke/load/recovery/UAT gates → concrete release authorization. Provision private services and secrets separately. Monitor latency/errors/queue/outbox/backup/DB locks with account-safe identifiers; no raw identity or tokens in telemetry. Restore database/object versions/key availability consistently in isolation, disable outbound sends, preserve/reconcile post-cutoff cash evidence, rebuild jobs with dedup and verify account isolation before reopening. Numeric SLAs/retention/capacity remain R-09 inputs.

## 8. Testing specification

Developers own pure domain/service tests, QA owns integration/browser/isolation evidence, the landlord/Product Owner validates observed business examples, Operations/DevOps own recovery evidence. Proposed tooling follows prior direction: Jest backend/domain, Vitest UI, Playwright browser, accessibility checks and load tool; exact versions are frozen in Phase 1. Use real PostgreSQL/Redis/private test storage for transactional constraints and cross-account evidence. Mocks cannot prove money/isolation safety.

| ID | Scenario / expected result | Status / classification |
| --- | --- | --- |
| AT-01 | Login, rotate/reuse/revoke, deactivate and revoke one-account membership while another remains valid. Exercise included password reset: generic request, single-use expiring token and session revocation. — Reject invalid identity/session/context; correct membership revocation enforced on next request; no unintended cross-account logout/data. Recovery is rate-limited, non-enumerating and rejects expired/reused tokens; successful reset revokes old sessions. | not_run; revised_for_CR_001 |
| AT-02 | Substitute account, property, tenant, invoice, report/export and file IDs across unrelated landlords and tenants. — No content, counts, metadata or signed URLs leak; absent/out-of-scope response indistinguishable. | not_run; revised_for_CR_001 |
| AT-03 | Activate one100% and joint60/40; reject90/110 totals, duplicate/zero/negative parties, arrangements omitting landlord ownership and concurrent overlapping intervals. — Sole and joint success through same model with landlord participation; invalid arrangements roll back; no committed overlap. | not_run; revised_for_CR_001 |
| AT-04 | Activate pending/rejected identity, then verified and approved exception cases. — Ordinary activation blocked until verified; exception requires authorized actor/reason/time. | not_run; retained_rental_test_with_account_scope |
| AT-05 | Concurrent overlapping occupancy commitments on same unit; adjacent intervals. — One overlapping commit succeeds; adjacent approved intervals allowed; no occupancy gap introduced. | not_run; retained_rental_test_with_account_scope |
| AT-06 | Generate all five cycles; manual and scheduled duplicate requests race. — One canonical invoice per period; seven-day lead and catch-up rules observed. | not_run; retained_rental_test_with_account_scope |
| AT-07 | Due day 31 in Feb 2027/2028; grace 3 days. — Due 28 Feb 2027 / 29 Feb 2028; grace ends 3 Mar in each example. | not_run; retained_rental_test_with_account_scope |
| AT-08 | Rent 1,000,000; rent paid 400,000; extra charges 100,000; late fee 5%. — Unpaid rent base 600,000; fee 30,000 once after grace, zero on/before grace end. | not_run; retained_rental_test_with_account_scope |
| AT-09 | Invoice balance partial and date overdue; test single display and dimensional filters. — Invoice appears in partial and overdue filters; unpaid balance never labelled paid. | not_run; retained_rental_test_with_account_scope |
| AT-10 | Invoice 500,000; receipt/allocate 200,000. — Invoice balance 300,000, payment state partial; available payment funds zero. | not_run; retained_rental_test_with_account_scope |
| AT-11 | Invoices 400,000 and 300,000; receipt 800,000. — Allocations 400,000 + 300,000; credit 100,000; receipt total reconciles. | not_run; retained_rental_test_with_account_scope |
| AT-12 | Next invoice 250,000 with prior credit 100,000. — Auto-apply 100,000 once; invoice balance 150,000; credit zero; no new cash. | not_run; retained_rental_test_with_account_scope |
| AT-13 | Reserve 900,000 for three future periods of 300,000 while old arrears exist. — Advance remains designated; no sweep to arrears; each specified invoice consumes only its reservation. | not_run; retained_rental_test_with_account_scope |
| AT-14 | Attempt allocation override without permission/reason and over-allocation races. — Denied or validation conflict; approved override audited; funds and invoice bounds hold. | not_run; retained_rental_test_with_account_scope |
| AT-15 | Future fake provider receives repeated verified event and invalid signature/amount/currency/account mapping. — One valid posting in bound account; invalid/foreign event never posts; live-provider acceptance deferred. | not_run; revised_for_CR_001 |
| AT-16 | Landlord initiates and confirms own refund/reversal/write-off with reason/audit; try missing confirmation, staff self-approval and stale/foreign-account targets. — Authorized landlord own confirmation and landlord-approved staff request may proceed subject to standard source/fund checks. Missing confirmation/reason, staff self-approval and stale/foreign targets fail; inverse history and balances preserved. | not_run; revised_for_CR_001 |
| AT-17 | Expected 600,000; received 200,000 + 400,000; approved deduction 150,000; refund 450,000. — Before full receipt outstanding 400,000; after settlement held zero; rent income unaffected. | not_run; retained_rental_test_with_account_scope |
| AT-18 | Attempt vacancy on notice, expiry and before deposit review; then complete checklist. — Early vacancy blocked; authorized closure records residual debt and actual vacancy correctly. | not_run; retained_rental_test_with_account_scope |
| AT-19 | Renew rent 500,000 to 550,000 with separate next interval. — New lease linked; prior rent/invoices unchanged; no overlap; deposit transfer no new cash. | not_run; retained_rental_test_with_account_scope |
| AT-20 | Compare landlord expense with explicit save/confirmation against staff expense before and after landlord approval; test rejected/reversed expense. — Landlord-confirmed expense authorized; staff expense awaits landlord approval by default; no implicit unlimited delegation. Only authorized eligible expenses enter the report measure. | not_run; revised_for_CR_001 |
| AT-21 | Allocated rent10,000,000; authorized expenses500,000; compare sole100% and joint60/40 summaries. — Declared collected-less-expense amount9,500,000; sole9,500,000; joint5,700,000+3,800,000; no commission or payout. | not_run; revised_for_CR_001 |
| AT-22 | Change effective ownership midmonth and correct a source after an issued report. — Use each source’s historical arrangement; issued report immutable; linked corrected/reissued output and no duplicate source value. | not_run; revised_for_CR_001 |
| AT-23 | Exercise final landlord-own-confirmation and staff-request/landlord-approval modes; change target amount/version or revoke authority before consumption. — Same-requester confirmation allowed only to the active account landlord with explicit confirmation/reason/audit; staff self-approval and stale/revoked/foreign authority rejected. Expense routes obey R-04. | not_run; revised_for_CR_001 |
| AT-24 | Retry invoice/reminder jobs, pay before send, SMS timeout then delivery callback. — One logical notification; skip obsolete debt notice; attempts traceable; unknown send outcome reconciled. | not_run; retained_rental_test_with_account_scope |
| AT-25 | Upload wrong type/malware; replace evidence; try audit edit. — Quarantine/deny; prior evidence preserved; audit not mutable by application. | not_run; retained_rental_test_with_account_scope |
| AT-26 | Compare landlord dashboard, report, export, source register and sole/joint share report per account/currency/basis. — Totals reconcile with identical filters/source cut-off; no cross-currency/account sum; ownership summaries are informational. | not_run; revised_for_CR_001 |
| AT-27 | Run approved load profile and concurrent billing/cash workload. — Meet approved response/error/job-lag targets; no financial invariant failure. | not_run; retained_rental_test_with_account_scope |
| AT-28 | Restore DB/private object versions/keys in isolated environment; validate two accounts and rebuild jobs. — Measured recovery meets accepted targets; memberships/scope/source balances match; outbound suppressed and retries deduplicated. | not_run; revised_for_CR_001 |
| AT-29 | Mobile cash review, owner statement and tenant receipt; keyboard/screen-reader/zoom. — Core flows usable; correct focus/error announcements; no blocking overflow or hidden action. | not_run; retained_rental_test_with_account_scope |
| AT-30 | Configured actual-days proration: rent 310,000; 15 of 31 days. — 150,000 after currency rounding; no implicit rule if configuration missing. | not_run; retained_rental_test_with_account_scope |
| AT-31 | Split101 minor units60/40 and then sole100. — Joint61+40=101 deterministically; sole101; no value lost. | not_run; revised_for_CR_001 |
| AT-32 | Commit payment then crash before SMS publish; Redis unavailable and recovery. — Receipt remains posted once; durable event later delivered; no duplicate allocation. | not_run; retained_rental_test_with_account_scope |
| AT-33 | Two independent accounts with valid users and intentionally similar references; test API/DB aggregate/cache/export/file/job boundaries. — Every source and output stays in its account; explicit cross-account composite references and tampered job scopes fail. | not_run; new_CR_001_derived_test |
| AT-34 | Landlord runs alone, then invites optional accountant/assistant with limited grants and revokes one. — No mandatory staff account for ordinary operation; staff functions follow grants; no privilege escalation or access after revoke. | not_run; new_CR_001_derived_test |
| AT-35 | Wrong-person/expired/used invitation, foreign-account invitation link and principal-binding manipulation. — Only intended authorized acceptance creates correct membership; account provisioning never binds unrelated identity. | not_run; new_CR_001_derived_test |
| AT-36 | Sole-owned property one100%: onboard, activate lease, collect cash, record eligible expense and generate share summary. — All ordinary flows supported with no second owner; sole source/share total exactly equal and no ownership split rounding. | not_run; new_CR_001_derived_test |
| AT-37 | One user explicitly authorized across two accounts switches context, opens cached report and then loses one membership. — Visible data/query keys/exports and scoped session reflect current authorized account; stale/private results from previous context are unavailable. | not_run; new_CR_001_derived_test |
| AT-38 | SMS configurations/messages across accounts use similar provider references; tampered callback account ID and unknown outcome retry. — Verified provider config/message selects exact account; no unrelated notification mutation/delivery or duplicate business event. | not_run; new_CR_001_derived_test |

Layer requirements: pure date/money/share examples; database range/FK/trigger/concurrency tests; API permission/idempotency/error/DTO tests; selected-SMS adapter sandbox and unknown-outcome handling; browser/mobile/keyboard/screen-reader checks; load under real multi-account workload; restore and migration rehearsal. Include intentionally identical IDs/references where legal across different accounts to verify scoping. Application test evidence is not generated by checking document arithmetic.

Release blocks on financial corruption, account/tenant/file leakage, unauthorized corrections or an unmet required recovery gate. All active initial Must outcomes must pass; Should deferrals have explicit disposition. R-02/R-04 gates cannot be marked passed by a placeholder configuration. Live payment-provider acceptance is deferred even if fake contract tests pass.

## 9. Final policies and references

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

The prior architecture’s official framework, PostgreSQL range, queue and accessibility references remain reference material in the historical version. This revision changes the operating model rather than claiming updated library release facts. Recheck official compatibility/security guidance when freezing actual dependency versions. The revised Database, PRD/FRS and delivery plans define the matching account/ownership contract.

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
