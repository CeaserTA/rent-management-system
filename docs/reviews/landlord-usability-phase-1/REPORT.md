# Landlord usability — Phase 1 report

Phase 1 of the six requested usability phases. The original project still has 11 phases (0–10), with phases 0–9 delivered locally and the Phase 10 LP-40 local software milestone recorded separately from release gates. This follow-up does not close an original project phase or release gate.

## 1. Summary

- **Buildings.** One save activates a new building for the operating landlord when that landlord is the account’s only ownership party. Success reads “Building saved and activated.” The building opens on Rental units. “This building has co-owners” takes the existing manual route. The Ownership tab, share records, history and manual activation remain available.
- **Leases.** “Save & activate” records the lease draft and activates it through the existing commands. “Save as draft” records the draft for review. If activation is blocked, the saved draft opens with the reason and the activation action where the user has permission. A current matching reservation opens a choice only when the backend supplies one.
- **Lease form.** Tenant, Building, Unit, dates, rent and security deposit are visible. Building controls the Unit options. Rent and deposit use unit defaults until each amount is edited. “More terms” holds monthly billing, the start-date due day, zero grace/advance periods, no late fee and no proration. It opens when an advanced field reports an error. “Add new tenant” opens a short contact form and selects its saved tenant without clearing the lease data.

## 2. Files and migrations

| Area | Files |
| --- | --- |
| Building API and audit | `apps/api/src/properties.ts`, `property-contracts.ts`, `properties-http.ts`, `commands.ts` |
| Lease API feedback | `apps/api/src/leases.ts` maps known database guard failures to user-readable responses. The existing reservation command in `properties.ts` binds the validated expiry as a timestamp so MariaDB can save current holds. |
| Connected frontend | `apps/web/src/components/property-workspace.tsx`, `lease-workspace.tsx`, `ui.tsx`, `apps/web/src/lib/properties-client.ts`, `apps/web/src/app/globals.css` |
| Tests | `apps/api/tests/mariadb-integration.cjs`, `apps/web/e2e/building-activation.spec.ts`, `apps/web/e2e/lease-setup.spec.ts`, `apps/web/e2e-foundation/properties.spec.ts`, `apps/web/e2e-foundation/leases.spec.ts` |
| Evidence | This phase report and the associated screenshots. The original review remains the baseline. |

This phase requires no migration. The create-building request accepts an optional shortcut flag. Existing clients that omit it continue to create drafts.

## 3. Before and after click counts

Counts follow the [baseline convention](../landlord-usability-2026-12-05/README.md#how-to-read-the-counts). They count action clicks, choices and confirmations. They exclude typing, required field focus and opening a browser date picker. These cases use the desktop dashboard, existing tenant/unit and no associated reservation.

| Task | Before | After |
| --- | --- | --- |
| Sole-owner building, from open **Add building** drawer to active | 8 clicks. Save, then 7 ownership and activation actions with the sole party prefilled. | **1 click.** Save building. |
| Same building path from **Dashboard** | 10 clicks. Open Buildings and Add building, then the 8 actions above. | **3 clicks.** Open Buildings, Add building, save. |
| First lease, from open **Create lease** form to active | 11 clicks. Tenant, building, unit, cycle, fee, proration, draft confirmation and save, then activation and its confirmation/submit. | **4 clicks.** Tenant, building, unit and Save & activate. Enter the start date and review the prefilled amounts. |
| Same lease path from **Dashboard** | 13 clicks. Open Leases and create, then the 11 actions above. | **6 clicks.** Open Leases and create, then the 4 actions above. |
| Save a lease draft only, from open **Create lease** form | 8 clicks with the normal terms selected and draft confirmation. | **4 clicks.** Tenant, building, unit and Save as draft. |
| Activate a saved draft, starting on its detail sheet | 3 clicks to open activation, check confirmation and submit. Also type a reason. | **1 click** without a reservation. **3** with a reservation choice. The prior matching-reservation path took 4 clicks. |
| Add the missing tenant while starting a lease, with the default contact channel | 7 clicks from the open lease form to return with the tenant selected. Close, navigate to Tenants, open Add tenant, save, navigate to Leases, reopen the form, select the tenant. | **2 clicks.** Select Add new tenant and save the tenant. Existing entries stay in the drawer. |

Selecting a different building currency, selecting a non-default arrangement party, opening mobile navigation, or making a reservation choice adds the corresponding action. Joint ownership still uses the current draft-and-activate workflow. The inline tenant option adds one dropdown choice and one save when the default contact channel is kept, plus a channel choice when using email. It stays within the lease task.

## 4. Before and after screenshots

The [Phase 1 screenshot index](SCREENSHOTS.md) pairs the before and after screens at desktop and mobile widths. The captures use synthetic records. Baseline code is `a5ef83e`. Its existing report supplies additional context. [Baseline screenshot index](../landlord-usability-2026-12-05/screenshots.md).

## 5. Tests

Added an actual MariaDB integration case covering a single sole ownership share, building-local effective date, the three additional history events, retry replay, and savepoint rollback when the final transition fails. It also covers proceeding manually and preventing auto-assignment after an additional ownership party exists. Added browser cases for both building outcomes, the separate reservation workflow, protected lease activation, advanced validation expansion and preserving entered fields across inline tenant creation. The connected historical lease scenario was updated for the revised form and the manual building scenario still exercises manual ownership.

The live reservation capture exposed a pre-existing MariaDB mismatch. The reservation API accepts an ISO time with offset, but the SQL binding passed the raw string to a `DATETIME` column. The binding now sends a `Date` for the same validated instant. The API input, hold expiry check, database guards and audit payload remain in place.

| Check | Result |
| --- | --- |
| Dashboard browser suite | 28 passed across the full connected suite. |
| Landing browser suite | 8 passed against a locally served production build. |
| Dashboard and API unit tests | 30 dashboard and 45 API tests passed. The isolated SMTP check uses Git for Windows OpenSSL on the test process path. |
| MariaDB smoke and integration | 15 passed on a fresh local database, including the reservation timestamp round trip. |
| Billing and reports calculator tests | 20 passed. |
| MariaDB billing stages A, B, C and E | 14 passed on local MariaDB fixtures. |
| Builds and type checks | Dashboard, API and landing checks passed. |
| Connected desktop and mobile review | Confirmed sole-owner building activation, manual ownership routing, lease activation, a saved draft after an occupancy conflict, and conversion of a matching reservation against the local API. |
| Historical PostgreSQL-backed suites | The historical browser run was stopped after repeated fixture sign-in timeouts. The separate legacy PostgreSQL suite also remains unverified because the local PostgreSQL instance did not finish crash recovery. |

## 6. Scope and deviations

Implementation stops at Phase 1. The existing exclusive lease end semantics stay in force. The Phase 1 creation label marks the field optional. Existing dates, times, currency precision, tenant contact rules and scope checks run through the same backend paths.

One reservation setup request during live capture hit a MariaDB deadlock immediately after adding a unit. The capture waited for the unit list to refresh on the successful rerun. Reservation setup and conversion then completed. The reservation command still uses its existing locking and idempotency behavior.

## 7. Assumptions and questions

- The automatic building path is limited to the operating account principal and exactly one recorded, active ownership party. An archived additional party also makes the account ineligible for auto-assignment. A co-owner membership makes the shortcut ineligible independently.
- A known ownership or activation conflict that happens after saving keeps the draft. An authorization failure before creation, or loss of the entire transaction, prevents the save. Building activation does not consume unit capacity today. The existing limit remains checked when adding a unit.
- The order of building and unit is explicit even when the tenant has access to only one building. The default due day is the calendar day of the chosen start date, within the current 1–31 bound. Existing month-end calculation rules still apply.
- Reservation eligibility follows the server’s existing matching tenant, unit, current hold and permission checks. The user chooses the reservation explicitly. A hold is never converted just because an option exists.
- The success wording for both operations is shown only after the active state is confirmed. Staff who can create but lack lease activation permission receive a draft with a plain explanation. The shortcut cannot confer that permission.

## 8. Permissions, functionality and retained history

The manual ownership, edit, renewal, amendment, reservation, archive and correction paths remain in place. Building setup uses the same transactional ownership-draft, ownership-activation and building-state operations as the manual route. Its idempotent record returns the saved result. Successful automatic setup writes building creation, ownership draft, ownership activation and building activation events. Failed setup rolls back the ownership changes before committing the building as Draft. Lease setup calls the existing authenticated draft and activation commands separately, with meaningful initial reasons and the existing activation confirmation flag. Financial side effects and audit history still run through those commands, including the established lease occupancy, deposit and billing paths.
