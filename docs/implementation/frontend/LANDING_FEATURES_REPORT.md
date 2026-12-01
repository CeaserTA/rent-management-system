# Landing page - navigation cleanup and visual feature overview

Latest follow-up: the spacing refinement below supersedes the original feature grid spacing and mobile ordering. Existing copy, colors and fonts remain; the first item gains the specifically requested introduction and bullet presentation.

Recorded 27 November 2026. Authority: the user's request to remove the hero assurances, capability strip, repeated availability sentence and navbar account button, change the feature presentation and place their supplied image outside the hero. Implemented locally for review; acceptance remains pending.

**11 original phases (0-10):** 10 phases (0-9) are recorded as delivered locally, with Phase 10 partially complete, LP-40 locally complete and release gates deferred. This frontend refinement advances zero phases or release gates. Traceability: LAND-001/003/004, LP-11/13/40; existing LAND-002 pricing regressions remain covered.

## Delivered

- Removed the two hero assurances and four-item capability strip. Removed the exact availability sentence throughout the landing UI, including its former dialog usage and obsolete accessibility references.
- Removed Create an account from desktop and mobile navigation. The hero, draft pricing and closing account actions remain; Sign in and platform administrator entry retain their existing handlers. Account forms continue to describe their disconnected preview behavior without repeating the removed sentence.
- Replaced the six-item feature grid with three native expandable topics: Buildings & people, Rent & finances, and Ownership & insights. All six original capability descriptions remain. One topic starts open; keyboard users can toggle topics using standard summary controls. The topics share a native exclusive group, with visible focus and controls exceeding 44px.
- Placed the user's transparent illustration beside the feature topics, below the hero. On mobile the feature topics precede the illustration. The original PNG is copied unchanged; no image generation or raster editing was performed. It is decorative concept artwork, separate from the actual dashboard captures in the hero, and adds no product claims or supported upload/billing functionality.
- Preserved the logo, palette, actual dashboard hero, workflow, draft pricing, account validation, focus restoration and frontend/backend boundary. No dependencies, APIs, backend code or real authentication/provisioning were introduced.

## Changed files

- `apps/landing/src/components/landing-page.tsx`: navigation/hero cleanup and grouped feature overview.
- `apps/landing/src/components/account-dialog.tsx`, `src/lib/site-content.ts`: remove the requested availability sentence while retaining preview behavior.
- `apps/landing/src/app/globals.css`: feature layout, responsive ordering, native summary focus and obsolete availability styles.
- `apps/landing/public/images/rental-management-overview.png`: unchanged user-supplied illustration, 2422 by 2214 pixels with transparency.
- `apps/landing/tests/landing.spec.ts`: requested UI changes, feature keyboard behavior, image placement, native summary sizing and existing interaction regressions.
- `apps/landing/README.md`, `PRODUCT.md`, `THIRD_PARTY_NOTICES.md`: current presentation, boundary and artwork provenance.
- This report, `LANDING_REPORT.md`, `landing-features-validation.json` and additive `status.json` record: delivery evidence; prior records preserved.

## Verification

| Check | Result |
| --- | --- |
| `npm.cmd run landing:typecheck` | PASS |
| `npm.cmd run landing:build` | PASS; static export |
| `npm.cmd run landing:test` | 7 passed; no skipped, failed or flaky tests |
| Layouts at 1366, 1024 and 390px | No page overflow, content outside checked bounds or checked controls under 44px |
| Selected page and dialog axe rules | Zero violations at all three widths |
| Feature interaction | Enter/Space expansion and exclusive topic behavior pass |
| Account previews | 15 signup focus-return cases plus mobile sign-in focus return pass; no outbound writes or browser storage |
| Supplied artwork | Original image bytes and transparency preserved; placed outside the hero |
| Visual inspection | Desktop, tablet and mobile captures inspected |

Final results are recorded in `landing-features-validation.json`. Responsive review captures are under `.cache/landing/features/screenshots/` at 1366, 1024 and 390px. The layout check includes native summary controls and the new topic/artwork bounds. Browser interactions cover Enter/Space expansion and exclusive topic state, all remaining signup entry focus-return paths, mobile sign-in focus return, FAQ/navigation, custom field errors, no-write previews and draft pricing.

Lint is not configured in the landing app. Browser verification uses the approved external-sandbox execution that resolved earlier local browser page-load timeouts. Automated axe checks are scoped accessibility evidence, not complete WCAG certification.

The user-requested visual changes do not resolve the separately deferred registration/authentication/billing API integration, commercial inputs or deployment gates. No next implementation phase started.

## Follow-up - feature section spacing and balance

Authority: the user's detailed layout-only correction. The first Buildings & people topic remains open by default, with the other two collapsed. Its existing headings and description sentences are retained as two bullets, preceded by one requested sentence: "Keep building details, units and tenant records connected." Native click and keyboard toggle behavior remains.

The header and body now share equal two-column grids with a 48px gap. Header content aligns to the bottom; the header-to-body gap is 36px. Image and accordion start on the same top edge. The image display caps at 400px, uses contain sizing and left/bottom positioning, and compensates for transparent source margins through an SVG viewport. The original PNG bytes, proportions and colors are unchanged. Section padding is 72px above and below.

Below 768px, the order is header, image, accordion. Section padding becomes 48px on both sides vertically, the header/body gaps become 32px and image height caps at 280px. No unrelated layout, typography, colors, copy or application behavior changed.

| Viewport | Header/body columns | Section padding | Header/body gap | Column gap | Image height | Alignment and overflow |
| ---: | --- | --- | --- | --- | --- | --- |
| 1440px | 2 / 2 | 72px / 72px | 36px | 48px | 400px | Header bottoms and body tops align; image left edge matches heading; no overflow |
| 768px | 2 / 2 | 72px / 72px | 36px | 48px | 306.03px | Header bottoms and body tops align; image left edge matches heading; no overflow |
| 375px | 1 / 1 | 48px / 48px | 32px | 32px | 280px | Header, image and accordion stack in order; aligned left edges; no overflow |

All seven browser tests, landing typecheck and the final production static build passed. Selected page/dialog axe rules report zero violations at the three requested sizes. The layout probe now measures SVG image paint within its clipping viewport, rather than counting intentionally hidden transparent source margins as overflow. Full-page captures retain the unchanged navigation; isolated section captures suppress fixed navigation only during capture to avoid a Playwright scrolling artifact. Final rendered desktop, tablet and mobile layouts were visually inspected.

Changed files for this follow-up: `apps/landing/src/app/globals.css`, `src/components/landing-page.tsx`, `tests/landing.spec.ts`, `README.md`, `PRODUCT.md`, this report, `landing-feature-spacing-validation.json` and additive `status.json` record. The original 11-phase delivery and release gates remain unchanged; zero additional phases completed.

Captures: [1440px](../../../.cache/landing/feature-spacing/screenshots/features-1440.png), [768px](../../../.cache/landing/feature-spacing/screenshots/features-768.png), [375px](../../../.cache/landing/feature-spacing/screenshots/features-375.png). Corresponding unmodified full-page, pricing and dialog captures are alongside them. Machine-readable evidence: [landing-feature-spacing-validation.json](landing-feature-spacing-validation.json). No unresolved layout issue was found at the checked sizes.
