# Rent Management System landing app

A standalone, single-page Next.js frontend for the public website. Its source, styling and assets live entirely in this folder; it does not import the existing dashboard or backend. The repository workspace registration is a development convenience. The existing application remains in `apps/web`.

From the repository root:

```text
npm run landing:dev
npm run landing:typecheck
npm run landing:test
npm run landing:build
```

Open **http://127.0.0.1:3001**. The existing application keeps port 3000. You can also run `npm run dev` or `npm run build` directly from this directory. If this folder is extracted as a separate project, install its declared dependencies with `npm install` first.

`next build` creates a static export in `out/`. There is one authored page, `/`, with anchor sections and account dialogs; Next also emits its standard not-found and icon assets. No API server, database or remote image/font service is required to render this frontend. External hosting remains a later release step.

## Content and pricing

- `src/lib/site-content.ts`: plan names, independent monthly/annual prices, feature lists and FAQs.
- `src/components/landing-page.tsx`: page sections, billing preference, plan selection and navigation.
- `src/components/portfolio-preview.tsx`: actual dashboard screenshots in the licensed Devices.css laptop screen (display and bezel only, no base) and phone mockups, to the right of the hero copy, with the phone overlapping the screen's lower-right corner. The dashboard needs a 1100px layout for its sidebar, so legibility comes from a narrow copy column and a laptop sized from the wide device column. The laptop screen opens the full-size capture. Below 1100px the devices stack under the copy; on phones a large phone mockup overlaps the laptop so the mobile view stays readable.
- `src/components/contact-section.tsx`: contact section before the closing call to action. A disconnected preview form (name, email, topic, message); nothing is sent or saved. Existing landlords are pointed to the in-app Support page.
- `src/styles/landing-polish.css`: hero layout, contact, dark footer and shared consistency rules (one 1160px content width, one button radius, one heading scale, shared preview notice). Loaded last.
- `src/components/finance-preview.tsx`: the supplied system statistics and cash-record screenshots, with full-size image links and contained mobile table scrolling.
- `src/components/account-dialog.tsx`: landlord sign-up and landlord/platform administrator sign-in forms.
- `src/app/globals.css`: responsive styles using the existing brand colours.
- `public/brand/logo.png`: an unchanged copy of the existing project logo, so this app has no asset dependency on another app.

Prices are **not supplied or approved**. Starter/Growth/Portfolio are draft plan names, with amounts set to `null`. The page shows **Price not set** and explicitly states that plan differences are unconfirmed. It retains three pricing cards and Monthly/Annually preview preferences from the user's reference, with equal emphasis and one **Create an account** action per card. Existing system capabilities appear once, separate from draft plan choices; they are not approved plan inclusions. No discounts, free trials, feature restrictions or numerical limits have been invented. Set independently confirmed amounts and currency in the content file when supplied; do not derive annual prices or discounts without approval. Keep `pricing.draft` true until the catalog is confirmed.

Signup entries use **Create an account** consistently. The user removed the repeated availability sentence and the navbar signup button; registration remains a disconnected preview described inside the form. The form submission remains **Preview sign-up** and creates no account. Closing a dialog restores focus to its opener (or the mobile navigation toggle when its menu entry has been removed). Existing custom name/phone validation rules now identify and focus the invalid field, with associated error text. The rental workflow uses clearly labelled fictional records; cash payment means recording cash received, not online collection. The hero displays actual desktop and mobile dashboard screenshots with development fixture data. Screenshot provenance stays in this documentation; the visible dashboard caption was removed at the user's request. These static images replace the old interactive sample. Device frames adapt the MIT-licensed Devices.css models; attribution and the original license are in `THIRD_PARTY_NOTICES.md` and `public/licenses/devices-css-MIT.txt`.

## Later API handoff

The boundary is `src/lib/account-access.ts`. Both actions currently return `{kind: 'preview'}` and do not send requests, create accounts, authenticate, charge money or save personal details. The UI explicitly describes this state before and after submission. Form values exist only in the active form; successful previews clear them. Use fictional details while reviewing.

The registration draft contains full name, email, phone, selected plan ID and billing preference. Sign-in has email/password and the requested portal. The portal value is presentation context, **never an administrator permission**. A future backend must determine authority and validate plan prices itself. These preview types are not a new approved public API contract.

When backend integration is separately authorized, replace the preview actions and result type with the approved account APIs, implement their server validation and error mapping, and change success messaging only after the server confirms success. Preserve the existing application's session, account-isolation and administrator-grant boundaries. Public provisioning, subscription billing and payment processing have not been enabled in the existing backend by this frontend delivery.

Optionally set `NEXT_PUBLIC_WORKSPACE_URL` to an existing absolute HTTP(S) workspace login URL. The header Sign in and footer Platform admin entry then open that workspace instead of the disconnected dialog. This setting is a public link, not an API credential. Leave it empty for this standalone review; `.env.example` documents it. Never put private keys in `NEXT_PUBLIC_` values.

## Verification

The Playwright suite checks page/anchor navigation, actual dashboard image loading and responsive device sizes, native feature topic keyboard interaction, FAQ toggles, plan/cycle selection, native and client form validation, sign-in/admin previews, absence of outbound writes/browser storage, mobile menu/Escape behavior, three viewport layouts, 44px form/button controls and selected WCAG A/AA axe rules. Screenshots and machine-readable results are ignored files under the repository's `.cache/landing/`.

Production metadata has indexing disabled while pricing and registration are previews. Confirm prices, public contact/legal copy, actual account APIs and release settings before publishing. No testimonials, customer counts or live portfolio statistics are fabricated; all displayed portfolio amounts and records are explicitly illustrative.

## Dashboard screenshot provenance

`public/screenshots/dashboard-desktop.png` and `dashboard-phone.png` are captures of the existing connected dashboard, not recreated marketing UI. To reproduce them with the main app running locally on port 3000, run `node scripts/ui/capture-marketing-dashboard.mjs` from the repository root. The script intercepts all `/api/v1/` requests in an isolated browser context and supplies fictional fixtures. It does not authenticate a real user, forward intercepted requests, seed a database or modify the main application. The published landing app only uses the resulting local PNGs and does not import dashboard source or contact its API.

## Feature overview illustration

The user-supplied transparent image is included unchanged at `public/images/rental-management-overview.png`, alongside the expandable feature overview below the hero. It is decorative concept artwork, not an actual application screenshot, customer testimonial or promise of the upload/billing UI depicted in the image. The three native feature topics preserve all six existing capability descriptions and use standard keyboard interaction. No image generation, raster editing or new dependency was used.

The feature section uses matching two-column header/body grids, a 48px desktop gutter and equal 72px vertical padding. Below 768px it stacks header, image and topics with 48px section padding. The display frame caps the artwork at 400px (280px on mobile); an inline SVG viewport compensates for transparent source margins without modifying the PNG. Existing artwork colors, proportions and page typography are preserved.

## Finance, workflow and closing sections

`src/styles/closing-sections.css` scopes these refinements from finance through the footer, including pricing styling. The hero, features and original global stylesheet are unchanged. The latest user-supplied reference guides the compact screenshot panel, three connected-record cards, bordered FAQ items, closing CTA and grouped footer. Pricing content remains unchanged: all prices are null and plan differences remain unconfirmed. FAQ buttons retain their single-open handler and aria-expanded state, with animated grid rows and reduced-motion support. Footer account entries use the existing disconnected account handlers. The page keeps its original light-only color scheme under either browser preference. Current evidence is in `../../docs/implementation/frontend/LANDING_REFERENCE_REPORT.md`; the earlier reference research is preserved in `LANDING_CLOSING_REPORT.md` beside it.

The two finance PNGs in `public/screenshots/finance-*.png` are unchanged copies of the actual system screenshots supplied by the user on 28 November 2026, not invented marketing cards or fetched account data. The statistics sit above the cash-record table. On phones, SVG viewports display the four existing statistic cards in two columns without editing the image; the table scrolls inside its own keyboard-focusable panel. Each screenshot opens its original PNG in a new tab. Screenshot filters, export and pagination controls are part of the image, not live landing-page controls. Existing sample wording remains; no new customer or performance claims are added.
