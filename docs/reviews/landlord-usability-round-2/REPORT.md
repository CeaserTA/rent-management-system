# Landlord usability round 2 — Part 0

## 1. What changed

Mapped the existing controls before editing, audited the connected application and changed the product wording from **Unit** to **Room**. The current Buildings tab is called **Rental rooms**. The standalone Rooms table and other workflow changes belong to Parts 1–6. The application retains the original routes, data and actions in Part 0.

The starting checkout already included sole-owner activation when saving a building, **Save & activate** with rental defaults, **More terms**, adding a tenant from the lease form, and parts of the earlier label and confirmation cleanup. The Part 0 wording changes reuse those screens. The application has a connected tenant form with contact-channel validation. Automatic contact selection and the new contact-person fields remain later work.

## 2. Traceability table

[Current controls and proposed locations](TRACEABILITY.md) covers Buildings, Rental rooms, Ownership, Reservations, Tenants, portal access, lease assignment, move-out, and entry points from elsewhere. It flags data and permission boundaries for the future tables and guided flow. The map records candidate destinations. Verification that those destinations preserve the actions belongs to the implementation of the respective parts.

## 3. Application audit

[Application audit and ranked proposals](APPLICATION-AUDIT.md) covers the dashboard, connected workspaces, account settings, related public and platform entry points, and tenant portal. Part 0 merges or removes no screens. Recommendations to merge or remove surfaces with a unique function are for review. The audit includes the earlier navigation changes that were already present when work started.

## 4. Files and migrations

| Area | Files |
| --- | --- |
| Review and terminology | `docs/reviews/landlord-usability-round-2/`, `docs/reviews/landlord-usability-2026-12-05/06-label-register.md` |
| Connected and preview workspaces | `connected.tsx`, `dashboard-tasks.tsx`, `editors.tsx`, `finance-workspace.tsx`, `finance.tsx`, `invoice-workspace.tsx`, `landlord-dashboard.tsx`, `landlord-layout.tsx`, `lease-workspace.tsx`, `operations.tsx`, `portfolio.tsx`, `property-workspace.tsx` and `reports-workspace.tsx` under `apps/web/src/components/`. Also `apps/web/src/app/globals.css` and `adapter.ts`, `display.ts`, `domain.ts` and `leases-client.ts` under `apps/web/src/lib/`. |
| Public and platform | `account-administration.tsx`, `account-plan-editor.tsx`, `application.tsx`, `platform-admin-views.tsx`, `platform-billing.tsx` and `platform-enquiries.tsx` under `apps/web/src/components/`. `contact-section.tsx`, `finance-preview.tsx`, `landing-page.tsx`, `public-pricing.tsx` and `lib/site-content.ts` under `apps/landing/src/`. Also the dashboard and finance statistics captures under `apps/landing/public/screenshots/`, `scripts/ui/capture-marketing-dashboard.mjs` and `apps/landing/THIRD_PARTY_NOTICES.md`. |
| API | `accounts.ts`, `billing.ts`, `contracts.ts`, `expenses.ts`, `leases.ts`, `notifications.ts`, `payments.ts`, `plan-features.ts`, `platform-billing.ts`, `properties.ts`, `properties-http.ts` and `reports.ts` under `apps/api/src/` |
| Tests | `building-activation.spec.ts`, `dashboard-tasks.spec.ts`, `frontend.spec.ts`, `lease-setup.spec.ts`, `phase4-usability.spec.ts`, `phase6-usability.spec.ts` and `workflows.spec.ts` under `apps/web/e2e/`, `apps/web/tests/domain.test.ts`, `apps/api/tests/mariadb-billing-stage-b.cjs`, and the landing `closing-sections.spec.ts` and `landing.spec.ts`. |

Part 0 uses zero migrations. Local `main` already had changes when this pass started. Nothing was committed or pushed in this pass.

## 5. Before and after click counts

Part 0 changes text only. The count convention is the one in the [December 5 report](../landlord-usability-2026-12-05/README.md#how-to-read-the-counts). The historical counts below document the original baseline. Earlier rounds had already changed some paths before Part 0. Compare measured counts for the new workflows after the relevant parts are implemented.

| Task | December 5 baseline | Effect of Part 0 |
| --- | --- | --- |
| Add a room | 2–4 clicks from Buildings, or 3–5 from Dashboard, depending on building and tab selection. | Same controls and selections as at the start of Part 0. |
| Assign a tenant and activate the lease | 13 clicks from Dashboard on the standard path. | Same controls and selections as at the start of Part 0. **Save & activate** was already present. |
| Move a tenant out | 7–8 clicks for the operational review and 3–4 from Dashboard for final closure, plus any payment and deposit entries. | Same controls and selections as at the start of Part 0. The unified **Unassign tenant** flow belongs to Part 4. |
| Add a tenant | 3 clicks from Dashboard with the default contact preference and no file. | Same controls and selections as at the start of Part 0. |
| View a tenant’s balance and portal status | The original review documented balance and portal access in separate areas. It did not measure a combined path. | Same controls and selections as at the start of Part 0. The tenant details redesign belongs to Part 5. |

## 6. Screenshots

See the [capture index](SCREENSHOTS.md) for local before and after evidence and the capture boundaries.

## 7. Tests

- `npm run check:all` passed both type checks and the web and API suites with 31 web tests and 46 API tests. The web suite verifies that the stored audit keys `unit`, `unit.created` and `unit_reservation` display using Rooms wording.
- The primary workspace browser suite passed 51 of 51 tests. Updated expectations cover the setup checklist, rooms, leases, reservation conflicts and plan limits.
- MariaDB smoke, integration and billing suites passed 29 of 29 tests across isolated fixture databases. These include room-capacity messages and existing guarded lease, move-out, payment and audit paths.
- The public site browser suite passed 8 of 8 tests after the preview images were updated. The API, web and landing builds succeeded.
- The full test run is not green. The historical PostgreSQL integration suite passed 12 of 24 after pointing it to its fixture database. Among the failures, PostgreSQL rejected the current plan lookup SQL, which already used MariaDB syntax before Part 0. The 47-test foundation browser command repeatedly failed to get past the legacy fixture sign-in against the MariaDB-backed preview. It was stopped after 12 timeouts at sign-in. The current connected browser and MariaDB suites passed as listed above.

## 8. Work for later parts

The Part 1 sidebar, separate Buildings and Rooms tables, room types, assign and unassign workflows, tenant details, contact-person fields and proposed cleanup are outside Part 0. The first two documents were created before the wording changes. Part 0 leaves the other sections in place.

## 9. Assumptions and questions

- **Room** is product text. Routes and fields such as `/units`, `unitId`, SQL and database names, and stored audit codes such as `unit.created` retain their identifiers. The workspace search retains “units” as an alias for older searches.
- User-entered names and templates, saved messages, historical file contents and previously issued snapshots retain their original wording. Spreadsheets and documents generated by the current code use the current wording where it supplies the label.
- The public comparison images use fictional records. The original user-supplied finance images stay stored. The live preview uses the new finance statistics image and the original cash records image.
- The source sweep covered code-generated copy. Screenshots document the listed surfaces and sample records rather than proving every provider, document and role combination live.

## 10. Preservation

Part 0 changes labels and how existing keys are displayed. It removes no features, routes, permissions, approval or ledger checks, or historical records. The separate project delivery register still has eleven phases numbered 0–10. This report covers Part 0 of the usability round.
