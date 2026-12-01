# Frontend milestone — complete for review

Recorded: 21 November 2026. Authority: [CR-002 — frontend first](../../changes/CR-002-frontend-first.md). Engineering status: **COMPLETE FOR FRONTEND REVIEW**. User acceptance: awaiting review. Backend development: not started. External deployment: not performed.

## Delivered

Built the Next.js / React / TypeScript application in [apps/web](../../../apps/web), using the approved PRD/FRS, CR-001 operating model and final R-01–R-10 policies. This is the application frontend, separate from the disposable Phase 0 HTML prototypes.

The landlord workspace covers dashboard, properties/units, sole and joint ownership, tenant identity metadata, leases/amendments/linked renewals, invoices, cash receipts/allocations, ordinary credit, designated advances, deposits/carryover, move-out, expenses, approvals, reports, notifications, team/property grants, settings and local activity history. Tenant views provide their own lease, invoices, receipts, deposits, notices and contact editing. Administrator views provide landlord-account provisioning and suspension previews.

Forms have client validation, submitting/error feedback and explicit financial confirmations. Lists support search, filters, sorting and pagination. Responsive navigation, keyboard dialogs, permission/empty/error/session states, CSV download and browser Print / Save as PDF are included. Local sample changes survive page reload; account/role changes clear the previous view state.

## Actual verification

| Check | Result |
| --- | --- |
| TypeScript | PASS — npm run typecheck |
| Production compilation | PASS — npm run build |
| Local workflow tests | **27 passed, 0 failed** |
| Browser tests against the production build | **17 passed, 0 failed** |
| Automated accessibility | PASS for dashboard, mobile properties, login, cash-entry dialog and reports using selected WCAG A/AA axe rules |
| Production loopback review | HTTP 200; no browser page errors in the capture run |
| PDF print output | Generated [sample invoice PDF](screenshots/sample-invoice-print.pdf) from the actual frontend print view |
| Lockfile installation plan | Offline npm ci dry run passed; full clean registry installation was unavailable in this sandbox |
| Source preservation | **53 checksum checks passed**, including the six approved specifications, original client document and historical archive entries |
| Traceability | **169 requirement rows and 44 original work packages** mapped in frontend overlays |

Browser scenarios include property/unit creation and persistence; invalid ownership totals; account switching and denied foreign records; cash allocation and credit; staff expense approval; own-tenant access; account provisioning; CSV and report snapshots; message retry preview; password form behavior; full tenant → active lease → invoice → cash → deposit settlement → move-out; and linked renewal/deposit carryover. A sample cash payment of UGX 1,000,000 allocates UGX 810,000 to the selected tenant's outstanding invoice and leaves UGX 190,000 ordinary credit.

Evidence: [validation.json](validation.json), [test-results.json](test-results.json), [requirements-coverage.csv](requirements-coverage.csv), [work-packages.csv](work-packages.csv) and [runtime manifest](runtime-manifest.json). The original Phase 0 requirement/backlog files remain baseline snapshots; these new overlays describe frontend progress. Frontend tests do not mark complete source requirements accepted.

Automated checks used Chromium at desktop 1440×1000 and mobile 390×844, with selected views also inspected visually. Full manual accessibility certification, other-browser acceptance, external CI and production operational testing have not been claimed.

## Review the frontend

From the project root:

```sh
npm run dev
```

Open http://127.0.0.1:3000 and choose **Open workspace**. Use the sample account and preview-role selectors to review independent landlord, optional staff/co-owner, tenant and administrator interfaces. The local review server used for verification is stopped at handoff; the command above starts it again.

Review captures: [landlord dashboard](screenshots/landlord-dashboard.png), [login](screenshots/login-desktop.png), [cash-entry panel](screenshots/cash-entry-desktop.png), [reports](screenshots/reports-desktop.png), [mobile properties](screenshots/properties-mobile.png) and [mobile tenant portal](screenshots/tenant-dashboard-mobile.png).

## Backend handoff and remaining inputs

The app uses a typed asynchronous local adapter with explicitly fictional browser data. Preview role/account selection is not authentication or a security boundary. There is no real API, database, protected session, password recovery delivery, file upload/storage, financial posting, SMS send, background job, provider callback or tamper-resistant audit service. File entries retain metadata only. PDFs use the browser print path; no server PDF service was added.

Connect these existing screens through the [API handoff](API_HANDOFF.md). Real runtime/provider credentials, operational targets, retention values, account/lease values and any opening records remain phase-gated under approved R-09. MFA, extended screening, optional email, expiry SMS, maintenance workflows, online collections, payouts and FX remain deferred/excluded as specified. No new policy approval is requested.

Dependencies were recovered from existing local public npm packages because the registry request was denied. Versions and lockfile are pinned; no successful registry security audit or external CI result is asserted.

## Phase count and stop

**11 original implementation phases, numbered 0–10. Phase 0 is complete. The 10 original integrated development/delivery phases, numbered 1–10, remain open pending their backend/integration/release evidence.**

**The authorized frontend milestone is complete.** It delivers the UI portions across the original phases; it does not close the original database/authentication/infrastructure gates. Stop here for user review. The next authorized continuation can address the remaining backend foundation under original Phase 1; it has not started.
