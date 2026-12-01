# Handoff to Phase 7 — not started

Phase 5 was explicitly approved by the user. Phase 6 LP-25–LP-27 is delivered for review; stop here until the user authorizes Phase 7.

**11 phases total (0–10): 7 software deliveries locally (0–6), 4 remain (7–10).** Integrated live operational gates remain separate and unpassed.

Next authorized scope will be Phase 7, in dependency order: LP-28 cash receipts, funds and allocations; LP-29 cash wizard, receipt and ordinary credit automation; LP-30 designated future advance rent; LP-31 refund/reversal/write-off and deposit ledger, including paired renewal transfers; LP-32 move-out financial closure/vacancy gate; LP-33 disabled future payment adapter contract (no live online collections). Read the exact current backlog/source requirements and final policies before implementing those packages.

The invoice_balance_projection currently sets allocated minor units to zero because no payment module exists. Replace this preparation with actual valid allocation/reversal lineage, atomically enforcing account/lease/currency and collectible bounds. Never add an editable paid amount or status shortcut. Invoice status/late-fee bases must then derive current valid allocations and approved adjustments. Test part-paid and overdue together, allocation precedence, precision, reversals, concurrency and credit separately from designated advance funds. The Phase 6 pure calculator scenarios are not payment integration evidence.

Original rent_invoices, billing_periods, invoice_lines, adjustment history and late_fee_assessments are immutable. Preserve canonical uniqueness and the permanent per-invoice late-fee marker, including after waiver or a zero-rounded fee. Current correction code is invoice-only; extend it carefully for actual payment/refund/deposit/write-off authority and lineage. Principal confirmation with reason is required; staff requests cannot self-approve. Recheck source version/current scope on execution, not just UI state.

Use committed base_terms_id and effective amendments; prospective current_terms_id is not automatically today's term. Posted future periods block incompatible new amendments rather than rewriting history. New money must never alter saved calculation snapshots or revive void/waived invoices accidentally. Keep property-local dates and exact currency precision; no conversion or online collection.

A contract end alone does not release physical occupancy. Phase 5 expected deposit accounts are contractual only. Six financial move-out checks and final closure remain blocked. Replace those guards only with actual reviewed balances, required approvals, explicit residual debt disposition and atomic vacancy/inspection/repair rules. Renewal transfer requires paired deposit-ledger lineage with no duplicate income or fabricated receipts.

Keep tenant views bound to tenant_id and actual account context. Internal correction reasons and staff requests stay private; co-owner property percentages do not grant sensitive tenant/invoice/cash access. Retain the delayed-response context guard and current-scope checks before idempotent replay.

Applied migrations 0001–0011 are immutable; use new migrations. Reuse the consistent-snapshot local backup verifier and add new ledger tables to restore coverage. Preserve all approved sources/archives. Docker remains off this laptop. Hosting, SMTP/Redis/S3/ClamAV, remote CI, image packaging, staging/load, offsite restore and independent key recovery stay final-phase checks under CR-003/R-09.
