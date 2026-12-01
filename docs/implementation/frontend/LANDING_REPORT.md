# Standalone landing frontend — local delivery

Current connected-access follow-up: [CR-009 shared login, free signup and platform pricing](../phase-10/PUBLIC_ACCESS_REPORT.md), recorded 1 December 2026. This supersedes the historical disconnected account and provisional catalog boundaries below; earlier presentation evidence remains preserved.

Latest follow-up: [supplied reference and actual finance screenshots](LANDING_REFERENCE_REPORT.md), recorded 28 November 2026, following [finance, workflow, FAQ and closing sections](LANDING_CLOSING_REPORT.md), [navigation cleanup and visual feature overview](LANDING_FEATURES_REPORT.md), [hero with actual dashboard devices](LANDING_HERO_REPORT.md), [bolder visual refinement](LANDING_BOLDER_REPORT.md) and [user-approved critique refinement](LANDING_POLISH_REPORT.md). These reports supersede the original presentation details below; the original delivery evidence is retained.

Recorded 27 November 2026. Authority: [CR-008](../../changes/CR-008-landing-frontend.md), the user's one-page Next.js landing request and Pricing Table 1 reference. Status: frontend delivered locally for review; user acceptance pending. Backend integration, actual account creation, subscription billing and external deployment are not performed.

**11 original phases (0–10):** current project records describe phases 0–9 as delivered locally and Phase 10 LP-40 as locally complete, with hosting/operational release packages still deferred. This separate frontend milestone completes **zero additional original phases or release gates**. Historical counters, approvals and original integrated work-package states are preserved.

## Delivered

Built `apps/landing`, a separate Next.js/React/TypeScript application with its own package, config, styles, content, account adapter, assets and browser tests. It has no imports from `apps/web` or `apps/api`. It runs on **http://127.0.0.1:3001**; the existing dashboard keeps port 3000. Root `landing:dev`, `landing:typecheck`, `landing:test` and `landing:build` scripts provide shortcuts without replacing the existing scripts.

The page includes a sticky header/mobile menu, hero with an interactive illustrative portfolio preview, actual system feature descriptions, a cash-record illustration, workflow overview, pricing, FAQ accordion, landlord account calls to action and footer platform administrator entry. It reuses the existing logo and teal/orange brand. No customer logos, testimonials, customer numbers or business-performance claims were invented.

Pricing follows the first supplied reference: three cards, a dark featured middle card, feature lists, one action per card and a Monthly/Annually switch. Selecting a card carries the plan and billing preference into sign-up. Plan names are marked as draft and all amounts are null/Coming soon pending the requested actual prices. Annual amounts are independent fields; no savings, discounts, free trials or unapproved numerical limits are fabricated. All currently listed capabilities are descriptive, not new backend plan gates.

The sign-up form collects name, email, phone and plan preference. Sign-in and platform administrator dialogs include email/password. Native/client validation and error messages work; preview completion clears the form and explicitly states that no account/sign-in/payment occurred. There are no registration/login/billing requests, browser-storage writes, database changes or new API endpoints. Default actions are typed frontend stubs in `account-access.ts`. A future approved adapter can replace them without coupling the landing page to the existing dashboard. An optional public workspace URL can link to an existing login page; it is empty in the delivered review configuration.

## Verification

| Check | Result |
| --- | --- |
| Dependency/workspace registration | PASS; existing pinned packages reused, offline lockfile update, no new library versions |
| Frontend typecheck | PASS |
| Optimised production build | PASS; static export generated in `apps/landing/out/` |
| Browser suite | 5 passed |
| Layouts at 1366, 1024 and 390px | PASS; no page horizontal overflow, no content outside checked pricing/ledger/dialog card edges, controls at least 44px |
| Selected WCAG A/AA rules | Zero axe violations for each page viewport and sign-up dialog |
| Preview boundaries | Sign-up/sign-in/admin flows generated no outbound writes and left localStorage/sessionStorage empty |
| Backend / release gates | Not changed or claimed complete |

The tests cover internal anchors, keyboard sample tabs, FAQ expansion, annual preference/selected plan, required fields, invalid phone error/draft retention, explicit preview completion, disconnected landlord/admin sign-in, keyboard dialog focus/Escape and mobile menu focus restoration. The first screenshot wait was corrected to load the lazy footer image before awaiting decoding. The contrast audit identified the inactive billing toggle and muted footer copy; colours were darkened and the complete suite rerun successfully. No checks were relaxed to hide failures.

These are scoped automated accessibility checks, not a claim of full manual WCAG certification. The miniature portfolio is an explicitly illustrative visual; its sample amounts are not authoritative rental or billing data. Typecheck/build and the new landing suite apply to the new frontend; the existing backend regression suite was not rerun for this separate page.

## Review artifacts

| Width | Full page | Pricing | Sign-up |
| ---: | --- | --- | --- |
| 1366 | [PNG](../../../.cache/landing/screenshots/landing-1366.png) | [PNG](../../../.cache/landing/screenshots/pricing-1366.png) | [PNG](../../../.cache/landing/screenshots/signup-1366.png) |
| 1024 | [PNG](../../../.cache/landing/screenshots/landing-1024.png) | [PNG](../../../.cache/landing/screenshots/pricing-1024.png) | [PNG](../../../.cache/landing/screenshots/signup-1024.png) |
| 390 | [PNG](../../../.cache/landing/screenshots/landing-390.png) | [PNG](../../../.cache/landing/screenshots/pricing-390.png) | [PNG](../../../.cache/landing/screenshots/signup-390.png) |

Machine-readable results: [landing-validation.json](landing-validation.json). Integration/source guide: [apps/landing/README.md](../../../apps/landing/README.md). Source traceability: [landing-coverage.csv](landing-coverage.csv).

## Remaining inputs / later work

- Actual plan names, currency, monthly/annual prices, limits and any approved feature differences. Draft names and Coming soon pricing are used until supplied.
- Public contact/legal copy if desired; no email, legal terms or public deployment URL was invented.
- Later approved registration/account APIs, authentic sign-in/session handling and subscription/payment integration. The frontend does not bypass current provisioning or administrator authority.
- Publication/release settings, including changing preview no-index metadata, belong to the later deployment gate.

Original approved specifications/archives and the existing application/backend source are unchanged. Changed shared repository files are only workspace/package registration and delivery records. No secrets, credentials, identity documents, database files or generated caches are added to source control. Generated screenshots, builds and test outputs remain ignored. Stop for user review; do not start backend or deployment work from this frontend milestone.
