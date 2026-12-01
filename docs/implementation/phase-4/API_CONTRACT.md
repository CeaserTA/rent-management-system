# Phase 4 API — tenants and own portal

OpenAPI: http://127.0.0.1:4000/api/docs. Base /api/v1. Tenant operations below are relative to /accounts/{accountId}/tenants; portal operations use /accounts/{accountId}/tenant-portal. The actual OpenAPI document exposes 21 operations across 17 new paths.

Authenticated account/context tokens are required. Path account and token account must agree. Mutations require Idempotency-Key; existing-record mutations also require If-Match with the current numeric version. POST reveal is an audited, uncached read with an empty object, without command caching. Unknown fields are rejected.

| Method / suffix | Input or result |
| --- | --- |
| GET /capabilities | Current account-wide or record-specific tenant permissions. |
| GET / | Authorized contact summaries; search, state, includeArchived and UUID after cursor; next cursor. No identifier search. |
| POST / | fullName, phone, email, preferredChannel, language; creates prospect and typed private parent. |
| GET /{tenantId} | Contacts, state/version, current-document metadata and activation readiness; no identifier/ciphertext. |
| POST /{tenantId} | Full contact/profile input with current version. |
| POST /{tenantId}/state | state, reason, confirmed:true; active/notice_given requires current verified identity or a live principal exception. |
| POST /{tenantId}/archive | reason, confirmed:true; retains history and revokes portal access/pending invitations. |
| GET /{tenantId}/identity-history | Document/verification/exception history; notes/reasons subject to additional authority. |
| POST /{tenantId}/identity | documentType national_id/passport, issuingCountry, identifier, reason; immutable revision, readiness recomputed from its current verification. |
| POST /{tenantId}/identity/{documentId}/reveal | Empty object; requires sensitive permission; returns identifier only through this audited read. |
| POST /{tenantId}/identity-verifications | documentId, result pending/verified/rejected, notes, confirmed:true; only current document can be attested. |
| POST /{tenantId}/identity-exceptions | reason, confirmed:true, expiresAt ISO timestamp or explicit null; principal only. |
| POST /{tenantId}/identity-exceptions/{exceptionId}/revoke | reason, confirmed:true; principal only, immutable history retained. |
| GET /{tenantId}/identity-files | Protected copy metadata for authorized identity readers. |
| POST /{tenantId}/identity-files | documentId, fileId; same tenant/account, identity sensitivity, clean file and matching private document link required. |
| GET /{tenantId}/portal-access | Current/past invited/active/revoked links and invitation metadata. No raw tokens. |
| POST /{tenantId}/portal-invitations | email must match the current usable tenant contact; prior pending invitation invalidated. |
| POST /{tenantId}/portal-access/revoke | reason, confirmed:true; revokes this tenant's links without revoking another explicitly linked tenant account. |

Portal GET / returns only the bound actual tenant profile and safe verification metadata. Portal POST /{tenantId} accepts phone, email, preferredChannel and language only; path must match the current tenant context. The compatibility POST / alias applies the same allowlist and context binding. Idempotency includes the context identifier. Name, status, identifiers, verification, grants and financial fields cannot be edited by the tenant.

Phone syntax is international + followed by 7–15 digits after formatting cleanup. At least one usable phone/email is required; preferredChannel sms/email must have its corresponding contact. Language must be a valid locale tag. Country uses two uppercase letters. Identifiers need at least three alphanumeric characters and a strict allowlist; normalized duplicate matching is account/country/document-type scoped.

Permissions tenants.read/manage/identity/verify/invite are explicit account-wide or actual-tenant-record grants. The principal has account authority. Co-owners cannot obtain tenant or identity access. Verifier authority does not imply identifier/copy/private-note access or landlord exception authority. Generic file grants cannot bypass the tenant identity boundary.

Use the existing private-file intent/upload/complete/download routes, with parentId equal to the actual tenant UUID and sensitivity identity. Only clean authorized files may be attached/downloaded; quarantine/infected files remain unavailable.

The existing invitation inspect/accept endpoints dispatch by opaque token purpose. A new intended identity sets its initial credential; an existing identity must authenticate and consent. Accepting never creates staff membership or resets an existing password. Contact changes invalidate pending tokens; existing login identity is independent.

Typical errors: 400 strict validation; 401 absent/stale identity; 403 missing grant; 404 unknown/foreign scope or wrong portal target; 409 duplicate/archive/identity-readiness/concurrency conflict; 412 stale version; 422 invalid invitation; 503 missing identity encryption/service dependency. Database messages and secrets are not returned.

The SQL migrations are authoritative for domain tables/constraints and restricted-role transactions. Prisma client generation checks the existing identity models; it does not imply generated Prisma models for the raw SQL tenant domain. Lease/financial histories remain later phases.
