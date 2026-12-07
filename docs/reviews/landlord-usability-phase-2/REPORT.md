# Landlord usability Phase 2

This is phase 2 of the six usability phases. The original project still has 11 phases (0–10). Phases 0–9 were delivered locally, and Phase 10 has a local LP-40 milestone with release gates pending. This work changes neither that count nor those gates.

## 1. Summary

- **Setup.** The Dashboard shows progress above the four summary cards. It opens the existing building, unit, tenant, lease and cash forms directly. It disappears when all five steps are complete or the user dismisses it. “How this works” opens the same guidance as the sidebar.
- **Dashboard.** Cash received, Outstanding rent & charges, Occupancy, Authorized expenses and the Cash collection chart remain on the page throughout setup. While a new account has zero buildings and the checklist is visible, the two empty portfolio panels are collapsed. Dismissing the checklist restores those panels.
- **Needs your attention.** The Dashboard shows the oldest overdue invoices, rent due soon, and upcoming lease endings, with up to five records per list and a “View all” drawer. Overdue rows show the tenant, building, unit, invoice, outstanding amount and days late. The actions open the existing cash command or SMS notice without leaving the Dashboard. “Renew” opens the existing linked renewal form. Pending approval and failed SMS counts appear when the account has staff and the associated count is positive.

## 2. Files and migrations

| Area | Files |
| --- | --- |
| Dashboard API and request validation | `apps/api/src/reports.ts`, `reports-http.ts`, `reports-contracts.ts` |
| Dashboard and client | `apps/web/src/components/landlord-dashboard.tsx`, `dashboard-tasks.tsx`, `landlord-layout.tsx`, `connected.tsx`, `apps/web/src/lib/dashboard-tasks-client.ts`, `notifications-client.ts`, `apps/web/src/app/globals.css` |
| Existing form integration | `apps/web/src/components/property-workspace.tsx`, `tenant-workspace.tsx`, `lease-workspace.tsx`, `finance-workspace.tsx` |
| Coverage | `apps/web/e2e/dashboard-tasks.spec.ts`, `apps/api/tests/mariadb-integration.cjs` |
| Review evidence | This report and the desktop/mobile screenshots. |

The new read endpoint is `GET /api/v1/accounts/:accountId/reports/dashboard/tasks`. There are no database migrations. Source traceability includes LP-39 and REP-001, REP-003 and REP-006. The forms continue to use the existing building, lease, payment, approval and notification commands.

## 3. Before and after click counts

Counts start at the desktop Dashboard and use the [original report convention](../landlord-usability-2026-12-05/README.md#how-to-read-the-counts). “Before” is the current application after Phase 1. The table omits typing and optional changes unless noted. It uses each relevant record from a checklist or Dashboard row.

| Task | Before Phase 2 | After Phase 2 |
| --- | --- | --- |
| Save and activate a sole-owner building | 3 clicks. Buildings, Add building, Save building. | **2 clicks.** Add a building, Save building. |
| Add a unit | 3–5 clicks depending on whether the building and Rental units tab must be selected. | **2 clicks.** Add a unit, Save unit. The checklist supplies the building. |
| Add a tenant with the default contact channel | 3 clicks. Tenants, Add tenant, save. | **2 clicks.** Add a tenant, save. |
| Create and activate a lease without a matching reservation | 6 clicks. Leases, Create lease, choose tenant/building/unit, Save & activate. | **5 clicks.** Create a lease, choose tenant/building/unit, Save & activate. |
| Record the first cash payment | 2 clicks on the default lease, 3 if a different lease must be selected. The landlord types the amount. | **2 clicks.** Record the first payment, Record cash payment. The landlord types the amount. |
| See which tenants are overdue | 2 clicks. Invoices, then Overdue. | **0 clicks** for the first five. **1 click** for View all. |
| Record an overdue payment for the tenant already identified | 2–3 clicks to post from Dashboard via Cash records, plus any invoice review and manual amount entry. | **2 clicks.** Record payment, Record cash payment. The amount and lease are supplied. |
| Send a rent reminder | 2 clicks from Dashboard to send through Notifications, with a manually entered recipient and message in the baseline flow. | **2 clicks.** Send reminder, Send reminder. The tenant contact and editable message are supplied. |
| Open the linked renewal form | 3 clicks. Leases, Open lease, Create linked renewal. | **1 click.** Renew on the matching lease row. Reviewing and saving the renewal use the existing form. |
| Open guidance | 1 click using the sidebar button on desktop. | **1 click** using How this works. The sidebar entry remains available. |

## 4. Screenshots

See the [desktop and mobile screenshot index](SCREENSHOTS.md). The original [usability review screenshots](../landlord-usability-2026-12-05/screenshots.md) also show the former finance and notifications entry points.

## 5. Tests

Six browser cases cover the empty mobile Dashboard, dismissal across reload, all five setup shortcuts, overdue paging and payment, editing and sending the reminder through its API contract, renewal and read-only access. The MariaDB lifecycle test now checks live setup data, authoritative unpaid balance, overdue days, the upcoming query, paging, and denial outside the landlord principal's role.

| Check | Result |
| --- | --- |
| Dashboard browser suite | 34 passed. The six Phase 2 cases also passed on the final build. |
| Landing browser suite | 8 passed against the locally served production export. |
| Dashboard and API unit checks | 75 passed, with both type checks passing. |
| MariaDB smoke and integration | 15 passed on a newly migrated local test schema. |
| MariaDB billing stages A, B, C and E | 14 passed on local test schemas. |
| Billing and reports calculators | 20 passed. |
| Builds | Dashboard and API production builds passed. |
| Connected local review | Created a unit and tenant, activated a lease, issued an invoice, opened the editable reminder, and posted the prefilled rent payment. The checklist disappeared after the posted payment. The linked renewal drawer also opened from the Dashboard. |
| Legacy browser suite | The first historical fixture timed out while signing in. The configured stop-on-failure left 46 tests unrun. The legacy PostgreSQL suite also remains unverified. |

## 6. Scope and deviations

- The general Cash records form and Dashboard header “Record cash” action follow their existing paths. The payment shortcut uses the cash form only for the matching invoice or first setup payment. Existing oldest-first allocation still applies, including where the selected lease has several unpaid invoices.
- Pending approvals counts cover the two landlord approval queues with working review screens, expenses and invoice corrections. The backend-only financial correction workflow does not have a landlord review screen in this phase.
- Review captures use synthetic data. SMS submission was verified against a browser test fixture. No external message was sent during capture.
- The local API responds to the Dashboard and signup requests. Its full readiness check still reports a pending dependency.

## 7. Assumptions and questions

- Checklist progress is derived from a non-archived building, active unit, non-archived tenant, active lease and posted payment. Dismissal is stored per user and account in the current browser. If several buildings are available for the first unit, the checklist chooses the oldest active building, falling back to the oldest remaining building. The normal Buildings entry point still offers explicit selection.
- Attention lists use the account's local date and include all account currencies, with each amount labeled in its own currency. The Dashboard currency and reporting month still apply to the metrics and chart. “Rent due soon” includes today and the following six days. Lease endings use the existing 90-day review window and show the last calendar day of the lease.
- “Overdue” uses the issued invoice's due date and remaining balance. The due-day alert does not change the late fee or grace-period rules. Tasks show one row per unpaid invoice, so a tenant can appear more than once.
- Failed messages and awaiting approval are suppressed for accounts without an active or invited accountant or assistant, as requested. Tenants without an eligible SMS number retain the overdue row and have a disabled reminder action.

## 8. Permissions, functionality and retained history

The task read is restricted to the current operating landlord on the active account. Each shortcut still calls the existing account-scoped command, with its current role, plan, confirmation, validation and audit rules. No existing workflow, permission check, audit record or ledger behavior was removed. Work stops at Phase 2 and remains local.
