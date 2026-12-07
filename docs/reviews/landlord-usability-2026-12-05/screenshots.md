# Screenshot index

Captured from the running connected web app and local API in Chromium, using synthetic landlord accounts on the local MariaDB development database. Desktop viewport 1440 × 1000. Mobile viewport 390 × 844. Files are full-page PNGs. “Sample Landlord,” “Sample Court,” “Sample A1” and “Sample Tenant” are fictional review data. Account creation in successive runs used the same sample names.

| Screen | Screenshot | What the capture establishes |
| --- | --- | --- |
| Shared sign-in | [01 — Sign in](screenshots/01-sign-in.png) | Email/password controls, password visibility icon and recovery/signup links. |
| Public account form | [02 — Sign-up](screenshots/02-sign-up.png) | The locally loaded catalog, trial wording, billing preference and signup fields. |
| First signed-in dashboard | [03 — Empty dashboard](screenshots/03-dashboard-empty.png) | New trial/account, zero metrics, dashboard empty guidance and shortcuts. |
| Portfolio start | [04 — Empty Buildings](screenshots/04-buildings-empty.png) | Portfolio filters, summary and no existing buildings. |
| Building entry | [05 — Add building](screenshots/05-add-building.png) | Connected creation drawer and field labels. |
| Unit entry | [06 — Add unit](screenshots/06-add-unit.png) | Unit details, default rent and security deposit. |
| Ownership | [07 — Ownership draft](screenshots/07-ownership-draft.png) | Effective dates and sole share input. |
| Building success | [08 — Building activated](screenshots/08-building-activated.png) | Activated building and the success notification. |
| Tenant profile | [09 — Add tenant](screenshots/09-add-tenant.png) | Contact and optional private information fields. |
| Contract entry | [10 — Create lease draft](screenshots/10-create-lease.png) | Lease form prior to term and unit choices. |
| Saved contract draft | [10b — Lease draft](screenshots/10b-lease-draft.png) | Detail sheet, saved draft status and available actions. |
| Activation form | [10c — Review lease activation](screenshots/10c-activate-lease.png) | Reservation selector, reason and confirmation. |
| Activation completed | [10d — Lease activated](screenshots/10d-lease-activated.png) | Active synthetic lease, confirmation and summary. |
| Invoices | [11 — Invoices](screenshots/11-invoices.png) | Invoice register controls and the observed local list. |
| Billing result | [11b — Billing run result](screenshots/11b-billing-result.png) | Issued UGX 450,000 invoice and the manual run outcome. The run reported zero new invoices because the register already showed the eligible invoice. |
| Partial payment status | [11c — Partly paid invoice](screenshots/11c-partly-paid-invoice.png) | UGX 250,000 collectible after the first receipt. The badge reads “Partly paid · Due today.” |
| Paid status | [11d — Paid invoice](screenshots/11d-paid-invoice.png) | The second receipt settles the invoice and the badge reads “Paid.” |
| Rental cash | [12 — Cash records](screenshots/12-cash-records.png) | Cash payment form, ordinary credit and register controls. |
| First rent receipt | [12b — Partial cash receipt](screenshots/12b-partial-cash.png) | Cash posting confirmation and UGX 200,000 receipt. |
| Second rent receipt | [12c — Final cash receipt](screenshots/12c-final-cash.png) | Posting confirmation and the UGX 250,000 receipt that settles the balance. |
| Deposit ledger entry | [13 — Deposits](screenshots/13-deposits.png) | Lease and deposit-entry selectors with the initial form state. |
| Expense entry | [14 — Expenses](screenshots/14-expenses.png) | Building expense fields and landlord authorization action. |
| Reports | [15 — Reports](screenshots/15-reports.png) | Report period, building scope, export/snapshot and populated report headings where loaded. |
| Reminders | [16 — Notifications](screenshots/16-notifications.png) | The connected notice entry area and its local empty state. |
| Parking | [17 — Parking](screenshots/17-parking.png) | Booking, payment and building-rate views for the synthetic account. |
| Support | [18 — Support](screenshots/18-support.png) | Ticket entry form and empty ticket list. |
| Settings | [19 — Settings](screenshots/19-settings.png) | Account plan, profile, private file and session areas. |
| Populated portfolio | [20 — Dashboard with building](screenshots/20-dashboard-with-building.png) | Portfolio card and dashboard after the first building, unit and lease were entered. |
| Mobile dashboard | [21 — Mobile dashboard](screenshots/21-dashboard-mobile.png) | Narrow-screen connected layout. |
| Mobile navigation | [22 — Mobile navigation](screenshots/22-navigation-mobile.png) | Sidebar drawer opened with “Open navigation.” |

The capture sessions exercised signup, building/unit creation, ownership and building activation, tenant profile creation, lease draft/activation, billing, and two synthetic cash postings on the local backend. The final cash run used an email-only synthetic tenant to avoid an SMS recipient. Deposit posting, move-out completion, exports, support replies, and external delivery were not exercised. Other roles and remaining branches are documented from the cited code.
