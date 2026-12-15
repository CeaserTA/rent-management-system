<?php

namespace App\Services;

use App\Support\ApiProblem;
use App\Support\AuthContext;
use App\Support\CryptoHelper;
use App\Support\NdaruPermissions;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class NdaruUsersService
{
    public function requireSuperAdmin(AuthContext $ctx): void
    {
        if (!$ctx->accountId || !$ctx->contextId || $ctx->contextType !== 'membership') {
            throw ApiProblem::denied();
        }
        $row = DB::selectOne(
            "SELECT m.role_code, m.is_super_admin, a.principal_user_id
             FROM memberships m
             JOIN landlord_accounts a ON a.id = m.account_id
             WHERE m.account_id = ? AND m.id = ? AND m.user_id = ? AND m.state = 'active' AND a.state = 'active'",
            [$ctx->accountId, $ctx->contextId, $ctx->userId]
        );
        if (!$row) {
            throw ApiProblem::denied();
        }
        $isSuper = (bool) $row->is_super_admin || ($row->role_code === 'landlord' && strtolower($row->principal_user_id) === $ctx->userId);
        if (!$isSuper) {
            throw ApiProblem::denied();
        }
    }

    public function myBuildingScope(AuthContext $ctx): ?array
    {
        if (!$ctx->accountId || !$ctx->contextId || $ctx->contextType !== 'membership') {
            return null;
        }
        $member = DB::selectOne(
            "SELECT m.id, m.role_code, m.is_super_admin, m.default_property_id, a.principal_user_id
             FROM memberships m
             JOIN landlord_accounts a ON a.id = m.account_id
             WHERE m.account_id = ? AND m.id = ? AND m.user_id = ? AND m.state = 'active'",
            [$ctx->accountId, $ctx->contextId, $ctx->userId]
        );
        if (!$member) {
            return null;
        }
        $isSuper = (bool) $member->is_super_admin || ($member->role_code === 'landlord' && strtolower($member->principal_user_id) === $ctx->userId);
        $rows = DB::select(
            "SELECT ba.property_id, p.name AS property_name, ba.building_role, ba.is_primary
             FROM membership_building_assignments ba
             JOIN properties p ON p.account_id = ba.account_id AND p.id = ba.property_id
             WHERE ba.account_id = ? AND ba.membership_id = ? AND p.state <> 'archived'
             ORDER BY ba.is_primary DESC, p.name ASC",
            [$ctx->accountId, $ctx->contextId]
        );

        $assignments = array_map(fn ($r) => [
            'propertyId' => $r->property_id,
            'propertyName' => $r->property_name,
            'buildingRole' => $r->building_role,
            'isPrimary' => (bool) $r->is_primary,
            'permissions' => NdaruPermissions::BUILDING_ROLE_PERMISSIONS[$r->building_role] ?? [],
        ], $rows);

        $primary = collect($assignments)->first(fn ($a) => $a['isPrimary']);

        return [
            'isSuperAdmin' => $isSuper,
            'defaultPropertyId' => $member->default_property_id,
            'primaryPropertyId' => $primary['propertyId'] ?? $member->default_property_id,
            'assignments' => $assignments,
        ];
    }

    public function listUsers(AuthContext $ctx): array
    {
        $this->requireSuperAdmin($ctx);
        $accountId = $ctx->accountId;

        $members = DB::select(
            "SELECT m.id, m.user_id AS userId, u.normalized_login AS email, u.display_name AS displayName,
                    m.role_code AS roleCode, m.is_super_admin AS isSuperAdmin,
                    m.default_property_id AS defaultPropertyId, m.state, m.grant_version AS version,
                    (a.principal_user_id = m.user_id AND m.role_code = 'landlord') AS isPrincipal
             FROM memberships m
             JOIN users u ON u.id = m.user_id
             JOIN landlord_accounts a ON a.id = m.account_id
             WHERE m.account_id = ? AND m.role_code <> 'coowner'
             ORDER BY m.state ASC, u.display_name ASC",
            [$accountId]
        );

        $assignments = DB::select(
            "SELECT ba.membership_id, ba.property_id, p.name AS property_name, ba.building_role, ba.is_primary
             FROM membership_building_assignments ba
             JOIN properties p ON p.account_id = ba.account_id AND p.id = ba.property_id
             WHERE ba.account_id = ?
             ORDER BY ba.is_primary DESC, p.name ASC",
            [$accountId]
        );

        $invitations = DB::select(
            "SELECT i.id, i.membership_id, i.state, i.expires_at, i.version, i.created_at,
                    COALESCE(d.state, 'queued') AS delivery_state
             FROM account_invitations i
             LEFT JOIN invitation_deliveries d ON d.account_id = i.account_id AND d.invitation_id = i.id
             WHERE i.account_id = ?
             ORDER BY i.created_at DESC",
            [$accountId]
        );

        $buildings = DB::select(
            "SELECT id, name, state FROM properties WHERE account_id = ? AND state <> 'archived' ORDER BY name ASC",
            [$accountId]
        );

        $assignByMember = [];
        foreach ($assignments as $a) {
            $assignByMember[$a->membership_id][] = [
                'propertyId' => $a->property_id,
                'propertyName' => $a->property_name,
                'buildingRole' => $a->building_role,
                'isPrimary' => (bool) $a->is_primary,
            ];
        }

        $latestInvByMember = [];
        foreach ($invitations as $inv) {
            if (!isset($latestInvByMember[$inv->membership_id])) {
                $latestInvByMember[$inv->membership_id] = [
                    'id' => $inv->id,
                    'state' => $inv->state,
                    'deliveryState' => $inv->delivery_state,
                    'expiresAt' => Carbon::parse($inv->expires_at, 'UTC')->toISOString(),
                    'version' => (int) $inv->version,
                    'createdAt' => Carbon::parse($inv->created_at, 'UTC')->toISOString(),
                ];
            }
        }

        return [
            'users' => array_map(fn ($m) => [
                'id' => $m->id,
                'userId' => $m->userId,
                'email' => $m->email,
                'displayName' => $m->displayName,
                'roleCode' => $m->roleCode,
                'isSuperAdmin' => (bool) $m->isSuperAdmin || (bool) $m->isPrincipal,
                'isPrincipal' => (bool) $m->isPrincipal,
                'defaultPropertyId' => $m->defaultPropertyId,
                'state' => $m->state,
                'version' => (int) $m->version,
                'assignments' => $assignByMember[$m->id] ?? [],
                'latestInvitation' => $latestInvByMember[$m->id] ?? null,
            ], $members),
            'buildings' => array_map(fn ($b) => [
                'id' => $b->id,
                'name' => $b->name,
                'state' => $b->state,
            ], $buildings),
        ];
    }

    private function validateAssignments(bool $isSuperAdmin, array $assignments, string $accountId, ?string $defaultPropertyId): void
    {
        $seen = [];
        $propIds = [];
        foreach ($assignments as $a) {
            $pid = strtolower((string) ($a['propertyId'] ?? ''));
            $role = (string) ($a['buildingRole'] ?? '');
            if (!Str::isUuid($pid) || !in_array($role, NdaruPermissions::BUILDING_ROLES, true)) {
                throw ApiProblem::bad('Each building assignment requires a valid building and role (manager, staff, or accountant).');
            }
            if (isset($seen[$pid])) {
                throw ApiProblem::bad('Each building can only be assigned once per user.');
            }
            $seen[$pid] = true;
            $propIds[] = $pid;
        }
        if ($defaultPropertyId) {
            if (!Str::isUuid($defaultPropertyId)) {
                throw ApiProblem::bad('Invalid default building.');
            }
            $propIds[] = strtolower($defaultPropertyId);
        }
        if (!$isSuperAdmin) {
            if (count($assignments) === 0) {
                throw ApiProblem::bad('Assign at least one building for Manager, Staff, or Accountant users.');
            }
            $primaries = array_filter($assignments, fn ($a) => !empty($a['isPrimary']));
            if (count($primaries) !== 1) {
                throw ApiProblem::bad('Select exactly one primary building.');
            }
        }
        $uniqueProps = array_values(array_unique($propIds));
        if (count($uniqueProps) > 0) {
            $placeholders = implode(',', array_fill(0, count($uniqueProps), '?'));
            $found = DB::select(
                "SELECT id FROM properties WHERE account_id = ? AND state <> 'archived' AND id IN ($placeholders)",
                array_merge([$accountId], $uniqueProps)
            );
            if (count($found) !== count($uniqueProps)) {
                throw ApiProblem::bad('One or more selected buildings do not exist or are archived.');
            }
        }
    }

    private function syncGrantsAndAssignments(string $accountId, string $membershipId, bool $isSuperAdmin, array $assignments): void
    {
        DB::delete('DELETE FROM membership_building_assignments WHERE account_id = ? AND membership_id = ?', [$accountId, $membershipId]);
        DB::delete('DELETE FROM membership_grants WHERE account_id = ? AND membership_id = ?', [$accountId, $membershipId]);

        if ($isSuperAdmin) {
            foreach (NdaruPermissions::SUPER_ADMIN_PERMISSIONS as $perm) {
                DB::insert(
                    'INSERT INTO membership_grants(id, account_id, membership_id, permission_code, resource_id) VALUES(?, ?, ?, ?, NULL)',
                    [(string) Str::uuid(), $accountId, $membershipId, $perm]
                );
            }
            return;
        }

        foreach ($assignments as $a) {
            $pid = strtolower($a['propertyId']);
            $role = $a['buildingRole'];
            $isPrimary = !empty($a['isPrimary']) ? 1 : 0;
            DB::insert(
                'INSERT INTO membership_building_assignments(id, account_id, membership_id, property_id, building_role, is_primary)
                 VALUES(?, ?, ?, ?, ?, ?)',
                [(string) Str::uuid(), $accountId, $membershipId, $pid, $role, $isPrimary]
            );
            foreach (NdaruPermissions::BUILDING_ROLE_PERMISSIONS[$role] as $perm) {
                DB::insert(
                    'INSERT INTO membership_grants(id, account_id, membership_id, permission_code, resource_id) VALUES(?, ?, ?, ?, ?)',
                    [(string) Str::uuid(), $accountId, $membershipId, $perm, $pid]
                );
            }
        }
    }

    public function createUser(AuthContext $ctx, array $input): array
    {
        $this->requireSuperAdmin($ctx);
        $accountId = $ctx->accountId;

        $displayName = trim((string) ($input['displayName'] ?? ''));
        $email = strtolower(trim((string) ($input['email'] ?? '')));
        $isSuperAdmin = !empty($input['isSuperAdmin']);
        $assignments = is_array($input['assignments'] ?? null) ? $input['assignments'] : [];
        $defaultPropertyId = isset($input['defaultPropertyId']) && $input['defaultPropertyId'] !== '' ? strtolower((string) $input['defaultPropertyId']) : null;
        $reason = trim((string) ($input['reason'] ?? 'Ndaru Rentals user invited'));

        if ($displayName === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw ApiProblem::bad('Enter a valid full name and email address.');
        }

        $this->validateAssignments($isSuperAdmin, $assignments, $accountId, $defaultPropertyId);
        $primary = collect($assignments)->first(fn ($a) => !empty($a['isPrimary']));
        $defaultProp = $isSuperAdmin ? $defaultPropertyId : ($primary['propertyId'] ?? null);
        $roleCode = (!$isSuperAdmin && ($primary['buildingRole'] ?? '') === 'accountant') ? 'accountant' : 'assistant';

        return DB::transaction(function () use ($ctx, $accountId, $displayName, $email, $isSuperAdmin, $assignments, $defaultProp, $roleCode, $reason) {
            $user = DB::selectOne('SELECT id, display_name FROM users WHERE normalized_login = ? FOR UPDATE', [$email]);
            if (!$user) {
                $userId = (string) Str::uuid();
                $placeholder = CryptoHelper::passwordHash(CryptoHelper::opaque());
                DB::insert(
                    "INSERT INTO users(id, normalized_login, password_hash, display_name, credential_state, status, auth_version)
                     VALUES(?, ?, ?, ?, 'invited', 'active', 1)",
                    [$userId, $email, $placeholder, $displayName]
                );
            } else {
                $userId = $user->id;
            }

            $existing = DB::selectOne(
                'SELECT id, state FROM memberships WHERE account_id = ? AND user_id = ? FOR UPDATE',
                [$accountId, $userId]
            );
            if ($existing && $existing->state === 'active') {
                throw ApiProblem::conflict('This user already has an active Ndaru Rentals membership. Edit their access instead.');
            }

            if ($existing) {
                $membershipId = $existing->id;
                DB::update(
                    "UPDATE memberships SET role_code = ?, is_super_admin = ?, default_property_id = ?, state = 'invited', grant_version = grant_version + 1
                     WHERE account_id = ? AND id = ?",
                    [$roleCode, $isSuperAdmin ? 1 : 0, $defaultProp, $accountId, $membershipId]
                );
            } else {
                $membershipId = (string) Str::uuid();
                DB::insert(
                    "INSERT INTO memberships(id, account_id, user_id, role_code, is_super_admin, default_property_id, state, grant_version)
                     VALUES(?, ?, ?, ?, ?, ?, 'invited', 1)",
                    [$membershipId, $accountId, $userId, $roleCode, $isSuperAdmin ? 1 : 0, $defaultProp]
                );
            }

            $this->syncGrantsAndAssignments($accountId, $membershipId, $isSuperAdmin, $assignments);

            DB::update(
                "UPDATE account_invitations SET state = 'revoked', revoked_at = UTC_TIMESTAMP(6), version = version + 1
                 WHERE account_id = ? AND membership_id = ? AND state = 'pending'",
                [$accountId, $membershipId]
            );

            $invitationId = (string) Str::uuid();
            $rawToken = CryptoHelper::opaque();
            $expiresAt = Carbon::now('UTC')->addHours((int) config('ndaru.invitation_ttl_hours', 48));
            $grantSummary = $isSuperAdmin
                ? array_map(fn ($p) => ['permission' => $p, 'resourceId' => null], NdaruPermissions::SUPER_ADMIN_PERMISSIONS)
                : collect($assignments)->flatMap(fn ($a) => array_map(
                    fn ($p) => ['permission' => $p, 'resourceId' => strtolower($a['propertyId'])],
                    NdaruPermissions::BUILDING_ROLE_PERMISSIONS[$a['buildingRole']]
                ))->values()->all();

            DB::insert(
                'INSERT INTO account_invitations(id, account_id, membership_id, to_user_id, role_code, email_ciphertext, recipient_lookup, token_hash, grants, expires_at, invited_by)
                 VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [
                    $invitationId,
                    $accountId,
                    $membershipId,
                    $userId,
                    $roleCode,
                    CryptoHelper::encrypt($email),
                    CryptoHelper::tokenHash('recipient:' . $email),
                    CryptoHelper::tokenHash('invitation:' . $rawToken),
                    json_encode($grantSummary, JSON_THROW_ON_ERROR),
                    $expiresAt->format('Y-m-d H:i:s.u'),
                    $ctx->userId,
                ]
            );

            $setupUrl = rtrim((string) config('ndaru.web_origin'), '/') . '/invitation#token=' . $rawToken;
            DB::insert(
                'INSERT INTO invitation_deliveries(account_id, invitation_id, encrypted_payload, transport_code)
                 VALUES(?, ?, ?, ?)',
                [
                    $accountId,
                    $invitationId,
                    CryptoHelper::encrypt(json_encode(['email' => $email, 'token' => $rawToken, 'setupUrl' => $setupUrl], JSON_THROW_ON_ERROR)),
                    (string) config('ndaru.invitation_transport', 'dev-spool'),
                ]
            );

            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason, safe_change)
                 VALUES(?, ?, ?, ?, ?, ?, ?, ?)',
                [
                    $accountId,
                    $ctx->userId,
                    'ndaru.user.invited',
                    'membership',
                    $membershipId,
                    $ctx->requestId,
                    $reason,
                    json_encode(['isSuperAdmin' => $isSuperAdmin, 'assignmentCount' => count($assignments)], JSON_THROW_ON_ERROR),
                ]
            );

            $data = [
                'id' => $membershipId,
                'invitationId' => $invitationId,
                'email' => $email,
                'displayName' => $displayName,
                'isSuperAdmin' => $isSuperAdmin,
                'defaultPropertyId' => $defaultProp,
                'assignments' => $assignments,
                'state' => 'invited',
                'deliveryState' => 'queued',
            ];
            if (config('ndaru.invitation_transport') === 'dev-spool') {
                $data['setupUrl'] = $setupUrl;
                $data['testToken'] = $rawToken;
            }
            return $data;
        });
    }

    public function updateUserAccess(AuthContext $ctx, string $membershipId, array $input, int $expectedVersion): array
    {
        $this->requireSuperAdmin($ctx);
        $accountId = $ctx->accountId;

        $isSuperAdmin = !empty($input['isSuperAdmin']);
        $assignments = is_array($input['assignments'] ?? null) ? $input['assignments'] : [];
        $defaultPropertyId = isset($input['defaultPropertyId']) && $input['defaultPropertyId'] !== '' ? strtolower((string) $input['defaultPropertyId']) : null;
        $reason = trim((string) ($input['reason'] ?? ''));
        $confirmed = ($input['confirmed'] ?? false) === true;

        if (strlen($reason) < 3 || !$confirmed) {
            throw ApiProblem::bad('Reason (min 3 characters) and explicit confirmation are required.');
        }

        $this->validateAssignments($isSuperAdmin, $assignments, $accountId, $defaultPropertyId);

        return DB::transaction(function () use ($ctx, $accountId, $membershipId, $isSuperAdmin, $assignments, $defaultPropertyId, $reason, $expectedVersion) {
            $member = DB::selectOne(
                "SELECT m.id, m.user_id, m.role_code, m.is_super_admin, m.state, m.grant_version,
                        (a.principal_user_id = m.user_id AND m.role_code = 'landlord') AS is_principal
                 FROM memberships m
                 JOIN landlord_accounts a ON a.id = m.account_id
                 WHERE m.account_id = ? AND m.id = ? FOR UPDATE",
                [$accountId, $membershipId]
            );
            if (!$member) {
                throw ApiProblem::missing();
            }
            if ($member->state === 'revoked') {
                throw ApiProblem::conflict('Revoked users must be re-invited before editing access.');
            }
            if ((int) $member->grant_version !== $expectedVersion) {
                throw ApiProblem::conflict('User access changed since you loaded it. Refresh and try again.');
            }

            $wasSuper = (bool) $member->is_super_admin || (bool) $member->is_principal;
            if ($wasSuper && !$isSuperAdmin) {
                $others = DB::selectOne(
                    "SELECT COUNT(*) AS n
                     FROM memberships m
                     JOIN landlord_accounts a ON a.id = m.account_id
                     WHERE m.account_id = ? AND m.id <> ? AND m.state = 'active'
                       AND (m.is_super_admin = TRUE OR (m.role_code = 'landlord' AND a.principal_user_id = m.user_id))",
                    [$accountId, $membershipId]
                );
                if (((int) ($others->n ?? 0)) < 1) {
                    throw ApiProblem::conflict('Cannot demote the last active Super Admin.');
                }
                if ((bool) $member->is_principal) {
                    throw ApiProblem::conflict('Cannot demote the bound organization principal without transferring principal ownership first.');
                }
            }

            $primary = collect($assignments)->first(fn ($a) => !empty($a['isPrimary']));
            $defaultProp = $isSuperAdmin ? $defaultPropertyId : ($primary['propertyId'] ?? null);
            $nextRoleCode = $member->role_code === 'landlord'
                ? 'landlord'
                : ((!$isSuperAdmin && ($primary['buildingRole'] ?? '') === 'accountant') ? 'accountant' : 'assistant');

            DB::update(
                'UPDATE memberships SET role_code = ?, is_super_admin = ?, default_property_id = ?, grant_version = grant_version + 1
                 WHERE account_id = ? AND id = ?',
                [$nextRoleCode, $isSuperAdmin ? 1 : 0, $defaultProp, $accountId, $membershipId]
            );

            $this->syncGrantsAndAssignments($accountId, $membershipId, $isSuperAdmin, $assignments);

            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason, safe_change)
                 VALUES(?, ?, ?, ?, ?, ?, ?, ?)',
                [
                    $accountId,
                    $ctx->userId,
                    'ndaru.user.access_updated',
                    'membership',
                    $membershipId,
                    $ctx->requestId,
                    $reason,
                    json_encode(['isSuperAdmin' => $isSuperAdmin, 'assignmentCount' => count($assignments)], JSON_THROW_ON_ERROR),
                ]
            );

            return [
                'id' => $membershipId,
                'version' => $expectedVersion + 1,
                'isSuperAdmin' => $isSuperAdmin,
                'defaultPropertyId' => $defaultProp,
                'assignments' => $assignments,
            ];
        });
    }

    public function deactivateUser(AuthContext $ctx, string $membershipId, array $input, int $expectedVersion): array
    {
        $this->requireSuperAdmin($ctx);
        $accountId = $ctx->accountId;

        $reason = trim((string) ($input['reason'] ?? ''));
        $confirmed = ($input['confirmed'] ?? false) === true;
        if (strlen($reason) < 3 || !$confirmed) {
            throw ApiProblem::bad('Reason (min 3 characters) and explicit confirmation are required.');
        }

        return DB::transaction(function () use ($ctx, $accountId, $membershipId, $reason, $expectedVersion) {
            $member = DB::selectOne(
                "SELECT m.id, m.user_id, m.role_code, m.is_super_admin, m.state, m.grant_version,
                        (a.principal_user_id = m.user_id AND m.role_code = 'landlord') AS is_principal
                 FROM memberships m
                 JOIN landlord_accounts a ON a.id = m.account_id
                 WHERE m.account_id = ? AND m.id = ? FOR UPDATE",
                [$accountId, $membershipId]
            );
            if (!$member) {
                throw ApiProblem::missing();
            }
            if ((int) $member->grant_version !== $expectedVersion) {
                throw ApiProblem::conflict('User access changed since you loaded it. Refresh and try again.');
            }
            if ($member->state === 'revoked') {
                return ['id' => $membershipId, 'state' => 'revoked', 'version' => $expectedVersion];
            }

            $wasSuper = (bool) $member->is_super_admin || (bool) $member->is_principal;
            if ($wasSuper) {
                $others = DB::selectOne(
                    "SELECT COUNT(*) AS n
                     FROM memberships m
                     JOIN landlord_accounts a ON a.id = m.account_id
                     WHERE m.account_id = ? AND m.id <> ? AND m.state = 'active'
                       AND (m.is_super_admin = TRUE OR (m.role_code = 'landlord' AND a.principal_user_id = m.user_id))",
                    [$accountId, $membershipId]
                );
                if (((int) ($others->n ?? 0)) < 1) {
                    throw ApiProblem::conflict('Cannot deactivate the last active Super Admin.');
                }
            }

            DB::update(
                "UPDATE memberships SET state = 'revoked', is_super_admin = FALSE, grant_version = grant_version + 1
                 WHERE account_id = ? AND id = ?",
                [$accountId, $membershipId]
            );
            DB::delete('DELETE FROM membership_building_assignments WHERE account_id = ? AND membership_id = ?', [$accountId, $membershipId]);
            DB::delete('DELETE FROM membership_grants WHERE account_id = ? AND membership_id = ?', [$accountId, $membershipId]);
            DB::update(
                "UPDATE account_invitations SET state = 'revoked', revoked_at = UTC_TIMESTAMP(6), version = version + 1
                 WHERE account_id = ? AND membership_id = ? AND state = 'pending'",
                [$accountId, $membershipId]
            );
            DB::update(
                "UPDATE session_families SET revoked_at = COALESCE(revoked_at, UTC_TIMESTAMP(6)), revoke_reason = 'membership_revoked'
                 WHERE user_id = ? AND revoked_at IS NULL",
                [$member->user_id]
            );

            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [$accountId, $ctx->userId, 'ndaru.user.deactivated', 'membership', $membershipId, $ctx->requestId, $reason]
            );

            return [
                'id' => $membershipId,
                'state' => 'revoked',
                'version' => $expectedVersion + 1,
            ];
        });
    }

    public function inspectInvitation(string $rawToken): array
    {
        $hash = CryptoHelper::tokenHash('invitation:' . $rawToken);
        $inv = DB::selectOne(
            "SELECT i.id, i.account_id, i.role_code, i.state, i.expires_at, a.name AS account_name,
                    u.display_name, u.credential_state
             FROM account_invitations i
             JOIN landlord_accounts a ON a.id = i.account_id
             JOIN users u ON u.id = i.to_user_id
             WHERE i.token_hash = ?",
            [$hash]
        );
        if (!$inv || $inv->state !== 'pending' || Carbon::parse($inv->expires_at, 'UTC')->isPast()) {
            throw ApiProblem::invalidInvitation();
        }
        return [
            'accountName' => $inv->account_name,
            'role' => $inv->role_code,
            'displayName' => $inv->display_name,
            'requiresPassword' => $inv->credential_state !== 'ready',
            'expiresAt' => Carbon::parse($inv->expires_at, 'UTC')->toISOString(),
        ];
    }

    public function acceptInvitation(string $rawToken, ?string $password, ?AuthContext $ctx, string $requestId): array
    {
        $hash = CryptoHelper::tokenHash('invitation:' . $rawToken);
        $pwHash = $password !== null && $password !== '' ? CryptoHelper::passwordHash($password) : null;

        return DB::transaction(function () use ($hash, $pwHash, $ctx, $requestId) {
            $inv = DB::selectOne('SELECT * FROM account_invitations WHERE token_hash = ? FOR UPDATE', [$hash]);
            if (!$inv || $inv->state !== 'pending' || Carbon::parse($inv->expires_at, 'UTC')->isPast()) {
                throw ApiProblem::invalidInvitation();
            }
            $user = DB::selectOne('SELECT * FROM users WHERE id = ? FOR UPDATE', [$inv->to_user_id]);
            if (!$user || $user->status !== 'active') {
                throw ApiProblem::denied();
            }
            if ($user->credential_state === 'ready') {
                if (!$ctx || strtolower($ctx->userId) !== strtolower($user->id)) {
                    throw ApiProblem::unauthorized();
                }
                if ($pwHash !== null) {
                    throw ApiProblem::bad('Use your existing password; this invitation cannot reset it.');
                }
            } else {
                if ($ctx && strtolower($ctx->userId) !== strtolower($user->id)) {
                    throw ApiProblem::denied();
                }
                if ($pwHash === null) {
                    throw ApiProblem::bad('Choose a password for your new account.');
                }
                DB::update(
                    "UPDATE users SET password_hash = ?, credential_state = 'ready', auth_version = auth_version + 1 WHERE id = ?",
                    [$pwHash, $user->id]
                );
            }

            $member = DB::selectOne(
                "SELECT * FROM memberships WHERE account_id = ? AND id = ? AND user_id = ? AND state = 'invited' FOR UPDATE",
                [$inv->account_id, $inv->membership_id, $user->id]
            );
            if (!$member) {
                throw ApiProblem::conflict('The invitation has been superseded.');
            }

            DB::update(
                "UPDATE memberships SET state = 'active', grant_version = grant_version + 1 WHERE account_id = ? AND id = ?",
                [$inv->account_id, $member->id]
            );
            DB::update(
                "UPDATE account_invitations SET state = 'accepted', accepted_at = UTC_TIMESTAMP(6), version = version + 1 WHERE account_id = ? AND id = ?",
                [$inv->account_id, $inv->id]
            );
            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, safe_change)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [$inv->account_id, $user->id, 'membership.invitation_accepted', 'membership', $member->id, $requestId, json_encode(['role' => $inv->role_code])]
            );
            DB::insert(
                'INSERT INTO identity_audit_events(actor_user_id, action_code, request_id) VALUES(?, ?, ?)',
                [$user->id, 'membership.invitation_accepted', $requestId]
            );

            return [
                'accountId' => $inv->account_id,
                'role' => $inv->role_code,
                'message' => 'Invitation accepted. Sign in to open your account.',
            ];
        });
    }
}
