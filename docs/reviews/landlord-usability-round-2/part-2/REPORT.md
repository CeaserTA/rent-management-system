# Landlord usability round 2 — Part 2, Buildings

## 1. What changed

**Buildings** is now a searchable, paginated table showing building name, type, address, floors, parking slots, room totals and occupancy counts, ownership, and status. The existing Buildings, Active rooms, Vacant, Reserved, and Occupied summary cards remain. **Location**, **Owner**, and **Show archived** stay visible. **Advanced filters** contains **Occupancy** and **As of date**.

Select a row to open its **Overview** and **Ownership** drawer. The row menu offers **Ownership**, **View rooms**, and permitted **Activate**, **Edit**, **Archive**, and **Delete** actions. **View rooms** opens the current Rooms page with that building selected. The Add building form keeps the sole-owner shortcut and opens Ownership after saving a draft.

## 2. Traceability

| Existing control | Part 2 location and behavior |
| --- | --- |
| Refresh buildings, Location, Owner, Show archived, Clear filters | Buildings toolbar. Search is available above the table regardless of the number of buildings. |
| Occupancy and As of date | Buildings → Advanced filters. The query still uses the selected date and the account’s authorized scope. |
| Buildings, Active rooms, Vacant, Reserved, Occupied | Buildings summary cards above the table. |
| Add building, Save building and Cancel | Existing Add building drawer. Sole-owner activation still uses the existing request. |
| Open building and building details | Select the row or the building name. Overview includes status, address, floors, parking, currency and timezone. |
| Edit building | Row menu → Edit. The existing form opens with the saved values. |
| Activate building | Row menu → Activate for Draft buildings. The action is disabled with a reason when ownership is missing. Successful activation uses the existing temporary alert. |
| Archive building | Row menu → Archive. The reason, confirmation, history and backend checks are retained. |
| Delete building | Row menu → Delete. The reason and confirmation are retained. If the building has dependencies, the menu gives the reason and disables the action. |
| Ownership, draft/edit arrangement, shares, activation and history | Select a row → Ownership, or open Ownership directly from the row menu. Other details remain in the drawer. Joint ownership uses the existing forms and commands. |
| Rental rooms, Add room, room edit/archive/delete, reserve, view and cancel reservations | Property → Rooms. From Buildings use row menu → View rooms or Overview → View rooms. The existing building-scoped room controls work on that route, including the dashboard’s Add a room shortcut. |

See the [full control map](../TRACEABILITY.md) for later parts.

## 3. Audit and cleanup

The Rental rooms tab and inline room list were removed from Buildings because the existing controls now live on Rooms. The building ownership interface and history stay on Buildings. Other [audit proposals](../APPLICATION-AUDIT.md) are pending review.

## 4. Files and migrations

| Area | Files |
| --- | --- |
| Buildings/Rooms UI and navigation | `apps/web/src/components/property-workspace.tsx`, `apps/web/src/components/connected.tsx`, `apps/web/src/lib/properties-client.ts`, `apps/web/src/app/globals.css` |
| Read projection | `apps/api/src/properties.ts` returns `ownershipMode` and `deleteBlocker` on the existing scoped Buildings list. It uses the base cursor on MariaDB so sparse filtered pages can continue. |
| Tests | `apps/web/e2e/buildings-table.spec.ts`, `apps/web/e2e/building-activation.spec.ts`, `apps/web/e2e-foundation/leases.spec.ts`, `apps/api/tests/mariadb-integration.cjs` |
| Review evidence | This report and the screenshots in `docs/reviews/landlord-usability-round-2/part-2/` |

There are zero migrations. Existing API fields and routes retain their names.

## 5. Before and after clicks

The comparison starts on Buildings with the target visible. Counts exclude typing and optional changes, as in the [December 5 convention](../../landlord-usability-2026-12-05/README.md#how-to-read-the-counts). Before counts reflect the selected building when a detail action was inline. Selecting a different building added one click.

| Task | Before Part 2 | After Part 2 |
| --- | --- | --- |
| Save a building with automatic sole-owner activation | 2 clicks, including opening Add building. | 2 clicks. |
| View another building’s details | 1 click. | 1 click. |
| Open the ownership history for another building | 2 clicks, building and tab. | 2 clicks, row menu and Ownership. |
| Edit a selected building and save | 2 clicks. | 3 clicks, menu, Edit, and Save. |
| Activate a selected Draft building with valid ownership | 1 click. | 2 clicks, menu and Activate. |
| Archive an eligible selected building | 3 clicks. | 4 clicks, menu, Archive, confirmation checkbox, and submit. |
| Delete a building without dependencies | 4 clicks. | 4 clicks, menu, Delete, confirmation checkbox, and submit. |
| Open Add room from Dashboard | 1 click. | 1 click. From Buildings, the room controls open through **View rooms**. |

## 6. Screenshots

Local connected app with synthetic records. Desktop is 1440 × 1000 and mobile is 390 × 844.

| Screen | Desktop before | Desktop after | Mobile before | Mobile after |
| --- | --- | --- | --- | --- |
| Buildings | [Open](screenshots/before-buildings-desktop.png) | [Open](screenshots/after-buildings-desktop.png) | [Open](screenshots/before-buildings-mobile.png) | [Open](screenshots/after-buildings-mobile.png) |
| Add building | [Open](screenshots/before-form-desktop.png) | [Open](screenshots/after-form-desktop.png) | [Open](screenshots/before-form-mobile.png) | [Open](screenshots/after-form-mobile.png) |
| Ownership | [Open](screenshots/before-ownership-desktop.png) | [Open](screenshots/after-ownership-desktop.png) | [Open](screenshots/before-ownership-mobile.png) | [Open](screenshots/after-ownership-mobile.png) |

The new Overview drawer is shown on [desktop](screenshots/after-overview-desktop.png) and [mobile](screenshots/after-overview-mobile.png). The [mobile table capture](screenshots/after-table-mobile.png) shows the Buildings rows and actions below the filters.

## 7. Tests

Added browser coverage for the columns, filters, paging, ownership drawer, scoped Rooms link, mobile table and action menu, disabled deletion, confirmation and reasons, and read-only access. Updated the existing activation and co-owner tests to use the new entry points. MariaDB assertions cover the list projection for an unused building, sole and joint ownership, and room dependencies. Coverage traces to PROP-004, OWN-009, LP-16, and LP-17.

- API and web builds, both type checks, and `git diff --check` passed.
- The final workspace browser run passed all 56 tests. It includes the mobile ownership drawer sizing check.
- Web and API unit suites passed 31 and 46 tests, respectively. The public-site browser suite passed 8 tests. MariaDB smoke, integration, billing and backfill passed 29 tests across the two runs.
- The historical PostgreSQL suite passed 12 of 24 tests and reproduced the known MariaDB-specific SQL failures. The older foundation browser suite stopped after its first test timed out at fixture sign-in. Its remaining 46 tests were unrun.

## 8. Deferred work

The cross-building Rooms table, room type schema, tenant assignment and move-out redesign, tenant table and contact persons remain in Parts 3–6. Part 7 decisions remain gated by the audit and user approval where required.

## 9. Assumptions and conflicts

- The current delete command can remove ownership arrangements when a building otherwise has no protected dependencies. The Buildings menu follows this brief by disabling Delete when it finds ownership records. The existing command’s permission, transaction and deletion rules are preserved.
- Room totals count active rentable rooms, as in the existing occupancy calculation. Archived rooms are available through the Rooms history. Ownership describes the effective arrangement for the selected date.
- The legacy UI hides building mutations on archived buildings. That behavior remains. Read-only accounts retain Overview, Ownership history, and Rooms access where authorized.
- Saving a new draft clears active portfolio filters and opens its Ownership drawer so the building is visible even if it was outside the previous filter results.

## 10. Preservation

The previously available building, ownership and room functions are mapped above. Backend permission, validation, approval, ledger and audit rules remain in place. The ownership dependency adds a UI restriction to the existing deletion command, as requested. This is Part 2 of the usability round. The separate project delivery register has eleven phases numbered 0–10.
