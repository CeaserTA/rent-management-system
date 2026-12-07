# 6. Terminology — literal interface register

Quoted text is written as it appears in source. `[value]` stands for a generated value, such as a tenant name. The main report identifies terminology and status differences, including labels assembled by the formatter.

## Phase 4–6 plain-language updates

| Previous baseline label | Current label (Phases 4–6) | Notes |
| --- | --- | --- |
| Create lease | New lease | List button and drawer title (`Save & activate` / `Save as draft`) |
| Tenancy / Tenancy / lease / Tenancy / allocations | Lease / Lease / allocations | Landlord screens; internal identifiers unchanged |
| Property / Properties (reports, PDFs, API errors) | Building / Buildings | Internal identifiers unchanged |
| Ownership-Share Attribution (R-06 / R-08) | Ownership-share attribution | Policy codes `R-04`, `R-06`, `R-08` removed from UI |
| Lease end date (exclusive) / End date (exclusive) | Lease ends on | Helper: “The last day of the lease.” Converted ±1 day to/from API `endExclusive` |
| Due day in period-start month | Rent due on day | Lease terms |
| Grace days / Grace period | Days before rent is late | Lease terms and summary |
| Proration rule | Partial first month | Lease terms and invoice PDF |
| Actual days | Charge for days used | Proration option and summary |
| No proration | Charge full rent | Proration option and summary |
| Agreed advance periods | Months paid in advance | Lease terms |
| Collectible / Collectible balance / Current collectible | Amount due / Current amount due | Invoices list, detail, and PDF |
| Ordinary credit carryforward | Overpayment credit | Payment drawer and summaries |
| Authorized deduction | Deduct from deposit | Deposits entry and formatter |
| Residual debt disposition | Unpaid balance at move-out | Options: `None, fully paid`, `Keep as debt owed`, `Write off` |
| Settled (no payment) | Nothing to pay | Invoice filter, status badge, and formatter |
| Lease unit | Unit | Lease form |
| Issue immutable snapshot / Copy checksum / SHA-256 | Moved under **Advanced** on Reports | Action: `Save a locked copy of this report` |
| Blocked (infected file) | Blocked: virus found | Plus clear reasons for scanner errors/unavailability |
| Quarantined | Held for review | File scan badge and API conflict message |

### Public sign-in preview dialog — account-dialog.tsx

[Source](../../../apps/landing/src/components/account-dialog.tsx)

| Literal interface text | Source lines |
| --- | --- |
| (draft) | 79 |
| Back to the page | 69 |
| Checking your details | 90 |
| Close dialog | 58 |
| Draft plan preference | 79 |
| Email address | 75 |
| Full name | 74 |
| Hide password | 84 |
| Password | 81 |
| Phone number | 77 |
| Show password | 84 |
| you@example.com | 75 |
| Your full name | 74 |
| Your password | 83 |
| Your phone number | 77 |

### Public website — contact-section.tsx

[Source](../../../apps/landing/src/components/contact-section.tsx)

| Literal interface text | Source lines |
| --- | --- |
| +256 700 000 000 | 223 |
| Already have an account? | 129 |
| Company or property (optional) | 234 |
| e.g. 150 | 249 |
| e.g. 24 | 249 |
| Email address | 204 |
| Enterprise sales | 165 |
| Full name | 190 |
| General enquiry | 158 |
| How can we help? | 263 |
| Message | 261 |
| Message received. | 142 |
| Number of units (optional) | 247 |
| Phone (optional) | 221 |
| Plans, onboarding & Enterprise | 120 |
| Portfolio or building name | 236 |
| Send another message | 144 |
| Tell us about your portfolio size and requirements... | 263 |
| Website | 176 |
| you@example.com | 206 |
| Your full name | 192 |

### Public website — finance-preview.tsx

[Source](../../../apps/landing/src/components/finance-preview.tsx)

| Literal interface text | Source lines |
| --- | --- |
| Cash records screenshot; scroll horizontally to view all columns | 12 |
| View full-size cash records screenshot in a new tab | 13 |
| View full-size dashboard statistics in a new tab: cash received UGX 2,000,000, outstanding rent UGX 0, occupancy 17%, authorized expenses UGX 250,000. | 8 |

### Public website — landing-page.tsx

[Source](../../../apps/landing/src/components/landing-page.tsx)

| Literal interface text | Source lines |
| --- | --- |
| A clear record of the rent. | 16 |
| Account | 108 |
| All the moving parts. One connected system. | 65 |
| Answers when you need them. | 19 |
| Back to top | 110 |
| Building | 89 |
| Buildings & people | 23 |
| Cash payment | 91 |
| Close navigation | 42 |
| Connect tenant and lease | 90 |
| Contact | 38 |
| Contact us | 107 |
| Every building. Every unit. | 14 |
| Explore the features | 56 |
| FAQs | 38, 97 |
| Features | 38, 106 |
| Footer navigation | 105 |
| Get started free | 41, 45, 55, 101, 108 |
| Give your rentals a place to come together. | 101 |
| Help & FAQs | 107 |
| How it works | 38, 106 |
| Identify the rental | 89 |
| Keep the money in view. | 17 |
| Know what’s due. Record what’s paid. | 83 |
| Lease | 90 |
| Main navigation | 38 |
| Mobile navigation | 45 |
| One rental. A connected set of records. | 87 |
| Open navigation | 42 |
| Ownership & insights | 25 |
| Platform admin | 108 |
| Pricing | 38, 106 |
| Product | 106 |
| Receipt / record | 91 |
| Record rent and receipt | 91 |
| Rent & finances | 24 |
| Rent invoice | 91 |
| Rent Management System home | 37, 104 |
| Run every building, tenant and rent payment from one place. | 52 |
| Sign in | 40, 45, 108 |
| Skip to content | 34 |
| Support | 107 |
| Tenant | 90 |
| Tenants and leases, together. | 15 |
| Unit | 89 |
| View pricing preview | 83 |
| Work solo. Or share the work. | 18 |

### Public website — public-pricing.tsx

[Source](../../../apps/landing/src/components/public-pricing.tsx)

| Literal interface text | Source lines |
| --- | --- |
| Annually | 117 |
| Billing period | 113 |
| Contact sales | 178 |
| Find the right plan for your rentals. | 94 |
| Get started free | 102 |
| Monthly | 114 |

### Settings, Team & access and account administration — account-administration.tsx

[Source](../../../apps/web/src/components/account-administration.tsx)

| Literal interface text | Source lines |
| --- | --- |
| Account | 159 |
| Account administration | 123 |
| Account name | 404, 449 |
| Account permissions | 697 |
| Accountant | 677 |
| Action | 171, 290, 358 |
| Actions | 245 |
| Active | 556 |
| Add ownership party | 318, 494 |
| Add the people or companies that own your buildings to assign ownership shares. | 329 |
| Address | 544 |
| Archived | 557 |
| Assistant | 676 |
| Calendar / timezone | 205 |
| Choose a party | 684 |
| Co-owner | 678 |
| Confirm revocation | 473 |
| Contact | 348 |
| Copy setup link | 138 |
| Create account and invitation | 384 |
| Create invitation | 624 |
| Create landlord account | 154, 379 |
| Currency | 161 |
| Default currency | 570 |
| Dismiss link | 145 |
| Edit landlord profile | 194, 428 |
| Edit member permissions | 614 |
| Edit ownership party | 494 |
| Edit party | 361 |
| Edit permissions | 252 |
| Email | 533 |
| Email delivery is queued by default. A setup link will also be shown here for copying and sharing. Local development stores email in the development mailbox. | 423 |
| Expires | 288 |
| Generate setup link | 174 |
| Grant only the access this person needs. Co-owner access requires an explicit building selection. | 817 |
| Invitations | 278 |
| Invitations you send to team members appear here with their status. | 279 |
| Invite an accountant, assistant or co-owner to give them limited access. | 226 |
| Invite member | 216, 614 |
| Landlord accounts | 125, 151 |
| Landlord legal name | 413 |
| Landlord party type | 416 |
| Landlord profile | 190 |
| Landlord setup link | 136 |
| Legal name | 519 |
| Locale | 206, 580 |
| Manage plan | 173 |
| Member email | 655 |
| Member name | 652 |
| Member role | 660 |
| Name | 337 |
| Open setup link | 144 |
| Organization | 419, 530 |
| Other details | 203 |
| Ownership parties | 313 |
| Ownership-party profile | 682 |
| Party status | 554 |
| Party type | 527 |
| Person | 234, 418, 529 |
| Phone | 541 |
| Principal email | 410 |
| Principal landlord | 160 |
| Principal name | 407 |
| Provision account | 127 |
| Recipient | 285 |
| Record permissions | 732 |
| Reissue invitation | 293 |
| Revocation reason | 487 |
| Revoke access | 263 |
| Revoke member access | 468 |
| Role | 242, 286 |
| RWF | 574 |
| Save permissions | 624 |
| Status | 163, 243, 287, 356 |
| Team & access | 212 |
| This is the operating landlord's ownership-party record. | 548 |
| Timezone | 577 |
| UGX | 572 |
| USD | 573 |

### Account subscription editor — account-plan-editor.tsx

[Source](../../../apps/web/src/components/account-plan-editor.tsx)

| Literal interface text | Source lines |
| --- | --- |
| ( ) | 143, 205 |
| Amount (optional — uses plan price if blank) | 158 |
| Assign plan / override | 97 |
| Billing interval | 149, 211 |
| e.g. MOMO-2026-00412 | 156 |
| Monthly | 151, 213 |
| Payment reference | 155 |
| Plan | 140, 202 |
| Reason | 230 |
| Reason / note | 169 |
| Record payment & activate/renew | 111 |
| Record payment & renew | 86 |
| Remove unit limit override (revert to plan limit) | 226 |
| Save plan assignment | 174 |
| Unit limit override (optional) | 161, 217 |
| Verified manual payment | 170 |
| Yearly | 152, 214 |

### Sign-in, signup and recovery — application.tsx

[Source](../../../apps/web/src/components/application.tsx)

| Literal interface text | Source lines |
| --- | --- |
| Activity & audit | 71 |
| Approvals | 66 |
| Back to overview | 231 |
| Back to sign in | 605 |
| Back to the website | 685 |
| Billing preference | 651 |
| Buildings | 59 |
| Cash records | 63 |
| Close navigation | 313, 332 |
| Confirm password | 629 |
| Create landlord account | 600 |
| Dashboard | 58 |
| Deposits | 64 |
| Email address | 625, 658, 677 |
| Expenses | 65 |
| Find a building, tenant or record | 529 |
| Forgot password? | 679 |
| Full name | 657 |
| Get started free | 681 |
| Got it | 564 |
| Invoices | 62 |
| Landlord account | 341 |
| Landlord accounts | 74 |
| Leases | 61 |
| Main navigation | 319 |
| Monthly | 653 |
| Move-outs | 67 |
| My profile | 73 |
| New password | 628 |
| No matching records | 547 |
| Notifications | 69 |
| Open navigation | 420 |
| Open workspace guide | 391 |
| Page not found | 288 |
| Password | 660, 678 |
| Phone number | 659 |
| Plan | 646 |
| Preview as | 478 |
| Preview data unavailable | 181 |
| Preview role | 480 |
| Rental | 586 |
| Reports | 68 |
| Request reset link | 608 |
| Restore sample data | 185 |
| Retry connection | 497 |
| Save new password | 608 |
| Search workspace | 442 |
| Search your workspace | 524 |
| Settings | 72 |
| Sign in | 662, 666, 668 |
| Skip to content | 309 |
| Start free trial | 639 |
| Start typing… | 530 |
| Start your free trial | 636 |
| Team & access | 70 |
| Tenants | 60 |
| This landlord account is suspended | 221 |
| This page is unavailable for your role | 228 |
| Try again | 184 |
| Use the account and role selectors to review the frontend. They are preview tools; real authorization and integrations will be built later. | 560 |
| View notifications | 450 |
| Yearly (2 months free) | 654 |
| you@example.com | 625, 677 |
| Your rental workspace | 551 |
| Your session has ended. Sign in to continue. | 667 |

### Activity & audit — connected-audit.tsx

[Source](../../../apps/web/src/components/connected-audit.tsx)

| Literal interface text | Source lines |
| --- | --- |
| Activity | 31 |
| Changes to buildings, tenants, leases and payments will be listed here as they happen. | 25 |
| Date | 33 |
| Reason | 34 |
| Recent activity | 22 |
| Record | 32 |
| Refresh activity | 23 |

### Accept invitation — connected-invitation.tsx

[Source](../../../apps/web/src/components/connected-invitation.tsx)

| Literal interface text | Source lines |
| --- | --- |
| Accept invitation | 87, 121 |
| Back to sign in | 155 |
| Confirm account password | 140 |
| Join your landlord account | 60 |
| Join your tenant portal | 60 |
| New account password | 130 |
| Sign in to accept | 114 |
| Sign in to your account | 72 |
| Use a different account | 94 |

### Connected workspace and Settings — connected.tsx

[Source](../../../apps/web/src/components/connected.tsx)

| Literal interface text | Source lines |
| --- | --- |
| · | 331 |
| Action | 636 |
| Active unit limit ( / ): You are nearing your unit limit. Existing units, tenants, invoices, and payments remain unaffected; contact the platform administrator to upgrade before adding more units. | 281 |
| Authorized landlord account | 320 |
| Authorized parent record | 388 |
| Choose a test document | 405 |
| Choose an account | 329 |
| Choose an authorized landlord account from the sidebar. | 302 |
| Choose the landlord account you want to work in. You only see records you have been authorized to access. | 269 |
| Connected | 360 |
| Connected account | 691 |
| Connection status | 357 |
| Dismiss trial banner | 674 |
| Download | 448, 451 |
| File | 427 |
| Invoices | 317 |
| Open frontend sample preview | 703 |
| Platform administration | 690 |
| Private files | 383 |
| Review pending expense requests here. Invoice correction requests are available in . | 315 |
| Revoke | 639 |
| Scan result | 440 |
| Session | 623 |
| Sign in | 220, 294 |
| Sign out | 693 |
| Status | 632 |
| Subscription past due (read-only): Your subscription period has ended. Existing records remain visible; contact the platform administrator to renew and resume changes. | 276 |
| Support workspace | 312 |
| This account plan does not currently include your workspace access. Contact the landlord or platform administrator. Your sign-in and account security remain available. | 285 |
| Try again | 221 |
| Upload a PDF, JPG or PNG above. Files can be downloaded once the safety scan is clean. | 419 |
| View plan access | 681 |
| Your access ended . | 679 |
| Your account | 264 |
| Your plan | 680 |
| Your session | 217 |
| Your sessions | 617 |

### Cash records, deposits and move-outs — finance-workspace.tsx

[Source](../../../apps/web/src/components/finance-workspace.tsx)

| Literal interface text | Source lines |
| --- | --- |
| 0 | 372, 683 |
| Action | 631 |
| Actual vacating date | 812 |
| All leases | 489 |
| All statuses | 512 |
| Amount | 619, 682, 758 |
| Apply ordinary credit | 417 |
| Authorized deduction | 678 |
| Before completing financial closure, record inspection readiness and key handover on the page and settle any held balance on the page. | 870 |
| Carry as residual debt | 827 |
| Cash amount | 371 |
| Cash records | 429 |
| Clear filters | 566 |
| Clear or adjust the filters above to see all recorded receipts. | 551 |
| Closure reason | 832 |
| Complete financial move-out | 853 |
| Deposit entry | 669 |
| Deposit ledger entries | 733 |
| Deposits | 882 |
| Download receipt PDF | 634 |
| Entry | 741 |
| Export | 439 |
| Export payments CSV | 446 |
| Export payments PDF | 453 |
| Final settlement and key handover verified | 833 |
| Lease | 357, 474, 655, 793 |
| Leases | 872 |
| Method | 611 |
| Move-out financial closure | 787 |
| No deposit ledger available for this lease | 774 |
| None (fully settled) | 826 |
| Notes | 396 |
| Optional payment note | 397 |
| Optional receipt ref | 389 |
| Payment status | 497 |
| Posted | 513 |
| Reason | 693, 754 |
| Reason for deposit entry | 694 |
| Receipt | 573 |
| Receipt (cash) | 677 |
| Received date | 382 |
| Record a deposit receipt, deduction or refund above to update the held balance. | 734 |
| Record cash payment | 352, 409 |
| Record deposit entry | 712 |
| Recorded | 750 |
| Reference | 388 |
| Refresh payments | 434 |
| Refund | 679 |
| Residual debt disposition | 818 |
| Reversed | 514 |
| Search receipt #, tenant, building or reference… | 551 |
| Security deposits | 650 |
| Select a lease to view deposits | 774 |
| Select lease… | 363, 661, 804 |
| Status | 615 |
| Tenancy / allocations | 585 |
| Use Record cash payment above when you receive rent in cash. Issued bills live on the Invoices page. | 551 |
| Write off (landlord approved) | 828 |

### Invoices — invoice-workspace.tsx

[Source](../../../apps/web/src/components/invoice-workspace.tsx)

| Literal interface text | Source lines |
| --- | --- |
| · · | 1577 |
| Action | 640, 1212, 1364 |
| Active leases automatically register background billing schedules here. You can also trigger an account-wide billing check manually. | 1309 |
| Add invoice charge | 701, 1401 |
| Adjust a collectible line | 1565 |
| Adjusted | 945 |
| Adjustment | 1005 |
| All documents | 462 |
| All due statuses | 507 |
| All payment statuses | 484 |
| Approve invoice correction | 1217, 1446 |
| Approved adjustments | 974 |
| Billing cycle | 1116 |
| Billing period | 1059 |
| Billing runs | 356, 1305 |
| Billing schedule | 857 |
| Calculated rent for period | 1047 |
| Calculation | 61 |
| Calculation snapshot loading | 1144 |
| Calendar / timezone | 1112 |
| Cash records | 902 |
| Charge description | 1419 |
| Choose a line | 1575 |
| Clear filters | 588 |
| Collectible | 617 |
| Committed terms reference | 1132 |
| Confirm billing run | 1483 |
| Confirm correction decision | 1451 |
| Confirm invoice charge | 1406 |
| Confirm invoice correction | 1551 |
| Continue with the next lease batch | 1511 |
| Correct invoice | 1542 |
| Correction type | 1563 |
| Current collectible | 958 |
| Decision reason | 1468 |
| Document | 447 |
| Download [value] PDF | 656 |
| Download invoice PDF | 737 |
| Download PDF for [value] | 656 |
| Due | 882 |
| Due status | 492 |
| Due today | 509 |
| End date [value] is not included | 606 |
| End date is not included in this billing period | 869 |
| Event | 1257 |
| Export | 388 |
| Export register CSV | 395 |
| Export register PDF | 402 |
| Grace ends | 886 |
| History | 62 |
| I confirm this invoice action. | 1609 |
| In grace period | 510 |
| Invoice | 599 |
| Invoice balance breakdown | 834 |
| Invoice correction reason | 1592 |
| Invoice correction requests | 1162 |
| Invoice history | 1249 |
| Invoice line to adjust | 1573 |
| Invoices | 554 |
| Invoices and billing runs | 338 |
| Invoices workspace | 327 |
| Issuance, added charges, late fees, and approved corrections appear here. | 1250 |
| Issued | 463 |
| Issued rent, additional charges, and late fees appear here. | 931 |
| Last completed | 1351 |
| Late fee rule | 1076 |
| Line item | 938 |
| Line items | 60 |
| My invoices | 327 |
| My rent invoices | 554 |
| Next check | 1356 |
| No balance due | 512 |
| Original amount | 953 |
| Original anchor | 1124 |
| Other details | 1109 |
| Outcome | 1360 |
| Overdue | 511 |
| Paid | 487 |
| Partly paid | 486 |
| Payment status | 469 |
| PDF | 656 |
| Period end | 868 |
| Period index | 1120 |
| Period start | 864 |
| Posted | 878, 1001 |
| Proration | 1066 |
| Reason / details | 1267 |
| Recorded | 1261 |
| Recorded allocations | 848 |
| Refresh invoices | 385 |
| Reject invoice correction | 1227, 1446 |
| rent | 1037 |
| Rent invoices | 339 |
| Request | 1172 |
| Request invoice correction | 1542 |
| Retry billing | 1368 |
| Review in History | 813 |
| Rounding rule | 1128 |
| Run contractual billing | 1475 |
| Run eligible billing | 413, 592, 1315 |
| Run lease billing | 1380 |
| Run this lease billing | 724 |
| Scheduled issue | 874 |
| Search invoice #, tenant, building or unit… | 563 |
| Select an invoice to inspect | 1281 |
| Selected invoice sections | 752 |
| Settled (no payment) | 488 |
| Status | 626, 1344 |
| Status / target | 1181 |
| Summary | 59 |
| Target line | 980 |
| Tenancy / lease | 1321 |
| Unpaid | 485 |
| Unpaid late fees | 844 |
| Unpaid other charges | 840 |
| Unpaid rent | 836 |
| Upcoming | 508 |
| Void | 464 |
| Void invoice | 1566 |
| Waive invoice balance | 1567 |
| Waive remaining late fee | 1568 |
| Waived | 465 |
| Your rent invoices will appear here once issued under an active lease. | 563 |

### Dashboard — landlord-dashboard.tsx

[Source](../../../apps/web/src/components/landlord-dashboard.tsx)

| Literal interface text | Source lines |
| --- | --- |
| [value], [value]. | 87 |
| Add building | 130 |
| Amount | 138 |
| Authorized expenses | 102 |
| Awaiting approval | 113 |
| Building | 136 |
| Building performance | 120 |
| Cash collection | 105 |
| Cash received | 99 |
| Cumulative posted cash receipts for the selected month, from account reports | 152 |
| Dashboard currency | 89 |
| Date received | 137 |
| Lease end dates | 112 |
| Message follow-up | 114 |
| Method | 139 |
| Needs your attention | 109 |
| No buildings in this currency | 130 |
| Occupancy | 101 |
| Outstanding invoices | 111 |
| Outstanding rent & charges | 100 |
| Receipt | 134 |
| Recent cash receipts | 132 |
| Record cash | 90 |
| Report month | 93 |
| Retry dashboard | 96 |
| Tenant | 135 |
| View all receipts | 132 |
| View buildings | 121 |

### Navigation — landlord-layout.tsx

[Source](../../../apps/web/src/components/landlord-layout.tsx)

| Literal interface text | Source lines |
| --- | --- |
| · | 94 |
| Activity & audit | 29 |
| Approvals | 23 |
| Authorized landlord account | 91 |
| Buildings | 15 |
| Cash records | 20 |
| Choose an account | 93 |
| Close navigation | 82, 88 |
| Dashboard | 14, 117 |
| Deposits | 21 |
| Expenses | 22 |
| Find a workspace page | 130 |
| Invoices | 19 |
| Landlord workspace | 97 |
| Leases | 18 |
| Main navigation | 83 |
| Move-outs | 24 |
| Notifications | 26 |
| Open navigation | 116 |
| Parking | 16 |
| Platform administration | 104 |
| Reports | 25 |
| Search workspace | 121 |
| Search your workspace | 129 |
| Settings | 30 |
| Sign out | 108 |
| Skip to content | 81 |
| Support | 27 |
| Team & access | 28 |
| Tenants | 17 |
| View notifications | 122 |
| Workspace guidance | 107 |
| Your rental workspace | 134 |

### Leases — lease-workspace.tsx

[Source](../../../apps/web/src/components/lease-workspace.tsx)

| Literal interface text | Source lines |
| --- | --- |
| · | 1138 |
| Action | 382, 603 |
| Activity history | 740 |
| Actual days | 1295 |
| Actual vacating | 792 |
| Actual vacating date | 1004 |
| Agreed advance periods | 1298 |
| Agreed security deposit | 1235 |
| All statuses | 284 |
| Amendment effective date | 1155 |
| Any end date | 290 |
| Attach clean document | 657 |
| Billing cycle | 1214 |
| Billing period | 496 |
| Building | 1108 |
| Building ownership coverage and unit availability are checked when this activation runs. | 905 |
| Calendar / timezone | 955 |
| Choose a billing cycle | 1222 |
| Choose a building | 1118 |
| Choose a proration rule | 1293 |
| Choose a rule | 1279 |
| Choose an authorized tenant | 1099 |
| Clear filters | 299, 340 |
| Confirm draft cancellation | 935 |
| Confirm lease activation | 890 |
| Create a lease draft to agree rent, deposit terms and occupancy dates for a tenant and unit. | 317 |
| Create lease | 302, 344 |
| Create lease draft | 1058 |
| Creation, activation, amendments and document attachments appear here. | 741 |
| Cycle / proration | 717 |
| Dates | 362 |
| Details | 819 |
| Do not convert a reservation | 911 |
| Document | 590 |
| Documents | 251 |
| Download lease document | 608 |
| Due day in period-start month | 1243 |
| Ends on or before | 290 |
| Event | 748 |
| Financial completion is unavailable here until final charges, credit, advance, deposit, authorization and remaining debt are settled on the page. The unit remains protected from false vacancy until closed. | 822 |
| Fixed amount once after grace | 1281 |
| Grace days | 1253, 1266 |
| History | 253 |
| I confirm these lease details. | 1344 |
| Inspection / repairs readiness | 1012 |
| Inspection or repairs required | 1014 |
| Inspection status | 800 |
| Intended vacating | 788 |
| Intended vacating date | 998 |
| Invoices | 446 |
| Issue / due / grace | 508 |
| Issued periods keep their original terms. This amendment applies to future periods from the effective date. | 1162 |
| Keys returned | 806, 1018 |
| Late fee fixed amount | 1286 |
| Late fee percentage | 1286 |
| Lease documents | 538 |
| Lease end date (exclusive) | 1176 |
| Lease list | 312 |
| Lease reference | 962 |
| Lease start date | 1169 |
| Lease tenant | 1097 |
| Lease terms history | 690 |
| Lease unit | 1126 |
| Leases workspace | 264 |
| Month-end rule | 957 |
| Move-out | 254 |
| Move-out review | 779 |
| Move-outs | 825 |
| My leases | 264 |
| No late fee | 1280 |
| No move-out review recorded yet | 839 |
| No proration | 1294 |
| Notice date | 784, 990 |
| One-time late fee rule | 1277 |
| Open-ended if left blank | 1176 |
| Operational notes | 1022 |
| Optional until vacated | 1004 |
| Other details | 953 |
| Percentage of unpaid rent once after grace | 1282 |
| Preview rent | 519 |
| Private lease document | 544 |
| Proration rule | 1291 |
| Reason | 758 |
| Reason for lease change | 1336 |
| Record move-out review | 844, 968 |
| Recorded | 752 |
| Refresh leases | 300 |
| Rent | 726 |
| Rent per billing period | 1232 |
| Rent periods appear here from the lease start date and billing cycle. | 461 |
| Rent schedule | 249 |
| Rent schedule preview | 442 |
| Reservation to convert | 909 |
| Retry document scan | 622 |
| Review item | 814 |
| Review lease activation | 885 |
| Reviewed and ready | 1015 |
| Revision / effective from | 702 |
| Save future amendment | 1072 |
| Save move-out review | 973 |
| Saved initial terms and future amendments appear here. | 695 |
| Scan / status | 592 |
| Search tenant, building or unit… | 317 |
| Security deposit | 731 |
| Signed agreements and addenda attached by your landlord will appear here. | 580 |
| Status | 275, 378, 816 |
| Summary | 248 |
| Tenancy | 351 |
| Upload a signed lease agreement or addendum above to scan and attach it. | 580 |
| Your active lease agreement will appear here once shared by your landlord. | 317 |
| Your lease agreements | 312 |

### Lease actions menu — lease-actions-menu.tsx

[Source](../../../apps/web/src/components/leases/lease-actions-menu.tsx)

| Literal interface text | Source lines |
| --- | --- |
| Activate lease | 28 |
| Amend future terms | 38 |
| Cancel draft | 22 |
| Create linked renewal | 36 |
| Edit draft terms | 31 |
| Other details | 19 |
| Record move-out review | 42 |

### Lease detail sheet — lease-detail-sheet.tsx

[Source](../../../apps/web/src/components/leases/lease-detail-sheet.tsx)

| Literal interface text | Source lines |
| --- | --- |
| Close lease details | 54 |
| Lease details unavailable | 100 |
| Lease sections | 61 |
| Loading lease details | 97 |

### Notifications — notifications-workspace.tsx

[Source](../../../apps/web/src/components/notifications-workspace.tsx)

| Literal interface text | Source lines |
| --- | --- |
| +256700000001 | 169, 198 |
| Action | 272 |
| Active | 182 |
| Approved test numbers | 168 |
| Disabled | 157, 183 |
| e.g. ESTATE | 161 |
| Event | 241 |
| Manual SMS message | 205 |
| Message | 250 |
| Notifications & reminders | 140 |
| Recipient phone | 197 |
| Rent reminder or notice text | 206 |
| Rent reminders and payment receipts sent to you will appear here. | 228 |
| Rent reminders, receipts and manual messages will be listed here once sent. | 228 |
| Retry | 275 |
| Run due reminders now | 189 |
| Save SMS config | 186 |
| Search phone or message… | 228 |
| Send manual SMS | 217 |
| Sender ID | 160 |
| SMS Provider Driver | 153 |
| Status | 176, 254 |
| Test mode (approved numbers only) | 155 |
| Web service connection | 156 |
| Your notifications | 140 |

### Parking — parking-workspace.tsx

[Source](../../../apps/web/src/components/parking-workspace.tsx)

| Literal interface text | Source lines |
| --- | --- |
| ( ) | 506 |
| ( available · /mo) | 736 |
| ( of available) | 497 |
| Action | 460 |
| Actions | 382 |
| Active Bookings | 274 |
| Amount | 426 |
| Amount ([value]) | 556 |
| Available | 449 |
| Available Slots | 276 |
| Bank transfer | 569 |
| Billing period | 562 |
| Book a parking slot | 726 |
| Book Parking | 253 |
| Book parking slot | 479 |
| Book Parking Slot | 677 |
| Booked | 447 |
| Booking end date (optional) | 529 |
| Booking start date | 526 |
| Building | 445, 486, 714, 733 |
| Building parking slots & default monthly rates | 441 |
| Building Slots & Rates ( ) | 329 |
| Cancel | 396, 539, 582, 609, 791 |
| Cash | 567 |
| Configure | 465 |
| Date & Method | 433 |
| Dates | 370, 717 |
| Default monthly rate per slot ([value]) | 602 |
| Default Rate / Slot | 453 |
| End | 393 |
| End date (optional) | 756 |
| Mobile money | 568 |
| Monthly Parking Revenue | 278 |
| Monthly rate per slot ([value]) | 515 |
| Monthly Total | 362, 716 |
| Number of slots | 742 |
| Parking | 673 |
| Parking bookings | 335 |
| Parking Bookings ( ) | 323 |
| Parking management | 246 |
| Parking Management | 248 |
| Parking payments | 410 |
| Parking Payments ( ) | 326 |
| Parking settings: [value] | 592 |
| Parking slots to book | 512 |
| Pay | 390 |
| Payment date | 559 |
| Payment method | 565 |
| Period | 424 |
| Receipt | 414 |
| Receipt or MoMo ref | 573 |
| Record parking payment | 549 |
| Reference | 434 |
| Reference (optional) | 572 |
| Remarks (optional) | 532, 575, 759 |
| Slots | 715 |
| Slots & Rate | 351 |
| Start date | 753 |
| Status | 374, 718 |
| Tenant | 503 |
| Tenant & Building | 340, 416 |
| Total parking slots | 599 |
| Total Slots | 446 |
| Total Slots Booked | 275 |

### Platform administration and password — platform-admin-views.tsx

[Source](../../../apps/web/src/components/platform-admin-views.tsx)

| Literal interface text | Source lines |
| --- | --- |
| Account | 201 |
| Account settings | 446 |
| Account Settings | 447 |
| Action | 376, 566 |
| Active & recent sessions | 550 |
| Active & Trial Subscriptions | 123 |
| Add Platform Admin | 329 |
| Add Platform Administrator | 391 |
| Cancel | 414 |
| Change password | 496 |
| Confirm new password | 534 |
| Contact | 229 |
| Current password | 528 |
| Display name | 477 |
| e.g. Sarah Namukasa | 399 |
| Email address | 401 |
| Full name | 398 |
| Initial password | 407 |
| Landlord accounts | 189 |
| New password | 531 |
| Open Enquiries & Support | 135 |
| Open queue | 219 |
| Plan | 202 |
| Platform administrators | 343 |
| Platform overview | 79 |
| Platform Overview | 81 |
| Profile details | 455 |
| Received | 247 |
| Recent public enquiries | 216 |
| Refresh | 85, 346 |
| Revoke | 571 |
| Role | 364, 404, 485 |
| sarah@dsmpride.com | 402 |
| Session | 556 |
| Sign out all other sessions | 537 |
| Sign-in email | 481 |
| Source | 238 |
| Status | 205, 242, 372, 564 |
| System user management | 323 |
| System Users | 325 |
| Total Active Units | 114 |
| Total Landlord Accounts | 105 |
| Units | 203 |
| User | 355 |
| View all | 192 |

### Plan billing and subscriptions — platform-billing.tsx

[Source](../../../apps/web/src/components/platform-billing.tsx)

| Literal interface text | Source lines |
| --- | --- |
| Action | 648 |
| Active | 1061 |
| Active / Trial | 554 |
| Active immediately | 942 |
| Active unit limit | 912, 1005 |
| Actor | 845 |
| All actors | 828 |
| Before → After | 872 |
| Billing audit log | 823 |
| Cancel | 954, 984, 1073 |
| Confirm & lower limit | 981 |
| Confirm limit reduction: subscribed account(s) currently exceed the new unit limit ( ). | 976 |
| Contact-only (Enterprise — no listed price) | 916 |
| Contact-only (no listed price) | 1014 |
| Create subscription plan | 887 |
| Default trial length (days) | 793 |
| Delete [value] | 525 |
| Delete unused plan | 525 |
| Description | 993 |
| e.g. business | 895 |
| e.g. Business | 898 |
| Edit | 484 |
| Edit plan: [value] | 964 |
| Entity | 854 |
| Featured (“Most popular”) | 934, 1053 |
| Field | 863 |
| Filter by actor | 827 |
| For mid-size portfolios. | 901 |
| Landlord (signup / capacity block) | 832 |
| Landlord Account | 607 |
| Landlord subscriptions | 595 |
| Manage / Renew | 650 |
| Manual (admin) | 829 |
| Migration / backfill | 830 |
| Monthly price ([value]) | 1031 |
| Monthly price (UGX) | 926 |
| Most popular | 427, 692 |
| Move [value] down | 514 |
| Move [value] up | 504 |
| Move down | 514 |
| Move up | 504 |
| Near Unit Limit | 555 |
| New Plan | 351 |
| One-line description | 900 |
| Past Due / Cancelled | 556 |
| Past-due grace period (days) | 803 |
| Plan | 616 |
| Plan ID (slug) | 894 |
| Plan name | 897, 990 |
| Platform billing administration | 324 |
| Public pricing card preview | 665 |
| Refresh | 598, 834 |
| Renewal / End | 644 |
| Saved Price | 637 |
| Status | 620 |
| Subscription Plans | 326 |
| System | 831 |
| Threshold, trial & grace period | 757 |
| Total Subscriptions | 553 |
| Units Used | 628 |
| Unlimited active units | 903, 996 |
| Upgrade warning threshold (%) | 783 |
| When | 843 |
| x this hour | 867 |
| Yearly price ([value]) | 1041 |
| Yearly price (UGX) | 929 |

### Platform enquiries — platform-enquiries.tsx

[Source](../../../apps/web/src/components/platform-enquiries.tsx)

| Literal interface text | Source lines |
| --- | --- |
| [value] ([value]) | 209 |
| Action | 197 |
| All sources | 146 |
| All statuses | 135 |
| Assign to me | 268 |
| Assignment | 258 |
| Audit history | 305 |
| Close | 299 |
| Contact | 176 |
| Enquiries | 119 |
| Enquiry queue | 126 |
| Enterprise | 148 |
| Filter by source | 141 |
| Filter by status | 130 |
| General | 147 |
| In progress | 137, 252 |
| Internal follow-up notes (not visible to sender)… | 281 |
| Internal notes | 280 |
| Mark as spam | 295 |
| Message | 242 |
| New | 136, 251 |
| Public contact enquiries | 118 |
| Received | 166 |
| Refresh | 156 |
| Resolved | 138, 253 |
| Search enquiries | 150 |
| Search name, email, company… | 150 |
| Source | 168 |
| Spam | 139, 254 |
| Status | 189, 246 |
| Unassign | 273 |
| View | 199 |

### Platform administration — platform-workspace.tsx

[Source](../../../apps/web/src/components/platform-workspace.tsx)

| Literal interface text | Source lines |
| --- | --- |
| Account settings | 142 |
| Authorized portfolios | 151 |
| Billing & pricing | 109 |
| Enquiries | 117 |
| Landlord accounts | 101 |
| Manage your platform admin account | 176 |
| Overview | 93 |
| Platform Administrator | 162 |
| Platform navigation | 83 |
| Sign out | 158 |
| Skip to content | 80 |
| Support messages | 126 |
| System users | 134 |

### Buildings — property-workspace.tsx

[Source](../../../apps/web/src/components/property-workspace.tsx)

| Literal interface text | Source lines |
| --- | --- |
| Action | 826 |
| Actions | 731, 929 |
| Activate building | 540 |
| Activate ownership | 936, 1530 |
| Active unit limit reached | 1046 |
| Add building | 315, 463, 1257 |
| Add ownership share | 1502 |
| Add rental units to set default rent, security deposit and availability. | 675 |
| Add unit | 663, 683, 1335 |
| Add your first rental building to configure ownership shares and units. | 440 |
| All occupancies | 367 |
| All owners | 354 |
| Apartment building | 1293 |
| Archive building | 570, 1126 |
| Archive unit | 767, 1153 |
| As of date | 373 |
| Availability | 723 |
| Base rent | 1382 |
| Bathrooms | 1370 |
| Bedrooms | 1361 |
| Boundary rule | 981 |
| Building | 476 |
| Building access restricted | 329 |
| Building currency | 977, 1301 |
| Building name | 1280 |
| Building ownership | 860 |
| Building portfolio | 295 |
| Building sections | 589 |
| Building type | 1291 |
| Buildings | 431 |
| Buildings & units | 304 |
| Calendar / timezone | 973 |
| Cancel reservation | 830, 1179 |
| Choose an ownership party | 1470 |
| City | 1311 |
| City, district or street | 341 |
| Clear filters | 459 |
| Clear or adjust the filters above to see all authorized buildings. | 440 |
| Close | 1066, 1088 |
| Closing an earlier arrangement preserves its original shares and ends it on the new arrangement’s start date. | 1560 |
| Commercial | 1295 |
| Compound | 1296 |
| Configure ownership | 644 |
| Confirm change | 1585 |
| Confirm ownership activation | 1535 |
| Contact sales | 1060 |
| Create reservation | 1201 |
| Dates | 806 |
| Default rent / deposit | 713 |
| Default security deposit | 1385 |
| Delete | 776 |
| Delete building | 578, 1137 |
| Delete unit | 1164 |
| District | 1314 |
| Draft and activate a 100% sole or joint ownership arrangement before activating this building. | 893 |
| Draft ownership arrangement | 875, 1427 |
| Earlier arrangement to close | 1548 |
| Edit building | 561, 1257 |
| Edit ownership draft | 944, 1427 |
| Edit unit | 748, 1335 |
| Effective dates | 900 |
| Floor or wing | 1357 |
| Hold expires | 817 |
| Hold expires (your device time) | 1228 |
| I confirm these effective dates and ownership shares. | 1564 |
| I confirm this change. | 1593 |
| Keep existing intervals unchanged | 1550 |
| Location | 340 |
| Occupancy | 362 |
| Occupied | 370 |
| Open building | 497 |
| Open-ended if left blank | 1451 |
| Other | 1297 |
| Other details | 962 |
| Owner | 349 |
| Ownership | 607 |
| Ownership ends (exclusive) | 1451 |
| Ownership shares | 917 |
| Ownership starts | 1445 |
| Portfolio occupancy | 393 |
| Reason | 824 |
| Reason for change | 1590 |
| Refresh buildings | 309 |
| Remove share | 1492 |
| Rental units | 590, 656 |
| Reservation ends (exclusive) | 1221 |
| Reservation reason | 1231 |
| Reservation starts | 1215 |
| Reservations · | 794 |
| Reserve unit | 739, 1196 |
| Reserved | 369 |
| Save building | 1262 |
| Save ownership draft | 1433 |
| Save unit | 1340 |
| Search name, street or city… | 440 |
| Select a building to inspect | 994 |
| Select end date | 1221 |
| Show archived | 380 |
| Single-family home | 1294 |
| Status | 487, 821, 913 |
| Street address | 1307 |
| Today | 373 |
| Total floors | 965, 1284 |
| Total parking slots | 969, 1287 |
| Total: . Activation requires distinct positive shares totaling 100%, including the operating landlord. | 1509 |
| Unit | 696 |
| Unit name | 1354 |
| Use Reserve unit above to hold this unit for a prospective tenant. | 799 |
| Vacant | 368 |
| View reservations | 762 |

### Reports, expenses and approvals — reports-workspace.tsx

[Source](../../../apps/web/src/components/reports-workspace.tsx)

| Literal interface text | Source lines |
| --- | --- |
| Accounting & Tax Summary | 483 |
| Accounting, tax & ownership reports | 368 |
| Accounting, Tax, Ownership Shares & Exports (Live) | 368 |
| Action | 348 |
| All authorized buildings | 389 |
| Amount | 243, 327 |
| Attributed authorized expenses | 474 |
| Attributed income | 473 |
| Attributed net measure | 475 |
| Authorize | 352 |
| Building | 233, 383, 471, 491 |
| Building Operating Expenses (Live) | 228 |
| Category | 260 |
| Checksum | 520 |
| Deductible expenses | 493 |
| Description | 277 |
| e.g. 500000 | 244 |
| Effective date | 254 |
| Excluded deposits | 495 |
| Expense | 316 |
| Expense details | 278 |
| Expense requests submitted by staff for landlord approval will appear here. | 303 |
| Export | 398 |
| Export Shares CSV | 415 |
| Export Summary CSV | 404 |
| Export Tax PDF | 409 |
| Exports not included in plan | 398 |
| Issue immutable snapshot | 423 |
| Issued | 525 |
| Issued Immutable Reports History | 503 |
| Net before tax | 494 |
| Owner party | 472 |
| Ownership-Share Attribution (R-06 / R-08) | 451 |
| Portfolio & Financial Overview | 432 |
| Recognized income | 492 |
| Record a building expense above to track authorized spending. | 303 |
| Reject | 355 |
| Report | 509 |
| Search description, vendor or building… | 303 |
| Select building… | 235 |
| Status | 332 |
| Vendor | 269 |
| Vendor name | 270 |

### Support — support.tsx

[Source](../../../apps/web/src/components/support.tsx)

| Literal interface text | Source lines |
| --- | --- |
| Account | 112 |
| Actions | 145 |
| Admin replies | 233 |
| Back to tickets | 98 |
| Clear filters | 137 |
| Contact support | 35 |
| Created | 113, 143 |
| Delete | 119, 148 |
| Describe the issue so our team can help. | 40 |
| Email | 110 |
| Filter tickets by status | 138 |
| Load earlier replies | 241 |
| Load more messages | 152, 194 |
| Loaded tickets | 126 |
| Mark as solved | 118, 147 |
| Pending tickets | 127 |
| Refresh messages | 93, 184 |
| Refresh replies | 236 |
| Reply | 146 |
| Reply sent to the landlord. | 256 |
| Requested by | 109, 141 |
| Send us a message above and our team will reply here. | 187 |
| Solved tickets | 128 |
| Status | 144 |
| Subject | 39, 142 |
| Support conversation | 232 |
| Support inbox | 91 |
| Support messages | 92 |
| Support tickets | 130 |
| Ticket actions | 117 |
| Ticket details | 107 |
| Ticket ID | 111, 140 |
| Ticket ID, sender, account or subject | 132 |
| Ticket status | 115 |
| Tickets sent by landlords will appear here. | 132 |
| Wait for the current action to finish | 115 |
| What do you need help with? | 39 |
| Write a reply to this landlord… | 254 |
| Your message | 40 |
| Your reply | 254 |
| Your support messages | 183 |
| Your tickets | 184, 189 |

### Tenant portal — tenant-portal.tsx

[Source](../../../apps/web/src/components/tenant-portal.tsx)

| Literal interface text | Source lines |
| --- | --- |
| Edit my contact details | 48, 71 |
| Email | 55 |
| Language | 57 |
| My tenant portal | 34 |
| My tenant profile | 35 |
| Phone | 54 |
| Preferred contact | 56 |
| Save my contact details | 76 |
| Tenant status | 58 |
| You can update your contact details and preferences. TIN, NIN, rental terms and financial records are managed by your landlord. | 60 |

### Tenants — tenant-workspace.tsx

[Source](../../../apps/web/src/components/tenant-workspace.tsx)

| Literal interface text | Source lines |
| --- | --- |
| Access | 705 |
| Action | 534 |
| Active | 64 |
| Add tenant | 232, 343, 880 |
| All | 62 |
| Archive tenant | 435, 814 |
| Blacklisted | 67 |
| Change tenant status | 432, 778 |
| Clear filters | 301 |
| Confirm change | 823 |
| Confirm tenant status | 783 |
| Contact details | 475 |
| Copy | 528 |
| Download national ID copy | 544 |
| Edit tenant | 423 |
| Edit tenant profile | 880 |
| Email | 482, 854 |
| Expires | 743 |
| Go to Leases | 594 |
| Hide TIN and NIN | 510 |
| I confirm this change. | 925 |
| Invitation state | 730 |
| Invitations | 713 |
| Invite to tenant portal | 682 |
| Invoices | 581 |
| Language | 490 |
| Leases | 570 |
| Login email | 703 |
| Name, phone or email | 262 |
| National ID copy (optional) | 908 |
| National ID documents | 520 |
| New tenant status | 796 |
| Next step | 564 |
| NIN | 507 |
| NIN (optional) | 902 |
| Notice given | 65 |
| Overview | 70 |
| Past | 66 |
| Phone | 478 |
| Portal access | 71 |
| Preferred contact | 486 |
| Preferred contact channel | 851 |
| Prospect | 63 |
| Reason for change | 918 |
| Refresh tenants | 226 |
| Retry scan | 538 |
| Revoke tenant portal access | 650, 814 |
| Save tenant profile | 885 |
| Scan state | 530 |
| Show archived | 287 |
| Show TIN and NIN | 511 |
| SMS | 853 |
| Status | 270, 494 |
| Tenant access restricted | 245 |
| Tenant email | 848 |
| Tenant full name | 897 |
| Tenant list | 216 |
| Tenant phone | 845 |
| Tenant portal access | 611, 622 |
| Tenant records | 212 |
| Tenant search | 259 |
| Tenant sections | 442 |
| Tenants | 220 |
| TIN | 508 |
| TIN (optional) | 905 |
| TIN and NIN | 503 |

## Round 2 naming update (2026-12-07)

The tables above record the December 5 interface. Use these labels for the corresponding current surfaces. [Round 2 report](../landlord-usability-round-2/REPORT.md)

| Previous wording | Current wording | Where it appears |
| --- | --- | --- |
| Rental units, Add a unit, Add unit, Edit unit, Save unit | Rental rooms, Add a room, Add room, Edit room, Save room | Buildings, Dashboard and the room form |
| Unit, Unit name, Unit label, Select a unit | Room, Room name, Room label, Select a room | Lease, reservation and room forms, and validation |
| Active units, Vacant units, 0 of 0 units occupied | Active rooms, Vacant rooms, 0 of 0 rooms occupied | Portfolio and Dashboard summaries |
| Reserve unit, Unit reservation | Reserve room, Room reservation | Buildings and audit history |
| Active unit limit reached, active units | Active room limit reached, active rooms | Capacity warnings, signup, published plans, platform administration |
| Unit | Room | Invoices, receipts, reports, CSV headers and tenant portal |
| Unit references in generated notices | Room references in newly generated notices | Notification templates and delivery history entries created after this update |

Existing stored audit keys and API fields retain their names. Previously generated PDFs, report snapshots, sent messages and user-entered values retain their recorded wording.
