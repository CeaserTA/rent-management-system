<?php

namespace App\Services;

use App\Support\ApiProblem;
use App\Support\AuthContext;
use App\Support\CryptoHelper;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class AuthService
{
    public function login(string $email, string $password, string $requestId): array
    {
        $normalized = strtolower(trim($email));
        $user = DB::selectOne(
            'SELECT id, normalized_login, password_hash, display_name, credential_state, status, auth_version
             FROM users WHERE normalized_login = ?',
            [$normalized]
        );

        $valid = $user && CryptoHelper::verifyPassword($password, $user->password_hash);
        if (!$user || !$valid || $user->status !== 'active' || $user->credential_state !== 'ready') {
            throw ApiProblem::unauthorized('Invalid email or password.');
        }

        $familyId = (string) Str::uuid();
        $rawRefresh = CryptoHelper::opaque();
        $refreshDays = (int) config('ndaru.refresh_ttl_days', 7);
        $expiresAt = Carbon::now('UTC')->addDays($refreshDays);

        DB::transaction(function () use ($user, $familyId, $rawRefresh, $expiresAt, $requestId): void {
            $locked = DB::selectOne(
                'SELECT password_hash, status FROM users WHERE id = ? FOR UPDATE',
                [$user->id]
            );
            if (!$locked || $locked->password_hash !== $user->password_hash || $locked->status !== 'active') {
                throw ApiProblem::unauthorized();
            }
            DB::insert(
                'INSERT INTO session_families(id, user_id, expires_at) VALUES(?, ?, ?)',
                [$familyId, $user->id, $expiresAt->format('Y-m-d H:i:s.u')]
            );
            DB::insert(
                'INSERT INTO refresh_sessions(id, family_id, token_hash, expires_at) VALUES(?, ?, ?, ?)',
                [(string) Str::uuid(), $familyId, CryptoHelper::tokenHash($rawRefresh), $expiresAt->format('Y-m-d H:i:s.u')]
            );
            DB::insert(
                'INSERT INTO identity_audit_events(actor_user_id, action_code, session_id, request_id) VALUES(?, ?, ?, ?)',
                [$user->id, 'auth.login', $familyId, $requestId]
            );
        });

        $accessToken = CryptoHelper::issueAccessToken([
            'sub' => $user->id,
            'sid' => $familyId,
            'uv' => (int) $user->auth_version,
        ]);

        return [
            'raw' => $rawRefresh,
            'expires' => $expiresAt,
            'data' => [
                'accessToken' => $accessToken,
                'expiresIn' => (int) config('ndaru.access_ttl_seconds', 600),
                'user' => [
                    'id' => $user->id,
                    'displayName' => $user->display_name,
                    'email' => $user->normalized_login,
                ],
                'contexts' => $this->contexts($user->id),
                'activeContext' => null,
            ],
        ];
    }

    public function authenticate(string $rawToken, string $requestId): AuthContext
    {
        $claims = CryptoHelper::verifyAccessToken($rawToken);
        $user = DB::selectOne(
            'SELECT id, status, credential_state, auth_version FROM users WHERE id = ?',
            [$claims['sub']]
        );
        $family = DB::selectOne(
            'SELECT id, user_id, expires_at, revoked_at FROM session_families WHERE id = ?',
            [$claims['sid']]
        );

        if (
            !$user ||
            $user->status !== 'active' ||
            $user->credential_state !== 'ready' ||
            (int) $user->auth_version !== (int) $claims['uv'] ||
            !$family ||
            strtolower($family->user_id) !== strtolower($user->id) ||
            $family->revoked_at !== null ||
            Carbon::parse($family->expires_at, 'UTC')->isPast()
        ) {
            throw ApiProblem::unauthorized();
        }

        $accountId = null;
        $contextId = null;
        $contextType = null;
        $role = null;
        $grantVersion = null;
        $isSuperAdmin = false;

        if (!empty($claims['accountId'])) {
            $current = $this->currentContext(
                $user->id,
                (string) $claims['accountId'],
                (string) ($claims['contextType'] ?? ''),
                (string) ($claims['contextId'] ?? '')
            );
            if (
                !$current ||
                (int) $current->grant_version !== (int) ($claims['gv'] ?? -1) ||
                $current->role !== ($claims['role'] ?? null)
            ) {
                throw ApiProblem::unauthorized();
            }
            $accountId = strtolower((string) $claims['accountId']);
            $contextId = strtolower((string) $claims['contextId']);
            $contextType = (string) $claims['contextType'];
            $role = (string) $current->role;
            $grantVersion = (int) $current->grant_version;
            $isSuperAdmin = (bool) $current->is_super_admin;
        }

        return new AuthContext(
            userId: strtolower($user->id),
            familyId: strtolower($family->id),
            authVersion: (int) $user->auth_version,
            requestId: $requestId,
            accountId: $accountId,
            contextId: $contextId,
            contextType: $contextType,
            role: $role,
            grantVersion: $grantVersion,
            isSuperAdmin: $isSuperAdmin,
        );
    }

    public function contexts(string $userId): array
    {
        $orgId = config('ndaru.organization_id');
        $rows = DB::select(
            "SELECT a.id AS accountId, a.name AS accountName, m.id AS contextId,
                    'membership' AS contextType, m.role_code AS role, NULL AS tenantId,
                    (COALESCE(m.is_super_admin, FALSE) OR (m.role_code = 'landlord' AND a.principal_user_id = m.user_id)) AS isSuperAdmin
             FROM memberships m
             JOIN landlord_accounts a ON a.id = m.account_id
             WHERE m.user_id = ? AND m.state = 'active' AND a.state = 'active' AND (? IS NULL OR a.id = ?)
             UNION ALL
             SELECT a.id, a.name, t.id, 'tenant', 'tenant', t.tenant_id, FALSE
             FROM tenant_links t
             JOIN landlord_accounts a ON a.id = t.account_id
             WHERE t.user_id = ? AND t.state = 'active' AND a.state = 'active' AND (? IS NULL OR a.id = ?)
             ORDER BY accountName, role",
            [$userId, $orgId, $orgId, $userId, $orgId, $orgId]
        );

        return array_map(fn ($r) => [
            'accountId' => $r->accountId,
            'accountName' => $r->accountName,
            'contextId' => $r->contextId,
            'contextType' => $r->contextType,
            'role' => $r->role,
            'tenantId' => $r->tenantId,
            'isSuperAdmin' => (bool) $r->isSuperAdmin,
        ], $rows);
    }

    public function currentContext(string $userId, string $accountId, string $type, string $contextId): ?object
    {
        $orgId = config('ndaru.organization_id');
        if ($orgId && strtolower($accountId) !== $orgId) {
            return null;
        }
        if ($type === 'membership') {
            return DB::selectOne(
                "SELECT m.role_code AS role, m.grant_version,
                        (COALESCE(m.is_super_admin, FALSE) OR (m.role_code = 'landlord' AND a.principal_user_id = m.user_id)) AS is_super_admin
                 FROM memberships m
                 JOIN landlord_accounts a ON a.id = m.account_id
                 WHERE m.account_id = ? AND m.id = ? AND m.user_id = ? AND m.state = 'active' AND a.state = 'active'",
                [$accountId, $contextId, $userId]
            );
        }
        if ($type === 'tenant') {
            return DB::selectOne(
                "SELECT 'tenant' AS role, t.grant_version, FALSE AS is_super_admin
                 FROM tenant_links t
                 JOIN landlord_accounts a ON a.id = t.account_id
                 WHERE t.account_id = ? AND t.id = ? AND t.user_id = ? AND t.state = 'active' AND a.state = 'active'",
                [$accountId, $contextId, $userId]
            );
        }
        return null;
    }

    public function selectContext(AuthContext $ctx, string $accountId, string $contextType, string $contextId): array
    {
        $accountId = strtolower($accountId);
        $contextId = strtolower($contextId);
        $current = $this->currentContext($ctx->userId, $accountId, $contextType, $contextId);
        if (!$current) {
            throw ApiProblem::missing();
        }

        $token = CryptoHelper::issueAccessToken([
            'sub' => $ctx->userId,
            'sid' => $ctx->familyId,
            'uv' => $ctx->authVersion,
            'accountId' => $accountId,
            'contextId' => $contextId,
            'contextType' => $contextType,
            'role' => $current->role,
            'gv' => (int) $current->grant_version,
        ]);

        DB::insert(
            'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id)
             VALUES(?, ?, ?, ?, ?, ?)',
            [$accountId, $ctx->userId, 'auth.account_selected', 'membership', $contextId, $ctx->requestId]
        );

        return [
            'accessToken' => $token,
            'expiresIn' => (int) config('ndaru.access_ttl_seconds', 600),
            'activeContext' => [
                'accountId' => $accountId,
                'contextType' => $contextType,
                'contextId' => $contextId,
            ],
        ];
    }

    public function refresh(?string $raw, string $requestId): array
    {
        if (!$raw || strlen($raw) > 200) {
            throw ApiProblem::unauthorized();
        }
        $nextRaw = CryptoHelper::opaque();
        $newId = (string) Str::uuid();
        $hash = CryptoHelper::tokenHash($raw);

        $result = DB::transaction(function () use ($hash, $nextRaw, $newId, $requestId) {
            $lookup = DB::selectOne(
                'SELECT f.user_id FROM refresh_sessions r JOIN session_families f ON f.id = r.family_id WHERE r.token_hash = ?',
                [$hash]
            );
            if (!$lookup) {
                return null;
            }
            DB::selectOne('SELECT id FROM users WHERE id = ? FOR UPDATE', [$lookup->user_id]);
            $row = DB::selectOne(
                'SELECT r.id, r.used_at, r.family_id, r.expires_at, f.revoked_at, u.auth_version, u.status, u.display_name, u.normalized_login
                 FROM refresh_sessions r
                 JOIN session_families f ON f.id = r.family_id
                 JOIN users u ON u.id = f.user_id
                 WHERE r.token_hash = ? FOR UPDATE',
                [$hash]
            );
            if (!$row) {
                return null;
            }
            if ($row->used_at !== null) {
                DB::update(
                    "UPDATE session_families SET revoked_at = UTC_TIMESTAMP(6), revoke_reason = 'refresh_reuse' WHERE id = ?",
                    [$row->family_id]
                );
                DB::insert(
                    'INSERT INTO identity_audit_events(actor_user_id, action_code, session_id, request_id) VALUES(?, ?, ?, ?)',
                    [$lookup->user_id, 'auth.refresh_reuse', $row->family_id, $requestId]
                );
                return ['reuse' => true];
            }
            if ($row->revoked_at !== null || $row->status !== 'active' || Carbon::parse($row->expires_at, 'UTC')->isPast()) {
                return null;
            }

            DB::insert(
                'INSERT INTO refresh_sessions(id, family_id, token_hash, expires_at) VALUES(?, ?, ?, ?)',
                [$newId, $row->family_id, CryptoHelper::tokenHash($nextRaw), $row->expires_at]
            );
            DB::update(
                'UPDATE refresh_sessions SET used_at = UTC_TIMESTAMP(6), replaced_by_id = ? WHERE id = ?',
                [$newId, $row->id]
            );

            return [
                'reuse' => false,
                'userId' => $lookup->user_id,
                'familyId' => $row->family_id,
                'version' => (int) $row->auth_version,
                'displayName' => $row->display_name,
                'email' => $row->normalized_login,
                'expires' => Carbon::parse($row->expires_at, 'UTC'),
            ];
        });

        if (!$result || !empty($result['reuse'])) {
            throw ApiProblem::unauthorized();
        }

        return [
            'raw' => $nextRaw,
            'expires' => $result['expires'],
            'data' => [
                'accessToken' => CryptoHelper::issueAccessToken([
                    'sub' => $result['userId'],
                    'sid' => $result['familyId'],
                    'uv' => $result['version'],
                ]),
                'expiresIn' => (int) config('ndaru.access_ttl_seconds', 600),
                'user' => [
                    'id' => $result['userId'],
                    'displayName' => $result['displayName'],
                    'email' => $result['email'],
                ],
                'contexts' => $this->contexts($result['userId']),
                'activeContext' => null,
            ],
        ];
    }

    public function logout(?string $raw, string $requestId): void
    {
        if (!$raw) {
            return;
        }
        $hash = CryptoHelper::tokenHash($raw);
        DB::transaction(function () use ($hash, $requestId): void {
            $row = DB::selectOne(
                'SELECT f.id, f.user_id FROM session_families f JOIN refresh_sessions r ON r.family_id = f.id WHERE r.token_hash = ?',
                [$hash]
            );
            if ($row) {
                DB::selectOne('SELECT id FROM users WHERE id = ? FOR UPDATE', [$row->user_id]);
                DB::update(
                    "UPDATE session_families SET revoked_at = COALESCE(revoked_at, UTC_TIMESTAMP(6)), revoke_reason = 'logout' WHERE id = ?",
                    [$row->id]
                );
                DB::insert(
                    'INSERT INTO identity_audit_events(actor_user_id, action_code, session_id, request_id) VALUES(?, ?, ?, ?)',
                    [$row->user_id, 'auth.logout', $row->id, $requestId]
                );
            }
        });
    }

    public function me(AuthContext $ctx): array
    {
        $user = DB::selectOne(
            'SELECT id, display_name, normalized_login FROM users WHERE id = ?',
            [$ctx->userId]
        );
        return [
            'user' => $user ? [
                'id' => $user->id,
                'displayName' => $user->display_name,
                'normalizedLogin' => $user->normalized_login,
                'email' => $user->normalized_login,
            ] : null,
            'contexts' => $this->contexts($ctx->userId),
            'platformPermissions' => [],
            'activeContext' => $ctx->accountId ? [
                'accountId' => $ctx->accountId,
                'contextId' => $ctx->contextId,
                'contextType' => $ctx->contextType,
                'role' => $ctx->role,
                'isSuperAdmin' => $ctx->isSuperAdmin,
            ] : null,
        ];
    }

    public function sessions(AuthContext $ctx): array
    {
        $rows = DB::select(
            'SELECT id, created_at AS createdAt, expires_at AS expiresAt, revoked_at AS revokedAt
             FROM session_families WHERE user_id = ? ORDER BY created_at DESC LIMIT 100',
            [$ctx->userId]
        );
        return array_map(fn ($s) => [
            'id' => $s->id,
            'createdAt' => Carbon::parse($s->createdAt, 'UTC')->toISOString(),
            'expiresAt' => Carbon::parse($s->expiresAt, 'UTC')->toISOString(),
            'revokedAt' => $s->revokedAt ? Carbon::parse($s->revokedAt, 'UTC')->toISOString() : null,
            'current' => strtolower($s->id) === $ctx->familyId,
        ], $rows);
    }

    public function revokeSession(AuthContext $ctx, string $sessionId): void
    {
        DB::transaction(function () use ($ctx, $sessionId): void {
            DB::selectOne('SELECT id FROM users WHERE id = ? FOR UPDATE', [$ctx->userId]);
            $affected = DB::update(
                "UPDATE session_families SET revoked_at = COALESCE(revoked_at, UTC_TIMESTAMP(6)), revoke_reason = 'user_revoked'
                 WHERE id = ? AND user_id = ?",
                [$sessionId, $ctx->userId]
            );
            if ($affected === 0) {
                throw ApiProblem::missing();
            }
            DB::insert(
                'INSERT INTO identity_audit_events(actor_user_id, action_code, session_id, request_id) VALUES(?, ?, ?, ?)',
                [$ctx->userId, 'auth.session_revoked', $sessionId, $ctx->requestId]
            );
        });
    }

    public function updateMyProfile(AuthContext $ctx, string $displayName): array
    {
        $trimmed = trim($displayName);
        if ($trimmed === '' || mb_strlen($trimmed) > 120) {
            throw ApiProblem::bad('Display name is required (max 120 characters).', ['displayName' => 'Display name is required.']);
        }

        return DB::transaction(function () use ($ctx, $trimmed) {
            $user = DB::selectOne(
                "SELECT id, normalized_login FROM users WHERE id = ? AND status = 'active' FOR UPDATE",
                [$ctx->userId]
            );
            if (!$user) {
                throw ApiProblem::unauthorized();
            }
            DB::update('UPDATE users SET display_name = ? WHERE id = ?', [$trimmed, $ctx->userId]);
            DB::insert(
                'INSERT INTO identity_audit_events(actor_user_id, action_code, session_id, request_id) VALUES(?, ?, ?, ?)',
                [$ctx->userId, 'auth.profile_updated', $ctx->familyId, $ctx->requestId]
            );
            return [
                'id' => $ctx->userId,
                'displayName' => $trimmed,
                'email' => $user->normalized_login,
            ];
        });
    }

    public function changeMyPassword(AuthContext $ctx, string $currentPassword, string $newPassword): array
    {
        if (strlen($newPassword) < 12 || strlen($newPassword) > 128) {
            throw ApiProblem::bad('New password must be at least 12 characters.', [
                'newPassword' => 'New password must be at least 12 characters.',
            ]);
        }
        $nextHash = CryptoHelper::passwordHash($newPassword);

        return DB::transaction(function () use ($ctx, $currentPassword, $nextHash) {
            $user = DB::selectOne(
                "SELECT id, password_hash, auth_version FROM users WHERE id = ? AND status = 'active' AND credential_state = 'ready' FOR UPDATE",
                [$ctx->userId]
            );
            if (!$user) {
                throw ApiProblem::unauthorized();
            }
            if (!CryptoHelper::verifyPassword($currentPassword, $user->password_hash)) {
                throw new ApiProblem(400, 'INVALID_PASSWORD', 'Current password is incorrect.', [
                    'currentPassword' => 'Current password is incorrect.',
                ]);
            }
            $nextVersion = ((int) $user->auth_version) + 1;
            DB::update(
                'UPDATE users SET password_hash = ?, auth_version = ? WHERE id = ?',
                [$nextHash, $nextVersion, $ctx->userId]
            );
            DB::update(
                "UPDATE session_families
                 SET revoked_at = COALESCE(revoked_at, UTC_TIMESTAMP(6)), revoke_reason = 'password_changed'
                 WHERE user_id = ? AND id <> ? AND revoked_at IS NULL",
                [$ctx->userId, $ctx->familyId]
            );
            DB::insert(
                'INSERT INTO identity_audit_events(actor_user_id, action_code, session_id, request_id) VALUES(?, ?, ?, ?)',
                [$ctx->userId, 'auth.password_changed', $ctx->familyId, $ctx->requestId]
            );

            $claims = [
                'sub' => $ctx->userId,
                'sid' => $ctx->familyId,
                'uv' => $nextVersion,
            ];
            if ($ctx->accountId) {
                $claims['accountId'] = $ctx->accountId;
                $claims['contextId'] = $ctx->contextId;
                $claims['contextType'] = $ctx->contextType;
                $claims['role'] = $ctx->role;
                $claims['gv'] = $ctx->grantVersion;
            }

            return [
                'updated' => true,
                'accessToken' => CryptoHelper::issueAccessToken($claims),
                'expiresIn' => (int) config('ndaru.access_ttl_seconds', 600),
            ];
        });
    }
}
