# Support tickets — local delivery

Recorded 26 November 2026. Authority: [CR-007](../../changes/CR-007-support-tickets.md), the user's table/ticket workflow request and reference images. Status: local delivery for review; user acceptance pending. Source overlay SUP-004–SUP-007 extends SUP-001–SUP-003 under LP-11, LP-13 and LP-40. The preceding UI-only restriction is superseded only for the ticket features explicitly requested here.

**11 original phases (0–10):** phases 0–9 are delivered locally. Phase 10 LP-40 is locally complete; its hosting/operational release packages remain deferred. This follow-up completes zero additional original phases or release gates. Original source approvals, acceptance records and legacy counters are preserved.

## Delivered

The platform Support messages page now contains the requested table: Ticket ID, Requested by (name/email), Subject (with account and reply count), Created and Status. Each row has a three-dot menu containing Reply, Mark as solved and Delete. Existing app branding and shared table, badges, buttons, metrics, pagination, copy-reference and confirmation components are reused.

Search matches ticket reference, sender name/email, account, subject and original message text. All/Pending/In progress/Solved filters are instant, with counts. Status and Created headers sort the table; a visible Sort tickets selector provides the same choices on phones. Search/page/sort state survives opening a thread and returning to the table. Paging is 25 tickets per page, with a bounded scrolling table and menus portalled outside it to avoid clipping. The shared menu supports keyboard focus, arrow navigation and Escape focus restoration. Metrics and filters explicitly describe loaded records; existing 100-item fetch cursors and Load more messages remain.

Reply opens a thread view with the original message, admin replies, reply form, and a separate Ticket details card. The details show sender, email, ticket reference, account, original creation date and editable status. Below 1100px the details stack. No new route is needed. Back to tickets returns to the retained table context.

Landlord Support has Subject (required, 160 characters) and Your message (required, 4000 characters), the response-time helper and a single primary Send message action. Errors retain both fields; success clears them and displays the assigned ticket reference. Compact history cards show subject, reference, created date, persisted status and exact reply count; View replies opens the original plain-text conversation. Ten cards are paginated at a time. Landlords cannot write admin replies or change ticket status. Support remains on its own sidebar page.

Messages and subjects remain escaped React text, with message/reply line breaks preserved by `white-space: pre-wrap`. Literal `<b>Plain text</b>` is checked without HTML interpretation. Existing Buildings navigation is unchanged.

## Ticket/state rules and migration

- `SUP-000123` is the recommended and implemented display format. The underlying unique sequence is stable across years, while UUIDs remain internal API identifiers. Numbers are references, not credentials or gapless financial document numbers.
- Pending is the initial state. Replying while Pending atomically moves it to In progress. Solved is explicit. Replying to Solved leaves it Solved. The admin selector supports all three states.
- Status changes and deletion require current platform administrator authority, idempotency keys and the current status version. Stale versions return 412. Unauthorized account/principal access retains existing denial/non-disclosure boundaries.
- Delete is confirmed, removes the ticket from both Support lists and prevents reading/replying through ticket endpoints. Original messages/replies and audit history are retained. Replaying the same successful deletion returns its recorded result after current authorization checks.
- New migration **0023_support_tickets** adds immutable ticket metadata, a unique sequence, append-only status/deletion events and an account-scoped projection. It extends the existing privileged inbox read with ticket fields and exact reply counts, retaining its live operator/session checks. Runtime roles receive no UPDATE/DELETE permission on immutable support records.
- Existing messages are backfilled with General support; those with replies start In progress, others Pending. No Solved history or approval is fabricated. Original message text, reply text, sender details and timestamps remain intact.
- A local database backup was taken before migration in ignored `.cache/support-tickets/before-0023.dump`. All 23 applied migration checksums were subsequently verified; previous migrations were not edited.

## Validation

| Check | Result |
| --- | --- |
| Frontend TypeScript | PASS |
| API compilation | PASS |
| Existing frontend/domain tests | 30 passed |
| Existing API unit/local-protocol tests | 20 passed |
| Existing frontend browser suite | 17 passed; no existing test files changed |
| New HTTP/database workflow integration | 1 comprehensive scenario passed, with all support fixture rows rolled back |
| Browser fixture workflow | 65 tickets; pagination 25/25/15; filters, desktop/mobile status sorting, search, menus, reply/status/delete/retry and landlord compose/history checks |
| Responsive layouts | Live admin table/landlord page and browser-fixture table/thread/landlord views at 1366/1024/390; selected WCAG A/AA axe checks, no horizontal overflow, no card overflow, 44px controls and bounded row heights |
| Lint | Not configured in this repository; no lint script/tooling added |

The HTTP integration scenario covers number uniqueness, subject validation and legacy subject defaults; send/reply/status/delete idempotency; failed/foreign/unauthenticated access; all three statuses; automatic In progress on a first reply; stale versions; deleted-ticket visibility and reply denial; retained source rows/history; privacy of generic audit fields; and revoked operator authority even on cached replay. Authentication uses existing synthetic accounts, while all support fixtures are inside an outer transaction that rolls back. Ticket sequences can advance during rolled-back tests; no persistent support fixture rows are added.

The browser audit uses existing data for live screenshots and route-fulfilled browser-only fixtures for workflow changes. It tests reply/send failures retaining drafts, successful field clearing, status updates, Mark as solved, delete cancellation/confirmation/failure/retry, literal text safety, refresh controls and keyboard menu behavior. Demo screenshots have `demo-` filenames and fictional `Demo · ...` accounts; those records are not in the database. Live screenshots use actual existing local records.

Commands: `npm.cmd run typecheck`, `npm.cmd run build:api`, `npm.cmd test`, `npm.cmd run test:api`, `npm.cmd run test:e2e`; from `apps/api`, `node --env-file-if-exists=.env.identity --env-file=.env --env-file=.env.accounts --test tests/support-tickets.cjs`; and `node scripts/ui/layout-audit.mjs after --support-tickets` (`--support` is also supported). A fast browser-only workflow rerun can add `--workflow-only`.

The old presentation-only `support-interactions.mjs` AST equality audit is historical evidence for the preceding delivery, not a claim that the newly authorized functional ticket changes have identical state/hooks/API calls. The current coverage is the ticket audit and rolled-back HTTP/database integration. The existing foundation Support test that provisions persistent synthetic accounts was not rerun or weakened.

## Review images and results

| View | 1366px | 1024px | 390px |
| --- | --- | --- | --- |
| Live admin table | [PNG](../../../.cache/support-tickets/screenshots/live-admin-1366.png) | [PNG](../../../.cache/support-tickets/screenshots/live-admin-1024.png) | [PNG](../../../.cache/support-tickets/screenshots/live-admin-390.png) |
| Live landlord | [PNG](../../../.cache/support-tickets/screenshots/live-landlord-1366.png) | [PNG](../../../.cache/support-tickets/screenshots/live-landlord-1024.png) | [PNG](../../../.cache/support-tickets/screenshots/live-landlord-390.png) |
| Demo admin table | [PNG](../../../.cache/support-tickets/screenshots/demo-admin-table-1366.png) | [PNG](../../../.cache/support-tickets/screenshots/demo-admin-table-1024.png) | [PNG](../../../.cache/support-tickets/screenshots/demo-admin-table-390.png) |
| Demo reply thread | [PNG](../../../.cache/support-tickets/screenshots/demo-admin-thread-1366.png) | [PNG](../../../.cache/support-tickets/screenshots/demo-admin-thread-1024.png) | [PNG](../../../.cache/support-tickets/screenshots/demo-admin-thread-390.png) |
| Demo landlord conversation | [PNG](../../../.cache/support-tickets/screenshots/demo-landlord-1366.png) | [PNG](../../../.cache/support-tickets/screenshots/demo-landlord-1024.png) | [PNG](../../../.cache/support-tickets/screenshots/demo-landlord-390.png) |

[Three-dot menu](../../../.cache/support-tickets/screenshots/demo-admin-menu-1366.png). Machine-readable evidence: [support-tickets-validation.json](support-tickets-validation.json).

## Changed files and remaining scope

Product: `apps/api/prisma/migrations/0023_support_tickets/migration.sql`, `apps/api/src/accounts.ts`, `apps/api/src/http.ts`, `apps/api/src/support-contracts.ts`, `apps/web/src/lib/support-client.ts`, `apps/web/src/components/support.tsx`, `apps/web/src/components/ui.tsx`, `apps/web/src/app/globals.css`.

Verification: `apps/api/tests/support-tickets.cjs`, `scripts/ui/support-ticket-audit.mjs`, `scripts/ui/layout-audit.mjs`. Records: CR-007, this report, its validation JSON, `LOCAL_LP40_REPORT.md` and the additive `support_tickets_update` status record.

No attachments, assignment, categories, unread tracking, public signup, online collection, landlord reply-writing, permanent purge, restoration UI or external delivery was added from the reference screenshots. Search/sorting/filter counts apply to loaded tickets only; Load more expands that scope. No original tenant/identity/lease/financial behavior was changed. The latest database integrity snapshot records current message/ticket counts separately from the previous presentation report; no existing synthetic record was deleted for testing.

The application remains running locally. Stop for user review; deployment and later operational gates are unchanged.
