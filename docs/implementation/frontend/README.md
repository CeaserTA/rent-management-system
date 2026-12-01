# Frontend first delivery

Authority: [CR-002](../../changes/CR-002-frontend-first.md). Requirements remain the [approved package](../../../Documentation_v1.1/INDEX.md) and [final policies](../../changes/POLICY_DECISIONS.md).

The application lives in `apps/web`. It is a Next.js / React / TypeScript frontend, with Tailwind CSS, reusable UI components and a Radix accessible dialog. It uses fictional sample data, not the disposable Phase 0 HTML prototypes.

## Run and verify

From the repository root, with Node 24:

```sh
npm ci
npm run dev
npm run typecheck
npm test
npm run build
npm run test:e2e
```

Open http://127.0.0.1:3000 and choose **Open workspace**. The account and role selectors are explicit preview tools. They do not authenticate anyone. No real passwords, personal identity documents, customer data or provider credentials should be entered. Sample names, example.test emails, identifiers, amounts and dates are illustrative implementation fixtures, not client facts.

The test configuration uses a locally installed Chromium if available, or the browser installed by `npx playwright install chromium`. `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` can select another compatible executable. CI installs the browser that matches the pinned Playwright version.

## Workspace surfaces

| Area | Frontend behavior |
| --- | --- |
| Access | Login, recovery, new password, invitation and expired-session views; explicit preview access; no public signup. |
| Overview | Derived portfolio / tenant summary, occupancy, receipts, expiry and attention links. |
| Properties | Create/edit/archive preview, units, floor/wing, bathrooms, rent/deposit defaults, reservation state, search and occupancy filters. |
| Ownership | Sole/joint percentages, principal inclusion, effective arrangements, preserved history and contact metadata. |
| Tenants | Contacts, lifecycle status, synthetic identifier, verification basis/date/role, exception and file metadata UI. |
| Leases | Draft, schedule, activation checks, all five billing cycles, optional end, proration, amendments, linked renewal and document metadata. |
| Invoices | Issue preview, period calculation, line totals, allocations, balances, filters, controlled correction and fee assessment. |
| Cash | Receipt entry, partial allocation, ordinary credit, designated advance, refund/reversal requests, receipt export/message preview. |
| Deposits | Separate receipt/deduction/refund history and paired linked-renewal carryover. |
| Move-out | Notice/intended/actual dates, checklist, financial review, residual debt disposition and controlled closure. |
| Expenses / approvals | Landlord confirmation or staff-pending submission; landlord decision and reason. |
| Reports | Collections, invoiced rent, arrears, rent roll, expenses, effective ownership attribution, immutable local snapshots, CSV and browser Print / Save as PDF. |
| Notifications | Rent-message coverage, illustrative attempts, failed/unknown review and local retry queue. No SMS sent. |
| Team | Invitations, role/property grants and revocation preview; ownership alone never creates access. |
| Settings / audit | Account contact, fixed policy summary, integration readiness, error/session/reset tools and local action history. |
| Tenant portal | Own lease/invoices/receipts/deposit/notices and contact editing; no financial edits. |
| Platform administration | Independent landlord-account provisioning and suspension preview. |

## State and integration boundary

`src/lib/types.ts` defines typed view models. `src/lib/adapter.ts` exposes `RentalAdapter.load/commit/reset` and discriminated UI commands. `localAdapter` persists sample state under `rental-frontend-v1` in localStorage. Session selection uses sessionStorage. `scopeState` clears unrelated account data from views and narrows tenant and staff property scopes. Every account/role/route change remounts the view to clear its local form/filter state.

Client checks help users review intended behavior; they do not provide security or authoritative financial rules. The future backend must enforce permissions, transactions, idempotency, concurrent occupancy exclusion, audit integrity and server calculations independently. The frontend is not a production financial ledger.

Files retain metadata only. Secure upload, quarantine, storage, download, notifications, scheduled jobs, account invitations, authentication, password recovery, real data and provider callbacks all require the later backend. Print / PDF uses the browser print dialog; a server PDF-generation service has not been built.

## Delivery status

See [REPORT.md](REPORT.md), [validation.json](validation.json), [requirements-coverage.csv](requirements-coverage.csv) and [API_HANDOFF.md](API_HANDOFF.md). Frontend checks do not mark end-to-end source requirements accepted.

There are **11 original phases (0–10)**. Phase 0 is complete. The frontend milestone delivers UI portions spanning the original phase work packages. The 10 original integrated development/delivery phase gates remain to be completed with backend/integration/release evidence. Stop at frontend review; backend development starts only after the user continues.
