# Phase 3 local review

Docker must not be installed or run on this laptop. Use the existing Node 24, Python, native PostgreSQL 18 binaries and installed dependencies. Hosting/live services remain final-phase work under CR-003.

## Run

From the project folder:

    npm run db:local -- start
    npm run db:migrate
    npm run db:generate
    npm run build:api
    npm run dev:api

In another terminal, run npm run dev. Open http://127.0.0.1:3000/login and choose Sign in. The separate frontend preview remains fictional. No live email, customer data or financial posting is implied.

The Phase 1 synthetic seed is already present. On a fresh isolated development database only, npm run db:seed prepares guarded fictional identities. Credentials stay in ignored .cache/phase1/fixtures.json. The Phase 3 API suite provisions an independent synthetic landlord through the actual invitation flow and writes its login to ignored .cache/phase3/fixtures.json. Do not copy credentials or invitation links into public documents.

## Review

1. Sign in as the synthetic Phase 3 landlord and select its landlord membership. The additional same-account tenant context is a disposable foundation security fixture, not a new tenant module.
2. Add a property with its address/country and configured currency/timezone.
3. Draft one operating-landlord share at 100%, or positive distinct joint shares totaling 100%. Save and explicitly activate the arrangement, then activate the property.
4. Add units with rent/deposit defaults. Duplicate names, wrong decimal precision and direct occupancy overrides fail.
5. Create a reservation with explicit local dates, expiry and reason. View/cancel it; vacancy reflects current commitments.
6. Add a future ownership draft and select the active earlier arrangement when activating its successor. The old shares remain unchanged and its interval ends at the successor date.
7. Grant optional staff property reading/management or separate ownership-activation authority through Team & access. A co-owner gets explicit property reading, with private files separately granted. Percentages create no membership.
8. Use owner/location/date/occupancy and archive filters. Archival requires a reason and retains history; live holds block it.

Business dates use the property timezone; the reservation expiry field displays the device's local time and sends an offset-aware instant. No default hold duration or SLA is invented.

## Checks

Run API suites sequentially against the isolated native database. Browser suites run sequentially with independently started API/web servers on this Windows laptop:

    npm run test:api
    npm run test:integration
    npm run test:accounts
    npm run test:properties
    npm test
    npm run typecheck
    npm run build:api
    npm run build
    npm run test:e2e:foundation
    npm run test:e2e
    npm run db:backup:verify
    python scripts/phase3/verify_delivery.py

The API suites coordinate shared synthetic fixtures with a test-only PostgreSQL advisory lock. Runtime roles, forced RLS, composite keys, aggregate triggers and interval exclusion are exercised separately from API validation. Adapter doubles and loopback protocol fixtures do not satisfy live-provider acceptance.

The local restore includes all six new domain tables and actual private-file checksums, in a separate database. It is not offsite/encrypted recovery or a staging drill.

[Report](REPORT.md) · [API contract](API_CONTRACT.md) · [Phase 4 handoff](HANDOFF.md) · [Deferred release checks](../release/deferred-checks.json).

11 phases total (0–10). The report/status record the current verified software count separately from deferred integrated operational gates.
