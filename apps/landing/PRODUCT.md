# Product

<!-- impeccable:product-schema 1 -->

This record applies only to the standalone landing application in `apps/landing`. It does not replace the rental platform's approved specifications, account policies or delivery gates. Scope and purpose were confirmed by the user during Impeccable initialization on 27 November 2026.

## Platform

web

## Users

The primary audience is independent landlords who want to manage their own rental properties efficiently. The audience includes landlords improving on paper records, spreadsheets or another system; no single starting tool is assumed.

A landlord may operate alone, with joint owners, or with an optional accountant or assistant. The platform is one shared application serving separate landlord accounts, each with its own portfolio. It is not a property management agency serving unrelated owners.

The landing page offers landlord registration entry and landlord/platform administrator sign-in entry. It does not offer administrator registration. Tenant and staff access belong to the authenticated application, not additional public signup roles on this page.

## Product Purpose

Introduce a system that helps landlords manage their properties efficiently by keeping buildings, units, tenants, leases and rental records connected. Help prospective landlords understand its capabilities, review the plan presentation and begin the landlord account journey.

Success means visitors understand what the system does and can take the appropriate next step without mistaking a preview, sample portfolio or unconfirmed price for a working account or a commercial commitment.

## Positioning

The mechanism is a landlord workspace connecting building records, people, lease terms and rental finances, rather than leaving those records scattered across separate tools. The operating model supports independent ownership, including sole and joint ownership and optional delegated staff access.

Efficient property management is the user-confirmed purpose. No exclusive market advantage, measured time saving, customer adoption figure or comparative performance claim has been established.

## Operating Context

This is a separate, single-page Next.js/React/TypeScript frontend with its own source, styles and assets. It runs locally on port 3001; the existing authenticated application is in `apps/web`, separately from this landing app. Its own README documents development and static export commands.

Visitors can explore features, change the Monthly/Annually preference, choose a draft plan, read FAQs and open account forms without leaving the page. The user explicitly deferred the API connection and actual account access to later work.

The latest user correction removes the repeated availability sentence, navbar signup entry, hero assurances and capability strip. Public signup entry buttons remain **Create an account** in the hero, pricing and closing sections. The disconnected form submit remains **Preview sign-up** and the dialog describes its preview behavior. Draft pricing names have equal visual weight; shared system capabilities are described once rather than presented as plan differences. A clearly fictional rental example connects building, unit, tenant, lease, rent invoice, recorded cash payment and receipt. The hero uses actual desktop and mobile dashboard captures with development fixture data inside responsive, MIT-licensed device frames. The static screenshots replace the previous sample tabs. The later user correction removes the visible screenshot caption and colored hero background; provenance is documented internally. Larger devices and a closer desktop capture improve visibility. No customer data is shown.

The current account forms validate their inputs but are disconnected previews. Their actions neither create accounts nor authenticate users, save personal details, collect rent or charge subscriptions. Their completion messages must remain explicit about that boundary until a real approved API integration exists.

## Capabilities and Constraints

The current platform capabilities that may be described, subject to their actual implementation boundaries, include:

- Buildings and units, including building floors and parking capacity.
- Tenant details, lease records and documents.
- Rent invoices, manual cash recording, receipts and outstanding balances.
- Separate deposit records and building expenses.
- Sole or joint ownership, with ownership shares separate from access permissions.
- Optional accountant/assistant access and portfolio reports/exports.
- In-app support tickets and administrator replies; tenant access to their own permitted records.

Visible application terminology uses **Building/Buildings** for the physical assets. Do not undo that terminology change when describing the product.

The landing frontend must remain independent of the dashboard and backend source. Current form drafts and the optional workspace link are not authority to bypass the existing application's account isolation, principal/session checks or platform administrator grants. A frontend portal choice never grants administrator permission; a future backend must determine authority and prices itself.

Do not add or advertise maintenance workflows, automated rent collection/payouts or currency conversion as supported features. Public provisioning and subscription/payment processing are not enabled by the landing frontend. Backend integration and deployment remain separately authorized work.

### Open decisions

- Actual pricing plan names, currency, monthly/annual amounts, limits and any feature differences are unconfirmed. Starter/Growth/Portfolio are explicitly draft names; their amounts remain null. Do not infer a price catalog, discount, free trial or paid feature restriction from the visual reference.
- Public contact email and legal copy have not been supplied. Do not fabricate them.
- Actual registration, authentication and billing APIs and their public launch settings remain deferred.
- No public deployment URL, production availability guarantee or measured service-level claim is confirmed.

## Brand Commitments

The existing product name is **Rent Management System**. Preserve the supplied project logo; the landing app's local copy is `public/brand/logo.png`, copied unchanged from the repository's `img/Modern Rent Management Logo.png`.

The user supplied a pricing reference and explicitly chose its **Pricing Table 1** as the reference for the pricing presentation. That reference does not approve the example prices or unrelated template features. No rebrand was requested during initialization.

The subsequent user-requested bolder pass amplifies the existing identity through a solid deep-teal hero panel, overlapping dashboard devices, stronger headline hierarchy with the existing orange accent, a divider-based feature index and a deep-teal closing CTA. It retains the existing font family and palette, adds no animation and preserves the prior preview, pricing and accessibility refinements. This implementation remains subject to user review; it is not a new approved commercial offering or rebrand.

## Evidence on Hand

- The user's confirmed operating model and requirements: `../../docs/changes/CR-001-landlord-operating-model.md` and the approved package at `../../Documentation_v1.1/INDEX.md`.
- Later building/tenant and support behavior is recorded in CR-004 through CR-007 under `../../docs/changes/`; preserve those later corrections rather than obsolete agency or verification assumptions.
- The landing-specific authority and frontend/API boundary are recorded in `../../docs/changes/CR-008-landing-frontend.md`.
- Current implementation, content and account adapter are in `src/`; development/API handoff guidance is in `README.md`.
- Local delivery evidence is in `../../docs/implementation/frontend/LANDING_REPORT.md`. Portfolio examples, chart values and ledger amounts on the landing page are explicitly illustrative, not live records.

No confirmed testimonials, customer logos, customer counts, market research, case studies or commercial price catalog are available for this page. Do not turn fictional examples or repository placeholders into proof claims.

## Product Principles

1. Keep the independent landlord's job central: organise connected rental records and make the portfolio easier to understand.
2. Distinguish real capabilities, illustrative examples and future work clearly.
3. Keep the public account journey simple without exposing private tenant, identity or financial records.
4. Preserve account isolation and server-owned authority; a frontend convenience must not become an access shortcut.
5. Respect the current delivery boundary: frontend review is not backend integration, commercial approval or deployment acceptance.

## Accessibility & Inclusion

Preserve the established web requirements: responsive desktop/tablet/phone layouts, keyboard-operable navigation and dialogs, labelled inputs, clear validation and preview feedback, WCAG AA contrast, controls at least 44px high and support for reduced motion. Mobile access here is web access, not a native mobile application.

## Latest hero direction

The user requested removal of the audience eyebrow, the headline **Run every building, tenant and rent payment from one place.**, and **Create an account** as the primary action. The existing deep teal, pale mint and orange identity remains. The laptop and phone frame source and license are recorded in `THIRD_PARTY_NOTICES.md`; browser-only fixtures reproduce the actual dashboard screenshots without real account access or database writes. This presentation change does not enable public registration.

## Feature overview direction

The user supplied a transparent financial-management illustration and requested a new feature presentation outside the hero. The illustration is used unchanged alongside three native expandable topics: Buildings & people, Rent & finances, and Ownership & insights. All six existing capability descriptions remain. Following the spacing refinement, mobile order is the section header, artwork, then feature topics. The first topic starts expanded and presents the original building/tenant descriptions as bullets with a short introduction. The illustration is concept artwork and must not be treated as evidence of actual customers, financial results or additional supported upload/billing behavior.

## Closing-section refinement

The latest authorized presentation pass changes only finance, the connected-record workflow, FAQ, final CTA and footer. It adds an illustrative ledger summary, matching status chips, connected step badges, accessible FAQ animation and categorized footer navigation using existing handlers. The short closing line describes connected building, lease and cash-receipt records; it makes no setup-time or adoption claim. Hero, features, pricing, brand tokens, fonts, logo and backend boundaries remain. The existing light-only page is checked under both light and dark browser preferences; no separate dark theme is introduced.

## Supplied reference follow-up, 28 November 2026

The subsequent user direction covers presentation from finance through the footer, including pricing layout. It supersedes the preceding pass's pricing styling exclusion. Finance now uses the user's supplied actual quick-stat and cash-record screenshots instead of the code-native illustrative ledger. Original image files remain unchanged, with responsive display crops for the mobile statistic grid and a contained scrolling table. Three workflow cards, bordered FAQ rows, pricing cards, the CTA and grouped footer follow the supplied page reference. Hero and feature content/layout remain unchanged. Plan descriptions, prices, limits and recommendations are not inferred from the reference; existing provisional pricing content and account preview boundaries remain. This delivery is for local review, not a commercial catalog approval or phase acceptance.

## Connected access follow-up, 1 December 2026

CR-009 supersedes the earlier disconnected account and provisional catalog boundary. The landing page now reads published backend pricing and uses canonical dashboard login/signup pages. Free public signup creates a separate landlord account using existing session controls; administrator provisioning remains. Platform admins configure public prices, copy and publication. Starter remains free, while additional prices are informational until paid-plan activation is separately authorized. No public administrator signup or payment collection is introduced. See `../../docs/changes/CR-009-public-signup-billing.md` and `../../docs/implementation/phase-10/PUBLIC_ACCESS_REPORT.md`.

## Configurable features and finite trial — CR-010

The later user correction supersedes the permanently free Starter wording above. Starter now offers a one-calendar-month trial by default with a configurable “Try free” action. Administrators configure real feature membership and public feature labels per plan, post-trial prices, publication and expiry behavior. Public cards read those persisted values; account navigation and backend access follow the assigned plan in addition to existing permissions. New signup always starts the Starter trial. Administrators can activate another plan for an individual account without recording a payment or restarting a trial. Starter's initial post-trial prices remain unconfirmed; existing Growth/Portfolio prices and publication settings are preserved. Historical admin-provisioned accounts keep administrator-managed access until assigned. See `../../docs/changes/CR-010-plan-features-trials.md` and `../../docs/implementation/phase-10/PLAN_FEATURES_REPORT.md`. No automatic charge or production launch is implied.
