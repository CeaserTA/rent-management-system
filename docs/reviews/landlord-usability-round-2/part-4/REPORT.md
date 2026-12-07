# Landlord Usability Round 2 — Part 4 Report (Assign and unassign tenants)

Date: 7 December 2026
Branch: `main` (local, unpushed; contains Round 1 Phases 1–6 and Round 2 Parts 0–4)
Status: **Part 4 complete locally — waiting for user approval before Part 5 or pushing**

---

## 1. Plain-language summary

Part 4 delivers room-bound **Assign tenant** and one unified, resumable **Unassign tenant** workflow across **Rooms** and **Lease details**:

- **Room-bound Assign tenant:** Clicking **Assign tenant** from a vacant or reserved room on `/connected#rooms` opens the shared **Save & activate** lease form directly in place with **Building** and **Room** filled and locked, editable defaults for **Rent per billing period** and **Security deposit**, optional **Lease ends on**, collapsed **More terms** (auto-opening on validation error), inline **Add new tenant**, **Save as draft**, and eligible **Convert eligible reservation** selection before activation. Outside this room-bound action (e.g. **New lease** on Leases), the separate Building-first and Room dependent dropdowns remain unchanged.
- **Inactive building guidance:** Clicking **Assign tenant** on a room whose building is still in draft setup opens a **Building setup required** drawer explaining why activation is needed and linking directly via **Go to Building setup** to `/connected?building=<id>&tab=ownership#properties`.
- **Draft recovery:** If lease creation succeeds but activation fails (for example due to an overlap conflict), the saved draft is preserved and a persistent alert explains the failure and directs the landlord to **Continue lease**.
- **Resumable 4-step Unassign tenant flow:** Launching **Unassign tenant** or **Continue move-out** from Rooms—or opening the **Move-out** tab in Lease details (including legacy `/connected#move-outs` redirects)—presents one shared, resumable 4-step workflow:
  1. **1. Move-out details:** Notice date, intended vacating date, actual vacating date, inspection/repairs status, keys returned, and notes. Saving lets the landlord leave and resume at any time via **Continue move-out**.
  2. **2. Final balance:** Shows unpaid balance, oldest unpaid invoice, overpayment credit, **Record payment** (using the shared `RecordPaymentDrawer`), and **Apply overpayment credit**.
  3. **3. Deposit summary:** Shows Expected deposit, Received, Deducted, Refunded, and Held balance, plus protected **Deduct from deposit** and **Refund deposit** actions (requiring amount, reason, and confirmation). Standalone **Deposits** and deposit receipt entry remain intact.
  4. **4. Closure:** Surfaces every unmet backend gate in a live **Readiness checklist** (move-out details saved, actual vacating date recorded, inspection ready & keys returned, held security deposit settled to zero, and all 7 move-out review checks confirmed), lets authorized users mark review checks reviewed, and enables **Complete move-out** with **Unpaid balance at move-out** (`None, fully paid`, `Keep as debt owed`, `Write off`), closure reason, and explicit confirmation. Users without move-out closure permission see a plain-language notice and cannot complete final closure.

---

## 2. Mapped controls and requirement traceability

| Round 2 item | Source requirements / work packages | Delivered behavior |
| --- | --- | --- |
| Room-bound Assign tenant form & inactive building setup link | `LEASE-001`, `LEASE-004`, `PROP-005`, `LP-21`, `LP-22` | Reuses exported `LeaseForm` with `lockedRoom` prop; locks Building & Room, prefills rent/deposit, supports inline tenant creation, collapsed More terms, reservation conversion, draft recovery, and inactive-building **Go to Building setup** link. Separate Building/Room dropdowns preserved on Leases. |
| Resumable 4-step Unassign tenant flow (`UnassignTenantFlow` / `UnassignTenantDrawer`) | `MOVE-001`–`MOVE-008`, `DEP-004`, `DEP-005`, `PAY-008`, `LP-28`, `LP-31`, `LP-32` | Shared component mounted in Rooms drawer (`Unassign tenant` / `Continue move-out`) and Lease details **Move-out** tab; preserves `/connected#move-outs` redirect, Deposits page, and Deposit receipt entry. |
| Backend move-out contract alignment | `MOVE-007`, `MOVE-008`, `LP-32` | Aligned `financeClient.reviewMoveOutCheck` (`checkCode`, `state`, `notes`, `confirmed`) and `financeClient.completeMoveOut` (`outcome`, `notes`, `residualDebtDisposition: 'none' \| 'carried_over' \| 'written_off'`, `confirmed`) with strict Zod schemas in `apps/api/src/payment-contracts.ts`. |

---

## 3. Application audit decisions applied

- **Fixed hidden frontend/backend contract mismatch on move-out endpoints:** Prior to Part 4, `financeClient.reviewMoveOutCheck` sent `{ checkType, status }` and `financeClient.completeMoveOut` sent `{ actualVacatingOn, residualDebtDisposition: 'carry_as_debt' | 'write_off', reason, confirmed }`, which did not match the strict backend Zod schemas (`moveOutReviewCheckInput` and `moveOutCompletionInput`) in `apps/api/src/payment-contracts.ts`. Both `finance-client.ts` and `finance-workspace.tsx` were aligned to the real backend contract without altering any backend validation or migrations.
- **Persistent draft-recovery alert in `RoomsWorkspace`:** Added dedicated `assignError` state so background `refreshVersion` reloads after `onChanged?.()` do not clear a draft-recovery error banner when activation fails after creation.
- **Eliminated duplicate completion banner:** Removed the redundant internal completion toast inside `UnassignTenantFlow` because both `RoomsWorkspace` and `LeaseWorkspace` already display `"Move-out financial closure completed and room released."` on completion.

---

## 4. Files and migrations touched

### Frontend (`apps/web`)
- [`apps/web/src/lib/finance-client.ts`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/src/lib/finance-client.ts): Aligned `reviewMoveOutCheck`, `completeMoveOut`, and optional `moveOutId` on `recordDepositEntry` with `apps/api/src/payment-contracts.ts`.
- [`apps/web/src/components/unassign-tenant-flow.tsx`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/src/components/unassign-tenant-flow.tsx): New shared 4-step resumable `UnassignTenantFlow` and `UnassignTenantDrawer` component (move-out details, final balance + Record payment + Apply credit, deposit summary + deduction/refund, readiness checklist + 7 review checks + Complete move-out).
- [`apps/web/src/components/lease-workspace.tsx`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/src/components/lease-workspace.tsx): Exported `LeaseForm` with optional `lockedRoom` prop; replaced the legacy Move-out tab panel with `UnassignTenantFlow`.
- [`apps/web/src/components/rooms-workspace.tsx`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/src/components/rooms-workspace.tsx): Wired room-bound **Assign tenant** (locked Building/Room, inactive building setup drawer, reservation conversion drawer, draft recovery) and **Unassign tenant** / **Continue move-out** (`UnassignTenantDrawer`).
- [`apps/web/src/components/connected.tsx`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/src/components/connected.tsx): Passed `timezone`, `canCloseMoveOut`, `canRecordPayment`, `canManageDeposit`, and `onOpenBuildingSetup` to `RoomsWorkspace` and `LeaseWorkspace`.
- [`apps/web/src/components/finance-workspace.tsx`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/src/components/finance-workspace.tsx): Updated legacy `handleCompleteMoveOut` call to send the aligned `completeMoveOut` payload.
- [`apps/web/src/app/globals.css`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/src/app/globals.css): Added responsive styles for `.unassign-flow`, `.unassign-gate-list`, `.unassign-check-list`, `.unassign-subtable`, and `.unassign-deposit-form`.
- [`apps/web/e2e/assign-unassign.spec.ts`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/e2e/assign-unassign.spec.ts): Added 5 Part 4 Playwright E2E tests.
- [`apps/web/e2e/phase4-usability.spec.ts`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/apps/web/e2e/phase4-usability.spec.ts): Updated the `#move-outs` test fixture and button label (`Complete move-out`) for the new readiness checklist.

### Backend & Migrations
- No backend files or database migrations were modified in Part 4. All applied migrations (`0001`–`0025` MariaDB, `0028` Prisma) remain untouched.

---

## 5. Before-and-after click counts

Using the December 5 usability report counting convention (1 click per deliberate button, link, or dropdown trigger; typing inside a form field is not counted):

| Landlord task | Before Part 4 | After Part 4 | Change |
| --- | --- | --- | --- |
| Assign a tenant from Rooms (existing tenant) | 7 clicks (Rooms row menu → Assign tenant → jumps to Leases → New lease → select Tenant → select Building → select Room → Save & activate) | **4 clicks** (Rooms row menu → Assign tenant → select Tenant → Save & activate; Building & Room prefilled & locked) | **-3 clicks** |
| Start & complete Unassign tenant through closure (no held deposit) | 9+ clicks across Leases, Move-out drawer, Deposits, and Closure card | **6 clicks** in one resumable drawer (Rooms row menu → Unassign tenant → Save move-out details → Confirm all remaining checks → Confirm closure checkbox → Complete move-out) | **-3+ clicks**, zero page hopping |
| Resume an in-progress move-out from Rooms | 4 clicks (Rooms → Continue move-out → Leases sheet → Move-out tab) | **2 clicks** (Rooms row menu → Continue move-out opens resumed drawer directly) | **-2 clicks** |

---

## 6. Before-and-after screenshots

All screenshots were captured against the live local app (`http://127.0.0.1:3000` + API `http://127.0.0.1:4000`) under [`docs/reviews/landlord-usability-round-2/part-4/screenshots/`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-4/screenshots/):

| View | Before | After |
| --- | --- | --- |
| Assign tenant from Rooms (desktop) | [`before-assign-tenant-desktop.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-4/screenshots/before-assign-tenant-desktop.png) | [`after-assign-tenant-desktop.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-4/screenshots/after-assign-tenant-desktop.png) |
| Unassign tenant / Move-out (desktop) | [`before-unassign-tenant-desktop.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-4/screenshots/before-unassign-tenant-desktop.png) | [`after-unassign-tenant-desktop.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-4/screenshots/after-unassign-tenant-desktop.png) |
| Unassign tenant / Move-out (mobile 390px) | [`before-unassign-tenant-mobile.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-4/screenshots/before-unassign-tenant-mobile.png) | [`after-unassign-tenant-mobile.png`](file:///C:/Users/SONY/Desktop/Rent%20management%20system/docs/reviews/landlord-usability-round-2/part-4/screenshots/after-unassign-tenant-mobile.png) |

---

## 7. Tests added/updated and verification results

| Suite | Command | Result |
| --- | --- | --- |
| Web production build | `npm --prefix apps/web run build` | **Passed** |
| Playwright E2E — Part 4 (`assign-unassign.spec.ts`) | `npx playwright test e2e/assign-unassign.spec.ts` | **5/5 passed** |
| Playwright E2E — full workspace suite | `npm --prefix apps/web run test:e2e` | **66/66 passed** |
| Whitespace / conflict check | `git diff --check` | **Passed** (exit 0) |

Backend files were not modified in Part 4; the Part 3 backend test baseline remains **46/46** API unit, **31/31** web unit, **20/20** billing/reports calculators, **6/6** MariaDB smoke, and **10/10** MariaDB integration tests passing.

### Unverified suites and blockers
- Legacy PostgreSQL suites (`apps/api/tests/e2e-foundation.cjs` and PostgreSQL-specific DB tests) remain unrun on this MariaDB-only machine without Docker.
- `apps/landing` was untouched in Part 4.

---

## 8. Deferred, partially done, or different from the brief

- **Parts 5–7 (Tenants, Contact person, Audit and cleanup)** were intentionally not started per the one-part-at-a-time approval gate.
- **No git commit or push** was performed; all local changes remain ready for review on local `main`.

---

## 9. Assumptions and questions

- **Assumption:** Step 2 (**Final balance**) uses `financeClient.recordContext(accountId, leaseId)` which surfaces total unpaid balance, overpayment credit, and the oldest unpaid invoice, and opens the shared `RecordPaymentDrawer` (preserving the existing oldest-first allocation rule).
- **Question for review:** Are you happy with the room-bound **Assign tenant** drawer and the 4-step resumable **Unassign tenant** flow (on both Rooms and the Lease details Move-out tab), and would you like me to proceed to **Part 5 — Tenants**?

---

## 10. Preservation confirmation

- Existing backend validation, account isolation, RBAC/staff/co-owner permissions, approval flows, ledger rules, audit records, physical occupancy release, separate Building/Room dropdowns on Leases, `/connected#move-outs` redirects, Deposits page, and Deposit receipt entry were all preserved intact.
- Both local servers remain running for your review:
  - Web app: `http://127.0.0.1:3000` (Rooms: `http://127.0.0.1:3000/connected#rooms`)
  - API server: `http://127.0.0.1:4000`
