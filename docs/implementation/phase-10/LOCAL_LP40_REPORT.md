# Phase 10 (Local Scope) — Full Frontend Wiring & LP-40 Integrated Regression

Local follow-up, 1 December 2026: [CR-009 public access and pricing](PUBLIC_ACCESS_REPORT.md) connects landing account links to shared dashboard login/signup, adds real free landlord registration and platform-admin published pricing, and preserves manual provisioning. Original phase acceptance and release gates remain unchanged.

Local frontend follow-up, 27 November 2026: [CR-008 standalone public landing page](../frontend/LANDING_REPORT.md) adds a separate one-page Next.js frontend with feature/pricing presentation and disconnected account forms. Original integrated phase and deployment gates remain unchanged.

Local functional follow-up, 26 November 2026: [CR-007 Support tickets](SUPPORT_TICKETS_REPORT.md) adds subjects, human-readable references, persisted statuses and admin Reply/Mark as solved/Delete workflow, following the user's new table-based design request. Original phase/release gates remain unchanged.

Local presentation follow-up, 26 November 2026: [Support page redesign and evidence](SUPPORT_PRESENTATION_REPORT.md) preserves existing Support commands and queries while adding responsive conversation presentation, loaded-data search and shared pagination. No original acceptance or release gate changes.

Local follow-up, 26 November 2026: [CR-006 support replies](SUPPORT_REPLIES_REPORT.md) adds platform administrator responses and account-scoped landlord conversation history. No original phase acceptance or deferred release gate is changed.

Local follow-up, 26 November 2026: [CR-005 support delivery](SUPPORT_REPORT.md) removes the repeated tenant overview ID uploader and adds a persistent landlord Support form with a platform administrator inbox. Original phase acceptance and deferred release gates remain unchanged.

Local product follow-up, 26 November 2026: visible Property terminology is now Building, buildings capture floors/parking capacity, and tenant onboarding captures private TIN/NIN plus an optional national ID copy without a separate verification-based activation workflow. See [CR-004 delivery and validation](BUILDINGS_TENANTS_REPORT.md). TIN/NIN are optional under an announced assumption pending confirmation of mandatory-field policy. This follow-up changes no original phase acceptance or deferred hosting gates.

Local testing follow-up, 23 November 2026: the user requested the connected platform administrator dashboard layout and shareable principal setup links. Delivery and focused validation are recorded in [ADMIN_ONBOARDING_FIX.md](ADMIN_ONBOARDING_FIX.md). This follow-up does not change original phase acceptance or deferred hosting gates.

Further landlord UI correction, 23 November 2026: real landlord login now uses the overview and sidebar layout requested from the frontend preview. See [LANDLORD_DASHBOARD_FIX.md](LANDLORD_DASHBOARD_FIX.md) for the account-scoped data connections, navigation and regression evidence.

Status: **Localhost software development and LP-40 integrated regression COMPLETE.**  
**Hosting, production infrastructure, load testing, UAT sign-off, and cutover (LP-41, LP-43, LP-44) remain deferred until deployment under CR-003.**

**Phase summary:**
- **11 phases total (0–10):**
  - Phases 0–9: Delivered and verified locally.
  - Phase 10: **LP-40 (local integrated regression, security isolation, and full Phases 1–9 connected frontend wiring) PASSED locally.**
  - Remaining for deployment/hosting: **LP-41** (multi-account load/capacity on hosting), **LP-42** (conditional data import or signed fresh start), **LP-43** (formal UAT & go/no-go release sign-off), **LP-44** (Docker/VPS hosting, live SMTP/Redis/S3/ClamAV/SMS keys, staging, CI/CD, and production cutover).

---

## 1. Phases 7–9 Connected Frontend Wiring Completed

All remaining domain workspaces are now connected to the live NestJS/PostgreSQL backend inside [connected.tsx](../../../apps/web/src/components/connected.tsx) (while keeping `/dashboard` sample preview strictly separate):

| Workspace | Client & Component | Live Connected Capabilities |
| --- | --- | --- |
| Phase 7 — Payments, Deposits & Move-Outs | [finance-client.ts](../../../apps/web/src/lib/finance-client.ts), [finance-workspace.tsx](../../../apps/web/src/components/finance-workspace.tsx) | List payments, record cash receipts (`confirmed: true` + `Idempotency-Key`), apply ordinary credit carryforward, inspect lease security deposit ledger & record receipt/deduction/refund entries, complete financial move-out closure. |
| Phase 8 — SMS Notifications & Automation | [notifications-client.ts](../../../apps/web/src/lib/notifications-client.ts), [notifications-workspace.tsx](../../../apps/web/src/components/notifications-workspace.tsx) | Configure pluggable SMS provider driver (`mock`, `generic_http`, `disabled`), sender ID & test allowlist, run scheduled reminder evaluation with dynamic balance recheck, send manual SMS notices, retry failed attempts, and view tenant-scoped notices in tenant portal. |
| Phase 9 — Expenses, Accounting, Tax, Ownership Shares & Exports | [reports-client.ts](../../../apps/web/src/lib/reports-client.ts), [reports-workspace.tsx](../../../apps/web/src/components/reports-workspace.tsx) | Record property expenses (R-04 direct landlord authorization vs staff pending approval), landlord approve/reject workflow, live portfolio dashboard, R-06/R-08 ownership-share attribution with SHR-004 disclaimer, accounting & tax summary, immutable issued report snapshots, and authenticated CSV & binary PDF 1.4 downloads (`downloadAuthorized`). |

Additionally hardened [database.ts](../../../apps/api/src/database.ts) with a `pg.Pool` idle `error` listener so transient local socket resets cannot terminate the API process.

---

## 2. LP-40 Integrated Regression & Isolation Results (228 / 228 Passed)

All automated suites executed sequentially in a single integrated pass against live PostgreSQL 18 (`127.0.0.1:55437/rental_dev`, 15 migrations `0001`–`0015`):

| Suite | File | Passed | Failed |
| --- | --- | ---: | ---: |
| Billing calculator unit | `apps/api/tests/billing-calculator.cjs` | 13 | 0 |
| Reports & R-08 rounding unit | `apps/api/tests/reports-calculator.cjs` | 7 | 0 |
| Foundation, auth, files, outbox, RLS | `apps/api/tests/integration.cjs` | 24 | 0 |
| Accounts, staff, co-owners, isolation | `apps/api/tests/accounts.cjs` | 18 | 0 |
| Properties, units, sole/joint ownership | `apps/api/tests/properties.cjs` | 21 | 0 |
| Tenants, encrypted identity, portal | `apps/api/tests/tenants.cjs` | 27 | 0 |
| Leases, renewals, occupancy guards | `apps/api/tests/leases.cjs` | 30 | 0 |
| Invoices, charges, late fees, billing runs | `apps/api/tests/billing.cjs` | 32 | 0 |
| Cash payments, credit, advance, deposits, move-out | `apps/api/tests/payments.cjs` | 10 | 0 |
| Pluggable SMS, reminders, receipts, retries | `apps/api/tests/notifications.cjs` | 11 | 0 |
| Expenses, ownership shares, tax, CSV/PDF exports | `apps/api/tests/reports.cjs` | 8 | 0 |
| Frontend domain & isolation unit tests | `apps/web/scripts/test.cjs` | 27 | 0 |
| **Total** | **12 test suites** | **228** | **0** |

- **Database backup & restore verification (`npm --prefix apps/api run db:backup:verify`):** PASSED (exit code 0; 88 clean private file checksums verified).
- **Typechecks & production builds:** `apps/api` and `apps/web` (Next.js 16.4.6) both passed with 0 errors.

---

## 3. Deferred Production / Hosting Gates (Not Yet Passed)

Per CR-003, the following remain explicitly unpassed until hosting is provisioned:
- Live VPS/cloud hosting & Docker packaging
- Live SMTP, Redis, S3 object storage, ClamAV scanner, and SMS provider API credentials
- Multi-account load/capacity testing (`LP-41`)
- Conditional production data import or fresh-start sign-off (`LP-42`)
- Formal UAT, training, go/no-go release decision, and production cutover (`LP-43`, `LP-44`)

---

## 4. Security Deposit Ledger Totals Follow-Up Fix (25 November 2026)

- **Traceability:** `DEP-001`–`DEP-007`, `LP-31` (Security Deposit Ledger).
- **Root cause:**
  - The write path (`POST /accounts/:accountId/deposits/entries` → `PaymentsService.recordDepositEntry`) and read model (`deposit_balance_projection` view → `PaymentsService.depositSummary`) were both computing and returning the correct totals: `initialExpectedAmount`, `netReceived`, `netDeducted`, `netRefunded`, `netTransferredIn`, `netTransferredOut`, `heldBalance`, and `expectedOutstanding`.
  - The frontend contract ([finance-client.ts](../../../apps/web/src/lib/finance-client.ts)) and Deposits screen ([finance-workspace.tsx](../../../apps/web/src/components/finance-workspace.tsx)) mapped `heldBalance` and `initialExpectedAmount` accurately, but read `totalReceived`, `totalDeductions`, and `totalRefunds` instead of `netReceived`, `netDeducted`, and `netRefunded`. As a result, `Held balance` updated after recording a receipt and refreshing, while `Total received`, `Deductions`, and `Refunds` resolved to `undefined` (`NaN`).
- **Fix applied (frontend mapping only; rent receipts, invoice allocations, account/lease isolation, audit trail, idempotency, and backend deposit ledger rules unchanged):**
  - Updated `DepositSummaryResponse` in [finance-client.ts](../../../apps/web/src/lib/finance-client.ts) to match the backend response keys (`netReceived`, `netDeducted`, `netRefunded`, `netTransferredIn`, `netTransferredOut`, `heldBalance`, `expectedOutstanding`) and added `formatDepositSummaryRows`.
  - Updated [finance-workspace.tsx](../../../apps/web/src/components/finance-workspace.tsx) to render `formatDepositSummaryRows(deposit.summary)`, showing `Expected deposit`, `Total received`, `Deductions`, `Refunds`, optional `Transferred in` / `Transferred out` when non-zero, `Held balance`, and `Expected outstanding`.
- **Regression tests & validation:**
  - Extended `DEP-001 to DEP-007 LP-31` in [payments.cjs](../../../apps/api/tests/payments.cjs) to reload the deposit ledger after receipt and deduction entries and assert every summary field plus exact reconciliation (`heldBalance === netReceived + netTransferredIn - netDeducted - netRefunded - netTransferredOut`).
  - Added `DEP-003 DEP-007 LP-31` in [domain.test.ts](../../../apps/web/tests/domain.test.ts) verifying `formatDepositSummaryRows` maps API summary fields accurately without `NaN` across receipt, deduction, and transfer states.
  - Validation results:
    - `npm test` (`@rental/web`): **28 / 28 passed**
    - `npm run typecheck` (`@rental/web`): **passed (0 errors)**
    - `npm --workspace @rental/api run test:payments`: **10 / 10 passed**
  - Original phase acceptance and deferred hosting gates (`LP-41`–`LP-44`) remain unchanged.

---

## 5. Landlord Invoice & Payment Download / Register Export Options (26 November 2026)

- **Authority & Phase Scope:** Scoped local enhancement within completed local software scope (`LP-26`, `LP-27`, `LP-28`, `LP-29`, `LP-31`, `LP-39`, `LP-40`); **11 phases total (0–10)**, Phases 0–9 and LP-40 local software complete, deferred hosting/release gates (`LP-41`–`LP-44`) remain unchanged and unstarted.
- **Requirement Traceability:**
  - **Invoices:** `BILL-003`–`BILL-006`, `BILL-009`–`BILL-011`, `BILL-016`, `TEN-012`, `OWN-008`, `REP-009`–`REP-011`, `AUD-001`–`AUD-005`, `ACC-002`, `ACC-005`, `AUTH-004`, `AUTH-007`, `R-03`, `R-10`.
  - **Payments:** `PAY-003`–`PAY-008`, `PAY-011`–`PAY-013`, `FILE-002`, `TEN-012`, `OWN-008`, `REP-009`–`REP-011`, `AUD-001`–`AUD-005`, `ACC-002`, `ACC-005`, `AUTH-004`, `AUTH-007`, `R-02`, `R-03`, `R-10`.
- **Delivered Capabilities (No Delete or Overwrite Introduced):**
  - **Individual Issued Invoice PDF (`GET /accounts/:accountId/invoices/:invoiceId/pdf`):** Generates a valid multi-line PDF 1.4 document for an `issued` invoice using its saved `rent_invoices` header, itemized `invoice_lines` and approved `invoice_adjustments`, permanent `late_fee_assessments`, and immutable `calculation_snapshot` (`originalAnchor`, `billingCycle`, `periodIndex`, `originalRent`, `rentAmount`, `prorationRule`, `usedDays`/`fullDays`, `rounding`, `termsVersionId`). Rejects `void` or `waived` invoices with `409 Conflict` while keeping them intact in the register and history; excludes sensitive tenant identity numbers and internal correction request discussions (`TEN-012`).
  - **Filtered Invoice-Register Export (`GET /accounts/:accountId/invoices/export?format=csv|pdf`):** Exports RFC 4180 CSV (with formula-injection neutralization) or PDF 1.4 across the caller's authorized account/property/lease scope, supporting `documentState` (`issued`/`void`/`waived`), `paymentState`, `delinquency`, `propertyId`, `leaseId`, `tenantId`, and period date range filters.
  - **Individual Payment Receipt PDF (`GET /accounts/:accountId/payments/:paymentId/receipt/pdf`):** Generates a PDF 1.4 receipt containing the unique `receiptNumber`, `paymentId`, transaction `reference`, received date, method, fund purpose (`ordinary`/`advance`), designated advance period where applicable, itemized invoice/line allocations, unallocated credit/refund reconciliation, and saved `receipts.snapshot` SHA-256 hash. Preserves reversed payments with an explicit `REVERSED PAYMENT` notice and `[REVERSAL]` inverse allocation entries (`PAY-013`, `R-02`).
  - **Filtered Payment-Register Export (`GET /accounts/:accountId/payments/export?format=csv|pdf`):** Exports filtered payments (`state`, `propertyId`, `leaseId`, `tenantId`, `from`, `to`) with receipt/payment references, net allocated totals, unallocated balances, and per-invoice allocation summaries, strictly scoped to authorized account and property/lease grants.
  - **Connected Web Workspaces ([invoice-workspace.tsx](../../../apps/web/src/components/invoice-workspace.tsx), [finance-workspace.tsx](../../../apps/web/src/components/finance-workspace.tsx)):** Added `Download PDF` / `Download invoice PDF` (for issued invoices), `Export register CSV` / `Export register PDF` on Invoices, and payment register filters, `Export payments CSV` / `Export payments PDF`, and per-row `Download receipt PDF` on Cash/Payments. No delete actions were added anywhere; invoice corrections/voids and payment reversals remain the sole correction workflows.
  - **Audit & Export Logging:** Every PDF/CSV download records an immutable entry in `report_exports` (with SHA-256 digest and byte size) and `audit_events` (`invoice.pdf_exported`, `invoice.register_exported`, `payment.receipt_exported`, `payment.register_exported`).
- **Validation Executed:**
  - `npm run build:api` & `npm run typecheck:api`: **passed (0 errors)**
  - `npm run typecheck` & isolated `next build` (`@rental/web`): **passed (0 errors)**
  - `npm --workspace @rental/api run test:reports:unit`: **7 / 7 passed** (including multi-line PDF wrap verification)
  - `npm --workspace @rental/api run test:billing:unit`: **13 / 13 passed**
  - `npm --workspace @rental/api run test:billing`: **34 / 34 passed** (including 2 new invoice PDF & filtered invoice-register export/permission suites)
  - `npm --workspace @rental/api run test:payments`: **11 / 11 passed** (including new payment receipt PDF, reversed receipt preservation, filtered payment-register export, and property/co-owner/tenant/foreign-account boundary suite)
  - `npm test` (`@rental/web`): **29 / 29 passed**
