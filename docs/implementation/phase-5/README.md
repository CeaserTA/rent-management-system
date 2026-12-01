# Review Phase 5 locally

Use the connected application backed by native PostgreSQL. Docker is not needed.

    npm run db:local -- start
    npm run db:generate
    npm run db:migrate
    npm run build:api
    npm run dev:api

Run npm run dev in a second terminal and open http://127.0.0.1:3000/login. Sign in is connected; Explore frontend is the separate fictional browser-local preview.

All local accounts and documents are synthetic. The isolated development seed already exists. On a fresh intended empty development database only, use the guarded npm run db:seed. The Phase 5 suite provisions independent synthetic accounts and leaves review identities in ignored .cache/phase5/fixtures.json; tenant contains the own-portal identity. Never copy passwords/keys/tokens into source or documentation. Preserve the separate ignored apps/api/.env.identity key.

## Review workflow

1. Sign in as the Phase 5 synthetic landlord and select its account. Review properties, units and verified tenants.
2. Create a lease draft for an eligible tenant and unit. Choose the billing/due/grace/fee/proration/advance settings explicitly. Dates are in the property calendar; the end is exclusive.
3. Review the schedule and expected deposit. Activate with a reason and confirmation; an optional matching tenant/unit reservation can be selected for conversion.
4. Review occupied-unit projection and immutable terms history. Append a future canonical-boundary amendment or create an adjacent linked renewal. Original terms remain preserved.
5. Upload a fictional lease document. Without ClamAV it remains quarantined; the outage is shown and the file remains visible for a later scan retry. Only a clean file can be attached/shared.
6. Sign in as the synthetic tenant. Only their committed leases, effective/historical terms and attached clean documents are visible.
7. Record operational move-out evidence. Financial review remains blocked; no lease closure, deposit refund, debt waiver or false vacancy is allowed.

The synthetic API suite uses an explicit scanner double for clean/infected cases; browser-native scanning has no live provider. Local invitation links are not sent emails.

## Checks

    npm run test:leases
    npm run test:tenants
    npm run test:properties
    npm run test:accounts
    npm run test:integration
    npm run test:api
    npm test
    npm run test:e2e:foundation
    npm run test:e2e
    npm run typecheck
    npm run typecheck:api
    npm run db:backup:verify
    python scripts/phase5/verify_delivery.py

The delivery verifier checks recorded evidence/source integrity and writes traceability overlays; it does not rerun application/provider checks. Run API fixture suites before connected browser suites. Native sign-in rate limiting remains enabled; repeated review can require waiting for its window.

Local restore uses a separate generated database and copied private objects beneath ignored .cache. Available-key decryption is checked separately from independent key recovery, which remains a release gate.

11 original phases total. After Phase 5 software verification, 6 are delivered locally and 5 remain. Stop before Phase 6.
