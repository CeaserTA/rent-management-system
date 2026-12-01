# Phase 9 — Accounting, tax, performance reports, and data exports

Status: **local software complete for user review**. The user authorized Phase 9; work packages LP-36 through LP-39 are delivered and verified locally. Phase 9 acceptance remains pending and Phase 10 has not started.

**11 phases total (0–10): 10 software phases delivered locally (0–9); 1 remains (Phase 10).** Integrated live operational gates (hosting, live SMTP, Redis, S3, ClamAV, staging, remote CI/CD, and release cutover) remain unpassed and deferred to Phase 10 under CR-003.

| Package | Delivered local behavior |
| --- | --- |
| LP-36 | Account-scoped property operating expenses (`property_expenses`), category & tax-deductibility classification, supporting evidence file linkage (`files`), R-04 authorization workflow (landlord direct confirmation vs staff pending approval with principal-only decision and version check), controlled reversal preserving history, and category summaries distinguishing recorded vs authorized totals. |
| LP-37 | Authoritative rental source summaries (`GET /reports/rental-summary`) strictly separating rent/charges/late-fees invoiced, cash received, recognized allocations, outstanding balances, unapplied ordinary credit, designated future advance rent, security deposits held, recorded vs authorized expenses, and the named measure `collectedLessAuthorizedExpenses`. Zero agency commissions or owner-remittance deductions. |
| LP-38 | Historical ownership-share reporting (`GET /reports/ownership-shares`) attributing rent by `recognition_date` and authorized expenses by `expense_date` (R-06), exact currency minor-unit arithmetic with sole-owner 100% and deterministic R-08 largest-remainder + `partyId` ascending tie-break joint rounding, accounting & tax summary (`GET /reports/tax-summary`), and immutable issued report snapshots (`POST/GET /reports/issued`) with linked revision history (`revision_of_id`). |
| LP-39 | Complete landlord dashboard (`GET /reports/dashboard`), property performance & occupancy metrics (`GET /reports/performance`), overdue invoices (`GET /reports/overdue-invoices`), tenant balance views (`GET /reports/tenant-balances`), and authorized RFC 4180 CSV + binary PDF 1.4 exports (`GET /reports/export`) with identical account/property scope and `report_exports` + `audit_events` logging. |

## Key Architectural & Policy Highlights

1. **Expense Authorization (LP-36, EXP-001–EXP-007, R-04):**
   - Landlord-entered expenses require explicit confirmation (`confirmed: true`) and post immediately as `authorized`.
   - Staff-entered (accountant/assistant) expenses post as `pending_approval` and require landlord principal approval; staff cannot approve their own requests (`403 Forbidden`).
   - Optimistic concurrency (`expectedVersion`) prevents stale approval/rejection/reversal decisions (`409 Conflict`).
   - Database trigger `property_expense_guard` enforces currency `minor_units` precision and prevents mutating financial fields after creation; DELETE is blocked by `phase5_immutable()`.
2. **Recognition & Historical Ownership Attribution (LP-37, LP-38, R-06, R-08, SHR-001–SHR-004):**
   - Rent allocations are attributed to the effective ownership arrangement on `recognition_date` (later of cash receipt and invoice allocation in property timezone). Authorized expenses use `expense_date`.
   - Exact integer minor-unit math guarantees `sum(partyShares) === sourceTotal` across sole (100%) and joint ownership arrangements, using largest-remainder distribution with lexicographical `partyId` ascending tie-break.
   - Approved numeric scenario verified end-to-end: **10,000,000 allocated rent − 500,000 authorized expense = 9,500,000 `collectedLessAuthorizedExpenses`**; sole 100% = **9,500,000**; joint 60/40 = **5,700,000 + 3,800,000**; 600,000 security deposit and 500,000 unapplied credit excluded from rental income.
   - Every ownership-share report carries the explicit `SHR-004` informational disclaimer.
3. **Accounting & Tax Preparation Summary (LP-37, LP-38):**
   - Separates gross recognized rental income from excluded security deposits, unapplied credit, and designated advance rent.
   - Breaks down deductible vs non-deductible authorized operating expenses by category and computes `netRentalIncomeBeforeTax`.
4. **Immutable Issued Reports & Linked Revisions (LP-38, R-06):**
   - `issued_reports` is protected by `phase5_immutable()` (UPDATE and DELETE rejected at PostgreSQL trigger level).
   - Corrections append a linked new revision (`revision_of_id`, incremented `revision_number`, `supersedes_reason`) with SHA-256 snapshot hash while preserving prior revisions intact.
5. **Authorized CSV & PDF Exports and Co-Owner Scope (LP-39, REP-010, REP-011, R-03, R-10):**
   - Zero-dependency RFC 4180 CSV generator (with spreadsheet formula-injection neutralization) and binary PDF 1.4 generator (`%PDF-1.4`...`%%EOF`).
   - Co-owner access remains read-only and strictly bound to explicitly granted properties (`reports.read`, `reports.export`); ownership percentages alone grant zero access, and ungranted properties return `403 Forbidden`.
   - Tenants are denied all landlord expenses, reports, and exports (`403 Forbidden`).

## Validation Completed Locally

- **201 automated backend tests passed (0 failures):**
  - `apps/api/tests/reports-calculator.cjs`: **7 passed** (R-08 half-up minor-unit rounding, sole 100%, joint 60/40 9.5M → 5.7M/3.8M, 3-way largest-remainder + `partyId` tie-break, negative net measure, CSV formula neutralization, PDF 1.4 binary structure).
  - `apps/api/tests/reports.cjs`: **8 passed** (LP-36–LP-39 full HTTP/PostgreSQL verification: isolation, R-04 expense approval, category summary & reversal, approved 10M/500k/9.5M sole & 60/40 joint reconciliation, tax summary, dashboard/performance/tenant balances, immutable issued reports & revisions, CSV/PDF exports & co-owner property scope).
  - Existing regression suites remain green (186 prior tests across Phases 1–8).
- **Typecheck & Build:**
  - `npm --prefix apps/api run typecheck` passed (0 errors).
  - `npm --prefix apps/api run build` passed (0 errors).
- **Database Migrations & Backup Verification:**
  - **15 applied migrations (`0001`–`0015`)** with forced row-level security (`account_scope`) on `property_expenses`, `issued_reports`, and `report_exports`.
  - `npm --prefix apps/api run db:backup:verify` passed (exit code 0 across all tables including the 3 new Phase 9 tables).

## Limitations & Remaining Operational Scope

- Frontend `Expenses` and `Reports` screens in `apps/web` currently retain their Phase-0/CR-002 preview wiring; backend authoritative endpoints are fully live and tested under `/api/v1/accounts/:accountId/expenses` and `/api/v1/accounts/:accountId/reports`.
- Docker stays off this laptop (CR-003). Live hosting, SMTP, Redis, S3, ClamAV, load testing, conditional data import, and production cutover belong to Phase 10.

See [validation.json](validation.json), [API_CONTRACT.md](API_CONTRACT.md), [requirements-coverage.csv](requirements-coverage.csv), [work-packages.csv](work-packages.csv), and [HANDOFF.md](HANDOFF.md).

Stop here for user review. [Phase 10 handoff](HANDOFF.md) records the final integrated quality and production readiness scope without starting it.
