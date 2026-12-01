# Phase 8 — SMS notifications and reliable automation

Status: **local software complete for user review**. The user authorized Phase 8; work packages LP-34 and LP-35 are delivered locally. Phase 8 acceptance remains pending and Phase 9 has not started.

**11 phases total (0–10): 9 software phases delivered locally (0–8); 2 remain (9–10).** Integrated live operational gates G1–G7 remain unpassed and deferred to the final release phase.

| Package | Delivered local behavior |
| --- | --- |
| LP-34 | Provider-independent SMS configuration, account-isolated settings, sender ID support, test phone allowlist filtering, and pluggable generic drivers via extensible `SmsProviderRegistry` (`MockSmsProvider`, `GenericHttpSmsProvider`, `DisabledSmsProvider`). Decoupled `SmsProvider` interface allows registering any future SMS transport (e.g., Africa's Talking, Twilio, AWS SNS) dynamically without touching or rewriting any notification logic, schedules, or services. Strictly no vendor-specific SDK logic in application domain. |
| LP-35 | Automated scheduled payment reminder evaluation (upcoming, due today, grace period, overdue notices). Enforces dynamic balance recheck (FRS 6.14, NOT-012) against `invoice_balance_projection` to suppress stale debt notices if settled prior to dispatch. Deduplication via unique `(account_id, schedule_key)` constraint. Automatic payment receipt notification dispatch on cash payment recording. Comprehensive retry mechanism preserving attempt history, and provider delivery status webhook callback tracking. |

## Platform Administrator Provisioned Account

To test application workflows and platform landlord provisioning, an administrator account has been provisioned:
- **Login Email:** `admin@rental.local`
- **Password:** `AdminPassword123!`
- **User ID:** `975f1b94-6050-46c5-bca1-35684a1d5157`
- **Active Platform Grants:** `accounts.provision` (in `platform_operator_grants` table)

*(Pre-existing synthetic operator also available in `.cache/phase1/fixtures.json`: `operator@example.test` / `8GyXZ0glJNejfUHgONKxD5xj3RBSaME9`)*

## Key Architectural & Implementation Highlights

1. **Pluggable & Decoupled SMS Provider Architecture (LP-34):**
   - Implemented `SmsProvider` interface (`apps/api/src/sms-provider.ts`):
     ```typescript
     export interface SmsProvider {
       readonly name: string;
       send(req: SendSmsRequest): Promise<SendSmsResponse>;
       parseDeliveryWebhook?(payload: unknown): DeliveryStatusWebhook | null;
     }
     ```
   - Implemented `SmsProviderRegistry`: holds registered provider instances (`mock`, `generic_http`, `disabled`, and any runtime custom provider).
   - Changing or swapping SMS providers (e.g. adding Africa's Talking, Twilio, or another SMS gateway in the future) requires **only** creating an implementation of `SmsProvider` and registering it via `registry.register(new MyProvider())`. Zero notification functionality, reminder schedules, dynamic balance rechecks, receipt triggers, or deduplication logic needs to be rewritten or modified.
   - Built-in drivers:
     - `MockSmsProvider`: Default development/test driver requiring zero API keys. Enforces account `test_allowlist`; numbers outside allowlist fail with error code `NOT_IN_TEST_ALLOWLIST` and log attempt history without crashing.
     - `GenericHttpSmsProvider`: Standard webhook/REST adapter accepting configurable `apiEndpoint` and header `apiKey`, dispatching payload `{ to, from, message, reference }` without vendor-specific SDK dependencies.
     - `DisabledSmsProvider`: Safe fallback for accounts with SMS notifications disabled.
2. **Dynamic Balance Recheck (LP-35, NOT-012, FRS 6.14):**
   - Directly before dispatching any payment reminder notice (upcoming, due, grace, overdue), `dispatchNotificationTx` queries `invoice_balance_projection`.
   - If `balance <= 0` or `unpaid_rent <= 0`, status is immediately set to `suppressed` with `suppress_reason = 'already_paid_or_settled'`. This guarantees tenants never receive reminders for paid-off or settled debt.
3. **Deterministic Deduplication (LP-35, NOT-012):**
   - Deduplication is guaranteed at database schema level by `UNIQUE(account_id, schedule_key)` on `notifications`.
   - Schedule key follows standard format `inv:{invoice_id}:{event_type}:{date}`.
   - Re-running reminder evaluation on the same date safely returns `generated: 0` without duplicating messages or attempts.
4. **Automatic Payment Receipts (LP-35, NOT-009):**
   - Cash payment recording in `PaymentsService.recordCashPayment` automatically generates and dispatches a `payment_receipt` notification including exact payment amount and unique receipt number.
5. **Retry Framework & Attempt History (LP-35, NOT-011, NOT-013):**
   - Failed notifications maintain an append-only sequence in `notification_attempts`.
   - Authorized landlords and staff can retry failed notifications via `POST /accounts/:accountId/notifications/:id/retry`. Attempt numbers increment sequentially (`attempt_number: 1, 2, ...`).
6. **Delivery Callback Webhook (LP-34, LP-35, NOT-011):**
   - Provider webhooks at `POST /accounts/:accountId/notifications/sms/callback` update the matching attempt record and parent notification state to `delivered` with timestamps.
7. **Cross-Account and Role Isolation (LP-34, LP-35, ACC-002, AUTH-004, AUTH-007):**
   - All notification routes are mounted under `/accounts/:accountId/notifications/` with framework Guard validation.
   - Row-level security (`account_scope`) is active on `sms_configs`, `notifications`, and `notification_attempts`.
   - Tenant portal access is restricted strictly to notifications where `tenant_id` matches the caller's linked tenant profile.

## Validation Completed Locally

- **186 automated backend integration tests passed (0 failures):**
  - `apps/api/tests/notifications.cjs`: 11 passed (LP-34, LP-35, pluggable provider abstraction, allowlists, dynamic balance recheck, deduplication, payment receipt notice, retries, callbacks, tenant isolation, zero-rewrite custom provider registration).
  - `apps/api/tests/payments.cjs`: 10 passed (LP-28 through LP-33 core financial operations, R-02/R-05/R-07, receipt SMS integration).
  - `apps/api/tests/billing-calculator.cjs`: 13 passed (five-cycle exact arithmetic unit tests).
  - `apps/api/tests/billing.cjs`: 32 passed (invoice posting, catch-up, late fees, adjustments, staff requests).
  - `apps/api/tests/leases.cjs`: 30 passed (lease lifecycle, terms versions, renewals, occupancy protection).
  - `apps/api/tests/tenants.cjs`: 27 passed (tenant profiles, encrypted identity, portal invitations).
  - `apps/api/tests/properties.cjs`: 21 passed (properties, units, sole/joint ownership arrangements).
  - `apps/api/tests/accounts.cjs`: 18 passed (landlord accounts, staff invitations, ownership parties).
  - `apps/api/tests/integration.cjs`: 24 passed (foundation authentication, session revocation, outbox, private files).
- **Backend & Frontend compilation verified:**
  - `npm --prefix apps/api run typecheck` passed (0 errors).
  - `npm --prefix apps/api run build` passed (0 errors).
  - `npm --prefix apps/web run build` passed (Next.js 16 optimized production build passed).
- **Database Backup & Snapshot Verification:**
  - `npm --prefix apps/api run db:backup:verify` passed (exit code 0).
  - Verified **56 tables** (including Phase 8 tables: `sms_configs`, `notifications`, `notification_attempts`).
  - Verified **81 clean private files** and **73 encrypted identity rows**.
- **14 applied database migrations (0001–0014)** with forced row-level security on all domain tables.

## Limitations & Operational Scope

- **No live third-party SMS credentials:** No live SMS gateway accounts are configured or needed. Development and testing use `mock` and generic HTTP webhook drivers with allowlist enforcement.
- **Strictly Vendor-Independent:** No vendor SDKs (Twilio, Africa's Talking) are present in the codebase.
- **Docker & Hosting Gates:** Docker remains off this laptop (CR-003). Live hosting, SMTP, Redis, S3, ClamAV, remote CI/CD, and staging environments remain deferred to Phase 10 under CR-003 and R-09.

See [validation.json](validation.json), [API_CONTRACT.md](API_CONTRACT.md), [requirements-coverage.csv](requirements-coverage.csv), [work-packages.csv](work-packages.csv), and [HANDOFF.md](HANDOFF.md).

Stop here for user review. [Phase 9 handoff](HANDOFF.md) records accounting and reporting scope without starting it.
