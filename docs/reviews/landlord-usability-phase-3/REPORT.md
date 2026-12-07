# Landlord usability Phase 3

Phase 3 of six usability phases. The original project tracks 11 phases (0–10). Phases 0–9 were delivered locally, and Phase 10 has a local LP-40 milestone with release gates pending. This follow-up leaves that delivery record in place.

## 1. Summary

- **One payment form.** Cash records, the Dashboard's **Record cash** button, the setup checklist, overdue tasks and invoices use the same form. Lease options come from the current lease records and display the tenant, building and unit. The form shows the lease's total amount due, its oldest unpaid invoice and any overpayment credit.
- **Payment defaults.** General entry starts with the lease balance. From an invoice, the amount starts at that invoice's balance. The date defaults to today in the account's timezone, and the amount remains editable. **Pay full balance** fills in the whole lease balance. **Use overpayment credit** appears when there is credit available to apply.
- **Payment methods.** **Cash**, **Mobile money** and **Bank transfer** are available, with Cash as the default. The method is saved with the payment and its receipt snapshot, and appears in Cash records, the Dashboard's recent receipts, receipt PDFs and register exports.
- **Invoice actions.** Open invoice rows and details offer **Record payment** where the user can record for the lease. On success the form reports the tenant, amount, receipt number and applicable invoice balance and status. The invoices refresh in place.

## 2. Files and migrations

| Area | Files |
| --- | --- |
| Payments API | `apps/api/src/payments.ts`, `payments-http.ts`, `payment-contracts.ts`, `payment-methods.ts` |
| Shared method choices | `apps/api/src/parking.ts`, `apps/web/src/components/parking-workspace.tsx`, `apps/web/src/lib/payment-methods.ts` |
| Payment form and launch points | `apps/web/src/components/record-payment.tsx`, `finance-workspace.tsx`, `invoice-workspace.tsx`, `landlord-dashboard.tsx`, `connected.tsx`, `apps/web/src/app/globals.css` |
| Client and date formatting | `apps/web/src/lib/finance-client.ts`, `display.ts` |
| Tests | `apps/api/tests/mariadb-integration.cjs`, `apps/web/e2e/payment-entry.spec.ts`, `apps/web/e2e/dashboard-tasks.spec.ts`, `apps/web/e2e-foundation/landlord-dashboard.spec.ts` |
| New MariaDB migration | `apps/api/mariadb/migrations/0024_rent_payment_methods.sql` |
| New PostgreSQL migration | `apps/api/prisma/migrations/0027_rent_payment_methods/migration.sql` |

The migrations expand the allowed values on the existing payment method column and add a Cash default. Existing cash receipts and snapshots retain their values. The scope traces to PAY-004, PAY-007 and PAY-008 in LP-28 and LP-29.

## 3. Before and after click counts

The table uses the [baseline counting convention](../landlord-usability-2026-12-05/README.md#how-to-read-the-counts). Counts exclude typing and optional field changes.

| Task | Before Phase 3 | After Phase 3 |
| --- | --- | --- |
| Post a full payment while reviewing an overdue invoice row or detail | 2 clicks when the Cash records form already selects the intended lease, or 3 with a lease choice. The landlord leaves Invoices and types the balance. | **2 clicks.** Record payment, then Confirm payment. The lease, amount and date are supplied. |
| Record through the Dashboard header | 2–3 clicks. Record cash navigates to Cash records, then submit with the intended lease selected. The landlord types the amount. | **2 clicks** on the preselected lease or **3** after choosing another. The form opens over the Dashboard and supplies the lease balance. |
| Record a partial payment from an invoice | 2–3 clicks through Cash records, with the amount typed manually. | **2 clicks**, with the partial amount typed before confirming. |
| Change payment method | Cash was the only rent receipt method. | **1 additional selection** to choose Mobile money or Bank transfer. |
| Apply existing credit with the intended lease selected | 1 click. Apply ordinary credit appeared regardless of available credit. | **1 click.** Use overpayment credit appears when the lease has usable credit. |

## 4. Screenshots

[Before-and-after desktop and mobile screenshots](SCREENSHOTS.md) show the actual connected screens with synthetic data. The before captures use the local Phase 2 build on the same account workflow.

## 5. Tests

Six new browser cases cover two-click invoice payment in the account timezone, partial payment from invoice details, overpayment credit and the Cash records method label, the Dashboard drawer and safe request replay, the oldest-first result when a later invoice starts the form, and scoped availability of the invoice action. Two existing Dashboard payment cases now exercise the shared form. The MariaDB lifecycle test covers method validation, the authoritative balance and credit, explicit Cash replay, preserved cash receipts, PDF method text and CSV exports.

| Check | Result |
| --- | --- |
| Dashboard and API type and unit checks | 75 unit tests passed, and both type checks passed. |
| Dashboard browser suite | 40 passed. All 12 payment and Dashboard cases also passed on the final build. |
| Landing browser suite | 8 passed against the locally served production export. |
| Billing and reports calculators | 20 passed. |
| MariaDB smoke and integration | All 15 passed on the final fresh-schema run with migration 0024. The targeted payment and export regression also passed on the existing test schema after upgrading it to 0024. |
| MariaDB billing stages A, B, C and E | 14 passed on isolated test schemas with migration 0024. |
| Production builds | Dashboard and API builds passed. |
| Connected local review | Posted UGX 200,000 by Mobile money against an overdue UGX 450,000 invoice. The app reported Partly paid and UGX 250,000 remaining. Then posted the remaining balance from the invoice in two clicks, recorded a Bank transfer overpayment, and verified “Bank transfer” in the downloaded receipt PDF. |
| Legacy browser and PostgreSQL checks | The historical browser run stopped on its first fixture sign-in after a 45-second timeout. The remaining 46 tests and the PostgreSQL migration are unverified in this environment. |

## 6. Scope and deviations

- A payment started from a newer invoice still goes to the oldest unpaid invoices first. The drawer explains the order when it sees an older balance. The confirmation can name both the first invoice that received funds and the invoice used to open the form. This preserves the existing ledger rule.
- An existing payments method column already served the original cash receipts. Expanding its allowed values avoided adding a second field. These methods describe how the landlord received a manual payment. The existing refund and deposit rules are unchanged.
- The local MariaDB migration runner initially stopped because five older SQL files had different Windows line endings from the bytes recorded in its journal. The local files were matched to their recorded checksums before running the migrations. The old SQL and migration journal were preserved. The earlier pending RWF migration and the new payment-method migration then applied locally.
- The local API's full readiness check still reports a pending dependency. The connected payment and export checks ran against the local database.

## 7. Assumptions and questions

- The general payment form preselects the first active recordable lease by tenant, building and unit. The list includes eligible closed leases. A start date distinguishes options with identical tenant, building and unit names.
- **Pay full balance** means the full balance for the selected lease, including when a specific invoice opened the form. The first amount in an invoice shortcut is the selected invoice's remaining balance.
- Available overpayment credit follows the existing tenant, building and currency matching rules, including eligible credit from an earlier lease.
- Account-local today is used for the entry default. Changing the payment date remains possible with the existing date validation.
- Invoice actions require both an issued document with a positive balance and an active or closed lease that the existing payment command accepts.

## 8. Permissions, functionality and retained history

The existing authenticated payment command posts all three methods. Staff and tenant access still use the existing role and account boundaries, and lease lookups remain within the current account. Posting, overpayment credit, allocation order, receipt snapshots, audit records and export authority continue through their existing code paths. This phase remains local.
