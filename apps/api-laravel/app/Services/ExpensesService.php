<?php

namespace App\Services;

use App\Support\ApiProblem;
use App\Support\AuthContext;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ExpensesService
{
    private const READ_CODES = ['expenses.read', 'expenses.record', 'expenses.approve', 'reports.read'];
    private const CATEGORIES = [
        'utilities', 'repairs_general', 'cleaning', 'security',
        'property_tax', 'insurance', 'supplies', 'professional_fees', 'other',
    ];

    public function __construct(private readonly PropertiesService $properties) {}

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

    private function formatRow(object $e): array
    {
        return [
            'id' => $e->id,
            'propertyId' => $e->property_id,
            'propertyName' => $e->property_name ?? null,
            'unitId' => $e->unit_id,
            'unitName' => $e->unit_name ?? null,
            'currency' => $e->currency,
            'amount' => (string) $e->amount,
            'expenseDate' => $e->expense_date,
            'category' => $e->category,
            'taxDeductible' => (bool) $e->tax_deductible,
            'vendorName' => $e->vendor_name,
            'description' => $e->description,
            'evidenceFileId' => $e->evidence_file_id,
            'status' => $e->status,
            'recordedBy' => $e->recorded_by,
            'recordedByName' => $e->recorded_by_name ?? null,
            'recordedAt' => Carbon::parse($e->recorded_at, 'UTC')->toISOString(),
            'authorizedBy' => $e->authorized_by,
            'authorizedAt' => $e->authorized_at ? Carbon::parse($e->authorized_at, 'UTC')->toISOString() : null,
            'decisionReason' => $e->decision_reason,
            'reversalOfId' => $e->reversal_of_id,
            'version' => (int) $e->version,
        ];
    }

    public function create(AuthContext $ctx, array $input): array
    {
        $pid = strtolower(trim((string) ($input['propertyId'] ?? '')));
        $unitId = isset($input['unitId']) && Str::isUuid((string) $input['unitId']) ? strtolower((string) $input['unitId']) : null;
        $amount = (string) ($input['amount'] ?? '');
        $date = (string) ($input['expenseDate'] ?? Carbon::now('UTC')->format('Y-m-d'));
        $cat = (string) ($input['category'] ?? 'other');
        $taxDed = array_key_exists('taxDeductible', $input) ? (bool) $input['taxDeductible'] : true;
        $vendor = trim((string) ($input['vendorName'] ?? ''));
        $desc = trim((string) ($input['description'] ?? ''));
        $fileId = isset($input['evidenceFileId']) && Str::isUuid((string) $input['evidenceFileId']) ? strtolower((string) $input['evidenceFileId']) : null;

        if (!Str::isUuid($pid) || !preg_match('/^(0|[1-9]\d{0,15})(\.\d{1,4})?$/', $amount) || (float) $amount <= 0) {
            throw ApiProblem::bad('Select a building and enter an expense amount greater than zero.');
        }
        if (!in_array($cat, self::CATEGORIES, true) || mb_strlen($desc) < 3 || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
            throw ApiProblem::bad('Provide a valid category, date, and description (at least 3 characters).');
        }
        if (!$this->can($ctx, ['expenses.record', 'expenses.approve'], $pid)) {
            throw ApiProblem::denied();
        }

        return DB::transaction(function () use ($ctx, $pid, $unitId, $amount, $date, $cat, $taxDed, $vendor, $desc, $fileId) {
            $prop = DB::selectOne("SELECT id, currency FROM properties WHERE account_id = ? AND id = ? AND state <> 'archived'", [$ctx->accountId, $pid]);
            if (!$prop) {
                throw ApiProblem::missing();
            }

            $principal = $this->properties->isPrincipal($ctx) || $this->can($ctx, ['expenses.approve'], $pid);
            $status = $principal ? 'authorized' : 'pending_approval';
            $id = (string) Str::uuid();
            $nowSql = $principal ? Carbon::now('UTC')->format('Y-m-d H:i:s.u') : null;

            DB::insert(
                'INSERT INTO property_expenses(id, account_id, property_id, unit_id, currency, amount, expense_date, category, tax_deductible, vendor_name, description, evidence_file_id, status, recorded_by, authorized_by, authorized_at)
                 VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [
                    $id, $ctx->accountId, $pid, $unitId, $prop->currency,
                    number_format((float) $amount, 4, '.', ''), $date, $cat, $taxDed ? 1 : 0,
                    $vendor, $desc, $fileId, $status, $ctx->userId,
                    $principal ? $ctx->userId : null, $nowSql,
                ]
            );
            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [$ctx->accountId, $ctx->userId, 'expense.recorded', 'property_expense', $id, $ctx->requestId, "Expense recorded ({$status})"]
            );

            return $this->getById($ctx, $id);
        });
    }

    public function list(AuthContext $ctx, array $filters = []): array
    {
        if ($ctx->contextType !== 'membership' || $ctx->role === 'coowner') {
            throw ApiProblem::denied();
        }
        $principal = $this->properties->isPrincipal($ctx);
        $pid = isset($filters['propertyId']) && Str::isUuid((string) $filters['propertyId']) ? strtolower((string) $filters['propertyId']) : null;
        $status = isset($filters['status']) && in_array($filters['status'], ['pending_approval', 'authorized', 'rejected', 'reversed'], true) ? $filters['status'] : null;
        $category = isset($filters['category']) && in_array($filters['category'], self::CATEGORIES, true) ? $filters['category'] : null;
        $from = isset($filters['from']) && preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $filters['from']) ? (string) $filters['from'] : null;
        $to = isset($filters['to']) && preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $filters['to']) ? (string) $filters['to'] : null;

        $readPh = implode(',', array_fill(0, count(self::READ_CODES), '?'));
        $rows = DB::select(
            "SELECT e.*, p.name AS property_name, u.name AS unit_name, usr.display_name AS recorded_by_name
             FROM property_expenses e
             JOIN properties p ON p.account_id = e.account_id AND p.id = e.property_id
             LEFT JOIN units u ON u.account_id = e.account_id AND u.id = e.unit_id
             LEFT JOIN users usr ON usr.id = e.recorded_by
             WHERE e.account_id = ?
               AND (? IS NULL OR e.property_id = ?)
               AND (? IS NULL OR e.status = ?)
               AND (? IS NULL OR e.category = ?)
               AND (? IS NULL OR e.expense_date >= ?)
               AND (? IS NULL OR e.expense_date <= ?)
               AND (? = 1 OR EXISTS(
                 SELECT 1 FROM membership_grants g
                 WHERE g.account_id = e.account_id AND g.membership_id = ?
                   AND g.permission_code IN ($readPh)
                   AND (g.resource_id IS NULL OR g.resource_id = e.property_id)
               ))
             ORDER BY e.expense_date DESC, e.created_at DESC LIMIT 100",
            array_merge(
                [$ctx->accountId, $pid, $pid, $status, $status, $category, $category, $from, $from, $to, $to, $principal ? 1 : 0, $ctx->contextId],
                self::READ_CODES
            )
        );

        return [
            'items' => array_map(fn ($r) => $this->formatRow($r), $rows),
            'canApprove' => $principal || $this->can($ctx, ['expenses.approve']),
            'canRecord' => $principal || $this->can($ctx, ['expenses.record', 'expenses.approve']),
        ];
    }

    public function categorySummary(AuthContext $ctx, array $filters = []): array
    {
        $list = $this->list($ctx, $filters);
        $byCat = [];
        foreach ($list['items'] as $e) {
            if ($e['status'] !== 'authorized') {
                continue;
            }
            $k = $e['category'] . ':' . $e['currency'];
            if (!isset($byCat[$k])) {
                $byCat[$k] = ['category' => $e['category'], 'currency' => $e['currency'], 'total' => 0.0, 'count' => 0];
            }
            $byCat[$k]['total'] += (float) $e['amount'];
            $byCat[$k]['count']++;
        }
        return [
            'categories' => array_values(array_map(fn ($c) => [
                'category' => $c['category'],
                'currency' => $c['currency'],
                'total' => number_format($c['total'], 4, '.', ''),
                'count' => $c['count'],
            ], $byCat)),
        ];
    }

    public function getById(AuthContext $ctx, string $id): array
    {
        $eid = strtolower($id);
        $row = DB::selectOne(
            "SELECT e.*, p.name AS property_name, u.name AS unit_name, usr.display_name AS recorded_by_name
             FROM property_expenses e
             JOIN properties p ON p.account_id = e.account_id AND p.id = e.property_id
             LEFT JOIN units u ON u.account_id = e.account_id AND u.id = e.unit_id
             LEFT JOIN users usr ON usr.id = e.recorded_by
             WHERE e.account_id = ? AND e.id = ?",
            [$ctx->accountId, $eid]
        );
        if (!$row) {
            throw ApiProblem::missing();
        }
        if (!$this->can($ctx, self::READ_CODES, $row->property_id)) {
            throw ApiProblem::denied();
        }
        return $this->formatRow($row);
    }

    public function decide(AuthContext $ctx, string $id, string $decision, string $reason): array
    {
        $eid = strtolower($id);
        if (!in_array($decision, ['approve', 'reject'], true)) {
            throw ApiProblem::bad('Decision must be approve or reject.');
        }

        return DB::transaction(function () use ($ctx, $eid, $decision, $reason) {
            $e = DB::selectOne('SELECT * FROM property_expenses WHERE account_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $eid]);
            if (!$e) {
                throw ApiProblem::missing();
            }
            if (!$this->properties->isPrincipal($ctx) && !$this->can($ctx, ['expenses.approve'], $e->property_id)) {
                throw ApiProblem::denied('Only an authorized approver can decide expense requests.');
            }
            if ($e->status !== 'pending_approval') {
                throw ApiProblem::conflict('Only pending expense requests can be approved or rejected.');
            }

            $newStatus = $decision === 'approve' ? 'authorized' : 'rejected';
            DB::update(
                'UPDATE property_expenses SET status = ?, authorized_by = ?, authorized_at = UTC_TIMESTAMP(6), decision_reason = ?, version = version + 1
                 WHERE account_id = ? AND id = ?',
                [$newStatus, $ctx->userId, trim($reason) ?: ($decision === 'approve' ? 'Approved' : 'Rejected'), $ctx->accountId, $eid]
            );
            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [$ctx->accountId, $ctx->userId, "expense.{$newStatus}", 'property_expense', $eid, $ctx->requestId, trim($reason) ?: "Expense {$newStatus}"]
            );
            return $this->getById($ctx, $eid);
        });
    }

    public function reverse(AuthContext $ctx, string $id, string $reason): array
    {
        $eid = strtolower($id);
        if (mb_strlen(trim($reason)) < 3) {
            throw ApiProblem::bad('Provide a reason for reversing this expense.');
        }

        return DB::transaction(function () use ($ctx, $eid, $reason) {
            $e = DB::selectOne('SELECT * FROM property_expenses WHERE account_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $eid]);
            if (!$e) {
                throw ApiProblem::missing();
            }
            if (!$this->properties->isPrincipal($ctx) && !$this->can($ctx, ['expenses.approve'], $e->property_id)) {
                throw ApiProblem::denied();
            }
            if ($e->status !== 'authorized') {
                throw ApiProblem::conflict('Only authorized expenses can be reversed.');
            }
            DB::update(
                "UPDATE property_expenses SET status = 'reversed', decision_reason = ?, version = version + 1 WHERE account_id = ? AND id = ?",
                [trim($reason), $ctx->accountId, $eid]
            );
            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [$ctx->accountId, $ctx->userId, 'expense.reversed', 'property_expense', $eid, $ctx->requestId, trim($reason)]
            );
            return $this->getById($ctx, $eid);
        });
    }
}
