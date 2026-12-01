# Landing page critique refinement

Recorded 27 November 2026. Authority: the user's `$impeccable polish` request explicitly approving the five landing-critique improvements. Status: implemented locally for user review. This is a focused refinement of `apps/landing`; no backend, authentication, subscription processing or deployment work was authorized or performed.

**11 original phases (0–10):** existing status records describe 10 phases (0–9) as delivered locally and Phase 10 as partially complete, with LP-40 complete and hosting/operational release gates deferred. This follow-up completes zero additional original phases or release gates. All original acceptance states remain unchanged; the landing milestone remains awaiting user review.

## Delivered improvements

1. Every signup entry uses **Preview sign-up**, accompanied by **Account creation is not available yet.** before the dialog opens. Availability is also associated with the buttons for assistive technology. The dialog introduces itself as a preview, keeps the existing no-write adapter and confirms that no account, sign-in or payment occurred. The optional existing workspace login link behavior is preserved.
2. Starter, Growth and Portfolio remain draft names, all monthly/annual values remain null, and every card says **Price not set** without a misleading period suffix. Cards have equal emphasis; the featured-plan styling, recommendation label, benefit-differentiating descriptions and “no charge today” copy are removed. Common system capabilities appear once and explicitly do not define plan differences. Monthly/Annually controls still carry the preview preference into the form. Choosing a card still carries its ID; a general signup entry defaults to the first draft name rather than promoting Growth.
3. Feature descriptions are shorter. How it works now follows the same explicitly fictional rental through **Building → Unit → Tenant → Lease → Rent invoice → Cash payment → Receipt/record**. Bukoto Court / Unit A-01, an “Example tenant”, rent/invoice/cash of UGX 800,000 and a zero invoice balance form one illustrative example. It claims neither actual customer activity nor online payment collection. Existing financial illustrations, ownership/access explanations and supported capabilities remain.
4. The phone hero preview keeps its three interactive tabs but presents two readable indicators and recognizable rental rows. Miniature chart, browser chrome, icon sidebar and decorative orbits are hidden on phone layouts. Desktop/tablet retain the fuller illustration. The floating decorative reassurance card is removed. A 13px sample-data disclosure sits outside the illustration at all sizes. Sample tab labels are at least 12px, with their existing 44px minimum control height.
5. Dialogs restore focus to the actual invoking button after Escape, Close dialog and preview completion. When a mobile menu item has been unmounted, focus returns to the persistent navigation toggle; the same fallback covers an opener hidden by a viewport change. Custom phone/name errors retain their existing validation rules and now set `aria-invalid`, link descriptive error text with `aria-describedby`, and focus the invalid field. Form-level retry errors retain their alert behavior. The draft-plan label and explanatory description are separately associated.

The supplied logo, deep teal/mint/orange palette, headline, section order, primary/secondary button styling, navigation, FAQ interactions, account adapter and Next.js component architecture are preserved. No dependencies or API calls were added. No unrelated application or backend source was edited in this follow-up.

## Verification

| Check | Result |
| --- | --- |
| `npm.cmd run landing:typecheck` | PASS |
| `npm.cmd run landing:build` | PASS; optimized static export |
| `npm.cmd run landing:test` | 7 passed, zero skipped or failed in final run |
| Page layouts at 1366×1000, 1024×1000, 390×844 | PASS; no horizontal page overflow, no checked card/illustration/workflow content outside its edges, no checked controls below 44px |
| Page and signup-dialog selected WCAG A/AA axe rules | Zero violations at the three widths; custom-error state also checked |
| Signup focus restoration | PASS; 18 entry/viewport cases across header, hero, three draft cards, closing CTA and mobile menu, plus preview-completion and sign-in return paths |
| Validation correction | PASS; phone error and whitespace-only name error are associated with the field, invalid field receives focus, corrected values complete the preview |
| No-write boundary | PASS; signup and landlord/admin sign-in produce no outbound writes and leave browser storage empty |
| Pricing and workflow assertions | PASS; no featured plan or invented prices; seven record stages and fictional-data disclosure present |
| Visual inspection | Full-page desktop, tablet and phone captures inspected, including pricing, workflow and signup |
| Lint | Not configured for this application; no lint dependency/configuration introduced |

The first verification runs caught the draft-plan label including helper/options text; markup was corrected without relaxing the field-name assertion. The final full suite passes. Automated accessibility checks are scoped checks, not full WCAG certification. Browser verification used the existing Chromium installation; other browser engines were not separately tested.

Impeccable's screenshot command was attempted at all three sizes but its browser connection failed with `Target.createTarget` / OS error 10054. Existing Playwright screenshot capture succeeded and supplied the inspected evidence. No workaround altered the application or its backend boundary. The earlier critique was intentionally not saved to disk, so there was no persisted critique snapshot to close.

## Files changed

- `apps/landing/src/components/landing-page.tsx`: availability, consistent CTA entries, focus opener tracking, distilled content, connected rental workflow and provisional pricing presentation.
- `apps/landing/src/components/account-dialog.tsx`: preview introduction, associated field errors, focus return and accessible draft preference.
- `apps/landing/src/components/portfolio-preview.tsx`: semantic figure/caption and removal of redundant miniature disclosures/decorative floating card.
- `apps/landing/src/lib/site-content.ts`: shared CTA copy, draft plan metadata and separately described system capabilities.
- `apps/landing/src/app/globals.css`: restrained responsive refinements and removal of styles for replaced elements.
- `apps/landing/tests/landing.spec.ts`: updated UI text assertions and regression coverage for approved changes; existing checks retained.
- `apps/landing/README.md`, `apps/landing/PRODUCT.md`: current presentation, preview and accessibility behavior.
- `docs/implementation/frontend/LANDING_REPORT.md`: pointer to this follow-up; original delivery evidence preserved.
- `docs/implementation/frontend/landing-coverage.csv`: LAND-001–LAND-004 / LP-11, LP-13, LP-40 traceability updated.
- `docs/implementation/frontend/LANDING_POLISH_REPORT.md`, `landing-polish-validation.json`: this delivery and evidence.
- `docs/implementation/status.json`: additive landing refinement record only; no original phase gate or acceptance advanced.

## Review captures

| Width | Before | After | Signup |
| ---: | --- | --- | --- |
| 1366 | [PNG](../../../.cache/landing/before-polish/landing-1366.png) | [PNG](../../../.cache/landing/screenshots/landing-1366.png) | [PNG](../../../.cache/landing/screenshots/signup-1366.png) |
| 1024 | [PNG](../../../.cache/landing/before-polish/landing-1024.png) | [PNG](../../../.cache/landing/screenshots/landing-1024.png) | [PNG](../../../.cache/landing/screenshots/signup-1024.png) |
| 390 | [PNG](../../../.cache/landing/before-polish/landing-390.png) | [PNG](../../../.cache/landing/screenshots/landing-390.png) | [PNG](../../../.cache/landing/screenshots/signup-390.png) |

Machine-readable evidence: [landing-polish-validation.json](landing-polish-validation.json). Local preview: http://127.0.0.1:3001. Captures/builds/test artifacts remain ignored generated files; they are not production data or source assets.

## Remaining inputs and boundaries

Actual plan names, prices, limits and approved plan distinctions remain unconfirmed. Real registration, authentication and subscription APIs remain deferred, as do public contact/legal inputs and deployment. No testimonials, customer counts, security certifications, free-trial claims or performance claims were added. The original application/backend and applied migrations were intentionally left alone.
