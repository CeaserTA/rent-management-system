# 7. Data relationships and dependencies

| Record | What it belongs to or references | User-facing dependency or automatic result |
| --- | --- | --- |
| Landlord account | Principal login, account membership, default currency/timezone/locale, subscription, operating landlord ownership party | Signup creates the principal context, initial party and trial. Account selection loads only authorized records and changes the visible context. |
| Ownership party and arrangement | Ownership parties belong to the account. An arrangement belongs to a building and contains one or more effective shares. | No building activation without applicable committed 100% coverage. Adding a party alone does not give sign-in access. An earlier committed arrangement may be closed on a succeeding effective date without overwriting its original history. |
| Building | Landlord account, currency, timezone, address, floors, parking capacity | Building creation starts in Draft. Units and expenses require the parent building. Building currency supplies unit and relevant transaction/report currency. Deletion is conditional on dependencies, with archive available for permitted records. |
| Rental unit | Exactly one building, rent and deposit defaults, active/archived state | Units in the selected building populate the lease form. State and active-unit cap gate creation/use. Reservation and lease occupancy derive unit availability. Changing unit defaults leaves issued contractual and financial terms intact. |
| Reservation | Available unit, time interval, hold expiry and optional underlying tenant binding where supported | A current hold can mark the unit Reserved. Once expired it does not confer a current hold. Activation can convert a compatible eligible hold. Overlapping physical use and incompatible reservations can block activation. |
| Tenant | Account profile, contact details, private identifiers/files, optional invited login | May exist before a lease. Lease creation selects both tenant and unit. An invitation connects its specific login to its own tenant context and can later be revoked. |
| Lease and terms | Account, tenant, building, unit and currency, immutable terms history, optional previous lease | Activation commits eligible terms, creates lease occupancy and a deposit ledger expectation, and schedules/queues billing eligibility. Future amendments preserve prior issued invoices. Linked renewal uses predecessor lineage and begins at the predecessor’s end date. |
| Invoice and charge | One lease and billing period with account/tenant/unit/building/currency lineage | Posted billing creates canonical invoice and immutable calculation details. Separate records capture later additional charges, late assessment, adjustments and approvals. Remaining balance follows ledger allocations, document state and corrections. |
| Cash payment | Received cash, account, tenant, lease, building, currency, receipt | Posting assigns a receipt, records allocation and can leave ordinary credit. Allocations update collectible balances and due/payment displays. Deposit receipts and parking payments use different ledgers. |
| Security deposit | Lease deposit account and signed history | Activation establishes expected amount. Cash receipt, deduction and refund update held balance. Renewal carryover, where invoked by the backend, transfers matching amounts between linked deposit ledgers without new cash. Closure checks held funds. |
| Expense | Building, account, currency, category, dates and recording/authorization history | Landlord-authorized posting contributes to authorized spending. Staff submission can become a pending approval. Issued report calculations distinguish authorized expense from a pending or reversed request. |
| Move-out review and closure | Active lease, inspection/keys/actual vacating data, current financial checks, debts and deposit disposition | Operational review stores evidence without releasing the unit. Successful financial closure terminates the lease and releases occupancy. |
| Parking booking and payment | Building parking capacity, tenant, count and price, booking dates; payment references booking | Bookings consume parking capacity in their effective state/dates. Tenant self-booking uses allowed linked building and configured default rate. Parking payment history is separate from rent invoices/cash. |
| Notification / private file / support ticket | Account plus applicable recipient, source invoice/payment, authorized parent or ticket identity | Scope and history remain linked. A failed scan/delivery does not count as a clean file/delivered message. Support replies are stored on the same ticket. |
| Report snapshot | Account, authorized building or all, period, type and immutable output/version | Exports use filters and authorized data. Issued snapshots retain stored content, revision and hash. |
| Maintenance | No user-facing maintenance record entity in the connected application | No building, unit or tenant maintenance task relationship is exposed. |

Sources. [Building and reservation service](../../../apps/api/src/properties.ts), [tenant service](../../../apps/api/src/tenants.ts), [leases](../../../apps/api/src/leases.ts), [billing](../../../apps/api/src/billing.ts), [payments and move-out](../../../apps/api/src/payments.ts), [parking](../../../apps/api/src/parking.ts), [reports](../../../apps/api/src/reports.ts).

# 8. Notifications and automation

| Automatic behavior | Trigger and observable result | What a user can configure or trigger |
| --- | --- | --- |
| Trial creation and aging | Successful self-serve signup creates a finite trial for the selected plan and period. The reviewed relational implementation uses admin-configured `trial_days`. Past-due grace and access rules affect availability when the period elapses. The workspace can show a trial/expired banner. | Landlord picks offer and billing preference. Platform administrator controls trial days, grace, capacity thresholds and plan/payment-reference actions. No automatic subscription charge. |
| Occupancy and reservations | Vacancy, reservation and occupancy are derived from current permitted intervals and closures. Holds expire at their scheduled hold time. | Landlord sets dates/expiry, cancels or converts eligible holds, activates leases and completes move-out. |
| Rent schedule and invoices | The active committed terms generate canonical periods and previews. The processor follows the original anchor, property-local dates and a seven-day scheduled issue lead. Where native scheduling is enabled, polling or the configured database-cron path processes due work. Existing issued calculations stay recorded. | Lease cycle, dates, amount, due rule, grace, proration and terms. An authorized user can run eligible billing or retry a lease run in “Billing runs.” Production scheduler execution was not observed. |
| One-time late fee | A configured fixed or percentage fee is assessed once for a qualifying invoice after grace on eligible unpaid rent. Fee processing participates in billing. The applied/waived history is kept. | Rule and value are lease terms. Use authorized invoice correction for eligible adjustments or waivers. |
| Allocation and balances | Posting cash applies ordinary funds to open eligible lines and updates invoice payment status from allocations. Overpayments can become ordinary credit. Eligible designated advances are consumed through their target-period billing flow. | Enter amount/date/reference in Cash records. “Apply ordinary credit” can be triggered manually. Some underlying ledger operations do not have a control in the connected landlord workspace. |
| Payment-receipt SMS attempt | The cash-posting service can invoke payment receipt notification using an eligible tenant/phone and configured SMS driver. The Notifications view reports the attempt/delivery state. | Driver, sender, approved test numbers and status where authorized. The payment screen does not ask whether to send an SMS per receipt. |
| Rent reminder evaluation | The evaluation service calculates upcoming, due, in-grace and overdue candidates, suppresses ineligible or already settled invoices, rechecks outstanding balance, and deduplicates schedule keys. The connected UI calls it through “Run due reminders now.” | The due/grace basis comes from lease terms. The reviewed one-shot cron and API timer do not call the SMS evaluation service. An independent production scheduler was not verified. |
| Manual SMS and retries | Manual send creates a message attempt and invokes dispatch; eligible failed entries allow retry. A provider callback can update delivery state. | Enter recipient/message, configure SMS or retry failed row. Test driver is limited to approved numbers. Real provider dispatch was not exercised. |
| Invitation and password-reset delivery work | Eligible account/tenant invitation or password reset creates bounded delivery work. The configured service polls or a database-cron job processes it. Development spool and SMTP modes exist; returned setup links can be shared manually when exposed. Password-reset response is generic. | Intended recipient and permitted invitation options; runtime transport is configured outside the ordinary landlord UI. A capture did not send real email. |
| Secure file scanning | Upload creates private file metadata and a scan outcome; only appropriate clean/readable states allow access or attachment. Scans may be unavailable in the runtime. | Attach a supported file, review state, use retry where exposed. |
| Notifications inside the browser | Actions display inline notices or alerts on their page. Building activation uses a dismissible, timed success notification. Session expiry can redirect the user to sign-in. | “Dismiss notification” for the activation alert and “Dismiss trial banner” for the trial message. |
| Support | Ticket creation and administrator reply/status changes update the in-app thread. | Landlord creates and refreshes tickets. Platform admin replies and manages status. In-app support creates no routine outbound email send in the reviewed flow. |

Sources. [Native API polling](../../../apps/api/src/main.ts), [one-shot cron](../../../apps/api/src/cron.ts), [notification evaluation and dispatch](../../../apps/api/src/notifications.ts), [billing calendar](../../../apps/api/src/billing-calculator.ts), [plan limits](../../../apps/api/src/plan-features.ts), [support](../../../apps/web/src/components/support.tsx).

# 9. Feature inventory and distance from the dashboard

Counts are navigation actions needed to reach the named control, starting on the connected principal’s desktop Dashboard. Submitting, typing and confirmations are documented in section 4. A count can increase by one when explicitly selecting an existing row or opening a menu. “Unavailable” means no clickable path for this role or surface in the reviewed UI.

| Area | Feature and location | Clicks to reach from Dashboard |
| --- | --- | --- |
| Dashboard | Month, currency, chart, attention links, portfolio and receipts | 0 to display; 1 to open a shortcut |
| Global | Account context chooser, “Search workspace,” “Workspace guidance,” “View notifications,” and “Sign out” | 1 to open/activate each; search result or sign-out confirmation is a second action |
| Buildings | Building list, filters, totals, refresh, archive visibility | 1 |
| Buildings | Add building | 2 |
| Buildings | Selected building details, edit, activate, archive and Other details | 2–3 with a selected-row action, plus a tab/disclosure when needed |
| Buildings | Delete building | 3–4 via selected building and action menu |
| Buildings | Rental units, add/edit unit | 2–4 depending on existing selection and active tab |
| Buildings | Browse and cancel reservations | 3–6 via building, “Rental units,” “More actions for [unit],” “View reservations” and the row action |
| Buildings | Ownership share draft, revise, activate, view history | 3–5 via building, “Ownership” and eligible action |
| Parking | KPIs and “Parking Bookings ([count])” | 1 |
| Parking | “Parking Payments ([count])” / “Building Slots & Rates ([count])” | 2 |
| Parking | “Book Parking,” record parking payment, configure rates, end/cancel booking | 2–3 depending on selected page subsection |
| Tenants | Tenant list, search, status filters, archive visibility | 1 |
| Tenants | “Add tenant”; select existing profile and inspect contact data, TIN/NIN and national ID copy | 2, plus a sensitive reveal, retry or review/download action where applicable |
| Tenants | Edit, change status or archive selected tenant | 2–3 |
| Tenants | “Portal access,” invitation list, create or revoke portal permission | 3–4 from dashboard including tenant selection, one more to open the row action if needed |
| Leases | List, status/end-date filters, refresh | 1 |
| Leases | Create draft or open existing agreement | 2 |
| Leases | Summary, Rent schedule, Documents, History and “Move-out” where shown | 2–3 |
| Leases | Activate, edit draft, amend future terms, linked renewal, operational move-out | 3 where permitted |
| Leases | “Other details” or “Cancel draft” via more actions | 4 |
| Invoices | Rent invoice register and document/payment/due/date filters | 1 |
| Invoices | Review selected invoice or per-row PDF control | 2 |
| Invoices | Summary, Line items, Calculation, History and Other details | 2–4 |
| Invoices | Additional charge, correction drawer, decision of eligible request | 3–5 depending on detail and history path |
| Invoices | Export register CSV/PDF | 3 including selecting format |
| Invoices | Billing runs tab, account run, per-lease run or retry | 2 to tab or account run, 3 for per-lease action |
| Cash records | Record payment, apply ordinary credit, list/filter posted/reversed cash | 1 to workspace controls |
| Cash records | Download receipt PDF, cash register exports | 2 to receipt action; 3 to choose export format |
| Deposits | Select lease, view expected and held amounts and history, enter receipt/deduction/refund | 1 to workspace; 2 to load a lease ledger |
| Expenses | Expense entry, record list and eligible expense decision actions | 1 to workspace; 2 to a row decision |
| Approvals | Expense approval queue | 1; decision button reachable on the displayed row |
| Move-outs | Financial closure form and instructions | 1 to workspace; 2 to select the lease |
| Reports | Portfolio/financial, ownership and tax views; period and building scope | 1 |
| Reports | Export summary CSV, tax PDF or shares CSV | 3 including menu choice |
| Reports | Issue immutable snapshot, view history and Copy checksum | 1 to visible panel, 2 to issue or copy |
| Notifications | Message history, manual notice, SMS configuration, “Run due reminders now” and “Retry” | 1 to workspace, 2 including single run/retry action |
| Support | Contact form, Your tickets and refresh | 1 to workspace; 2 to “View replies,” refresh or load more when present |
| Team & access | Team list, member invitations, permissions edit, revoke, ownership parties | 1 to list; 2 to an eligible member/party form |
| Activity & audit | Latest 25 allowed events and refresh | 1 |
| Settings | Your plan, connected account details, landlord profile, connection status, private files, sessions | 1 |
| Settings | Edit landlord profile or revoke a session | 2 reached/initiated when row or action is present |
| Platform administrator | “Overview,” “Landlord accounts,” “Billing & pricing,” “Enquiries,” “Support messages,” “System users,” “Account settings.” Billing includes plan creation/editing/reorder, public pricing preview, subscription assignments, payment reference, capacity exception, warning threshold/trial/grace, and audit. | Unavailable to an ordinary landlord. An identity with both authorities can open “Platform administration.” |
| Tenant portal | Own contact/preferences, leases, invoices/receipts, deposits, notifications and parking | A separate authorized tenant context. Not a landlord menu subsection. |
| Imports and bulk operations | No general landlord CSV import, bulk delete or bulk record-edit action found. Billing has a bounded multi-lease run and reports/registers have filtered exports. | Unavailable as a general workflow. Billing batch is reachable in 2 clicks. |
| Maintenance and collection | No connected maintenance log, automated landlord payouts, automatic subscription charging, rent collection checkout or currency conversion in the reviewed landlord paths. | Unavailable. Cash and parking allow recording transactions already received. |

# 10. Known gaps and observations — facts only

1. The account context used to review the connected app had a trial and loaded the complete normal landlord menu. The current relational plan service returns the entire declared feature list for available plans and applies unit-cap/access-state controls. The signup page explicitly says “Every plan includes all features.” The feature names still appear in UI and backend guards. Earlier phase documentation describes a plan-feature catalog and a calendar-month trial. The reviewed live code uses the newer day-based relational configuration.
2. A Dashboard “Record cash” click navigates to Cash records and leaves the payment form to be completed there. A Dashboard receipt number also navigates to Cash records. It does not open the receipt file or a receipt detail dialog directly.
3. The Dashboard attention count for outstanding invoices counts issued documents with any positive balance in the selected currency. The “Overdue” filter separately represents late debt. “Awaiting approval” and “Message follow-up” have explanatory text without numerical counts.
4. The empty Dashboard “Add building” button goes to Buildings. The actual entry drawer opens with another “Add building” click. Before a building is active, ownership requires a draft and its own activation. Scaffold guidance is a sidebar drawer, with no signup wizard for this sequence.
5. “Create lease” opens a draft form and submission retains Draft until separate activation. Selecting a unit displays unit rent/deposit defaults as a line of text. The lease form uses its own rent/deposit inputs. Activation has its own required reason and confirmation.
6. Browser verification reached lease activation, billing and two synthetic cash postings. An issued UGX 450,000 invoice showed UGX 250,000 collectible and “Partly paid · Due today” after the first posting, then “Paid” after the second. The review did not exercise deposit settlements, completed move-outs, real notification delivery, or tenant/admin sign-ins.
7. The connected rent cash screen has no edit/delete/reverse receipt row action, allocation override form, or designated advance entry control. The API and sample workspace expose some of those concepts. The connected cash register shows an allocation summary and can filter by “Reversed.”
8. The tenant profile has optional NIN/TIN/copy controls and a scan-dependent file flow. The National ID review lives under “National ID documents.” Tenants have archive, not general delete. A linked tenant portal identity is managed separately.
9. Notification “Manual SMS notice queued and processed.” and “Retry attempt executed.” are submission outcomes. The message table supplies actual delivery status. “Run due reminders now” is exposed, while the checked cron implementation lists billing, outbox and email invitation/recovery processing, with no direct SMS evaluation call.
10. Support’s “We usually reply within 24 hours” is on-screen explanatory copy. No timing guarantee or automatic reply delivery was measured. “Support” addresses the platform team and does not record unit maintenance.
11. The expense form hardcodes the submitted `taxDeductible` flag to true and supplies a generated reason for “Authorize” or “Reject.” There is no tax-deductibility toggle, custom approval-reason field or evidence picker on that connected inline form. Other expense operations present in the API are not all exposed there.
12. The Reports export menu includes a summary CSV, tax PDF and shares CSV. The snapshot button invokes the ownership-report type. Invoice and cash registers have their own CSV/PDF export controls. A tenant statement generator and general landlord bulk import are not exposed by these connected pages.
13. UGX, USD and the newly added RWF are distinct currency codes. New buildings use the supported catalog, existing buildings’ edit drawer keeps currency, and reports preserve currency partitions. The captured synthetic building uses the local account’s default UGX. The new RWF migration was added in the reviewed revision. The local development journal used for the screenshot run had older checksum drift, so the captures are not evidence that the RWF migration ran on that database or is live in production.
14. Some reusable components remain in source for a browser-local sample workspace, including simulated grants/actions. A sample workflow does not verify a connected API command. The screenshot record uses the connected sign-in/signup route and local MariaDB, with synthetic data.
15. Cash records preselects the first available lease. In the synthetic account before a receipt existed, the option displayed “Lease starting [date].” The workspace can use tenant/building/unit metadata learned from returned receipts to render a more descriptive label later.
16. Creating a tenant without a phone or email can pass the visual required-field indicators and fail the API. The contact contract requires a usable contact and a value matching the selected channel. API request parsing reports `Check request fields: request` for these root-level failures.

Sources. [Dashboard](../../../apps/web/src/components/landlord-dashboard.tsx), [buildings](../../../apps/web/src/components/property-workspace.tsx), [tenant form](../../../apps/web/src/components/tenant-workspace.tsx), [lease form](../../../apps/web/src/components/lease-workspace.tsx), [finance](../../../apps/web/src/components/finance-workspace.tsx), [reports](../../../apps/web/src/components/reports-workspace.tsx), [plan response](../../../apps/api/src/plan-features.ts), [currency migration](../../../apps/api/mariadb/migrations/0023_rwandan_franc.sql).
