# Landing hero — actual dashboard devices

Recorded 27 November 2026. Authority: the user's request to remove the audience eyebrow, change the headline and account action, and show actual dashboard screenshots in free laptop and phone mockups. Implemented locally for review; acceptance remains pending. Scope: the standalone landing frontend, capture fixtures and delivery documentation.

**11 original phases (0–10):** current project records describe 10 phases (0–9) delivered locally and Phase 10 partially complete, with LP-40 locally complete and release gates deferred. This refinement advances zero phases or release gates. Traceability: LAND-001/003/004, LP-11/13/40; LAND-002 pricing regressions preserved.

## Delivered

- Removed “Made for independent landlords” from the hero. The headline is now **Run every building, tenant and rent payment from one place.** Supporting copy explains the connected rental records without repeating the headline.
- Public signup entry buttons consistently say **Create an account**. The adjacent **Account creation is not available yet.** notice remains visible. The dialog submit remains **Preview sign-up**, preserving honest preview behavior, validation and focus restoration.
- Replaced the invented interactive portfolio illustration with actual screenshots of the existing connected dashboard at desktop and phone sizes. These show browser-only demonstration records, explicitly disclosed outside the devices. No customer data or real account credentials were used.
- Adapted the MacBook Pro and iPhone 14 Pro frames from [Devices.css](https://github.com/picturepan2/devices.css), available under the [MIT license](https://github.com/picturepan2/devices.css/blob/master/LICENSE). Scoped responsive CSS, attribution and the full license are included locally. No runtime dependency, external image request or new animation was added.
- Preserved the existing logo, teal/mint/orange identity, section layout, draft pricing, workflow, navigation and frontend/backend boundary. The old sample tabs were intentionally replaced by static screenshots as requested; their assertions now verify actual screenshot loading and disclosure. Account handlers and validation rules are unchanged.

## Screenshot provenance

`scripts/ui/capture-marketing-dashboard.mjs` renders the actual `apps/web` connected landlord dashboard on port 3000. All `/api/v1/` calls are intercepted in isolated browser contexts, with explicit fictional fixture responses. No intercepted calls are forwarded, no real login is performed and no database is seeded or written. The dashboard source itself was not changed by this task.

The desktop capture uses a 1440×900 viewport at 2× resolution; the mobile capture uses 390×786 at 2×. The phone frame supplies space above the captured web page for its device notch. Both PNGs are served locally by the landing app; the app does not import dashboard code or call the dashboard API.

## Verification

| Check | Result |
| --- | --- |
| `npm.cmd run landing:typecheck` | PASS |
| `npm.cmd run landing:build` | PASS; static export |
| `npm.cmd run landing:test` | 7 passed; no failures, skipped or flaky tests |
| 1366, 1024, 390px layouts | PASS; no page overflow, content outside checked device/card/workflow bounds or checked controls below 44px |
| Selected WCAG A/AA axe checks | Zero violations at all three widths and in the signup dialog, including custom-error state |
| Additional widths: 320, 768, 901px | PASS; no overflow, clipped headline or content outside checked feature/workflow/device bounds |
| Interactions | PASS; all signup entry focus-return paths, field-linked errors, preview completion, sign-in/admin previews, FAQ, mobile menu and section navigation |
| Frontend boundary | PASS; no outbound writes or browser storage in account previews; pricing remains provisional |
| Visual inspection | Final hero captures inspected at 1366, 1024, 390, 320 and 901px |
| Lint | Not configured in the landing app; no new tooling added |

The first verification caught a malformed CSS comment introduced while removing obsolete preview styles, which prevented existing contrast overrides from applying. The comment was corrected and the complete seven-test suite passed afterward; no accessibility checks were weakened. Scoped automated results are not full WCAG or cross-browser certification. Captures use Playwright/Chromium; the previously unavailable Impeccable browser capture is not claimed as successful.

## Changed files

- `apps/landing/src/components/landing-page.tsx`, `src/lib/site-content.ts`, `src/components/account-dialog.tsx`: hero copy and consistent public CTA; preview submit kept separate.
- `apps/landing/src/components/portfolio-preview.tsx`, `src/app/globals.css`, `src/app/layout.tsx`, `src/styles/device-mockups.css`: responsive actual-screen device composition and removal of obsolete sample styles.
- `apps/landing/public/screenshots/dashboard-desktop.png`, `dashboard-phone.png`: genuine dashboard UI with disclosed demonstration data.
- `apps/landing/THIRD_PARTY_NOTICES.md`, `public/licenses/devices-css-MIT.txt`: source attribution and license.
- `scripts/ui/capture-marketing-dashboard.mjs`: reproducible browser-only fixture capture.
- `apps/landing/tests/landing.spec.ts`: new requested copy and screenshot assertions, preserving account/accessibility regressions.
- `apps/landing/README.md`, `PRODUCT.md`: current presentation and screenshot provenance.
- This report, `landing-hero-validation.json`, `LANDING_REPORT.md`, `landing-coverage.csv` and additive `status.json` record: delivery evidence; previous reports and phase gates preserved.

## Captures

| Width | Before, full page | After, full page | After, hero |
| ---: | --- | --- | --- |
| 1366 | [PNG](../../../.cache/landing/hero/before/landing-1366.png) | [PNG](../../../.cache/landing/hero/screenshots/landing-1366.png) | [PNG](../../../.cache/landing/hero/hero-1366.png) |
| 1024 | [PNG](../../../.cache/landing/hero/before/landing-1024.png) | [PNG](../../../.cache/landing/hero/screenshots/landing-1024.png) | [PNG](../../../.cache/landing/hero/hero-1024.png) |
| 390 | [PNG](../../../.cache/landing/hero/before/landing-390.png) | [PNG](../../../.cache/landing/hero/screenshots/landing-390.png) | [PNG](../../../.cache/landing/hero/hero-390.png) |

Machine-readable results: [landing-hero-validation.json](landing-hero-validation.json). Generated review captures and browser/build artifacts remain ignored. Public dashboard PNG assets and their fixture capture source are deliverables. Local preview: http://127.0.0.1:3001.

## Remaining boundaries

Actual registration/authentication and billing APIs, confirmed commercial pricing, public contact/legal inputs and external deployment remain deferred. No new backend implementation, database change, account permission, real signup or online payment behavior was introduced. Stop for user review; no next phase started.

## Follow-up ? screen visibility and background removal

The user's later correction explicitly removes the visible ?Actual dashboard. Demonstration data; no customer records.? caption. It and its obsolete accessibility reference/styles are removed, with concise image descriptions retained. Screenshot provenance remains in internal documentation; no replacement caption was added.

The hero and capability strip now use the page's white background. The dark panel and its extending pseudo-element are removed. The desktop composition allocates more width to the laptop, and tablet layouts stack the copy above a substantially larger device composition. The phone has greater prominence on mobile. The desktop dashboard was recaptured at 1100?688 (2? resolution) to make its contents larger within the screen; it remains the actual dashboard UI with browser-only development fixtures.

Changed files: `src/app/globals.css`, `src/components/portfolio-preview.tsx`, `public/screenshots/dashboard-desktop.png`, `scripts/ui/capture-marketing-dashboard.mjs`, `tests/landing.spec.ts`, `README.md`, `PRODUCT.md`, this report, `status.json` and `landing-hero-visibility-validation.json`. The capture script also reproduces the unchanged phone image. No signup, pricing, API or backend behavior changed. This follow-up advances zero of the original 11 phase gates; previous completion and acceptance records remain.

Verification: landing typecheck, production static build and all 7 browser tests pass. At 1366, 1024 and 390px, the existing layout checks report no page overflow, content outside checked bounds or checked controls under 44px; selected page and signup-dialog axe checks report zero violations. Tests now assert the requested caption is absent and the laptop/phone are larger at their representative widths. All three final layouts were visually inspected. Browser captures required an approved run outside the sandbox after local page loads timed out inside it. No lint command is configured in the landing app.

Final full-page captures: [1366px](../../../.cache/landing/hero-visibility/screenshots/landing-1366.png), [1024px](../../../.cache/landing/hero-visibility/screenshots/landing-1024.png), [390px](../../../.cache/landing/hero-visibility/screenshots/landing-390.png). Machine-readable evidence: [landing-hero-visibility-validation.json](landing-hero-visibility-validation.json). Backend integration and commercial inputs remain deferred as before.
