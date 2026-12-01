# Landing page — bolder visual refinement

Recorded 27 November 2026. Authority: the user's `$impeccable bolder` request for a more distinctive, memorable landing page while preserving usability, readability, accessibility and business professionalism. Status: implemented locally for user review. Scope: `apps/landing` presentation only, extending the existing brand rather than replacing it.

**11 original phases (0–10):** existing records describe 10 phases (0–9) as delivered locally and Phase 10 as partially complete, with LP-40 locally complete and release gates deferred. This follow-up completes zero additional phases or release gates. Original acceptance states remain unchanged. Traceability: LAND-001 and LAND-004 / LP-11 and LP-40; LAND-002/003 behavior is covered by preserved pricing and account-preview regressions.

## Delivered

- A stronger split hero: the existing headline has a clearer size hierarchy and an orange underline, while the interactive dashboard overlaps a solid deep-teal panel. The audience statement is ordinary readable text under the headline. The panel becomes a full-width backdrop below the copy on tablet and phone, without changing reading order or controls.
- A more distinctive feature composition: the introduction occupies a separate desktop column beside a compact, two-column feature index. Plain outline icons and full-width horizontal dividers replace decorative icon tiles. Phone layouts retain a single readable column.
- More deliberate pacing: finance uses the existing dark-teal brand value and a level ledger illustration; the connected fictional workflow has a left-aligned heading and explanatory disclosure. The closing panel provides a strong teal/orange anchor with readable white text and the unchanged preview action.
- Less ornament: removed hero circles, repetitive promotional eyebrow labels and the closing decorative building outline. No animation, new font, new palette colour, dependency or image asset was introduced.

The supplied logo, product headline, actual capability descriptions, sample values, draft pricing, equal-weight plan presentation and all account availability wording remain. Existing state, handlers, validation, dialog focus return, mobile navigation, FAQ, keyboard sample tabs and no-write account adapter are preserved. No backend/application/dashboard code, APIs, permissions or migrations were changed. The general signup action remains a preview.

## Verification

| Check | Result |
| --- | --- |
| `npm.cmd run landing:typecheck` | PASS |
| `npm.cmd run landing:build` | PASS; optimized static export |
| `npm.cmd run landing:test` | Final run: 7 passed; no skipped, failed or flaky tests |
| Main layouts: 1366×1000, 1024×1000, 390×844 | PASS; no page overflow, no checked content outside card/illustration/workflow edges, no checked controls below 44px |
| Page and signup-dialog selected WCAG A/AA axe checks | Zero violations at the three main widths; invalid-form state also covered |
| Additional widths: 320, 768, 901px | PASS; no page overflow, clipped headline or content outside checked feature/workflow/dashboard bounds |
| Prior interaction/accessibility refinements | PASS; signup availability, 18 signup entry/viewport focus cases, field-linked custom errors, correction, preview completion, sign-in/admin previews and mobile menu |
| Commercial/frontend boundary | PASS; prices remain unset, no featured draft recommendation, no outbound writes/browser storage in preview tests |
| Visual inspection | Desktop, tablet, phone and intermediate tablet captures inspected; final dashboard/caption alignment corrected before final verification |
| Lint | Not configured for the landing application; no new tooling added |

All seven existing test bodies/assertions remain; the test capture directory is now optionally configurable so this pass does not overwrite the prior polish captures. The account dialog, shared content, account adapter, package files and logo are unchanged and fingerprinted in the validation record. Browser and visual checks use the existing Playwright/Chromium setup; Impeccable's own browser capture was previously unavailable with a connection error, so no successful native-tool capture is claimed. These automated accessibility checks are scoped evidence, not full WCAG certification or cross-browser certification.

## Files changed

- `apps/landing/src/app/globals.css`: brand amplification and responsive composition; obsolete ornament styles removed.
- `apps/landing/src/components/landing-page.tsx`: presentation wrappers, audience placement and removal of decorative labels/closing illustration; account/state handlers unchanged.
- `apps/landing/src/components/portfolio-preview.tsx`: removed unused decorative circles; keyboard tabs and data unchanged.
- `apps/landing/tests/landing.spec.ts`: optional `LANDING_CAPTURE_DIR`; assertions unchanged.
- `apps/landing/PRODUCT.md`: records the current visual implementation without inventing user acceptance.
- `docs/implementation/frontend/LANDING_REPORT.md`: points to this follow-up and preserves prior reports.
- `docs/implementation/frontend/LANDING_BOLDER_REPORT.md`, `landing-bolder-validation.json`: delivery and evidence.
- `docs/implementation/status.json`: additive visual-refinement record; no phase gate or original acceptance advanced.

## Captures

| Width | Before | After |
| ---: | --- | --- |
| 1366 | [PNG](../../../.cache/landing/bolder/before/landing-1366.png) | [PNG](../../../.cache/landing/bolder/screenshots/landing-1366.png) |
| 1024 | [PNG](../../../.cache/landing/bolder/before/landing-1024.png) | [PNG](../../../.cache/landing/bolder/screenshots/landing-1024.png) |
| 390 | [PNG](../../../.cache/landing/bolder/before/landing-390.png) | [PNG](../../../.cache/landing/bolder/screenshots/landing-390.png) |

Additional [768px capture](../../../.cache/landing/bolder/landing-768.png). Signup captures are alongside the main after images. Machine-readable evidence: [landing-bolder-validation.json](landing-bolder-validation.json). Generated captures, test artifacts and build output remain ignored; prior polish captures are retained separately. Local preview remains http://127.0.0.1:3001.

## Remaining boundaries

Actual prices, plan limits/differences, real registration/authentication/subscription APIs, contact/legal inputs and deployment remain deferred. No customer proof, security certification, measured business outcome or other unsupported claim was added. Stop for user review; no next implementation phase started.
