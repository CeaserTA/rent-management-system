# Landlord Usability Round 2 — Part 5 Report (Tenants + Rooms Primary Action Adjustment)

Date: 7 December 2026
Branch: `main` (local, unpushed; contains Round 1 Phases 1–6 and Round 2 Parts 0–5)
Status: **Part 5 + Rooms adjustment complete locally — waiting for user approval before Part 6 or pushing**

---

## 1. Plain-language summary

This delivery completes **Part 5 — Tenants** and the requested **Rooms table adjustment**:

### Rooms adjustment (visible primary action on first visit)
- **Visible primary action button:** Each room row now displays its main lifecycle button directly beside the `...` menu on first visit: **Assign tenant** (primary green button on vacant/reserved rooms), **Continue lease** (when a draft lease exists), **Continue move-out** (when move-out is started), or **Unassign tenant** (on occupied rooms).
- **Consolidated details for space:** Floor is shown cleanly under **Room**, **Beds / baths** under **Type** (apartments only), and **Deposit** under **Rent**, with a **Room details** drawer in the `...` **More actions** menu alongside Edit, Reserve room, View reservations, Archive, and Delete. Every row fits comfortably on desktop without horizontal overflow.

### Part 5 — Tenants
- **Full-width searchable, filtered, paginated Tenants table:** Displays **Tenant name**, **Contact person** (placeholder ready for Part 6 persistence), **Phone**, **Email**, **Status**, **Building and Room**, **Balance due** (multi-currency safe, scoped), **Portal access**, and **Actions** (**View / Edit** + `...` row menu for **Change status**, **Assign room**, **Record payment**, **Invite to tenant portal** / **Revoke portal access**, and **Archive**). Supports **Search**, **Status**, **Show archived**, **Clear filters**, 10/page pagination, and responsive mobile cards.
- **Scoped backend enrichment:** `TenantsService.list()` (`GET /accounts/:accountId/tenants`) now attaches account- and grant-scoped active lease (`currentLeaseId`, `currentPropertyName`, `currentUnitName`, `currentCurrency`), unpaid balances (`balances` grouped by currency from `rent_invoices` + `invoice_balance_projection`), portal status (`active`, `invited`, `revoked`, `not_invited`, or `null` when lacking invite permission), and action capability flags.
- **5-tab Tenant detail drawer:**
  1. **Overview:** Contact details, Contact person section (coordinated with Part 6), permission-checked **Reveal TIN and NIN**, and **National ID copy** table with scan status badges (`Held for review`, `Blocked: virus found`, `Clean`) and permission-checked **Download**.
  2. **Lease and room:** Scoped current and past leases with **Open lease**, **Amend / Renew**, and **Assign room** links.
  3. **Payments:** Scoped invoices, payment receipts with **PDF** download, and **Record payment** (using the shared `RecordPaymentDrawer`).
  4. **Portal:** One merged **Tenant portal access** section (eliminating duplicate portal controls) with **Invite to tenant portal**, **Revoke portal access**, active/past login links, and **Invitation history**.
  5. **History:** Identity document and verification history.
- **Simplified Add tenant & Edit Notification preferences:** **Add tenant** requires full name and at least one contact, validates inline before submit with **`Enter a phone number or an email`**, and automatically derives **SMS** when a phone number is provided or **Email** otherwise. **Edit tenant** keeps the saved contact preference editable under **Notification preferences** (`Preferred contact channel`), while preserving phone/email validation, optional TIN/NIN, and national ID upload type/size checks and recovery.

---

## 2. Mapped controls and requirement traceability

| Round 2 item | Source requirements / work packages | Delivered behavior |
| --- | --- | --- |
| Visible primary action on Rooms table | `PROP-005`, `PROP-006`, `LEASE-001`, `LP-11`, `LP-16` | Surfaces `Assign tenant` / `Continue lease` / `Continue move-out` / `Unassign tenant` directly in the Rooms row alongside `...` More actions; consolidates Floor, Beds/baths, and Deposit as clean secondary lines plus a `Room details` drawer. |
| Scoped tenant list API enrichment | `TEN-001`, `TEN-010`, `ACC-002`, `ACC-004`, `SHR-001`, `LP-14`, `LP-18`, `LP-20` | `TenantsService.list()` queries scoped active `leases`, currency-grouped `rent_invoices` + `invoice_balance_projection`, `tenant_links`, and `tenant_portal_invitations`. |
| Tenants table, filters, pagination & row menu | `TEN-001`–`TEN-012`, `PAY-004`, `LP-11`, `LP-18`–`LP-20` | Full-width responsive table with 9 columns, 10/page pagination, Status/Archived/Search filters, `View / Edit`, and `ActionMenu` (Change status, Assign room, Record payment, Invite/Revoke portal access, Archive). |
| 5-tab Tenant details & merged Portal section | `TEN-001`–`TEN-012`, `FILE-001`, `LP-10`, `LP-18`–`LP-20` | Overview, Lease and room, Payments, Portal (merged with `Invite to tenant portal`), and History tabs inside a wide drawer. |
| Add tenant contact rule & Edit Notification preferences | `TEN-001`, `NOT-001`, `LP-18` | Add tenant validates `Enter a phone number or an email` and derives `sms` vs `email`; Edit tenant exposes `Notification preferences` (`Preferred contact channel`), preserving `tenant-portal.tsx` compatibility. |

---

## 3. Application audit decisions applied

- **Live MariaDB column verification:** Visual inspection of the live Part 5 screenshot caught `v.balance` and `i.document_state` (rather than `v.balance_due` and `i.state`) on MariaDB `invoice_balance_projection` / `rent_invoices` in `TenantsService.list()`. Fixed immediately, rebuilt, and verified on live MariaDB with zero errors.
- **Desktop 9-column fit:** Visual inspection of `after-tenants-desktop.png` caught slight right-edge clipping of `View / Edit` on 1440px viewports; tightened `.tenants-table` cell padding and email ellipsis so all 9 columns + actions fit cleanly without horizontal scrolling.
- **Coordinated Contact person placeholder:** Included the `Contact person` table column (`contactPersonName: null`) and Overview section ready for Part 6's additive schema & API persistence.

---

## 4. Files and migrations touched

### Backend (`apps/api`)
- [`apps/api/src/tenants.ts`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/api/src/tenants.ts): Enriched `TenantsService.list()` with account- and grant-scoped active lease, multi-currency unpaid balances, portal access status, and action capability flags.

### Frontend (`apps/web`)
- [`apps/web/src/components/rooms-workspace.tsx`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/src/components/rooms-workspace.tsx): Surfaced visible `Assign tenant` / `Continue lease` / `Continue move-out` / `Unassign tenant` buttons in each row, consolidated Floor/Beds-baths/Deposit as secondary cell lines, and added a `Room details` drawer in More actions.
- [`apps/web/src/lib/tenants-client.ts`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/src/lib/tenants-client.ts): Added `TenantBalance`, `PortalStatus`, and enriched list fields on `Tenant`.
- [`apps/web/src/components/tenant-workspace.tsx`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/src/components/tenant-workspace.tsx): Built the Part 5 searchable/filtered/paginated Tenants table, 5-tab Tenant detail drawer (Overview, Lease and room, Payments, merged Portal, History), row actions menu, simplified Add tenant form (`Enter a phone number or an email`, auto-derived SMS/Email), and Edit tenant **Notification preferences**.
- [`apps/web/src/components/connected.tsx`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/src/components/connected.tsx): Passed `timezone`, `canRecordPayment`, `readOnly`, and `onOpenLease` to `TenantWorkspace`.
- [`apps/web/src/app/globals.css`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/src/app/globals.css): Added `.rooms-cell-stack`, `.rooms-row-actions`, `.btn-compact`, `.tenant-name-link`, `.tenant-notif-prefs`, and responsive `.tenants-table` styles.
- [`apps/web/e2e/tenants-table.spec.ts`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/e2e/tenants-table.spec.ts): Added 3 comprehensive Part 5 Playwright E2E tests.
- [`apps/web/e2e/rooms-table.spec.ts`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/e2e/rooms-table.spec.ts): Added assertion verifying `Assign tenant` is visibly rendered in vacant rows on first visit.
- [`apps/web/e2e/phase5-usability.spec.ts`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/e2e/phase5-usability.spec.ts): Updated Test 5C to match Part 5's `Enter a phone number or an email` Add tenant validation.

### Migrations
- No database migrations were added or modified in Part 5. All applied migrations (`0001`–`0025` MariaDB, `0028` Prisma) remain untouched.

---

## 5. Before-and-after click counts

Using the December 5 usability report counting convention (1 click per deliberate button, link, or dropdown trigger; typing inside a form field is not counted):

| Landlord task | Before Part 5 | After Part 5 | Change |
| --- | --- | --- | --- |
| Start Assign tenant from Rooms | 2 clicks (row `...` menu → Assign tenant) | **1 click** (visible **Assign tenant** button right on the row) | **-1 click**, immediately discoverable |
| Add a tenant (with phone or email) | 4 clicks (Add tenant → choose Preferred channel → enter contact → Save tenant profile) | **2 clicks** (Add tenant → Save tenant profile; SMS/Email derived automatically) | **-2 clicks** |
| View a tenant's balance and portal status | 3–4 clicks (Tenants → select tenant → switch to Portal tab → navigate to Invoices for balance) | **1 click** (Tenants page shows Building & Room, Balance due, and Portal access directly in the table) | **-2 to -3 clicks** |

---

## 6. Before-and-after screenshots

All screenshots were captured against the live local app (`http://127.0.0.1:3000` + API `http://127.0.0.1:4000`) under [`docs/reviews/landlord-usability-round-2/part-5/screenshots/`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-5/screenshots/):

| View | Before | After |
| --- | --- | --- |
| Rooms table with visible Assign tenant (desktop) | [`before-rooms-table-desktop.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-5/screenshots/before-rooms-table-desktop.png) | [`after-rooms-table-desktop.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-5/screenshots/after-rooms-table-desktop.png) |
| Add tenant drawer (desktop) | [`before-add-tenant-desktop.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-5/screenshots/before-add-tenant-desktop.png) | [`after-add-tenant-desktop.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-5/screenshots/after-add-tenant-desktop.png) |
| Tenants page (desktop) | [`before-tenants-desktop.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-5/screenshots/before-tenants-desktop.png) | [`after-tenants-desktop.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-5/screenshots/after-tenants-desktop.png) |
| Tenants page (mobile 390px) | [`before-tenants-mobile.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-5/screenshots/before-tenants-mobile.png) | [`after-tenants-mobile.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-5/screenshots/after-tenants-mobile.png) |

---

## 7. Tests added/updated and verification results

| Suite | Command | Result |
| --- | --- | --- |
| API TypeScript build | `npm --prefix apps/api run build` | **Passed** |
| Web production build | `npm --prefix apps/web run build` | **Passed** |
| API unit tests | `npm --prefix apps/api run test` | **46/46 passed** |
| Web unit tests | `npm --prefix apps/web run test` | **31/31 passed** |
| MariaDB integration tests | `node --env-file=.env.mariadb.test --test tests/mariadb-integration.cjs` | **10/10 passed** |
| Playwright E2E — Part 5 (`tenants-table.spec.ts`) | `npx playwright test e2e/tenants-table.spec.ts` | **3/3 passed** |
| Playwright E2E — full workspace suite | `npm --prefix apps/web run test:e2e` | **69/69 passed** |
| Whitespace / conflict check | `git diff --check` | **Passed** (exit 0) |

### Unverified suites and blockers
- Legacy PostgreSQL suites (`apps/api/tests/e2e-foundation.cjs` and PostgreSQL-specific DB tests) remain unrun on this MariaDB-only machine without Docker.
- `apps/landing` was untouched in Part 5.

---

## 8. Deferred, partially done, or different from the brief

- **Contact person persistence** (database columns, API create/edit fields, and form inputs) is intentionally scheduled for **Part 6 — Contact person**; the Tenants table column and Overview card are already positioned to wire directly into Part 6.
- **Part 7 (Audit and cleanup)** was not started per the one-part-at-a-time approval gate.
- **No git commit or push** was performed; all local changes remain ready for review on local `main`.

---

## 9. Assumptions and questions

- **Assumption:** On Add tenant, SMS is automatically derived whenever a phone number is provided (even if both phone and email are entered), matching the Part 5 brief; landlords can switch to Email anytime under **Edit tenant → Notification preferences**.
- **Question for review:** Are you happy with the visible **Assign tenant** button on the Rooms table and the new Part 5 Tenants table, 5-tab detail drawer, and simplified Add tenant form in the live app, and would you like me to proceed to **Part 6 — Contact person**?

---

## 10. Preservation confirmation

- Existing backend validation, account isolation, RBAC/staff/co-owner permissions, TIN/NIN privacy reveal, national ID scan status and upload recovery, portal invitation/revocation history, ledger rules, audit records, and applied migrations (`0001`–`0025` MariaDB, `0028` Prisma) were preserved intact.
- Both local servers remain running for your review:
  - Web app: `http://127.0.0.1:3000` (Rooms: `http://127.0.0.1:3000/connected#rooms`, Tenants: `http://127.0.0.1:3000/connected#tenants`)
  - API server: `http://127.0.0.1:4000`
