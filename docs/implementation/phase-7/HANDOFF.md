# Handoff to Phase 8 — not started

Phase 6 was previously approved. Phase 7 LP-28–LP-33 is delivered for review; stop here until the user authorizes Phase 8.

**11 phases total (0–10): 8 software deliveries locally (0–7); 3 remain (8–10).** Integrated live operational gates remain separate and unpassed.

## Delivered in Phase 7

1. **Cash Receipts & Allocations (LP-28, LP-29):**
   - Exact monetary arithmetic, unique receipts, payment source funds, and multi-invoice allocations.
   - Oldest open invoice allocated first; line precedence: rent, other charges, then late fees (R-05).
   - Ordinary tenant credit carryforward within the same account, tenant, property, and currency (R-07).
   - Authoritative dynamic invoice balances derived from `payment_allocations` and `invoice_adjustments`.
2. **Designated Advance Rent (LP-30):**
   - Future period reservations kept strictly isolated from arrears and ordinary credit; automatically consumed upon invoice creation for the target period.
3. **Security Deposit Ledger & Corrections (LP-31):**
   - Separate deposit ledger with receipts, deductions (with reasons), and refunds.
   - Database trigger `guard_deposit_entry` guarantees held balance cannot become negative.
   - Paired renewal transfers carry held funds between predecessor and successor leases without generating synthetic cash receipts.
   - Landlord confirms own refunds, reversals, and write-offs with reason/audit (R-02); staff requests require landlord approval.
4. **Move-Out Financial Closure & Vacancy Gate (LP-32):**
   - Comprehensive review of 7 checks (inspection + final rent, credit, advance, deposit, authorization, remaining debt).
   - Atomic lease termination, setting `closed_at` and releasing physical occupancy to make the unit vacant.
5. **Payment Provider Contract (LP-33):**
   - Extensible provider contract with idempotent callback verification; live collection disabled in launch mode (`503 payment_provider_disabled`).

## Next Authorized Scope: Phase 8

Next scope is **Phase 8 — SMS notifications and reliable automation**, consisting of work packages:
- **LP-34:** SMS account credentials/sender and adapter (chosen provider, test allowlist, sender/credential scope, callback verification).
- **LP-35:** Reminder schedules, delivery attempts and retries (account-scoped events, balance recheck, unknown outcome handling, controlled retry via outbox).

### Critical Phase 8 Invariants & Boundaries

- **Account Isolation:** SMS credentials, sender IDs, templates, and recipient phone numbers must be strictly isolated to the landlord account.
- **Test Allowlist & Synthetic Senders:** Do not send live SMS messages to real phone numbers. Use an isolated test adapter or explicitly allowed synthetic test recipients.
- **Balance Recheck Before Send:** Before dispatching an overdue or rent reminder, re-check current invoice balances dynamically against `payment_allocations`. Never send notices for settled or paid invoices.
- **Reliable Automation:** Use the existing transactional outbox and worker architecture. Deduplicate delivery attempts and handle transient provider outages gracefully.
- **Operational Gates:** Docker remains off this laptop (CR-003). Live SMS provider credentials and hosting remain operational gates under R-09 and CR-003.

DO NOT START Phase 8 until the user explicitly reviews Phase 7 and authorizes Phase 8.
