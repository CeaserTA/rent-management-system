# Phase 6 billing API contract

Delivery overlay for LP-25–LP-27; requirements BILL-001–BILL-016 and the retained lease terms rules. Approved source specifications remain unchanged. The generated local OpenAPI document is available at http://127.0.0.1:4000/api/openapi.json.

All routes below use /api/v1/accounts/:accountId. Authentication, the selected account context, current membership/link version and execution-time grants apply before access or replay. Foreign and inaccessible invoice identifiers return 404; co-owner invoice access is denied even with an injected invoice grant. Tenants read only their own committed lease invoices; staff require explicit account/property/committed-lease invoice permissions.

| Method | Relative route | Contract |
| --- | --- | --- |
| GET | /invoices/capabilities | Current read/generate/manage/correct capabilities; principal decision authority is separate. |
| GET | /invoices | Filters: after, leaseId, tenantId, propertyId, documentState, paymentState, delinquency, from, to. Property-local due-date range, inclusive; filters apply before pagination. |
| GET | /invoices/:invoiceId | Issued snapshot, immutable lines, approved adjustments, balance and independent state dimensions. Internal correction reasons/requests omitted for tenants. |
| GET | /invoices/:invoiceId/calculation | Original anchor, effective immutable term, period, scheduled issue date, actual issue date, due/grace, timezone, precision and rounding/proration details. |
| POST | /invoices/:invoiceId/charges | description, positive decimal-string amount, confirmed:true. New immutable extra-charge line; original rent remains unchanged. |
| POST | /invoices/:invoiceId/correction-requests | kind, lineId, signedAmount, reason, confirmed:true. Principal confirmation applies immediately; authorized staff create a pending request. |
| POST | /invoices/:invoiceId/correction-requests/:requestId/decision | decision apply/reject, reason, confirmed:true. Current landlord principal only. Applying rechecks target version and amount bounds; stale requests can be rejected. |
| GET | /billing/runs | Scoped durable per-lease billing activity; after cursor, at most 100 records. |
| POST | /billing/run | confirmed:true and optional afterLease cursor. At most 20 authorized committed leases; nextAfter permits full traversal. |
| POST | /leases/:leaseId/billing | confirmed:true. Manual idempotent generation/fee catch-up for one authorized committed lease. |

POST requests require Idempotency-Key. Charge/correction/decision requests also require If-Match with the invoice version. Unknown fields and caller-supplied account bindings, calculation snapshots, invoice dates, paid amounts or status edits are rejected. Missing confirmation, reason, precision, stale versions and incompatible permissions do not silently succeed. After a timeout, reuse the same idempotency key with the unchanged request.

Correction kinds are adjustment, fee_waiver, void and waive. An adjustment supplies lineId and a signed nonzero decimal-string signedAmount; other kinds require both fields null and derive their offsetting lines. Original amounts never change. Negative adjustments cannot overdraw a line; void/waive bring collectible charges to zero. Staff cannot approve their own requests or obtain principal authority through a permission grant.

Invoice numbers are unique within the landlord account; canonical periods are unique per account/lease/index/start. The database rechecks committed effective terms, bindings, calendars, issue eligibility, proration, immutable history, grace and fee lineage. Activation, amendments and billable work changes use the same transaction/outbox boundary.

Five cycles use the original anchor with calendar clamping. Periods are half-open; scheduled issue date is seven days before period start, while actual issue date records posting. Weekly rent is due at period start; longer cycles use the configured due day clamped in the period-start month. Late activation catches up eligible periods. Each transaction posts at most 100 periods and leaves durable continuation work. Pending future work resumes on the next relevant property-local day.

Late fees are fixed or a percentage of unpaid rent after grace, excluding additional charges and fees. Original configured terms determine the rule. The permanent assessment marker remains after fee waiver and even when rounding produces zero. Retries never reassess it.

Money is a decimal string backed by integer minor units with currency precision and half-up rounding. States are independent: document issued/void/waived; payment unpaid/part_paid/paid/settled; delinquency upcoming/due_today/within_grace/overdue/none. Zero collectible after correction is settled, without asserting cash was received.

Payment allocations are not implemented in Phase 6. The database projection explicitly has net allocated zero; paymentsImplemented:false is returned. Real partial/paid allocation integration, cash receipts, credits, deposits and financial move-out closure remain Phase 7. Pure status-calculator tests do not establish integrated payment acceptance.

Development uses native durable polling (BILLING_ENGINE=native, BILLING_POLL_MS default 60000). Production defaults to disabled until explicitly configured. Outbox integration is implemented and tested with a transport fixture; actual Redis/BullMQ acceptance remains deferred. Do not run two scheduling paths in production without its release checks.
