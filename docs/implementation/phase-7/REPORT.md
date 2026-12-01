# Phase 7 — Cash, credit, advance, deposits and move-out financial closure

Status: **local software complete for user review**. The user authorized Phase 7; work packages LP-28 through LP-33 are delivered locally. Phase 7 acceptance remains pending and Phase 8 has not started.

**11 phases total (0–10): 8 software phases delivered locally (0–7); 3 remain (8–10).** Integrated live operational gates G1–G7 remain unpassed and deferred to the final release phase.

| Package | Delivered local behavior |
| --- | --- |
| LP-28 | Actual cash recording with exact currency precision, account isolation, unique receipts, payment source funds, and multi-invoice allocations. Oldest open invoice allocated first; line precedence: rent, other charges, then late fees (R-05). Overrides require explicit authority and reason. |
| LP-29 | Cash recording workflow and receipt generation with SHA-256 integrity hash; safe idempotent retries; ordinary tenant credit carryforward within the same account, tenant, property and currency (R-07) without creating synthetic cash. |
| LP-30 | Designated future advance rent reservations bound strictly to target billing periods; held isolated from past arrears and ordinary credit; automatically consumed upon invoice creation for the designated period. |
| LP-31 | Security deposit ledger (receipts, deductions with reasons, refunds) with independent database trigger (`guard_deposit_entry`) enforcing non-negative held bounds. Paired renewal transfers carry held funds between linked predecessor and successor leases without creating new cash receipts. Corrections follow approved policy R-02: landlords confirm own corrections with reason/audit; staff requests create pending requests requiring landlord approval. Payment reversals append inverse allocations (`direction = -1`) and restore line collectible balances. |
| LP-32 | Comprehensive move-out financial closure. Evaluates all 7 checks (operational inspection + final rent, credit, advance, deposit, authorization, remaining debt). Blocks completion if deposit held balance or advance balance is non-zero, or if checks are unreviewed. Completing move-out atomically transitions lease state to `terminated`, sets `closed_at`, and releases physical occupancy to mark unit vacant. |
| LP-33 | Disabled future payment adapter contract. Provider callback interfaces enforce unique event ID deduplication and idempotency. In launch mode, returns `503 payment_provider_disabled`. Live collection remains disabled. |

## Financial Architecture & Lineage

1. **Authoritative Balances:** The Phase 6 `invoice_balance_projection` zero-allocation preparation has been replaced with actual dynamic aggregation from `payment_allocations` and `invoice_adjustments`. Invoice balances, payment states (`unpaid`, `part_paid`, `paid`, `settled`), and unpaid-rent fee bases are calculated from authoritative lineage; editable paid totals and status shortcuts are strictly excluded.
2. **Approved Example Verified:** Two open invoices of 400,000 and 300,000; cash payment of 800,000 allocated 400,000 to the oldest invoice and 300,000 to the second invoice, leaving 100,000 ordinary tenant credit. A later third invoice of 250,000 consumed the 100,000 credit, leaving 150,000 due. Idempotent retry of the payment command returned the existing receipt without duplicating funds or receipts.
3. **Allocation Precedence (R-05):** Partial payments automatically allocate to rent lines first, then additional charges, then late fees.
4. **Correction Authority (R-02):** Landlords confirm their own refunds, reversals and write-offs with reason and audit trail. Staff requests create a pending financial correction request; staff cannot self-approve; landlord approves or rejects with execution-time version and fund validation.
5. **Deposit Bounds & Renewal Transfers (R-07):** Security deposits are strictly isolated from rent revenue. Deductions require an itemized reason and are bounded by available held funds. Paired renewal transfers use deferrable foreign keys to move held funds across linked renewal leases without generating duplicate cash receipts.
6. **Move-Out Vacancy Gate:** Physical occupancy cannot be released by lease expiry or notice alone. The move-out closure framework evaluates 7 checks; upon authorized completion with explicit residual debt disposition (`paid_in_full`, `written_off`, or `debt_acknowledged`), the lease state transitions to `terminated` and `closed_at` is stamped, making the unit vacant.

## Validation Completed Locally

- **175 automated backend integration tests passed (0 failures):**
  - `apps/api/tests/payments.cjs`: 10 passed (LP-28 through LP-33 core financial operations, R-02/R-05/R-07, concurrency, idempotency, deposits, renewal transfers, move-out closure, provider stub).
  - `apps/api/tests/billing-calculator.cjs`: 13 passed (five-cycle exact arithmetic unit tests).
  - `apps/api/tests/billing.cjs`: 32 passed (invoice posting, catch-up, late fees, adjustments, staff requests).
  - `apps/api/tests/leases.cjs`: 30 passed (lease lifecycle, terms versions, renewals, occupancy protection).
  - `apps/api/tests/tenants.cjs`: 27 passed (tenant profiles, encrypted identity, portal invitations).
  - `apps/api/tests/properties.cjs`: 21 passed (properties, units, sole/joint ownership arrangements).
  - `apps/api/tests/accounts.cjs`: 18 passed (landlord accounts, staff invitations, ownership parties).
  - `apps/api/tests/integration.cjs`: 24 passed (foundation authentication, session revocation, outbox, private files).
- **Backend & Frontend compilation verified:**
  - `npm --prefix apps/api run typecheck` passed (0 errors).
  - `npm --prefix apps/api run build` passed (0 errors).
  - `npm --prefix apps/web run build` passed (Next.js 16 optimized production build passed).
- **Database Backup & Snapshot Verification:**
  - `npm --prefix apps/api run db:backup:verify` passed (exit code 0).
  - Verified **53 tables** (including 11 new Phase 7 tables: `payment_counters`, `payments`, `payment_funds`, `advance_period_reservations`, `payment_allocations`, `payment_refunds`, `financial_correction_requests`, `deposit_entries`, `receipts`, `provider_configs`, `provider_events`).
  - Verified **73 clean private files** and **65 encrypted identity rows**.
- **12 applied database migrations (0001–0012)** with forced row-level security on all domain tables.

## Limitations & Operational Scope

- **No payment provider credentials:** Cash recording is the active method. The extensible payment structure supports bank transfer, mobile money, and card for future phases, but live gateways remain disabled.
- **Simulated Provider Callback:** Confined to LP-33 tests; live collection endpoints return `503 payment_provider_disabled`.
- **Infrastructure & Operational Gates:** Docker remains off this laptop (CR-003). Live hosting, SMTP, Redis, S3, ClamAV, remote CI/CD, and staging environments remain deferred to Phase 10 under CR-003 and R-09.

See [validation.json](validation.json), [API_CONTRACT.md](API_CONTRACT.md), [requirements-coverage.csv](requirements-coverage.csv), [work-packages.csv](work-packages.csv), and [HANDOFF.md](HANDOFF.md).

Stop here for user review. [Phase 8 handoff](HANDOFF.md) records SMS notifications and reliable automation scope without starting it.
