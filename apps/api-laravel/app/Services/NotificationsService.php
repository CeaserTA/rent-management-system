<?php

namespace App\Services;

use App\Support\ApiProblem;
use App\Support\AuthContext;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;

class NotificationsService
{
    private const READ_CODES = ['notifications.read', 'notifications.send', 'notifications.manage'];

    public function __construct(private readonly PropertiesService $properties) {}

    public function can(AuthContext $ctx, array $codes): bool
    {
        if ($ctx->contextType !== 'membership' || $ctx->role === 'coowner') {
            return false;
        }
        if ($this->properties->isPrincipal($ctx)) {
            return true;
        }
        $ph = implode(',', array_fill(0, count($codes), '?'));
        return DB::selectOne(
            "SELECT 1 AS ok FROM membership_grants WHERE account_id = ? AND membership_id = ? AND permission_code IN ($ph) LIMIT 1",
            array_merge([$ctx->accountId, $ctx->contextId], $codes)
        ) !== null;
    }

    public function getConfig(AuthContext $ctx): array
    {
        if (!$this->can($ctx, self::READ_CODES)) {
            throw ApiProblem::denied();
        }
        $cfg = DB::selectOne('SELECT * FROM sms_configs WHERE account_id = ?', [$ctx->accountId]);
        $lastRun = DB::selectOne(
            "SELECT MAX(occurred_at) AS last_run FROM audit_events WHERE account_id = ? AND action_code = 'notifications.reminders_run'",
            [$ctx->accountId]
        );

        $driver = $cfg->provider_driver ?? 'smtp';
        if ($driver === 'mock') {
            $driver = 'smtp';
        }
        $isActive = $cfg ? (bool) $cfg->is_active : true;

        return [
            'providerDriver' => $driver,
            'senderId' => $cfg->sender_id ?? (string) config('mail.from.name', 'Ndaru Rentals'),
            'apiEndpoint' => $cfg->api_endpoint ?? (string) config('mail.from.address', 'noreply@ndaruluxurysuites.com'),
            'hasApiKey' => true,
            'testAllowlist' => $cfg && $cfg->test_allowlist ? json_decode($cfg->test_allowlist, true) : [],
            'isActive' => $isActive,
            'automaticRemindersEnabled' => $isActive && $driver !== 'disabled',
            'lastReminderRunAt' => $lastRun && $lastRun->last_run ? Carbon::parse($lastRun->last_run, 'UTC')->toISOString() : null,
            'version' => (int) ($cfg->version ?? 1),
        ];
    }

    public function updateConfig(AuthContext $ctx, array $input): array
    {
        if (!$this->properties->isPrincipal($ctx) && !$this->can($ctx, ['notifications.manage'])) {
            throw ApiProblem::denied();
        }
        $rawDriver = (string) ($input['providerDriver'] ?? 'smtp');
        $driver = in_array($rawDriver, ['smtp', 'test', 'disabled'], true) ? $rawDriver : 'smtp';
        $senderId = isset($input['senderId']) ? trim((string) $input['senderId']) : 'Ndaru Rentals';
        $endpoint = isset($input['apiEndpoint']) && trim((string) $input['apiEndpoint']) !== '' ? trim((string) $input['apiEndpoint']) : null;
        $allowlist = is_array($input['testAllowlist'] ?? null)
            ? array_values(array_filter(array_map(fn ($v) => strtolower(trim((string) $v)), $input['testAllowlist'])))
            : [];
        $isActive = array_key_exists('isActive', $input) ? (bool) $input['isActive'] : true;

        $existing = DB::selectOne('SELECT id FROM sms_configs WHERE account_id = ?', [$ctx->accountId]);
        if (!$existing) {
            DB::insert(
                'INSERT INTO sms_configs(id, account_id, provider_driver, sender_id, api_endpoint, test_allowlist, is_active)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [(string) Str::uuid(), $ctx->accountId, $driver, $senderId, $endpoint, json_encode($allowlist), $isActive ? 1 : 0]
            );
        } else {
            DB::update(
                'UPDATE sms_configs SET provider_driver = ?, sender_id = ?, api_endpoint = ?, test_allowlist = ?, is_active = ?, version = version + 1, updated_at = UTC_TIMESTAMP(6)
                 WHERE account_id = ?',
                [$driver, $senderId, $endpoint, json_encode($allowlist), $isActive ? 1 : 0, $ctx->accountId]
            );
        }
        return $this->getConfig($ctx);
    }

    public function list(AuthContext $ctx, array $filters = []): array
    {
        if (!$this->can($ctx, self::READ_CODES)) {
            throw ApiProblem::denied();
        }
        $status = isset($filters['status']) && $filters['status'] !== '' ? (string) $filters['status'] : null;
        $rows = DB::select(
            "SELECT n.*, t.full_name AS tenant_name
             FROM notifications n
             LEFT JOIN tenants t ON t.account_id = n.account_id AND t.id = n.tenant_id
             WHERE n.account_id = ?
               AND (? IS NULL OR n.status = ?)
             ORDER BY n.created_at DESC LIMIT 100",
            [$ctx->accountId, $status, $status]
        );
        return [
            'items' => array_map(fn ($r) => [
                'id' => $r->id,
                'tenantId' => $r->tenant_id,
                'tenantName' => $r->tenant_name,
                'leaseId' => $r->lease_id,
                'invoiceId' => $r->invoice_id,
                'channel' => $r->channel,
                'eventType' => $r->event_type,
                'recipientEmail' => $r->recipient_email ?? $r->recipient_phone,
                'recipientPhone' => $r->recipient_email ?? $r->recipient_phone,
                'messageBody' => $r->message_body,
                'status' => $r->status,
                'suppressReason' => $r->suppress_reason,
                'scheduledAt' => Carbon::parse($r->scheduled_at, 'UTC')->toISOString(),
                'createdAt' => Carbon::parse($r->created_at, 'UTC')->toISOString(),
            ], $rows),
        ];
    }

    private function dispatchEmail(string $accountId, string $toEmail, string $subject, string $body): array
    {
        $cfg = DB::selectOne('SELECT * FROM sms_configs WHERE account_id = ?', [$accountId]);
        $driver = $cfg->provider_driver ?? 'smtp';
        if ($driver === 'disabled' || ($cfg && !$cfg->is_active)) {
            return ['status' => 'suppressed', 'suppressReason' => 'Email notifications are disabled in settings.'];
        }
        $allowlist = $cfg && $cfg->test_allowlist ? json_decode($cfg->test_allowlist, true) : [];
        if ($driver === 'test' && count($allowlist) > 0 && !in_array(strtolower($toEmail), array_map('strtolower', $allowlist), true)) {
            return ['status' => 'suppressed', 'suppressReason' => 'Recipient email is not in Test mode allowlist.'];
        }

        try {
            Mail::raw($body, function ($message) use ($toEmail, $subject) {
                $message->to($toEmail)->subject($subject);
            });
            return ['status' => 'sent', 'suppressReason' => null];
        } catch (\Throwable $e) {
            return ['status' => 'failed', 'suppressReason' => 'Email delivery failed: ' . mb_substr($e->getMessage(), 0, 180)];
        }
    }

    public function sendManual(AuthContext $ctx, array $input): array
    {
        if (!$this->can($ctx, ['notifications.send', 'notifications.manage'])) {
            throw ApiProblem::denied();
        }
        $tenantId = isset($input['tenantId']) && Str::isUuid((string) $input['tenantId']) ? strtolower((string) $input['tenantId']) : null;
        $rawEmail = strtolower(trim((string) ($input['recipientEmail'] ?? $input['recipientPhone'] ?? '')));
        $body = trim((string) ($input['messageBody'] ?? $input['message'] ?? ''));
        $invoiceId = isset($input['invoiceId']) && Str::isUuid((string) $input['invoiceId']) ? strtolower((string) $input['invoiceId']) : null;
        $leaseId = isset($input['leaseId']) && Str::isUuid((string) $input['leaseId']) ? strtolower((string) $input['leaseId']) : null;

        if ($body === '') {
            throw ApiProblem::bad('Enter a message to send.');
        }

        // Notices go ONLY to the tenant's email (never to the contact person)
        $tenant = null;
        if ($tenantId) {
            $tenant = DB::selectOne('SELECT id, full_name, email FROM tenants WHERE account_id = ? AND id = ?', [$ctx->accountId, $tenantId]);
            if (!$tenant) {
                throw ApiProblem::missing();
            }
            $toEmail = strtolower(trim((string) ($tenant->email ?? '')));
            if ($toEmail === '' || !filter_var($toEmail, FILTER_VALIDATE_EMAIL)) {
                throw ApiProblem::bad('This tenant does not have a valid email address on file.');
            }
        } else {
            if (!filter_var($rawEmail, FILTER_VALIDATE_EMAIL)) {
                throw ApiProblem::bad('Enter a valid recipient email address.');
            }
            $toEmail = $rawEmail;
            $tenant = DB::selectOne('SELECT id, full_name, email FROM tenants WHERE account_id = ? AND LOWER(email) = ? LIMIT 1', [$ctx->accountId, $toEmail]);
        }

        $delivery = $this->dispatchEmail($ctx->accountId, $toEmail, 'Notice from Ndaru Rentals', $body);
        $id = (string) Str::uuid();
        DB::insert(
            "INSERT INTO notifications(id, account_id, tenant_id, lease_id, invoice_id, channel, event_type, recipient_phone, recipient_email, message_body, status, suppress_reason)
             VALUES(?, ?, ?, ?, ?, 'email', 'manual_notice', ?, ?, ?, ?, ?)",
            [
                $id, $ctx->accountId, $tenant?->id, $leaseId, $invoiceId,
                mb_substr($toEmail, 0, 32), $toEmail, $body,
                $delivery['status'], $delivery['suppressReason'],
            ]
        );

        return [
            'id' => $id,
            'tenantId' => $tenant?->id,
            'tenantName' => $tenant?->full_name,
            'channel' => 'email',
            'recipientEmail' => $toEmail,
            'recipientPhone' => $toEmail,
            'status' => $delivery['status'],
            'suppressReason' => $delivery['suppressReason'],
        ];
    }

    public function sendPaymentReceiptEmail(string $accountId, string $paymentId, string $leaseId, string $tenantId, string $receiptNumber, string $amountFormatted, string $currency, string $propertyName, string $unitName): ?array
    {
        // Strictly to the tenant's email (never to contact person)
        $tenant = DB::selectOne('SELECT id, full_name, email FROM tenants WHERE account_id = ? AND id = ?', [$accountId, $tenantId]);
        if (!$tenant || !$tenant->email || !filter_var($tenant->email, FILTER_VALIDATE_EMAIL)) {
            return null;
        }
        $toEmail = strtolower(trim($tenant->email));
        $scheduleKey = "payment_receipt:{$paymentId}";
        $exists = DB::selectOne('SELECT 1 AS ok FROM notifications WHERE account_id = ? AND schedule_key = ? LIMIT 1', [$accountId, $scheduleKey]);
        if ($exists) {
            return null;
        }

        $msg = "Hello {$tenant->full_name},\n\nThank you for your payment of {$currency} {$amountFormatted} for {$propertyName} · {$unitName}.\nReceipt Number: {$receiptNumber}\n\nRegards,\nNdaru Rentals";
        $delivery = $this->dispatchEmail($accountId, $toEmail, "Payment Receipt {$receiptNumber} — Ndaru Rentals", $msg);
        $id = (string) Str::uuid();

        DB::insert(
            "INSERT INTO notifications(id, account_id, tenant_id, lease_id, payment_id, channel, event_type, recipient_phone, recipient_email, message_body, schedule_key, status, suppress_reason)
             VALUES(?, ?, ?, ?, ?, 'email', 'payment_receipt', ?, ?, ?, ?, ?, ?)",
            [
                $id, $accountId, $tenant->id, $leaseId, $paymentId,
                mb_substr($toEmail, 0, 32), $toEmail, $msg, $scheduleKey,
                $delivery['status'], $delivery['suppressReason'],
            ]
        );
        return ['id' => $id, 'status' => $delivery['status'], 'recipientEmail' => $toEmail];
    }

    public function evaluateRemindersForAccount(string $accountId, ?string $asOfDate = null): array
    {
        $today = $asOfDate && preg_match('/^\d{4}-\d{2}-\d{2}$/', $asOfDate)
            ? $asOfDate
            : Carbon::now('Africa/Kampala')->format('Y-m-d');

        $cfg = DB::selectOne('SELECT * FROM sms_configs WHERE account_id = ?', [$accountId]);
        if ($cfg && (!$cfg->is_active || $cfg->provider_driver === 'disabled')) {
            return ['evaluated' => 0, 'generated' => 0, 'queued' => 0, 'sent' => 0, 'suppressed' => 0, 'failed' => 0, 'skipped' => 0, 'reason' => 'Automatic reminders are off'];
        }

        // Find issued unpaid invoices due within 3 days, due today, in grace period, or overdue — strictly tenant email
        $dueCutoff = Carbon::parse($today, 'UTC')->addDays(3)->format('Y-m-d');
        $invoices = DB::select(
            "SELECT i.id AS invoice_id, i.lease_id, i.tenant_id, i.invoice_number, i.due_on, i.grace_end_on, i.currency,
                    v.balance, t.full_name, t.email, p.name AS property_name, u.name AS unit_name
             FROM rent_invoices i
             JOIN invoice_balance_projection v ON v.account_id = i.account_id AND v.invoice_id = i.id
             JOIN tenants t ON t.account_id = i.account_id AND t.id = i.tenant_id
             JOIN properties p ON p.account_id = i.account_id AND p.id = i.property_id
             JOIN units u ON u.account_id = i.account_id AND u.id = i.unit_id
             WHERE i.account_id = ? AND i.document_state = 'issued' AND v.balance > 0
               AND i.due_on <= ? AND t.archived_at IS NULL AND t.email IS NOT NULL AND t.email <> ''",
            [$accountId, $dueCutoff]
        );

        $generated = 0;
        $sent = 0;
        $suppressed = 0;
        $failed = 0;
        $skipped = 0;

        foreach ($invoices as $inv) {
            $toEmail = strtolower(trim((string) $inv->email));
            if (!filter_var($toEmail, FILTER_VALIDATE_EMAIL)) {
                $skipped++;
                continue;
            }

            if ((string) $inv->grace_end_on < $today) {
                $kind = 'overdue_notice';
            } elseif ((string) $inv->due_on < $today) {
                $kind = 'grace_period_notice';
            } elseif ((string) $inv->due_on === $today) {
                $kind = 'due_date_reminder';
            } else {
                $kind = 'upcoming_rent_reminder';
            }

            $scheduleKey = "{$kind}:{$inv->invoice_id}:{$today}";
            $exists = DB::selectOne(
                'SELECT 1 AS ok FROM notifications WHERE account_id = ? AND schedule_key = ? LIMIT 1',
                [$accountId, $scheduleKey]
            );
            if ($exists) {
                $skipped++;
                continue;
            }

            $amountText = $inv->currency . ' ' . number_format((float) $inv->balance, 0);
            [$subject, $msg] = match ($kind) {
                'overdue_notice' => [
                    "Overdue Rent Notice — {$inv->invoice_number}",
                    "Hello {$inv->full_name},\n\nYour rent invoice {$inv->invoice_number} ({$amountText}) for {$inv->property_name} · {$inv->unit_name} was due on {$inv->due_on} and is now overdue. Please arrange payment promptly.\n\nRegards,\nNdaru Rentals",
                ],
                'grace_period_notice' => [
                    "Rent Grace Period Reminder — {$inv->invoice_number}",
                    "Hello {$inv->full_name},\n\nYour rent invoice {$inv->invoice_number} ({$amountText}) for {$inv->property_name} · {$inv->unit_name} was due on {$inv->due_on}. Please pay before {$inv->grace_end_on} to avoid late status.\n\nRegards,\nNdaru Rentals",
                ],
                'due_date_reminder' => [
                    "Rent Due Today — {$inv->invoice_number}",
                    "Hello {$inv->full_name},\n\nFriendly reminder that your rent invoice {$inv->invoice_number} ({$amountText}) for {$inv->property_name} · {$inv->unit_name} is due today ({$inv->due_on}).\n\nRegards,\nNdaru Rentals",
                ],
                default => [
                    "Upcoming Rent Reminder — {$inv->invoice_number}",
                    "Hello {$inv->full_name},\n\nFriendly reminder that your rent invoice {$inv->invoice_number} ({$amountText}) for {$inv->property_name} · {$inv->unit_name} is due on {$inv->due_on}.\n\nRegards,\nNdaru Rentals",
                ],
            };

            $delivery = $this->dispatchEmail($accountId, $toEmail, $subject, $msg);
            DB::insert(
                "INSERT INTO notifications(id, account_id, tenant_id, lease_id, invoice_id, channel, event_type, recipient_phone, recipient_email, message_body, schedule_key, status, suppress_reason)
                 VALUES(?, ?, ?, ?, ?, 'email', ?, ?, ?, ?, ?, ?, ?)",
                [
                    (string) Str::uuid(), $accountId, $inv->tenant_id, $inv->lease_id, $inv->invoice_id,
                    $kind, mb_substr($toEmail, 0, 32), $toEmail, $msg, $scheduleKey,
                    $delivery['status'], $delivery['suppressReason'],
                ]
            );
            $generated++;
            if ($delivery['status'] === 'sent') {
                $sent++;
            } elseif ($delivery['status'] === 'suppressed') {
                $suppressed++;
            } else {
                $failed++;
            }
        }

        DB::insert(
            "INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
             VALUES(?, NULL, 'notifications.reminders_run', 'landlord_account', ?, ?, ?)",
            [$accountId, $accountId, (string) Str::uuid(), "Email reminders evaluated: sent={$sent}, suppressed={$suppressed}, failed={$failed}, skipped={$skipped}"]
        );

        return [
            'asOfDate' => $today,
            'evaluated' => count($invoices),
            'generated' => $generated,
            'queued' => $generated,
            'sent' => $sent,
            'suppressed' => $suppressed,
            'failed' => $failed,
            'skipped' => $skipped,
        ];
    }

    public function evaluateReminders(AuthContext $ctx, ?string $asOfDate = null): array
    {
        if (!$this->can($ctx, ['notifications.send', 'notifications.manage'])) {
            throw ApiProblem::denied();
        }
        return $this->evaluateRemindersForAccount($ctx->accountId, $asOfDate);
    }

    public function retry(AuthContext $ctx, string $id): array
    {
        if (!$this->can($ctx, ['notifications.send', 'notifications.manage'])) {
            throw ApiProblem::denied();
        }
        $nid = strtolower($id);
        $row = DB::selectOne('SELECT * FROM notifications WHERE account_id = ? AND id = ?', [$ctx->accountId, $nid]);
        if (!$row) {
            throw ApiProblem::missing();
        }
        $toEmail = (string) ($row->recipient_email ?? $row->recipient_phone);
        $delivery = $this->dispatchEmail($ctx->accountId, $toEmail, 'Notice from Ndaru Rentals', (string) $row->message_body);
        DB::update(
            'UPDATE notifications SET status = ?, suppress_reason = ?, updated_at = UTC_TIMESTAMP(6) WHERE account_id = ? AND id = ?',
            [$delivery['status'], $delivery['suppressReason'], $ctx->accountId, $nid]
        );
        return ['id' => $nid, 'status' => $delivery['status'], 'suppressReason' => $delivery['suppressReason']];
    }
}
