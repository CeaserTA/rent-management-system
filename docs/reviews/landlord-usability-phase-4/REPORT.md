# Landlord usability Phase 4

Phase 4 of six usability phases. The original project tracks 11 phases (0–10). Phases 0–9 were delivered locally, and Phase 10 has a local LP-40 milestone with release gates pending. This follow-up leaves that delivery record in place.

## 1. Summary

### 4A. Label and message cleanup
- **Removed internal policy codes.** Removed `R-04`, `R-06`, and `R-08` from expense notices, ownership-share report headings, API report rules/metadata (`reports.ts`, `expenses.ts`), and the preview policy baseline subtitle.
- **Consistent Building and Lease wording.** Replaced remaining user-facing “Property” / “Properties” text with “Building” / “Buildings” across Reports (`propertiesCount` summary), Platform enquiries, Invoice and Receipt PDFs (`billing.ts`, `payments.ts`), and API validation/conflict messages (`accounts.ts`, `expenses.ts`, `leases.ts`, `properties.ts`). Replaced “Tenancy” / “Tenancy / lease” / “Tenancy / allocations” and “Lease agreements” on landlord screens with “Lease” / “Lease / allocations” / “Leases”. Internal code identifiers, routes, and database columns remain intact.
- **New lease drawer wording.** Updated the lease list button and drawer title from “Create lease” to **“New lease”**, keeping **“Save & activate”** and **“Save as draft”** in the drawer.
- **Configurable trial banner.** Replaced the hardcoded trial banner with `formatTrialBanner`, which tells the landlord when their trial ends and how to continue (with an **Open Support** link by default). Operators can customize the contact instructions or full template via `TRIAL_BANNER_CONTACT` / `TRIAL_BANNER_TEXT` (API) or `NEXT_PUBLIC_TRIAL_BANNER_CONTACT` / `NEXT_PUBLIC_TRIAL_BANNER_TEXT` (web).
- **Outcome-specific success messages (including SMS).** Replaced generic notices with actual outcomes. For SMS (both Dashboard reminders and Notifications manual send/retry), `formatSmsOutcome` distinguishes **“Message sent to [name].”** from **“Message is queued; check Status for delivery.”**, and warns clearly when a message is skipped or fails. Invoice charge, billing run, reservation, and deposit messages now state the specific action and target.

### 4B. Routine confirmations removed vs. sensitive controls retained

| Actions where manual reason / confirmation checkbox was removed (routine) | Automatic audit reason recorded |
| --- | --- |
| **Reserve unit** | Optional notes; defaults to `Unit [name] reserved` |
| **Change tenant status** (routine transitions: Prospect, Active, Notice given, Past) | `Tenant status changed to [status]` |
| **Edit lease draft terms** | `Draft lease terms updated` |
| **Create linked renewal draft** | `Linked renewal lease draft created` |
| **Record move-out operational review** (inspection/keys checklist) | Preserves operational notes & history (no confirmation checkbox) |
| **Add invoice charge** | Itemized charge description recorded on invoice line & history |
| **Run contractual billing / Run lease billing** | Idempotent billing run recorded in billing activity |
| **Record security deposit receipt** | Optional notes; defaults to `Security deposit received` |

| Sensitive actions that RETAINED reason and confirmation controls |
| --- |
| **Delete building** and **Delete unit** (reason + confirmation) |
| **Archive building** and **Archive unit** (reason + confirmation) |
| **Activate ownership arrangement** (confirmation) |
| **Archive tenant** and **Revoke tenant portal access** (reason + confirmation) |
| **Blacklist tenant** (reason + confirmation when selecting Blacklisted) |
| **Cancel draft lease** (reason + confirmation) |
| **Amend future lease terms** (reason + confirmation) |
| **Correct invoice / Void invoice / Waive balance / Waive late fee** (reason + confirmation; preserves staff approval flow) |
| **Approve / reject invoice correction request** (decision reason + confirmation) |
| **Security deposit deduction** and **Security deposit refund** (required reason + explicit confirmation checkbox) |
| **Move-out financial closure** (including residual debt write-off; required closure reason + explicit confirmation checkbox) |
| **Revoke team member access** (revocation reason + confirmation) |
| **Staff expense submission & landlord approval** (preserves R-04 approval workflow) |
| **Receipt reversal** (backend requires reason + confirmation; UI reversal shortcut is scheduled for Phase 5A) |

### 4C. Consolidated navigation
- **Target sidebar menu:** **Home**, **Buildings**, **Tenants & Leases**, **Money**, **Reports**, and **More**.
- **Tenants & Leases** provides **Tenants** and **Leases** tabs.
- **Money** provides **Invoices**, **Payments**, **Deposits**, and **Expenses** tabs.
- **More** expands in the sidebar to show **Team & access**, **Settings**, **Support**, **Activity & audit**, and **Notifications** (and auto-expands when any of those pages is active).
- **Move-outs consolidated:** Retired the standalone Move-outs menu item. Added the **Move-out financial closure** panel directly inside the existing **Move-out** tab in Lease details (pre-bound to the selected lease). Deep links to `#move-outs` redirect cleanly to `#leases`.
- **Conditional items:** **Approvals** appears in the sidebar only when the account has staff (`accountant` / `assistant`) or pending approvals (expenses or invoice corrections). **Parking** appears only when at least one non-archived building has parking slots configured (`total_parking_slots > 0`).
- **Deep links & Search workspace:** Existing hashes (`#overview`, `#properties`, `#tenants`, `#leases`, `#invoices`, `#payments`, `#deposits`, `#expenses`, `#reports`, `#team`, `#settings`, `#support`, `#audit`, `#notifications`, `#parking`, `#approvals`) and aliases (`#move-outs`, `#tenants-leases`, `#money`) continue to work. **Search workspace** finds every allowed page, including sub-tabs and items inside **More**, on both desktop and mobile.

## 2. Files and migrations

| Area | Files |
| --- | --- |
| API foundation navigation hints & trial config | `apps/api/src/http.ts`, `apps/api/src/plan-features.ts` |
| API label & policy code cleanup | `apps/api/src/reports.ts`, `apps/api/src/expenses.ts`, `apps/api/src/properties.ts`, `apps/api/src/leases.ts`, `apps/api/src/accounts.ts`, `apps/api/src/billing.ts`, `apps/api/src/payments.ts` |
| Navigation & workspace shell | `apps/web/src/components/landlord-layout.tsx`, `apps/web/src/components/connected.tsx`, `apps/web/src/lib/foundation-client.ts`, `apps/web/src/app/globals.css` |
| Label cleanup, SMS/trial helpers & routine confirmations | `apps/web/src/lib/display.ts`, `apps/web/src/components/reports-workspace.tsx`, `apps/web/src/components/notifications-workspace.tsx`, `apps/web/src/components/dashboard-tasks.tsx`, `apps/web/src/components/lease-workspace.tsx`, `apps/web/src/components/invoice-workspace.tsx`, `apps/web/src/components/finance-workspace.tsx`, `apps/web/src/components/property-workspace.tsx`, `apps/web/src/components/tenant-workspace.tsx`, `apps/web/src/components/platform-enquiries.tsx`, `apps/web/src/components/operations.tsx` |
| Automated tests | `apps/web/e2e/phase4-usability.spec.ts`, `apps/web/e2e/dashboard-tasks.spec.ts`, `apps/web/e2e/lease-setup.spec.ts`, `apps/web/tests/domain.test.ts` |
| Migrations | None required. |

## 3. Before and after click counts

Counts follow the [baseline counting convention](../landlord-usability-2026-12-05/README.md#how-to-read-the-counts).

| Task | Before Phase 4 | After Phase 4 |
| --- | --- | --- |
| Add an invoice charge (from open invoice) | 3 clicks: Add invoice charge, check confirmation box, Confirm invoice charge. | **2 clicks:** Add invoice charge, Add charge. |
| Run contractual billing (from Invoices) | 3 clicks: Run eligible billing, check confirmation box, Confirm billing run. | **2 clicks:** Run eligible billing, Run billing. |
| Edit a lease draft (from open draft) | 3 clicks: Edit draft terms, check confirmation box, Save lease draft (plus typing a reason). | **2 clicks:** Edit draft terms, Save lease draft. |
| Record move-out operational review (from open active lease) | 3 clicks: Record move-out review, check confirmation box, Save move-out review. | **2 clicks:** Record move-out review, Save move-out review. |
| Complete financial move-out after viewing a lease's Move-out tab | 5 clicks: close lease, click Move-outs in sidebar, select lease, enter reason, Complete financial move-out. | **3 clicks:** in the Move-out tab, enter closure reason, check confirmation, Complete financial move-out (lease is already selected). |
| Switch between Invoices, Payments, Deposits, Expenses | 1 sidebar click each among 17 sidebar items. | **1 tab click** inside **Money** (or 1 sidebar click into Money from elsewhere). |
| Open Settings / Support / Notifications from sidebar | 1 sidebar click among 17 items. | **2 clicks** (More, then item) or **1 click** via Search workspace / top-bar notification bell. |

## 4. Before and after screenshots

See [Phase 4 desktop and mobile screenshots](SCREENSHOTS.md), captured from the connected local app (`http://127.0.0.1:3000`) before and after Phase 4 changes.

## 5. Tests

Added 5 new Playwright E2E tests in `apps/web/e2e/phase4-usability.spec.ts` covering consolidated sidebar visibility (hiding/showing Parking and Approvals), Tenants & Leases and Money tabs, More expansion, Search workspace, mobile navigation, `#move-outs` redirect + Move-out tab financial closure, clean report labels without `R-04`/`R-06`/`R-08`, configurable trial banner text, queued SMS outcome wording, routine add-charge without confirmation checkbox, and sensitive deposit deduction requiring reason + confirmation. Added unit tests in `apps/web/tests/domain.test.ts` for `formatTrialBanner` and `formatSmsOutcome`. Updated `dashboard-tasks.spec.ts` and `lease-setup.spec.ts` for the renamed `Home`, `New lease`, and `Message sent to [name].` labels.

| Check | Result |
| --- | --- |
| API and Web TypeScript typechecks | Passed (`API=0 WEB=0`). |
| Web unit tests (`apps/web/tests/domain.test.ts`) | 30/30 passed. |
| API unit tests (`apps/api/scripts/test.cjs`) | 45/45 passed. |
| Billing calculator unit tests | 13/13 passed. |
| Reports calculator unit tests | 7/7 passed. |
| MariaDB smoke tests | 6/6 passed. |
| MariaDB integration tests | 9/9 passed. |
| Playwright E2E suite (`apps/web/e2e`) | 45/45 passed (40 existing + 5 new Phase 4 cases). |
| Production builds (`apps/api` and `apps/web`) | Both passed. |
| Running local app verification | Verified live at `http://127.0.0.1:3000` + `http://127.0.0.1:4000` on desktop (1440×1000) and mobile (390×844) via automated signup & screenshot capture. |
| Legacy PostgreSQL-backed suites (`e2e-foundation`, PostgreSQL integration) | Unverified in this environment (local PostgreSQL instance remains unused; local app runs on MariaDB 10.6 as in Phases 1–3). |

## 6. Scope and deviations

- Implementation stops at Phase 4 and waits for approval before Phase 5.
- Navigation (4C) was completed cleanly within Phase 4 without needing a separate sub-phase.
- The standalone frontend preview workspace (`application.tsx`, `/dashboard`) retains its own preview route structure so historical preview E2E tests (`frontend.spec.ts`, `workflows.spec.ts`) remain intact.
- Configurable trial banner wording uses environment variables (`TRIAL_BANNER_TEXT` / `TRIAL_BANNER_CONTACT` or `NEXT_PUBLIC_TRIAL_BANNER_TEXT` / `NEXT_PUBLIC_TRIAL_BANNER_CONTACT`) with a clear default and clickable **Open Support** link, avoiding an unnecessary database migration.

## 7. Assumptions and questions

- **Configurable trial banner storage:** Environment-based configuration (`TRIAL_BANNER_CONTACT` / `TRIAL_BANNER_TEXT`) was chosen to avoid a schema migration in Phase 4. Let me know if you prefer an editable field inside Platform administration → Billing & pricing → Settings in a later phase.
- **Cancel draft lease & release unit reservation:** Both currently retain their reason/confirmation drawer because they cancel an existing record. Let me know if you want either treated as routine.
- **Tenant status changes:** Routine transitions (`prospect`, `active`, `notice_given`, `past`) now save without a manual reason or confirmation checkbox, while `blacklisted` retains both.

## 8. Confirmation of preserved safeguards

All existing API endpoints, role/account/building permissions, staff approval workflows, ledger and allocation rules, idempotency keys, version checks, audit logs, and historical data are preserved unchanged. No database migrations were added, and all changes remain local and unpushed.
