# Handoff to Phase 6 — not started

Phase 4 approval is recorded separately. Phase 5 LP-21–LP-24 delivers local leases/terms/occupancy/documents/renewal/amendment and operational move-out preparation. Stop after Phase 5 until the user continues.

**11 phases total (0–10): after Phase 5 verification, 6 software deliveries (0–5), 5 remain (6–10).** Live operational gates remain separate and unpassed. No Phase 6 code or invoices are introduced by this handoff.

Next, when authorized:

| Order | Package | Required behavior |
| --- | --- | --- |
| 1 | LP-25 | Five-cycle billing calculator, original anchors, leap/short-month dates, explicit proration, seven-day issue lead and exact currency rounding. |
| 2 | LP-26 | Canonical invoice posting/lines, calculation snapshot, uniqueness, grace checks and permanent one-time late-fee marker. |
| 3 | LP-27 | Account/tenant invoice views and corrections, scheduled/catch-up runs and idempotency. |

Reuse actual committed leases and the immutable base_terms_id plus amendment versions, ordered by effective date. current_terms_id is the latest recorded version, which may be prospective; it is not automatically the effective term today. Draft negotiation versions must never become billable terms. Retain property-local dates, original anchor and explicit proration choice. Lease-schedule preview is nonposting preparation; Phase 6 must independently validate the actual posting calculator and immutable invoice snapshots.

Lease state is projected as scheduled/active/expired from the property calendar. An expired contract may still have physical occupancy; this is not permission to invoice indefinitely without the agreed period and closure rules. A linked renewal is a separate lease with an adjacent boundary and unique committed predecessor link; avoid duplicate billing across it.

Wire activation/amendment and scheduled runs to idempotent invoice generation/catch-up in the authorized billing phase, using the existing transactional outbox and restricted job context. No queue-double/native preview establishes live Redis/BullMQ acceptance.

Current versions are optimistic lease versions; all mutation routes authorize current scope before replay. Files have actual private lease parents. A tenant context binds tenant_id; email/name and a membership role never substitute for that link. Retain the context guard and committed-only tenant terms view.

LP-31/LP-32 remain Phase 7: deposit receipts/deductions/refunds/paired renewal transfer, credit/advance/debt review, approved financial correction and actual move-out completion/vacancy. deposit_accounts currently retain only the initial contractual expectation; effective expectation is derived from immutable terms. Never turn null held/outstanding values into a claimed zero ledger.

Move-out evidence/checks are prepared, with six financial checks blocked. Replace the Phase 5 financial completion guards only when actual financial balances, source versions, required approvals and explicit residual debt disposition can be checked atomically. Preserve actual vacating and inspection/repair holds. Completed historical leases must stay visible to their explicitly linked tenant under the later read-only closure policy.

Applied migrations 0001–0009 are immutable; use new migrations. Preserve all approved source specifications/archives. Docker stays off this laptop. Hosting, live providers/scanning/delivery, staging, independent key recovery, image packaging, CI/security/load and release gates remain final-phase work under CR-003/R-09.
