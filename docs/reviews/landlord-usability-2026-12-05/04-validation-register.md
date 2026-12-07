# 4. Task flows — validation message register

This register contains literal frontend feedback and API messages in the reviewed source. Visibility depends on the route, role and failure. A contract rule can produce a generic API message through a shared parser. `[value]` stands for a runtime value. The individual flows identify where feedback appears. Native browser validation text varies with browser and locale. Line numbers refer to the reviewed revision.

## Frontend feedback

### Public website

[Source](../../../apps/landing/src/components/contact-section.tsx)

| Frontend alert or notice text | Source lines |
| --- | --- |
| Enter your name (at least 2 characters). | 44 |
| Enter a valid email address. | 48 |
| Write a message of at least 10 characters. | 52 |
| Enter a valid number of units (0 or higher). | 57 |
| We could not send your message right now. Please check your connection and try again — your message is still here. | 96 |

### Public website

[Source](../../../apps/landing/src/components/public-pricing.tsx)

| Frontend alert or notice text | Source lines |
| --- | --- |
| Pricing is temporarily unavailable. You can still visit the free signup page. | 67 |

### Settings, Team & access and account administration

[Source](../../../apps/web/src/components/account-administration.tsx)

| Frontend alert or notice text | Source lines |
| --- | --- |
| A new setup link is ready. Previous invitation links no longer work. | 115 |
| Setup link copied. You can paste it into WhatsApp or another message. | 141 |
| Select and copy the setup link from the field above. | 142 |
| Account created. Principal acceptance is required; invitation delivery is queued. | 399 |
| Landlord profile updated. | 446 |
| Access revoked. Existing account tokens no longer authorize this member. | 479 |
| Ownership-party profile saved. | 516 |

### Account subscription editor

[Source](../../../apps/web/src/components/account-plan-editor.tsx)

| Frontend alert or notice text | Source lines |
| --- | --- |
| Payment reference recorded and subscription activated/renewed. | 136 |
| Plan assignment updated. Period end date was preserved. | 198 |

### Sign-in, signup and recovery

[Source](../../../apps/web/src/components/application.tsx)

| Frontend alert or notice text | Source lines |
| --- | --- |
| Passwords must match. | 612 |

### Accept invitation

[Source](../../../apps/web/src/components/connected-invitation.tsx)

| Frontend alert or notice text | Source lines |
| --- | --- |
| This invitation link is missing its token. | 34 |
| Passwords must match. | 126 |

### Connected workspace and Settings

[Source](../../../apps/web/src/components/connected.tsx)

| Frontend alert or notice text | Source lines |
| --- | --- |
| Sign in to continue. | 125 |
| File uploaded and scan completed. | 182 |

### Cash records, deposits and move-outs

[Source](../../../apps/web/src/components/finance-workspace.tsx)

| Frontend alert or notice text | Source lines |
| --- | --- |
| Downloaded [value]. | 188, 207 |
| Cash receipt [value] posted and allocated. | 251 |
| Ordinary credit carryforward applied to open invoices. | 271 |
| Deposit [value] recorded. | 295 |
| Move-out financial closure completed and unit released. | 319 |

### Invoices

[Source](../../../apps/web/src/components/invoice-workspace.tsx)

| Frontend alert or notice text | Source lines |
| --- | --- |
| Invoice charge recorded. | 1416 |
| Invoice correction applied with retained history. | 1436 |
| Invoice correction request submitted for landlord approval. | 1436 |
| Invoice correction decision recorded. | 1462 |

### Leases

[Source](../../../apps/web/src/components/lease-workspace.tsx)

| Frontend alert or notice text | Source lines |
| --- | --- |
| Upload recorded. A clean scan is required before attachment. | 562 |
| Document scan completed. | 640 |
| Clean document attached to the lease. | 663 |
| Lease draft created. | 869 |
| Draft terms saved with history. | 872 |
| Prospective terms amendment recorded. | 875 |
| Linked renewal draft created. | 878 |
| Lease activated. Occupancy commitment recorded. | 896 |
| Lease draft cancelled. | 942 |
| Move-out review saved. Financial completion remains pending. | 987 |

### Notifications

[Source](../../../apps/web/src/components/notifications-workspace.tsx)

| Frontend alert or notice text | Source lines |
| --- | --- |
| SMS provider configuration saved ([value]). | 77 |
| Manual SMS notice queued and processed. | 95 |
| Reminder evaluation complete: generated=[value], sent=[value], suppressed=[value], failed=[value]. | 111 |
| Retry attempt executed. | 128 |

### Parking

[Source](../../../apps/web/src/components/parking-workspace.tsx)

| Frontend alert or notice text | Source lines |
| --- | --- |
| Parking booking created. | 162 |
| Parking booking [value]. | 180 |
| Parking payment recorded (Receipt [value]). | 208 |
| Parking settings updated for [value]. | 231 |
| Your parking slot is booked and active. | 781 |

### Platform administration and password

[Source](../../../apps/web/src/components/platform-admin-views.tsx)

| Frontend alert or notice text | Source lines |
| --- | --- |
| Platform administrator created. | 296 |
| [value] [value]. | 314 |
| Profile name updated. | 469 |
| New password and confirmation do not match. | 502 |
| Password changed successfully. | 520 |

### Plan billing and subscriptions

[Source](../../../apps/web/src/components/platform-billing.tsx)

| Frontend alert or notice text | Source lines |
| --- | --- |
| Plan order updated. | 182 |
| Plan "[value]" [value]. | 200 |
| Plan "[value]" updated. | 255 |
| Plan "[value]" created. | 289 |
| Plan "[value]" deleted. | 307 |
| Billing settings saved. | 775 |

### Platform enquiries

[Source](../../../apps/web/src/components/platform-enquiries.tsx)

| Frontend alert or notice text | Source lines |
| --- | --- |
| Enquiry marked as spam. | 109 |
| Enquiry updated. | 109 |

### Buildings

[Source](../../../apps/web/src/components/property-workspace.tsx)

| Frontend alert or notice text | Source lines |
| --- | --- |
| Building saved. Configure valid ownership before activation. | 1021 |
| Unit defaults saved. | 1033 |
| Ownership draft saved. Review and activate it separately. | 1105 |
| Ownership activated. Prior committed shares remain preserved. | 1121 |
| Building archived. Use the archive filter to view its history. | 1132 |
| Building deleted. | 1148 |
| Unit archived. | 1159 |
| Unit deleted. | 1174 |
| Reservation cancelled. | 1191 |
| Reservation created. | 1211 |

### Reports, expenses and approvals

[Source](../../../apps/web/src/components/reports-workspace.tsx)

| Frontend alert or notice text | Source lines |
| --- | --- |
| Expense authorized and posted (R-04). | 145 |
| Expense submitted for landlord approval (R-04). | 145 |
| Expense [value]. | 171 |
| Immutable report snapshot issued (rev [value], SHA-256 [value]…). | 193 |
| Downloaded [value]. | 215 |

### Support

[Source](../../../apps/web/src/components/support.tsx)

| Frontend alert or notice text | Source lines |
| --- | --- |
| Your message has been sent to the platform admin. | 28 |

### Tenant portal

[Source](../../../apps/web/src/components/tenant-portal.tsx)

| Frontend alert or notice text | Source lines |
| --- | --- |
| Your contact details were saved. | 82 |

### Tenants

[Source](../../../apps/web/src/components/tenant-workspace.tsx)

| Frontend alert or notice text | Source lines |
| --- | --- |
| National ID scan retried. | 539 |
| Tenant portal invitation created. | 639, 688 |
| Tenant status updated. | 793 |
| Tenant access or lifecycle change recorded. | 830 |

## API and contract messages

### account-contracts.ts

[Source](../../../apps/api/src/account-contracts.ts)

| Literal API response message | Source line |
| --- | --- |
| A valid timezone is required. | 7 |

### accounts.ts

[Source](../../../apps/api/src/accounts.ts)

| Literal API response message | Source line |
| --- | --- |
| Account administration is not configured. | 47 |
| Pricing is temporarily unavailable. | 60 |
| A valid Idempotency-Key is required. | 851 |
| This pricing request has different input. | 115 |
| Choose a configured currency. | 943 |
| Prices must match the currency precision. | 120 |
| This signup request has different input. | 136 |
| Unable to create this account. Sign in, reset your password or use your invitation if you already have access. | 137 |
| Malformed request path. | 161 |
| Plan access has ended. Contact the platform administrator. | 168 |
| This plan request has different input. | 181 |
| Choose an active plan. | 226 |
| This renewal request has different input. | 220 |
| This payment reference has already been recorded for this account. | 222 |
| Specify the agreed amount for a contact-only plan. | 235 |
| Reload the record before making this change. | 474 |
| The intended recipient cannot currently accept an invitation. | 485 |
| Co-owner access requires an ownership party and explicit property permissions. | 505 |
| An ownership-party access link is only used for an explicitly invited co-owner. | 516 |
| Duplicate permissions are not allowed. | 519 |
| Co-owners cannot receive tenant record or identity permissions. | 528 |
| Co-owner access must be read-only and restricted to explicitly selected properties. | 544 |
| Select an actual active or draft property. | 559 |
| Select an actual tenant record. | 570 |
| Select an actual property or lease for lease permissions. | 590 |
| Invoice permissions require an actual property or committed lease. | 610 |
| This permission is account-scoped. | 612 |
| Select a parent record for staff file permissions. | 617 |
| Co-owner access cannot cover the entire account. | 619 |
| This provisioning key has different input. | 705 |
| This key has different input. | 865 |
| The principal landlord already has access. | 1026 |
| This person already has an active membership or invitation. | 1034 |
| Only an active membership can be changed. | 1103 |
| This membership is already revoked. | 1169 |
| Only a pending invitation can be reissued. | 1216 |
| Invitation is invalid or expired. | 1295 |
| Use your existing password; this invitation cannot reset it. | 1303 |
| Choose a password for your new account. | 1306 |
| The invitation has been superseded. | 1319 |
| The operating landlord party is already recorded. | 1383 |
| An operating landlord or linked access party cannot be archived. | 1453 |
| A party with committed ownership history cannot be archived. | 1463 |
| The operating landlord party cannot be replaced here. | 1467 |
| Live invitation delivery must be configured at the release gate. | 1549 |

### auth.ts

[Source](../../../apps/api/src/auth.ts)

| Literal API response message | Source line |
| --- | --- |
| Too many attempts. Try again later. | 139 |
| Recovery link is invalid or expired. | 550 |

### billing-calculator.ts

[Source](../../../apps/api/src/billing-calculator.ts)

| Literal API response message | Source line |
| --- | --- |
| Enter a nonnegative decimal amount. | 6 |
| The amount exceeds configured currency precision. | 9 |
| Invalid monetary ratio. | 13 |
| Invalid billing calculation input. | 36 |
| Committed original anchor/cycle is required. | 42 |
| Valid committed effective terms and explicit proration are required. | 55 |
| Complete due-date configuration is required. | 61 |
| A one-time fixed or percentage rule is required. | 128 |
| Invalid fee percentage. | 130 |
| Invalid invoice balance. | 144 |

### billing-contracts.ts

[Source](../../../apps/api/src/billing-contracts.ts)

| Literal API response message | Source line |
| --- | --- |
| Charge must be positive. | 6 |
| End filter cannot precede start. | 55 |

### billing.ts

[Source](../../../apps/api/src/billing.ts)

| Literal API response message | Source line |
| --- | --- |
| Invoice history, canonical period, authority, precision or collectible balance prevents this change. | 102 |
| A concurrent change was detected. Refresh and retry. | 106 |
| Only issued invoices can be downloaded as an invoice PDF; void or waived records remain preserved in the invoice register. | 166 |
| A terminal invoice cannot acquire new charges. | 1103 |
| Enter a positive amount. | 1105 |
| This request already has a final decision. | 1152 |
| The invoice is already void or waived. | 1156 |
| No matching collectible line exists. | 1186 |
| An adjustment cannot make its collectible line negative. | 1204 |
| No collectible amount remains for this request. | 1217 |
| Terminal invoice history is immutable. | 1260 |

### commands.ts

[Source](../../../apps/api/src/commands.ts)

| Literal API response message | Source line |
| --- | --- |
| Idempotency-Key of 8–128 safe characters is required. | 23 |
| This idempotency key was used with a different request. | 30 |

### contracts.ts

[Source](../../../apps/api/src/contracts.ts)

| Literal API response message | Source line |
| --- | --- |
| If-Match with the expected record version is required. | 58 |

### crypto.ts

[Source](../../../apps/api/src/crypto.ts)

| Literal API response message | Source line |
| --- | --- |
| Invalid request verification token. | 132 |

### enquiries.ts

[Source](../../../apps/api/src/enquiries.ts)

| Literal API response message | Source line |
| --- | --- |
| Too many messages sent recently. Please try again in 15 minutes. | 108 |
| Daily message limit reached. Please try again tomorrow. | 119 |
| Assigned user must be an active platform administrator. | 279 |

### errors.ts

[Source](../../../apps/api/src/errors.ts)

| Literal API response message | Source line |
| --- | --- |
| Sign in again to continue. | 12 |
| This action is not permitted. | 13 |
| Record not found. | 14 |

### expenses.ts

[Source](../../../apps/api/src/expenses.ts)

| Literal API response message | Source line |
| --- | --- |
| Explicit confirmation (confirmed: true) is required to authorize a landlord-entered expense (R-04). | 136 |
| Unit does not belong to the specified property. | 156 |
| Supporting evidence file was not found in this account or failed security scanning. | 165 |
| Stale expense version; refresh before deciding. | 338 |
| Stale expense version; refresh before reversing. | 421 |

### files.ts

[Source](../../../apps/api/src/files.ts)

| Literal API response message | Source line |
| --- | --- |
| File exceeds the configured upload limit. | 73 |
| Lease documents use standard sensitivity; identity evidence belongs to the tenant record. | 97 |
| Tenant identity copies require identity sensitivity. | 109 |
| This upload is already finalized. | 220 |
| Uploaded byte size does not match the upload intent. | 226 |
| Uploaded checksum does not match the upload intent. | 228 |
| File content does not match the declared type. | 230 |
| Upload already exists; continue with completion. | 239 |
| Reload the file state before retrying. | 310 |
| This file has already been finalized. | 253 |
| Upload content is not available. | 258 |
| Stored content does not match the verified upload intent. | 265 |
| Unscanned private files require the MariaDB schema. | 304 |
| File is quarantined or unavailable. | 332 |
| Stored file integrity check failed. | 351 |

### http.ts

[Source](../../../apps/api/src/http.ts)

| Literal API response message | Source line |
| --- | --- |
| Request verification token required. | 261 |
| Provide a positive integer unitLimit. | 615 |

### jobs.ts

[Source](../../../apps/api/src/jobs.ts)

| Literal API response message | Source line |
| --- | --- |
| No queue transport is configured. | 94 |
| Queue transport is unavailable; durable outbox remains pending. | 96 |

### lease-contracts.ts

[Source](../../../apps/api/src/lease-contracts.ts)

| Literal API response message | Source line |
| --- | --- |
| Exclusive end must follow start. | 55 |
| Reservation ID and version are required together. | 70 |
| Vacating cannot precede notice. | 100 |

### lease-schedule.ts

[Source](../../../apps/api/src/lease-schedule.ts)

| Literal API response message | Source line |
| --- | --- |
| Schedule exceeds the supported calendar. | 36 |

### leases.ts

[Source](../../../apps/api/src/leases.ts)

| Literal API response message | Source line |
| --- | --- |
| This unit is already occupied or reserved for the selected dates. | 123 |
| This unit is already occupied. | 126 |
| The tenant's identity must be verified before activating this lease. | 128 |
| Building ownership must be active for the lease start date before activating. | 130 |
| The property, unit, and tenant must be active before activating. | 134 |
| Only scanned, clean lease documents can be attached. | 136 |
| The lease change conflicts with account, identity, terms, document or occupied/reserved unit history. | 139 |
| A concurrent change was detected. Refresh and retry. | 143 |
| Select a configured currency. | 356 |
| Amount exceeds configured currency precision. | 375 |
| Choose an active property and unit. | 443 |
| Choose an eligible tenant. | 451 |
| Activated lease terms require a prospective amendment. | 591 |
| Only a draft can be cancelled here; committed leases require controlled move-out. | 621 |
| Only a draft can be activated. | 651 |
| Choose the current reservation for this exact tenant and unit. | 666 |
| Activate a lease before appending an amendment. | 717 |
| A linked renewal starts exactly at the previous exclusive end; use an amendment for current terms. | 751 |
| Cancelled lease cannot acquire documents. | 805 |
| Only a committed lease can start move-out review. | 857 |
| Final charges, credit, advance, deposit and debt must be reviewed by the later financial modules. Lease closure is unavailable; occupancy remains protected. | 968 |

### notifications.ts

[Source](../../../apps/api/src/notifications.ts)

| Literal API response message | Source line |
| --- | --- |
| Eligible tenant required for notification | 358 |
| Only failed notifications can be retried | 647 |

### parking.ts

[Source](../../../apps/api/src/parking.ts)

| Literal API response message | Source line |
| --- | --- |
| End date cannot be earlier than start date. | 285 |
| Select an active tenant. | 302 |
| Set a parking rate per slot on this building before booking. | 331 |
| Only active parking bookings can be ended or cancelled. | 400 |

### payment-contracts.ts

[Source](../../../apps/api/src/payment-contracts.ts)

| Literal API response message | Source line |
| --- | --- |
| Advance requires a valid period. | 6 |
| Amount must be positive. | 84 |
| Deduction and refund require a reason. | 61 |
| Receipt requires cash method. | 61 |
| Source and destination lease must differ. | 84 |
| End filter cannot precede start. | 149 |

### payments.ts

[Source](../../../apps/api/src/payments.ts)

| Literal API response message | Source line |
| --- | --- |
| Payments can only be recorded on active or closed billable leases. | 151 |
| Payment amount must be positive. | 156 |
| Advance payment requires designated advance period. | 216 |
| Total manual allocations exceed payment amount. | 240 |
| Cannot allocate to non-issued invoice. | 257 |
| Payment is already reversed. | 724 |
| Renewal deposit transfer requires matching currencies. | 934 |
| Renewal deposit transfer must be for the same tenant. | 937 |
| Move-out is already completed. | 1072 |
| Actual vacating date must be recorded before move-out completion. | 1074 |
| Unit inspection must be ready and keys returned before move-out completion. | 1077 |
| Online payment provider integration is disabled for this launch release. Cash recording only. | 1168 |

### plan-features.ts

[Source](../../../apps/api/src/plan-features.ts)

| Literal API response message | Source line |
| --- | --- |
| Contact the platform administrator to configure your subscription. | 42 |
| Your subscription has ended. Contact the platform administrator to resume changes. | 65 |
| Select an available self-service plan. | 76 |
| The selected interval has no published price. | 78 |

### platform-admin.ts

[Source](../../../apps/api/src/platform-admin.ts)

| Literal API response message | Source line |
| --- | --- |
| A user with this email address already exists. | 169 |
| You cannot revoke your own platform administrator access. | 200 |
| Current password is incorrect. | 248 |
| New password must be different from your current password. | 250 |

### platform-billing.ts

[Source](../../../apps/api/src/platform-billing.ts)

| Literal API response message | Source line |
| --- | --- |
| Non-contact plans require both monthly and yearly prices. | 104 |
| orderedIds must include every plan exactly once. | 394 |

### properties.ts

[Source](../../../apps/api/src/properties.ts)

| Literal API response message | Source line |
| --- | --- |
| Reload the record before making this change. | 102 |
| Archived records cannot be changed. | 105 |
| The effective interval overlaps another committed record. Reload and choose a nonconflicting interval. | 114 |
| This record already exists. Unit names must be unique within a property. | 118 |
| The change conflicts with protected ownership, currency, reservation or account history. | 120 |
| A concurrent change was detected. Refresh and retry with the same request. | 124 |
| Select a configured currency. | 508 |
| The amount exceeds the currency decimal precision. | 511 |
| This unit has lease, reservation, or expense history and cannot be deleted. Archive it instead. | 687 |
| This property has units, leases, financial records, or files and cannot be deleted. Remove unused units first or archive the property instead. | 759 |
| Committed ownership shares cannot be rewritten. | 868 |
| Select active ownership parties from this account. | 887 |
| Only drafts can be activated. | 944 |
| Positive shares must total exactly 100% and include the operating landlord. | 960 |
| A successor must prospectively close an active earlier arrangement. | 980 |
| Activate the property before reserving a unit. | 1082 |
| Reservation expiry must be in the future. | 1091 |
| Ownership must cover the reservation start date. | 1100 |
| This reservation has already ended. | 1192 |

### property-contracts.ts

[Source](../../../apps/api/src/property-contracts.ts)

| Literal API response message | Source line |
| --- | --- |
| A real calendar date is required. | 2 |
| Shares must be positive and at most 100%. | 65 |
| Each ownership party must be distinct. | 65 |
| End date must follow start date. | 109 |
| Previous arrangement and version are required together. | 98 |

### queue.ts

[Source](../../../apps/api/src/queue.ts)

| Literal API response message | Source line |
| --- | --- |
| Database cron mode does not publish directly; scheduled processing owns the outbox. | 15 |
| Queue transport is closed. | 70 |
| BullMQ/Redis runtime is not installed or configured. | 127 |

### reports.ts

[Source](../../../apps/api/src/reports.ts)

| Literal API response message | Source line |
| --- | --- |
| periodEnd must be on or after periodStart. | 1229 |
| supersedesReason is required when issuing a linked revision of an existing report (R-06). | 1232 |
| Revision must match the reportType of the superseded report. | 1257 |

### storage.ts

[Source](../../../apps/api/src/storage.ts)

| Literal API response message | Source line |
| --- | --- |
| Private file storage is unavailable. | 58 |
| File scanning is unavailable; the file remains quarantined. | 162 |
| File scanning returned an invalid result; the file remains quarantined. | 205 |

### tenant-contracts.ts

[Source](../../../apps/api/src/tenant-contracts.ts)

| Literal API response message | Source line |
| --- | --- |
| Preferred channel needs its contact. | 33 |
| A usable contact is required. | 33 |
| Enter a usable identifier. | 82 |

### tenant-crypto.ts

[Source](../../../apps/api/src/tenant-crypto.ts)

| Literal API response message | Source line |
| --- | --- |
| Protected identity encryption is not configured. | 5 |

### tenants.ts

[Source](../../../apps/api/src/tenants.ts)

| Literal API response message | Source line |
| --- | --- |
| Tenant administration is not configured. | 48 |
| Reload the tenant record before making this change. | 106 |
| Archived tenant records cannot be changed. | 126 |
| A matching record already exists in this landlord account. | 135 |
| The change conflicts with protected tenant identity, account or file history. | 137 |
| A concurrent change was detected. Refresh and retry. | 141 |
| This identifier is already recorded in this landlord account. | 459 |
| Verify the current identity revision. | 612 |
| Exception expiry must be in the future. | 681 |
| This exception is already revoked. | 750 |
| Attach the copy to the current identity revision. | 817 |
| An available private identity copy for this tenant is required. | 825 |
| Use the tenant profile contact email for the invitation. | 893 |
| Revoke existing portal access before inviting a different identity. | 901 |
| No active or pending portal access remains. | 1025 |
| Invitation is invalid or expired. | 1057 |
| Use the existing password; this invitation cannot reset it. | 1121 |
| Choose a password for your new account. | 1124 |
