# CR-007 — Support tickets

Recorded 26 November 2026. Authority: the user's request, with six reference screenshots, to implement a ticket table, subjects, ticket references, Pending/In progress/Solved statuses, status search/sorting and Reply/Mark as solved/Delete actions. This explicitly expands the preceding presentation-only request into a functional Support follow-up. Implementation is local; user acceptance remains pending.

| Requirement | User-requested behavior | Work packages |
| --- | --- | --- |
| SUP-004 | Stable human-readable ticket number; retain the UUID as the internal identifier; collect a subject and message | LP-11, LP-13, LP-40 |
| SUP-005 | Admin table: Ticket ID, Requested by, Subject, Created, Status and three-dot actions; searchable and sortable/filterable by status | LP-11, LP-13, LP-40 |
| SUP-006 | Persist Pending/In progress/Solved; admin reply, mark solved and delete; preserve existing authority and account isolation | LP-13, LP-40 |
| SUP-007 | Landlord form/history display ticket number, subject, status and existing admin replies | LP-11, LP-13, LP-40 |

Implementation decisions announced while work continued:

- Display `SUP-000123` from a globally unique database sequence. UUID endpoints and account authorization remain the actual access boundary. References never reset; gaps are normal, including rolled-back transactions.
- New tickets start Pending. A first admin reply moves Pending to In progress. An explicit admin action marks Solved; replying to an already Solved ticket does not silently reopen it. The admin status selector can choose any of the three requested states.
- Delete requires confirmation and removes a ticket from both Support lists, preserving its immutable messages, replies and append-only audit/status history. No restore or permanent purge feature is implied.
- Existing messages receive the subject General support. Existing replies justify an initial In progress state; otherwise initial status is Pending. No historical ticket is inferred to be Solved. Original message/reply text and dates are unchanged.
- Search/filter counts use loaded records, clearly labelled, with existing Load more controls. No server search, unread tracking, assignment, categories, attachments or landlord reply-writing feature is added from screenshot inspiration alone.

This overlay preserves the six approved source specifications and historical source approvals. The original eleven phases and unpassed deployment/operational gates remain unchanged. See the delivery report in `docs/implementation/phase-10/SUPPORT_TICKETS_REPORT.md`.
