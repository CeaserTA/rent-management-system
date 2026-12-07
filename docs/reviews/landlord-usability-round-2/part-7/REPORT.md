# Landlord Usability Round 2 — Part 7 Final Report (Automated Tenant Status, Audit & Cleanup)

Date: 7 December 2026
Branch: `main` (local, unpushed; contains Round 1 Phases 1–6 and Round 2 Parts 0–7)
Status: **Round 2 Parts 1–7 complete locally — waiting for user review and explicit approval before committing or pushing**

---

## 1. Plain-language summary

This final delivery completes **automated tenant status transitions** and **Part 7 — Audit and cleanup**:

### Automated tenant status transitions
- **Automatic `prospect` → `active` on lease activation (`leases.activate`):** Activating a lease for a `prospect` tenant automatically transitions the tenant's status to **Active** and records an `audit_events` entry (`tenant.status_auto_activated`).
- **Automatic `prospect` → `active` on rent payment (`payments.recordCash`):** Recording a rent payment for a `prospect` tenant automatically transitions the tenant's status to **Active** and records an `audit_events` entry (`tenant.status_auto_activated`). A tenant who has paid can no longer remain a Prospect.
- **Automatic `active` / `notice_given` → `past` on move-out completion (`payments.completeMoveOut`):** Completing move-out automatically marks the tenant as **Past** when they have no remaining active leases in the account, recording `tenant.status_auto_past`.
- **Safeguards preserved:** Blacklisted and archived tenants are never automatically changed, and landlords can still manually override tenant status anytime via **Change status**.

### Part 7 — Audit and cleanup
- **Updated Application Audit ([`APPLICATION-AUDIT.md`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/APPLICATION-AUDIT.md)):** Every major page and section is inventoried against the implemented app with its purpose, unique actions, expected use, KEEP/MERGE/REMOVE recommendation, rationale, and risk, followed by a ranked list of 5 future simplification proposals pending explicit user approval.
- **Updated Final Control Traceability Matrix ([`TRACEABILITY.md`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/TRACEABILITY.md)):** Every control from the Part 0 baseline is traced to its implemented destination and automated verification test.
- **Zero unapproved removals:** Deposits, Approvals, Notifications, Activity & audit, Support, Connection status, Private files, Your sessions, Workspace guidance, and all legacy route redirects remain reachable and intact.

---

## 2. Files and migrations touched in Part 7

### Backend (`apps/api`)
- [`apps/api/src/leases.ts`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/api/src/leases.ts): Automatically promotes `prospect` tenants to `active` on lease activation with audited `tenant.status_auto_activated` event.
- [`apps/api/src/payments.ts`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/api/src/payments.ts): Automatically promotes `prospect` tenants to `active` on rent payment (`tenant.status_auto_activated`) and marks `active`/`notice_given` tenants `past` on move-out completion when no other active lease remains (`tenant.status_auto_past`).
- [`apps/api/tests/mariadb-integration.cjs`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/api/tests/mariadb-integration.cjs): Added Part 7 MariaDB integration test verifying `prospect` → `active` on payment, `active` → `past` on move-out completion, and both audit events.

### Documentation (`docs/reviews/landlord-usability-round-2/`)
- [`APPLICATION-AUDIT.md`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/APPLICATION-AUDIT.md): Updated final application audit and ranked simplification proposals.
- [`TRACEABILITY.md`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/TRACEABILITY.md): Updated final control traceability matrix.
- [`part-7/REPORT.md`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-7/REPORT.md): This final round report.

### Migrations
- No new migrations added in Part 7. Additive migrations delivered across Round 2 remain `0025_room_type.sql` / `0028_room_type` (Part 3) and `0026_tenant_contact_person.sql` / `0029_tenant_contact_person` (Part 6).

---

## 3. Completed Round 2 click counts (December 5 convention)

1 click per deliberate button, link, or dropdown trigger; typing inside a form field is not counted:

| Core landlord task | Before Round 2 (Dec 5 baseline) | After Round 2 (Parts 1–7) | Improvement |
| --- | --- | --- | --- |
| **Add room** (from Rooms) | 4 clicks (Buildings → select building → Units tab → Add unit → Save) | **2 clicks** (Rooms → Add room → Save room; building preselected, bedrooms/bathrooms hidden for Shop/Office) | **-2 clicks** |
| **Assign tenant** (from Rooms, existing tenant) | 7 clicks (Rooms/Buildings → Leases → New lease → Tenant → Building → Room → Save & activate) | **3 clicks** (visible **Assign tenant** button on row → select Tenant → Save & activate; Building & Room locked) | **-4 clicks** |
| **Unassign tenant through closure** (no held deposit) | 9+ clicks across Leases, Move-out drawer, Deposits, and Closure card | **5 clicks** in one resumable drawer (visible **Unassign tenant** button → Save move-out details → Confirm all remaining checks → Confirm closure → Complete move-out) | **-4+ clicks**, zero page hopping |
| **Add tenant** (with phone or email) | 4 clicks (Add tenant → choose Preferred channel → enter contact → Save) | **2 clicks** (Add tenant → Save tenant profile; SMS/Email auto-derived; optional Contact person supported) | **-2 clicks** |
| **View tenant balance and portal status** | 3–4 clicks (Tenants → select tenant → Portal tab + Invoices for balance) | **1 click** (Tenants table displays Building & Room, Balance due, and Portal access directly) | **-2 to -3 clicks** |

---

## 4. Verification results across the full completed round

| Suite | Command | Result |
| --- | --- | --- |
| API TypeScript build | `npm --prefix apps/api run build` | **Passed** |
| Web production build | `npm --prefix apps/web run build` | **Passed** |
| API unit tests | `npm --prefix apps/api run test` | **46/46 passed** |
| Web unit tests | `npm --prefix apps/web run test` | **31/31 passed** |
| Billing & Reports calculators | `node --test tests/billing-calculator.cjs tests/reports-calculator.cjs` | **20/20 passed** (13 billing + 7 reports) |
| MariaDB smoke tests | `node --env-file=.env.mariadb.test --test tests/mariadb-smoke.cjs` | **6/6 passed** |
| MariaDB integration tests (incl. Parts 3, 6, 7) | `node --env-file=.env.mariadb.test --test tests/mariadb-integration.cjs` | **12/12 passed** |
| Playwright E2E — full workspace suite (verified in Part 6; frontend unchanged in Part 7) | `npm --prefix apps/web run test:e2e` | **70/70 passed** |
| Whitespace / conflict check | `git diff --check` | **Passed** (exit 0) |

### Unverified suites and blockers
- Legacy PostgreSQL suites (`apps/api/tests/e2e-foundation.cjs` and PostgreSQL-specific DB tests) remain unrun on this MariaDB-only machine without Docker.
- `apps/landing` was untouched across Parts 3–7.

---

## 5. Ranked simplification proposals for future approval

All five proposals in [`APPLICATION-AUDIT.md`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/APPLICATION-AUDIT.md) remain untouched until explicitly approved:
1. Unified Approvals queue (Expenses + Invoice corrections + Receipt reversals) — Medium benefit, High risk.
2. Collapse Notifications provider settings under an expandable Advanced card — Low benefit, Low risk.
3. Collapse Settings → Connection status under Settings → Diagnostics — Low benefit, Moderate risk.
4. Consolidate standalone Deposits into lease-scoped Deposit view — High benefit, High risk.
5. Merge sidebar "A little guidance?" into a persistent Help destination — Low benefit, Medium risk.

---

## 6. Preservation confirmation

- All existing functionality, backend validation, account isolation, RBAC/staff/co-owner permissions, approval flows, ledger rules, audit records, notification routing (notices strictly to tenant, never Contact person), legacy redirects, and applied migrations (`0001`–`0026` MariaDB, `0028`–`0029` Prisma) were preserved intact.
- All local services remain running for your final review:
  - **Web app:** `http://127.0.0.1:3000`
  - **API server:** `http://127.0.0.1:4000`
  - **MariaDB 10.6:** `127.0.0.1:3307`
- **No git commit or push** has been executed. Waiting for your explicit approval before committing or pushing.
