# Configurable plan features and Starter trial — CR-010

Recorded 1 December 2026. Local implementation for user review, not stakeholder acceptance or production deployment. Authority: [CR-010](../../changes/CR-010-plan-features-trials.md), superseding CR-009's permanently free Starter constraint.

11 original phases (0–10). Phases 0–9 software deliveries are locally implemented; Phase 10 local LP-40 regression was previously passed. Phase 10 operational/release gates remain unfinished. This follow-up advances no original phase or release gate. Approved specifications, archives and migrations 0001–0024 are unchanged.

| Requirement / package | Delivered behavior |
| --- | --- |
| PLAN-001 / LP-11/13/40 | Platform administration → Billing & pricing selects included capabilities separately for Starter, Growth and Portfolio. Each included feature has editable public wording. Names, descriptions, prices, publication, CTA labels and Starter trial duration are persisted. Technical companion features are selected together; server validation rejects unsupported, duplicate or incomplete configurations. Initial draft memberships are migration data, not hardcoded plan membership in application components. |
| PLAN-002 / LP-08/13/40 | Account routes check the current stored plan in addition to existing authentication, account binding and permission checks. Disabled capabilities reject direct API requests. Existing staff sessions need team access; co-owners and tenants need their corresponding access capability. Previously issued file tickets and invitation acceptance recheck current access. Notification dispatch also checks eligibility. Navigation and combined finance/report workspaces respect configured capabilities; core receipt PDFs remain available under core financial features. |
| PLAN-003 / LP-08/13/40 | New signup starts Starter once, initially for one calendar month. Starts/end timestamps are stored per account. UTC calendar arithmetic preserves the time and clamps month-end dates appropriately. Changing the catalog affects new trial duration only, never existing trial dates. Signup retries cannot extend the trial. The public Starter button initially reads “Try free”; signup displays configured terms before submitting the same four-field shared form. |
| PLAN-004 / LP-11/13/40 | Landlord accounts → Manage plan shows current plan, state and end date. Current administrators activate one or twelve calendar months of a chosen plan with an explicit reason. Optimistic versioning, current authority/session locks, retry protection and immutable activation events preserve accountability. Activation grants access; it neither charges nor asserts that a payment happened. |

## Configuration and access policy

The catalog exposes 21 existing capability keys, covering core records, financial records, optional team/tenant access, reminders, reports, exports, joint ownership, co-owner access, accounting and audit. Code defines supported operations and their technical dependencies. Administrators choose which plan includes each operation and its public label; adding an entirely new application function still requires implementation.

Migration `0025_configurable_plan_features_trials` adds account-scoped subscriptions, immutable activation history and the configurable expiry policy. Prior public signup accounts receive a trial anchored to their original signup date. Existing administrator-provisioned accounts have no forced subscription and retain administrator-managed access until explicitly assigned. No identities, tenant records, financial records or support records are seeded/deleted by this change.

Starter's initial post-trial prices remain null and show “Price to be confirmed”; zero-cost forever pricing is rejected for Starter. Existing Growth/Portfolio prices and publication settings are preserved. A fresh database starts those plans unpublished; publishing a non-trial plan requires both prices. The current development catalog already publishes all three plans, and that existing choice was retained. All public signup links start Starter; other plan cards explain that an administrator activates ongoing access. No arbitrary subscription limits, discounts, taxes or prices are invented.

Expiry behavior is global administrator configuration: read-only, blocked workspace, or notice-only continued access. **Read-only is the announced default assumption, not a user-confirmed policy.** Account security, profile/settings, plan status and contacting support remain accessible after expiry. Read-only permits audited viewing/reveal/preview checks while blocking business mutations. Existing records and committed rental billing schedules are retained; contractual invoice obligations are not canceled by a platform plan change. Selected-rule UI checks do not imply every mutation button is hidden; the server remains authoritative and explains rejected operations.

Saved subscription snapshots retain dates, not a frozen feature list: current catalog feature edits apply to assigned accounts. The landlord navigation refreshes on window focus and every 30 seconds; a new API request uses current settings immediately. The public catalog refreshes on page load/window focus. Open inactive tabs need focus or reload to display published changes. No push transport is added.

The public catalog uses anonymous requests with credentials omitted, including on the shared signup page. Authenticated calls retain existing credentials, CSRF and session behavior. User-written public labels and descriptions remain escaped JSX text, including literal HTML-like strings.

## Endpoints

| Endpoint | Authority / behavior |
| --- | --- |
| GET/POST `/api/v1/platform/billing` | Current platform operator; version/idempotency on write. GET adds supported capability metadata; POST accepts editable catalog only. |
| GET `/api/v1/public/billing` | Published plans, capabilities, CTA/trial terms and expiry setting; anonymous, no identity/account data. |
| GET `/api/v1/accounts/:accountId/subscription` | Current authorized account context; plan state, dates and allowed features. |
| GET/POST `/api/v1/platform/accounts/:id/subscription` | Current platform operator; POST requires protected version, plan, access period, reason and Idempotency-Key. |

## Verification

See [machine-readable results](plan-features-validation.json). Tests use a disposable localhost database with real migrations and least-privilege runtime roles, removed in cleanup. Browser API calls are redirected to that isolated backend; configured test prices, labels and users never seed the normal development database.

- Dashboard/API typechecks and landing TypeScript passed; all three production builds passed.
- Existing 30 dashboard unit tests passed; API unit/protocol suite plus three plan contract/security tests: 23 passed.
- All eight landing browser tests passed, including layout bounds, 44px controls, keyboard interaction, both color preferences and selected WCAG A/AA axe checks at 1440/768/375px. One earlier cold run exceeded its existing timeout; a fresh full run passed without changing timeout/assertions.
- Real isolated integration covers strict signup and role injection, trial calendar arithmetic/month-end clamp, idempotency, account isolation, configured feature grants/removal, immutable trial dates, new duration for new signups, expiry modes, manual activation, stale versions, revoked operator retries, legacy provisioning, current staff sessions and abuse throttling.
- Browser journeys cover landing → shared signup → landlord dashboard; returning landlord sign-in; administrator feature label edit → public plan display; and per-account plan activation. Signup, expanded feature editor and activation drawer were checked at 1440/768/375px with no page overflow or selected-rule axe violations. Visual inspection confirms readable layouts; single-line inputs scroll their own text normally.
- The first browser run exposed credentials being included on the anonymous public catalog request. That implementation error was fixed; the complete flow then passed. No checks were weakened.
- A subsequent check caught low contrast during the new activation button's disabled-to-enabled background transition. The new editor omits that background transition; the final isolated browser run passed. Signup layout checks wait for the configured form and fonts to load before inspecting the usable screen.

## Review artifacts

Synthetic fixtures only. Local PNGs are intentionally ignored by Git.

| Width | Signup | Admin feature editor | Public pricing | Account activation |
| --- | --- | --- | --- | --- |
| 1440 | [PNG](../../../.cache/plan-trials/screenshots/signup-1440.png) | [PNG](../../../.cache/plan-trials/screenshots/billing-1440.png) | [PNG](../../../.cache/plan-trials/screenshots/pricing-1440.png) | [PNG](../../../.cache/plan-trials/screenshots/plan-access-1440.png) |
| 768 | [PNG](../../../.cache/plan-trials/screenshots/signup-768.png) | [PNG](../../../.cache/plan-trials/screenshots/billing-768.png) | [PNG](../../../.cache/plan-trials/screenshots/pricing-768.png) | [PNG](../../../.cache/plan-trials/screenshots/plan-access-768.png) |
| 375 | [PNG](../../../.cache/plan-trials/screenshots/signup-375.png) | [PNG](../../../.cache/plan-trials/screenshots/billing-375.png) | [PNG](../../../.cache/plan-trials/screenshots/pricing-375.png) | [PNG](../../../.cache/plan-trials/screenshots/plan-access-375.png) |

## Remaining boundaries

No online subscription collection, recurring charge, provider checkout, platform billing invoices, quotas, automated upgrade/downgrade payment flow, email ownership verification, or production deployment was introduced. Administrative activation is manual. A notification dispatch denied by the plan creates no provider attempt; automatic replay after later reactivation is not promised. Existing financial history, ownership/occupancy rules, private ID handling, applied migrations and release gates remain in place.

The new migration is pinned to LF in Git attributes to preserve its applied checksum on Windows checkouts. Earlier migrations already have mixed working-copy line endings and raw-byte checksum checks. Those historical files/checksums were intentionally left unchanged; cross-environment migration portability remains a separate release concern.

Current local URLs: landing http://127.0.0.1:3001; shared login http://127.0.0.1:3000/login; Starter trial http://127.0.0.1:3000/signup; API http://127.0.0.1:4000. Stop for user review; no next implementation phase started.
