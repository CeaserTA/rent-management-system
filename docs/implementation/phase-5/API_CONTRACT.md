# Phase 5 API — leases and move-out framework

OpenAPI: http://127.0.0.1:4000/api/docs. Base /api/v1/accounts/{accountId}/leases. There are 16 lease operations across 12 paths. SQL migrations define the domain schema; Prisma generation validates the existing identity models rather than generating a second tenant/lease schema.

Account/context authentication is mandatory. Mutations require Idempotency-Key and existing-record mutations require If-Match with the current lease version. A current actor, session, membership/tenant link and grants are checked in the transaction before idempotent replay. Unknown body/query fields are rejected.

| Method / suffix | Contract |
| --- | --- |
| GET /capabilities | Current lease-read and create capabilities. |
| GET /options | Authorized active units and eligible tenant names, each with its own afterUnit/afterTenant cursor and next cursor; no identity identifiers or contact directory. |
| GET / | Scoped cursor list; after, tenantId, propertyId, unitId, state, expiryOnOrBefore. |
| POST / | tenantId, unitId, startOn, nullable endExclusive, terms, reason; creates draft plus immutable first terms/event. |
| GET /{leaseId} | Actual binding, property calendar, derived lifecycle, current/chronological terms, events, expected deposit, permitted actions and matching own reservations. |
| POST /{leaseId} | Draft start/end/terms/reason revision. Tenant, unit, account and currency binding cannot be moved. |
| POST /{leaseId}/cancel | reason, confirmed:true; draft only. A committed lease needs controlled move-out. |
| POST /{leaseId}/activate | reason, confirmed:true; optional reservationId/reservationVersion together for an explicit same-tenant/unit hold conversion. |
| POST /{leaseId}/amendments | effectiveFrom, complete terms, reason, confirmed:true; prospective canonical boundary and stable original anchor/cycle. |
| POST /{leaseId}/renewals | startOn, endExclusive, complete terms, reason, confirmed:true; creates a linked draft for the same tenant/unit/account/currency. Start must equal the predecessor's finite exclusive end. |
| POST /{leaseId}/schedule-preview | count 1–60, optional afterIndex 0–12000; bounded structural/rent preview, next index, previewOnly:true and invoicesPosted:false. No command key needed. |
| GET /{leaseId}/documents | Authorized private files; tenant sees only explicitly attached clean standard files. |
| POST /{leaseId}/documents | fileId; clean standard same-parent file with a matching document link required. |
| GET /{leaseId}/move-out | Member-only operational evidence/checklist or null; no invented financial totals. |
| POST /{leaseId}/move-out | noticeOn, intendedVacatingOn, nullable actualVacatingOn, inspectionState required/ready, keysReturned, notes, confirmed:true; uses lease version. |
| POST /{leaseId}/move-out/complete | reason, confirmed:true; currently fails 409 because LP-31/LP-32 financial reviews are not implemented. It cannot release occupancy. |

## Terms and date contract

Terms require billingCycle weekly/monthly/quarterly/semi_annual/annual, nonnegative decimal-string rent/deposit, dueDay/dueOffset, graceDays 0–365, feeEnabled, feeType, decimal-string feeValue, explicit prorationRule none/actual_days and advancePeriods 0–120.

Weekly uses dueDay:null and dueOffset:0. Longer cycles require dueDay 1–31 and dueOffset:null; due day is clamped within the period-start month. A disabled fee requires feeType:null and feeValue:"0"; enabled fees are one-time fixed or percentage, positive, percentage at most 100. Daily recurring fees are rejected. Amounts must respect the configured currency precision. Advance periods are contractual metadata, not a received-cash claim.

All operational dates use the property's calendar and half-open [start,end) boundaries. An open end is null. Monthly periods add calendar months to the original anchor; January 31 → February end → March 31 does not drift. Issue preview is seven days before the canonical period start, with grace days after due date. Actual-days proration is explicit, and preview amounts use integer decimal arithmetic and half-up rounding. Billing posting/catch-up/late-fee assessment are Phase 6 work.

Active material changes append immutable prospective terms at a future canonical boundary, in increasing effective-date order. This implementation keeps the activated anchor, billing cycle, tenant/unit binding and original contractual dates stable. A different period/dates agreement uses a linked renewal. Draft revisions also remain in staff history; the tenant sees the committed base version and amendments, without internal draft reasons.

## Authorization and persistence

Permissions leases.read/manage/activate/documents and moveouts.manage can be account-wide or scoped to an actual property or lease. Creating a lease needs management authority on its property plus authorized access to the selected tenant. Record-only lease grants do not authorize creating another lease. The principal has authority in their own account. Co-owner percentages/property-read grants never grant lease or private document access.

An actual tenant context reads only its own committed leases and attached clean documents. It cannot create/edit/activate/amend/renew leases, upload documents or inspect internal move-out checks. Files use standard sensitivity and the lease UUID as parent. Identity evidence remains on the protected tenant parent. Generic file grants cannot bypass lease-document permission. Download tickets recheck the current context/version.

Activation holds the account lock, verifies the current identity or live principal exception using execution time, validates active unit/property/tenant, effective ownership and dates, and atomically writes the committed lease/block/expected deposit/event/audit. Conflicts roll back all partial writes. Explicit reservation conversion checks matching tenant/unit, version and live state; it does not silently consume another person's hold.

The original range exclusion now accepts either reservation or lease sources, with exactly one source and matching deferred constraints. A contractual end does not clear physical possession. A different tenant's later commitment cannot bypass an unclosed operational lease chain. An adjacent same-tenant/unit renewal preserves continuity; duplicate committed successors are rejected. Archiving a property/unit/tenant with an unclosed committed lease is denied.

Expected deposit accounts retain the initial agreement, while current expectation follows effective terms. Receipts/held/outstanding balances are not asserted: heldAmount/outstandingAmount are null and receiptsImplemented:false until the actual deposit ledger is delivered. Renewal does not create cash or an invented carryover.

Move-out records notice and actual vacating, keys/inspection and operational notes. Six financial checks remain blocked; operational availability can be reviewed but cannot complete closure. Database guards also reject direct completion/termination and lease-block cancellation before the later financial module exists.

Errors: 400 strict validation/precision; 401 absent/stale credentials/context; 403 missing permission; 404 foreign/unknown binding or wrong tenant; 409 overlap/history/identity/readiness/dependency conflict; 412 stale lease version; 503 unavailable scanning/service dependency. No raw database error, credential or identifier is returned.
