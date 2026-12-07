# Landlord usability round 2 — Part 1, Navigation

## 1. What changed

The desktop sidebar and mobile drawer now use the order below. The property links use the existing Building and room tools. The header search is called **Find a workspace page**, and the breadcrumb and setup guidance use the new names. **Add a room** from the setup checklist still opens the room form directly.

```text
WORKSPACE
  Dashboard
  PROPERTY
    Buildings
    Rooms
  Tenants
  Leases
  Parking (when the account has a building with parking slots)
FINANCES
  Invoices
  Cash records
  Deposits
  Expenses
  Approvals (when the existing staff or pending-approval condition applies)
MANAGEMENT
  Reports
  Notifications
  Support
  Team & access
  Activity & audit
  Settings
```

## 2. Traceability

| Before | Part 1 location |
| --- | --- |
| Home and the brand link | Workspace → Dashboard, and the brand link. The route stays `/connected#overview`. |
| Buildings → Rental rooms | Workspace → Property → Rooms. The Buildings entry continues to offer its existing Rental rooms tab. |
| Buildings and Ownership | Workspace → Property → Buildings. Existing ownership controls stay in the building detail. |
| Tenants & Leases | Workspace → Tenants and Workspace → Leases. Their existing in-page tabs remain available. |
| Parking | Workspace → Parking. The account’s parking flag continues to determine whether it appears in the menu and search. |
| Money → Invoices, Payments, Deposits, Expenses | Direct links under Finances. **Cash records** opens the same payments register. The finance tabs and all actions remain reachable. |
| Approvals | Finances → Approvals, with the existing plan and visibility conditions. |
| Reports and More → Notifications, Support, Team & access, Activity & audit, Settings | Direct links under Management. |
| Search workspace | Header → Find a workspace page. Previous search terms such as `home`, `units`, `payments` and `money` still find the matching pages. |
| Dashboard → Add a room | Dashboard checklist → Add a room → Rooms, opening the existing form for the suggested building. |
| Legacy Move-outs link | `/connected#move-outs` redirects to Leases. When a `lease` query is supplied it stays in the URL and opens that lease. The Move-out tab and financial closure remain available. |
| Other bookmarks | Previous canonical fragments still work. The aliases `#tenants-leases` and `#money` still open Tenants and Invoices. `#buildings`, `#units` and `#cash-records` also resolve. |
| Workspace guidance, account switch, sign-out, platform administration | Existing shell controls remain available where authorized. |

See the [control-by-control traceability table](../TRACEABILITY.md) for the remaining screen changes in Parts 2–6.

## 3. Audit and cleanup

The former **More**, **Money**, and **Tenants & Leases** sidebar entries now use the direct links above. Their destinations and actions remain available. The earlier removal of the standalone Move-outs menu entry stays in effect. The [application audit](../APPLICATION-AUDIT.md) proposals for merging or removing other areas are pending review.

## 4. Files and migrations

- `apps/web/src/components/landlord-layout.tsx`
- `apps/web/src/components/connected.tsx`
- `apps/web/src/components/dashboard-tasks.tsx`
- `apps/web/src/app/globals.css`
- `apps/web/e2e/phase4-usability.spec.ts`
- `apps/web/e2e/dashboard-tasks.spec.ts`
- This report and its screenshots under `docs/reviews/landlord-usability-round-2/part-1/`

Part 1 uses zero migrations and changes no backend code.

## 5. Before and after clicks

Desktop counts start on Dashboard with the sidebar available and the old **More** group closed. They use the [December 5 counting convention](../../landlord-usability-2026-12-05/README.md#how-to-read-the-counts). Mobile generally adds one click to open the sidebar drawer.

| Task | Before Part 1 | After Part 1 |
| --- | --- | --- |
| Reach an existing building’s room controls | 1–2 clicks through Buildings, depending on building selection. | 1–2 clicks through Rooms, depending on building selection. |
| Open Add room from the setup checklist | 1 click. | 1 click. |
| Reach Buildings, Tenants, or Invoices | 1 click each. | 1 click each. |
| Reach Leases from Dashboard | 2 clicks through Tenants & Leases. | 1 click. |
| Reach Cash records, Deposits, or Expenses | 2 clicks through Money. | 1 click each. |
| Reach Notifications, Support, Team & access, Activity & audit, or Settings through the sidebar | 2 clicks through More. | 1 click each. |
| Open a page through search | 2 clicks, excluding typing. | 2 clicks, excluding typing. |

The remaining task flow counts belong to the parts that change their forms and actions.

## 6. Screenshots

Local connected app with synthetic trial accounts, captured at 1440 × 1000 and 390 × 844. The Rooms comparison shows the old Buildings entry with its shared room controls and the new route using those controls.

| Screen | Desktop before | Desktop after | Mobile before | Mobile after |
| --- | --- | --- | --- | --- |
| Sidebar or drawer | [Open](screenshots/before-sidebar-desktop.png) | [Open](screenshots/after-sidebar-desktop.png) | [Open](screenshots/before-sidebar-mobile.png) | [Open](screenshots/after-sidebar-mobile.png) |
| Page search | [Open](screenshots/before-search-desktop.png) | [Open](screenshots/after-search-desktop.png) | [Open](screenshots/before-search-mobile.png) | [Open](screenshots/after-search-mobile.png) |
| Room tools entry | [Open](screenshots/before-rooms-desktop.png) | [Open](screenshots/after-rooms-desktop.png) | [Open](screenshots/before-rooms-mobile.png) | [Open](screenshots/after-rooms-mobile.png) |

The scrollable sidebar also shows the lower Management links on [desktop](screenshots/after-sidebar-management-desktop.png) and [mobile](screenshots/after-sidebar-management-mobile.png).

## 7. Tests

Browser coverage checks menu groups and exact order, breadcrumbs, browser back navigation, searching with prior names, mobile drawer dismissal, Parking and Approvals visibility, plan restrictions, legacy links and the Dashboard’s direct Add room entry. The existing test that completes a move-out through Leases remains in the suite. Navigation coverage traces to LP-11.

- The production web build, web and API type checks, and `git diff --check` passed.
- The main workspace browser suite passed 53 of 53 tests. The four focused navigation tests also passed in a separate run.
- The web and API suites passed 31 and 46 tests, respectively. The landing browser suite passed 8 tests. MariaDB smoke, integration, billing and backfill suites passed 29 tests.
- The historical PostgreSQL suite reproduced the Part 0 result with 12 passing and 12 failing. Several failures came from MariaDB-specific plan lookup SQL. The legacy foundation browser run stopped at its first fixture sign-in timeout, with 46 tests unrun.

## 8. Deferred work

Parts 2–7 remain. Rooms still uses the building-scoped workspace. The standalone Rooms table, Building and Tenant table changes, assignment and move-out redesign, optional contact person, and any audit proposals requiring approval remain in their respective parts.

## 9. Assumptions and questions

- The standalone Rooms data model and table are Part 3. Part 1 uses a dedicated route into the existing room tools so that the sidebar link and dashboard shortcut work today.
- Existing in-page finance and tenant or lease tabs remain as duplicate entry points. The sidebar provides the direct routes specified in this part.
- Conditional Approvals and Parking links retain the existing rules. The sidebar restructure applies to the connected landlord shell.

## 10. Preservation

Existing operations, route destinations, account and plan permissions, approval rules, ledger rules and audit records remain. This part is separate from the original eleven project delivery phases, numbered 0–10.
