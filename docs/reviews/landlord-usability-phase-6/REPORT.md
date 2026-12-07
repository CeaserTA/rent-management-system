# Landlord usability Phase 6

Phase 6 of six usability phases. The original project tracks 11 phases (0–10). Phases 0–9 were delivered locally, and Phase 10 has a local LP-40 milestone with release gates pending. This follow-up leaves that delivery record in place.

## 1. Summary

- **Inclusive lease end date conversion:** Renamed “Lease end date (exclusive)” / “End date (exclusive)” to **“Lease ends on”** with the helper **“The last day of the lease.”** Added documented pure-UTC helpers (`shiftIsoDate`, `exclusiveEndToLastDay`, `lastDayToExclusiveEnd`) in `apps/web/src/lib/display.ts`. Stored exclusive dates are converted to the inclusive last day (−1 day) for display across the lease list, summary grid, and edit form, and converted back to `endExclusive` (+1 day) on submission. API and database exclusive-end semantics remain untouched. Month-end, leap-year (`2028-02-29` ↔ `2028-03-01`), and year-end (`2026-12-31` ↔ `2027-01-01`) boundaries are verified in unit and E2E tests.
- **Plain-language lease terms:** Renamed “Due day in period-start month” → **“Rent due on day,”** “Grace days” / “Grace period” → **“Days before rent is late,”** “Proration rule” → **“Partial first month,”** “Actual days” → **“Charge for days used,”** “No proration” → **“Charge full rent,”** “Agreed advance periods” → **“Months paid in advance,”** and kept **“Unit.”**
- **Plain-language finance, deposit & move-out terms:** Renamed “Collectible” / “Collectible balance” / “Current collectible” → **“Amount due”** / **“Current amount due”** (including invoice PDF `Net Amount Due`), “Settled (no payment)” → **“Nothing to pay,”** “Authorized deduction” → **“Deduct from deposit,”** and “Residual debt disposition” → **“Unpaid balance at move-out”** with options **“None, fully paid,”** **“Keep as debt owed,”** and **“Write off.”** “Overpayment credit” is used consistently.
- **Reports Advanced section:** Moved **“Save a locked copy of this report”** (previously “Issue immutable snapshot”), **“Copy checksum,”** and **“SHA-256”** inside a collapsed **Advanced** `<details>` section on Reports, keeping all snapshot creation and checksum copy functions intact.
- **Plain-language file scan results:** Renamed “Quarantined” → **“Held for review”** (including API message `'File is held for review or unavailable.'`) and “Blocked” (for infected files) → **“Blocked: virus found,”** with clear labels for other block reasons (`Blocked: could not be scanned`, `Blocked: scanner unavailable`).
- **Updated literal label register:** Added the Phase 4–6 plain-language mapping table to [06-label-register.md](../landlord-usability-2026-12-05/06-label-register.md).

### Proposed replacements for remaining jargon in the literal label register

After auditing the register, the following remaining accounting, technical, or developer terms are candidates for a future polish pass (internal code identifiers, API fields, and database columns remain intact):

| Current label in register | Proposed plain-language replacement | Where it appears |
| --- | --- | --- |
| `Authorized parent record` | `Linked record` (or `Attach to`) | Settings → Private files |
| `SMS Provider Driver` | `SMS connection` | More → Notifications |
| `Approved test numbers` | `Test phone numbers` | More → Notifications |
| `Suppressed` (notification status) | `Skipped` | More → Notifications |
| `Attributed net measure` / `Attributed income` | `Owner share of net income` / `Owner share of rent` | Reports → Ownership-share attribution |
| `Canonical period` / `Run contractual billing` | `Billing period` / `Generate due invoices` | Money → Invoices → Billing runs |
| `Signed adjustment` | `Adjustment amount (+ or −)` | Money → Invoices → Correct invoice |
| `Renewal carryover in` / `Renewal carryover out` | `Deposit moved from previous lease` / `Deposit moved to new lease` | Money → Deposits |
| `Reservation ends (exclusive)` / `Ownership ends (exclusive)` | `Hold ends on` / `Ownership ends on` (with inclusive conversion) | Buildings → Units / Ownership |
| `Locale` | `Number & date format` | Settings → Landlord profile |
| `Connection status` (Database / Queue / S3 / SMTP) | `System status` (move under Advanced in Settings) | Settings |

## 2. Files and migrations

| Area | Files |
| --- | --- |
| Date conversion & plain-language formatters | `apps/web/src/lib/display.ts` |
| Lease, Invoice, Finance & Reports UI | `apps/web/src/components/lease-workspace.tsx`, `apps/web/src/components/leases/lease-summary-grid.tsx`, `apps/web/src/components/invoice-workspace.tsx`, `apps/web/src/components/finance-workspace.tsx`, `apps/web/src/components/reports-workspace.tsx`, `apps/web/src/app/globals.css` |
| API PDF, file & validation labels | `apps/api/src/billing.ts`, `apps/api/src/contracts.ts`, `apps/api/src/files.ts` |
| Literal label register | `docs/reviews/landlord-usability-2026-12-05/06-label-register.md` |
| Automated tests | `apps/web/e2e/phase6-usability.spec.ts`, `apps/web/tests/domain.test.ts` |
| Migrations | None required. |

## 3. Before and after click counts

Counts follow the [baseline counting convention](../landlord-usability-2026-12-05/README.md#how-to-read-the-counts).

| Task | Before Phase 6 | After Phase 6 |
| --- | --- | --- |
| Enter a lease end date | 1 entry (landlord had to mentally add 1 day for exclusive end). | **1 entry** (landlord enters the actual last day of the lease; conversion is automatic). |
| View Reports summary / export CSV or PDF | 1 click (toolbar cluttered with technical snapshot button). | **1 click** (primary export stays top-level; locked copies move to **Advanced**). |
| Save a locked copy of a report or copy its SHA-256 checksum | 1 click directly on Reports. | **2 clicks:** expand **Advanced**, then **Save a locked copy of this report** or **Copy checksum**. |

## 4. Before and after screenshots

See [Phase 6 desktop and mobile screenshots](SCREENSHOTS.md), captured from the connected local app (`http://127.0.0.1:3000`).

## 5. Tests

Added 2 new Playwright E2E tests in `apps/web/e2e/phase6-usability.spec.ts` covering inclusive-to-exclusive lease end date submission (`2026-12-31` → `2027-01-01`), exclusive-to-inclusive leap-year display (`2028-03-01` → `29 Feb 2028`), plain-language lease terms, **Amount due** and **Nothing to pay** on Invoices, **Deduct from deposit** on Deposits, **Advanced** collapsed/expanded snapshot & checksum on Reports, and **Blocked: virus found** / **Held for review** on Settings Private files. Added unit tests in `apps/web/tests/domain.test.ts` covering month-end, leap-year, and year-end date conversions plus all new enum/proration/file-scan labels.

| Check | Result |
| --- | --- |
| API unit tests (`apps/api/scripts/test.cjs`) | 46/46 passed. |
| Web unit tests (`apps/web/tests/domain.test.ts`) | 30/30 passed (including month/leap/year boundary conversion tests). |
| Billing & Reports calculator unit tests | 20/20 passed (13 billing + 7 reports). |
| MariaDB smoke & integration | 15/15 passed (6 smoke + 9 integration). |
| Production builds (`apps/api` and `apps/web`) | Both passed. |
| Playwright E2E suite (`apps/web/e2e`) | 51/51 passed (49 existing + 2 new Phase 6 cases). |
| Legacy PostgreSQL-backed suites | Unverified in this local MariaDB development environment. |

## 6. Scope and deviations

- Exclusive-to-inclusive date conversion was applied specifically to Lease end dates as requested. Reservation and Ownership exclusive end dates were left untouched and listed in the proposed jargon table above for your consideration.
- All changes remain local and unpushed awaiting your explicit approval to push.

## 7. Assumptions and questions

- Would you like us to apply the same inclusive-end-date conversion to **Reservation ends (exclusive)** and **Ownership ends (exclusive)**, or adopt any of the other proposed jargon replacements listed in Section 1?
- All six landlord usability phases (Phases 1–6) are now complete locally. Please confirm if you would like to review and push local `main`.

## 8. Confirmation of preserved safeguards

All existing API contracts (`endExclusive` semantics), database columns, backend validation, permissions, approval flows, ledger and allocation rules, report snapshot/checksum integrity, file scan blocking, audit records, and historical data are preserved intact. No database migrations were added, and all changes remain local and unpushed.
