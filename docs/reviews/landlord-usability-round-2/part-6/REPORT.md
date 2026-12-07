# Landlord Usability Round 2 — Part 6 Report (Contact Person + UX Adjustments)

Date: 7 December 2026
Branch: `main` (local, unpushed; contains Round 1 Phases 1–6 and Round 2 Parts 0–6)
Status: **Part 6 + requested UX adjustments complete locally — waiting for user approval before Part 7 or pushing**

---

## 1. Plain-language summary

This delivery completes **Part 6 — Contact person** and the four requested UX adjustments:

### Requested UX adjustments
1. **Removed Building currency when adding a new building:** The **Add building** drawer no longer shows a **Building currency** dropdown; new buildings automatically use the landlord account's default currency. Existing buildings' stored currencies and backend validation remain untouched.
2. **Removed Assign room from the Tenants data table:** Removed `Assign room` from the Tenants row `...` menu so the visible **Assign tenant** button in **Rooms** is the single clear entry point.
3. **Removed Preferred contact channel and Language from Tenant details Overview:** The **Overview → Contact details** card now shows only **Phone**, **Email**, and **Status**.
4. **Removed Preferred contact channel from inline Add new tenant (Rooms → Assign tenant → Add new tenant & Leases → New lease → Add new tenant):** Inline tenant creation now requires only full name and at least one contact (validated with **`Enter a phone number or an email`**) and automatically derives **SMS** when a phone number is entered or **Email** otherwise.

### Part 6 — Contact person
- **Additive database migrations:** Added nullable columns `contact_person_name`, `contact_person_phone`, and `contact_person_email` on `tenants` via `0026_tenant_contact_person.sql` (MariaDB, applied to both dev and test databases) and `0029_tenant_contact_person/migration.sql` (Prisma). Existing tenant rows are preserved intact with `NULL` values.
- **Compatible API & validation:** `tenantInput` in `tenant-contracts.ts` accepts optional nullable `contactPersonName`, `contactPersonPhone`, and `contactPersonEmail`, reusing the existing international phone (`+...`) and email validation. Legacy create payloads default to `null`; legacy edit payloads omitting `contactPerson*` preserve stored values.
- **Tenants UI:** Optional **Contact person (optional)** section added to **Add/Edit tenant** (with inline phone/email validation), **Contact person** name displayed in the **Tenants** table (and searchable), and full Contact person details (**Name**, **Phone**, **Email**) displayed in **Tenant details → Overview**.
- **Unchanged notification routing:** Rent reminders and notices continue to be sent exclusively to the tenant's own phone/email.

---

## 2. Mapped controls and requirement traceability

| Round 2 item | Source requirements / work packages | Delivered behavior |
| --- | --- | --- |
| Additive Contact person schema & API | `TEN-001`, `LP-18` | `0026_tenant_contact_person.sql` (MariaDB) & `0029_tenant_contact_person/migration.sql` (Prisma); optional nullable fields in `tenant-contracts.ts` and `tenants.ts` preserving legacy create/edit payloads. |
| Contact person UI & validation | `TEN-001`, `LP-11`, `LP-18` | Optional Contact person fieldset on Add/Edit tenant with inline phone/email validation; Contact person name in Tenants table; full Name/Phone/Email in Tenant details Overview. |
| Notification routing unchanged | `NOT-001`, `NOT-002`, `LP-34` | Reminder and notification pipelines remain bound strictly to the tenant's own `phone`, `email`, and `preferred_channel`. |
| Requested UX simplifications | `PROP-004`, `TEN-001`, `LEASE-001`, `LP-16`, `LP-18`, `LP-21` | Removed Building currency selector on Add building, Assign room from Tenants row menu, Preferred contact channel & Language from Tenant Overview, and Preferred contact channel from inline Add new tenant. |

---

## 3. Application audit decisions applied

- **Tenant detail tab bar polish:** Visual inspection of `after-tenant-overview-contact-person.png` caught missing spacing on `.tenant-detail-sheet .app-tabs`; added clean pill-tab styling in `globals.css` and re-captured the screenshot.
- **Legacy edit safety:** `TenantsService.edit()` explicitly preserves stored `contact_person_*` values whenever `contactPerson*` is omitted (`undefined`) in a request payload, while allowing explicit clearing via `null` or `""`.

---

## 4. Files and migrations touched

### Migrations (additive only; previously applied migrations untouched)
- [`apps/api/mariadb/migrations/0026_tenant_contact_person.sql`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/api/mariadb/migrations/0026_tenant_contact_person.sql): Added nullable `contact_person_name`, `contact_person_phone`, `contact_person_email` columns on `tenants` (applied to local dev and `rental_test` MariaDB).
- [`apps/api/prisma/migrations/0029_tenant_contact_person/migration.sql`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/api/prisma/migrations/0029_tenant_contact_person/migration.sql): Matching PostgreSQL/Prisma additive migration.

### Backend (`apps/api`)
- [`apps/api/src/tenant-contracts.ts`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/api/src/tenant-contracts.ts): Added optional nullable `contactPersonName`, `contactPersonPhone`, and `contactPersonEmail` reusing existing `phone` and `email` validators.
- [`apps/api/src/tenants.ts`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/api/src/tenants.ts): Added Contact person columns to `columns`, `list()` (including search), `create()`, and `edit()` (preserving stored values on legacy edits).
- [`apps/api/tests/mariadb-integration.cjs`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/api/tests/mariadb-integration.cjs): Added Part 6 MariaDB integration test covering validation, legacy create, new create, list/detail return, legacy edit preservation, and unchanged tenant notification contact.

### Frontend (`apps/web`)
- [`apps/web/src/components/property-workspace.tsx`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/src/components/property-workspace.tsx): Replaced visible Building currency selector on Add building with hidden account default currency input.
- [`apps/web/src/components/lease-workspace.tsx`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/src/components/lease-workspace.tsx): Removed Preferred contact channel dropdown from inline `NewLeaseTenant` (deriving SMS vs Email automatically and validating `Enter a phone number or an email`).
- [`apps/web/src/lib/tenants-client.ts`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/src/lib/tenants-client.ts): Added `contactPersonPhone` and `contactPersonEmail` to `Tenant` and all three optional `contactPerson*` fields to `TenantInput`.
- [`apps/web/src/components/tenant-workspace.tsx`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/src/components/tenant-workspace.tsx): Removed `Assign room` from Tenants row menu; removed `Preferred contact channel` and `Language` from Overview; wired optional Contact person fieldset on Add/Edit tenant (with inline phone/email validation) and full Contact person details in Overview.
- [`apps/web/src/app/globals.css`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/src/app/globals.css): Added `.tenant-detail-sheet .app-tabs` and `.app-tab` styling.
- [`apps/web/e2e/tenants-table.spec.ts`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/e2e/tenants-table.spec.ts), [`apps/web/e2e/building-activation.spec.ts`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/e2e/building-activation.spec.ts), [`apps/web/e2e/lease-setup.spec.ts`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/e2e/lease-setup.spec.ts): Added Part 6 E2E test and updated assertions for the removed Building currency and inline Preferred contact channel fields.

---

## 5. Before-and-after click counts

Using the December 5 usability report counting convention:

| Landlord task | Before Part 6 | After Part 6 | Change |
| --- | --- | --- | --- |
| Add a new building | 3+ clicks (Add building → check/pick Building currency → Save building) | **2 clicks** (Add building → Save building; account default currency applied automatically) | **-1 click** |
| Add a new tenant inline during Assign tenant | 4 clicks (Add new tenant → select Preferred channel → enter contact → Save tenant) | **2 clicks** (Add new tenant → Save tenant; channel derived automatically) | **-2 clicks** |
| Record and view a tenant's Contact person | Not supported | **2 clicks** to add on Add/Edit tenant; **1 click** to view Contact person name in table or full details in Overview | New capability |

---

## 6. Screenshots

Captured against the live local app (`http://127.0.0.1:3000` + API `http://127.0.0.1:4000`) under [`docs/reviews/landlord-usability-round-2/part-6/screenshots/`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-6/screenshots/):

| View | Screenshot |
| --- | --- |
| Add building without Building currency (desktop) | [`after-add-building-no-currency.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-6/screenshots/after-add-building-no-currency.png) |
| Add tenant with optional Contact person fields (desktop) | [`after-add-tenant-contact-person.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-6/screenshots/after-add-tenant-contact-person.png) |
| Tenants table showing Contact person name (desktop) | [`after-tenants-table-contact-person.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-6/screenshots/after-tenants-table-contact-person.png) |
| Tenant Overview showing full Contact person details (desktop) | [`after-tenant-overview-contact-person.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-6/screenshots/after-tenant-overview-contact-person.png) |
| Tenant Overview (mobile 390px) | [`after-tenant-overview-mobile.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-6/screenshots/after-tenant-overview-mobile.png) |

---

## 7. Tests added/updated and verification results

| Suite | Command | Result |
| --- | --- | --- |
| API TypeScript build | `npm --prefix apps/api run build` | **Passed** |
| Web production build | `npm --prefix apps/web run build` | **Passed** |
| API unit tests | `npm --prefix apps/api run test` | **46/46 passed** |
| Web unit tests | `npm --prefix apps/web run test` | **31/31 passed** |
| MariaDB integration tests (incl. new Part 6 test) | `node --env-file=.env.mariadb.test --test tests/mariadb-integration.cjs` | **11/11 passed** |
| Playwright E2E — Part 6 (`tenants-table.spec.ts`) | `npx playwright test e2e/tenants-table.spec.ts` | **4/4 passed** |
| Playwright E2E — full workspace suite | `npm --prefix apps/web run test:e2e` | **70/70 passed** |
| Whitespace / conflict check | `git diff --check` | **Passed** (exit 0) |

### Unverified suites and blockers
- Legacy PostgreSQL suites (`apps/api/tests/e2e-foundation.cjs` and PostgreSQL-specific DB tests) remain unrun on this MariaDB-only machine without Docker.
- `apps/landing` was untouched in Part 6.

---

## 8. Deferred, partially done, or different from the brief

- **Part 7 — Audit and cleanup** was intentionally not started per the one-part-at-a-time approval gate.
- **No git commit or push** was performed; all local changes remain ready for review on local `main`.

---

## 9. Assumptions and questions

- **Confirmed decision (7 December 2026):** The user confirmed that rent reminders and notices must go **only to the tenant** and **not** to the contact person. Contact person details remain strictly for landlord reference.
- **Approval gate:** Are you happy with Part 6 and the four UX adjustments in the live app, and would you like me to proceed to **Part 7 — Audit and cleanup**?

---

## 10. Preservation confirmation

- Existing backend validation, account isolation, RBAC/staff/co-owner permissions, notification routing, TIN/NIN privacy reveal, ledger rules, audit records, and previously applied migrations (`0001`–`0025` MariaDB, `0028` Prisma) were preserved intact.
- Both local servers remain running for your review:
  - Web app: `http://127.0.0.1:3000` (Buildings: `/connected#properties`, Rooms: `/connected#rooms`, Tenants: `/connected#tenants`)
  - API server: `http://127.0.0.1:4000`
