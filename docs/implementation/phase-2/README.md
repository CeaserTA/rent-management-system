# Phase 2 local development

The user authorized local software development, with Docker/hosting/live providers in the final phase. Docker must not be installed on this laptop. Read [CR-003](../../changes/CR-003-software-before-hosting.md).

## Start

With the existing Node 24, Python, native PostgreSQL 18 binaries and installed dependencies:

```sh
npm run db:local -- start
npm run db:migrate
npm run db:generate
npm run build:api
npm run db:seed
npm run dev:api
```

In another terminal, run npm run dev. Open http://127.0.0.1:3000/login and choose Sign in. The original fictional frontend preview remains separate.

The guarded synthetic seed creates a platform operator and two sample landlord contexts. Its credentials are in ignored .cache/phase1/fixtures.json. Phase 2 API tests also write a synthetic accepted-landlord login to ignored .cache/phase2/fixtures.json. No password or raw token belongs in tracked documentation.

The local database script creates a restricted rental_accounts role and ignored apps/api/.env.accounts file. The API loads this role separately from its ordinary database role; migration credentials remain separate. A connection-readiness wait handles PostgreSQL recovery/startup before provisioning roles.

## Review workflows

- Sign in as the synthetic platform operator and create a landlord account. It remains awaiting principal acceptance.
- Open the matching ignored local inbox file under .cache/phase2/invitations and visit its fragment-based invitation URL. No email was sent.
- A new recipient chooses a password. An existing recipient signs in with their current identity before accepting.
- Sign in as the landlord, choose the account, edit the profile, manage optional staff and maintain ownership-party profiles.
- Choose explicit permissions on invitation or membership editing. Revocation invalidates old scoped access on subsequent requests.
- Co-owner access requires a party profile and an actual property parent. Real property creation and percentage arrangements arrive in Phase 3. Phase 2 API tests use explicitly synthetic internal parent records to verify that boundary.

## Validate

```sh
npm run test:api
npm run test:integration
npm run test:accounts
npm test
npm run typecheck
npm run build:api
npm run build
npm run test:e2e:foundation
npm run test:e2e
npm run db:backup:verify
python scripts/phase2/verify_delivery.py
```

Run browser suites sequentially. Keep a separately started API/web server running when using the browser suites on this Windows machine; otherwise test-owned development-server teardown may stall. The connected suite allows cold development compilation; its assertions retain their normal bounds.

The API suites serialize shared synthetic fixture operations through a PostgreSQL advisory test lock. This is test-harness coordination, not application authorization. Provider doubles/protocol fixtures remain labelled; no provider/staging acceptance is inferred.

The local restore check now includes ownership parties, invitations/delivery metadata, provisioning keys, grants and account policies in addition to the original foundation tables and private objects. It remains a local snapshot test, not an offsite/key-recovery or staging drill.

[API contract](API_CONTRACT.md) · [Current report](REPORT.md) · [Deferred release checks](../release/deferred-checks.json).

**11 total software phases (0–10).** Phase completion and the remaining count are recorded in the current report/status; G1 operational checks remain unpassed until final release.
