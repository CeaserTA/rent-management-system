# Support presentation review

Recorded 26 November 2026. Authority: the user's presentation-only Support redesign request. Delivered locally for review; user acceptance is pending. Trace: SUP-001–SUP-003 under CR-005/CR-006, ACC-002; existing work packages LP-11, LP-13 and LP-40. No requirements, backend delivery or original acceptance gate is added by this follow-up.

**11 original phases (0–10):** phases 0–9 are delivered locally; Phase 10 LP-40 is locally complete, with its deployment/operational packages still deferred as recorded in the current status. This follow-up completes zero additional phases or release gates. Original legacy counters and source approval states remain unchanged.

## Delivered presentation

Landlord Support keeps the compose form, original wording and validation, with the requested response-time helper and visible disabled-send explanation. History uses the shared pagination at ten conversations per page, preserves incoming order, and presents original messages and replies as opposing plain-text bubbles. Every conversation uses the same View replies / Close conversation selection pattern. The original first-message auto-opening and single-open selection are retained. The list refresh remains in the header; reply refresh stays inside the open conversation. Close controls are quiet red text buttons.

Platform Support uses a 380px desktop conversation list with its own vertical scroll and a separate selected-thread panel; below 1100px these stack. Shared pagination shows 25 loaded conversations per page. Search instantly matches account name, sender name, sender email and message text; Clear filters appears only during an active search, and the no-results state offers Clear search. Search scope is explained as loaded messages. The selected thread remains independent of inbox search/pagination, preserving its draft and selected-reply query while browsing the list. Existing Load more messages and Load earlier replies remain available with their original handlers.

Real account names head the rows. Trailing UUIDs are presented separately, with the original complete name retained in the title and a shared CopyReference control. Repeated account IDs receive a count of **loaded** conversations. Incoming sort order is unchanged; records are not regrouped in a way that would change it. Email appears small, muted and truncated with its complete value in a title. Sidebar profile text truncates with a title. The Connected account badge explains that the user is signed into the platform administration workspace; it does not claim an active landlord portfolio.

Messages remain React text children with `white-space: pre-wrap`. No HTML/Markdown interpretation or `dangerouslySetInnerHTML` was introduced. Browser checks verify the literal `<b>Plain text</b>` in both the admin list and thread, and in replies, with no generated `<b>` element.

## Files changed in this follow-up

- `apps/web/src/components/support.tsx` — presentation and reuse of shared UI; existing support hooks, state declarations, send functions and client calls preserved.
- `apps/web/src/components/ui.tsx` — optional search projection/clear label using existing DataTable query state; explanatory pagination disabled titles. Defaults retain the prior search behavior.
- `apps/web/src/components/platform-workspace.tsx` — badge/profile explanatory titles.
- `apps/web/src/app/globals.css` — scoped responsive Support presentation and platform profile truncation.
- `scripts/ui/layout-audit.mjs` — Support audit dispatch via `--support`.
- `scripts/ui/support-layout-audit.mjs` — read-only captures, existing-record inventory, layout/accessibility and loaded-data pagination checks.
- `scripts/ui/support-interactions.mjs` — browser-only fixtures and action/contract/accessibility checks; support writes are intercepted.
- `docs/implementation/status.json`, `docs/implementation/phase-10/LOCAL_LP40_REPORT.md`, this report and `support-presentation-validation.json` — delivery/evidence records only.

No backend, migration, API client, model, permission, validation, routing or existing test file was edited in this follow-up. Existing unrelated workspace changes were preserved. No approved specification or archive was edited.

## Before / after captures and layout results

Full-page captures use the same existing synthetic landlord account and platform operator. The original admin stack contains 100 loaded messages; the new inbox displays 25 rows per client page over those same 100 records. Landlord history displays ten per page.

| Page | Width | Before | After | Final layout checks | Height before → after |
| --- | ---: | --- | --- | --- | ---: |
| Landlord | 1366 | [PNG](../../../.cache/support-redesign/before/landlord-1366.png) | [PNG](../../../.cache/support-redesign/after/landlord-1366.png) | PASS | 14,353 → 3,041px |
| Landlord | 1024 | [PNG](../../../.cache/support-redesign/before/landlord-1024.png) | [PNG](../../../.cache/support-redesign/after/landlord-1024.png) | PASS | 14,368 → 3,056px |
| Landlord | 390 | [PNG](../../../.cache/support-redesign/before/landlord-390.png) | [PNG](../../../.cache/support-redesign/after/landlord-390.png) | PASS | 16,027 → 3,324px |
| Admin | 1366 | [PNG](../../../.cache/support-redesign/before/admin-1366.png) | [PNG](../../../.cache/support-redesign/after/admin-1366.png) | PASS | 25,016 → 1,321px |
| Admin | 1024 | [PNG](../../../.cache/support-redesign/before/admin-1024.png) | [PNG](../../../.cache/support-redesign/after/admin-1024.png) | PASS | 25,007 → 1,884px |
| Admin | 390 | [PNG](../../../.cache/support-redesign/before/admin-390.png) | [PNG](../../../.cache/support-redesign/after/admin-390.png) | PASS | 26,571 → 2,304px |

Every final page/viewport passes: no page horizontal overflow, no content outside a card's horizontal edges, no inputs outside the content area, no unexpected inbox rows above the 300px audit bound, no controls below 44px, no browser page errors, and zero selected WCAG A/AA axe violations. The 1366px left list is internally scrollable; the 1024px and 390px layouts stack. Automated axe results are scoped checks, not a claim of a complete manual WCAG certification. The audit checks visible content and excludes explicitly hidden account-management UI.

The baseline exposed a 40px mobile refresh control. The new audit also caught an inherited 42px search input during implementation; scoped Support styles now meet 44px. Final JSON contains no remaining layout failures.

## Display-only mappings and limits

| Display | Existing data used | Scope |
| --- | --- | --- |
| Replied | Successfully loaded replies have length > 0 | Open thread only |
| Waiting for reply | Reply loading completed without error and replies are empty | Open thread only |
| N reply / replies | Loaded reply array length | Exact only when no continuation cursor remains; otherwise labelled N loaded replies |
| All (N) | Loaded parent message array length | Inbox, before search |
| N loaded conversations | Matching account IDs in the loaded parent array | Shown for accounts with more than one loaded conversation |

Parent message records have no reply count or status field. No per-row reply totals, Replied/Needs reply filters, closed lifecycle, unread tracking, server-side search/filtering, or landlord reply-to-admin functionality was invented. The inbox therefore shows only All, with actual reply counts/status in the open thread. These missing features require data or behavior changes outside this request.

The landlord's original first-conversation auto-opening and single-open state logic remain unchanged. Forcing every thread initially closed or all threads open would change that state behavior, so this was intentionally not done. Pagination can hide the selected landlord row; returning to it mounts its existing reply component again. No prefetching or new reply cache was added.

## Existing labels and synthetic data

The sidebar uses **Buildings**, defined in `apps/web/src/components/landlord-layout.tsx:15` under the unchanged internal `properties` identifier. The connected portfolio title is **Buildings & units** in `apps/web/src/components/property-workspace.tsx:296`, with **Building portfolio** as its region label. The terminology matches; no rename was made. The historical audit's Properties description and historical documents remain unchanged.

A read-only traversal of the existing admin inbox found **330 conversations**, including **4 conversations from 4 distinct accounts** whose names exactly match `Synthetic support account <UUID>`. This is an inbox-record count, not an inventory of accounts with no messages. `apps/web/e2e-foundation/support.spec.ts:20–27` provisions one account named that way per run using a generated UUID. `apps/api/tests/accounts.cjs` also creates synthetic support pagination messages under other synthetic account names. No record was deleted, hidden, renamed or seeded for this redesign. The screenshots retain the original records.

## Validation and intentionally preserved behavior

- `npm.cmd run typecheck`: PASS.
- `npm.cmd test`: 30 existing frontend/domain tests passed.
- `npm.cmd run test:api`: 20 existing unit/local-protocol tests passed.
- `npm.cmd run test:e2e`: all 17 existing frontend browser tests passed, without editing them.
- `npm.cmd run lint --workspace @rental/web`: **unavailable**; the workspace has no lint script or configured linter. No new tooling was installed.
- `node scripts/ui/layout-audit.mjs after --support`: PASS for all six page/viewport combinations and loaded-data pagination/search.
- `node scripts/ui/support-interactions.mjs`: PASS with 65 browser-only conversations, verifying 25/25/15 admin pages, ten landlord rows per page, all four search fields, no-results/clear, literal text, and all existing requested handlers.
- An AST comparison to the pre-redesign component confirms identical existing send functions, hook calls/state declarations and `supportClient` calls. The form's original trimming, required/maxLength rules, retry/error handling and successful-draft clearing remain unchanged.
- Browser action checks exercise Send, Refresh messages, Refresh replies, View replies, Close conversation and Reply, including failed sends/replies retaining drafts and successful sends/replies refreshing the existing queries. Support POSTs are fulfilled only by browser fixtures; no fixture is inserted into the database.
- The connected `e2e-foundation/support.spec.ts` was not rerun: its setup provisions a persisted account and its test saves messages/replies. The default existing browser suite and the database-free focused handler audit ran instead. This is distinct from claiming a fresh real-database support integration run.
- Close conversation already means collapse/deselect; it does not store a closed status, and it has no confirmation. Both facts were preserved and checked. The label/lifecycle mismatch was not converted into new behavior.
- Existing 100-item fetch boundaries/cursors, manual load-more actions, reply reversal/display order and newest-message auto-selection remain as before. Search and pagination cover loaded records only. No unread/closed inference is made from timestamps or message text.

Evidence: [layout JSON](../../../.cache/support-redesign/after/results.json), [handler audit](../../../.cache/support-redesign/interactions.json), [validation snapshot](support-presentation-validation.json). Generated captures and fixtures stay in ignored `.cache`; no credentials, identity documents, tokens or database files were added to delivery records.

Stop for user review. No further phase or deployment work is started.
