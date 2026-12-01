# Landing page - finance, rental workflow, FAQ and closing sections

Recorded 27 November 2026. Authority: the user's scoped presentation request, including reference research before coding. Implemented locally for review; acceptance remains pending. Hero, feature overview and pricing are excluded from this change.

**11 original phases (0-10):** current records describe phases 0-9 delivered locally and Phase 10 partially complete, with LP-40 locally complete and release gates deferred. This frontend refinement advances zero phases or release gates. Traceability: LAND-001/003/004, LP-11/13/40; LAND-002 pricing regressions remain covered.

## Reference research before coding

Visited every supplied URL. Browser captures and research results are retained under `.cache/landing/closing-sections/references/`; reference imagery, text and code are not copied into the product.

| Reference | Observed and used | Limitations |
| --- | --- | --- |
| [Propbinder Awwwards listing](https://www.awwwards.com/sites/propbinder) | Listing and product preview opened in the browser | Initial web fetch timed out; browser listing subsequently loaded. The full footer was not exposed in the preview, so it was not inferred or used. |
| [DashQ Awwwards listing](https://www.awwwards.com/sites/dashq) | Pale product panels against a dark navy surround in the preview; inspiration for the existing dark/light contrast | Full live-site sections were not independently inspected; no claim about their detailed layout. |
| [Baselane](https://www.baselane.com/) | Financial summaries separated from details; a spacious closing action area | Marketing statistics, banking claims, copy, imagery and exact layouts are not reused. |
| [Landlord Studio](https://www.landlordstudio.com/) | Compact paid-status labels, aligned rent rows, thin dividers, two-column FAQ, closing action/footer rhythm | Its online payment features, app claims and commercial terms are not transferred. |
| [Buildium](https://www.buildium.com/) | Requested URL opened through the text browser | Rendered browser view timed out; skipped as a visual reference. The connected-record chain follows the user's explicit specification. |
| [Stessa](https://www.stessa.com/) | Categorized footer links and a separate bottom copyright area | A homepage FAQ was not exposed in the loaded headings; no FAQ appearance inferred. |
| [TenantCloud](https://www.tenantcloud.com/) | Two-column FAQ, regular question rows, categorized footer navigation | Cookie overlay obscured the lowest part of some views; unobserved details were not inferred. |

The seven-line research summary was supplied to the user before implementation. General patterns were adapted to the existing deep green, orange and white/off-white identity.

## Delivered by section

- **Finance:** Recorded 1,550,000, Due 650,000 and Total 2,200,000 form a small summary above the existing ledger. Totals derive only from the existing three illustrative rows (800,000 + 650,000 + 750,000); no new financial data or business logic is introduced. Recorded/Due chips have identical dimensions, padding, radius and text sizing, retaining the existing green/amber colors. Amounts use right alignment and tabular numerals. Rows have 22px vertical padding and subtle dividers. Columns align centrally. The left copy and pricing-preview action are byte-for-byte unchanged. Influences: Landlord Studio, Baselane and the DashQ preview's dark/light contrast.
- **Connected rental:** Existing step icons now sit in small badges linked by a thin desktop line, hidden on mobile. Heading blocks and record rows align across columns; each record keeps the label above its value. The existing illustrative note appears directly under the heading. All example fields, amounts and copy remain. This chain follows the user's specification; Buildium's rendered visual was unavailable.
- **FAQ:** The existing two-column presentation is retained through tablet width. The open row has a light mint tint and rotated chevron; all rows share padding and have visible hover and green keyboard focus states. Existing single-open React state and button handlers remain. Grid-row transitions animate opening/closing, with closed answers removed from the accessibility tree and transitions disabled under reduced motion. Copy is unchanged. Influences: Landlord Studio and TenantCloud.
- **Closing CTA:** Added the descriptive line "Buildings, leases and cash receipts, connected." under the existing subtext. It restates supported record relationships without setup-time promises, adoption figures or other unsupported proof claims. The orange account action has a 60px minimum height and a clear hover state; its handler is unchanged. Influence: Baselane's closing action separation and Landlord Studio's closing rhythm.
- **Footer:** Brand/tagline remain left, followed by Product, Support and Account groups with the requested existing destinations. New footer Sign in and Create an account entries reuse the existing handlers; Platform admin keeps its handler. The copyright and independent-landlord line sit below a thin divider. All columns stack below 768px. Influences: Stessa and TenantCloud.

Modified sections and footer use 72px top/bottom spacing on desktop and 48px below 768px. No new dependency, backend connection, authentication, billing behavior, external deployment, font, logo or brand token was introduced. The app retains its existing light-only design under both browser color preferences; this task does not add a separate dark theme.

## Scope protection and files

Automated source comparison confirms that hero, features and pricing markup are byte-for-byte unchanged, as are the finance left column and original `globals.css`. Styling is isolated in the new `apps/landing/src/styles/closing-sections.css`, imported by `src/app/layout.tsx`; selectors target the authorized sections and footer.

Other files changed: `apps/landing/src/components/landing-page.tsx`, `tests/landing.spec.ts`, new `tests/closing-sections.spec.ts`, `README.md`, `PRODUCT.md`, this report, `LANDING_REPORT.md`, `landing-closing-validation.json` and additive `status.json` record. Existing account adapter, shared content, package files, logo and supplied artwork remain unchanged.

## Verification and review artifacts

| Check | Final result |
| --- | --- |
| `npm.cmd run landing:typecheck` | PASS |
| `npm.cmd run landing:build` | PASS; static export |
| `npm.cmd run landing:test` | 8 passed; no skipped, failed or flaky tests |
| 1440, 768 and 375px layouts | No page overflow, content outside checked bounds or checked controls under 44px |
| Light and dark browser preferences | Six viewport/preference combinations pass; original light-only theme preserved |
| Selected page/dialog axe rules | Zero violations at all requested sizes, including dark preference |
| Ledger and workflow | Totals correct; equal chip geometry; matching desktop record-row positions; mobile connector hidden |
| Interactions | FAQ Enter/Space and exclusivity, reduced motion, footer actions and focus return, plus original preview regressions pass |
| Protected scope | Hero, features, pricing, finance left copy/action and original global stylesheet unchanged |
| Visual inspection | Finance, workflow, FAQ, CTA and footer inspected at all three sizes |

Final check results are recorded in [landing-closing-validation.json](landing-closing-validation.json). Browser coverage includes summary arithmetic, equal chip geometry, workflow row alignment, desktop connector/mobile stacking, section padding, footer grouping, keyboard FAQ exclusivity and `aria-expanded`, new footer actions and focus return, light/dark browser preferences, reduced motion and selected WCAG A/AA axe checks. The original signup, validation, pricing, navigation and feature regressions remain covered.

An initial new reduced-motion assertion expected a literal zero duration, although the existing global reduced-motion rule computes a near-zero duration. It was corrected to verify the actual requirement: no transition properties animate. No product requirement or accessibility assertion was removed. Lint is not configured for this landing app. Automated accessibility results are scoped evidence, not full WCAG or cross-browser certification.

| Width | Full page | Finance | Workflow | FAQ | CTA | Footer |
| ---: | --- | --- | --- | --- | --- | --- |
| 1440 | [PNG](../../../.cache/landing/closing-sections/screenshots/landing-1440.png) | [PNG](../../../.cache/landing/closing-sections/screenshots/finance-1440.png) | [PNG](../../../.cache/landing/closing-sections/screenshots/workflow-1440.png) | [PNG](../../../.cache/landing/closing-sections/screenshots/faq-1440.png) | [PNG](../../../.cache/landing/closing-sections/screenshots/closing-1440.png) | [PNG](../../../.cache/landing/closing-sections/screenshots/footer-1440.png) |
| 768 | [PNG](../../../.cache/landing/closing-sections/screenshots/landing-768.png) | [PNG](../../../.cache/landing/closing-sections/screenshots/finance-768.png) | [PNG](../../../.cache/landing/closing-sections/screenshots/workflow-768.png) | [PNG](../../../.cache/landing/closing-sections/screenshots/faq-768.png) | [PNG](../../../.cache/landing/closing-sections/screenshots/closing-768.png) | [PNG](../../../.cache/landing/closing-sections/screenshots/footer-768.png) |
| 375 | [PNG](../../../.cache/landing/closing-sections/screenshots/landing-375.png) | [PNG](../../../.cache/landing/closing-sections/screenshots/finance-375.png) | [PNG](../../../.cache/landing/closing-sections/screenshots/workflow-375.png) | [PNG](../../../.cache/landing/closing-sections/screenshots/faq-375.png) | [PNG](../../../.cache/landing/closing-sections/screenshots/closing-375.png) | [PNG](../../../.cache/landing/closing-sections/screenshots/footer-375.png) |

The dark-preference full-page capture is alongside these images. Isolated section captures suppress fixed navigation only during capture to avoid the existing scrolling artifact; unmodified full-page captures retain navigation. Generated captures and build artifacts stay ignored. Local preview: http://127.0.0.1:3001.

Backend integration, commercial catalog inputs, contact/legal inputs and release gates remain deferred as before. Stop for user review; no next implementation phase started.
