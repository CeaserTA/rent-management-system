# Landlord Usability Round 2 — Part 3 Report (Rooms)

Date: 7 December 2026
Branch: `main` (local, unpushed; contains Round 1 Phases 1–6 and Round 2 Parts 0–3)
Status: **Part 3 complete locally — waiting for user approval before Part 4 or pushing**

---

## 1. Plain-language summary

Part 3 turns **Rooms** into a standalone, cross-building workspace at `/connected#rooms` instead of a building-detail view:

- **Cross-building Rooms table:** Landlords and authorized staff can view all rooms across every permitted building in one searchable, sortable, paginated table (10 rooms per page) with columns **Room**, **Building**, **Floor**, **Type**, **Beds / baths**, **Rent**, **Deposit**, **Status**, **Current tenant**, and **Actions**.
- **Filters:** Search by room name, building, floor, or current tenant; filter by **Building**, **Type** (`Apartment`, `Shop`, `Office`), **Status** (`Vacant`, `Occupied`, `Reserved`, `Archived`), and **Show archived**; reset with **Clear filters**. Opening `/connected?building=<id>#rooms` from a building's **View rooms** action pre-filters the table and preselects that building in **Add room**.
- **Room types and optional bedrooms/bathrooms:** **Add room** and **Edit room** let landlords choose **Apartment** (default), **Shop**, or **Office**. Bedrooms and bathrooms appear only for **Apartment** and are omitted from **Shop** and **Office** submissions. Switching an existing apartment to Shop or Office preserves its previously stored bedroom/bathroom values in the database without overwriting them; legacy payloads omitting `roomType` default to `apartment` on create and keep the stored `room_type` on edit.
- **Occupancy and tenant-lifecycle honesty:** Active leases past their nominal end date remain **Occupied** (with a `Lease past end` hint) and are never inferred vacant; rooms with an open move-out show `Move-out started`, and vacant rooms with a draft lease show `Draft lease`. Co-owners with `properties.read` only still see room occupancy without exposing private tenant names or lease IDs.
- **Compact row actions:** Each row's **Actions** menu offers `Continue lease` (when a draft lease exists), `Assign tenant` (vacant/reserved rooms), `Unassign tenant` / `Continue move-out` (occupied rooms), `Edit` (disabled with reason on archived rooms), `Reserve room`, `View reservations` (with `Cancel reservation` confirmation), `Archive` (with confirmation), and `Delete` (with confirmation when no dependencies block deletion).
- **Zero-buildings empty state and capacity limit:** Accounts with no buildings see **Add a building first** with a **Go to Buildings** link. Creating a room returns `"Room added."` and preserves the existing **Active room limit reached** drawer on `UNIT_LIMIT_REACHED`.

---

## 2. Mapped controls and requirement traceability

| Round 2 item | Source requirements / work packages | Delivered behavior |
| --- | --- | --- |
| Cross-building Rooms API (`GET /accounts/:accountId/properties/rooms`) | `PROP-005`, `PROP-006`, `ACC-002`, `ACC-004`, `OWN-008`, `LP-14`, `LP-15`, `LP-16` | Scoped by account and building grants; returns `roomType`, `occupancy`, `currentTenantName`, `activeLeaseId`, `activeLeaseEndExclusive`, `moveOutStarted`, `leaseExpiredOccupied`, `draftLeaseId`, and action capability flags; hides tenant names/lease IDs from co-owners without lease/tenant read grants. |
| Additive `room_type` column & backward-compatible persistence | `PROP-005`, `LP-16` | Uses additive MariaDB migration `0025_room_type.sql` and Prisma migration `0028_room_type/migration.sql` (already applied; never edited). Defaults to `'apartment'`; preserves stored `bedrooms`/`bathrooms` when editing to `'shop'`/`'office'`; preserves stored `room_type` on legacy edits. |
| Standalone Rooms table, filters, sorting, pagination & responsive mobile cards | `PROP-005`, `PROP-006`, `LP-11`, `LP-16` | `RoomsWorkspace` mounted at `/connected#rooms`; 10/page pagination; sortable headers; `<FilterBar>` with Search, Building, Type, Status, Show archived, Clear filters; responsive card layout at `<= 760px`. |
| Add/Edit room drawer & limit handling | `PROP-005`, `PLAN-002`, `LP-13`, `LP-16` | Building selector preselects filtered or sole building (locked on Edit); Apartment shows optional Bedrooms/Bathrooms, Shop/Office hides and omits them; `"Room added."` feedback; preserves `"Active room limit reached"` drawer on `UNIT_LIMIT_REACHED`. |
| Row actions, reservations, archive/delete confirmations & lease handoff | `PROP-006`, `LEASE-001`, `MOVE-007`, `LP-16`, `LP-21`, `LP-32` | `ActionMenu` (portalled) preserves `Assign tenant`, `Continue lease`, `Unassign tenant`, `Continue move-out`, `Reserve room`, `View reservations` / `Cancel reservation`, `Edit`, `Archive`, and `Delete` with required confirmations. |

---

## 3. Application audit decisions applied

- **Expired active leases remain occupied (`APPLICATION-AUDIT.md` / `MOVE-007`):** `PropertiesService.listRooms()` derives occupancy from active `leases` and open `move_outs` rather than comparing `end_exclusive` to today. A lease past its nominal `end_exclusive` stays `occupied` and surfaces `leaseExpiredOccupied: true` (`Lease past end` hint in the Status cell).
- **Co-owner privacy isolation (`OWN-008`):** When `ctx.role === 'coowner'` (or a staff member lacks `leases.read`/`leases.manage`/`tenants.read`/`moveouts.manage` on a building), `listRooms()` returns occupancy and room details while withholding `currentTenantName`, `activeLeaseId`, and `draftLeaseId`.
- **Single-page heading hierarchy:** Renamed the zero-buildings empty-state card title in `RoomsWorkspace` from `"Rooms"` to `"Room directory"` so the page has a single `"Rooms"` heading (`<h1>Rooms</h1>`), preserving accessibility and existing navigation tests.
- **Scope bug caught by MariaDB integration test:** During Part 3 verification, the new MariaDB integration test caught `this.scope(tx, ctx)` returning the account scope object instead of a boolean principal flag in `listRooms()`. Fixed to `const root = await this.scope(tx, ctx); const principal = ctx.role === 'landlord' && root.principal_user_id === ctx.userId;` and verified with 10/10 passing MariaDB integration tests.

---

## 4. Files and migrations touched

### Backend (`apps/api`)
- [`apps/api/src/property-contracts.ts`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/api/src/property-contracts.ts): Added `roomFilter` schema (`propertyId`, `roomType`, `occupancy`, `includeArchived`, `search`).
- [`apps/api/src/properties-http.ts`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/api/src/properties-http.ts): Added `GET /accounts/:accountId/properties/rooms` route before `:propertyId`.
- [`apps/api/src/properties.ts`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/api/src/properties.ts): Implemented `PropertiesService.listRooms(ctx, f)` with account/building authorization, occupancy/lease/move-out/reservation projection, expired-active-lease handling, and co-owner tenant isolation.
- [`apps/api/tests/mariadb-integration.cjs`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/api/tests/mariadb-integration.cjs): Added MariaDB integration test covering `room_type` default, Shop/Office edit preservation of bedrooms/bathrooms, legacy edit preservation, expired active lease occupancy in `listRooms`, and co-owner tenant-name hiding.

### Frontend (`apps/web`)
- [`apps/web/src/lib/properties-client.ts`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/src/lib/properties-client.ts): Added `RoomRecord` type, `propertiesClient.rooms(account, filters)`, and optional `bedrooms`/`bathrooms` on `UnitInput`.
- [`apps/web/src/components/rooms-workspace.tsx`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/src/components/rooms-workspace.tsx): New standalone Part 3 Rooms workspace component (table, filters, sorting, pagination, zero-buildings state, Add/Edit room drawer, Reservations drawer, Archive/Delete confirmations, and Active room limit reached drawer).
- [`apps/web/src/components/connected.tsx`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/src/components/connected.tsx): Mounted `<RoomsWorkspace>` for `section === 'rooms'`, wiring `?building=<id>` pre-filtering, Dashboard `setupAction === 'unit'`, `onOpenBuildings`, and `onOpenLease`.
- [`apps/web/src/app/globals.css`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/src/app/globals.css): Added `.rooms-sort-btn`, `.rooms-status-cell`, and mobile responsive card layout (`@media (max-width: 760px)`).
- [`apps/web/e2e/rooms-table.spec.ts`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/e2e/rooms-table.spec.ts): Added 5 Part 3 Playwright E2E tests.
- [`apps/web/e2e/buildings-table.spec.ts`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/e2e/buildings-table.spec.ts) and [`apps/web/e2e/dashboard-tasks.spec.ts`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/e2e/dashboard-tasks.spec.ts): Updated API mocks to include `GET /accounts/:accountId/properties/rooms`.

### Migrations
- No new migrations added in Part 3. Existing additive migrations `apps/api/mariadb/migrations/0025_room_type.sql` and `apps/api/prisma/migrations/0028_room_type/migration.sql` were left unchanged; `0025_room_type.sql` was applied to the local development MariaDB database.

---

## 5. Before-and-after click counts

Using the December 5 usability report counting convention (1 click per deliberate button, link, or dropdown trigger; typing inside a form field is not counted as extra clicks):

| Landlord task | Before Part 3 | After Part 3 | Change |
| --- | --- | --- | --- |
| View rooms across all buildings | 2+ per building (Rooms → open building selector → switch each building one by one) | **1 click** (Rooms in sidebar shows all buildings together) | Eliminated per-building switching |
| Add a Shop or Office from Rooms | 3 clicks (select building → Add room → save, with irrelevant Bedroom/Bathroom fields shown) | **2 clicks** (Add room → Save room; Building preselected and Bedroom/Bathroom hidden for Shop/Office) | -1 click and cleaner form |
| Open a building's rooms from Buildings and add a room | 4 clicks (Buildings row menu → View rooms → Add room → Save room) | **3 clicks** (Buildings row menu → View rooms pre-filtered & preselected → Add room → Save room) | -1 click, zero re-selection |
| Check which tenant occupies a room or start move-out | 3–4 clicks (switch building → inspect room → navigate to Leases) | **2 clicks** (Rooms table shows Current tenant directly; row Actions → Unassign tenant / Continue move-out) | -1 to -2 clicks |

---

## 6. Before-and-after screenshots

All screenshots were captured against the live local app (`http://127.0.0.1:3000` + API `http://127.0.0.1:4000`) under [`docs/reviews/landlord-usability-round-2/part-3/screenshots/`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-3/screenshots/):

| View | Before | After |
| --- | --- | --- |
| Rooms page (desktop, empty) | [`before-rooms-desktop.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-3/screenshots/before-rooms-desktop.png) | [`after-rooms-desktop.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-3/screenshots/after-rooms-desktop.png) |
| Rooms table (desktop, Apartment + Shop populated) | — | [`after-rooms-populated-desktop.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-3/screenshots/after-rooms-populated-desktop.png) |
| Add room drawer (desktop) | [`before-add-room-desktop.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-3/screenshots/before-add-room-desktop.png) | [`after-add-room-desktop.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-3/screenshots/after-add-room-desktop.png) |
| Rooms page (mobile 390px) | [`before-rooms-mobile.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-3/screenshots/before-rooms-mobile.png) | [`after-rooms-mobile.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-3/screenshots/after-rooms-mobile.png) |
| Rooms table cards (mobile 390px, Apartment + Shop) | — | [`after-rooms-populated-mobile.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-3/screenshots/after-rooms-populated-mobile.png) |

---

## 7. Tests added/updated and verification results

| Suite | Command | Result |
| --- | --- | --- |
| API TypeScript build | `npm --prefix apps/api run build` | **Passed** |
| Web production build | `npm --prefix apps/web run build` | **Passed** |
| API unit tests | `npm --prefix apps/api run test` | **46/46 passed** |
| Web unit tests | `npm --prefix apps/web run test` | **31/31 passed** |
| Billing & Reports calculators | `node --test tests/billing-calculator.cjs tests/reports-calculator.cjs` | **20/20 passed** (13 billing + 7 reports) |
| MariaDB smoke tests | `node --env-file=.env.mariadb.test --test tests/mariadb-smoke.cjs` | **6/6 passed** |
| MariaDB integration tests (incl. new Part 3 test) | `node --env-file=.env.mariadb.test --test tests/mariadb-integration.cjs` | **10/10 passed** |
| Playwright E2E — Part 3 & navigation/buildings/dashboard | `npx playwright test e2e/rooms-table.spec.ts e2e/phase4-usability.spec.ts e2e/buildings-table.spec.ts e2e/dashboard-tasks.spec.ts` | **21/21 passed** (5 rooms-table + 7 phase4-usability + 3 buildings-table + 6 dashboard-tasks) |
| Playwright E2E — full workspace suite | `npm --prefix apps/web run test:e2e` | **60/61 passed** on initial full run; the single failure (`phase4-usability.spec.ts:329` duplicate `Rooms` heading) was fixed in `rooms-workspace.tsx` and re-verified with `phase4-usability.spec.ts` + `rooms-table.spec.ts` (**12/12 passed**, effective **61/61**) |
| Whitespace / conflict check | `git diff --check` | **Passed** (exit 0) |

### Unverified suites and blockers
- Legacy PostgreSQL suites (`apps/api/tests/e2e-foundation.cjs` and PostgreSQL-specific DB tests) were not run because this machine runs MariaDB 10.6 locally without Docker/PostgreSQL, matching the baseline documented in Parts 1–2.
- `apps/landing` was not modified in Part 3 and its browser suite was not re-run.

---

## 8. Deferred, partially done, or different from the brief

- **Parts 4–7 (Tenants, Leases, Money, Polish)** were intentionally not started per the one-part-at-a-time approval gate.
- **No git commit or push** was performed; all local changes remain ready for review on local `main`.

---

## 9. Assumptions and questions

- **Assumption:** When a landlord opens **Add room** from `/connected#rooms` without a building filter and has multiple buildings, the Building selector defaults to the first active building (or the sole building when only one exists) so creation takes minimal clicks while still allowing switching. When filtered via `/connected?building=<id>#rooms`, it preselects that building.
- **Question for review:** Are you happy with the Part 3 Rooms table, Add/Edit room drawer (Apartment vs. Shop/Office), and mobile card layout in the live app at `http://127.0.0.1:3000/connected#rooms`, and would you like me to proceed to **Part 4 — Tenants**?

---

## 10. Preservation confirmation

- Existing backend validation, account isolation, RBAC/staff/co-owner permissions, approval flows, ledger rules, audit history, room capacity limit (`UNIT_LIMIT_REACHED`), reservation/archive/delete safeguards, and applied migrations (`0001`–`0025` MariaDB, `0028` Prisma) were preserved intact.
- Both local servers remain running for your review:
  - Web app: `http://127.0.0.1:3000` (Rooms: `http://127.0.0.1:3000/connected#rooms`)
  - API server: `http://127.0.0.1:4000`
