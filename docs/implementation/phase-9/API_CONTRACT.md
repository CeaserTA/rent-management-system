# Phase 9 API Contract — Expenses, Accounting, Tax, Performance Reports & Exports

All endpoints are mounted under `/api/v1/accounts/:accountId/...` and require active bearer authentication with matching account context.

---

## 1. Property Operating Expenses (`LP-36`)

### `POST /api/v1/accounts/:accountId/expenses`
Records an operating expense against a property.
- **Headers:** `Idempotency-Key: <uuid>`
- **Authority:** Landlord principal (`confirmed: true` required -> immediately `authorized`) or Staff with `expenses.manage` (`pending_approval` per R-04).
- **Request Body:**
```json
{
  "propertyId": "uuid",
  "unitId": "uuid | null",
  "amount": 500000,
  "expenseDate": "2026-11-15",
  "category": "utilities | repairs_general | cleaning | security | property_tax | insurance | supplies | professional_fees | other",
  "taxDeductible": true,
  "vendorName": "Vendor Ltd",
  "description": "Emergency pipe repair",
  "evidenceFileId": "uuid | null",
  "confirmed": true
}
```

### `GET /api/v1/accounts/:accountId/expenses`
Lists account expenses filtered by `propertyId`, `category`, `status`, `from`, `to`, `limit`.

### `GET /api/v1/accounts/:accountId/expenses/summary`
Returns property-level and category-level summaries separating `recordedTotal`, `authorizedTotal`, `pendingTotal`, and `authorizedDeductibleTotal`.

### `GET /api/v1/accounts/:accountId/expenses/:id`
Returns expense detail by ID.

### `POST /api/v1/accounts/:accountId/expenses/:id/decision`
Landlord principal approves or rejects a `pending_approval` staff expense (R-04). Staff receive `403 Forbidden`.
- **Headers:** `Idempotency-Key: <uuid>`
- **Request Body:** `{ "decision": "authorize | reject", "reason": "string", "expectedVersion": 1 }`

### `POST /api/v1/accounts/:accountId/expenses/:id/reverse`
Landlord principal reverses an `authorized` expense while preserving immutable history.
- **Headers:** `Idempotency-Key: <uuid>`
- **Request Body:** `{ "reason": "string", "expectedVersion": 1, "confirmed": true }`

---

## 2. Accounting, Tax, Ownership-Share & Performance Reports (`LP-37`–`LP-39`)

Common query parameters: `periodStart=YYYY-MM-DD`, `periodEnd=YYYY-MM-DD`, `propertyId`, `partyId`, `currency`.

- `GET /api/v1/accounts/:accountId/reports/dashboard` — Portfolio occupancy, financial totals by currency, overdue summary, and upcoming 90-day lease expiries.
- `GET /api/v1/accounts/:accountId/reports/rental-summary` — Authoritative source summary separating invoiced, cash received, allocated, outstanding, unapplied credit, designated advance, deposits held, recorded vs authorized expenses, and `collectedLessAuthorizedExpenses`.
- `GET /api/v1/accounts/:accountId/reports/ownership-shares` — R-06 historical ownership-share breakdown with R-08 exact largest-remainder reconciliation and `SHR-004` disclaimer.
- `GET /api/v1/accounts/:accountId/reports/tax-summary` — Gross recognized rental income (excluding deposits/credits/advances), deductible vs non-deductible authorized expenses by category, and `netRentalIncomeBeforeTax`.
- `GET /api/v1/accounts/:accountId/reports/performance` — Per-property occupancy rate, collection efficiency %, expense ratio %, and net operating measure.
- `GET /api/v1/accounts/:accountId/reports/overdue-invoices` — Overdue invoices, days past due, and currency totals.
- `GET /api/v1/accounts/:accountId/reports/tenant-balances` — Tenant invoiced, allocated, and outstanding balance history.

---

## 3. Immutable Issued Reports & Linked Revisions (`LP-38`, `R-06`)

- `POST /api/v1/accounts/:accountId/reports/issued` (`Idempotency-Key` required) — Snapshots a report (`monthly_landlord_summary | ownership_share_summary | tax_summary | property_performance`) with SHA-256 hash. Pass `revisionOfId` + `supersedesReason` to issue a linked revision without mutating prior snapshots.
- `GET /api/v1/accounts/:accountId/reports/issued` — Lists issued report history.
- `GET /api/v1/accounts/:accountId/reports/issued/:id` — Retrieves an issued report snapshot.

---

## 4. Scoped CSV & PDF Data Exports (`LP-39`, `R-10`, `REP-010`, `REP-011`)

### `GET /api/v1/accounts/:accountId/reports/export`
Streams an authorized `text/csv` or binary `application/pdf` (`%PDF-1.4`) file with identical account/property scope as on-screen reports and logs to `report_exports` + `audit_events`.
- **Query Parameters:**
  - `reportType`: `monthly_landlord_summary | ownership_share_summary | tax_summary | property_performance | expenses | overdue_invoices | audit_history`
  - `format`: `csv | pdf`
  - `periodStart`, `periodEnd`, `propertyId`, `partyId`, `currency`
- **Response Headers:** `Content-Type`, `Content-Disposition`, `X-Export-Id`, `X-Export-SHA256`.
