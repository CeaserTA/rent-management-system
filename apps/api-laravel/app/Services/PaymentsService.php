<?php

namespace App\Services;

use App\Support\ApiProblem;
use App\Support\AuthContext;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class PaymentsService
{
    private const READ_CODES = ['payments.read', 'payments.record', 'invoices.read', 'invoices.manage'];
    private const METHODS = ['cash', 'bank_transfer', 'mobile_money', 'cheque'];

    public function __construct(
        private readonly PropertiesService $properties,
        private readonly BillingService $billing,
        private readonly NotificationsService $notifications,
    ) {}

    private function localDate(string $timezone): string
    {
        try {
            return Carbon::now($timezone)->format('Y-m-d');
        } catch (\Throwable) {
            return Carbon::now('UTC')->format('Y-m-d');
        }
    }

    public function can(AuthContext $ctx, array $codes, ?string $propertyId = null): bool
    {
        return $this->billing->can($ctx, $codes, $propertyId);
    }

    public function allow(AuthContext $ctx, array $codes, ?string $propertyId = null): void
    {
        $this->billing->allow($ctx, $codes, $propertyId);
    }

    private function nextReceiptNumber(string $accountId): string
    {
        $row = DB::selectOne('SELECT next_number FROM payment_counters WHERE account_id = ? FOR UPDATE', [$accountId]);
        if (!$row) {
            DB::insert('INSERT INTO payment_counters(account_id, next_number) VALUES(?, 2)', [$accountId]);
            $num = 1;
        } else {
            $num = (int) $row->next_number;
            DB::update('UPDATE payment_counters SET next_number = next_number + 1 WHERE account_id = ?', [$accountId]);
        }
        $prefix = Carbon::now('UTC')->format('Ymd');
        return 'REC-' . $prefix . '-' . str_pad((string) $num, 5, '0', STR_PAD_LEFT);
    }

    public function recordOptions(AuthContext $ctx): array
    {
        if ($ctx->contextType !== 'membership' || $ctx->role === 'coowner') {
            return ['canRecord' => false, 'leases' => [], 'filterLeases' => []];
        }
        $canRecord = $this->can($ctx, ['payments.record']);
        $principal = $this->properties->isPrincipal($ctx);
        $readPh = implode(',', array_fill(0, count(self::READ_CODES), '?'));

        $rows = DB::select(
            "SELECT l.id, t.full_name AS tenantName, p.name AS propertyName, u.name AS unitName,
                    l.currency, l.start_on AS startOn, l.state
             FROM leases l
             JOIN tenants t ON t.account_id = l.account_id AND t.id = l.tenant_id
             JOIN properties p ON p.account_id = l.account_id AND p.id = l.property_id
             JOIN units u ON u.account_id = l.account_id AND u.id = l.unit_id
             WHERE l.account_id = ?
               AND (? = 1 OR EXISTS(
                 SELECT 1 FROM membership_grants g
                 WHERE g.account_id = l.account_id AND g.membership_id = ?
                   AND g.permission_code IN ($readPh)
                   AND (g.resource_id IS NULL OR g.resource_id = l.id OR g.resource_id = l.property_id)
               ))
             ORDER BY CASE WHEN l.state = 'active' THEN 0 ELSE 1 END, t.full_name ASC, p.name ASC, u.name ASC",
            array_merge([$ctx->accountId, ($principal || $canRecord) ? 1 : 0, $ctx->contextId], self::READ_CODES)
        );

        $mapped = array_map(fn ($r) => [
            'id' => $r->id,
            'tenantName' => $r->tenantName,
            'propertyName' => $r->propertyName,
            'unitName' => $r->unitName,
            'currency' => $r->currency,
            'startOn' => $r->startOn,
            'state' => $r->state,
        ], $rows);

        return [
            'canRecord' => $canRecord,
            'leases' => $canRecord ? array_values(array_filter($mapped, fn ($r) => in_array($r['state'], ['active', 'closed'], true))) : [],
            'filterLeases' => $mapped,
        ];
    }

    public function recordContext(AuthContext $ctx, string $leaseId, ?string $invoiceId = null): array
    {
        $lid = strtolower($leaseId);
        $lease = DB::selectOne(
            "SELECT l.id, l.tenant_id, l.property_id, l.currency, l.state, p.timezone, p.name AS property_name, u.name AS unit_name, t.full_name AS tenant_name
             FROM leases l
             JOIN properties p ON p.account_id = l.account_id AND p.id = l.property_id
             JOIN units u ON u.account_id = l.account_id AND u.id = l.unit_id
             JOIN tenants t ON t.account_id = l.account_id AND t.id = l.tenant_id
             WHERE l.account_id = ? AND l.id = ?",
            [$ctx->accountId, $lid]
        );
        if (!$lease) {
            throw ApiProblem::missing();
        }
        $this->allow($ctx, self::READ_CODES, $lease->property_id);

        $openInvoices = DB::select(
            "SELECT i.id, i.invoice_number AS invoiceNumber, i.due_on AS dueOn, i.currency,
                    v.net_charges AS netCharges, v.net_allocated AS netAllocated, v.balance AS balanceDue
             FROM rent_invoices i
             JOIN invoice_balance_projection v ON v.account_id = i.account_id AND v.invoice_id = i.id
             WHERE i.account_id = ? AND i.lease_id = ? AND i.document_state = 'issued' AND v.balance > 0
             ORDER BY i.due_on ASC, i.invoice_number ASC",
            [$ctx->accountId, $lid]
        );

        $credit = $this->availableCredit($ctx->accountId, $lease->tenant_id, $lease->property_id, $lease->currency);

        return [
            'leaseId' => $lease->id,
            'tenantName' => $lease->tenant_name,
            'propertyName' => $lease->property_name,
            'unitName' => $lease->unit_name,
            'currency' => $lease->currency,
            'today' => $this->localDate($lease->timezone ?: 'Africa/Kampala'),
            'availableCredit' => number_format($credit, 4, '.', ''),
            'openInvoices' => array_map(fn ($inv) => [
                'id' => $inv->id,
                'invoiceNumber' => $inv->invoiceNumber,
                'dueOn' => $inv->dueOn,
                'currency' => $inv->currency,
                'balanceDue' => number_format((float) $inv->balanceDue, 4, '.', ''),
            ], $openInvoices),
            'selectedInvoiceId' => $invoiceId ? strtolower($invoiceId) : ($openInvoices[0]->id ?? null),
        ];
    }

    private function availableCredit(string $accountId, string $tenantId, string $propertyId, string $currency): float
    {
        $row = DB::selectOne(
            "SELECT COALESCE(SUM(f.original_amount), 0) - COALESCE((
                SELECT SUM(a.amount * a.direction)
                FROM payment_allocations a
                JOIN payment_funds f2 ON f2.account_id = a.account_id AND f2.id = a.fund_id
                JOIN payments p2 ON p2.account_id = f2.account_id AND p2.id = f2.payment_id
                WHERE a.account_id = ? AND f2.tenant_id = ? AND f2.property_id = ? AND f2.currency = ?
                  AND f2.purpose = 'ordinary' AND p2.state = 'posted'
             ), 0) AS credit
             FROM payment_funds f
             JOIN payments p ON p.account_id = f.account_id AND p.id = f.payment_id
             WHERE f.account_id = ? AND f.tenant_id = ? AND f.property_id = ? AND f.currency = ?
               AND f.purpose = 'ordinary' AND p.state = 'posted'",
            [$accountId, $tenantId, $propertyId, $currency, $accountId, $tenantId, $propertyId, $currency]
        );
        return max(0.0, (float) ($row->credit ?? 0));
    }

    private function allocateFundOldestFirst(string $accountId, string $fundId, string $leaseId, float $availableAmount, string $recognitionDate): array
    {
        $remaining = $availableAmount;
        $allocations = [];
        if ($remaining <= 0.00001) {
            return $allocations;
        }

        // Oldest-first open invoices for this lease
        $openInvoices = DB::select(
            "SELECT i.id, i.invoice_number, v.balance
             FROM rent_invoices i
             JOIN invoice_balance_projection v ON v.account_id = i.account_id AND v.invoice_id = i.id
             WHERE i.account_id = ? AND i.lease_id = ? AND i.document_state = 'issued' AND v.balance > 0
             ORDER BY i.due_on ASC, i.invoice_number ASC",
            [$accountId, $leaseId]
        );

        foreach ($openInvoices as $inv) {
            if ($remaining <= 0.00001) {
                break;
            }
            $lines = DB::select(
                "SELECT l.id, l.amount
                   + COALESCE((SELECT SUM(adj.signed_amount) FROM invoice_adjustments adj WHERE adj.account_id = l.account_id AND adj.line_id = l.id), 0)
                   - COALESCE((SELECT SUM(pa.amount * pa.direction) FROM payment_allocations pa WHERE pa.account_id = l.account_id AND pa.invoice_line_id = l.id), 0) AS line_due
                 FROM invoice_lines l
                 WHERE l.account_id = ? AND l.invoice_id = ?
                 ORDER BY l.line_number ASC",
                [$accountId, $inv->id]
            );

            foreach ($lines as $ln) {
                if ($remaining <= 0.00001) {
                    break;
                }
                $lineDue = (float) ($ln->line_due ?? 0);
                if ($lineDue <= 0.00001) {
                    continue;
                }
                $apply = min($remaining, $lineDue);
                $allocId = (string) Str::uuid();
                DB::insert(
                    'INSERT INTO payment_allocations(id, account_id, fund_id, invoice_id, invoice_line_id, amount, direction, recognition_date)
                     VALUES(?, ?, ?, ?, ?, ?, 1, ?)',
                    [$allocId, $accountId, $fundId, $inv->id, $ln->id, number_format($apply, 4, '.', ''), $recognitionDate]
                );
                $allocations[] = [
                    'id' => $allocId,
                    'invoiceId' => $inv->id,
                    'invoiceNumber' => $inv->invoice_number,
                    'invoiceLineId' => $ln->id,
                    'amount' => number_format($apply, 4, '.', ''),
                ];
                $remaining = round($remaining - $apply, 4);
            }
        }

        return $allocations;
    }

    public function recordCash(AuthContext $ctx, array $input): array
    {
        $leaseId = strtolower(trim((string) ($input['leaseId'] ?? '')));
        $amount = (string) ($input['amount'] ?? '');
        $method = (string) ($input['method'] ?? 'cash');
        $receivedAt = (string) ($input['receivedAt'] ?? Carbon::now('UTC')->toISOString());
        $reference = isset($input['reference']) && trim((string) $input['reference']) !== '' ? trim((string) $input['reference']) : null;
        $notes = trim((string) ($input['notes'] ?? ''));
        $purposeRaw = (string) ($input['purpose'] ?? 'ordinary');
        $purpose = in_array($purposeRaw, ['ordinary', 'advance'], true) ? $purposeRaw : 'ordinary';

        if (!Str::isUuid($leaseId) || !preg_match('/^(0|[1-9]\d{0,15})(\.\d{1,4})?$/', $amount) || (float) $amount <= 0) {
            throw ApiProblem::bad('Select a lease and enter a payment amount greater than zero.');
        }
        if (!in_array($method, self::METHODS, true)) {
            throw ApiProblem::bad('Select a valid payment method (Cash, Bank transfer, Mobile money, or Cheque).');
        }

        return DB::transaction(function () use ($ctx, $leaseId, $amount, $method, $receivedAt, $reference, $notes, $purpose) {
            $lease = DB::selectOne(
                "SELECT l.id, l.tenant_id, l.property_id, l.currency, l.state, p.timezone, p.name AS property_name, u.name AS unit_name, t.full_name AS tenant_name
                 FROM leases l
                 JOIN properties p ON p.account_id = l.account_id AND p.id = l.property_id
                 JOIN units u ON u.account_id = l.account_id AND u.id = l.unit_id
                 JOIN tenants t ON t.account_id = l.account_id AND t.id = l.tenant_id
                 WHERE l.account_id = ? AND l.id = ? FOR UPDATE",
                [$ctx->accountId, $leaseId]
            );
            if (!$lease) {
                throw ApiProblem::missing();
            }
            $this->allow($ctx, ['payments.record'], $lease->property_id);
            if (!in_array($lease->state, ['active', 'closed'], true)) {
                throw ApiProblem::conflict('Payments can only be recorded on active or closed billable leases.');
            }

            $paymentId = (string) Str::uuid();
            $receiptNumber = $this->nextReceiptNumber($ctx->accountId);
            $receivedDt = Carbon::parse($receivedAt, 'UTC');
            $recognitionDate = $this->localDate($lease->timezone ?: 'Africa/Kampala');
            $formattedAmount = number_format((float) $amount, 4, '.', '');

            DB::insert(
                "INSERT INTO payments(id, account_id, tenant_id, lease_id, property_id, amount_received, currency, received_at, method, receipt_number, reference, state, notes, recorded_by)
                 VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'posted', ?, ?)",
                [
                    $paymentId, $ctx->accountId, $lease->tenant_id, $lease->id, $lease->property_id,
                    $formattedAmount, $lease->currency, $receivedDt->format('Y-m-d H:i:s.u'),
                    $method, $receiptNumber, $reference, $notes, $ctx->userId,
                ]
            );

            $fundId = (string) Str::uuid();
            DB::insert(
                'INSERT INTO payment_funds(id, account_id, payment_id, tenant_id, property_id, currency, purpose, original_amount)
                 VALUES(?, ?, ?, ?, ?, ?, ?, ?)',
                [$fundId, $ctx->accountId, $paymentId, $lease->tenant_id, $lease->property_id, $lease->currency, $purpose, $formattedAmount]
            );

            $allocations = $this->allocateFundOldestFirst($ctx->accountId, $fundId, $lease->id, (float) $amount, $recognitionDate);
            $allocatedTotal = array_sum(array_map(fn ($a) => (float) $a['amount'], $allocations));
            $unallocated = max(0.0, round((float) $amount - $allocatedTotal, 4));

            // Immutable receipt snapshot
            $snapshot = [
                'receiptNumber' => $receiptNumber,
                'paymentId' => $paymentId,
                'tenantName' => $lease->tenant_name,
                'propertyName' => $lease->property_name,
                'unitName' => $lease->unit_name,
                'amountReceived' => $formattedAmount,
                'currency' => $lease->currency,
                'method' => $method,
                'reference' => $reference,
                'receivedAt' => $receivedDt->toISOString(),
                'allocations' => $allocations,
                'unallocatedCredit' => number_format($unallocated, 4, '.', ''),
            ];
            DB::insert(
                'INSERT INTO receipts(id, account_id, receipt_number, payment_id, snapshot)
                 VALUES(?, ?, ?, ?, ?)',
                [(string) Str::uuid(), $ctx->accountId, $receiptNumber, $paymentId, json_encode($snapshot, JSON_THROW_ON_ERROR)]
            );

            // Auto-promote prospect tenant to active upon any recorded payment (Phase 7 rule)
            DB::update(
                "UPDATE tenants SET state = 'active', version = version + 1, updated_at = UTC_TIMESTAMP(6)
                 WHERE account_id = ? AND id = ? AND state = 'prospect' AND archived_at IS NULL",
                [$ctx->accountId, $lease->tenant_id]
            );

            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [$ctx->accountId, $ctx->userId, 'payment.recorded', 'payment', $paymentId, $ctx->requestId, "Receipt {$receiptNumber} recorded"]
            );

            // Auto-send free payment receipt email to tenant if email is on file
            $this->notifications->sendPaymentReceiptEmail(
                $ctx->accountId,
                $paymentId,
                $lease->id,
                $lease->tenant_id,
                $receiptNumber,
                number_format((float) $amount, 0),
                $lease->currency,
                $lease->property_name,
                $lease->unit_name
            );

            return [
                'id' => $paymentId,
                'paymentId' => $paymentId,
                'receiptNumber' => $receiptNumber,
                'amountReceived' => $formattedAmount,
                'currency' => $lease->currency,
                'method' => $method,
                'state' => 'posted',
                'version' => 1,
                'allocations' => $allocations,
                'unallocatedCredit' => number_format($unallocated, 4, '.', ''),
            ];
        });
    }

    public function listPayments(AuthContext $ctx, array $filters = []): array
    {
        if ($ctx->role === 'coowner') {
            throw ApiProblem::denied();
        }
        $principal = $this->properties->isPrincipal($ctx);
        $isTenant = $ctx->contextType === 'tenant';
        $leaseId = isset($filters['leaseId']) && Str::isUuid((string) $filters['leaseId']) ? strtolower((string) $filters['leaseId']) : null;
        $tenantId = isset($filters['tenantId']) && Str::isUuid((string) $filters['tenantId']) ? strtolower((string) $filters['tenantId']) : null;
        $propertyId = isset($filters['propertyId']) && Str::isUuid((string) $filters['propertyId']) ? strtolower((string) $filters['propertyId']) : null;

        $readPh = implode(',', array_fill(0, count(self::READ_CODES), '?'));
        $rows = DB::select(
            "SELECT p.*, t.full_name AS tenant_name, pr.name AS property_name, u.name AS unit_name
             FROM payments p
             JOIN tenants t ON t.account_id = p.account_id AND t.id = p.tenant_id
             JOIN leases l ON l.account_id = p.account_id AND l.id = p.lease_id
             JOIN properties pr ON pr.account_id = p.account_id AND pr.id = p.property_id
             JOIN units u ON u.account_id = p.account_id AND u.id = l.unit_id
             WHERE p.account_id = ?
               AND (? IS NULL OR p.lease_id = ?)
               AND (? IS NULL OR p.tenant_id = ?)
               AND (? IS NULL OR p.property_id = ?)
               AND (
                 (? = 1 AND EXISTS(
                   SELECT 1 FROM tenant_links x
                   WHERE x.account_id = p.account_id AND x.id = ? AND x.user_id = ? AND x.tenant_id = p.tenant_id AND x.state = 'active' AND x.grant_version = ?
                 ))
                 OR (? = 0 AND (? = 1 OR EXISTS(
                   SELECT 1 FROM membership_grants g
                   WHERE g.account_id = p.account_id AND g.membership_id = ?
                     AND g.permission_code IN ($readPh)
                     AND (g.resource_id IS NULL OR g.resource_id = p.property_id)
                 )))
               )
             ORDER BY p.received_at DESC, p.created_at DESC LIMIT 100",
            array_merge(
                [
                    $ctx->accountId,
                    $leaseId, $leaseId,
                    $tenantId, $tenantId,
                    $propertyId, $propertyId,
                    $isTenant ? 1 : 0, $ctx->contextId, $ctx->userId, $ctx->grantVersion,
                    $isTenant ? 1 : 0, $principal ? 1 : 0, $ctx->contextId,
                ],
                self::READ_CODES
            )
        );

        return [
            'items' => array_map(fn ($r) => [
                'id' => $r->id,
                'leaseId' => $r->lease_id,
                'tenantId' => $r->tenant_id,
                'tenantName' => $r->tenant_name,
                'propertyId' => $r->property_id,
                'propertyName' => $r->property_name,
                'unitName' => $r->unit_name,
                'receiptNumber' => $r->receipt_number,
                'amountReceived' => (string) $r->amount_received,
                'currency' => $r->currency,
                'method' => $r->method,
                'reference' => $r->reference,
                'state' => $r->state,
                'notes' => $r->notes,
                'receivedAt' => Carbon::parse($r->received_at, 'UTC')->toISOString(),
                'version' => (int) $r->version,
                'canReverse' => !$isTenant && $r->state === 'posted' && $this->can($ctx, ['payments.record', 'payments.reverse'], $r->property_id),
            ], $rows),
        ];
    }

    public function paymentDetail(AuthContext $ctx, string $paymentId): array
    {
        $pid = strtolower($paymentId);
        $p = DB::selectOne(
            "SELECT p.*, t.full_name AS tenant_name, pr.name AS property_name, u.name AS unit_name
             FROM payments p
             JOIN tenants t ON t.account_id = p.account_id AND t.id = p.tenant_id
             JOIN leases l ON l.account_id = p.account_id AND l.id = p.lease_id
             JOIN properties pr ON pr.account_id = p.account_id AND pr.id = p.property_id
             JOIN units u ON u.account_id = p.account_id AND u.id = l.unit_id
             WHERE p.account_id = ? AND p.id = ?",
            [$ctx->accountId, $pid]
        );
        if (!$p) {
            throw ApiProblem::missing();
        }
        $this->allow($ctx, self::READ_CODES, $p->property_id);

        $allocs = DB::select(
            "SELECT a.id, a.invoice_id AS invoiceId, i.invoice_number AS invoiceNumber, a.invoice_line_id AS invoiceLineId,
                    a.amount, a.direction, a.recognition_date AS recognitionDate, a.reversal_of_id AS reversalOfId
             FROM payment_allocations a
             JOIN payment_funds f ON f.account_id = a.account_id AND f.id = a.fund_id
             JOIN rent_invoices i ON i.account_id = a.account_id AND i.id = a.invoice_id
             WHERE a.account_id = ? AND f.payment_id = ?
             ORDER BY a.created_at ASC",
            [$ctx->accountId, $pid]
        );

        return [
            'id' => $p->id,
            'leaseId' => $p->lease_id,
            'tenantId' => $p->tenant_id,
            'tenantName' => $p->tenant_name,
            'propertyId' => $p->property_id,
            'propertyName' => $p->property_name,
            'unitName' => $p->unit_name,
            'receiptNumber' => $p->receipt_number,
            'amountReceived' => (string) $p->amount_received,
            'currency' => $p->currency,
            'method' => $p->method,
            'reference' => $p->reference,
            'state' => $p->state,
            'notes' => $p->notes,
            'receivedAt' => Carbon::parse($p->received_at, 'UTC')->toISOString(),
            'version' => (int) $p->version,
            'allocations' => $allocs,
        ];
    }

    public function reversePayment(AuthContext $ctx, array $input): array
    {
        $pid = strtolower(trim((string) ($input['paymentId'] ?? '')));
        $reason = trim((string) ($input['reason'] ?? ''));
        if (!Str::isUuid($pid) || mb_strlen($reason) < 3) {
            throw ApiProblem::bad('Select a payment and provide a reason for reversal.');
        }

        return DB::transaction(function () use ($ctx, $pid, $reason) {
            $p = DB::selectOne('SELECT * FROM payments WHERE account_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $pid]);
            if (!$p) {
                throw ApiProblem::missing();
            }
            $this->allow($ctx, ['payments.record', 'payments.reverse'], $p->property_id);
            if ($p->state !== 'posted') {
                throw ApiProblem::conflict('Only posted receipts can be reversed.');
            }

            $principal = $this->properties->isPrincipal($ctx);
            if (!$principal) {
                // Staff requests require Super Admin approval
                $reqId = (string) Str::uuid();
                DB::insert(
                    "INSERT INTO financial_correction_requests(id, account_id, target_type, target_id, action_kind, reason, requested_by, state)
                     VALUES(?, ?, 'payment', ?, 'reverse', ?, ?, 'pending')",
                    [$reqId, $ctx->accountId, $pid, $reason, $ctx->userId]
                );
                return [
                    'status' => 'pending_approval',
                    'requestId' => $reqId,
                    'paymentId' => $pid,
                ];
            }

            // Principal/Super Admin reverses immediately with offsetting -1 allocation rows
            $allocs = DB::select(
                "SELECT a.* FROM payment_allocations a
                 JOIN payment_funds f ON f.account_id = a.account_id AND f.id = a.fund_id
                 WHERE a.account_id = ? AND f.payment_id = ? AND a.direction = 1
                   AND NOT EXISTS (SELECT 1 FROM payment_allocations r WHERE r.account_id = a.account_id AND r.reversal_of_id = a.id)",
                [$ctx->accountId, $pid]
            );
            $today = $this->localDate('Africa/Kampala');
            foreach ($allocs as $a) {
                DB::insert(
                    'INSERT INTO payment_allocations(id, account_id, fund_id, invoice_id, invoice_line_id, amount, direction, recognition_date, override_reason, reversal_of_id)
                     VALUES(?, ?, ?, ?, ?, ?, -1, ?, ?, ?)',
                    [(string) Str::uuid(), $ctx->accountId, $a->fund_id, $a->invoice_id, $a->invoice_line_id, $a->amount, $today, $reason, $a->id]
                );
            }

            DB::update(
                "UPDATE payments SET state = 'reversed', version = version + 1 WHERE account_id = ? AND id = ?",
                [$ctx->accountId, $pid]
            );
            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [$ctx->accountId, $ctx->userId, 'payment.reversed', 'payment', $pid, $ctx->requestId, $reason]
            );

            return [
                'status' => 'reversed',
                'paymentId' => $pid,
                'receiptNumber' => $p->receipt_number,
                'reversedAllocations' => count($allocs),
            ];
        });
    }

    public function depositSummary(AuthContext $ctx, string $leaseId): array
    {
        $lid = strtolower($leaseId);
        $lease = DB::selectOne('SELECT id, property_id, currency FROM leases WHERE account_id = ? AND id = ?', [$ctx->accountId, $lid]);
        if (!$lease) {
            throw ApiProblem::missing();
        }
        $this->allow($ctx, self::READ_CODES, $lease->property_id);

        $proj = DB::selectOne(
            'SELECT * FROM deposit_balance_projection WHERE account_id = ? AND lease_id = ?',
            [$ctx->accountId, $lid]
        );
        if (!$proj) {
            return ['summary' => null, 'depositAccount' => null, 'entries' => []];
        }
        $entries = DB::select(
            'SELECT id, type, amount, direction, effective_at AS effectiveAt, receipt_method AS receiptMethod, reference, reason
             FROM deposit_entries WHERE account_id = ? AND deposit_account_id = ? ORDER BY effective_at ASC',
            [$ctx->accountId, $proj->deposit_account_id]
        );

        $accountSummary = [
            'id' => $proj->deposit_account_id,
            'depositAccountId' => $proj->deposit_account_id,
            'leaseId' => $proj->lease_id,
            'currency' => $proj->currency,
            'initialExpectedAmount' => (string) $proj->initial_expected_amount,
            'netReceived' => number_format((float) ($proj->net_received ?? 0), 4, '.', ''),
            'netDeducted' => number_format((float) ($proj->net_deducted ?? 0), 4, '.', ''),
            'netRefunded' => number_format((float) ($proj->net_refunded ?? 0), 4, '.', ''),
            'netTransferredIn' => number_format((float) ($proj->net_transferred_in ?? 0), 4, '.', ''),
            'netTransferredOut' => number_format((float) ($proj->net_transferred_out ?? 0), 4, '.', ''),
            'heldBalance' => number_format((float) ($proj->held_balance ?? 0), 4, '.', ''),
            'expectedOutstanding' => number_format((float) ($proj->expected_outstanding ?? 0), 4, '.', ''),
        ];

        return [
            'summary' => $accountSummary,
            'depositAccount' => $accountSummary,
            'entries' => array_map(fn ($e) => [
                'id' => $e->id,
                'type' => $e->type,
                'amount' => (string) $e->amount,
                'direction' => (int) $e->direction,
                'effectiveAt' => Carbon::parse($e->effectiveAt, 'UTC')->toISOString(),
                'receiptMethod' => $e->receiptMethod,
                'reference' => $e->reference,
                'reason' => $e->reason,
            ], $entries),
        ];
    }

    public function recordDepositEntry(AuthContext $ctx, array $input): array
    {
        $leaseId = strtolower(trim((string) ($input['leaseId'] ?? '')));
        $type = (string) ($input['type'] ?? '');
        $amount = (string) ($input['amount'] ?? '');
        $reason = trim((string) ($input['reason'] ?? ''));
        $reference = isset($input['reference']) && trim((string) $input['reference']) !== '' ? trim((string) $input['reference']) : null;

        if (!Str::isUuid($leaseId) || !in_array($type, ['receipt', 'deduction', 'refund'], true) || !preg_match('/^(0|[1-9]\d{0,15})(\.\d{1,4})?$/', $amount) || (float) $amount <= 0) {
            throw ApiProblem::bad('Select a lease, valid deposit transaction type, and positive amount.');
        }
        if (in_array($type, ['deduction', 'refund'], true) && mb_strlen($reason) < 3) {
            throw ApiProblem::bad('Provide a reason for deposit deductions and refunds.');
        }

        return DB::transaction(function () use ($ctx, $leaseId, $type, $amount, $reason, $reference) {
            $lease = DB::selectOne('SELECT id, property_id, currency FROM leases WHERE account_id = ? AND id = ?', [$ctx->accountId, $leaseId]);
            if (!$lease) {
                throw ApiProblem::missing();
            }
            $this->allow($ctx, ['payments.record', 'deposits.manage'], $lease->property_id);

            $proj = DB::selectOne('SELECT * FROM deposit_balance_projection WHERE account_id = ? AND lease_id = ?', [$ctx->accountId, $leaseId]);
            if (!$proj) {
                throw ApiProblem::conflict('Deposit account is not initialized for this lease.');
            }
            if (in_array($type, ['deduction', 'refund'], true) && (float) $amount > (float) ($proj->held_balance ?? 0) + 0.00001) {
                throw ApiProblem::conflict('Amount exceeds the deposit balance currently held.');
            }

            $direction = $type === 'receipt' ? 1 : -1;
            $entryId = (string) Str::uuid();
            DB::insert(
                'INSERT INTO deposit_entries(id, account_id, deposit_account_id, type, amount, direction, receipt_method, reference, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [
                    $entryId, $ctx->accountId, $proj->deposit_account_id, $type,
                    number_format((float) $amount, 4, '.', ''), $direction,
                    $type === 'receipt' ? 'cash' : null, $reference, $reason ?: 'Security deposit received',
                ]
            );

            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [$ctx->accountId, $ctx->userId, "deposit.{$type}", 'deposit_account', $proj->deposit_account_id, $ctx->requestId, $reason ?: "Deposit {$type}"]
            );

            return $this->depositSummary($ctx, $leaseId);
        });
    }

    public function completeMoveOut(AuthContext $ctx, string $leaseId, array $input): array
    {
        $lid = strtolower($leaseId);
        $disposition = (string) ($input['residualDebtDisposition'] ?? 'none');
        $reason = trim((string) ($input['reason'] ?? 'Move-out financial closure completed')) ?: 'Move-out financial closure completed';

        if (!in_array($disposition, ['none', 'retain_debt', 'write_off'], true)) {
            throw ApiProblem::bad('Select a valid unpaid balance disposition.');
        }

        return DB::transaction(function () use ($ctx, $lid, $disposition, $reason) {
            $lease = DB::selectOne('SELECT * FROM leases WHERE account_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $lid]);
            if (!$lease) {
                throw ApiProblem::missing();
            }
            if (!$this->properties->isPrincipal($ctx) && !$this->can($ctx, ['moveouts.complete'], $lease->property_id)) {
                throw ApiProblem::denied('Only a Super Admin or authorized manager with move-out closure permission can complete final move-out.');
            }

            $mo = DB::selectOne('SELECT * FROM move_outs WHERE account_id = ? AND lease_id = ? FOR UPDATE', [$ctx->accountId, $lid]);
            if (!$mo) {
                throw ApiProblem::conflict('Save the move-out checklist before completing move-out.');
            }
            if ($mo->state === 'completed') {
                throw ApiProblem::conflict('Move-out is already completed.');
            }

            // Ensure held deposit is settled (0) before final move-out
            $dep = DB::selectOne('SELECT held_balance FROM deposit_balance_projection WHERE account_id = ? AND lease_id = ?', [$ctx->accountId, $lid]);
            if ($dep && (float) ($dep->held_balance ?? 0) > 0.00001) {
                throw ApiProblem::conflict('Settle the held security deposit (deduct or refund to zero) before completing move-out.');
            }

            $outcome = $disposition === 'none' ? 'settled' : ($disposition === 'write_off' ? 'written_off' : 'debt_retained');
            DB::update(
                "UPDATE move_outs SET state = 'completed', outcome = ?, completed_by = ?, completed_at = UTC_TIMESTAMP(6), actual_vacating_on = COALESCE(actual_vacating_on, intended_vacating_on), version = version + 1
                 WHERE account_id = ? AND id = ?",
                [$outcome, $ctx->userId, $ctx->accountId, $mo->id]
            );
            DB::update(
                "UPDATE leases SET state = 'terminated', closed_at = UTC_TIMESTAMP(6), version = version + 1 WHERE account_id = ? AND id = ?",
                [$ctx->accountId, $lid]
            );
            DB::delete(
                'DELETE FROM occupancy_blocks WHERE account_id = ? AND lease_id = ?',
                [$ctx->accountId, $lid]
            );
            $hasOtherActive = DB::selectOne(
                "SELECT 1 AS ok FROM leases WHERE account_id = ? AND tenant_id = ? AND state = 'active' LIMIT 1",
                [$ctx->accountId, $lease->tenant_id]
            );
            if (!$hasOtherActive) {
                DB::update(
                    "UPDATE tenants SET state = 'past', version = version + 1, updated_at = UTC_TIMESTAMP(6)
                     WHERE account_id = ? AND id = ? AND state = 'active' AND archived_at IS NULL",
                    [$ctx->accountId, $lease->tenant_id]
                );
            }
            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [$ctx->accountId, $ctx->userId, 'move_out.completed', 'lease', $lid, $ctx->requestId, $reason]
            );

            return [
                'leaseId' => $lid,
                'leaseState' => 'terminated',
                'moveOutState' => 'completed',
                'outcome' => $outcome,
            ];
        });
    }
}
