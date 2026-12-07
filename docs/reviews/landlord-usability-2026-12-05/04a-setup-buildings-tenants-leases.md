# 4. Task-by-task user flows — setup, portfolio, people and leases

The counts use the [desktop counting convention](README.md#how-to-read-the-counts). The [form guide](05-forms.md) and [field register](05-field-register.md) give the field-level rules. The [validation register](04-validation-register.md) supplies literal API messages for conditional failures. A required field can produce browser-native feedback before an API request is made.

## 4.1 Open a landlord account and start the portfolio

**Start.** The public website’s published plan area or the dashboard’s `/signup` route. **Have ready.** Full name, email, international phone number, password, plan and billing preference. No building or tenant is required. A valid published self-serve plan must load.

1. Select the relevant public plan’s “Start [number]-day trial.” This opens the shared dashboard signup page headed “Start your free trial.” A contact-only plan shows “Contact sales.” Opening `/signup` directly starts at step 2.
2. Check “Plan.” The page preselects the plan passed by a valid trial link, otherwise the first self-serve plan returned by the catalog. Select a different offer if necessary.
3. Check “Billing preference.” A valid monthly/yearly preference on the link is used, otherwise the page starts on monthly. This preference accompanies signup.
4. Fill “Full name.”
5. Fill “Email address.”
6. Fill “Phone number.” The hint says “Include your country code, for example +256.”
7. Fill “Password.” The hint says “Use at least 12 characters.” The eye icon toggles “Show password” and “Hide password.”
8. Click “Start free trial.” A successful request creates the identity, landlord account, principal membership, initial ownership party and trial. The browser opens `/connected` with the authenticated context. The connected shell can show the trial expiry. There is no payment-entry step or separate signup email confirmation step in this submission path.
9. To start the portfolio, click the dashboard’s empty-state “Add building” or sidebar “Buildings.” It opens Buildings. Use the “Add building” workflow below, then add the first unit and enter/activate ownership as described in their respective flows.

**Count.** Account only from a public trial link, 3 screens and 2 clicks with the preselected options, or 4 clicks if both options change. Direct signup, 2 screens and 1 click with preselected options. From signup through one building, one unit and activation, count each of the subsequent flows once and exclude the duplicate click into Buildings. **Failure.** “Trial settings could not be loaded. Refresh the page to try again.” is displayed if the catalog fails. “Current trial settings are unavailable.” replaces the explanatory copy in that state. Missing or invalid form values can stop submission. A request key reused with different data can yield “This signup request has different input.” [Signup UI](../../../apps/web/src/components/application.tsx), [signup transaction](../../../apps/api/src/accounts.ts), [trial and capacity logic](../../../apps/api/src/plan-features.ts).

### Alternate path — existing and invited accounts

1. For an existing account, open “Sign in,” enter “Email address” and “Password,” then click “Sign in.” “Show password” and “Hide password” affect display only. A valid sign-in leads to the connected view. With multiple available contexts, select the appropriate entry under “Authorized landlord account” if needed.
2. For a provisioned landlord, staff member or tenant, open the provided invitation URL. Review the account on “Accept invitation.” For a new identity, enter “New account password” and “Confirm account password,” then click “Accept invitation.” Existing identities sign in with the intended account and accept in that context, keeping the existing password. “Use a different account” and “Sign in to accept” are conditional branches.
3. For recovery, click “Forgot password?”, fill “Email address,” and click “Request reset link.” The generic response is “If an active account matches, recovery instructions will be sent.” Open the supplied recovery link, fill “New password” and “Confirm password,” then click “Save new password.” “Passwords must match.” is displayed if the two fields differ. The screen can also display “Your session has ended. Sign in to continue.” if reached after session expiry.

**Count.** Sign-in 2 screens and 1 click from the form, plus one account selection if required. New invitation from the invitation screen 2 screens and 1 submit click. Recovery from sign-in 4 screens including the return to sign-in and 4 choices/actions including opening the recovery link, without counting the inbox screen. **Failure.** “This invitation link is missing its token.” is shown for a missing token. Additional authority, expiry and prior-acceptance checks run on the server. Delivery of an existing account’s recovery link depends on the configured transport. [Authentication](../../../apps/web/src/components/application.tsx), [invitation screen](../../../apps/web/src/components/connected-invitation.tsx), [authentication API](../../../apps/api/src/auth.ts).

## 4.2 Add, activate, edit, archive or delete a building

**Start.** Dashboard or Buildings. **Have ready.** Building name and type, number of floors including ground floor, parking capacity including zero, currency, street address, city and optionally district. The account supplies initial timezone and country data through the form payload. **Prerequisites.** A connected account that can create buildings. Activation additionally requires effective committed ownership totaling 100%.

1. Click “Buildings.” The empty Dashboard’s “Add building” also goes to this workspace.
2. Click “Add building” to open the drawer of the same name.
3. Enter “Building name.”
4. Enter “Total floors.” Minimum 1. The hint says “Include the ground floor in the total.”
5. Enter “Total parking slots.” Minimum 0. The hint says “Enter 0 when the building has no parking.”
6. Choose “Building type,” preselected to “Apartment building.” Alternatives are “Single-family home,” “Commercial,” “Compound” and “Other.”
7. Choose “Building currency.” The connected form uses the account default and the configured currencies from the API. The reviewed migration adds RWF alongside UGX and USD.
8. Enter “Street address” and “City.” Fill “District” if known.
9. Click “Save building.” The drawer closes and the saved building is selected. The message is “Building saved. Configure valid ownership before activation.” The saved record starts as a draft.

**Count.** From Dashboard, 3 screens and 3 clicks with both dropdown defaults kept, or 5 when both are changed. **Failure.** An unsupported code can yield “Select a configured currency.” Activation can be disabled with “Activate a 100% ownership arrangement in the Ownership tab before activating this building.” [Building form and detail](../../../apps/web/src/components/property-workspace.tsx), [building API](../../../apps/api/src/properties.ts).

### Record ownership and activate the building

1. With the draft building selected, click “Ownership.”
2. Click “Draft ownership arrangement.” Fill “Ownership starts.” Fill “Ownership ends (exclusive)” only when there is an end date.
3. Choose “Ownership party 1” and enter or keep “Share percentage 1.” A sole landlord uses one party at 100%. For joint ownership use the additional share rows, choose distinct approved ownership parties, and enter positive shares totaling 100%. Add other parties in “Team & access” if they are missing.
4. Click “Save ownership draft.” The feedback is “Ownership draft saved. Review and activate it separately.”
5. On that draft row, click “Activate ownership.” Where requested, choose “Earlier arrangement to close.” Check the confirmation checkbox and click “Confirm ownership activation.” The workspace reads “Ownership activated. Prior committed shares remain preserved.”
6. Click “Activate building.” The state changes to Active and the success alert reads “Building successfully activated.” The alert dismisses after about five seconds and has “Dismiss notification.” This action has no separate confirmation drawer.

**Count.** From selected building, 3 screens and 7 clicks for one preselected party with no earlier arrangement to close, or 8 if choosing the party. Count one click for each additional share-row control, party or previous-arrangement selection. **Failure.** Invalid share totals, duplicate parties, gaps/overlap with effective arrangements, dates and invalid prior state are checked at save or activation. [Ownership and activation controls](../../../apps/web/src/components/property-workspace.tsx), [building and ownership rules](../../../apps/api/src/properties.ts), [success notification](../../../apps/web/src/components/ui/side-alert.tsx).

### Change or remove a building

1. Open Buildings and select the record if needed. “Edit building” opens the construction/address form pre-filled with saved values. Change the desired fields and use “Save building.” The creation-only currency selector is omitted in edit mode and saved currency is retained.
2. To archive an eligible selected building, click “Archive building,” fill “Reason for change,” tick the confirmation and click “Confirm change.” The message is “Building archived. Use the archive filter to view its history.” “Show archived” includes archived records.
3. To delete an eligible building, open its actions menu and choose “Delete building.” Give “Reason for change,” confirm and click “Confirm change.” The message is “Building deleted.” The action is gated by the record and its dependencies. Referenced buildings can be constrained by units, ownership or downstream records.

**Count.** From selected building, edit 2 screens and 2 clicks, archive 2 screens and 3 clicks, delete 2 screens and 4 clicks. Add sidebar navigation and an explicit building selection if starting elsewhere. [Building commands](../../../apps/web/src/components/property-workspace.tsx), [delete and archive rules](../../../apps/api/src/properties.ts).

## 4.3 Add or manage a unit

**Start.** Buildings. **Prerequisite.** An authorized building. **Have ready.** Unit name, optional floor or wing, bedroom/bathroom counts if known, base rent and agreed default deposit. The building supplies currency. Active unit additions are subject to plan capacity.

1. Click the building’s row unless it is already selected.
2. Select “Rental units” if a different tab is selected.
3. Click “Add unit.”
4. Fill “Unit name.”
5. Optionally enter “Floor or wing,” “Bedrooms” and “Bathrooms.”
6. Enter “Base rent” and “Default security deposit” in the indicated building currency.
7. Click “Save unit.” The drawer closes, the list refreshes and the message is “Unit defaults saved.” The unit does not by itself create a lease or invoice.

**Count.** From Buildings, 2 screens and 2–4 clicks depending on building and tab selection. From Dashboard add one click and one screen. **Failure.** Duplicates, invalid amount precision, restricted buildings, and reached plan limits can prevent save. The capacity path opens “Active unit limit reached” and can display the current cap and upgrade information.

### Edit, archive, delete or reserve a unit

1. From the selected building’s “Rental units” tab, click the unit’s direct “Edit unit” button, change the prefilled fields and click “Save unit.” Terms already saved on a separate lease are not overwritten when unit defaults change.
2. To archive or delete, open “More actions for [unit]” and choose “Archive unit” or “Delete.” The deletion drawer is titled “Delete unit.” Enter “Reason for change,” tick the box and click “Confirm change.” The visible result is “Unit archived.” or “Unit deleted.” Dependent history and physical occupancy constrain removal.
3. To hold a unit, use “Reserve unit” for the unit. Enter “Reservation starts,” “Reservation ends (exclusive),” “Hold expires (your device time),” and “Reservation reason.” Click “Create reservation.” The message is “Reservation created.” The hold affects the unit’s derived occupancy for the applicable dates. The connected reservation drawer has no tenant selector.
4. To cancel a hold, open the unit menu, choose “View reservations,” click “Cancel reservation,” give the reason, check confirmation and click “Confirm change.” The result says “Reservation cancelled.” An active hold can also be selected later for conversion during eligible lease activation.

**Count.** From an already selected unit list, edit 2 screens and 2 clicks, archive/delete 2 screens and 4 clicks, reserve 2 screens and 2 clicks, cancel 2 screens and 5 clicks. Dates and conditions can block an invalid or overlapping hold. [Unit rows, reservation forms and states](../../../apps/web/src/components/property-workspace.tsx), [unit and reservation API](../../../apps/api/src/properties.ts).

## 4.4 Add, update or invite a tenant

**Start.** Dashboard. **Have ready.** Tenant name and at least one usable contact that matches the selected contact channel. NIN, TIN and national ID copy are optional. Portal invitation requires the appropriate account authority and recipient details. A unit and a lease are separate from the tenant profile.

1. Click “Tenants.”
2. Click “Add tenant.”
3. Enter “Tenant full name.”
4. Enter “Tenant phone” or “Tenant email,” then review “Preferred contact channel.” “SMS” is preselected and requires a usable phone. Choose “Email” if using the email address. The phone hint says “Use an international number beginning with +.”
5. If applicable, enter “NIN (optional)” and “TIN (optional).” Attach “National ID copy (optional)” as PDF, JPG or PNG up to 10 MB.
6. Click “Save tenant profile.” The saved tenant appears as a selected profile and the message says “Tenant profile saved.” The existing copy is reviewed from “National ID documents” on “Overview.” Additional upload feedback distinguishes “National ID copy uploaded.” from “National ID copy is awaiting a successful scan.”

**Count.** From Dashboard, 3 screens and 3 clicks with default contact preference and no file. Add one contact selection and a file chooser when used. **Failure.** Phone format, email format, required name, permissions and private-file checks can block a request. If the profile saves and the file processing fails, the appended text is “The national ID copy did not finish processing. Check its scan status or use Edit tenant to retry the upload.” [Tenant form and upload behavior](../../../apps/web/src/components/tenant-workspace.tsx), [tenant API](../../../apps/api/src/tenants.ts).

### Manage the record, portal and status

1. Choose the tenant from the left list. Search and use status filters “All,” “Prospect,” “Active,” “Notice given,” “Past” and “Blacklisted.” The archive filter exposes archived tenants when authorized.
2. Click the edit action to open “Edit tenant profile,” change the contact or profile values and click “Save tenant profile.” The saved NIN/TIN are kept if their edit inputs are blank. Revealing full identifiers and reviewing/downloading the national ID copy are separate, permission-checked actions. An unavailable scan can be retried from the file history if offered.
3. Click “Change tenant status,” choose “New tenant status,” give “Reason for change,” tick confirmation and click “Confirm tenant status.” The message is “Tenant status updated.”
4. To archive, click the eligible archive action, enter the reason and check confirmation, then click “Confirm change.” The shared result is “Tenant access or lifecycle change recorded.” The connected tenant module’s lifecycle action is archive. A general delete action is not present in this workspace.
5. For portal access, click “Portal access.” Review “Tenant portal access” and “Invitations.” Create an invitation for the intended tenant identity through the available invitation action. The workspace says “Tenant portal invitation created.” If an invitation link is returned for sharing, the recipient must open that link and finish acceptance. A current linked access entry can be revoked through “Revoke tenant portal access.” Enter the reason, confirm, and click “Confirm change.”
6. To move to contracts from “Overview,” click “Go to Leases” under “Next step.” This goes to Leases. Selecting the tenant in the lease form is a separate action.

**Count.** From a selected tenant, edit 2 screens and 2 clicks before optional changes, status 2 screens and 4 clicks, archive 2 screens and 3 clicks, portal invitation at least 2 clicks including the tab, and revocation adds the reason/confirmation drawer and 3 action clicks after the tab. [Tenant tabs, controls and notices](../../../apps/web/src/components/tenant-workspace.tsx).

## 4.5 Create a lease, assign the tenant and set recurring rent

**Start.** Dashboard or a tenant’s “Go to Leases” link. **Have ready.** Tenant, unit, term start/end, billing cycle, rent, deposit, due rule, grace and late-fee rules, proration, advance periods, and reason for recording the agreement. **Prerequisites.** The tenant and unit must exist. Activation is separately restricted by active building/unit, available tenant state, effective ownership and physical occupancy or explicitly convertible reservation rules.

1. Click “Leases.”
2. Click “Create lease.” The drawer opens as “Create lease draft.”
3. Select “Lease tenant.”
4. Select “Building.”
5. Select “Lease unit.” Its dropdown remains disabled until a building is selected and then lists units in that building. The form displays the chosen unit’s rent and deposit defaults for reference. The agreement values have their own inputs.
6. Fill “Lease start date” and, if there is a fixed term, “Lease end date (exclusive).” Leaving the end blank makes the lease open-ended.
7. Select “Billing cycle.” Options are weekly, monthly, quarterly, semi-annual and annual as formatted in the dropdown.
8. Enter “Rent per billing period” and “Agreed security deposit.”
9. For a non-weekly cycle, enter “Due day in period-start month” from 1 to 31. Weekly rent says “Weekly rent is due on the first day of each weekly period.” Fill “Grace days” from 0 to 365 for either cycle.
10. Select “One-time late fee rule.” Choose “No late fee,” “Fixed amount once after grace” with the indicated currency where known, or “Percentage of unpaid rent once after grace.” Enter “Late fee fixed amount” or “Late fee percentage” if the corresponding rule is selected.
11. Choose “Proration rule,” either “No proration” or “Actual days.” Review “Agreed advance periods,” defaulting to 0. That field records a contract term only.
12. Enter “Reason for lease change,” check “I confirm these lease details.” and click “Save lease draft.” The message is “Lease draft created.” The linked lease detail sheet shows “Summary,” “Rent schedule,” “Documents,” “History” and a conditional “Move-out” tab. It can also be opened from the list using “Open lease.”
13. Click “Activate lease.” In “Review lease activation,” review “Reservation to convert,” which starts on “Do not convert a reservation.” Choose an eligible hold when converting one. Fill “Reason for lease change,” check “I confirm these lease details.” and click “Confirm lease activation.” The message is “Lease activated. Occupancy commitment recorded.”
14. To inspect planned charges, select “Rent schedule” on the lease sheet. Actual posted documents are reviewed under “Invoices.” An authorized manual run is in section 4B. There is no separate recurring-rent setup wizard. Recurrence is determined by the activated terms.

**Count.** From Dashboard, 5 screens and 13 clicks through activation on the monthly no-fee path. These are navigation, create, three record selector choices, cycle/fee/proration choices, draft checkbox and submit, activate, activation checkbox and submit. Add one “Open lease” click if starting activation from the list, one reservation choice if needed, and one “Rent schedule” click to view the preview. **Failure.** A draft save or activation can fail for a scoped tenant/unit, amount precision, dates, conflicting physical occupancy or reservation state. A fix to a saved draft uses “Edit draft terms.” A current lease uses “Amend future terms” for a prospective amendment. Exact API responses depend on the guard and are in the validation register. [Lease form and activation](../../../apps/web/src/components/lease-workspace.tsx), [lease action controls](../../../apps/web/src/components/leases/lease-actions-menu.tsx), [lease API](../../../apps/api/src/leases.ts).

### Review documents, amend terms or cancel a draft

1. On Leases, click “Open lease” for a row. Use “More lease actions” → “Other details” to open the reference and billing calendar. Choose “Rent schedule” for the preview or “History” for recorded changes.
2. For a permitted document upload, choose “Documents,” select “Private lease document,” and submit via the file control. Inspect the scan result. A clean file can be attached to the lease, and an unavailable scan can be retried where the action appears. The applicable success text includes “Document scan completed.” and “Clean document attached to the lease.”
3. To edit a draft, click “Edit draft terms,” review existing dates and values, give the reason, confirm, and click “Save lease draft.” The message is “Draft terms saved with history.”
4. To change an active lease prospectively, click “Amend future terms.” Enter “Amendment effective date” at an eligible future billing boundary. Review terms, provide the reason, confirm and click “Save future amendment.” The cycle is held fixed, posted periods keep their issued terms, and the message is “Prospective terms amendment recorded.”
5. To cancel a draft, open “More lease actions,” click “Cancel draft,” fill “Reason for lease change,” tick confirmation and click “Confirm draft cancellation.” “Keep draft” exits without the change. On success the sheet says “Lease draft cancelled.”

**Count.** From an open lease, edit/amend 2 screens and a minimum of 3 clicks, draft cancellation 2 screens and 4 clicks, Other details 2 screens and 2 clicks. Document upload takes one tab click plus file selection and submission, with separate retry/attach actions when available. [Lease workspace](../../../apps/web/src/components/lease-workspace.tsx), [detail sheet](../../../apps/web/src/components/leases/lease-detail-sheet.tsx).

## 4.6 Renew a lease

**Start.** Leases, with an existing active fixed-term agreement. **Have ready.** New end date if finite, changed agreement terms and reason. The predecessor must have an end date and the same tenant and unit lineage is reused.

1. Click “Open lease.”
2. Click “Create linked renewal.” The drawer title is “Create linked lease renewal.”
3. Review “Lease start date.” It is read-only and prefilled with the predecessor’s exclusive end date.
4. Enter “Lease end date (exclusive)” if finite. Review the prefilled contractual fields and change applicable values.
5. Enter “Reason for lease change,” check confirmation and click “Save renewal draft.” “Linked renewal draft created.” appears.
6. On the new draft, use “Activate lease,” fill “Reason for lease change,” check the activation confirmation and click “Confirm lease activation.” The new lease is linked to the prior one. A draft renewal alone does not post cash or transfer held funds.

**Count.** From Leases list, 5 surfaces if the prior sheet, renewal drawer, new draft sheet and activation drawer are counted separately, and 8 action clicks through activation with prefilled options kept. **Failure.** For an open-ended agreement the disabled renewal action explains “Open-ended leases need an end date before you can create a linked renewal.” Dates, current state, conflicts and ownership are rechecked by the API. [Renewal controls](../../../apps/web/src/components/leases/lease-actions-menu.tsx), [renewal form](../../../apps/web/src/components/lease-workspace.tsx), [renewal guard](../../../apps/api/src/leases.ts).

## 4.7 Manage paid parking

**Start.** Dashboard → “Parking.” **Have ready.** Building parking capacity, applicable monthly rate, tenant, slot count and booking dates. A payment needs an existing booking, amount, date, billing period and method.

1. Open “Parking.” The section selectors are “Parking Bookings ([count]),” “Parking Payments ([count])” and “Building Slots & Rates ([count]).”
2. For capacity and tenant self-booking, open “Building Slots & Rates ([count])” and click “Configure” for a building. In “Parking settings: [building],” enter “Total parking slots” and “Default monthly rate per slot ([currency]).” Click “Save parking settings.” The rate is marked as required for tenant self-booking.
3. For a landlord booking, click “Book Parking.” In “Book parking slot,” review “Building” and “Tenant.” Fill or check “Parking slots to book,” “Monthly rate per slot ([currency]),” and “Booking start date.” Optionally enter “Booking end date (optional)” and “Remarks (optional).” Click “Create booking.” The message is “Parking booking created.”
4. To record a parking payment, click “Pay” for an active booking. In “Record parking payment,” check “Amount ([currency]),” “Payment date,” “Billing period” and “Payment method.” Optionally fill “Reference (optional)” and “Remarks (optional).” Click “Record payment.” The payment appears in “Parking payments” and is separate from the rent cash entry screen.
5. Use “End” or “Cancel” on an active booking when applicable. The action and booking state are reflected in the list. In the tenant portal, “Book Parking Slot” opens “Book a parking slot” for the assigned building’s configured rate, slot quantity, start, optional end and remarks. “Confirm booking” submits it. Success reads “Your parking slot is booked and active.”

**Count.** From Parking, booking 2 screens and 2–4 clicks depending on whether both preselected records are kept. Payment 2 screens and 2 clicks plus method selection when changed. Configuration 2 screens and 3 clicks including choosing the tab. Add one navigation click from Dashboard. **Failure.** Capacity, tenant/building eligibility, booking state, dates, rate and currency precision can prevent a command. [Parking UI](../../../apps/web/src/components/parking-workspace.tsx), [parking API](../../../apps/api/src/parking.ts).
