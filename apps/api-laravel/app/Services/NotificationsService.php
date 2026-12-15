<?php

namespace App\Services;

use App\Support\ApiProblem;
use App\Support\AuthContext;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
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

        return [
            'providerDriver' => $cfg->provider_driver ?? 'mock',
            'senderId' => $cfg->sender_id ?? 'NDARU',
            'apiEndpoint' => $cfg->api_endpoint ?? null,
            'hasApiKey' => !empty($cfg->api_key_hash),
            'testAllowlist' => $cfg && $cfg->test_allowlist ? json_decode($cfg->test_allowlist, true) : [],
            'isActive' => $cfg ? (bool) $cfg->is_active : true,
            'automaticRemindersEnabled' => $cfg ? (bool) $cfg->is_active : true,
            'lastReminderRunAt' => $lastRun && $lastRun->last_run ? Carbon::parse($lastRun->last_run, 'UTC')->toISOString() : null,
            'version' => (int) ($cfg->version ?? 1),
        ];
    }

    public function updateConfig(AuthContext $ctx, array $input): array
    {
        if (!$this->properties->isPrincipal($ctx) && !$this->can($ctx, ['notifications.manage'])) {
            throw ApiProblem::denied();
        }
        $driver = in_array($input['providerDriver'] ?? 'mock', ['mock', 'africas_talking', 'twilio', 'http_generic'], true)
            ? (string) $input['providerDriver']
            : 'mock';
        $senderId = isset($input['senderId']) ? trim((string) $input['senderId']) : null;
        $endpoint = isset($input['apiEndpoint']) && trim((string) $input['apiEndpoint']) !== '' ? trim((string) $input['apiEndpoint']) : null;
        $allowlist = is_array($input['testAllowlist'] ?? null) ? array_values(array_filter(array_map('trim', $input['testAllowlist']))) : [];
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
                'recipientPhone' => $r->recipient_phone,
                'messageBody' => $r->message_body,
                'status' => $r->status,
                'suppressReason' => $r->suppress_reason,
                'scheduledAt' => Carbon::parse($r->scheduled_at, 'UTC')->toISOString(),
                'createdAt' => Carbon::parse($r->created_at, 'UTC')->toISOString(),
            ], $rows),
        ];
    }

    public function sendManual(AuthContext $ctx, array $input): array
    {
        if (!$this->can($ctx, ['notifications.send', 'notifications.manage'])) {
            throw ApiProblem::denied();
        }
        $tenantId = strtolower(trim((string) ($input['tenantId'] ?? '')));
        $body = trim((string) ($input['messageBody'] ?? $input['message'] ?? ''));
        $invoiceId = isset($input['invoiceId']) && Str::isUuid((string) $input['invoiceId']) ? strtolower((string) $input['invoiceId']) : null;
        $leaseId = isset($input['leaseId']) && Str::isUuid((string) $input['leaseId']) ? strtolower((string) $input['leaseId']) : null;

        if (!Str::isUuid($tenantId) || $body === '') {
            throw ApiProblem::bad('Select a tenant and enter a message.');
        }

        // Notices go ONLY to the tenant (never to the contact person)
        $tenant = DB::selectOne('SELECT id, full_name, phone FROM tenants WHERE account_id = ? AND id = ?', [$ctx->accountId, $tenantId]);
        if (!$tenant) {
            throw ApiProblem::missing();
        }
        if (!$tenant->phone) {
            throw ApiProblem::bad('This tenant does not have a phone number on file.');
        }

        $cfg = DB::selectOne('SELECT * FROM sms_configs WHERE account_id = ?', [$ctx->accountId]);
        $driver = $cfg->provider_driver ?? 'mock';
        $allowlist = $cfg && $cfg->test_allowlist ? json_decode($cfg->test_allowlist, true) : [];

        $status = 'sent';
        $suppressReason = null;
        if ($driver === 'mock' && count($allowlist) > 0 && !in_array($tenant->phone, $allowlist, true)) {
            $status = 'suppressed';
            $suppressReason = 'Recipient phone is not in Test mode allowlist.';
        }

        $id = (string) Str::uuid();
        DB::insert(
            "INSERT INTO notifications(id, account_id, tenant_id, lease_id, invoice_id, channel, event_type, recipient_phone, message_body, status, suppress_reason)
             VALUES(?, ?, ?, ?, ?, 'sms', 'manual_notice', ?, ?, ?, ?)",
            [$id, $ctx->accountId, $tenant->id, $leaseId, $invoiceId, $tenant->phone, $body, $status, $suppressReason]
        );

        return [
            'id' => $id,
            'tenantId' => $tenant->id,
            'tenantName' => $tenant->full_name,
            'recipientPhone' => $tenant->phone,
            'status' => $status,
            'suppressReason' => $suppressReason,
        ];
    }

    public function evaluateRemindersForAccount(string $accountId, ?string $asOfDate = null): array
    {
        $today = $asOfDate && preg_match('/^\d{4}-\d{2}-\d{2}$/', $asOfDate)
            ? $asOfDate
            : Carbon::now('Africa/Kampala')->format('Y-m-d');

        $cfg = DB::selectOne('SELECT * FROM sms_configs WHERE account_id = ?', [$accountId]);
        if ($cfg && !$cfg->is_active) {
            return ['evaluated' => 0, 'queued' => 0, 'skipped' => 0, 'reason' => 'Automatic reminders are off'];
        }

        // Find issued unpaid invoices that are due within 3 days or overdue
        $dueCutoff = Carbon::parse($today, 'UTC')->addDays(3)->format('Y-m-d');
        $invoices = DB::select(
            "SELECT i.id AS invoice_id, i.lease_id, i.tenant_id, i.invoice_number, i.due_on, i.grace_end_on, i.currency,
                    v.balance, t.full_name, t.phone
             FROM rent_invoices i
             JOIN invoice_balance_projection v ON v.account_id = i.account_id AND v.invoice_id = i.id
             JOIN tenants t ON t.account_id = i.account_id AND t.id = i.tenant_id
             WHERE i.account_id = ? AND i.document_state = 'issued' AND v.balance > 0
               AND i.due_on <= ? AND t.archived_at IS NULL AND t.phone IS NOT NULL",
            [$accountId, $dueCutoff]
        );

        $queued = 0;
        $skipped = 0;
        foreach ($invoices as $inv) {
            $kind = (string) $inv->grace_end_on < $today ? 'overdue_notice' : 'upcoming_rent_reminder';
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
            $msg = $kind === 'overdue_notice'
                ? "Hello {$inv->full_name}, your rent invoice {$inv->invoice_number} ({$amountText}) was due on {$inv->due_on}. Please arrange payment."
                : "Hello {$inv->full_name}, friendly reminder that rent invoice {$inv->invoice_number} ({$amountText}) is due on {$inv->due_on}.";

            DB::insert(
                "INSERT INTO notifications(id, account_id, tenant_id, lease_id, invoice_id, channel, event_type, recipient_phone, message_body, schedule_key, status)
                 VALUES(?, ?, ?, ?, ?, 'sms', ?, ?, ?, ?, 'sent')",
                [(string) Str::uuid(), $accountId, $inv->tenant_id, $inv->lease_id, $inv->invoice_id, $kind, $inv->phone, $msg, $scheduleKey]
            );
            $queued++;
        }

        // Record scheduler run in audit_events
        DB::insert(
            "INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
             VALUES(?, NULL, 'notifications.reminders_run', 'landlord_account', ?, ?, ?)",
            [$accountId, $accountId, (string) Str::uuid(), "Reminders evaluated: queued={$queued}, skipped={$skipped}"]
        );

        return [
            'asOfDate' => $today,
            'evaluated' => count($invoices),
            'queued' => $queued,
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
        DB::update(
            "UPDATE notifications SET status = 'sent', suppress_reason = NULL, updated_at = UTC_TIMESTAMP(6) WHERE account_id = ? AND id = ?",
            [$ctx->accountId, $nid]
        );
        return ['id' => $nid, 'status' => 'sent'];
    }
}
