# Phase 1 backend foundation

> Current instruction: no Docker on this laptop; hosting/server work is deferred until final release. Earlier local-stack commands below are historical and inactive. See [CR-003](../../changes/CR-003-software-before-hosting.md).

Current delivery: local foundation implemented; G1 is incomplete until the service and staging checks in [GATES.md](GATES.md) pass. Scope is LP-06–LP-12. Phase 2 has not started. There are **11 original phases (0–10): 1 complete, 10 open**, including this phase.

The approved source package remains [Documentation_v1.1](../../../Documentation_v1.1/INDEX.md). This directory records implementation choices and executed evidence; it does not amend source approvals.

## Run in this workspace

Requirements: Node 24, Python 3, PostgreSQL 18 binaries. The current machine has these and installed npm dependencies. A clean registry install remains an open check.

From the project root:

```sh
npm run db:local -- start
npm run db:generate
npm run db:migrate
npm run db:seed
npm run build:api
npm run dev:api
```

In another terminal:

```sh
npm run dev
```

Open http://127.0.0.1:3000/login and choose **Sign in**. Synthetic development credentials are in the ignored local file `.cache/phase1/fixtures.json`. Do not copy that file into documentation or version control. The seed is restricted to the isolated development database and creates no customer data. **Explore frontend** opens the existing fictional rental screens separately.

The authenticated shell is http://127.0.0.1:3000/connected. API liveness is http://127.0.0.1:4000/api/v1/health/live and development Swagger is http://127.0.0.1:4000/api/docs. Readiness returns 503 while required dependencies are missing.

The isolated PostgreSQL cluster uses loopback port **55437**, database `rental_dev`. It does not connect to another project's database. `POSTGRES_BIN` can override the local binary directory. Use `npm run db:local -- status` or `-- stop` to manage this cluster. Keep it running while the API is running.

## Verify

```sh
npm run check:all
npm run build:api
npm run build
npm run test:integration
npm run test:e2e
npm run test:e2e:foundation
npm run db:backup:verify
python scripts/phase1/verify_delivery.py
```

Generate the Prisma client before compiling a clean checkout. Run the browser suites **sequentially**. The foundation suite uses real API/PostgreSQL services and a distinct artifact directory. The preview suite uses local sample workflows; its recovery form check explicitly stubs the API. Neither proves later rental business APIs.

Run backup verification with the development API/worker stopped and no concurrent test writes. It uses native `pg_dump`/`pg_restore`, a separate temporary restore database and a copy of private objects. It leaves its ignored recovery bundle for inspection. This is local restore evidence, not an encrypted offsite or staging recovery drill.

## Configuration boundaries

`scripts/services/local-postgres.py start` creates random ignored local secrets and env files only if absent. API `apps/api/.env` contains the API database role, not migration or worker credentials. Migration and worker commands load separate env files. Examples contain placeholders only. No real provider account, email recipient, tenant document or deployment has been created.

Local file storage and a local recovery spool are development adapters. Production configuration refuses these adapters, insecure cookies and a non-HTTPS web origin. SMTP TLS and private S3 adapters are implemented, but live service acceptance is pending. Files remain quarantined when the scanner is unavailable.

The worker command is `npm run worker:api`. It requires the missing BullMQ runtime package plus Redis; it currently fails rather than silently simulating a queue. A network-enabled environment must select/install a compatible exact BullMQ version, update the lockfile, and execute broker/worker failure tests before G1 closes.

See [API contract](API_CONTRACT.md), [technical decisions](TECHNICAL_DECISIONS.md), [gate checklist](GATES.md), [report](REPORT.md) and [validation](validation.json).

## Service continuation

A portable local service bundle and acceptance runner are now prepared. Start with npm run services:prepare and npm run services:doctor; see [LIVE_SERVICES.md](LIVE_SERVICES.md). Docker, real image resolution and the BullMQ package remain unavailable here. Current checks include loopback protocol fixtures, which do not establish live-provider or staging acceptance. Backend unit/adapter tests now require OpenSSL (Git for Windows includes it on this machine; CI uses Ubuntu OpenSSL).
