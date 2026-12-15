<?php

namespace App\Services;

use App\Support\ApiProblem;
use App\Support\AuthContext;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class PropertiesService
{
    private const READ_CODES = ['properties.read', 'properties.manage', 'ownership.activate'];
    private const PROPERTY_TYPES = ['apartment_building', 'single_family', 'commercial', 'shopping_mall', 'compound', 'other'];
    private const ROOM_TYPES = ['apartment', 'shop', 'office'];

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

    private function rootAccount(AuthContext $ctx): object
    {
        if (!$ctx->accountId || !$ctx->contextId || $ctx->contextType !== 'membership') {
            throw ApiProblem::denied();
        }
        $root = DB::selectOne(
            "SELECT id, principal_user_id, landlord_party_id, default_currency, timezone
             FROM landlord_accounts WHERE id = ? AND state = 'active'",
            [$ctx->accountId]
        );
        if (!$root) {
            throw ApiProblem::missing();
        }
        return $root;
    }

    public function isPrincipal(AuthContext $ctx, ?object $root = null): bool
    {
        if ($ctx->contextType !== 'membership') {
            return false;
        }
        if ($ctx->isSuperAdmin) {
            return true;
        }
        $root ??= $this->rootAccount($ctx);
        return $ctx->role === 'landlord' && strtolower((string) $root->principal_user_id) === $ctx->userId;
    }

    public function can(AuthContext $ctx, array $codes, ?string $propertyId = null): bool
    {
        if ($ctx->contextType !== 'membership') {
            return false;
        }
        if ($this->isPrincipal($ctx)) {
            return true;
        }
        $placeholders = implode(',', array_fill(0, count($codes), '?'));
        $params = array_merge([$ctx->accountId, $ctx->contextId], $codes);
        if ($propertyId !== null) {
            $row = DB::selectOne(
                "SELECT 1 AS ok FROM membership_grants
                 WHERE account_id = ? AND membership_id = ? AND permission_code IN ($placeholders)
                   AND (resource_id IS NULL OR resource_id = ?) LIMIT 1",
                array_merge($params, [strtolower($propertyId)])
            );
            return $row !== null;
        }
        $row = DB::selectOne(
            "SELECT 1 AS ok FROM membership_grants
             WHERE account_id = ? AND membership_id = ? AND permission_code IN ($placeholders)
               AND resource_id IS NULL LIMIT 1",
            $params
        );
        return $row !== null;
    }

    private function hasAnyGrant(AuthContext $ctx, array $codes): bool
    {
        if ($this->isPrincipal($ctx)) {
            return true;
        }
        $placeholders = implode(',', array_fill(0, count($codes), '?'));
        $row = DB::selectOne(
            "SELECT 1 AS ok FROM membership_grants
             WHERE account_id = ? AND membership_id = ? AND permission_code IN ($placeholders) LIMIT 1",
            array_merge([$ctx->accountId, $ctx->contextId], $codes)
        );
        return $row !== null;
    }

    private function allow(AuthContext $ctx, array $codes, ?string $propertyId = null): void
    {
        if (!$this->can($ctx, $codes, $propertyId)) {
            throw ApiProblem::denied();
        }
    }

    private function soleParty(AuthContext $ctx, object $root): ?string
    {
        if (!$this->isPrincipal($ctx, $root) || !$root->landlord_party_id) {
            return null;
        }
        $parties = DB::select(
            'SELECT id, state FROM ownership_parties WHERE account_id = ? ORDER BY id LIMIT 2',
            [$ctx->accountId]
        );
        if (count($parties) !== 1 || $parties[0]->id !== $root->landlord_party_id || $parties[0]->state !== 'active') {
            return null;
        }
        $coowners = DB::selectOne(
            "SELECT 1 AS ok FROM memberships WHERE account_id = ? AND role_code = 'coowner' AND state IN ('invited','active') LIMIT 1",
            [$ctx->accountId]
        );
        return $coowners ? null : $root->landlord_party_id;
    }

    public function capabilities(AuthContext $ctx): array
    {
        $root = $this->rootAccount($ctx);
        $principal = $this->isPrincipal($ctx, $root);
        $anyRead = $this->hasAnyGrant($ctx, self::READ_CODES);

        $readPh = implode(',', array_fill(0, count(self::READ_CODES), '?'));
        $parties = DB::select(
            "SELECT DISTINCT o.id, o.legal_name AS legalName
             FROM ownership_parties o
             JOIN ownership_shares s ON s.account_id = o.account_id AND s.party_id = o.id
             JOIN ownership_arrangements a ON a.account_id = s.account_id AND a.id = s.arrangement_id
             JOIN properties p ON p.account_id = a.account_id AND p.id = a.property_id
             WHERE o.account_id = ? AND a.state IN ('active','retired')
               AND (? = 1 OR EXISTS(
                 SELECT 1 FROM membership_grants g
                 WHERE g.account_id = p.account_id AND g.membership_id = ?
                   AND g.permission_code IN ($readPh)
                   AND (g.resource_id IS NULL OR g.resource_id = p.id)
               ))
             ORDER BY o.legal_name, o.id",
            array_merge([$ctx->accountId, $principal ? 1 : 0, $ctx->contextId], self::READ_CODES)
        );

        $currencies = DB::select('SELECT code, minor_units AS minorUnits FROM currencies ORDER BY code');

        return [
            'readProperties' => $principal || $anyRead,
            'createProperty' => $this->can($ctx, ['properties.manage']),
            'canAutoActivateSoleOwner' => $this->soleParty($ctx, $root) !== null,
            'landlordPartyId' => $root->landlord_party_id,
            'ownershipParties' => array_map(fn ($p) => ['id' => $p->id, 'legalName' => $p->legalName], $parties),
            'currencies' => array_map(fn ($c) => ['code' => $c->code, 'minorUnits' => (int) $c->minorUnits], $currencies),
        ];
    }

    private function enrichPropertyRow(object $row, AuthContext $ctx, bool $principal): array
    {
        $pid = $row->id;
        $today = $this->localDate($row->timezone ?: 'Africa/Kampala');

        $counts = DB::selectOne(
            "SELECT
               COUNT(CASE WHEN u.state <> 'archived' THEN 1 END) AS total_units,
               COUNT(CASE WHEN u.state <> 'archived' AND EXISTS(
                 SELECT 1 FROM leases l WHERE l.account_id = u.account_id AND l.unit_id = u.id AND l.state = 'active'
               ) THEN 1 END) AS occupied_units,
               COUNT(CASE WHEN u.state <> 'archived'
                 AND NOT EXISTS(SELECT 1 FROM leases l WHERE l.account_id = u.account_id AND l.unit_id = u.id AND l.state = 'active')
                 AND EXISTS(SELECT 1 FROM unit_reservations r WHERE r.account_id = u.account_id AND r.unit_id = u.id AND r.state = 'active' AND r.expires_at > UTC_TIMESTAMP(6))
               THEN 1 END) AS reserved_units
             FROM units u WHERE u.account_id = ? AND u.property_id = ?",
            [$ctx->accountId, $pid]
        );

        $total = (int) ($counts->total_units ?? 0);
        $occupied = (int) ($counts->occupied_units ?? 0);
        $reserved = (int) ($counts->reserved_units ?? 0);
        $vacant = max(0, $total - $occupied - $reserved);

        $arr = DB::selectOne(
            "SELECT a.id, COUNT(s.id) AS share_count
             FROM ownership_arrangements a
             JOIN ownership_shares s ON s.account_id = a.account_id AND s.arrangement_id = a.id
             WHERE a.account_id = ? AND a.property_id = ? AND a.state = 'active'
               AND a.effective_from <= ? AND (a.effective_to IS NULL OR a.effective_to >= ?)
             GROUP BY a.id
             ORDER BY a.effective_from DESC LIMIT 1",
            [$ctx->accountId, $pid, $today, $today]
        );

        $ownershipReady = $arr !== null;
        $ownershipMode = $arr ? (((int) $arr->share_count) > 1 ? 'joint' : 'sole') : null;

        $anyArr = DB::selectOne(
            'SELECT 1 AS ok FROM ownership_arrangements WHERE account_id = ? AND property_id = ? LIMIT 1',
            [$ctx->accountId, $pid]
        );
        $anyUnit = DB::selectOne(
            'SELECT 1 AS ok FROM units WHERE account_id = ? AND property_id = ? LIMIT 1',
            [$ctx->accountId, $pid]
        );
        $deleteBlocker = $anyUnit ? 'records' : ($anyArr ? 'ownership' : null);

        return [
            'id' => $row->id,
            'name' => $row->name,
            'propertyType' => $row->property_type,
            'totalFloors' => $row->total_floors !== null ? (int) $row->total_floors : null,
            'totalParkingSlots' => $row->total_parking_slots !== null ? (int) $row->total_parking_slots : null,
            'addressLine1' => $row->address_line1,
            'city' => $row->city,
            'district' => $row->district,
            'countryCode' => $row->country_code,
            'currency' => $row->currency,
            'timezone' => $row->timezone,
            'state' => $row->state,
            'version' => (int) $row->version,
            'today' => $today,
            'manage' => $principal || $this->can($ctx, ['properties.manage'], $pid),
            'manageOwnership' => $principal || $this->can($ctx, ['ownership.activate'], $pid),
            'ownershipReady' => $ownershipReady,
            'ownershipMode' => $ownershipMode,
            'deleteBlocker' => $deleteBlocker,
            'units' => $total,
            'vacant' => $vacant,
            'reserved' => $reserved,
            'occupied' => $occupied,
        ];
    }

    public function list(AuthContext $ctx, array $filters = []): array
    {
        $root = $this->rootAccount($ctx);
        $principal = $this->isPrincipal($ctx, $root);
        $canReadAll = $this->can($ctx, self::READ_CODES);
        $includeArchived = ($filters['includeArchived'] ?? '') === 'true';
        $search = isset($filters['search']) && trim((string) $filters['search']) !== '' ? trim((string) $filters['search']) : null;
        $after = isset($filters['after']) && Str::isUuid((string) $filters['after']) ? strtolower((string) $filters['after']) : null;

        $readPh = implode(',', array_fill(0, count(self::READ_CODES), '?'));
        $rows = DB::select(
            "SELECT p.* FROM properties p
             WHERE p.account_id = ?
               AND (? IS NULL OR p.id > ?)
               AND (? = 1 OR p.state <> 'archived')
               AND (? IS NULL OR LOCATE(LOWER(?), LOWER(CONCAT(p.name, ' ', p.address_line1, ' ', p.city, ' ', p.district))) > 0)
               AND (? = 1 OR EXISTS(
                 SELECT 1 FROM membership_grants g
                 WHERE g.account_id = p.account_id AND g.membership_id = ?
                   AND g.permission_code IN ($readPh)
                   AND (g.resource_id IS NULL OR g.resource_id = p.id)
               ))
             ORDER BY p.id LIMIT 100",
            array_merge(
                [$ctx->accountId, $after, $after, $includeArchived ? 1 : 0, $search, $search, $canReadAll ? 1 : 0, $ctx->contextId],
                self::READ_CODES
            )
        );

        $items = array_map(fn ($r) => $this->enrichPropertyRow($r, $ctx, $principal), $rows);
        return [
            'items' => $items,
            'nextAfter' => count($items) === 100 ? $items[99]['id'] : null,
        ];
    }

    public function detail(AuthContext $ctx, string $propertyId): array
    {
        $root = $this->rootAccount($ctx);
        $principal = $this->isPrincipal($ctx, $root);
        $this->allow($ctx, self::READ_CODES, $propertyId);

        $row = DB::selectOne(
            'SELECT * FROM properties WHERE account_id = ? AND id = ?',
            [$ctx->accountId, strtolower($propertyId)]
        );
        if (!$row) {
            throw ApiProblem::missing();
        }
        return $this->enrichPropertyRow($row, $ctx, $principal);
    }

    private function validatePropertyInput(array $input, object $root): array
    {
        $name = trim((string) ($input['name'] ?? ''));
        $propertyType = (string) ($input['propertyType'] ?? '');
        $addressLine1 = trim((string) ($input['addressLine1'] ?? ''));
        $city = trim((string) ($input['city'] ?? ''));
        $district = trim((string) ($input['district'] ?? ''));
        $countryCode = strtoupper(trim((string) ($input['countryCode'] ?? 'UG')));
        $currency = strtoupper(trim((string) ($input['currency'] ?? $root->default_currency ?? 'UGX')));
        $timezone = trim((string) ($input['timezone'] ?? $root->timezone ?? 'Africa/Kampala'));
        $totalFloors = array_key_exists('totalFloors', $input) && $input['totalFloors'] !== null && $input['totalFloors'] !== '' ? (int) $input['totalFloors'] : null;
        $totalParkingSlots = array_key_exists('totalParkingSlots', $input) && $input['totalParkingSlots'] !== null && $input['totalParkingSlots'] !== '' ? (int) $input['totalParkingSlots'] : null;

        $fields = [];
        if ($name === '' || mb_strlen($name) > 200) {
            $fields['name'] = 'Building name is required.';
        }
        if (!in_array($propertyType, self::PROPERTY_TYPES, true)) {
            $fields['propertyType'] = 'Select a valid building type.';
        }
        if ($addressLine1 === '' || mb_strlen($addressLine1) > 500) {
            $fields['addressLine1'] = 'Address is required.';
        }
        if (!preg_match('/^[A-Z]{2}$/', $countryCode)) {
            $fields['countryCode'] = 'Enter a 2-letter country code.';
        }
        if (!preg_match('/^[A-Z]{3}$/', $currency)) {
            $fields['currency'] = 'Enter a 3-letter currency code.';
        }
        if ($totalFloors !== null && $totalFloors < 1) {
            $fields['totalFloors'] = 'Total floors must be at least 1.';
        }
        if ($totalParkingSlots !== null && $totalParkingSlots < 0) {
            $fields['totalParkingSlots'] = 'Parking slots cannot be negative.';
        }
        if (count($fields) > 0) {
            throw ApiProblem::bad(implode(' ', array_values($fields)), $fields);
        }

        return [
            'name' => $name,
            'propertyType' => $propertyType,
            'addressLine1' => $addressLine1,
            'city' => $city,
            'district' => $district,
            'countryCode' => $countryCode,
            'currency' => $currency,
            'timezone' => $timezone,
            'totalFloors' => $totalFloors,
            'totalParkingSlots' => $totalParkingSlots,
            'autoActivateSoleOwner' => !empty($input['autoActivateSoleOwner']),
        ];
    }

    public function create(AuthContext $ctx, array $rawInput): array
    {
        $root = $this->rootAccount($ctx);
        $this->allow($ctx, ['properties.manage']);
        $input = $this->validatePropertyInput($rawInput, $root);
        $propertyId = (string) Str::uuid();
        $principal = $this->isPrincipal($ctx, $root);

        return DB::transaction(function () use ($ctx, $root, $input, $propertyId, $principal) {
            $today = $this->setPropertyDateContext($input['timezone']);

            DB::insert(
                "INSERT INTO protected_resources(id, account_id, parent_kind, display_name, access_class, state)
                 VALUES(?, ?, 'property', ?, 'staff', 'active')",
                [$propertyId, $ctx->accountId, $input['name']]
            );
            DB::insert(
                "INSERT INTO properties(id, account_id, name, property_type, total_floors, total_parking_slots, address_line1, city, district, country_code, currency, timezone, state)
                 VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft')",
                [
                    $propertyId,
                    $ctx->accountId,
                    $input['name'],
                    $input['propertyType'],
                    $input['totalFloors'],
                    $input['totalParkingSlots'],
                    $input['addressLine1'],
                    $input['city'],
                    $input['district'],
                    $input['countryCode'],
                    $input['currency'],
                    $input['timezone'],
                ]
            );

            $solePartyId = $input['autoActivateSoleOwner'] ? $this->soleParty($ctx, $root) : null;
            if ($solePartyId) {
                $arrId = (string) Str::uuid();
                DB::insert(
                    "INSERT INTO ownership_arrangements(id, account_id, property_id, effective_from, effective_to, state)
                     VALUES(?, ?, ?, ?, NULL, 'draft')",
                    [$arrId, $ctx->accountId, $propertyId, $today]
                );
                DB::insert(
                    'INSERT INTO ownership_shares(id, account_id, arrangement_id, party_id, percentage)
                     VALUES(?, ?, ?, ?, 100.0000)',
                    [(string) Str::uuid(), $ctx->accountId, $arrId, $solePartyId]
                );
                DB::update(
                    "UPDATE ownership_arrangements
                     SET state = 'active', activated_by = ?, activated_at = UTC_TIMESTAMP(6), version = version + 1
                     WHERE account_id = ? AND id = ?",
                    [$ctx->userId, $ctx->accountId, $arrId]
                );
                DB::update(
                    "UPDATE properties SET state = 'active', version = version + 1 WHERE account_id = ? AND id = ?",
                    [$ctx->accountId, $propertyId]
                );
            }

            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [$ctx->accountId, $ctx->userId, 'property.created', 'property', $propertyId, $ctx->requestId, 'Building created']
            );

            $row = DB::selectOne('SELECT * FROM properties WHERE account_id = ? AND id = ?', [$ctx->accountId, $propertyId]);
            return $this->enrichPropertyRow($row, $ctx, $principal);
        });
    }

    public function edit(AuthContext $ctx, string $propertyId, array $rawInput, int $expectedVersion): array
    {
        $root = $this->rootAccount($ctx);
        $this->allow($ctx, ['properties.manage'], $propertyId);
        $input = $this->validatePropertyInput($rawInput, $root);
        $principal = $this->isPrincipal($ctx, $root);
        $pid = strtolower($propertyId);

        return DB::transaction(function () use ($ctx, $pid, $input, $expectedVersion, $principal) {
            $existing = DB::selectOne('SELECT * FROM properties WHERE account_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $pid]);
            if (!$existing) {
                throw ApiProblem::missing();
            }
            if ((int) $existing->version !== $expectedVersion) {
                throw ApiProblem::conflict('Building changed since you loaded it. Refresh and try again.');
            }
            if ($existing->state === 'archived') {
                throw ApiProblem::conflict('Archived buildings cannot be edited.');
            }
            $this->setPropertyDateContext($input['timezone']);

            DB::update(
                'UPDATE properties
                 SET name = ?, property_type = ?, total_floors = ?, total_parking_slots = ?,
                     address_line1 = ?, city = ?, district = ?, country_code = ?, currency = ?, timezone = ?,
                     version = version + 1
                 WHERE account_id = ? AND id = ?',
                [
                    $input['name'], $input['propertyType'], $input['totalFloors'], $input['totalParkingSlots'],
                    $input['addressLine1'], $input['city'], $input['district'], $input['countryCode'],
                    $input['currency'], $input['timezone'], $ctx->accountId, $pid,
                ]
            );
            DB::update(
                'UPDATE protected_resources SET display_name = ? WHERE account_id = ? AND id = ?',
                [$input['name'], $ctx->accountId, $pid]
            );
            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [$ctx->accountId, $ctx->userId, 'property.updated', 'property', $pid, $ctx->requestId, 'Building updated']
            );

            $row = DB::selectOne('SELECT * FROM properties WHERE account_id = ? AND id = ?', [$ctx->accountId, $pid]);
            return $this->enrichPropertyRow($row, $ctx, $principal);
        });
    }

    public function activate(AuthContext $ctx, string $propertyId, int $expectedVersion): array
    {
        $root = $this->rootAccount($ctx);
        $this->allow($ctx, ['properties.manage'], $propertyId);
        $principal = $this->isPrincipal($ctx, $root);
        $pid = strtolower($propertyId);

        return DB::transaction(function () use ($ctx, $pid, $expectedVersion, $principal) {
            $existing = DB::selectOne('SELECT * FROM properties WHERE account_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $pid]);
            if (!$existing) {
                throw ApiProblem::missing();
            }
            if ((int) $existing->version !== $expectedVersion) {
                throw ApiProblem::conflict('Building changed since you loaded it. Refresh and try again.');
            }
            $today = $this->setPropertyDateContext($existing->timezone ?: 'Africa/Kampala');
            $arr = DB::selectOne(
                "SELECT id FROM ownership_arrangements
                 WHERE account_id = ? AND property_id = ? AND state = 'active'
                   AND effective_from <= ? AND (effective_to IS NULL OR effective_to >= ?) LIMIT 1",
                [$ctx->accountId, $pid, $today, $today]
            );
            if (!$arr) {
                throw ApiProblem::conflict('Activate an ownership arrangement for this building first.');
            }
            DB::update(
                "UPDATE properties SET state = 'active', version = version + 1 WHERE account_id = ? AND id = ?",
                [$ctx->accountId, $pid]
            );
            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [$ctx->accountId, $ctx->userId, 'property.activated', 'property', $pid, $ctx->requestId, 'Ownership checked before activation']
            );
            $row = DB::selectOne('SELECT * FROM properties WHERE account_id = ? AND id = ?', [$ctx->accountId, $pid]);
            return $this->enrichPropertyRow($row, $ctx, $principal);
        });
    }

    public function deleteProperty(AuthContext $ctx, string $propertyId, int $expectedVersion, string $reason): array
    {
        $this->rootAccount($ctx);
        $this->allow($ctx, ['properties.manage'], $propertyId);
        $pid = strtolower($propertyId);
        if (strlen(trim($reason)) < 3) {
            throw ApiProblem::bad('Enter a reason (at least 3 characters).', ['reason' => 'Enter a reason.']);
        }

        return DB::transaction(function () use ($ctx, $pid, $expectedVersion, $reason) {
            $existing = DB::selectOne('SELECT * FROM properties WHERE account_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $pid]);
            if (!$existing) {
                throw ApiProblem::missing();
            }
            if ((int) $existing->version !== $expectedVersion) {
                throw ApiProblem::conflict('Building changed since you loaded it. Refresh and try again.');
            }
            $hasUnits = DB::selectOne('SELECT 1 AS ok FROM units WHERE account_id = ? AND property_id = ? LIMIT 1', [$ctx->accountId, $pid]);
            if ($hasUnits) {
                throw ApiProblem::conflict('This building has rooms, leases, financial records, or files and cannot be deleted.');
            }
            $hasOwn = DB::selectOne('SELECT 1 AS ok FROM ownership_arrangements WHERE account_id = ? AND property_id = ? LIMIT 1', [$ctx->accountId, $pid]);
            if ($hasOwn) {
                throw ApiProblem::conflict('This building has ownership records and cannot be deleted.');
            }

            DB::statement('SET @app_guarded_delete = 1');
            DB::delete('DELETE FROM properties WHERE account_id = ? AND id = ?', [$ctx->accountId, $pid]);
            DB::delete('DELETE FROM protected_resources WHERE account_id = ? AND id = ?', [$ctx->accountId, $pid]);
            DB::statement('SET @app_guarded_delete = NULL');

            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [$ctx->accountId, $ctx->userId, 'property.deleted', 'property', $pid, $ctx->requestId, trim($reason)]
            );
            return ['id' => $pid, 'deleted' => true];
        });
    }

    public function units(AuthContext $ctx, string $propertyId): array
    {
        $this->rootAccount($ctx);
        $pid = strtolower($propertyId);
        $this->allow($ctx, self::READ_CODES, $pid);
        $prop = DB::selectOne('SELECT id, currency FROM properties WHERE account_id = ? AND id = ?', [$ctx->accountId, $pid]);
        if (!$prop) {
            throw ApiProblem::missing();
        }

        $rows = DB::select(
            "SELECT u.*,
                    EXISTS(SELECT 1 FROM leases l WHERE l.account_id = u.account_id AND l.unit_id = u.id AND l.state = 'active') AS is_occupied,
                    EXISTS(SELECT 1 FROM unit_reservations r WHERE r.account_id = u.account_id AND r.unit_id = u.id AND r.state = 'active' AND r.expires_at > UTC_TIMESTAMP(6)) AS is_reserved
             FROM units u
             WHERE u.account_id = ? AND u.property_id = ? AND u.state <> 'archived'
             ORDER BY u.name ASC",
            [$ctx->accountId, $pid]
        );

        return array_map(fn ($u) => [
            'id' => $u->id,
            'propertyId' => $u->property_id,
            'name' => $u->name,
            'floorWing' => $u->floor_wing ?? '',
            'roomType' => $u->room_type ?? 'apartment',
            'bedrooms' => $u->bedrooms !== null ? (int) $u->bedrooms : null,
            'bathrooms' => $u->bathrooms !== null ? (string) $u->bathrooms : null,
            'baseRent' => (string) $u->base_rent,
            'defaultDeposit' => (string) $u->default_deposit,
            'currency' => $prop->currency,
            'state' => $u->state,
            'version' => (int) $u->version,
            'occupancy' => $u->is_occupied ? 'occupied' : ($u->is_reserved ? 'reserved' : 'vacant'),
        ], $rows);
    }

    public function listRooms(AuthContext $ctx, array $filters = []): array
    {
        $root = $this->rootAccount($ctx);
        $principal = $this->isPrincipal($ctx, $root);
        $canReadAll = $this->can($ctx, self::READ_CODES);
        $filterProp = isset($filters['propertyId']) && Str::isUuid((string) $filters['propertyId']) ? strtolower((string) $filters['propertyId']) : null;
        $filterRoomType = isset($filters['roomType']) && in_array($filters['roomType'], self::ROOM_TYPES, true) ? $filters['roomType'] : null;
        $search = isset($filters['search']) && trim((string) $filters['search']) !== '' ? strtolower(trim((string) $filters['search'])) : null;
        $occupancyFilter = isset($filters['occupancy']) && in_array($filters['occupancy'], ['vacant', 'reserved', 'occupied'], true) ? $filters['occupancy'] : null;

        $readPh = implode(',', array_fill(0, count(self::READ_CODES), '?'));
        $props = DB::select(
            "SELECT p.id, p.name, p.state, p.currency, p.timezone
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
            array_merge([$ctx->accountId, $filterProp, $filterProp, $canReadAll ? 1 : 0, $ctx->contextId], self::READ_CODES)
        );

        $items = [];
        foreach ($props as $p) {
            $today = $this->localDate($p->timezone ?: 'Africa/Kampala');
            $manage = $principal || $this->can($ctx, ['properties.manage'], $p->id);
            $canAssign = $principal || $this->can($ctx, ['leases.manage'], $p->id);
            $canMoveOut = $principal || $this->can($ctx, ['moveouts.manage', 'moveouts.close'], $p->id);

            $unitRows = DB::select(
                "SELECT u.*,
                        l.id AS active_lease_id,
                        l.end_exclusive AS active_lease_end,
                        t.full_name AS tenant_name,
                        EXISTS(SELECT 1 FROM move_outs mo WHERE mo.account_id = u.account_id AND mo.lease_id = l.id AND mo.state <> 'cancelled') AS move_out_started,
                        (SELECT dl.id FROM leases dl WHERE dl.account_id = u.account_id AND dl.unit_id = u.id AND dl.state = 'draft' ORDER BY dl.created_at DESC LIMIT 1) AS draft_lease_id,
                        EXISTS(SELECT 1 FROM unit_reservations r WHERE r.account_id = u.account_id AND r.unit_id = u.id AND r.state = 'active' AND r.expires_at > UTC_TIMESTAMP(6)) AS is_reserved
                 FROM units u
                 LEFT JOIN leases l ON l.account_id = u.account_id AND l.unit_id = u.id AND l.state = 'active'
                 LEFT JOIN tenants t ON t.account_id = l.account_id AND t.id = l.tenant_id
                 WHERE u.account_id = ? AND u.property_id = ? AND u.state <> 'archived'
                 ORDER BY u.name ASC",
                [$ctx->accountId, $p->id]
            );

            foreach ($unitRows as $u) {
                $roomType = $u->room_type ?? 'apartment';
                if ($filterRoomType && $roomType !== $filterRoomType) {
                    continue;
                }
                $occ = $u->active_lease_id ? 'occupied' : ($u->is_reserved ? 'reserved' : 'vacant');
                if ($occupancyFilter && $occ !== $occupancyFilter) {
                    continue;
                }
                if ($search !== null) {
                    $hay = strtolower(implode(' ', [$u->name, $p->name, $u->floor_wing ?? '', $u->tenant_name ?? '']));
                    if (!str_contains($hay, $search)) {
                        continue;
                    }
                }
                $items[] = [
                    'id' => $u->id,
                    'propertyId' => $p->id,
                    'propertyName' => $p->name,
                    'propertyState' => $p->state,
                    'propertyTimezone' => $p->timezone,
                    'name' => $u->name,
                    'floorWing' => $u->floor_wing ?? '',
                    'roomType' => $roomType,
                    'bedrooms' => $u->bedrooms !== null ? (int) $u->bedrooms : null,
                    'bathrooms' => $u->bathrooms !== null ? (string) $u->bathrooms : null,
                    'baseRent' => (string) $u->base_rent,
                    'defaultDeposit' => (string) $u->default_deposit,
                    'currency' => $p->currency,
                    'state' => $u->state,
                    'version' => (int) $u->version,
                    'occupancy' => $occ,
                    'manage' => $manage,
                    'canAssignLease' => $canAssign,
                    'canMoveOut' => $canMoveOut,
                    'currentTenantName' => $u->tenant_name,
                    'activeLeaseId' => $u->active_lease_id,
                    'activeLeaseEndExclusive' => $u->active_lease_end,
                    'moveOutStarted' => (bool) $u->move_out_started,
                    'leaseExpiredOccupied' => $u->active_lease_end !== null && $u->active_lease_end <= $today,
                    'draftLeaseId' => $u->draft_lease_id,
                ];
            }
        }

        return ['items' => $items];
    }

    public function saveUnit(AuthContext $ctx, string $propertyId, ?string $unitId, array $input, ?int $expectedVersion): array
    {
        $this->rootAccount($ctx);
        $pid = strtolower($propertyId);
        $this->allow($ctx, ['properties.manage'], $pid);

        $name = trim((string) ($input['name'] ?? ''));
        $floorWing = trim((string) ($input['floorWing'] ?? ''));
        $roomType = (string) ($input['roomType'] ?? 'apartment');
        $bedrooms = array_key_exists('bedrooms', $input) && $input['bedrooms'] !== null && $input['bedrooms'] !== '' ? (int) $input['bedrooms'] : null;
        $bathrooms = array_key_exists('bathrooms', $input) && $input['bathrooms'] !== null && $input['bathrooms'] !== '' ? (string) $input['bathrooms'] : null;
        $baseRent = (string) ($input['baseRent'] ?? '');
        $defaultDeposit = (string) ($input['defaultDeposit'] ?? '0');

        if ($name === '' || !in_array($roomType, self::ROOM_TYPES, true) || !preg_match('/^(0|[1-9]\d{0,15})(\.\d{1,4})?$/', $baseRent) || !preg_match('/^(0|[1-9]\d{0,15})(\.\d{1,4})?$/', $defaultDeposit)) {
            throw ApiProblem::bad('Check room name, type, monthly rent, and security deposit.');
        }

        return DB::transaction(function () use ($ctx, $pid, $unitId, $name, $floorWing, $roomType, $bedrooms, $bathrooms, $baseRent, $defaultDeposit, $expectedVersion) {
            $prop = DB::selectOne("SELECT id, currency, state FROM properties WHERE account_id = ? AND id = ? AND state <> 'archived' LOCK IN SHARE MODE", [$ctx->accountId, $pid]);
            if (!$prop) {
                throw ApiProblem::missing();
            }

            if ($unitId === null) {
                $uid = (string) Str::uuid();
                DB::insert(
                    "INSERT INTO units(id, account_id, property_id, name, floor_wing, room_type, bedrooms, bathrooms, base_rent, default_deposit, currency, state)
                     VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')",
                    [$uid, $ctx->accountId, $pid, $name, $floorWing, $roomType, $bedrooms, $bathrooms, $baseRent, $defaultDeposit, $prop->currency]
                );
                DB::insert(
                    'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                     VALUES(?, ?, ?, ?, ?, ?, ?)',
                    [$ctx->accountId, $ctx->userId, 'unit.created', 'unit', $uid, $ctx->requestId, 'Room created']
                );
            } else {
                $uid = strtolower($unitId);
                $existing = DB::selectOne('SELECT * FROM units WHERE account_id = ? AND property_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $pid, $uid]);
                if (!$existing) {
                    throw ApiProblem::missing();
                }
                if ($expectedVersion !== null && (int) $existing->version !== $expectedVersion) {
                    throw ApiProblem::conflict('Room changed since you loaded it. Refresh and try again.');
                }
                DB::update(
                    'UPDATE units SET name = ?, floor_wing = ?, room_type = ?, bedrooms = ?, bathrooms = ?, base_rent = ?, default_deposit = ?, version = version + 1
                     WHERE account_id = ? AND id = ?',
                    [$name, $floorWing, $roomType, $bedrooms, $bathrooms, $baseRent, $defaultDeposit, $ctx->accountId, $uid]
                );
                DB::insert(
                    'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                     VALUES(?, ?, ?, ?, ?, ?, ?)',
                    [$ctx->accountId, $ctx->userId, 'unit.updated', 'unit', $uid, $ctx->requestId, 'Room updated']
                );
            }

            $u = DB::selectOne('SELECT * FROM units WHERE account_id = ? AND id = ?', [$ctx->accountId, $uid]);
            return [
                'id' => $u->id,
                'propertyId' => $u->property_id,
                'name' => $u->name,
                'floorWing' => $u->floor_wing ?? '',
                'roomType' => $u->room_type ?? 'apartment',
                'bedrooms' => $u->bedrooms !== null ? (int) $u->bedrooms : null,
                'bathrooms' => $u->bathrooms !== null ? (string) $u->bathrooms : null,
                'baseRent' => (string) $u->base_rent,
                'defaultDeposit' => (string) $u->default_deposit,
                'currency' => $prop->currency,
                'state' => $u->state,
                'version' => (int) $u->version,
                'occupancy' => 'vacant',
            ];
        });
    }

    public function deleteUnit(AuthContext $ctx, string $propertyId, string $unitId, int $expectedVersion, string $reason): array
    {
        $this->rootAccount($ctx);
        $pid = strtolower($propertyId);
        $uid = strtolower($unitId);
        $this->allow($ctx, ['properties.manage'], $pid);
        if (strlen(trim($reason)) < 3) {
            throw ApiProblem::bad('Enter a reason (at least 3 characters).');
        }

        return DB::transaction(function () use ($ctx, $pid, $uid, $expectedVersion, $reason) {
            $existing = DB::selectOne('SELECT * FROM units WHERE account_id = ? AND property_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $pid, $uid]);
            if (!$existing) {
                throw ApiProblem::missing();
            }
            if ((int) $existing->version !== $expectedVersion) {
                throw ApiProblem::conflict('Room changed since you loaded it. Refresh and try again.');
            }
            $hasLeases = DB::selectOne('SELECT 1 AS ok FROM leases WHERE account_id = ? AND unit_id = ? LIMIT 1', [$ctx->accountId, $uid]);
            if ($hasLeases) {
                throw ApiProblem::conflict('This room has lease history and cannot be deleted.');
            }
            DB::statement('SET @app_guarded_delete = 1');
            DB::delete('DELETE FROM units WHERE account_id = ? AND id = ?', [$ctx->accountId, $uid]);
            DB::statement('SET @app_guarded_delete = NULL');
            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [$ctx->accountId, $ctx->userId, 'unit.deleted', 'unit', $uid, $ctx->requestId, trim($reason)]
            );
            return ['id' => $uid, 'deleted' => true];
        });
    }

    public function ownership(AuthContext $ctx, string $propertyId): array
    {
        $this->rootAccount($ctx);
        $pid = strtolower($propertyId);
        $this->allow($ctx, self::READ_CODES, $pid);

        $arrs = DB::select(
            'SELECT id, effective_from AS effectiveFrom, effective_to AS effectiveTo, state, version
             FROM ownership_arrangements WHERE account_id = ? AND property_id = ? ORDER BY effective_from DESC, id',
            [$ctx->accountId, $pid]
        );
        $shares = DB::select(
            'SELECT s.arrangement_id, s.party_id AS partyId, s.percentage, p.legal_name AS legalName
             FROM ownership_shares s
             JOIN ownership_parties p ON p.account_id = s.account_id AND p.id = s.party_id
             WHERE s.account_id = ?',
            [$ctx->accountId]
        );
        $byArr = [];
        foreach ($shares as $s) {
            $byArr[$s->arrangement_id][] = [
                'partyId' => $s->partyId,
                'percentage' => (string) $s->percentage,
                'legalName' => $s->legalName,
            ];
        }
        return array_map(fn ($a) => [
            'id' => $a->id,
            'effectiveFrom' => $a->effectiveFrom,
            'effectiveTo' => $a->effectiveTo,
            'state' => $a->state,
            'version' => (int) $a->version,
            'shares' => $byArr[$a->id] ?? [],
        ], $arrs);
    }

    public function ownershipOptions(AuthContext $ctx, string $propertyId): array
    {
        $root = $this->rootAccount($ctx);
        $this->allow($ctx, ['ownership.activate'], strtolower($propertyId));
        $parties = DB::select(
            "SELECT id, legal_name AS legalName FROM ownership_parties WHERE account_id = ? AND state = 'active' ORDER BY legal_name ASC",
            [$ctx->accountId]
        );
        return [
            'landlordPartyId' => $root->landlord_party_id,
            'parties' => array_map(fn ($p) => ['id' => $p->id, 'legalName' => $p->legalName], $parties),
        ];
    }

    public function draftOwnership(AuthContext $ctx, string $propertyId, ?string $arrangementId, array $input, ?int $expectedVersion): array
    {
        $this->rootAccount($ctx);
        $pid = strtolower($propertyId);
        $this->allow($ctx, ['ownership.activate'], $pid);

        $from = (string) ($input['effectiveFrom'] ?? '');
        $to = isset($input['effectiveTo']) && $input['effectiveTo'] !== '' ? (string) $input['effectiveTo'] : null;
        $shares = is_array($input['shares'] ?? null) ? $input['shares'] : [];
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $from) || ($to !== null && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $to)) || count($shares) === 0) {
            throw ApiProblem::bad('Provide a valid effective date and at least one ownership share.');
        }

        $totalBasis = 0;
        $seen = [];
        foreach ($shares as $s) {
            $partyId = strtolower((string) ($s['partyId'] ?? ''));
            $pct = (float) ($s['percentage'] ?? 0);
            if (!Str::isUuid($partyId) || $pct <= 0 || isset($seen[$partyId])) {
                throw ApiProblem::bad('Each owner must be unique with a positive percentage.');
            }
            $seen[$partyId] = true;
            $totalBasis += (int) round($pct * 10000);
        }
        if ($totalBasis !== 1000000) {
            throw ApiProblem::bad('Ownership shares must total exactly 100%.');
        }

        return DB::transaction(function () use ($ctx, $pid, $arrangementId, $from, $to, $shares, $expectedVersion) {
            if ($arrangementId === null) {
                $aid = (string) Str::uuid();
                DB::insert(
                    "INSERT INTO ownership_arrangements(id, account_id, property_id, effective_from, effective_to, state)
                     VALUES(?, ?, ?, ?, ?, 'draft')",
                    [$aid, $ctx->accountId, $pid, $from, $to]
                );
            } else {
                $aid = strtolower($arrangementId);
                $existing = DB::selectOne('SELECT * FROM ownership_arrangements WHERE account_id = ? AND property_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $pid, $aid]);
                if (!$existing) {
                    throw ApiProblem::missing();
                }
                if ($existing->state !== 'draft') {
                    throw ApiProblem::conflict('Only draft ownership arrangements can be edited.');
                }
                if ($expectedVersion !== null && (int) $existing->version !== $expectedVersion) {
                    throw ApiProblem::conflict('Ownership arrangement changed since you loaded it.');
                }
                DB::update(
                    'UPDATE ownership_arrangements SET effective_from = ?, effective_to = ?, version = version + 1 WHERE account_id = ? AND id = ?',
                    [$from, $to, $ctx->accountId, $aid]
                );
                DB::delete('DELETE FROM ownership_shares WHERE account_id = ? AND arrangement_id = ?', [$ctx->accountId, $aid]);
            }

            foreach ($shares as $s) {
                DB::insert(
                    'INSERT INTO ownership_shares(id, account_id, arrangement_id, party_id, percentage) VALUES(?, ?, ?, ?, ?)',
                    [(string) Str::uuid(), $ctx->accountId, $aid, strtolower($s['partyId']), number_format((float) $s['percentage'], 4, '.', '')]
                );
            }

            return collect($this->ownership($ctx, $pid))->firstWhere('id', $aid);
        });
    }

    public function activateOwnership(AuthContext $ctx, string $propertyId, string $arrangementId, array $input, int $expectedVersion): array
    {
        $this->rootAccount($ctx);
        $pid = strtolower($propertyId);
        $aid = strtolower($arrangementId);
        $this->allow($ctx, ['ownership.activate'], $pid);
        $reason = trim((string) ($input['reason'] ?? 'Ownership arrangement activated'));

        return DB::transaction(function () use ($ctx, $pid, $aid, $expectedVersion, $reason) {
            $arr = DB::selectOne('SELECT * FROM ownership_arrangements WHERE account_id = ? AND property_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $pid, $aid]);
            if (!$arr) {
                throw ApiProblem::missing();
            }
            if ((int) $arr->version !== $expectedVersion) {
                throw ApiProblem::conflict('Ownership arrangement changed since you loaded it.');
            }
            DB::update(
                "UPDATE ownership_arrangements
                 SET state = 'active', activated_by = ?, activated_at = UTC_TIMESTAMP(6), version = version + 1
                 WHERE account_id = ? AND id = ?",
                [$ctx->userId, $ctx->accountId, $aid]
            );
            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [$ctx->accountId, $ctx->userId, 'ownership.activated', 'ownership_arrangement', $aid, $ctx->requestId, $reason]
            );
            return collect($this->ownership($ctx, $pid))->firstWhere('id', $aid);
        });
    }

    public function reservations(AuthContext $ctx, string $propertyId, string $unitId): array
    {
        $this->rootAccount($ctx);
        $pid = strtolower($propertyId);
        $uid = strtolower($unitId);
        $this->allow($ctx, self::READ_CODES, $pid);

        $rows = DB::select(
            'SELECT r.id, r.unit_id AS unitId, r.tenant_id AS tenantId, t.full_name AS tenantName,
                    r.start_on AS startOn, r.end_exclusive AS endExclusive, r.expires_at AS expiresAt,
                    r.state, r.reason, r.version
             FROM unit_reservations r
             LEFT JOIN tenants t ON t.account_id = r.account_id AND t.id = r.tenant_id
             WHERE r.account_id = ? AND r.unit_id = ?
             ORDER BY r.created_at DESC',
            [$ctx->accountId, $uid]
        );
        return array_map(fn ($r) => [
            'id' => $r->id,
            'unitId' => $r->unitId,
            'tenantId' => $r->tenantId,
            'tenantName' => $r->tenantName,
            'startOn' => $r->startOn,
            'endExclusive' => $r->endExclusive,
            'expiresAt' => Carbon::parse($r->expiresAt, 'UTC')->toISOString(),
            'state' => $r->state,
            'reason' => $r->reason,
            'version' => (int) $r->version,
        ], $rows);
    }

    public function createReservation(AuthContext $ctx, string $propertyId, string $unitId, array $input): array
    {
        $this->rootAccount($ctx);
        $pid = strtolower($propertyId);
        $uid = strtolower($unitId);
        $this->allow($ctx, ['properties.manage'], $pid);

        $startOn = (string) ($input['startOn'] ?? '');
        $endExclusive = (string) ($input['endExclusive'] ?? '');
        $expiresAt = (string) ($input['expiresAt'] ?? '');
        $reason = trim((string) ($input['reason'] ?? 'Room reserved'));
        $tenantId = isset($input['tenantId']) && Str::isUuid((string) $input['tenantId']) ? strtolower((string) $input['tenantId']) : null;

        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $startOn) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $endExclusive) || $expiresAt === '') {
            throw ApiProblem::bad('Provide valid reservation start, end, and expiry dates.');
        }

        return DB::transaction(function () use ($ctx, $pid, $uid, $tenantId, $startOn, $endExclusive, $expiresAt, $reason) {
            $unit = DB::selectOne("SELECT id FROM units WHERE account_id = ? AND property_id = ? AND id = ? AND state = 'active' FOR UPDATE", [$ctx->accountId, $pid, $uid]);
            if (!$unit) {
                throw ApiProblem::missing();
            }
            $rid = (string) Str::uuid();
            $expDt = Carbon::parse($expiresAt, 'UTC')->format('Y-m-d H:i:s.u');
            DB::insert(
                "INSERT INTO unit_reservations(id, account_id, property_id, unit_id, tenant_id, start_on, end_exclusive, expires_at, state, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)",
                [$rid, $ctx->accountId, $pid, $uid, $tenantId, $startOn, $endExclusive, $expDt, $reason]
            );
            return collect($this->reservations($ctx, $pid, $uid))->firstWhere('id', $rid);
        });
    }

    public function cancelReservation(AuthContext $ctx, string $propertyId, string $unitId, string $reservationId, int $expectedVersion, string $reason): array
    {
        $this->rootAccount($ctx);
        $pid = strtolower($propertyId);
        $uid = strtolower($unitId);
        $rid = strtolower($reservationId);
        $this->allow($ctx, ['properties.manage'], $pid);

        return DB::transaction(function () use ($ctx, $pid, $uid, $rid, $expectedVersion, $reason) {
            $row = DB::selectOne('SELECT * FROM unit_reservations WHERE account_id = ? AND unit_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $uid, $rid]);
            if (!$row) {
                throw ApiProblem::missing();
            }
            if ((int) $row->version !== $expectedVersion) {
                throw ApiProblem::conflict('Reservation changed since you loaded it.');
            }
            DB::update(
                "UPDATE unit_reservations SET state = 'cancelled', version = version + 1 WHERE account_id = ? AND id = ?",
                [$ctx->accountId, $rid]
            );
            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [$ctx->accountId, $ctx->userId, 'reservation.cancelled', 'unit_reservation', $rid, $ctx->requestId, trim($reason) !== '' ? trim($reason) : 'Reservation cancelled']
            );
            return collect($this->reservations($ctx, $pid, $uid))->firstWhere('id', $rid);
        });
    }

    public function listOwnershipParties(AuthContext $ctx): array
    {
        $this->rootAccount($ctx);
        if (!$this->isPrincipal($ctx) && !$this->can($ctx, ['ownership.read', 'ownership.manage'])) {
            throw ApiProblem::denied();
        }
        $rows = DB::select(
            'SELECT id, party_type AS partyType, legal_name AS legalName, email, phone, address, state, version
             FROM ownership_parties WHERE account_id = ? ORDER BY id LIMIT 100',
            [$ctx->accountId]
        );
        return array_map(fn ($r) => [
            'id' => $r->id,
            'partyType' => $r->partyType,
            'legalName' => $r->legalName,
            'email' => $r->email,
            'phone' => $r->phone,
            'address' => $r->address,
            'state' => $r->state,
            'version' => (int) $r->version,
        ], $rows);
    }

    public function createOwnershipParty(AuthContext $ctx, array $input): array
    {
        $this->rootAccount($ctx);
        if (!$this->isPrincipal($ctx) && !$this->can($ctx, ['ownership.manage'])) {
            throw ApiProblem::denied();
        }
        $partyType = (string) ($input['partyType'] ?? 'person');
        $legalName = trim((string) ($input['legalName'] ?? ''));
        if (!in_array($partyType, ['person', 'organization'], true) || $legalName === '') {
            throw ApiProblem::bad('Select person or organization and provide a legal name.');
        }
        $id = (string) Str::uuid();
        DB::insert(
            "INSERT INTO ownership_parties(id, account_id, party_type, legal_name, email, phone, address, state)
             VALUES(?, ?, ?, ?, ?, ?, ?, 'active')",
            [$id, $ctx->accountId, $partyType, $legalName, $input['email'] ?? null, $input['phone'] ?? null, $input['address'] ?? null]
        );
        return [
            'id' => $id,
            'partyType' => $partyType,
            'legalName' => $legalName,
            'email' => $input['email'] ?? null,
            'phone' => $input['phone'] ?? null,
            'address' => $input['address'] ?? null,
            'state' => 'active',
            'version' => 1,
        ];
    }
}
