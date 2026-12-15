<?php

namespace App\Services;

use App\Support\ApiProblem;
use App\Support\AuthContext;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class BillingService
{
    private const READ_CODES = ['invoices.read', 'invoices.manage', 'invoices.correct', 'billing.run', 'payments.read', 'payments.record'];

    public function __construct(
        private readonly PropertiesService $properties,
        private readonly LeasesService $leases,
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
        if ($ctx->contextType !== 'membership' || $ctx->role === 'coowner') {
            return false;
        }
        if ($this->properties->isPrincipal($ctx)) {
            return true;
        }
        $ph = implode(',', array_fill(0, count($codes), '?'));
        $pid = $propertyId ? strtolower($propertyId) : null;
        $row = DB::selectOne(
            "SELECT 1 AS ok FROM membership_grants
             WHERE account_id = ? AND membership_id = ? AND permission_code IN ($ph)
               AND (? IS NULL OR resource_id IS NULL OR resource_id = ?)
             LIMIT 1",
            array_merge([$ctx->accountId, $ctx->contextId], $codes, [$pid, $pid])
        );
        return $row !== null;
    }

    public function allow(AuthContext $ctx, array $codes, ?string $propertyId = null): void
    {
        if (!$this->can($ctx, $codes, $propertyId)) {
            throw ApiProblem::denied();
        }
    }

    public function capabilities(AuthContext $ctx): array
    {
        if ($ctx->contextType === 'tenant') {
            return [
                'readInvoices' => true,
                'runBilling' => false,
                'manageCharges' => false,
                'requestCorrections' => false,
                'approveCorrections' => false,
            ];
        }
        if ($ctx->role === 'coowner') {
            return [
                'readInvoices' => false,
                'runBilling' => false,
                'manageCharges' => false,
                'requestCorrections' => false,
                'approveCorrections' => false,
            ];
        }
        $principal = $this->properties->isPrincipal($ctx);
        return [
            'readInvoices' => $principal || $this->can($ctx, self::READ_CODES),
            'runBilling' => $principal || $this->can($ctx, ['billing.run', 'invoices.manage']),
            'manageCharges' => $principal || $this->can($ctx, ['invoices.manage']),
            'requestCorrections' => $principal || $this->can($ctx, ['invoices.correct', 'invoices.manage']),
            'approveCorrections' => $principal,
        ];
    }

    private function computeStatus(object $row, string $today): string
    {
        if ($row->document_state === 'voided') {
            return 'voided';
        }
        if ($row->document_state === 'waived') {
            return 'waived';
        }
        $bal = (float) ($row->balance ?? 0);
        $alloc = (float) ($row->net_allocated ?? 0);
        if ($bal <= 0.00001) {
            return 'paid';
        }
        if ((string) $row->grace_end_on < $today) {
            return 'overdue';
        }
        if ($alloc > 0.00001) {
            return 'partially_paid';
        }
        return 'issued';
    }

    private function formatInvoiceRow(object $r): array
    {
        $today = $this->localDate($r->timezone ?: 'Africa/Kampala');
        $status = $this->computeStatus($r, $today);
        $bal = (float) ($r->balance ?? 0);
        $alloc = (float) ($r->net_allocated ?? 0);
        $paymentState = $bal <= 0.00001 ? 'paid' : ($alloc > 0.00001 ? 'partially_paid' : 'unpaid');
        $delinquency = ($r->document_state !== 'issued' || $bal <= 0.00001)
            ? 'current'
            : ((string) $r->grace_end_on < $today ? 'overdue' : ((string) $r->due_on < $today ? 'grace' : 'current'));

        return [
            'id' => $r->id,
            'billingPeriodId' => $r->billing_period_id,
            'periodStart' => $r->period_start ?? $r->issue_on,
            'endExclusive' => $r->end_exclusive ?? $r->due_on,
            'scheduledIssueOn' => $r->scheduled_issue_on ?? $r->issue_on,
            'leaseId' => $r->lease_id,
            'tenantId' => $r->tenant_id,
            'tenantName' => $r->tenant_name,
            'unitId' => $r->unit_id,
            'unitName' => $r->unit_name,
            'propertyId' => $r->property_id,
            'propertyName' => $r->property_name,
            'timezone' => $r->timezone ?: 'Africa/Kampala',
            'currency' => $r->currency,
            'invoiceNumber' => $r->invoice_number,
            'issueOn' => $r->issue_on,
            'dueOn' => $r->due_on,
            'graceEndOn' => $r->grace_end_on,
            'documentState' => $r->document_state,
            'status' => $status,
            'paymentState' => $paymentState,
            'paymentStatus' => $status,
            'delinquency' => $delinquency,
            'netCharges' => number_format((float) ($r->net_charges ?? 0), 4, '.', ''),
            'netAllocated' => number_format($alloc, 4, '.', ''),
            'amountPaid' => number_format($alloc, 4, '.', ''),
            'balance' => number_format($bal, 4, '.', ''),
            'balanceDue' => number_format($bal, 4, '.', ''),
            'unpaidRent' => number_format((float) ($r->unpaid_rent ?? 0), 4, '.', ''),
            'rentDue' => number_format((float) ($r->unpaid_rent ?? 0), 4, '.', ''),
            'otherCharges' => number_format((float) ($r->other_charges ?? 0), 4, '.', ''),
            'additionalCharges' => number_format((float) ($r->other_charges ?? 0), 4, '.', ''),
            'lateFees' => number_format((float) ($r->late_fees ?? 0), 4, '.', ''),
            'version' => (int) $r->version,
            'createdAt' => Carbon::parse($r->created_at, 'UTC')->toISOString(),
        ];
    }

    public function list(AuthContext $ctx, array $filters = []): array
    {
        if ($ctx->role === 'coowner') {
            throw ApiProblem::denied();
        }
        $principal = $this->properties->isPrincipal($ctx);
        $isTenant = $ctx->contextType === 'tenant';
        $leaseId = isset($filters['leaseId']) && Str::isUuid((string) $filters['leaseId']) ? strtolower((string) $filters['leaseId']) : null;
        $tenantId = isset($filters['tenantId']) && Str::isUuid((string) $filters['tenantId']) ? strtolower((string) $filters['tenantId']) : null;
        $propertyId = isset($filters['propertyId']) && Str::isUuid((string) $filters['propertyId']) ? strtolower((string) $filters['propertyId']) : null;
        $statusFilter = isset($filters['status']) && $filters['status'] !== '' ? (string) $filters['status'] : null;

        $readPh = implode(',', array_fill(0, count(self::READ_CODES), '?'));
        $rows = DB::select(
            "SELECT i.*, bp.period_start, bp.end_exclusive, bp.scheduled_issue_on,
                    p.name AS property_name, p.timezone, u.name AS unit_name, t.full_name AS tenant_name,
                    v.net_charges, v.net_allocated, v.balance, v.unpaid_rent, v.other_charges, v.late_fees
             FROM rent_invoices i
             JOIN billing_periods bp ON bp.account_id = i.account_id AND bp.id = i.billing_period_id
             JOIN properties p ON p.account_id = i.account_id AND p.id = i.property_id
             JOIN units u ON u.account_id = i.account_id AND u.id = i.unit_id
             JOIN tenants t ON t.account_id = i.account_id AND t.id = i.tenant_id
             LEFT JOIN invoice_balance_projection v ON v.account_id = i.account_id AND v.invoice_id = i.id
             WHERE i.account_id = ?
               AND (? IS NULL OR i.lease_id = ?)
               AND (? IS NULL OR i.tenant_id = ?)
               AND (? IS NULL OR i.property_id = ?)
               AND (
                 (? = 1 AND EXISTS(
                   SELECT 1 FROM tenant_links x
                   WHERE x.account_id = i.account_id AND x.id = ? AND x.user_id = ? AND x.tenant_id = i.tenant_id AND x.state = 'active' AND x.grant_version = ?
                 ))
                 OR (? = 0 AND (? = 1 OR EXISTS(
                   SELECT 1 FROM membership_grants g
                   WHERE g.account_id = i.account_id AND g.membership_id = ?
                     AND g.permission_code IN ($readPh)
                     AND (g.resource_id IS NULL OR g.resource_id = i.property_id)
                 )))
               )
             ORDER BY i.due_on DESC, i.invoice_number DESC LIMIT 100",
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

        $items = [];
        foreach ($rows as $r) {
            $item = $this->formatInvoiceRow($r);
            if ($statusFilter && $item['status'] !== $statusFilter) {
                continue;
            }
            $items[] = $item;
        }
        return [
            'items' => $items,
            'nextAfter' => count($items) === 100 ? $items[99]['id'] : null,
        ];
    }

    public function detail(AuthContext $ctx, string $invoiceId): array
    {
        $iid = strtolower($invoiceId);
        $r = DB::selectOne(
            "SELECT i.*, bp.period_start, bp.end_exclusive, bp.scheduled_issue_on,
                    p.name AS property_name, p.timezone, u.name AS unit_name, t.full_name AS tenant_name,
                    v.net_charges, v.net_allocated, v.balance, v.unpaid_rent, v.other_charges, v.late_fees
             FROM rent_invoices i
             JOIN billing_periods bp ON bp.account_id = i.account_id AND bp.id = i.billing_period_id
             JOIN properties p ON p.account_id = i.account_id AND p.id = i.property_id
             JOIN units u ON u.account_id = i.account_id AND u.id = i.unit_id
             JOIN tenants t ON t.account_id = i.account_id AND t.id = i.tenant_id
             LEFT JOIN invoice_balance_projection v ON v.account_id = i.account_id AND v.invoice_id = i.id
             WHERE i.account_id = ? AND i.id = ?",
            [$ctx->accountId, $iid]
        );
        if (!$r) {
            throw ApiProblem::missing();
        }
        if ($ctx->contextType === 'tenant') {
            $own = DB::selectOne(
                "SELECT 1 AS ok FROM tenant_links WHERE account_id = ? AND id = ? AND user_id = ? AND tenant_id = ? AND state = 'active' AND grant_version = ?",
                [$ctx->accountId, $ctx->contextId, $ctx->userId, $r->tenant_id, $ctx->grantVersion]
            );
            if (!$own) {
                throw ApiProblem::missing();
            }
        } else {
            $this->allow($ctx, self::READ_CODES, $r->property_id);
        }

        $lines = DB::select(
            'SELECT id, line_number AS lineNumber, component, description, amount, currency, created_at AS createdAt
             FROM invoice_lines WHERE account_id = ? AND invoice_id = ? ORDER BY line_number ASC',
            [$ctx->accountId, $iid]
        );
        $adjustments = DB::select(
            'SELECT id, line_id AS lineId, currency, signed_amount AS signedAmount, posting_date AS postingDate, created_at AS createdAt
             FROM invoice_adjustments WHERE account_id = ? AND invoice_id = ? ORDER BY created_at ASC',
            [$ctx->accountId, $iid]
        );
        $requests = DB::select(
            'SELECT id, kind, line_id AS lineId, signed_amount AS signedAmount, reason, state, requested_by AS requestedBy, requested_at AS requestedAt, approved_by AS approvedBy, approved_at AS approvedAt
             FROM invoice_correction_requests WHERE account_id = ? AND invoice_id = ? ORDER BY requested_at DESC',
            [$ctx->accountId, $iid]
        );
        $events = DB::select(
            'SELECT id, event_type AS type, actor_user_id AS actor, occurred_at AS occurredAt, reason
             FROM invoice_events WHERE account_id = ? AND invoice_id = ? ORDER BY occurred_at ASC',
            [$ctx->accountId, $iid]
        );

        $base = $this->formatInvoiceRow($r);
        $principal = $this->properties->isPrincipal($ctx);
        $own = $ctx->contextType === 'tenant';

        return array_merge($base, [
            'calculationSnapshot' => $r->calculation_snapshot ? json_decode($r->calculation_snapshot, true) : null,
            'lines' => array_map(fn ($l) => [
                'id' => $l->id,
                'lineNumber' => (int) $l->lineNumber,
                'component' => $l->component,
                'description' => $l->description,
                'amount' => (string) $l->amount,
                'currency' => $l->currency,
                'createdAt' => Carbon::parse($l->createdAt, 'UTC')->toISOString(),
            ], $lines),
            'adjustments' => array_map(fn ($a) => [
                'id' => $a->id,
                'lineId' => $a->lineId,
                'currency' => $a->currency,
                'signedAmount' => (string) $a->signedAmount,
                'postingDate' => $a->postingDate,
                'createdAt' => Carbon::parse($a->createdAt, 'UTC')->toISOString(),
            ], $adjustments),
            'correctionRequests' => array_map(fn ($q) => [
                'id' => $q->id,
                'kind' => $q->kind,
                'lineId' => $q->lineId,
                'signedAmount' => $q->signedAmount !== null ? (string) $q->signedAmount : null,
                'reason' => $q->reason,
                'state' => $q->state,
                'requestedBy' => $q->requestedBy,
                'requestedAt' => Carbon::parse($q->requestedAt, 'UTC')->toISOString(),
                'approvedBy' => $q->approvedBy,
                'approvedAt' => $q->approvedAt ? Carbon::parse($q->approvedAt, 'UTC')->toISOString() : null,
            ], $requests),
            'events' => array_map(fn ($e) => [
                'id' => $e->id,
                'type' => $e->type,
                'actor' => $e->actor,
                'occurredAt' => Carbon::parse($e->occurredAt, 'UTC')->toISOString(),
                'reason' => $e->reason,
            ], $events),
            'permissions' => [
                'addCharge' => !$own && $this->can($ctx, ['invoices.manage'], $r->property_id),
                'requestCorrection' => !$own && $this->can($ctx, ['invoices.correct', 'invoices.manage'], $r->property_id),
                'approveCorrection' => !$own && $principal,
                'recordPayment' => !$own && $this->can($ctx, ['payments.record'], $r->property_id),
            ],
        ]);
    }

    public function calculation(AuthContext $ctx, string $invoiceId): array
    {
        $d = $this->detail($ctx, $invoiceId);
        return [
            'invoiceId' => $d['id'],
            'invoiceNumber' => $d['invoiceNumber'],
            'calculationSnapshot' => $d['calculationSnapshot'],
        ];
    }

    private function nextInvoiceNumber(string $accountId): string
    {
        $row = DB::selectOne('SELECT next_number FROM invoice_counters WHERE account_id = ? FOR UPDATE', [$accountId]);
        if (!$row) {
            DB::insert('INSERT INTO invoice_counters(account_id, next_number) VALUES(?, 2)', [$accountId]);
            $num = 1;
        } else {
            $num = (int) $row->next_number;
            DB::update('UPDATE invoice_counters SET next_number = next_number + 1 WHERE account_id = ?', [$accountId]);
        }
        return 'INV-' . str_pad((string) $num, 6, '0', STR_PAD_LEFT);
    }

    public function run(AuthContext $ctx, ?string $leaseId = null): array
    {
        $this->allow($ctx, ['billing.run', 'invoices.manage']);
        $lid = $leaseId ? strtolower($leaseId) : null;

        return DB::transaction(function () use ($ctx, $lid) {
            $leases = DB::select(
                "SELECT l.*, p.timezone, p.name AS property_name, u.name AS unit_name
                 FROM leases l
                 JOIN properties p ON p.account_id = l.account_id AND p.id = l.property_id
                 JOIN units u ON u.account_id = l.account_id AND u.id = l.unit_id
                 WHERE l.account_id = ? AND l.state = 'active'
                   AND (? IS NULL OR l.id = ?)
                 ORDER BY l.id ASC LIMIT 100",
                [$ctx->accountId, $lid, $lid]
            );

            $issued = [];
            foreach ($leases as $l) {
                if (!$this->can($ctx, ['billing.run', 'invoices.manage'], $l->property_id)) {
                    continue;
                }
                $today = $this->localDate($l->timezone ?: 'Africa/Kampala');
                $leadCutoff = Carbon::parse($today, 'UTC')->addDays(7)->format('Y-m-d');

                $terms = DB::selectOne(
                    'SELECT * FROM lease_terms_versions WHERE account_id = ? AND lease_id = ? AND id = ?',
                    [$ctx->accountId, $l->id, $l->base_terms_id ?? $l->current_terms_id]
                );
                if (!$terms) {
                    continue;
                }

                $monthsStep = match ($terms->billing_cycle) {
                    'quarterly' => 3,
                    'semi_annual' => 6,
                    'annual' => 12,
                    default => 1,
                };
                $isWeekly = $terms->billing_cycle === 'weekly';

                // Determine next period index
                $lastPeriod = DB::selectOne(
                    'SELECT MAX(period_index) AS max_idx, MAX(end_exclusive) AS last_end FROM billing_periods WHERE account_id = ? AND lease_id = ?',
                    [$ctx->accountId, $l->id]
                );
                $nextIdx = ((int) ($lastPeriod->max_idx ?? 0)) + 1;
                $pStart = $lastPeriod->last_end ? Carbon::parse($lastPeriod->last_end, 'UTC') : Carbon::parse($l->start_on, 'UTC');

                // Issue up to 3 due periods per run (including 7-day lead window)
                for ($step = 0; $step < 3; $step++) {
                    if ($l->end_exclusive && $pStart->format('Y-m-d') >= $l->end_exclusive) {
                        break;
                    }
                    $scheduledIssue = $pStart->copy()->subDays(7)->format('Y-m-d');
                    if ($pStart->format('Y-m-d') > $leadCutoff && $scheduledIssue > $today) {
                        break;
                    }

                    $fullEnd = $isWeekly ? $pStart->copy()->addDays(7) : $pStart->copy()->addMonthsNoOverflow($monthsStep);
                    $actualEnd = ($l->end_exclusive && $fullEnd->format('Y-m-d') > $l->end_exclusive)
                        ? Carbon::parse($l->end_exclusive, 'UTC')
                        : $fullEnd->copy();

                    // Effective amendment at period start
                    $effTerms = DB::selectOne(
                        "SELECT * FROM lease_terms_versions
                         WHERE account_id = ? AND lease_id = ?
                           AND (id = ? OR source_kind = 'amendment')
                           AND effective_from <= ?
                         ORDER BY effective_from DESC, version_number DESC LIMIT 1",
                        [$ctx->accountId, $l->id, $l->base_terms_id ?? $l->current_terms_id, $pStart->format('Y-m-d')]
                    ) ?? $terms;

                    $dueOn = $isWeekly
                        ? $pStart->format('Y-m-d')
                        : $pStart->copy()->day(min((int) ($effTerms->due_day ?? 1), $pStart->daysInMonth))->format('Y-m-d');
                    if ($dueOn < $pStart->format('Y-m-d')) {
                        $dueOn = $pStart->format('Y-m-d');
                    }
                    $graceEnd = Carbon::parse($dueOn, 'UTC')->addDays((int) $effTerms->grace_days)->format('Y-m-d');

                    $bpId = (string) Str::uuid();
                    DB::insert(
                        'INSERT INTO billing_periods(id, account_id, lease_id, terms_version_id, period_index, period_start, end_exclusive, full_end_exclusive, scheduled_issue_on, due_on, grace_end_on, currency, rent_amount)
                         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                        [
                            $bpId, $ctx->accountId, $l->id, $effTerms->id, $nextIdx,
                            $pStart->format('Y-m-d'), $actualEnd->format('Y-m-d'), $fullEnd->format('Y-m-d'),
                            $today, $dueOn, $graceEnd, $l->currency, $effTerms->rent,
                        ]
                    );

                    $invId = (string) Str::uuid();
                    $invNumber = $this->nextInvoiceNumber($ctx->accountId);
                    $snapshot = [
                        'periodIndex' => $nextIdx,
                        'periodStart' => $pStart->format('Y-m-d'),
                        'periodEndExclusive' => $actualEnd->format('Y-m-d'),
                        'termsVersionId' => $effTerms->id,
                        'rent' => (string) $effTerms->rent,
                        'prorationRule' => $effTerms->proration_rule,
                        'currency' => $l->currency,
                    ];

                    DB::insert(
                        "INSERT INTO rent_invoices(id, account_id, billing_period_id, lease_id, tenant_id, unit_id, property_id, currency, invoice_number, issue_on, due_on, grace_end_on, document_state, calculation_snapshot)
                         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'issued', ?)",
                        [
                            $invId, $ctx->accountId, $bpId, $l->id, $l->tenant_id, $l->unit_id, $l->property_id,
                            $l->currency, $invNumber, $today, $dueOn, $graceEnd, json_encode($snapshot, JSON_THROW_ON_ERROR),
                        ]
                    );
                    DB::insert(
                        "INSERT INTO invoice_lines(id, account_id, invoice_id, line_number, component, description, amount, currency)
                         VALUES(?, ?, ?, 1, 'rent', ?, ?, ?)",
                        [
                            (string) Str::uuid(), $ctx->accountId, $invId,
                            "Rent ({$pStart->format('Y-m-d')} to {$actualEnd->copy()->subDay()->format('Y-m-d')})",
                            $effTerms->rent, $l->currency,
                        ]
                    );
                    DB::insert(
                        "INSERT INTO invoice_events(id, account_id, invoice_id, event_type, actor_user_id, reason, safe_change)
                         VALUES(?, ?, ?, 'issued', ?, 'Scheduled rent invoice issued', ?)",
                        [(string) Str::uuid(), $ctx->accountId, $invId, $ctx->userId, json_encode($snapshot, JSON_THROW_ON_ERROR)]
                    );

                    $issued[] = ['invoiceId' => $invId, 'invoiceNumber' => $invNumber, 'leaseId' => $l->id, 'amount' => (string) $effTerms->rent];
                    $nextIdx++;
                    $pStart = $actualEnd;
                }
            }

            $byLease = [];
            foreach ($issued as $row) {
                $byLease[$row['leaseId']] = ($byLease[$row['leaseId']] ?? 0) + 1;
            }
            $results = [];
            foreach ($leases as $l) {
                $results[] = [
                    'leaseId' => $l->id,
                    'created' => $byLease[$l->id] ?? 0,
                    'fees' => 0,
                ];
            }

            return [
                'issuedCount' => count($issued),
                'invoices' => $issued,
                'results' => $results,
                'nextAfter' => null,
            ];
        });
    }

    public function addCharge(AuthContext $ctx, string $invoiceId, array $input, int $expectedVersion): array
    {
        $iid = strtolower($invoiceId);
        $desc = trim((string) ($input['description'] ?? ''));
        $amount = (string) ($input['amount'] ?? '');
        $reason = trim((string) ($input['reason'] ?? 'Additional charge added')) ?: 'Additional charge added';

        if ($desc === '' || !preg_match('/^(0|[1-9]\d{0,15})(\.\d{1,4})?$/', $amount) || (float) $amount <= 0) {
            throw ApiProblem::bad('Enter a charge description and an amount greater than zero.');
        }

        return DB::transaction(function () use ($ctx, $iid, $desc, $amount, $reason, $expectedVersion) {
            $inv = DB::selectOne('SELECT * FROM rent_invoices WHERE account_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $iid]);
            if (!$inv) {
                throw ApiProblem::missing();
            }
            $this->allow($ctx, ['invoices.manage'], $inv->property_id);
            if ($inv->document_state !== 'issued') {
                throw ApiProblem::conflict('Cannot add charges to a voided or waived invoice.');
            }
            if ((int) $inv->version !== $expectedVersion) {
                throw ApiProblem::conflict('Reload the invoice before adding a charge.');
            }

            $maxLine = (int) (DB::selectOne('SELECT COALESCE(MAX(line_number), 0) AS mx FROM invoice_lines WHERE account_id = ? AND invoice_id = ?', [$ctx->accountId, $iid])->mx ?? 0);
            DB::insert(
                "INSERT INTO invoice_lines(id, account_id, invoice_id, line_number, component, description, amount, currency)
                 VALUES(?, ?, ?, ?, 'additional_charge', ?, ?, ?)",
                [(string) Str::uuid(), $ctx->accountId, $iid, $maxLine + 1, $desc, $amount, $inv->currency]
            );
            DB::update('UPDATE rent_invoices SET version = version + 1 WHERE account_id = ? AND id = ?', [$ctx->accountId, $iid]);
            DB::insert(
                "INSERT INTO invoice_events(id, account_id, invoice_id, event_type, actor_user_id, reason, safe_change)
                 VALUES(?, ?, ?, 'charge_added', ?, ?, ?)",
                [(string) Str::uuid(), $ctx->accountId, $iid, $ctx->userId, $reason, json_encode(['description' => $desc, 'amount' => $amount])]
            );

            return $this->detail($ctx, $iid);
        });
    }

    public function requestCorrection(AuthContext $ctx, string $invoiceId, array $input, int $expectedVersion): array
    {
        $iid = strtolower($invoiceId);
        $kind = (string) ($input['kind'] ?? '');
        $reason = trim((string) ($input['reason'] ?? ''));
        $signedAmount = isset($input['signedAmount']) && $input['signedAmount'] !== '' ? (string) $input['signedAmount'] : null;
        $lineId = isset($input['lineId']) && Str::isUuid((string) $input['lineId']) ? strtolower((string) $input['lineId']) : null;

        if (!in_array($kind, ['void', 'waive', 'credit_adjustment', 'debit_adjustment'], true) || mb_strlen($reason) < 3) {
            throw ApiProblem::bad('Provide a valid correction type and reason.');
        }

        return DB::transaction(function () use ($ctx, $iid, $kind, $reason, $signedAmount, $lineId, $expectedVersion) {
            $inv = DB::selectOne('SELECT * FROM rent_invoices WHERE account_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $iid]);
            if (!$inv) {
                throw ApiProblem::missing();
            }
            $this->allow($ctx, ['invoices.correct', 'invoices.manage'], $inv->property_id);
            if ((int) $inv->version !== $expectedVersion) {
                throw ApiProblem::conflict('Reload the invoice before submitting a correction.');
            }

            $reqId = (string) Str::uuid();
            $principal = $this->properties->isPrincipal($ctx);

            DB::insert(
                "INSERT INTO invoice_correction_requests(id, account_id, invoice_id, kind, line_id, signed_amount, reason, expected_invoice_version, requested_by, state)
                 VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')",
                [$reqId, $ctx->accountId, $iid, $kind, $lineId, $signedAmount, $reason, $expectedVersion, $ctx->userId]
            );

            if ($principal) {
                $this->applyCorrection($ctx, $inv, $reqId, $kind, $lineId, $signedAmount, $reason);
            }

            return $this->detail($ctx, $iid);
        });
    }

    private function applyCorrection(AuthContext $ctx, object $inv, string $reqId, string $kind, ?string $lineId, ?string $signedAmount, string $reason): void
    {
        $today = $this->localDate('Africa/Kampala');
        if ($kind === 'void') {
            DB::update("UPDATE rent_invoices SET document_state = 'voided', version = version + 1 WHERE account_id = ? AND id = ?", [$ctx->accountId, $inv->id]);
        } elseif ($kind === 'waive') {
            DB::update("UPDATE rent_invoices SET document_state = 'waived', version = version + 1 WHERE account_id = ? AND id = ?", [$ctx->accountId, $inv->id]);
        } else {
            $targetLine = $lineId ?? DB::selectOne('SELECT id FROM invoice_lines WHERE account_id = ? AND invoice_id = ? ORDER BY line_number ASC LIMIT 1', [$ctx->accountId, $inv->id])?->id;
            if (!$targetLine || $signedAmount === null) {
                throw ApiProblem::bad('Adjustment requires a target line and amount.');
            }
            DB::insert(
                'INSERT INTO invoice_adjustments(id, account_id, invoice_id, line_id, currency, signed_amount, authorization_request_id, posting_date)
                 VALUES(?, ?, ?, ?, ?, ?, ?, ?)',
                [(string) Str::uuid(), $ctx->accountId, $inv->id, $targetLine, $inv->currency, $signedAmount, $reqId, $today]
            );
            DB::update('UPDATE rent_invoices SET version = version + 1 WHERE account_id = ? AND id = ?', [$ctx->accountId, $inv->id]);
        }

        DB::update(
            "UPDATE invoice_correction_requests SET state = 'approved', approved_by = ?, approved_at = UTC_TIMESTAMP(6) WHERE account_id = ? AND id = ?",
            [$ctx->userId, $ctx->accountId, $reqId]
        );
        DB::insert(
            "INSERT INTO invoice_events(id, account_id, invoice_id, event_type, actor_user_id, reason, safe_change)
             VALUES(?, ?, ?, 'corrected', ?, ?, ?)",
            [(string) Str::uuid(), $ctx->accountId, $inv->id, $ctx->userId, $reason, json_encode(['requestId' => $reqId, 'kind' => $kind])]
        );
    }

    public function decideCorrection(AuthContext $ctx, string $invoiceId, string $requestId, string $decision, string $reason, int $expectedVersion): array
    {
        if (!$this->properties->isPrincipal($ctx)) {
            throw ApiProblem::denied('Only a Super Admin can approve or reject invoice corrections.');
        }
        $iid = strtolower($invoiceId);
        $rid = strtolower($requestId);

        return DB::transaction(function () use ($ctx, $iid, $rid, $decision, $reason, $expectedVersion) {
            $inv = DB::selectOne('SELECT * FROM rent_invoices WHERE account_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $iid]);
            $req = DB::selectOne('SELECT * FROM invoice_correction_requests WHERE account_id = ? AND invoice_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $iid, $rid]);
            if (!$inv || !$req) {
                throw ApiProblem::missing();
            }
            if ($req->state !== 'pending') {
                throw ApiProblem::conflict('This correction request has already been decided.');
            }
            if ((int) $inv->version !== $expectedVersion) {
                throw ApiProblem::conflict('Reload the invoice before deciding this correction.');
            }

            if ($decision === 'approve') {
                $this->applyCorrection($ctx, $inv, $rid, $req->kind, $req->line_id, $req->signed_amount, $reason ?: $req->reason);
            } elseif ($decision === 'reject') {
                DB::update(
                    "UPDATE invoice_correction_requests SET state = 'rejected', approved_by = ?, approved_at = UTC_TIMESTAMP(6) WHERE account_id = ? AND id = ?",
                    [$ctx->userId, $ctx->accountId, $rid]
                );
            } else {
                throw ApiProblem::bad('Decision must be approve or reject.');
            }
            return $this->detail($ctx, $iid);
        });
    }

    public function runs(AuthContext $ctx): array
    {
        $this->allow($ctx, self::READ_CODES);
        $rows = DB::select(
            "SELECT event_id AS id, consumer_code AS jobName, state AS status, completed_at AS startedAt, completed_at AS finishedAt
             FROM job_runs WHERE account_id = ? AND consumer_code LIKE 'billing%' ORDER BY completed_at DESC LIMIT 50",
            [$ctx->accountId]
        );
        return array_map(fn ($r) => [
            'id' => $r->id,
            'jobName' => $r->jobName,
            'status' => $r->status,
            'startedAt' => Carbon::parse($r->startedAt, 'UTC')->toISOString(),
            'finishedAt' => Carbon::parse($r->finishedAt, 'UTC')->toISOString(),
        ], $rows);
    }
}
