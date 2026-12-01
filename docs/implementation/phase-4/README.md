# Review Phase 4 locally

This is the connected application, backed by native PostgreSQL and real local authentication. All review accounts and files are fictional development fixtures. No Docker is required.

From the repository root:

    npm run db:local -- start
    npm run db:generate
    npm run db:migrate
    npm run build:api
    npm run dev:api

In a second terminal run npm run dev. Open http://127.0.0.1:3000/login and use Sign in. Explore frontend is the separate browser-local preview.

The native setup writes ignored API/database environment files and apps/api/.env.identity. Preserve the separate identity key: replacing it prevents decryption and duplicate-index matching for existing protected records. Never copy keys/passwords/raw invitation tokens into documentation. Production key custody and rotation are Phase 10 configuration/release work.

For repeatable synthetic review, run npm run test:tenants after the foundation seed exists in the isolated development database. Credentials remain in ignored .cache/phase4/fixtures.json: the top-level identity is the landlord; tenant holds the portal identity. Do not print or commit that file. The suite provisions its own independent landlord and leaves active review contexts. Use the existing guarded seed only on the intended empty development database.

In the landlord workspace, add a tenant, record a protected national ID/passport, attest the current revision and activate the profile. A principal can instead record an explicit exception and later revoke it. Scope optional staff grants through Team & access. A verifier-only member can record verification without reading identifiers or copies.

Invite the tenant using its current contact email. Local links are written beneath the configured ignored development inbox. The recipient accepts as the intended identity; an existing identity must sign in and consent. Contact email editing does not change a login. The actual portal allows contacts, preferred channel and language only.

Private identity-copy uploads use the tenant parent and identity sensitivity. Without a running scanner, actual local uploads remain quarantined and cannot be attached as clean or downloaded. Passing automated clean/infected cases use an explicit scanner double and do not prove live ClamAV acceptance.

## Checks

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
    python scripts/phase4/verify_delivery.py

The delivery verifier validates the recorded evidence and source hashes; it does not rerun services/browser suites. API suites serialize their synthetic fixtures using a development advisory lock. Run connected browser suites after API fixture changes have finished. The local login limiter is active; repeated manual/test sign-ins can require waiting for its window.

The checked restore uses a separate generated local database and copied objects beneath ignored .cache. The original database is not modified by the backup procedure. It checks the current available identity key; it is not independent key recovery.

11 phases total; 5 software phases delivered locally; 6 remain. Phase 5 has not started.
