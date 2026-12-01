# Local service setup and outstanding G1 checks

> Current instruction: no Docker on this laptop; hosting/server work is deferred until final release. Earlier local-stack commands below are historical and inactive. See [CR-003](../../changes/CR-003-software-before-hosting.md).

This is Phase 1 work under LP-06–LP-12. It provisions only a local development stack. It does not deploy externally, create customer accounts or close G1 without executed evidence. Phase 2 remains unstarted.

## Current machine

PostgreSQL is available and tested. Docker/Compose, Redis, S3 storage and ClamAV are not installed. The BullMQ npm package is also unavailable. Local service credentials, a localhost SMTP certificate and env overlays have been generated in ignored `.cache/phase1-services/`; native API/database env files were preserved. Do not paste those credentials into chat or commit them.

The current doctor result is `.cache/phase1-services/doctor.json`. The acceptance command returns nonzero and records **NOT_RUN_BLOCKED**, with zero real-service cases passed. It does not substitute protocol fixtures for provider acceptance.

## Run on a Docker and network-enabled machine

Keep the API and worker stopped during acceptance so they cannot compete for the development outbox. The native development PostgreSQL cluster and synthetic seed must be available.

```sh
npm run services:prepare
npm install --workspace @rental/api bullmq --save-exact
npm run services:lock
npm run services:up
npm run services:doctor
npm run build:api
npm run services:test
```

The package install must succeed and its exact version/lockfile must be reviewed and recorded before the worker gate can pass. It has not been performed successfully here. `services:lock` pulls the candidate versions from [images.json](../../../infra/dev/images.json), obtains actual registry digests and writes an ignored immutable image lock. A partial pull cannot replace an existing complete lock. Startup refuses floating or missing image locks. Candidate tags are technical selections backed by the linked upstream releases, not proof that these images were pulled or tested.

ClamAV may need time and enough memory to load/update its signatures; see the [official container guidance](https://docs.clamav.net/manual/Installing/Docker.html). The Compose file's actual parsing/pulls/containers remain unverified on this Docker-less machine. Prepared configuration and setup safety tests do not count as a live service pass.

After successful checks, run the API/worker with the generated service overlays:

```sh
npm run dev:api:services
npm run worker:api:services
```

Run them in separate terminals, then use the existing web app. Standard `dev:api` retains its original local-storage/development-mailbox configuration. The overlay adds only service settings; it does not carry migration credentials.

`npm run services:status` inspects this workspace's Compose project. `npm run services:stop` stops only that project and retains all data volumes. No command removes containers' data volumes or resets PostgreSQL.

## Service boundary

| Service | Host access | Behavior |
|---|---|---|
| Redis | 127.0.0.1:56379 | Random password, logical database 5, AOF persistence and noeviction |
| S3-compatible storage | 127.0.0.1:58333 | SeaweedFS local adapter target; explicit credentials/default deny; API identity limited to the development bucket |
| ClamAV | 127.0.0.1:53310 | Real INSTREAM scanning with persistent signature volume |
| SMTP capture | 127.0.0.1:51025 | Mailpit requires STARTTLS and authentication; custom localhost CA is explicitly trusted by the transport |
| Capture mailbox | 127.0.0.1:58025 | Synthetic development messages only; no forwarding configured |

The Compose project name is derived from the workspace path to avoid managing another project's containers. Data volumes are separate from the native PostgreSQL cluster. Files and emails are synthetic; the real-service harness refuses non-local endpoints and any database except the isolated `rental_dev`.

This local S3 choice implements the approved storage abstraction. It is not a production hosting choice or a new client requirement. See the upstream [SeaweedFS S3 configuration](https://github.com/seaweedfs/seaweedfs/wiki/S3-Configuration), [Mailpit SMTP](https://mailpit.axllent.org/docs/configuration/smtp/) and [BullMQ connection guidance](https://docs.bullmq.io/guide/connections).

## What the acceptance command will verify

The runnable harness in `apps/api/scripts/verify-services.cjs` uses real adapters with no service overrides. It checks dependency readiness, a real S3/ClamAV private-file flow, anonymous object denial, conditional writes, the harmless EICAR scanner test, authenticated TLS delivery to the local capture mailbox, and broker acknowledgement-loss/duplicate-consumer behavior against PostgreSQL. It records a pass only after each case actually succeeds. Synthetic file/event records remain for audit and restore review.

It does not prove Redis process-restart persistence, an external recipient's mailbox delivery, remote CI or staging. These remain distinct required G1 checks. A local capture email is not an email sent to a customer.

## Implemented reliability corrections

- Redis URL parsing retains database/credential settings and rejects unsupported schemes or ambiguous options. Producer calls fail within a configured bound; workers keep the required reconnect behavior.
- Queue readiness performs a current PING instead of relying solely on a past ready event. Queue initialization is shared across concurrent callers, and unavailable-service shutdown cleans up connections.
- All readiness probes run concurrently with bounded waits. Storage wire requests also have abort deadlines.
- Scanner framing accepts complete null-terminated replies without requiring EOF, rejects malformed success-like text, and fails closed on peer closure, excess data or timeout.
- SMTP certificate verification remains enabled. An explicit private CA/hostname can be configured for a private TLS service; no insecure TLS switch was introduced.

Executed checks are in [validation.json](validation.json). Remaining inputs and staging evidence are in [GATES.md](GATES.md).

**Phase count: 11 total (0–10); Phase 0 complete; 10 integrated phases remain, including open Phase 1.**
