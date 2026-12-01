# Implemented Phase 1 API contract

Base: `http://127.0.0.1:4000/api/v1` in development. Generated route documentation is available at `/api/docs` and `/api/openapi.json` outside production. These are foundation endpoints only; no public signup, account provisioning, property, tenant-record, lease, invoice, payment or reporting API is delivered in this phase.

Responses use `{data,meta:{requestId}}`; errors use `{error:{code,message},meta:{requestId}}`. Responses are non-cacheable. Every unsafe request must carry the exact configured `Origin`. CORS permits that origin with credentials. Protected requests use `Authorization: Bearer <access JWT>`. Cookies and opaque file URLs must be treated as secrets.

| Method and path | Input / behavior |
|---|---|
| POST /auth/login | Strict JSON `{email,password}`; generic 401 on invalid credentials; returns access JWT, user and authorized contexts; sets HTTP-only refresh/CSRF cookies |
| GET /auth/csrf | Returns a signed request-verification token and sets its matching HTTP-only cookie |
| POST /auth/refresh | Refresh cookie plus `X-CSRF-Token`; rotates refresh token, returns access JWT; reuse revokes session family |
| POST /auth/logout | Refresh cookie plus `X-CSRF-Token`; revokes family and clears cookies |
| GET /auth/me | Current user, authorized contexts and selected context |
| GET /auth/sessions | This user's session families; no tokens or password hashes |
| POST /auth/sessions/:id/revoke | Revoke this user's selected session; other users' sessions are inaccessible |
| POST /auth/active-account | Strict JSON `{accountId,contextId,contextType}`; type membership or tenant; context must be active and owned by this user; returns scoped JWT |
| POST /auth/recovery/request | Strict JSON `{email}`; generic 202, rate limited; configured delivery runs from encrypted durable records |
| POST /auth/recovery/complete | Strict JSON `{token,password}`; 12–128-character new password; single-use expiring token; revokes all old families; invalid token 422 |
| GET /accounts | Only authorized active membership/tenant contexts |
| GET /accounts/:accountId/foundation | Current context/account and development service status; domainModulesConnected is false |
| GET /accounts/:accountId/foundation/resources | Only readable internal protected parent records; synthetic parents in local fixtures |
| GET /accounts/:accountId/audit-events | Recent account audit rows, requires explicit account audit grant |
| GET /accounts/:accountId/files | Recent authorized file metadata, with parent and sensitivity filtering |
| POST /accounts/:accountId/files/upload-intents | Strict metadata below, required Idempotency-Key; 201 quarantine intent and expiring private PUT URL |
| PUT /accounts/:accountId/files/:id/content?ticket=… | Raw bytes; opaque upload ticket plus fresh server-side authorization; verifies declared size, magic and SHA-256; exclusive object write |
| POST /accounts/:accountId/files/:id/complete | Empty JSON, Idempotency-Key and If-Match version; verifies stored bytes and scans; clean/infected state is committed atomically with audit/outbox |
| GET /accounts/:accountId/files/:id | Authorized metadata only |
| GET /accounts/:accountId/files/:id/download | Clean file only; returns expiring private URL and filename |
| GET /accounts/:accountId/files/:id/content?ticket=… | Rechecks session/context/parent/sensitivity; attachment bytes only for a clean file |
| GET /health/live | Process liveness |
| GET /health/ready | 200 only when database, queue, storage and scanner are ready; otherwise 503 |

Upload metadata is exactly `{parentId,filename,contentType,byteSize,sha256,sensitivity}`. IDs are UUIDs, filename excludes paths/control characters, types are PDF/JPEG/PNG, the configured development cap is 10 MiB, SHA-256 is 64 hex characters, and sensitivity is standard or identity. Identity evidence requires an extra grant. The client cannot choose uploader, account context, role, storage keys, scan state or ownership.

Idempotency keys use 8–128 safe characters and are scoped by account, user and route. Same key/different input returns 409; stale If-Match returns 412. Replays recheck authorization. Denied/foreign scope is 401/403/404 as appropriate; quarantine is 409; unavailable dependencies return 503. Expired or foreign file tickets fail closed. Malware scanning failure never turns a file clean.

Collections are bounded foundation views (files/resources 100, audit 25), not the final business search/pagination API. Future business modules must maintain these context/command/file boundaries and add their own source-traced DTOs and validation.
