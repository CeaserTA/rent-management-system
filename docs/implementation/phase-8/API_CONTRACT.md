# Phase 8 API Contract — Notifications & SMS Automation

All endpoints are mounted under `/api/v1/accounts/:accountId/notifications`.
Bearer authentication with active account context is required on all endpoints.

---

### 1. SMS Configuration

#### `GET /api/v1/accounts/:accountId/notifications/config`
Retrieves SMS configuration for the account.
- **Authority:** Landlord, Accountant. (Tenant access returns `403 Forbidden`).
- **Response `200 OK`:**
```json
{
  "data": {
    "id": "uuid",
    "accountId": "uuid",
    "providerDriver": "mock | generic_http | disabled | <custom_registered_driver>",
    "senderId": "ESTATE",
    "apiEndpoint": "https://example.test/sms/send",
    "testAllowlist": ["+256700000001"],
    "isActive": true,
    "updatedAt": "2026-11-22T19:00:00.000Z"
  },
  "meta": { "requestId": "uuid" }
}
```

#### `PUT /api/v1/accounts/:accountId/notifications/config`
Updates SMS configuration and provider driver settings. Accepts any registered provider name in `SmsProviderRegistry` (e.g., `mock`, `generic_http`, `disabled`, or custom provider implementations).
- **Headers:** `Idempotency-Key: <uuid>`
- **Authority:** Landlord, Accountant.
- **Request Body:**
```json
{
  "providerDriver": "mock",
  "senderId": "ESTATE",
  "apiEndpoint": "https://example.test/sms/send",
  "apiKey": "optional-secret-key",
  "testAllowlist": ["+256700000001"],
  "isActive": true
}
```
- **Response `200 OK`:** Returns updated configuration object (excluding secret key hash).

---

### 2. Notifications Management

#### `GET /api/v1/accounts/:accountId/notifications`
Lists notifications with pagination and filters.
- **Query Parameters:**
  - `tenantId` (optional UUID)
  - `invoiceId` (optional UUID)
  - `status` (`queued | sent | delivered | failed | suppressed`)
  - `eventType` (`upcoming_rent_reminder | due_date_reminder | grace_period_notice | overdue_notice | payment_receipt | manual_notice`)
  - `after` (optional pagination cursor)
- **Authority:**
  - Landlord/Accountant: full access to account notifications.
  - Tenant: automatically scoped to own tenant profile (returns only own notices).
- **Response `200 OK`:**
```json
{
  "data": {
    "items": [
      {
        "id": "uuid",
        "channel": "sms",
        "eventType": "overdue_notice",
        "recipientPhone": "+256700000001",
        "messageBody": "Overdue notice: Rent of UGX 500000 for unit Unit 801 is overdue.",
        "status": "sent",
        "suppressReason": null,
        "tenantId": "uuid",
        "tenantName": "Tenant Name",
        "invoiceId": "uuid",
        "invoiceNumber": "INV-001",
        "scheduledAt": "2026-11-22T19:00:00.000Z",
        "createdAt": "2026-11-22T19:00:00.000Z"
      }
    ],
    "nextAfter": null
  },
  "meta": { "requestId": "uuid" }
}
```

#### `GET /api/v1/accounts/:accountId/notifications/:id`
Retrieves detailed notification including full attempt history.
- **Response `200 OK`:**
```json
{
  "data": {
    "id": "uuid",
    "channel": "sms",
    "eventType": "manual_notice",
    "recipientPhone": "+256700000001",
    "messageBody": "Notice message",
    "status": "delivered",
    "suppressReason": null,
    "tenantId": "uuid",
    "tenantName": "Tenant Name",
    "invoiceId": null,
    "invoiceNumber": null,
    "scheduledAt": "2026-11-22T19:00:00.000Z",
    "createdAt": "2026-11-22T19:00:00.000Z",
    "attempts": [
      {
        "id": "uuid",
        "attemptNumber": 1,
        "channel": "sms",
        "recipient": "+256700000001",
        "providerDriver": "mock",
        "providerReference": "mock_attempt_uuid",
        "status": "delivered",
        "errorCode": null,
        "errorMessage": null,
        "sentAt": "2026-11-22T19:00:00.000Z",
        "deliveredAt": "2026-11-22T19:01:00.000Z"
      }
    ]
  },
  "meta": { "requestId": "uuid" }
}
```

#### `POST /api/v1/accounts/:accountId/notifications/manual`
Dispatches a manual notification to an eligible tenant.
- **Headers:** `Idempotency-Key: <uuid>`
- **Authority:** Landlord, Accountant, Assistant.
- **Request Body:**
```json
{
  "tenantId": "uuid",
  "leaseId": "optional-uuid",
  "invoiceId": "optional-uuid",
  "recipientPhone": "+256700000001",
  "messageBody": "Urgent maintenance advisory notice."
}
```
- **Response `201 Created`:** Returns created notification object and attempt result.

---

### 3. Automated Reminder Evaluation & Retries

#### `POST /api/v1/accounts/:accountId/notifications/evaluate-reminders`
Evaluates all open invoices in active leases, generates reminders for upcoming rent, due today, within grace, or overdue rent, rechecking dynamic balance before sending.
- **Headers:** `Idempotency-Key: <uuid>`
- **Authority:** Landlord, Accountant.
- **Request Body:**
```json
{
  "asOfDate": "2026-01-10",
  "confirmed": true
}
```
- **Response `200 OK`:**
```json
{
  "data": {
    "generated": 1,
    "suppressed": 0
  },
  "meta": { "requestId": "uuid" }
}
```

#### `POST /api/v1/accounts/:accountId/notifications/:id/retry`
Retries a previously failed notification attempt.
- **Headers:** `Idempotency-Key: <uuid>`
- **Authority:** Landlord, Accountant, Assistant.
- **Request Body:**
```json
{
  "confirmed": true
}
```
- **Response `200 OK`:**
```json
{
  "data": {
    "id": "uuid",
    "status": "sent"
  },
  "meta": { "requestId": "uuid" }
}
```

---

### 4. Provider Delivery Webhook

#### `POST /api/v1/accounts/:accountId/notifications/sms/callback`
Receives delivery status notification updates from SMS provider.
- **Request Body:**
```json
{
  "providerReference": "mock_attempt_uuid",
  "status": "delivered",
  "errorCode": null,
  "errorMessage": null
}
```
- **Response `200 OK`:**
```json
{
  "data": {
    "success": true,
    "notificationId": "uuid",
    "status": "delivered"
  },
  "meta": { "requestId": "uuid" }
}
```
