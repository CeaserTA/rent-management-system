# Landing page: supplied reference and actual finance screenshots

Recorded 28 November 2026. Authority: the user's supplied page reference and request to apply it from “Know what's due. Record what's paid.” through the footer, using their actual quick-stat and cash-record images. Implemented locally for review; acceptance remains pending. This later direction includes pricing presentation and supersedes the earlier exclusion of pricing styling.

11 original phases (0–10). Current reports describe phases 0–9 delivered locally and Phase 10 LP-40 locally complete, with operational release gates deferred. This separate presentation follow-up advances zero original phases or release gates; historical counter discrepancies and approvals are preserved. Traceability: CR-008 LAND-001–004, LP-11/13/40.

## Changes

- Finance retains the dark green section, existing left-hand copy and pricing action. Its invented ledger is replaced by the two system screenshots supplied by the user: compact quick stats above cash records in one white panel. Source PNGs are unchanged. On phones the four existing statistic cards display in a two-by-two grid through SVG viewports, while the table has keyboard-accessible horizontal scrolling inside the panel. Both images open at full size in a new tab. No system data is fetched or seeded.
- The connected-record workflow now follows the reference's three bordered cards, icon badges, small step arrows and consistent label/value records. The final illustrative record has a “Settled” label, reflecting its existing zero invoice balance. Existing example fields and disclosure remain; brief descriptions explain the role of each card.
- Pricing adopts the reference's outlined white cards, dark green actions, billing pill and separate shared-capability panel. Content remains unchanged: draft plan names, null prices and unconfirmed differences. No unsupported single-building limits, team restrictions, ownership tiers or featured recommendation are copied from the reference.
- FAQ uses evenly spaced bordered rows with a pale open state, rotating chevron, hover and visible keyboard focus. Existing single-open state, handlers, copy and reduced-motion behavior remain.
- The final CTA retains the dark green band, orange action, existing copy and account handler, with more compact spacing. Footer keeps the existing logo and Product/Support/Account groups, bottom divider and copyright row. Everything stacks on mobile.

The supplied page image is the visual reference for this pass. No website, image-generation service or new dependency was needed. Brand tokens, font family, logo, hero, features, original global CSS and backend/account boundary remain unchanged.

## Files

Application: `apps/landing/src/components/landing-page.tsx`, new `src/components/finance-preview.tsx`, `src/styles/closing-sections.css`, and two new `public/screenshots/finance-*.png` assets. Verification: `tests/landing.spec.ts`, `tests/closing-sections.spec.ts`. Documentation: `README.md`, `PRODUCT.md`, `THIRD_PARTY_NOTICES.md`, this report, `LANDING_REPORT.md`, `landing-reference-validation.json`, and an additive `status.json` entry. Existing API/dashboard work in the workspace is outside this change.

## Verification

Typecheck and production static build pass. The landing browser suite passes all eight tests, covering existing navigation, plan preference, account preview behavior, validation, focus restoration and feature/FAQ keyboard interaction. No outbound writes or browser storage are introduced. Lint is not configured for this landing app.

| Viewport | Page overflow | Content outside checked cards | Controls below 44px | Selected axe violations |
| ---: | --- | --- | --- | ---: |
| 1440px | None | None | None | 0 |
| 768px | None | None | None | 0 |
| 375px | None | None | None | 0 |

All six light/dark browser-preference combinations pass, preserving the existing light-only theme. Desktop workflow cards have equal heights; mobile columns stack. Finance screenshots load, sit in the requested order, and remain contained. Supplemental browser checks confirm keyboard panning of the mobile table and opening both original, full-resolution images. Byte comparisons verify unchanged hero/features/pricing content and original global CSS; image hashes match the supplied files. Section screenshots at all three sizes were inspected visually. These checks are scoped evidence, not a claim of exhaustive WCAG certification.

The table intentionally scrolls within its own panel on phones rather than shrinking every column into unreadable text. Its screenshot controls are image content, not working controls on the public landing page. Existing screenshot amount/currency formatting is retained unchanged; no dashboard formatting or financial logic was modified. Account actions remain disconnected previews, pricing awaits actual commercial inputs, and deployment remains deferred.

## Screenshots

| Width | Before full page | After full page | Finance | Workflow | Pricing | FAQ | CTA | Footer |
| ---: | --- | --- | --- | --- | --- | --- | --- | --- |
| 1440 | [PNG](../../../.cache/landing/closing-sections/screenshots/landing-1440.png) | [PNG](../../../.cache/landing/reference-match/screenshots/landing-1440.png) | [PNG](../../../.cache/landing/reference-match/screenshots/finance-1440.png) | [PNG](../../../.cache/landing/reference-match/screenshots/workflow-1440.png) | [PNG](../../../.cache/landing/reference-match/screenshots/pricing-1440.png) | [PNG](../../../.cache/landing/reference-match/screenshots/faq-1440.png) | [PNG](../../../.cache/landing/reference-match/screenshots/closing-1440.png) | [PNG](../../../.cache/landing/reference-match/screenshots/footer-1440.png) |
| 768 | [PNG](../../../.cache/landing/closing-sections/screenshots/landing-768.png) | [PNG](../../../.cache/landing/reference-match/screenshots/landing-768.png) | [PNG](../../../.cache/landing/reference-match/screenshots/finance-768.png) | [PNG](../../../.cache/landing/reference-match/screenshots/workflow-768.png) | [PNG](../../../.cache/landing/reference-match/screenshots/pricing-768.png) | [PNG](../../../.cache/landing/reference-match/screenshots/faq-768.png) | [PNG](../../../.cache/landing/reference-match/screenshots/closing-768.png) | [PNG](../../../.cache/landing/reference-match/screenshots/footer-768.png) |
| 375 | [PNG](../../../.cache/landing/closing-sections/screenshots/landing-375.png) | [PNG](../../../.cache/landing/reference-match/screenshots/landing-375.png) | [PNG](../../../.cache/landing/reference-match/screenshots/finance-375.png) | [PNG](../../../.cache/landing/reference-match/screenshots/workflow-375.png) | [PNG](../../../.cache/landing/reference-match/screenshots/pricing-375.png) | [PNG](../../../.cache/landing/reference-match/screenshots/faq-375.png) | [PNG](../../../.cache/landing/reference-match/screenshots/closing-375.png) | [PNG](../../../.cache/landing/reference-match/screenshots/footer-375.png) |

The full-page captures preserve actual navigation. Isolated section captures suppress fixed navigation only during capture to avoid Playwright's scrolling artifact; focus and hover are cleared before full-page captures. No product styling is altered for verification. Screenshots, source backups and supplemental checks remain ignored under `.cache/landing/reference-match/`.

Preview: http://127.0.0.1:3001. Stop for user review; no next implementation phase started.

## Follow-up: screenshot arrows and compact workflow, 30 November 2026

At the user's request, removed both screenshot expand-arrow overlays and their unused styles/import from `finance-preview.tsx` and `closing-sections.css`. Original screenshots, full-size image links and mobile table scrolling remain. Reduced workflow card padding, badge dimensions, heading margins and record-row spacing without changing text or font sizes. Desktop cards are 36px shorter (approximately 419px to 383px); tablet cards are 32px shorter, and mobile cards are 32–36px shorter.

`npm.cmd run landing:typecheck` passed; the unchanged eight-test landing suite passed. Layout checks at 1440, 768 and 375px found no page overflow, content outside checked cards or undersized controls; selected axe checks reported zero violations. All six light/dark browser-preference cases passed. Finance and workflow captures were visually inspected. Evidence: [landing-compact-workflow-validation.json](landing-compact-workflow-validation.json), with screenshots under `.cache/landing/compact-workflow/screenshots/`.

Traceability: LAND-001/004, LP-11/40. 11 original phases (0–10); this presentation follow-up advances zero phases or release gates. Existing local phase delivery counts and outstanding release gates remain unchanged. Acceptance awaits user review.
