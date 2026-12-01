# Frontend / backend handoff

This document records frontend design interfaces; it does not add source requirements or assert implemented API endpoints. Use approved TAD v1.1 and FRS v1.2 as the API authority. The UI imports only the local adapter; no API server, server actions, database, provider client or secrets were added.

## Adapter contract

`RentalAdapter` in `apps/web/src/lib/adapter.ts` is asynchronous:

- `load(): Promise<State>` loads account-scoped view data in the future remote adapter.
- `commit(state, session, command): Promise<State>` currently validates and persists a local preview command. Replace it with the matching authenticated command API and return/refetch authoritative DTOs.
- `reset(): Promise<State>` exists only for sample reset; it must not become a production delete-all endpoint.

Production DTOs must not return the full multi-account State. The local seed is intentionally public fictional data. Derive the current account/role from the server session, rather than accepting browser-selected authorization.

| Frontend command / surface | Approved API family to connect |
| --- | --- |
| Login / recovery / session / account choice | /api/v1/auth/login, refresh, logout, recovery/request, recovery/complete, me, sessions; active-account selection |
| Account provisioning | Platform administrator account routes; principal assignment and invitation delivery |
| Staff invitation / access | Account membership and invitation routes; explicit property and capability grants |
| property / unit / ownership | /api/v1/accounts/{accountId}/properties, units and ownership arrangements |
| tenant / contact / verification | Account tenants, verification/exception; tenant self-profile allowlist |
| lease / amendment / linked renewal | Account leases, schedule-preview, activate, amendments and renewals |
| invoice / fee / correction | Account invoices, calculation snapshots, adjustments, void/waiver and billing runs |
| payment / apply-funds / refund / reversal | Account payments, allocations, credit, advance reservations, corrections and receipt resend |
| deposit / transfer | Lease deposit receipt/deduction/refund and paired renewal transfer |
| moveout | Lease move-out review/closure with final funds and actual occupancy checks |
| expense / request / decision | Account expenses and authorization requests/decisions |
| snapshot / report / export | Account report queries, ownership report issue and scoped export jobs |
| notice / retry | Account notifications, attempts, balance recheck, reconciliation and controlled retry |
| attachment metadata | Protected upload intent, quarantine/complete, parent-authorized metadata/download |
| local audit / settings | Server audit queries and allowed account settings |

## Request and error behavior

Send the active authorized account context, correlation ID, expected version for concurrent edits and an idempotency key for financial commands. Monetary input must be normalized to the property currency precision by the server. Never trust local totals, ownership activation, identity decisions or file scan state.

Map validation errors to form feedback; denied record scope to the permission state; expired sessions to the recovery/login state; stale versions to a reload-and-review prompt; network failure to retry feedback without silently duplicating an action. Clear account-specific query caches, downloads and unsaved record state when changing context.

The current visible integration statuses say **Not connected**. Credentials, provider choices, runtime targets and other R-09 operational inputs remain in the approved configuration register. No provider account or stakeholder approval has been invented.
