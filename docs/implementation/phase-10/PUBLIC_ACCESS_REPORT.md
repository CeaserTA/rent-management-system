# CR-009 — Public landlord access and pricing

Recorded 1 December 2026. Authority: [CR-009](../../changes/CR-009-public-signup-billing.md), the user's explicit request for real free landlord signup, shared dashboard login and platform-admin pricing published on the landing page. Local implementation complete for review; user acceptance pending.

**11 original phases (0–10):** existing records describe phases 0–9 delivered locally and Phase 10 LP-40 locally complete; hosting, operational providers and release gates remain deferred. This follow-up advances zero original phases or release gates. Approved specifications and migrations 0001–0023 are unchanged.

## Delivered

| Requirement | Implementation and verification |
| --- | --- |
| PUB-001 / LP-11/13/40 | All landing Sign in and Platform admin links open the existing dashboard `/login`. Get started free links open `/signup` in that same application. There is no second active login dialog or second session implementation. Existing landlord and administrator sign-in behavior is reused. |
| PUB-002 / LP-08/13/40 | Signup accepts only name, email, phone and password. It validates and normalizes input, hashes passwords with the existing salted scrypt helper, creates a private active account/landlord membership/ownership party/policies atomically, and authenticates through existing login/session code. Public input cannot assign roles, permissions, account IDs or a paid plan. Current email identities, including invitations, are never overwritten or auto-linked. |
| PUB-003 / LP-11/13/40 | Platform sidebar Billing & pricing edits plan name, description, UGX/USD currency, monthly and annual prices, up to ten feature lines and publication. Current administrator/session checks, a narrow database authority lock, optimistic versions, idempotency and identity audit events protect writes. Only published plans reach the public catalog. Price precision follows configured currency minor units. |
| PUB-004 / LP-13/40 | Starter remains published at zero monthly/annual cost. Growth and Portfolio initially have no prices and remain unpublished. Public account creation always starts free. Existing administrator provisioning still creates draft accounts and principal invitations. No subscription charge, checkout or paid-plan activation is introduced. |

The landing page still supports a static build. It reads `GET /api/v1/public/billing` anonymously with credentials omitted and no caching, refreshing when a tab regains focus. That GET alone enables anonymous cross-origin reading. Existing credentialed API writes still require the configured dashboard `WEB_ORIGIN`; the separate landing origin cannot submit signup requests directly. API failures show an honest pricing-unavailable state with a link to the signup page.

The signup page reuses the existing branded authentication shell and shared form controls. It creates the account and opens its connected landlord dashboard. Name supplies initial portfolio and ownership-party names; phone is saved on the private landlord ownership-party profile. Initial defaults are UGX / Africa/Nairobi / en-UG and remain editable in existing account settings. Passwords and tokens are not stored in landing-page storage. HttpOnly/SameSite cookies, memory-only access tokens, refresh CSRF, session revocation and account isolation remain in place.

## Data and endpoints

New applied migration: `0024_public_signup_pricing`. It adds an immutable retry ledger, a versioned platform pricing singleton initialized with a free Starter plan, and a narrowly granted authority-lock helper. Only runtime `rental_accounts` receives the required catalog/retry permissions; it receives no operator-grant UPDATE authority. No prior applied migration is edited. No real account, tenant, financial or support record is seeded or removed.

| Endpoint | Access | Behavior |
| --- | --- | --- |
| `POST /api/v1/auth/signup` | Public, dashboard origin; Idempotency-Key required | Strict four-field registration; normal authenticated session on success (201). |
| `GET /api/v1/public/billing` | Anonymous read | Version, currency and published plans; no account or identity data. |
| `GET /api/v1/platform/billing` | Current platform administrator | Complete editable catalog, including unpublished plans. |
| `POST /api/v1/platform/billing` | Current platform administrator; version and Idempotency-Key | Validate, save, publish and audit the new catalog version. |

Signup rate limiting uses the existing durable limits: five identity attempts and sixty IP attempts per five-minute window for that operation. Retry fingerprints use server-keyed HMAC, not plaintext passwords or an unkeyed password fingerprint. Conflicting retries fail; successful retries cannot duplicate an account. Pricing retries cannot bypass revoked authority.

## Verification

- `npm.cmd run check:all`: dashboard/API typechecks, 30 dashboard unit tests and 20 API unit/protocol tests passed.
- Dashboard production build, API build and landing static production build passed. Landing TypeScript also passed independently.
- Landing browser suite: all 8 tests passed, including canonical auth links, published monthly/annual values, catalog failure state, existing feature/FAQ/navigation behavior, screenshots and layout bounds at 1440/768/375px, both color preferences and selected axe rules.
- `PUBLIC_ACCESS_BROWSER=1` with `npm run test:public-access`: the dedicated integration/browser test passed against a disposable localhost database, using actual migrations and least-privilege roles. The database is removed in cleanup. All browser API requests are redirected into that isolated backend; normal development account data is not used as fixtures.
- Dedicated checks cover atomic signup, password hashing and private phone persistence; retry/different-input/duplicate protections; role/account injection, invalid fields and wrong-origin rejection; cross-account denial; existing login and CSRF refresh; anonymous/private catalog separation; admin edits, version conflicts and retries; zero-cost Starter enforcement; currency precision; revoked administrator rejection; retained manual provisioning; and abuse throttling.
- Browser journeys cover landing → shared login → signup → connected landlord dashboard, returning through landing → signing in as that landlord, and administrator → pricing edit → published landing values. Synthetic HTML-like plan text remains literal plain text.
- Signup and admin pricing were checked visually and with selected WCAG A/AA axe rules at 1440/768/375px; no page horizontal overflow or selected-rule violations. The landing layout suite additionally checks content stays inside cards and controls are at least 44px high. These are scoped tests, not exhaustive accessibility certification.

An early test exposed a runtime permission issue for directly locking operator-grant rows. The final implementation uses the narrow definer helper instead of broadening the accounts role's authority. A tablet test exposed long currency values exceeding a card edge; price sizing/wrapping was corrected. A subsequent real navigation test exposed the shared form's pre-hydration native GET fallback. Shared forms now use POST and keep controls disabled until hydration, preventing an early credential submission into a URL. A JavaScript-disabled browser verifies the fallback method and disabled sign-in action; the full hydrated login/signup flows pass. An initial cold browser run exceeded its existing timeout; the final suite passed without loosening assertions or increasing its timeout.

## Review artifacts

Generated evidence stays ignored under `.cache/public-access/`: `results.json`, signup/admin/pricing screenshots, and the landing layout results. Tracked machine-readable evidence is [public-access-validation.json](public-access-validation.json).

| Width | Signup | Admin pricing | Published fixture pricing |
| ---: | --- | --- | --- |
| 1440 | [PNG](../../../.cache/public-access/screenshots/signup-1440.png) | [PNG](../../../.cache/public-access/screenshots/billing-1440.png) | [PNG](../../../.cache/public-access/screenshots/pricing-1440.png) |
| 768 | [PNG](../../../.cache/public-access/screenshots/signup-768.png) | [PNG](../../../.cache/public-access/screenshots/billing-768.png) | [PNG](../../../.cache/public-access/screenshots/pricing-768.png) |
| 375 | [PNG](../../../.cache/public-access/screenshots/signup-375.png) | [PNG](../../../.cache/public-access/screenshots/billing-375.png) | [PNG](../../../.cache/public-access/screenshots/pricing-375.png) |

Plan amounts/names in test captures are synthetic and were removed with the disposable test database. The live development catalog starts with free Starter only. Capture-only styles hide fixed navigation/skip-link overlays where needed; actual page functionality is unchanged.

## Boundaries and follow-up

This package provides free public account creation and editable published pricing. Additional published plans are clearly informational until paid subscription activation is separately implemented; all Get started free links use Starter. No payment gateway, automatic subscription charges, plan entitlements, tax/discount rules, invoices for platform subscriptions, external deployment or operational release acceptance is fabricated.

Email is a login identifier; verification/email delivery is not newly implemented or claimed. Existing identities cannot be claimed by signup, and invitations/recovery keep their existing flow. Email ownership verification remains a separate follow-up before any feature relies on it as proof. Authentication guidance was consulted from the primary [OWASP Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html); this delivery does not claim complete standards certification.

Set `NEXT_PUBLIC_WORKSPACE_URL` and `NEXT_PUBLIC_API_BASE_URL` in the landing build environment and `NEXT_PUBLIC_LANDING_URL` in the dashboard environment when hosting. API `WEB_ORIGIN` remains the canonical dashboard origin. Production TLS, cookie/provider configuration and previously deferred release checks still apply. Legacy disconnected preview modules are retained as unused source history; no landing route or handler renders or calls them.

Local review: landing http://127.0.0.1:3001, shared login http://127.0.0.1:3000/login, free signup http://127.0.0.1:3000/signup. Stop for user review; no next implementation phase started.
