# Phase 2 account and access API

Base is /api/v1. Existing JWT/account-context, exact-Origin, no-cache and request-ID envelopes remain in effect. No public signup or subscription billing route is added. Source work packages: LP-13–LP-15.

| Method and path | Authorization and behavior |
|---|---|
| GET /platform/accounts | Explicit accounts.provision operator grant; bounded provisioning metadata only, no portfolio bypass |
| POST /platform/accounts | Operator; strict account/principal/legal-party/currency/timezone/locale input; Idempotency-Key; creates a draft and principal invitation, returns 201 without raw tokens |
| POST /platform/accounts/:id/invitation | Operator; draft account only; If-Match account version and Idempotency-Key; reissues principal invitation and invalidates old token |
| GET /accounts/:accountId/profile | Fresh authorized account context; basic account settings only |
| POST /accounts/:accountId/profile | Principal landlord only; strict profile fields, If-Match and Idempotency-Key |
| GET /accounts/:accountId/capabilities | Fresh context; current principal/party-management capabilities and this membership's grants |
| GET /accounts/:accountId/members | Principal landlord only; account-bound member/status/grant metadata |
| GET /accounts/:accountId/invitations | Principal landlord only; recipient, role, status, expiry and version metadata; no bearer link |
| POST /accounts/:accountId/invitations | Principal landlord; optional accountant/assistant or explicitly scoped co-owner; creates pending membership and durable invitation |
| POST /accounts/:accountId/invitations/:id/resend | Principal landlord; If-Match invitation version and Idempotency-Key; old link becomes invalid |
| POST /accounts/:accountId/members/:id/access | Principal landlord; active optional member only; versioned role/grant edit invalidates old scoped tokens |
| POST /accounts/:accountId/members/:id/revoke | Principal landlord; version and reason required; cannot revoke the principal; invalidates membership and pending invitations |
| GET /accounts/:accountId/ownership-parties | Principal or explicit account ownership.read/manage grant |
| POST /accounts/:accountId/ownership-parties | Principal or ownership.manage; party identity/contact profile only; setting operatingLandlord requires the actual principal |
| POST /accounts/:accountId/ownership-parties/:id | Same write authorization; If-Match and Idempotency-Key; protected principal/active linked parties cannot be archived |
| POST /invitations/inspect | Opaque token in strict JSON, rate limited; account/role, recipient hint and existing-identity requirement only |
| POST /invitations/accept | Single-use expiring token; new identities choose a password; existing identities must authenticate as the intended recipient and cannot reset their password through the invitation |

Input roles are accountant, assistant and coowner. The client cannot assign landlord or platform privileges through a staff invitation. Co-owner access requires a same-account ownership party and explicit read-only property-parent file grants. A party profile by itself creates no user or membership. Property business records and percentage arrangements are Phase 3 work.

Current grant codes are foundation.read, files.read/upload/identity, audit.read and ownership.read/manage. Staff file grants require an explicit parent record. Co-owner grants require a property parent and files.read. Party-management and audit grants are explicit account-scoped capabilities. Later modules must add and enforce their own reviewed permissions; this phase does not grant financial approval powers.

Account settings are name/defaultCurrency/timezone/locale. Party settings are partyType (person or organization), legalName, email, phone, address and optional operatingLandlord binding. IDs, roles, account references and archive states are validated server-side. No government identity documents are collected by this phase.

A separate restricted rental_accounts role handles account-administration transactions. The ordinary API role cannot insert/revoke memberships or assume that role. Account-scoped new tables use forced RLS and composite references; audit and provisioning ledgers remain immutable. Commands recheck current authority before replay and distinguish changed input, including omitted versus explicitly cleared links.

Local invitations are encrypted durably in PostgreSQL, with only token hashes in invitation records. The development adapter writes an ignored local inbox file, labelled not sent. Tokens travel in URL fragments, not web-server query strings. SMTP/TLS transport code is present; configuration and actual delivery are final-phase checks under CR-003.

The 48-hour invitation lifetime is a configurable technical default (INVITATION_TTL_HOURS), not a client-approved SLA. A delivery attempt cannot silently switch an earlier development-inbox record to SMTP after configuration changes.

Source linkage: AUTH-001–009, ACC-001–011 as affected, OWN-001/002/003/008 and shared AUD controls. Cross-phase requirements remain partially covered until their later business modules and release checks are complete.

Administration list routes (platform accounts, members, invitations and ownership parties) accept an optional after UUID query parameter. Each page contains at most 100 records ordered by ID; use the final ID as the next cursor until a shorter page is returned. Unknown/malformed query fields are rejected. The connected client follows all pages and provides table search/pagination; the API limit is a page size, not a total-record cap.
