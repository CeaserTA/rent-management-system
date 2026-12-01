# Rent Management System landing app

The standalone Next.js public website lives in `apps/landing`; the dashboard application and its canonical login/signup pages live in `apps/web`. The landing page reads the public pricing API and sends visitors to those shared account pages. It never collects passwords or maintains a second authentication session.

## Run locally

From the repository root, with the local PostgreSQL/API configuration already present:

```text
npm run db:local -- start
npm run db:migrate
npm run build:api
npm run dev:api
npm run dev
npm run landing:dev
```

Landing: http://127.0.0.1:3001. Shared login: http://127.0.0.1:3000/login. Free signup: http://127.0.0.1:3000/signup. API: http://127.0.0.1:4000.

`next build` still creates a static landing export in `out/`. Pricing loads at runtime from the API with credentials omitted and cache disabled, and refreshes when the tab regains focus. Only published plans are exposed; an API outage displays an explicit error rather than invented prices.

## Shared account entry

All landing Sign in and Platform admin links use the existing dashboard login. Get started free opens its signup page. That page collects name, email, phone and a password of at least 12 characters, creates an isolated active landlord workspace, then authenticates through the existing session machinery. Access tokens remain in dashboard memory; refresh cookies retain existing HttpOnly, SameSite and CSRF behavior. No credentials are stored by the landing app.

Public signup never overwrites or attaches an existing email identity. Existing/invited users use login, recovery or their invitation. An email login identifier is not a claim of verified email ownership. Admin provisioning remains available.

## Billing and pricing

Platform administrators open Billing & pricing in their sidebar. They can edit plan names, descriptions, currency (currently UGX/USD), monthly and annual prices, feature text and publication. Starter remains published at zero cost; the two additional plans start unpublished with no prices. Both period prices must be supplied before publishing. Writes enforce current platform authority, optimistic version checks and idempotency.

The public landing page obtains these values from `GET /api/v1/public/billing`. Every Get started free action starts on the free Starter plan. Additional published prices describe future plans; paid-plan activation, subscription charging and payment collection are not implemented. No prices, limits, discounts or feature gates are invented.

## Configuration

Copy `.env.example` only when overriding local defaults. Set public URLs before a hosted build:

- `NEXT_PUBLIC_WORKSPACE_URL`: canonical dashboard origin; its `/login` and `/signup` routes are used.
- `NEXT_PUBLIC_API_BASE_URL`: backend origin for the read-only catalog.

The dashboard's `NEXT_PUBLIC_LANDING_URL` configures its Back to the website link. API `WEB_ORIGIN` remains the dashboard origin. The public pricing GET alone allows anonymous cross-origin reading; credentialed auth writes remain restricted to `WEB_ORIGIN`. Hosting requires the existing HTTPS/cookie/provider release settings; no deployment is performed here.

## Verification and provenance

```text
npm run landing:typecheck
npm run landing:test
npm run landing:build
npm run test:public-access
```

The dedicated public-access integration test creates and drops a disposable localhost database, applies the actual migrations and verifies authorization, isolated signup, existing login/refresh, published pricing, retries and retained provisioning. Set `PUBLIC_ACCESS_BROWSER=1` to include the browser journey against the running frontends; all browser API requests are redirected to that isolated test backend, never the development database. The landing suite uses browser-only catalog fixtures for deterministic layout/error checks.

The logo, supplied feature artwork, actual dashboard and finance screenshots, and Devices.css frames are unchanged. Sources and licensing remain in `THIRD_PARTY_NOTICES.md`. Generated test artifacts stay ignored under `.cache/`.

Current authority and evidence: `../../docs/changes/CR-009-public-signup-billing.md` and `../../docs/implementation/phase-10/PUBLIC_ACCESS_REPORT.md`. Earlier landing reports preserve historical presentation and disconnected-preview decisions; CR-009 supersedes those account and catalog boundaries. This follow-up advances no original phase acceptance or deferred deployment gate.
