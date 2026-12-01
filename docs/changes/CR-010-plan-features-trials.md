# CR-010 — Configurable plan access and Starter trial

Recorded 1 December 2026. Authority: the user approved implementation of the drafted plan features, required platform administrators to configure which features each plan receives, and corrected Starter to a one-month free trial rather than permanently free access.

This supersedes CR-009's permanently zero-cost Starter constraint. Feature membership, display labels, prices, publication, trial duration and action labels belong in persisted administrator configuration. Stable supported capability keys identify existing application functions; no plan's membership is fixed in application code. Initial feature selections reflect the approved draft and remain editable.

| Requirement | Packages | Scope |
| --- | --- | --- |
| PLAN-001 | LP-11/13/40 | Admin feature switches and labels persist and appear on public plan cards. |
| PLAN-002 | LP-08/13/40 | Backend checks account plan access in addition to existing role, session and isolation rules. |
| PLAN-003 | LP-13/40 | Starter trial starts once at signup and ends after one calendar month by default; editing a plan or retrying signup never restarts it. |
| PLAN-004 | LP-11/13/40 | Current platform admins assign plan access with reason, version and retry protection. Existing administrator-provisioned accounts retain their historical access until explicitly assigned. |

No automatic payment collection, card charge, fabricated price or payment evidence is authorized. Post-trial disposition is administrator-configurable: read-only, blocked workspace, or notice-only grace access. The initial read-only setting is an announced implementation assumption while the user considers the optional preference question, not a fabricated stakeholder approval. Authentication/security, plan status and contacting support remain available. Existing data is retained; supported feature switches never grant permissions a user otherwise lacks. Applied migrations through 0024 and approved source specifications remain unchanged. 11 original phases (0–10); no phase or release gate is accepted by this follow-up.
