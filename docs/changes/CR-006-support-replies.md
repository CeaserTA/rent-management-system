# CR-006 — Platform administrator support replies

Recorded 26 November 2026. Authority: the user's explicit request to add the missing platform administrator response functionality.

This extends [CR-005](CR-005-landlord-support.md). Its original exclusion of replies described the earlier delivery; the current user instruction authorizes replies. Support retains its dedicated sidebar page and remains absent from the dashboard.

## Current behavior

- A current platform administrator opens a landlord's support message, selects **Reply**, writes a response and sends it. The original message is retained and each response is appended to that conversation.
- A landlord sees their account's original messages and admin replies under **Support → Your messages and replies**. Opening Support, refreshing the messages/replies, or reloading the page reads the saved conversation. The most recent original message opens by default, and older messages/replies have bounded pagination controls.
- Admin replies are in-app messages, with author and time. No email/provider transport, automatic response or 24-hour response guarantee is asserted by this delivery.
- The existing current platform-administrator grant/session is required to respond. Landlord history and reply access require the current principal of the selected active account. Staff, tenants and another landlord cannot read that account's conversation or send administrator replies.
- Replies are immutable, use the original message's account binding, and recheck current sender authority. Retry keys prevent duplicate replies; failed sends retain the reply draft. Original messages/replies render as text. Generic audit/idempotency results exclude reply content; privileged reads and sends are audited.

SUP-003 is a new user-requested requirement under this overlay. Existing AUTH-004, AUTH-007, ACC-002, ACC-005 and AUD-004 boundaries remain applicable. Traceability is LP-11, LP-13 and LP-40. This instruction does not approve delivery results or change the six approved source specifications, prior approvals or archives.

New forward migrations 0021/0022 add replies, a restricted support-parent lookup, authority locking and the landlord history index. Applied migrations 0001–0020 remain unchanged. No new operational configuration is required.

Eleven original phases remain (0–10). This local follow-up completes no additional original phase or release gate; hosting, live providers and final acceptance remain separately gated. See the [delivery report](../implementation/phase-10/SUPPORT_REPLIES_REPORT.md).
