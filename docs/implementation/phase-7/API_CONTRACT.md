# Phase 7 Payments, Deposits and Move-Out Closure API Contract

Delivery overlay for LP-28–LP-33; requirements PAY-001–PAY-018, DEP-001–DEP-008, MOVE-001–MOVE-009, and final policies R-02, R-05, R-07. Approved source specifications remain unchanged. The generated local OpenAPI document is available at http://127.0.0.1:4000/api/openapi.json.

All routes below use `/api/v1/accounts/:accountId`. Authentication, active account context, current membership/role version and execution-time grants apply before access or command replay. Anonymous, cross-account and unauthorized requests return 401 or 403. Missing or mismatched resource identifiers return 404. All mutating commands require `Idempotency-Key`.

## 1. Payments and Allocations (LP-28, LP-29, LP-30)

| Method | Relative Route | Description & Parameters |
| --- | --- | --- |
| POST | `/payments/cash` | Records a cash payment with exact currency precision. Generates a unique receipt (`REC-000001`). Allocates funds oldest-invoice first; line precedence: rent, other charges, then late fees (R-05). Overrides require explicit permission. Excess funds remain as unallocated credit (R-07). Body: `tenantId`, `leaseId`, `amount`, `paidAt`, `reference` (optional), `notes` (optional), `allocationOverrides` (optional). |
| POST | `/payments/apply-credit` | Consumes available unallocated ordinary credit against open invoices for the same tenant, property and currency. Body: `fundId`, `confirmed: true`. |
| POST | `/payments/advance` | Reserves cash as designated future advance rent for specified billing period start dates. Bounded to designated periods; does not sweep past arrears. Body: `tenantId`, `leaseId`, `amount`, `paidAt`, `periods: string[]`, `reference` (optional), `notes` (optional). |
| POST | `/payments/refund` | Refunds unallocated payment funds. Under final policy R-02, landlord confirmations execute immediately; staff requests create a pending financial correction request requiring landlord approval. Body: `fundId`, `amount`, `reason`, `confirmed: true`. |
| POST | `/payments/reverse` | Reverses an existing payment, appending inverse allocation records (`direction = -1`) and restoring line collectible balances. Under R-02, landlord confirms directly; staff creates a pending request. Body: `paymentId`, `reason`, `confirmed: true`. |
| POST | `/payments/correction-requests/:requestId/decision` | Principal decision (`apply` or `reject`) on a pending financial correction request. Rechecks source version, authority and available fund bounds at execution time. Body: `decision: 'apply' \| 'reject'`, `reason`, `confirmed: true`. |
| POST | `/payments/provider-callback` | Standardized provider callback interface (LP-33). Checks idempotency and event uniqueness. In launch mode, returns `503 payment_provider_disabled`. Live collection remains disabled. Body: `provider`, `externalEventId`, `payload`. |

## 2. Security Deposit Ledger (LP-31)

| Method | Relative Route | Description & Parameters |
| --- | --- | --- |
| GET | `/deposits/leases/:leaseId` | Returns deposit account summary: expected amount, held balance, received total, deductions total, refunds total, and itemized ledger entries. |
| POST | `/deposits/entries` | Records a deposit ledger transaction (`receipt`, `deduction`, `refund`). Validates currency precision. Held balance is guarded by database trigger (`guard_deposit_entry`) to prevent negative held funds. Deductions require a reason. Body: `depositAccountId`, `entryKind`, `amount`, `occurredAt`, `reason` (required for deductions), `reference` (optional). |
| POST | `/deposits/transfers/renewal` | Executes a paired renewal deposit transfer between adjacent linked leases (`transfer_out` on predecessor, `transfer_in` on successor). Enforces mutual deferrable foreign-key pairing. Carries held funds forward without creating a new cash receipt. Body: `fromDepositAccountId`, `toDepositAccountId`, `amount`, `occurredAt`, `confirmed: true`. |

## 3. Move-Out Financial Closure & Vacancy Gate (LP-32)

| Method | Relative Route | Description & Parameters |
| --- | --- | --- |
| GET | `/move-outs/leases/:leaseId/checks` | Evaluates all 7 move-out checks: 1 operational (`inspection`) and 6 financial (`final_rent`, `credit`, `advance`, `deposit`, `authorization`, `remaining_debt`). Returns each check state (`passed`, `blocked`, `needs_review`) and remaining balances. |
| POST | `/move-outs/leases/:leaseId/complete` | Authorized financial closure. Validates that all 7 checks are reviewed and passed, actual vacating date is recorded, deposit held balance is 0, advance balance is 0, and residual debt is explicitly resolved (`paid_in_full`, `written_off`, or `debt_acknowledged`). Atomically transitions lease state to `terminated` and sets `closed_at`. Releases physical occupancy, marking unit vacant. Body: `actualVacatingOn`, `outcome: 'clean' \| 'damages_deducted' \| 'disputed' \| 'defaulted'`, `residualDebtDisposition`, `notes` (optional), `confirmed: true`. |

## 4. Financial & Architectural Invariants

- **Exact Arithmetic:** All monetary amounts are handled as decimal strings and integer minor units matching configured currency precision (e.g. 0 decimals for UGX, 2 for USD).
- **Lineage & Balances:** `invoice_balance_projection` derives net charges, net allocations, balance due, unpaid rent, and late fees dynamically from `payment_allocations` and `invoice_adjustments`. No editable paid shortcuts exist.
- **Audit & Outbox:** Every financial mutation emits append-only audit events and transactional outbox entries.
- **Immutable History:** Payments, funds, receipts, allocations and deposit entries cannot be updated or deleted. Database triggers (`receipt_immutable`, `fund_immutable`, `allocation_immutable`, `phase7_immutable`) enforce append-only history.
- **Provider Isolation:** Live payment gateway integrations remain disabled. Provider callback interfaces reject live processing with `503 payment_provider_disabled`.
