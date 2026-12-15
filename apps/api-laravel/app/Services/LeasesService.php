<?php

namespace App\Services;

use App\Support\ApiProblem;
use App\Support\AuthContext;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class LeasesService
{
    private const READ_CODES = ['leases.read', 'leases.manage', 'leases.activate', 'leases.documents', 'moveouts.manage'];

    public function __construct(
        private readonly PropertiesService $properties,
        private readonly TenantsService $tenants,
    ) {}

    private function localDate(string $timezone): string
    {
        try {
            return Carbon::now($timezone)->format('Y-m-d');
        } catch (\Throwable) {
            return Carbon::now('UTC')->format('Y-m-d');
        }
    }

    private function setPropertyDateContext(string $timezone = 'Africa/Kampala'): string
    {
        $today = $this->localDate($timezone);
        DB::statement('SET @app_property_timezone = ?, @app_property_local_date = ?', [$timezone, $today]);
        return $today;
    }

    private function hydrateLeaseRow(object $row): array
    {
        $today = $this->localDate($row->timezone ?: 'Africa/Kampala');
        $stored = (string) $row->storedState;
        $state = $stored;
        if ($stored === 'active') {
            if ((string) $row->startOn > $today) {
                $state = 'scheduled';
            } elseif ($row->endExclusive !== null && (string) $row->endExclusive <= $today) {
                $state = 'expired';
            }
        }
        return [
            'id' => $row->id,
            'tenantId' => $row->tenantId,
            'unitId' => $row->unitId,
            'propertyId' => $row->propertyId,
            'currency' => $row->currency,
            'startOn' => $row->startOn,
            'endExclusive' => $row->endExclusive,
            'storedState' => $stored,
            'state' => $state,
            'previousLeaseId' => $row->previousLeaseId,
            'currentTermsId' => $row->currentTermsId,
            'baseTermsId' => $row->baseTermsId,
            'version' => (int) $row->version,
            'activatedAt' => $row->activatedAt ? Carbon::parse($row->activatedAt, 'UTC')->toISOString() : null,
            'propertyName' => $row->propertyName,
            'timezone' => $row->timezone,
            'unitName' => $row->unitName,
            'tenantName' => $row->tenantName,
            'today' => $today,
        ];
    }

    public function can(AuthContext $ctx, array $codes, ?array $lease = null): bool
    {
        if ($ctx->contextType !== 'membership' || $ctx->role === 'coowner') {
            return false;
        }
        if ($this->properties->isPrincipal($ctx)) {
            return true;
        }
        $ph = implode(',', array_fill(0, count($codes), '?'));
        $lid = $lease['id'] ?? null;
        $pid = $lease['propertyId'] ?? null;
        $row = DB::selectOne(
            "SELECT 1 AS ok FROM membership_grants
             WHERE account_id = ? AND membership_id = ? AND permission_code IN ($ph)
               AND (resource_id IS NULL OR resource_id = ? OR resource_id = ?)
             LIMIT 1",
            array_merge([$ctx->accountId, $ctx->contextId], $codes, [$lid, $pid])
        );
        return $row !== null;
    }

    public function allow(AuthContext $ctx, array $codes, ?array $lease = null): void
    {
        if (!$this->can($ctx, $codes, $lease)) {
            throw ApiProblem::denied();
        }
    }

    private function fetchLeaseRow(AuthContext $ctx, string $leaseId, bool $forUpdate = false): array
    {
        $sql = "SELECT l.id, l.tenant_id AS tenantId, l.unit_id AS unitId, l.property_id AS propertyId,
                       l.currency, l.start_on AS startOn, l.end_exclusive AS endExclusive, l.state AS storedState,
                       l.previous_lease_id AS previousLeaseId, l.current_terms_id AS currentTermsId,
                       l.base_terms_id AS baseTermsId, l.version, l.activated_at AS activatedAt,
                       p.name AS propertyName, p.timezone, u.name AS unitName, t.full_name AS tenantName
                FROM leases l
                JOIN properties p ON p.account_id = l.account_id AND p.id = l.property_id
                JOIN units u ON u.account_id = l.account_id AND u.id = l.unit_id
                JOIN tenants t ON t.account_id = l.account_id AND t.id = l.tenant_id
                WHERE l.account_id = ? AND l.id = ?" . ($forUpdate ? ' FOR UPDATE' : '');
        $row = DB::selectOne($sql, [$ctx->accountId, strtolower($leaseId)]);
        if (!$row) {
            throw ApiProblem::missing();
        }
        return $this->hydrateLeaseRow($row);
    }

    private function assertReadable(AuthContext $ctx, array $lease): void
    {
        if ($ctx->contextType === 'tenant') {
            $own = DB::selectOne(
                "SELECT 1 AS ok FROM tenant_links
                 WHERE account_id = ? AND id = ? AND user_id = ? AND tenant_id = ? AND state = 'active' AND grant_version = ?",
                [$ctx->accountId, $ctx->contextId, $ctx->userId, $lease['tenantId'], $ctx->grantVersion]
            );
            if (!$own || $lease['storedState'] !== 'active') {
                throw ApiProblem::missing();
            }
            return;
        }
        $this->allow($ctx, self::READ_CODES, $lease);
    }

    private function fetchTerms(AuthContext $ctx, array $lease, bool $history = false): array
    {
        $sql = "SELECT id, version_number AS versionNumber, source_kind AS sourceKind,
                       effective_from AS effectiveFrom, original_anchor AS originalAnchor,
                       billing_cycle AS billingCycle, rent, deposit, currency,
                       due_day AS dueDay, due_offset AS dueOffset, grace_days AS graceDays,
                       fee_enabled AS feeEnabled, fee_type AS feeType, fee_value AS feeValue,
                       proration_rule AS prorationRule, advance_periods AS advancePeriods,
                       reason, created_by AS createdBy, created_at AS createdAt
                FROM lease_terms_versions
                WHERE account_id = ? AND lease_id = ?";
        $params = [$ctx->accountId, $lease['id']];
        if (!$history) {
            if (in_array($lease['storedState'], ['draft', 'cancelled'], true)) {
                $sql .= ' AND id = ?';
                $params[] = $lease['baseTermsId'] ?? $lease['currentTermsId'];
            } else {
                $sql .= " AND (id = ? OR source_kind = 'amendment')";
                $params[] = $lease['baseTermsId'] ?? $lease['currentTermsId'];
            }
        }
        $sql .= ' ORDER BY effective_from ASC, version_number ASC';

        $rows = DB::select($sql, $params);
        return array_map(fn ($r) => [
            'id' => $r->id,
            'versionNumber' => (int) $r->versionNumber,
            'sourceKind' => $r->sourceKind,
            'effectiveFrom' => $r->effectiveFrom,
            'originalAnchor' => $r->originalAnchor,
            'billingCycle' => $r->billingCycle,
            'rent' => (string) $r->rent,
            'deposit' => (string) $r->deposit,
            'currency' => $r->currency,
            'dueDay' => $r->dueDay !== null ? (int) $r->dueDay : null,
            'dueOffset' => $r->dueOffset !== null ? (int) $r->dueOffset : null,
            'graceDays' => (int) $r->graceDays,
            'feeEnabled' => (bool) $r->feeEnabled,
            'feeType' => $r->feeType,
            'feeValue' => (string) $r->feeValue,
            'prorationRule' => $r->prorationRule,
            'advancePeriods' => (int) $r->advancePeriods,
            'reason' => $r->reason,
            'createdBy' => $r->createdBy,
            'createdAt' => Carbon::parse($r->createdAt, 'UTC')->toISOString(),
        ], $rows);
    }

    public function capabilities(AuthContext $ctx): array
    {
        if ($ctx->contextType === 'tenant') {
            return ['readLeases' => true, 'createLease' => false];
        }
        if ($ctx->role === 'coowner') {
            return ['readLeases' => false, 'createLease' => false];
        }
        $principal = $this->properties->isPrincipal($ctx);
        return [
            'readLeases' => $principal || $this->can($ctx, self::READ_CODES),
            'createLease' => $principal || $this->can($ctx, ['leases.manage']),
        ];
    }

    public function options(AuthContext $ctx, array $filters = []): array
    {
        if ($ctx->contextType !== 'membership' || $ctx->role === 'coowner') {
            throw ApiProblem::denied();
        }
        $principal = $this->properties->isPrincipal($ctx);
        $afterUnit = isset($filters['afterUnit']) && Str::isUuid((string) $filters['afterUnit']) ? strtolower((string) $filters['afterUnit']) : null;
        $afterTenant = isset($filters['afterTenant']) && Str::isUuid((string) $filters['afterTenant']) ? strtolower((string) $filters['afterTenant']) : null;

        $units = DB::select(
            "SELECT u.id, u.property_id AS propertyId, u.name, p.name AS propertyName,
                    u.currency, p.timezone, u.base_rent AS baseRent, u.default_deposit AS defaultDeposit
             FROM units u
             JOIN properties p ON p.account_id = u.account_id AND p.id = u.property_id
             WHERE u.account_id = ? AND u.state = 'active' AND p.state = 'active'
               AND (? IS NULL OR u.id > ?)
               AND (? = 1 OR EXISTS(
                 SELECT 1 FROM membership_grants g
                 WHERE g.account_id = u.account_id AND g.membership_id = ?
                   AND g.permission_code = 'leases.manage'
                   AND (g.resource_id IS NULL OR g.resource_id = p.id)
               ))
             ORDER BY u.id ASC LIMIT 100",
            [$ctx->accountId, $afterUnit, $afterUnit, $principal ? 1 : 0, $ctx->contextId]
        );

        $tenants = DB::select(
            "SELECT t.id, t.full_name AS fullName
             FROM tenants t
             WHERE t.account_id = ? AND t.archived_at IS NULL AND t.state <> 'blacklisted'
               AND (? IS NULL OR t.id > ?)
             ORDER BY t.id ASC LIMIT 100",
            [$ctx->accountId, $afterTenant, $afterTenant]
        );

        return [
            'units' => array_map(fn ($u) => [
                'id' => $u->id,
                'propertyId' => $u->propertyId,
                'name' => $u->name,
                'propertyName' => $u->propertyName,
                'currency' => $u->currency,
                'timezone' => $u->timezone,
                'baseRent' => (string) $u->baseRent,
                'defaultDeposit' => (string) $u->defaultDeposit,
            ], $units),
            'tenants' => array_map(fn ($t) => ['id' => $t->id, 'fullName' => $t->fullName], $tenants),
            'nextUnit' => count($units) === 100 ? $units[99]->id : null,
            'nextTenant' => count($tenants) === 100 ? $tenants[99]->id : null,
        ];
    }

    public function list(AuthContext $ctx, array $filters = []): array
    {
        if ($ctx->role === 'coowner') {
            throw ApiProblem::denied();
        }
        $principal = $this->properties->isPrincipal($ctx);
        $isTenant = $ctx->contextType === 'tenant';
        $after = isset($filters['after']) && Str::isUuid((string) $filters['after']) ? strtolower((string) $filters['after']) : null;
        $tenantId = isset($filters['tenantId']) && Str::isUuid((string) $filters['tenantId']) ? strtolower((string) $filters['tenantId']) : null;
        $propertyId = isset($filters['propertyId']) && Str::isUuid((string) $filters['propertyId']) ? strtolower((string) $filters['propertyId']) : null;
        $unitId = isset($filters['unitId']) && Str::isUuid((string) $filters['unitId']) ? strtolower((string) $filters['unitId']) : null;
        $stateFilter = isset($filters['state']) && $filters['state'] !== '' ? (string) $filters['state'] : null;
        $expiry = isset($filters['expiryOnOrBefore']) && preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $filters['expiryOnOrBefore']) ? (string) $filters['expiryOnOrBefore'] : null;

        $readPh = implode(',', array_fill(0, count(self::READ_CODES), '?'));
        $rows = DB::select(
            "SELECT l.id, l.tenant_id AS tenantId, l.unit_id AS unitId, l.property_id AS propertyId,
                    l.currency, l.start_on AS startOn, l.end_exclusive AS endExclusive, l.state AS storedState,
                    l.previous_lease_id AS previousLeaseId, l.current_terms_id AS currentTermsId,
                    l.base_terms_id AS baseTermsId, l.version, l.activated_at AS activatedAt,
                    p.name AS propertyName, p.timezone, u.name AS unitName, t.full_name AS tenantName
             FROM leases l
             JOIN properties p ON p.account_id = l.account_id AND p.id = l.property_id
             JOIN units u ON u.account_id = l.account_id AND u.id = l.unit_id
             JOIN tenants t ON t.account_id = l.account_id AND t.id = l.tenant_id
             WHERE l.account_id = ?
               AND (? IS NULL OR l.id > ?)
               AND (? IS NULL OR l.tenant_id = ?)
               AND (? IS NULL OR l.property_id = ?)
               AND (? IS NULL OR l.unit_id = ?)
               AND (
                 (? = 1 AND l.state = 'active' AND EXISTS(
                   SELECT 1 FROM tenant_links x
                   WHERE x.account_id = l.account_id AND x.id = ? AND x.user_id = ? AND x.tenant_id = l.tenant_id AND x.state = 'active' AND x.grant_version = ?
                 ))
                 OR (? = 0 AND (? = 1 OR EXISTS(
                   SELECT 1 FROM membership_grants g
                   WHERE g.account_id = l.account_id AND g.membership_id = ?
                     AND g.permission_code IN ($readPh)
                     AND (g.resource_id IS NULL OR g.resource_id = l.id OR g.resource_id = l.property_id)
                 )))
               )
               AND (? IS NULL OR (l.end_exclusive IS NOT NULL AND l.end_exclusive <= ? AND l.state = 'active'))
             ORDER BY l.id ASC LIMIT 100",
            array_merge(
                [
                    $ctx->accountId,
                    $after, $after,
                    $tenantId, $tenantId,
                    $propertyId, $propertyId,
                    $unitId, $unitId,
                    $isTenant ? 1 : 0, $ctx->contextId, $ctx->userId, $ctx->grantVersion,
                    $isTenant ? 1 : 0, $principal ? 1 : 0, $ctx->contextId,
                ],
                self::READ_CODES,
                [$expiry, $expiry]
            )
        );

        $items = [];
        foreach ($rows as $r) {
            $hydrated = $this->hydrateLeaseRow($r);
            if ($stateFilter !== null && $hydrated['state'] !== $stateFilter) {
                continue;
            }
            $items[] = $hydrated;
        }
        return [
            'items' => $items,
            'nextAfter' => count($items) === 100 ? $items[99]['id'] : null,
        ];
    }

    public function detail(AuthContext $ctx, string $leaseId): array
    {
        $l = $this->fetchLeaseRow($ctx, $leaseId);
        $this->assertReadable($ctx, $l);
        $versions = $this->fetchTerms($ctx, $l);
        $current = null;
        foreach (array_reverse($versions) as $v) {
            if ($v['effectiveFrom'] <= $l['today']) {
                $current = $v;
                break;
            }
        }
        $current ??= $versions[0] ?? null;
        $history = $this->fetchTerms($ctx, $l, true);
        $own = $ctx->contextType === 'tenant';

        $eventRows = DB::select(
            'SELECT id, event_type AS type, occurred_at AS occurredAt, terms_version_id AS termsVersionId'
            . ($own ? '' : ', actor, reason, snapshot')
            . ' FROM lease_events WHERE account_id = ? AND lease_id = ? ORDER BY occurred_at ASC, id ASC',
            [$ctx->accountId, $l['id']]
        );
        $events = array_map(function ($e) use ($own) {
            $item = [
                'id' => $e->id,
                'type' => $e->type,
                'occurredAt' => Carbon::parse($e->occurredAt, 'UTC')->toISOString(),
                'termsVersionId' => $e->termsVersionId,
            ];
            if (!$own) {
                $item['actor'] = $e->actor;
                $item['reason'] = $e->reason;
                $item['snapshot'] = $e->snapshot ? json_decode($e->snapshot, true) : null;
            }
            return $item;
        }, $eventRows);

        $deposit = DB::selectOne(
            'SELECT id, currency, initial_expected_amount AS initialExpectedAmount
             FROM deposit_accounts WHERE account_id = ? AND lease_id = ?',
            [$ctx->accountId, $l['id']]
        );

        $permissions = [
            'manage' => !$own && $this->can($ctx, ['leases.manage'], $l),
            'activate' => !$own && $this->can($ctx, ['leases.activate'], $l),
            'documents' => !$own && $this->can($ctx, ['leases.documents', 'leases.manage'], $l),
            'moveout' => !$own && $this->can($ctx, ['moveouts.manage'], $l),
        ];

        $conversionReservations = [];
        if ($permissions['activate'] && $l['storedState'] === 'draft') {
            $resRows = DB::select(
                "SELECT id, version, start_on AS startOn, end_exclusive AS endExclusive
                 FROM unit_reservations
                 WHERE account_id = ? AND unit_id = ? AND tenant_id = ? AND state = 'active' AND expires_at > UTC_TIMESTAMP(6)
                 ORDER BY start_on ASC, id ASC",
                [$ctx->accountId, $l['unitId'], $l['tenantId']]
            );
            $conversionReservations = array_map(fn ($r) => [
                'id' => $r->id,
                'version' => (int) $r->version,
                'startOn' => $r->startOn,
                'endExclusive' => $r->endExclusive,
            ], $resRows);
        }

        $ready = DB::selectOne(
            "SELECT 1 AS ok FROM tenants WHERE account_id = ? AND id = ? AND archived_at IS NULL AND state <> 'blacklisted'",
            [$ctx->accountId, $l['tenantId']]
        ) !== null;

        return array_merge($l, [
            'conversionReservations' => $conversionReservations,
            'terms' => $current,
            'termsVersions' => $versions,
            'termsHistory' => $history,
            'events' => $events,
            'permissions' => $permissions,
            'deposit' => [
                'accountId' => $deposit?->id ?? null,
                'expectedAmount' => $current['deposit'] ?? null,
                'initialExpectedAmount' => $deposit ? (string) $deposit->initialExpectedAmount : null,
                'currency' => $l['currency'],
                'receiptsImplemented' => false,
                'heldAmount' => null,
                'outstandingAmount' => null,
            ],
            'activationReady' => $ready,
        ]);
    }

    private function writeTerms(AuthContext $ctx, string $leaseId, string $currency, string $startOn, array $terms, string $effectiveFrom, string $reason, string $sourceKind = 'draft'): string
    {
        $maxVer = (int) (DB::selectOne(
            'SELECT COALESCE(MAX(version_number), 0) AS mx FROM lease_terms_versions WHERE account_id = ? AND lease_id = ?',
            [$ctx->accountId, $leaseId]
        )->mx ?? 0);

        $billingCycle = (string) ($terms['billingCycle'] ?? 'monthly');
        $rent = (string) ($terms['rent'] ?? '0');
        $deposit = (string) ($terms['deposit'] ?? '0');
        $dueDay = isset($terms['dueDay']) && $terms['dueDay'] !== null && $terms['dueDay'] !== '' ? (int) $terms['dueDay'] : 1;
        $dueOffset = isset($terms['dueOffset']) && $terms['dueOffset'] !== null && $terms['dueOffset'] !== '' ? (int) $terms['dueOffset'] : null;
        $graceDays = (int) ($terms['graceDays'] ?? 0);
        $feeEnabled = !empty($terms['feeEnabled']) ? 1 : 0;
        $feeType = $feeEnabled ? (string) ($terms['feeType'] ?? 'fixed') : null;
        $feeValue = $feeEnabled ? (string) ($terms['feeValue'] ?? '0') : '0.0000';
        $prorationRule = (string) ($terms['prorationRule'] ?? 'actual_days');
        $advancePeriods = (int) ($terms['advancePeriods'] ?? 0);

        if (!in_array($billingCycle, ['weekly', 'monthly', 'quarterly', 'semi_annual', 'annual'], true)) {
            throw ApiProblem::bad('Select a valid billing cycle.');
        }
        if (!preg_match('/^(0|[1-9]\d{0,15})(\.\d{1,4})?$/', $rent) || (float) $rent <= 0) {
            throw ApiProblem::bad('Rent must be greater than zero.');
        }
        if (!preg_match('/^(0|[1-9]\d{0,15})(\.\d{1,4})?$/', $deposit)) {
            throw ApiProblem::bad('Enter a valid security deposit amount.');
        }

        $termsId = (string) Str::uuid();
        DB::insert(
            'INSERT INTO lease_terms_versions(id, account_id, lease_id, version_number, source_kind, effective_from, original_anchor, billing_cycle, rent, deposit, currency, due_day, due_offset, grace_days, fee_enabled, fee_type, fee_value, proration_rule, advance_periods, reason, created_by)
             VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [
                $termsId, $ctx->accountId, $leaseId, $maxVer + 1, $sourceKind,
                $effectiveFrom, $startOn, $billingCycle, $rent, $deposit, $currency,
                $dueDay, $dueOffset, $graceDays, $feeEnabled, $feeType, $feeValue,
                $prorationRule, $advancePeriods, $reason, $ctx->userId,
            ]
        );
        DB::update(
            'UPDATE leases SET current_terms_id = ? WHERE account_id = ? AND id = ?',
            [$termsId, $ctx->accountId, $leaseId]
        );
        return $termsId;
    }

    private function logLeaseEvent(AuthContext $ctx, string $leaseId, string $type, string $reason, ?string $termsVersionId = null, array $snapshot = []): void
    {
        DB::insert(
            'INSERT INTO lease_events(id, account_id, lease_id, event_type, terms_version_id, actor, reason, snapshot)
             VALUES(?, ?, ?, ?, ?, ?, ?, ?)',
            [(string) Str::uuid(), $ctx->accountId, $leaseId, $type, $termsVersionId, $ctx->userId, $reason, json_encode($snapshot, JSON_THROW_ON_ERROR)]
        );
    }

    public function create(AuthContext $ctx, array $input): array
    {
        if ($ctx->contextType !== 'membership' || $ctx->role === 'coowner') {
            throw ApiProblem::denied();
        }
        $tenantId = strtolower(trim((string) ($input['tenantId'] ?? '')));
        $unitId = strtolower(trim((string) ($input['unitId'] ?? '')));
        $startOn = (string) ($input['startOn'] ?? '');
        $endExclusive = isset($input['endExclusive']) && $input['endExclusive'] !== '' ? (string) $input['endExclusive'] : null;
        $terms = is_array($input['terms'] ?? null) ? $input['terms'] : [];
        $reason = trim((string) ($input['reason'] ?? 'Lease draft created')) ?: 'Lease draft created';

        if (!Str::isUuid($tenantId) || !Str::isUuid($unitId) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $startOn)) {
            throw ApiProblem::bad('Select a tenant, room, and valid start date.');
        }
        if ($endExclusive !== null && (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $endExclusive) || $endExclusive <= $startOn)) {
            throw ApiProblem::bad('Lease end date must be after the start date.');
        }

        return DB::transaction(function () use ($ctx, $tenantId, $unitId, $startOn, $endExclusive, $terms, $reason) {
            $unit = DB::selectOne(
                "SELECT u.id, u.property_id, u.currency, p.timezone, p.state AS p_state, u.state AS u_state
                 FROM units u JOIN properties p ON p.account_id = u.account_id AND p.id = u.property_id
                 WHERE u.account_id = ? AND u.id = ?",
                [$ctx->accountId, $unitId]
            );
            if (!$unit || $unit->p_state !== 'active' || $unit->u_state !== 'active') {
                throw ApiProblem::conflict('Choose an active building and room.');
            }
            $this->allow($ctx, ['leases.manage'], ['id' => null, 'propertyId' => $unit->property_id]);

            $tenant = DB::selectOne('SELECT id, state, archived_at FROM tenants WHERE account_id = ? AND id = ?', [$ctx->accountId, $tenantId]);
            if (!$tenant || $tenant->archived_at !== null || $tenant->state === 'blacklisted') {
                throw ApiProblem::conflict('Choose an eligible tenant.');
            }

            $this->setPropertyDateContext($unit->timezone ?: 'Africa/Kampala');
            $leaseId = (string) Str::uuid();
            DB::insert(
                "INSERT INTO protected_resources(id, account_id, parent_kind, display_name, access_class, state)
                 VALUES(?, ?, 'lease', ?, 'staff', 'active')",
                [$leaseId, $ctx->accountId, "Lease {$startOn}"]
            );
            DB::insert(
                "INSERT INTO leases(id, account_id, tenant_id, unit_id, property_id, currency, start_on, end_exclusive, state)
                 VALUES(?, ?, ?, ?, ?, ?, ?, ?, 'draft')",
                [$leaseId, $ctx->accountId, $tenantId, $unitId, $unit->property_id, $unit->currency, $startOn, $endExclusive]
            );
            $termsId = $this->writeTerms($ctx, $leaseId, $unit->currency, $startOn, $terms, $startOn, $reason, 'draft');
            $this->logLeaseEvent($ctx, $leaseId, 'draft_created', $reason, $termsId, array_merge($terms, ['startOn' => $startOn, 'endExclusive' => $endExclusive]));

            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [$ctx->accountId, $ctx->userId, 'lease.draft_created', 'lease', $leaseId, $ctx->requestId, $reason]
            );

            return ['id' => $leaseId, 'version' => 1];
        });
    }

    public function edit(AuthContext $ctx, string $leaseId, array $input, int $expectedVersion): array
    {
        return DB::transaction(function () use ($ctx, $leaseId, $input, $expectedVersion) {
            $l = $this->fetchLeaseRow($ctx, $leaseId, true);
            $this->allow($ctx, ['leases.manage'], $l);
            if ($l['storedState'] !== 'draft') {
                throw ApiProblem::conflict('Only draft leases can be edited directly; use an amendment for active leases.');
            }
            if ($l['version'] !== $expectedVersion) {
                throw ApiProblem::conflict('Reload the lease before saving changes.');
            }

            $startOn = (string) ($input['startOn'] ?? $l['startOn']);
            $endExclusive = array_key_exists('endExclusive', $input) && $input['endExclusive'] !== '' ? (string) $input['endExclusive'] : null;
            $terms = is_array($input['terms'] ?? null) ? $input['terms'] : [];
            $reason = trim((string) ($input['reason'] ?? 'Draft lease updated')) ?: 'Draft lease updated';

            $this->setPropertyDateContext($l['timezone'] ?: 'Africa/Kampala');
            DB::update(
                'UPDATE leases SET start_on = ?, end_exclusive = ?, version = version + 1 WHERE account_id = ? AND id = ?',
                [$startOn, $endExclusive, $ctx->accountId, $l['id']]
            );
            $termsId = $this->writeTerms($ctx, $l['id'], $l['currency'], $startOn, $terms, $startOn, $reason, 'draft');
            $this->logLeaseEvent($ctx, $l['id'], 'draft_updated', $reason, $termsId, $terms);

            return $this->detail($ctx, $l['id']);
        });
    }

    public function cancel(AuthContext $ctx, string $leaseId, string $reason, int $expectedVersion): array
    {
        return DB::transaction(function () use ($ctx, $leaseId, $reason, $expectedVersion) {
            $l = $this->fetchLeaseRow($ctx, $leaseId, true);
            $this->allow($ctx, ['leases.manage'], $l);
            if ($l['storedState'] !== 'draft') {
                throw ApiProblem::conflict('Only a draft can be cancelled here; committed leases require controlled move-out.');
            }
            if ($l['version'] !== $expectedVersion) {
                throw ApiProblem::conflict('Reload the lease before cancelling.');
            }
            $this->setPropertyDateContext($l['timezone'] ?: 'Africa/Kampala');
            DB::update(
                "UPDATE leases SET state = 'cancelled', version = version + 1 WHERE account_id = ? AND id = ?",
                [$ctx->accountId, $l['id']]
            );
            $this->logLeaseEvent($ctx, $l['id'], 'draft_cancelled', trim($reason) ?: 'Draft cancelled');
            return $this->detail($ctx, $l['id']);
        });
    }

    public function activate(AuthContext $ctx, string $leaseId, array $input, int $expectedVersion): array
    {
        try {
            return DB::transaction(function () use ($ctx, $leaseId, $input, $expectedVersion) {
                $l = $this->fetchLeaseRow($ctx, $leaseId, true);
                $this->allow($ctx, ['leases.activate'], $l);
                if ($l['storedState'] !== 'draft') {
                    throw ApiProblem::conflict('Only a draft lease can be activated.');
                }
                if ($l['version'] !== $expectedVersion) {
                    throw ApiProblem::conflict('Reload the lease before activating.');
                }

                $this->setPropertyDateContext($l['timezone'] ?: 'Africa/Kampala');
                $reason = trim((string) ($input['reason'] ?? 'Lease activated')) ?: 'Lease activated';

                if (!empty($input['reservationId'])) {
                    $rid = strtolower((string) $input['reservationId']);
                    $hold = DB::selectOne('SELECT * FROM unit_reservations WHERE account_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $rid]);
                    if (!$hold || $hold->unit_id !== $l['unitId'] || $hold->state !== 'active') {
                        throw ApiProblem::conflict('Choose the current active reservation for this room.');
                    }
                    DB::update("UPDATE unit_reservations SET state = 'cancelled', version = version + 1 WHERE account_id = ? AND id = ?", [$ctx->accountId, $rid]);
                    DB::update("UPDATE occupancy_blocks SET block_state = 'cancelled' WHERE account_id = ? AND reservation_id = ?", [$ctx->accountId, $rid]);
                    $this->logLeaseEvent($ctx, $l['id'], 'reservation_converted', $reason, null, ['reservationId' => $rid]);
                }

                $terms = $this->fetchTerms($ctx, $l);
                $firstTerms = $terms[0] ?? null;
                if (!$firstTerms) {
                    throw ApiProblem::conflict('Review and save the lease terms before activating.');
                }

                DB::insert(
                    'INSERT INTO deposit_accounts(id, account_id, lease_id, currency, initial_expected_amount)
                     VALUES(?, ?, ?, ?, ?)',
                    [(string) Str::uuid(), $ctx->accountId, $l['id'], $l['currency'], $firstTerms['deposit']]
                );
                DB::update(
                    "UPDATE leases SET state = 'active', activated_by = ?, activated_at = UTC_TIMESTAMP(6), base_terms_id = current_terms_id, version = version + 1
                     WHERE account_id = ? AND id = ?",
                    [$ctx->userId, $ctx->accountId, $l['id']]
                );
                DB::insert(
                    "INSERT INTO occupancy_blocks(id, account_id, unit_id, lease_id, start_on, end_exclusive, block_state)
                     VALUES(?, ?, ?, ?, ?, ?, 'committed')",
                    [(string) Str::uuid(), $ctx->accountId, $l['unitId'], $l['id'], $l['startOn'], $l['endExclusive']]
                );

                // Auto-promote prospect tenant to active on lease activation
                DB::update(
                    "UPDATE tenants SET state = 'active', version = version + 1, updated_at = UTC_TIMESTAMP(6)
                     WHERE account_id = ? AND id = ? AND state = 'prospect' AND archived_at IS NULL",
                    [$ctx->accountId, $l['tenantId']]
                );

                $this->logLeaseEvent($ctx, $l['id'], 'activated', $reason, $l['currentTermsId']);
                DB::insert(
                    'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                     VALUES(?, ?, ?, ?, ?, ?, ?)',
                    [$ctx->accountId, $ctx->userId, 'lease.activated', 'lease', $l['id'], $ctx->requestId, $reason]
                );

                return $this->detail($ctx, $l['id']);
            });
        } catch (\Illuminate\Database\QueryException $e) {
            $msg = $e->getMessage();
            if (str_contains($msg, 'occupancy interval overlaps')) {
                throw ApiProblem::conflict('This room is already occupied or reserved for the selected dates.');
            }
            if (str_contains($msg, 'ownership coverage required')) {
                throw ApiProblem::conflict('Building ownership must be active for the lease start date before activating.');
            }
            throw $e;
        }
    }

    public function amend(AuthContext $ctx, string $leaseId, array $input, int $expectedVersion): array
    {
        return DB::transaction(function () use ($ctx, $leaseId, $input, $expectedVersion) {
            $l = $this->fetchLeaseRow($ctx, $leaseId, true);
            $this->allow($ctx, ['leases.manage'], $l);
            if ($l['storedState'] !== 'active') {
                throw ApiProblem::conflict('Only active leases can be amended.');
            }
            if ($l['version'] !== $expectedVersion) {
                throw ApiProblem::conflict('Reload the lease before creating an amendment.');
            }
            $effectiveFrom = (string) ($input['effectiveFrom'] ?? '');
            $terms = is_array($input['terms'] ?? null) ? $input['terms'] : [];
            $reason = trim((string) ($input['reason'] ?? ''));
            if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $effectiveFrom) || $reason === '') {
                throw ApiProblem::bad('Provide an effective date and reason for the lease amendment.');
            }

            $this->setPropertyDateContext($l['timezone'] ?: 'Africa/Kampala');
            DB::update('UPDATE leases SET version = version + 1 WHERE account_id = ? AND id = ?', [$ctx->accountId, $l['id']]);
            $termsId = $this->writeTerms($ctx, $l['id'], $l['currency'], $l['startOn'], $terms, $effectiveFrom, $reason, 'amendment');
            $this->logLeaseEvent($ctx, $l['id'], 'amended', $reason, $termsId, array_merge($terms, ['effectiveFrom' => $effectiveFrom]));

            return $this->detail($ctx, $l['id']);
        });
    }

    public function documents(AuthContext $ctx, string $leaseId): array
    {
        $l = $this->fetchLeaseRow($ctx, $leaseId);
        $this->assertReadable($ctx, $l);
        $rows = DB::select(
            'SELECT a.id, a.file_id AS fileId, a.attached_at AS attachedAt,
                    f.original_name AS filename, f.content_type AS contentType, f.byte_size AS byteSize, f.scan_state AS scanState
             FROM lease_attachments a
             JOIN files f ON f.account_id = a.account_id AND f.id = a.file_id
             WHERE a.account_id = ? AND a.lease_id = ?
             ORDER BY a.attached_at DESC',
            [$ctx->accountId, $l['id']]
        );
        return array_map(fn ($r) => [
            'id' => $r->id,
            'fileId' => $r->fileId,
            'filename' => $r->filename,
            'contentType' => $r->contentType,
            'byteSize' => (int) $r->byteSize,
            'scanState' => $r->scanState,
            'attachedAt' => Carbon::parse($r->attachedAt, 'UTC')->toISOString(),
        ], $rows);
    }

    public function attachDocument(AuthContext $ctx, string $leaseId, string $fileId, int $expectedVersion): array
    {
        return DB::transaction(function () use ($ctx, $leaseId, $fileId, $expectedVersion) {
            $l = $this->fetchLeaseRow($ctx, $leaseId, true);
            $this->allow($ctx, ['leases.documents', 'leases.manage'], $l);
            if ($l['version'] !== $expectedVersion) {
                throw ApiProblem::conflict('Reload the lease before attaching a document.');
            }
            $id = (string) Str::uuid();
            DB::insert(
                'INSERT INTO lease_attachments(id, account_id, lease_id, file_id, attached_by)
                 VALUES(?, ?, ?, ?, ?)',
                [$id, $ctx->accountId, $l['id'], strtolower($fileId), $ctx->userId]
            );
            return ['id' => $id, 'fileId' => strtolower($fileId)];
        });
    }

    public function schedulePreview(AuthContext $ctx, string $leaseId, int $count = 6): array
    {
        $l = $this->fetchLeaseRow($ctx, $leaseId);
        $this->assertReadable($ctx, $l);
        $versions = $this->fetchTerms($ctx, $l);
        $t = $versions[0] ?? null;
        if (!$t) {
            return ['periods' => []];
        }
        $count = max(1, min(24, $count));
        $monthsStep = match ($t['billingCycle']) {
            'quarterly' => 3,
            'annual' => 12,
            default => 1,
        };
        $periods = [];
        $cursor = Carbon::parse($l['startOn'], 'UTC');
        for ($i = 1; $i <= $count; $i++) {
            $pStart = $cursor->copy();
            $pEnd = $cursor->copy()->addMonthsNoOverflow($monthsStep);
            if ($l['endExclusive'] && $pStart->format('Y-m-d') >= $l['endExclusive']) {
                break;
            }
            $periods[] = [
                'index' => $i,
                'periodStart' => $pStart->format('Y-m-d'),
                'periodEndExclusive' => $pEnd->format('Y-m-d'),
                'rent' => $t['rent'],
                'currency' => $l['currency'],
            ];
            $cursor = $pEnd;
        }
        return ['periods' => $periods];
    }

    public function moveOut(AuthContext $ctx, string $leaseId): array
    {
        $l = $this->fetchLeaseRow($ctx, $leaseId);
        $this->assertReadable($ctx, $l);
        $mo = DB::selectOne('SELECT * FROM move_outs WHERE account_id = ? AND lease_id = ?', [$ctx->accountId, $l['id']]);
        if (!$mo) {
            return ['moveOut' => null, 'checks' => []];
        }
        $checks = DB::select('SELECT * FROM move_out_checks WHERE account_id = ? AND move_out_id = ?', [$ctx->accountId, $mo->id]);
        return [
            'moveOut' => [
                'id' => $mo->id,
                'leaseId' => $mo->lease_id,
                'noticeOn' => $mo->notice_on,
                'intendedVacatingOn' => $mo->intended_vacating_on,
                'actualVacatingOn' => $mo->actual_vacating_on,
                'inspectionState' => $mo->inspection_state,
                'keysReturned' => (bool) $mo->keys_returned,
                'notes' => $mo->notes,
                'state' => $mo->state,
                'outcome' => $mo->outcome,
                'version' => (int) $mo->version,
            ],
            'checks' => array_map(fn ($c) => [
                'id' => $c->id,
                'checkCode' => $c->check_code,
                'state' => $c->state,
                'notes' => $c->notes,
            ], $checks),
        ];
    }

    public function saveMoveOut(AuthContext $ctx, string $leaseId, array $input, int $expectedVersion): array
    {
        return DB::transaction(function () use ($ctx, $leaseId, $input, $expectedVersion) {
            $l = $this->fetchLeaseRow($ctx, $leaseId, true);
            $this->allow($ctx, ['moveouts.manage'], $l);
            if ($l['version'] !== $expectedVersion) {
                throw ApiProblem::conflict('Reload the lease before saving move-out details.');
            }
            $noticeOn = (string) ($input['noticeOn'] ?? $l['today']);
            $intended = (string) ($input['intendedVacatingOn'] ?? $l['today']);
            $actual = isset($input['actualVacatingOn']) && $input['actualVacatingOn'] !== '' ? (string) $input['actualVacatingOn'] : null;
            $insp = in_array($input['inspectionState'] ?? '', ['required', 'ready'], true) ? $input['inspectionState'] : 'required';
            $keys = !empty($input['keysReturned']) ? 1 : 0;
            $notes = trim((string) ($input['notes'] ?? ''));

            $existing = DB::selectOne('SELECT id FROM move_outs WHERE account_id = ? AND lease_id = ? FOR UPDATE', [$ctx->accountId, $l['id']]);
            if (!$existing) {
                DB::insert(
                    "INSERT INTO move_outs(id, account_id, lease_id, notice_on, intended_vacating_on, actual_vacating_on, inspection_state, keys_returned, notes, state)
                     VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, 'awaiting_financial_modules')",
                    [(string) Str::uuid(), $ctx->accountId, $l['id'], $noticeOn, $intended, $actual, $insp, $keys, $notes]
                );
            } else {
                DB::update(
                    'UPDATE move_outs SET notice_on = ?, intended_vacating_on = ?, actual_vacating_on = ?, inspection_state = ?, keys_returned = ?, notes = ?, version = version + 1
                     WHERE account_id = ? AND id = ?',
                    [$noticeOn, $intended, $actual, $insp, $keys, $notes, $ctx->accountId, $existing->id]
                );
            }
            DB::update('UPDATE leases SET version = version + 1 WHERE account_id = ? AND id = ?', [$ctx->accountId, $l['id']]);
            return $this->moveOut($ctx, $l['id']);
        });
    }
}
