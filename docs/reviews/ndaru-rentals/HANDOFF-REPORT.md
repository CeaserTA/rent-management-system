# Ndaru Rentals Single-Organization Conversion — Local Handoff Report

**Date:** 7 December 2026  
**Governance Overlay:** [CR-012-ndaru-single-organization.md](../../changes/CR-012-ndaru-single-organization.md)  
**Active Implementation Branch:** `feat/ndaru-rentals` (local only, unpushed)  
**Archived SaaS Landing Branch:** `archive/saas-landing` at commit `1fc6195` (contains complete pre-Ndaru baseline including Round 1–2 usability work, `apps/landing` source, `public/screenshots/finance-room-stats.png`, `public-pricing.tsx`, and landing tests; excludes `debug.log` and `apps/web/debug.log`)

---

## 1. Summary of Delivered Changes

This scoped change converts the repository into **Ndaru Rentals' private single-organization property management application** while preserving the existing `apps/web` frontend layout, styling, components, routes, and rental workflows.

### 1.1 SaaS Surfaces Removed / Retired

| Area | Action Taken | Files / Endpoints |
|---|---|---|
| Public landing & marketing | Archived on `archive/saas-landing` (`1fc6195`), removed from active branch, cleaned from workspace/lockfile/CI/Verpex release | `apps/landing` removed; `package.json`, `package-lock.json`, `.github/workflows/frontend.yml`, `scripts/deployment/verpex-release.sh` |
| Self-service signup | Retired `/signup` UI (redirects to `/login`), removed login signup & website links, retired `POST /api/v1/auth/signup` with `410 Gone` (`ENDPOINT_RETIRED`) | `apps/web/src/components/application.tsx`, `apps/api/src/http.ts` |
| Public pricing & enquiries | Retired `GET /api/v1/public/billing`, `OPTIONS/POST /api/v1/public/enquiries`, and `/api/v1/platform/enquiries*` with `410 Gone`; removed `/api/v1/public` CORS middleware; preserved historical DB rows | `apps/api/src/http.ts` |
| Subscriptions & entitlements | Retired `GET /api/v1/accounts/:accountId/subscription`, `/api/v1/platform/billing*`, and `/api/v1/platform/accounts/:id/subscription*` with `410 Gone`; updated `apps/api/src/plan-features.ts` so valid Ndaru access works with **zero subscription rows** and is unaffected by expired/capped legacy rows; removed trial banner, plan card, and subscription polling from `connected.tsx` | `apps/api/src/plan-features.ts`, `apps/api/src/http.ts`, `apps/web/src/components/connected.tsx` |
| Platform administration & account switcher | Retired `/api/v1/platform/*` routes with `410 Gone`; stripped `platformPermissions` from `/auth/me` (legacy `platform_operator_grants` grants no implicit Ndaru access); removed `PlatformWorkspace` mounting and multi-landlord account switcher | `apps/api/src/auth.ts`, `apps/api/src/http.ts`, `apps/web/src/components/connected.tsx`, `apps/web/src/components/landlord-layout.tsx` |
| SaaS support ticketing | Retired `/api/v1/accounts/:accountId/support-messages*` and `/api/v1/platform/support-messages*` with `410 Gone`; removed Support nav item and workspace mounting; preserved historical DB tables | `apps/api/src/http.ts`, `apps/web/src/components/landlord-layout.tsx`, `apps/web/src/components/connected.tsx` |

### 1.2 Ndaru Rentals Organization, Users, Building Roles & Profile

- **Database migration (additive, backward-compatible):**
  - MariaDB: `apps/api/mariadb/migrations/0027_ndaru_building_roles.sql` (applied cleanly to both `rental_dev_mariadb` and `rental_test`).
  - Prisma mirror: `apps/api/prisma/migrations/0030_ndaru_building_roles/migration.sql`.
  - Adds `memberships.is_super_admin` (`BOOLEAN NOT NULL DEFAULT FALSE`), `memberships.default_property_id`, and `membership_building_assignments(id, account_id, membership_id, property_id, building_role CHECK IN ('manager','staff','accountant'), is_primary, created_at, updated_at)` with `UNIQUE(account_id, membership_id, property_id)`.
  - Previously applied migrations (`0001`–`0026` MariaDB, `0001`–`0029` Prisma) remain untouched.
- **Backend services & APIs:**
  - `apps/api/src/ndaru-roles.ts` (`NdaruUsersService`):
    - `GET /api/v1/accounts/:accountId/ndaru-users` (Super Admin only)
    - `POST /api/v1/accounts/:accountId/ndaru-users` (creates user + pending membership + `membership_building_assignments` + synced `membership_grants` + single-use invitation via existing `account_invitations` / `invitation_deliveries`)
    - `POST /api/v1/accounts/:accountId/ndaru-users/:id/access` (transactional, versioned, requires audit reason + `confirmed: true`, protects last active Super Admin with `409 Conflict`, bumps `grant_version` for immediate session enforcement)
    - `POST /api/v1/accounts/:accountId/ndaru-users/:id/deactivate` (requires audit reason + `confirmed: true`, protects last active Super Admin with `409 Conflict`, revokes sessions/invitations/grants immediately)
  - `GET /api/v1/accounts/:accountId/foundation` returns `isSuperAdmin` and `buildingScope` (`primaryPropertyId`, `defaultPropertyId`, per-building `assignments` and resolved permissions).
  - Self-service personal profile endpoints (strictly bound to `req.context.userId`, never allowing role/building edits):
    - `PATCH /api/v1/auth/profile` (`displayName`, audited)
    - `POST /api/v1/auth/password` (`currentPassword`, `newPassword`, updates scrypt hash, bumps `auth_version`, revokes all other sessions, returns fresh access token, audited)
  - Optional `NDARU_ORGANIZATION_ID` env var in `apps/api/src/config.ts` scopes active contexts exclusively to the bound Ndaru Rentals organization.
- **Explicit Bootstrap CLI:**
  - `apps/api/scripts/bootstrap-ndaru.cjs` — supports `--create` (fresh Ndaru Rentals org + first Super Admin) and `--account-id <uuid> --super-admin-email <email> [--rename]` (explicit bind mode). Never auto-selects the first account and never promotes legacy platform admins.
- **Frontend (`apps/web`, preserving existing design & components):**
  - Ndaru Rentals branding on `/login`, document title, brand logo alt text, sidebar, and footer.
  - **Active building selector** in the sidebar defaulting to the user's primary building; switching buildings resolves per-building permissions immediately.
  - **Users** screen (`apps/web/src/components/ndaru-users-workspace.tsx`, `#users`, Super Admin only) for creating users (Super Admin toggle or per-building `Manager` / `Staff` / `Accountant` + Primary building radio), viewing invitation delivery state (`Invite queued` / `Invite sent` / `Delivery failed`), resending invitations, editing access (reason + confirmation), and deactivating users (reason + confirmation).
  - **Top-bar Account menu** (`landlord-layout.tsx`) with **My profile** drawer (edit own display name, change password, view/revoke active sessions) and **Sign out**.

---

## 2. Role & Building-Scoping Permission Matrix

| Capability / Area | Super Admin | Manager (assigned building) | Staff (assigned building) | Accountant (assigned building) | Tenant |
|---|---|---|---|---|---|
| Organization scope | All buildings | Assigned buildings only | Assigned buildings only | Assigned buildings only | Own active lease(s) |
| Users management (`#users`, invite/edit/deactivate) | Full | Denied (403 / hidden) | Denied (403 / hidden) | Denied (403 / hidden) | Denied |
| Buildings & Rooms (view) | All | Assigned buildings | Assigned buildings | Assigned buildings | Denied |
| Buildings & Rooms (create/edit) | All | Assigned buildings | Denied (403) | Denied (403) | Denied |
| Tenants (view/create/edit) | All | Assigned buildings + unassigned prospects | Assigned buildings + unassigned prospects | View only (assigned buildings) | Self only |
| Tenant identity docs (`tenants.identity`) | All | Assigned buildings | Denied | Denied | Denied |
| Leases & move-out workflow | Full | Full (assigned buildings) | Manage leases & move-outs (no financial closure) | Read only | Read own |
| Invoices (view / manage / correct) | Full | Full (assigned buildings) | View only | Full (assigned buildings) | Read own |
| Cash payments (view / record / refund) | Full | View, record, refund | View & record | View & record | Read own |
| Deposits (view / record / refund) | Full | Full (assigned buildings) | Denied (403 / hidden) | Full (assigned buildings) | Read own |
| Expenses (view / manage / approve) | Full | View, manage, approve | Denied (403 / hidden) | View & manage (no approve) | Denied |
| Reports & exports | Full | Read, issue, export (assigned) | Denied (403 / hidden) | Read, issue, export (assigned) | Denied |
| Activity & audit (`#audit`) | Full | Denied (403 / hidden) | Denied (403 / hidden) | Denied (403 / hidden) | Denied |
| My profile (own display name, password, sessions) | Own user only | Own user only | Own user only | Own user only | Own user only |

**Explicit Tenant-Scoping Rule (`apps/api/src/tenants.ts` & `apps/api/src/policy.ts`):**
- Building-scoped users (`Manager`, `Staff`, `Accountant`) see tenants who have a lease in one of their assigned buildings, plus newly created prospect tenants who have no lease yet (so front-desk staff can onboard a prospect and assign them to a room in their building).
- Tenants leased exclusively in unassigned buildings are hidden from list queries and return `403 Forbidden` on direct API and identity-file access.

---

## 3. Migration & Bootstrap Runbook

1. **Apply additive MariaDB migration:**
   ```bash
   node apps/api/scripts/migrate-mariadb.cjs
   ```
   Applies `apps/api/mariadb/migrations/0027_ndaru_building_roles.sql`.
2. **Explicitly bind or create Ndaru Rentals organization & first Super Admin:**
   - **Fresh organization:**
     ```bash
     node apps/api/scripts/bootstrap-ndaru.cjs \
       --create \
       --super-admin-email admin@ndarurentals.example \
       --super-admin-name "Ndaru Super Admin" \
       --super-admin-password "<min-12-char-password>"
     ```
   - **Bind existing organization:**
     ```bash
     node apps/api/scripts/bootstrap-ndaru.cjs \
       --account-id <explicit-uuid> \
       --super-admin-email <existing-user-email> \
       --rename
     ```
3. **Pin organization in environment:**
   Set `NDARU_ORGANIZATION_ID=<organization-uuid>` in `apps/api/.env`.
4. **SMTP delivery note:**
   Local development runs with `INVITATION_TRANSPORT=dev-spool` and `RECOVERY_TRANSPORT=dev-spool` (local setup links are shown in the Users UI and spooled locally). Production requires `INVITATION_TRANSPORT=smtp` and `RECOVERY_TRANSPORT=smtp` with real SMTP credentials configured at deployment time.

---

## 4. Verification Results

All builds and automated tests were executed locally against MariaDB 10.6 (`127.0.0.1:3307`) and the running Ndaru Rentals servers (`http://127.0.0.1:4000` and `http://127.0.0.1:3000`):

| Suite | Command | Result |
|---|---|---|
| API TypeScript build | `npm --prefix apps/api run build` | **PASS** (0 errors) |
| Web Next.js production build | `npm --prefix apps/web run build` | **PASS** (0 errors) |
| API unit tests | `npm --prefix apps/api run test` | **PASS** (46/46) |
| Web unit tests | `npm --prefix apps/web run test` | **PASS** (31/31) |
| Billing & Reports calculators + MariaDB smoke | `node --test apps/api/tests/billing-calculator.cjs apps/api/tests/reports-calculator.cjs apps/api/tests/mariadb-smoke.cjs` | **PASS** (26/26) |
| MariaDB core integration suite | `node --test apps/api/tests/mariadb-integration.cjs` | **PASS** (12/12) |
| **MariaDB Ndaru single-org & building-roles suite** | `node --test apps/api/tests/mariadb-ndaru.cjs` | **PASS** (5/5 — retired 410s, `/auth/me`, invite→accept→dual-role Manager/Staff/unassigned-403→immediate-revoke, last-Super-Admin 409, My Profile & session revocation, zero subscription rows) |
| Bootstrap CLI (`--create`) | `node apps/api/scripts/bootstrap-ndaru.cjs --create ...` | **PASS** (verified on `rental_test` and `rental_dev_mariadb`) |
| Live Playwright E2E (Chromium headless) | `verify-ndaru-ui.mjs` against `http://127.0.0.1:3000` | **PASS** (5/5 checks, 0 page errors: `/signup`→`/login` Ndaru branding, Super Admin dashboard with Users & no SaaS surfaces, Add user drawer, top-bar Account menu → My profile display name update, Sign out) |
| Whitespace / diff hygiene | `git diff --check` | **PASS** (clean) |

**Unverified suites & blockers (honest reporting):**
- Legacy PostgreSQL-specific test suites (`integration.cjs`, `accounts.cjs`, `properties.cjs`, `tenants.cjs`, `leases.cjs`, `billing.cjs`, `payments.cjs`, `reports.cjs`, `public-access.cjs`, `support-tickets.cjs`) were **not run** because Docker / PostgreSQL is intentionally not installed on this MariaDB-only laptop (`CR-003`).
- Live external SMTP, Redis, S3, ClamAV, and Verpex staging/production cutover remain unpassed external release gates until authorized.

---

## 5. Phase Accounting & Release Gates

- **Original 11-phase baseline accounting (preserved):** 11 phases total (0–10); 7 local software deliveries complete in the baseline record (`0–6`), 4 remaining (`7–10`), plus subsequent authorized overlays (`CR-004` through `CR-012`).
- **Production safety:** Nothing has been pushed or merged to `main`. Verpex production deployment, DNS updates, and redirects for the former public URL remain paused pending explicit user approval.
- **Local app status:** Running locally for review on `http://127.0.0.1:3000` (API `http://127.0.0.1:4000`, MariaDB `127.0.0.1:3307`).
  - Local dev Super Admin created for review: `ndaru-admin@ndarurentals.local` / `NdaruAdminPassword!2026`.
