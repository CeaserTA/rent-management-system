# CR-012: Ndaru Rentals Single-Organization Private Property Management Application

Date: 7 December 2026
Status: Authorized local implementation on `feat/ndaru-rentals` (pending final review before deployment/push)
Archive baseline: `archive/saas-landing` at commit `1fc6195`

## 1. Purpose and scope

This change overlay converts the repository into **Ndaru Rentals' private property management application**, where **Ndaru Rentals** is the sole operating organization.

- **Supersedes:**
  - The shared multi-landlord SaaS operating model in `CR-001-landlord-operating-model.md`.
  - The public marketing landing page (`apps/landing`) in `CR-008-landing-frontend.md`.
  - Self-service landlord signup, public pricing, and public enquiries in `CR-009-public-signup-billing.md`.
  - Commercial plan catalogs, subscription trials, plan-based feature gating, and commercial unit caps in `CR-010-plan-features-trials.md`.
  - Landing-page static export and landing-domain health checks in `CR-011-verpex-reseller-runtime.md`.
  - SaaS landlord-to-platform support ticketing (`CR-005`, `CR-006`, `CR-007`) in active UI and API write paths (historical ticket/reply/audit rows remain preserved under restricted access).
- **Preserves:**
  - All original approved documents (`Documentation_v1.1/INDEX.md`, PRD/FRS 1.2, technical/planning 1.1), `Old_Versions/`, historical phase reports (`docs/implementation/phase-0` through `phase-10`), `docs/implementation/status.json` 11-phase lineage, and all previously applied migrations (`0001`–`0026` MariaDB, `0001`–`0029` Prisma).
  - The existing `apps/web` connected dashboard layout, styling, components, routes, and all rental workflows (buildings, rooms, parking, tenants, leases, rent invoices, payments, deposits, move-outs, expenses, sole/joint ownership, reports, exports, reminders, private files, and tenant portal).
  - Account IDs and internal data isolation boundaries behind a single configured Ndaru Rentals organization (`NDARU_ORGANIZATION_ID` / explicit bootstrap).

## 2. Operating model and per-building roles

Ndaru Rentals operates one organization with internal users holding **one identity** and **per-building role assignments**:

| Role | Scope | Capabilities |
| --- | --- | --- |
| **Super Admin** | Organization-wide | Full rental operations across all buildings, user creation/invitations/deactivation, per-building role assignments, organization settings, approvals, and audit access. Last active Super Admin is protected from deactivation or demotion. |
| **Manager** | Assigned buildings | Manage assigned buildings, rooms, parking, tenants, leases, move-outs, invoices, payments, deposits, expenses, reminders, and reports within existing workflow/approval rules. No user administration or org-wide settings. |
| **Staff** | Assigned buildings | Day-to-day operations and data entry in assigned buildings (rooms, tenants, lease drafts, move-out details, recording payments/expenses subject to existing approval boundaries). Cannot approve corrections/expenses/reversals, complete final move-out closure, or manage users. |
| **Accountant** | Assigned buildings | Rent invoices, payments/receipts, reconciliation, deposits, expenses, financial reports, and exports for assigned buildings, preserving distinct posting, approval, correction, and export permissions. |

- Building-scoped users require at least one building assignment and exactly one **Primary building** (which defaults the workspace on login without granting additional access).
- Switching the active building in the workspace resolves permissions strictly for that building.
- Legacy platform administrator credentials or grants confer **no implicit Ndaru Rentals access**.

## 3. Retired SaaS surfaces

- `apps/landing` removed from `feat/ndaru-rentals` after archiving on `archive/saas-landing` (`1fc6195`).
- `/signup` and `POST /auth/signup` retired; dashboard root routes to Ndaru Rentals sign-in or authenticated workspace.
- `/public/billing`, `/public/enquiries`, platform console, global landlord provisioning/suspension, landlord account switcher, commercial subscriptions/trials/room-caps, and SaaS support ticketing retired at both UI and API layers (returning `410 Gone` / `403 Forbidden` consistently).
- Historical tables and rows (`subscription_*`, `contact_enquiries`, `support_tickets`, `support_replies`) remain untouched in the database for audit preservation.
- Valid Ndaru access works with **no subscription row** and is completely independent of expired or capped legacy subscriptions.

## 4. Invitations, personal profiles, and bootstrap

- Super Admins create users with pending membership + per-building assignments and queue the existing email invitation flow (single-use recipient-bound tokens, resend, expiry, and honest queued/sent/failed delivery state).
- Signed-in users have a top-bar profile menu (**My profile** and **Sign out**) allowing self-service display name updates, password changes, and active session viewing/revocation, while keeping roles, building assignments, and organization settings strictly outside self-service profile editing.
- Initial Ndaru Super Admin bootstrap is explicit (`apps/api/scripts/bootstrap-ndaru.cjs`), binding the installation to an explicitly named organization and first Super Admin without auto-selecting the first account or promoting legacy platform admins.
