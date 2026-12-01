# CR-005 — Tenant overview cleanup and landlord support

Later extension: [CR-006](CR-006-support-replies.md) authorizes and delivers platform administrator replies plus landlord conversation history. Earlier reply exclusions below describe the original CR-005 scope.

Recorded 26 November 2026. Authority: the user's explicit request to remove the repeated national ID upload section from the tenant overview and add simple landlord-to-platform-admin support, feedback and inquiries.

The requested dashboard text is: “For Support, Feedback or any inquiries please send us a message and we will get back to you in 24 hours”. This is the user's requested service text, not evidence that an administrator has responded or that an automated response service exists.

## Authorized local scope

**Later placement amendment, 26 November 2026:** the user requested Support on the sidebar with its own page, removed from the dashboard. Current placement is the landlord **Support** navigation item at `/connected#support`, following the application's existing workspace-page routing. This replaces the original dashboard placement described below; message submission, text, authorization and the admin inbox are unchanged.

- National ID uploads stay in Add/Edit tenant. The overview no longer contains an upload control or an empty upload card. Existing copies remain available for authorized document review, scanning retry and clean-only download.
- The connected landlord dashboard includes Support, the requested text, a message textarea and Send message. It remains available when portfolio report loading fails.
- A current landlord principal can send a message for the active landlord account. The backend derives sender/account metadata from the authorized session and saves the message; the client cannot choose another account or sender. Whitespace-only and oversized messages are rejected. Failed sends preserve the draft, and retries use idempotency to avoid duplicate submissions.
- Existing platform administrators receive the messages in a Support messages inbox with landlord account, sender/contact, date and message. The inbox loads bounded pages and rechecks active administrator authority and session validity. This extends the existing platform administrator's role to reading messages intentionally submitted to support.
- Messages are immutable, account-scoped records. The platform inbox uses a restricted database function for its intentional cross-account read. Generic audit/idempotency results exclude message content. Messages render as text rather than HTML.

This is in-app delivery; live email/SMTP configuration is not needed. Replies, ticket workflow, attachments, automated response monitoring and provider integration are outside this requested simple delivery.

## Requirements and approvals

SUP-001 (landlord message submission) and SUP-002 (platform administrator inbox) are new user-requested requirements under this overlay, not invented requirements in the approved source specifications. Existing AUTH-004, AUTH-007, ACC-002, ACC-005 and AUD-004 boundaries remain applicable. Tenant overview cleanup refines TEN-014/FILE-003 presentation without changing optional collection or private-file rules.

Traceability: LP-11 (landlord workspace), LP-13 (platform administration), LP-18 (tenant profile/documents), LP-40 (integrated regression). Approved source specifications, original approvals, Old_Versions, and applied migrations 0001–0019 remain unchanged. New migration 0020 supplies the support records and controlled inbox read.

Eleven original phases remain (0–10); this follow-up completes no additional phase or operational gate. It changes no original acceptance state or deferred release authorization. See the [delivery report](../implementation/phase-10/SUPPORT_REPORT.md).
