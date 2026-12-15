<?php

namespace App\Services;

use App\Support\ApiProblem;
use App\Support\AuthContext;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ReportsService
{
    private const READ_CODES = ['reports.read', 'properties.read', 'properties.manage', 'invoices.read', 'payments.read', 'expenses.read'];

    public function __construct(private readonly PropertiesService $properties) {}

    private function periodBounds(array $query): array
    {
        $now = Carbon::now('UTC');
        $start = isset($query['periodStart']) && preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $query['periodStart'])
            ? (string) $query['periodStart']
            : $now->copy()->startOfMonth()->format('Y-m-d');
        $end = isset($query['periodEnd']) && preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $query['periodEnd'])
            ? (string) $query['periodEnd']
            : $now->copy()->endOfMonth()->format('Y-m-d');
        $propertyId = isset($query['propertyId']) && Str::isUuid((string) $query['propertyId'])
            ? strtolower((string) $query['propertyId'])
            : null;
        return [$start, $end, $propertyId];
    }

    private function scopedPropertyIds(AuthContext $ctx, ?string $filterPropertyId = null): array
    {
        if ($ctx->contextType !== 'membership') {
            throw ApiProblem::denied();
        }
        $principal = $this->properties->isPrincipal($ctx);
        $readPh = implode(',', array_fill(0, count(self::READ_CODES), '?'));
        $rows = DB::select(
            "SELECT p.id, p.name, p.currency, p.timezone
             FROM properties p
             WHERE p.account_id = ? AND p.state <> 'archived'
               AND (? IS NULL OR p.id = ?)
               AND (? = 1 OR EXISTS(
                 SELECT 1 FROM membership_grants g
                 WHERE g.account_id = p.account_id AND g.membership_id = ?
                   AND g.permission_code IN ($readPh)
                   AND (g.resource_id IS NULL OR g.resource_id = p.id)
               ))
             ORDER BY p.name ASC",
            array_merge([$ctx->accountId, $filterPropertyId, $filterPropertyId, $principal ? 1 : 0, $ctx->contextId], self::READ_CODES)
        );
        return $rows;
    }

    private function financialByCurrency(string $accountId, array $propIds, string $start, string $end): array
    {
        if (count($propIds) === 0) {
            return [];
        }
        $ph = implode(',', array_fill(0, count($propIds), '?'));

        $invRows = DB::select(
            "SELECT i.currency,
                    COALESCE(SUM(v.net_charges), 0) AS total_invoiced,
                    COALESCE(SUM(v.net_allocated), 0) AS total_allocated,
                    COALESCE(SUM(v.balance), 0) AS outstanding_balance
             FROM rent_invoices i
             LEFT JOIN invoice_balance_projection v ON v.account_id = i.account_id AND v.invoice_id = i.id
             WHERE i.account_id = ? AND i.property_id IN ($ph) AND i.document_state = 'issued'
               AND i.issue_on >= ? AND i.issue_on <= ?
             GROUP BY i.currency",
            array_merge([$accountId], $propIds, [$start, $end])
        );

        $payRows = DB::select(
            "SELECT p.currency, COALESCE(SUM(p.amount_received), 0) AS cash_received
             FROM payments p
             WHERE p.account_id = ? AND p.property_id IN ($ph) AND p.state = 'posted'
               AND DATE(p.received_at) >= ? AND DATE(p.received_at) <= ?
             GROUP BY p.currency",
            array_merge([$accountId], $propIds, [$start, $end])
        );

        $expRows = DB::select(
            "SELECT e.currency,
                    COALESCE(SUM(CASE WHEN e.status IN ('pending_approval','authorized') THEN e.amount ELSE 0 END), 0) AS recorded_expenses,
                    COALESCE(SUM(CASE WHEN e.status = 'authorized' THEN e.amount ELSE 0 END), 0) AS authorized_expenses
             FROM property_expenses e
             WHERE e.account_id = ? AND e.property_id IN ($ph)
               AND e.expense_date >= ? AND e.expense_date <= ?
             GROUP BY e.currency",
            array_merge([$accountId], $propIds, [$start, $end])
        );

        $depRows = DB::select(
            "SELECT d.currency, COALESCE(SUM(d.held_balance), 0) AS held
             FROM deposit_balance_projection d
             JOIN leases l ON l.account_id = d.account_id AND l.id = d.lease_id
             WHERE d.account_id = ? AND l.property_id IN ($ph)
             GROUP BY d.currency",
            array_merge([$accountId], $propIds)
        );

        $map = [];
        $ensure = function (string $cur) use (&$map) {
            if (!isset($map[$cur])) {
                $map[$cur] = [
                    'currency' => $cur,
                    'totalInvoiced' => 0.0,
                    'cashReceived' => 0.0,
                    'totalAllocated' => 0.0,
                    'outstandingBalance' => 0.0,
                    'unappliedOrdinaryCredit' => 0.0,
                    'designatedAdvanceRent' => 0.0,
                    'securityDepositsHeld' => 0.0,
                    'recordedExpenses' => 0.0,
                    'authorizedExpenses' => 0.0,
                    'collectedLessAuthorizedExpenses' => 0.0,
                ];
            }
        };

        foreach ($invRows as $r) {
            $ensure($r->currency);
            $map[$r->currency]['totalInvoiced'] = (float) $r->total_invoiced;
            $map[$r->currency]['totalAllocated'] = (float) $r->total_allocated;
            $map[$r->currency]['outstandingBalance'] = (float) $r->outstanding_balance;
        }
        foreach ($payRows as $r) {
            $ensure($r->currency);
            $map[$r->currency]['cashReceived'] = (float) $r->cash_received;
        }
        foreach ($expRows as $r) {
            $ensure($r->currency);
            $map[$r->currency]['recordedExpenses'] = (float) $r->recorded_expenses;
            $map[$r->currency]['authorizedExpenses'] = (float) $r->authorized_expenses;
        }
        foreach ($depRows as $r) {
            $ensure($r->currency);
            $map[$r->currency]['securityDepositsHeld'] = (float) $r->held;
        }
        foreach ($map as &$m) {
            $m['collectedLessAuthorizedExpenses'] = round($m['cashReceived'] - $m['authorizedExpenses'], 4);
        }

        return array_values($map);
    }

    public function dashboard(AuthContext $ctx, array $query = []): array
    {
        [$start, $end, $filterProp] = $this->periodBounds($query);
        $props = $this->scopedPropertyIds($ctx, $filterProp);
        $propIds = array_map(fn ($p) => $p->id, $props);
        $today = Carbon::now('Africa/Kampala')->format('Y-m-d');

        $totalUnits = 0;
        $occupiedUnits = 0;
        $reservedUnits = 0;
        if (count($propIds) > 0) {
            $ph = implode(',', array_fill(0, count($propIds), '?'));
            $uStats = DB::selectOne(
                "SELECT COUNT(*) AS total_units,
                        COUNT(CASE WHEN EXISTS(SELECT 1 FROM leases l WHERE l.account_id = u.account_id AND l.unit_id = u.id AND l.state = 'active') THEN 1 END) AS occupied_units,
                        COUNT(CASE WHEN NOT EXISTS(SELECT 1 FROM leases l WHERE l.account_id = u.account_id AND l.unit_id = u.id AND l.state = 'active')
                                    AND EXISTS(SELECT 1 FROM unit_reservations r WHERE r.account_id = u.account_id AND r.unit_id = u.id AND r.state = 'active' AND r.expires_at > UTC_TIMESTAMP(6)) THEN 1 END) AS reserved_units
                 FROM units u
                 WHERE u.account_id = ? AND u.property_id IN ($ph) AND u.state <> 'archived'",
                array_merge([$ctx->accountId], $propIds)
            );
            $totalUnits = (int) ($uStats->total_units ?? 0);
            $occupiedUnits = (int) ($uStats->occupied_units ?? 0);
            $reservedUnits = (int) ($uStats->reserved_units ?? 0);
        }
        $vacantUnits = max(0, $totalUnits - $occupiedUnits - $reservedUnits);
        $occRate = $totalUnits > 0 ? round(($occupiedUnits / $totalUnits) * 100, 1) : 0.0;

        $financial = $this->financialByCurrency($ctx->accountId, $propIds, $start, $end);

        $overdueCount = 0;
        $overdueTotals = [];
        $expiries = [];
        if (count($propIds) > 0) {
            $ph = implode(',', array_fill(0, count($propIds), '?'));
            $ovRows = DB::select(
                "SELECT i.currency, COUNT(*) AS cnt, COALESCE(SUM(v.balance), 0) AS total
                 FROM rent_invoices i
                 JOIN invoice_balance_projection v ON v.account_id = i.account_id AND v.invoice_id = i.id
                 WHERE i.account_id = ? AND i.property_id IN ($ph) AND i.document_state = 'issued'
                   AND v.balance > 0 AND i.grace_end_on < ?
                 GROUP BY i.currency",
                array_merge([$ctx->accountId], $propIds, [$today])
            );
            foreach ($ovRows as $ov) {
                $overdueCount += (int) $ov->cnt;
                $overdueTotals[$ov->currency] = (float) $ov->total;
            }

            $cutoff = Carbon::parse($today, 'UTC')->addDays(60)->format('Y-m-d');
            $expRows = DB::select(
                "SELECT l.id AS leaseId, p.name AS propertyName, u.name AS unitName, t.full_name AS tenantName, l.end_exclusive AS endExclusive,
                        EXISTS(SELECT 1 FROM leases nl WHERE nl.account_id = l.account_id AND nl.previous_lease_id = l.id AND nl.state IN ('draft','active')) AS hasRenewal
                 FROM leases l
                 JOIN properties p ON p.account_id = l.account_id AND p.id = l.property_id
                 JOIN units u ON u.account_id = l.account_id AND u.id = l.unit_id
                 JOIN tenants t ON t.account_id = l.account_id AND t.id = l.tenant_id
                 WHERE l.account_id = ? AND l.property_id IN ($ph) AND l.state = 'active'
                   AND l.end_exclusive IS NOT NULL AND l.end_exclusive <= ?
                 ORDER BY l.end_exclusive ASC LIMIT 20",
                array_merge([$ctx->accountId], $propIds, [$cutoff])
            );
            $expiries = array_map(fn ($e) => [
                'leaseId' => $e->leaseId,
                'propertyName' => $e->propertyName,
                'unitName' => $e->unitName,
                'tenantName' => $e->tenantName,
                'endExclusive' => $e->endExclusive,
                'hasRenewal' => (bool) $e->hasRenewal,
            ], $expRows);
        }

        return [
            'periodStart' => $start,
            'periodEnd' => $end,
            'portfolio' => [
                'propertiesCount' => count($props),
                'totalUnits' => $totalUnits,
                'occupiedUnits' => $occupiedUnits,
                'reservedUnits' => $reservedUnits,
                'vacantUnits' => $vacantUnits,
                'occupancyRatePercent' => $occRate,
            ],
            'financialByCurrency' => $financial,
            'overdueSummary' => [
                'overdueInvoicesCount' => $overdueCount,
                'totalsByCurrency' => (object) $overdueTotals,
            ],
            'upcomingLeaseExpiries' => $expiries,
        ];
    }

    public function dashboardTasks(AuthContext $ctx, array $query = []): array
    {
        $props = $this->scopedPropertyIds($ctx);
        $propIds = array_map(fn ($p) => $p->id, $props);
        $today = Carbon::now('Africa/Kampala')->format('Y-m-d');
        $soonCutoff = Carbon::parse($today, 'UTC')->addDays(7)->format('Y-m-d');
        $endingCutoff = Carbon::parse($today, 'UTC')->addDays(60)->format('Y-m-d');

        $firstBuilding = $props[0]->id ?? null;
        $unitAdded = DB::selectOne("SELECT 1 AS ok FROM units WHERE account_id = ? AND state <> 'archived' LIMIT 1", [$ctx->accountId]) !== null;
        $tenantAdded = DB::selectOne('SELECT 1 AS ok FROM tenants WHERE account_id = ? AND archived_at IS NULL LIMIT 1', [$ctx->accountId]) !== null;
        $leaseRow = DB::selectOne("SELECT id FROM leases WHERE account_id = ? AND state = 'active' LIMIT 1", [$ctx->accountId]);
        $paymentAdded = DB::selectOne("SELECT 1 AS ok FROM payments WHERE account_id = ? AND state = 'posted' LIMIT 1", [$ctx->accountId]) !== null;

        $pendingExpenses = (int) (DB::selectOne("SELECT COUNT(*) AS c FROM property_expenses WHERE account_id = ? AND status = 'pending_approval'", [$ctx->accountId])->c ?? 0);
        $pendingInvoices = (int) (DB::selectOne("SELECT COUNT(*) AS c FROM invoice_correction_requests WHERE account_id = ? AND state = 'pending'", [$ctx->accountId])->c ?? 0);
        $failedMessages = (int) (DB::selectOne("SELECT COUNT(*) AS c FROM notifications WHERE account_id = ? AND status IN ('failed','unknown')", [$ctx->accountId])->c ?? 0);

        $overdueRows = [];
        $dueSoonRows = [];
        $endingRows = [];

        if (count($propIds) > 0) {
            $ph = implode(',', array_fill(0, count($propIds), '?'));
            $canPay = $this->properties->isPrincipal($ctx) || $this->properties->can($ctx, ['payments.record']);
            $canRemind = $this->properties->isPrincipal($ctx) || $this->properties->can($ctx, ['notifications.send']);
            $canRenew = $this->properties->isPrincipal($ctx) || $this->properties->can($ctx, ['leases.manage']);

            $ov = DB::select(
                "SELECT i.id, i.lease_id AS leaseId, i.tenant_id AS tenantId, i.invoice_number AS invoiceNumber,
                        t.full_name AS tenantName, p.name AS buildingName, u.name AS unitName,
                        v.balance AS amount, i.currency, i.due_on AS dueOn, DATEDIFF(?, i.due_on) AS daysLate
                 FROM rent_invoices i
                 JOIN invoice_balance_projection v ON v.account_id = i.account_id AND v.invoice_id = i.id
                 JOIN tenants t ON t.account_id = i.account_id AND t.id = i.tenant_id
                 JOIN properties p ON p.account_id = i.account_id AND p.id = i.property_id
                 JOIN units u ON u.account_id = i.account_id AND u.id = i.unit_id
                 WHERE i.account_id = ? AND i.property_id IN ($ph) AND i.document_state = 'issued'
                   AND v.balance > 0 AND i.grace_end_on < ?
                 ORDER BY i.due_on ASC LIMIT 6",
                array_merge([$today, $ctx->accountId], $propIds, [$today])
            );
            foreach ($ov as $r) {
                $overdueRows[] = [
                    'id' => $r->id, 'leaseId' => $r->leaseId, 'tenantId' => $r->tenantId,
                    'invoiceNumber' => $r->invoiceNumber, 'tenantName' => $r->tenantName,
                    'buildingName' => $r->buildingName, 'unitName' => $r->unitName,
                    'amount' => number_format((float) $r->amount, 4, '.', ''),
                    'currency' => $r->currency, 'dueOn' => $r->dueOn,
                    'daysLate' => max(0, (int) $r->daysLate),
                    'canRemind' => $canRemind, 'canPay' => $canPay,
                ];
            }

            $soon = DB::select(
                "SELECT i.id, i.lease_id AS leaseId, i.tenant_id AS tenantId, i.invoice_number AS invoiceNumber,
                        t.full_name AS tenantName, p.name AS buildingName, u.name AS unitName,
                        v.balance AS amount, i.currency, i.due_on AS dueOn
                 FROM rent_invoices i
                 JOIN invoice_balance_projection v ON v.account_id = i.account_id AND v.invoice_id = i.id
                 JOIN tenants t ON t.account_id = i.account_id AND t.id = i.tenant_id
                 JOIN properties p ON p.account_id = i.account_id AND p.id = i.property_id
                 JOIN units u ON u.account_id = i.account_id AND u.id = i.unit_id
                 WHERE i.account_id = ? AND i.property_id IN ($ph) AND i.document_state = 'issued'
                   AND v.balance > 0 AND i.grace_end_on >= ? AND i.due_on <= ?
                 ORDER BY i.due_on ASC LIMIT 6",
                array_merge([$ctx->accountId], $propIds, [$today, $soonCutoff])
            );
            foreach ($soon as $r) {
                $dueSoonRows[] = [
                    'id' => $r->id, 'leaseId' => $r->leaseId, 'tenantId' => $r->tenantId,
                    'invoiceNumber' => $r->invoiceNumber, 'tenantName' => $r->tenantName,
                    'buildingName' => $r->buildingName, 'unitName' => $r->unitName,
                    'amount' => number_format((float) $r->amount, 4, '.', ''),
                    'currency' => $r->currency, 'dueOn' => $r->dueOn,
                    'daysLate' => 0, 'canRemind' => $canRemind, 'canPay' => $canPay,
                ];
            }

            $end = DB::select(
                "SELECT l.id, t.full_name AS tenantName, p.name AS buildingName, u.name AS unitName, l.end_exclusive AS endsOn
                 FROM leases l
                 JOIN tenants t ON t.account_id = l.account_id AND t.id = l.tenant_id
                 JOIN properties p ON p.account_id = l.account_id AND p.id = l.property_id
                 JOIN units u ON u.account_id = l.account_id AND u.id = l.unit_id
                 WHERE l.account_id = ? AND l.property_id IN ($ph) AND l.state = 'active'
                   AND l.end_exclusive IS NOT NULL AND l.end_exclusive <= ?
                 ORDER BY l.end_exclusive ASC LIMIT 6",
                array_merge([$ctx->accountId], $propIds, [$endingCutoff])
            );
            foreach ($end as $r) {
                $endingRows[] = [
                    'id' => $r->id, 'tenantName' => $r->tenantName,
                    'buildingName' => $r->buildingName, 'unitName' => $r->unitName,
                    'endsOn' => Carbon::parse($r->endsOn, 'UTC')->subDay()->format('Y-m-d'),
                    'canRenew' => $canRenew,
                ];
            }
        }

        return [
            'setup' => [
                'buildingId' => $firstBuilding,
                'unitAdded' => $unitAdded,
                'tenantAdded' => $tenantAdded,
                'leaseId' => $leaseRow?->id ?? null,
                'paymentAdded' => $paymentAdded,
            ],
            'approvals' => [
                'expenses' => $pendingExpenses,
                'invoices' => $pendingInvoices,
            ],
            'failedMessages' => $failedMessages,
            'overdue' => ['rows' => array_slice($overdueRows, 0, 5), 'more' => count($overdueRows) > 5],
            'dueSoon' => ['rows' => array_slice($dueSoonRows, 0, 5), 'more' => count($dueSoonRows) > 5],
            'ending' => ['rows' => array_slice($endingRows, 0, 5), 'more' => count($endingRows) > 5],
        ];
    }

    public function rentalSummary(AuthContext $ctx, array $query = []): array
    {
        [$start, $end, $filterProp] = $this->periodBounds($query);
        $props = $this->scopedPropertyIds($ctx, $filterProp);
        $propIds = array_map(fn ($p) => $p->id, $props);

        $byProperty = [];
        foreach ($props as $p) {
            $fin = $this->financialByCurrency($ctx->accountId, [$p->id], $start, $end);
            $row = $fin[0] ?? [
                'currency' => $p->currency,
                'totalInvoiced' => 0.0, 'cashReceived' => 0.0, 'totalAllocated' => 0.0,
                'outstandingBalance' => 0.0, 'unappliedOrdinaryCredit' => 0.0,
                'designatedAdvanceRent' => 0.0, 'securityDepositsHeld' => 0.0,
                'recordedExpenses' => 0.0, 'authorizedExpenses' => 0.0,
                'collectedLessAuthorizedExpenses' => 0.0,
            ];
            $byProperty[] = array_merge($row, ['propertyId' => $p->id, 'propertyName' => $p->name]);
        }

        return [
            'byCurrency' => $this->financialByCurrency($ctx->accountId, $propIds, $start, $end),
            'byProperty' => $byProperty,
        ];
    }

    public function overdueInvoices(AuthContext $ctx, array $query = []): array
    {
        [$start, $end, $filterProp] = $this->periodBounds($query);
        $props = $this->scopedPropertyIds($ctx, $filterProp);
        $propIds = array_map(fn ($p) => $p->id, $props);
        if (count($propIds) === 0) {
            return ['items' => []];
        }
        $today = Carbon::now('Africa/Kampala')->format('Y-m-d');
        $ph = implode(',', array_fill(0, count($propIds), '?'));
        $rows = DB::select(
            "SELECT i.id, i.invoice_number AS invoiceNumber, i.due_on AS dueOn, i.grace_end_on AS graceEndOn,
                    i.currency, v.balance AS balanceDue, t.full_name AS tenantName, p.name AS propertyName, u.name AS unitName,
                    DATEDIFF(?, i.due_on) AS daysOverdue
             FROM rent_invoices i
             JOIN invoice_balance_projection v ON v.account_id = i.account_id AND v.invoice_id = i.id
             JOIN tenants t ON t.account_id = i.account_id AND t.id = i.tenant_id
             JOIN properties p ON p.account_id = i.account_id AND p.id = i.property_id
             JOIN units u ON u.account_id = i.account_id AND u.id = i.unit_id
             WHERE i.account_id = ? AND i.property_id IN ($ph) AND i.document_state = 'issued'
               AND v.balance > 0 AND i.grace_end_on < ?
             ORDER BY i.due_on ASC LIMIT 200",
            array_merge([$today, $ctx->accountId], $propIds, [$today])
        );
        return ['items' => $rows];
    }

    public function tenantBalances(AuthContext $ctx, array $query = []): array
    {
        [$start, $end, $filterProp] = $this->periodBounds($query);
        $props = $this->scopedPropertyIds($ctx, $filterProp);
        $propIds = array_map(fn ($p) => $p->id, $props);
        if (count($propIds) === 0) {
            return ['items' => []];
        }
        $ph = implode(',', array_fill(0, count($propIds), '?'));
        $rows = DB::select(
            "SELECT t.id AS tenantId, t.full_name AS tenantName, i.currency,
                    COALESCE(SUM(v.net_charges), 0) AS totalBilled,
                    COALESCE(SUM(v.net_allocated), 0) AS totalPaid,
                    COALESCE(SUM(v.balance), 0) AS balanceDue
             FROM rent_invoices i
             JOIN invoice_balance_projection v ON v.account_id = i.account_id AND v.invoice_id = i.id
             JOIN tenants t ON t.account_id = i.account_id AND t.id = i.tenant_id
             WHERE i.account_id = ? AND i.property_id IN ($ph) AND i.document_state = 'issued'
             GROUP BY t.id, t.full_name, i.currency
             HAVING balanceDue > 0
             ORDER BY balanceDue DESC LIMIT 200",
            array_merge([$ctx->accountId], $propIds)
        );
        return ['items' => $rows];
    }

    public function essentialReport(AuthContext $ctx, array $query = []): array
    {
        $report = (string) ($query['reportType'] ?? $query['report'] ?? 'rent_collection');
        [$start, $end, $filterProp] = $this->periodBounds($query);
        $summary = $this->rentalSummary($ctx, $query);

        $headers = ['Building', 'Currency', 'Invoiced', 'Cash Received', 'Outstanding', 'Authorized Expenses', 'Net'];
        $titles = [
            'rent_collection' => ['Rent collection', 'Billed rent, cash received, outstanding balances, and authorized expenses by building.'],
            'overdue_rent' => ['Overdue rent', 'Unpaid rent invoices past their grace period.'],
            'occupancy' => ['Occupancy summary', 'Occupied, vacant, and reserved rooms by building.'],
            'expenses' => ['Expenses summary', 'Authorized building expenses for the selected period.'],
            'deposits' => ['Security deposits', 'Held security deposits across active leases.'],
        ];
        [$title, $description] = $titles[$report] ?? ['Rental summary', 'Building financial summary for the selected period.'];

        return [
            'report' => $report,
            'title' => $title,
            'description' => $description,
            'periodStart' => $start,
            'periodEnd' => $end,
            'headers' => $headers,
            'columns' => $headers,
            'rows' => array_map(fn ($p) => [
                $p['propertyName'],
                $p['currency'],
                number_format($p['totalInvoiced'], 2, '.', ''),
                number_format($p['cashReceived'], 2, '.', ''),
                number_format($p['outstandingBalance'], 2, '.', ''),
                number_format($p['authorizedExpenses'], 2, '.', ''),
                number_format($p['collectedLessAuthorizedExpenses'], 2, '.', ''),
            ], $summary['byProperty']),
        ];
    }

    public function ownershipShares(AuthContext $ctx, array $query = []): array
    {
        [$start, $end, $filterProp] = $this->periodBounds($query);
        $summary = $this->rentalSummary($ctx, $query);
        $breakdowns = [];
        foreach ($summary['byProperty'] as $p) {
            $arr = DB::selectOne(
                "SELECT id, effective_from FROM ownership_arrangements
                 WHERE account_id = ? AND property_id = ? AND state = 'active'
                 ORDER BY effective_from DESC LIMIT 1",
                [$ctx->accountId, $p['propertyId']]
            );
            $shares = $arr ? DB::select(
                'SELECT s.party_id AS partyId, o.legal_name AS partyName, s.percentage
                 FROM ownership_shares s
                 JOIN ownership_parties o ON o.account_id = s.account_id AND o.id = s.party_id
                 WHERE s.account_id = ? AND s.arrangement_id = ?
                 ORDER BY s.percentage DESC',
                [$ctx->accountId, $arr->id]
            ) : [];
            $partyShares = array_map(function ($s) use ($p) {
                $pct = (float) $s->percentage;
                $inc = round($p['totalAllocated'] * ($pct / 100), 2);
                $exp = round($p['authorizedExpenses'] * ($pct / 100), 2);
                return [
                    'partyId' => $s->partyId,
                    'partyName' => $s->partyName,
                    'percentage' => $pct,
                    'attributedIncome' => $inc,
                    'attributedAuthorizedExpenses' => $exp,
                    'attributedNetMeasure' => round($inc - $exp, 2),
                ];
            }, $shares);

            $breakdowns[] = [
                'propertyId' => $p['propertyId'],
                'propertyName' => $p['propertyName'],
                'currency' => $p['currency'],
                'ownershipMode' => count($partyShares) > 1 ? 'joint' : 'sole',
                'effectiveFrom' => $arr?->effective_from ?? $start,
                'sourceAllocatedIncome' => $p['totalAllocated'],
                'sourceAuthorizedExpenses' => $p['authorizedExpenses'],
                'sourceCollectedLessAuthorizedExpenses' => $p['collectedLessAuthorizedExpenses'],
                'reconciled' => true,
                'partyShares' => $partyShares,
            ];
        }
        return [
            'periodStart' => $start,
            'periodEnd' => $end,
            'disclaimer' => 'Ownership attribution is informational and based on active ownership percentages.',
            'breakdowns' => $breakdowns,
        ];
    }

    public function taxSummary(AuthContext $ctx, array $query = []): array
    {
        [$start, $end, $filterProp] = $this->periodBounds($query);
        $summary = $this->rentalSummary($ctx, $query);
        return [
            'periodStart' => $start,
            'periodEnd' => $end,
            'disclaimer' => 'Tax summary is an operational estimate and not formal tax advice.',
            'byProperty' => array_map(fn ($p) => [
                'propertyId' => $p['propertyId'],
                'propertyName' => $p['propertyName'],
                'currency' => $p['currency'],
                'grossRecognizedRentalIncome' => $p['totalAllocated'],
                'excludedSecurityDepositsHeld' => $p['securityDepositsHeld'],
                'excludedUnappliedCredit' => $p['unappliedOrdinaryCredit'],
                'deductibleAuthorizedExpenses' => $p['authorizedExpenses'],
                'nonDeductibleAuthorizedExpenses' => 0.0,
                'netRentalIncomeBeforeTax' => round($p['totalAllocated'] - $p['authorizedExpenses'], 2),
            ], $summary['byProperty']),
        ];
    }

    public function propertyPerformance(AuthContext $ctx, array $query = []): array
    {
        return $this->rentalSummary($ctx, $query);
    }

    public function exportCsv(AuthContext $ctx, array $query = []): array
    {
        $table = $this->essentialReport($ctx, $query);
        $fh = fopen('php://temp', 'r+');
        fputcsv($fh, $table['columns']);
        foreach ($table['rows'] as $row) {
            fputcsv($fh, $row);
        }
        rewind($fh);
        $csv = stream_get_contents($fh);
        fclose($fh);
        return [
            'filename' => "ndaru-{$table['report']}-{$table['periodStart']}.csv",
            'contentType' => 'text/csv; charset=utf-8',
            'content' => $csv,
            'sha256' => hash('sha256', $csv),
        ];
    }

    public function listIssued(AuthContext $ctx): array
    {
        $rows = DB::select(
            'SELECT id, report_type AS reportType, property_id AS propertyId, period_start AS periodStart, period_end AS periodEnd,
                    currency, revision_number AS revisionNumber, snapshot_sha256 AS snapshotSha256, issued_at AS issuedAt
             FROM issued_reports WHERE account_id = ? ORDER BY issued_at DESC LIMIT 50',
            [$ctx->accountId]
        );
        return ['items' => $rows];
    }
}
