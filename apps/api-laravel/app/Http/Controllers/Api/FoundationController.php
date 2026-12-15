<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\AuthService;
use App\Services\NdaruUsersService;
use App\Support\ApiProblem;
use App\Support\ApiResponse;
use App\Support\AuthContext;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class FoundationController extends Controller
{
    public function __construct(
        private readonly AuthService $auth,
        private readonly NdaruUsersService $ndaruUsers,
    ) {}

    private function ctx(Request $request): AuthContext
    {
        return $request->attributes->get('authContext');
    }

    private function expectedVersion(Request $request): int
    {
        $raw = $request->header('If-Match');
        if (!is_string($raw) || !preg_match('/^"?[1-9][0-9]*"?$/', $raw)) {
            throw ApiProblem::bad('If-Match with the expected record version is required.');
        }
        return (int) str_replace('"', '', $raw);
    }

    public function accounts(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->auth->contexts($this->ctx($request)->userId));
    }

    public function foundation(Request $request, string $accountId): JsonResponse
    {
        if (!Str::isUuid($accountId)) {
            throw ApiProblem::bad('Invalid account ID.');
        }
        $ctx = $this->ctx($request);
        $account = DB::selectOne(
            'SELECT id, name, default_currency AS currency, timezone, locale FROM landlord_accounts WHERE id = ?',
            [$ctx->accountId]
        );
        $nav = DB::selectOne(
            "SELECT
               EXISTS(
                 SELECT 1 FROM properties p
                 WHERE p.account_id = ? AND p.state <> 'archived' AND COALESCE(p.total_parking_slots, 0) > 0
               ) AS has_parking_slots,
               EXISTS(
                 SELECT 1 FROM memberships m
                 WHERE m.account_id = ? AND m.role_code IN ('accountant','assistant') AND m.state IN ('active','invited')
               ) AS has_staff,
               (
                 EXISTS(SELECT 1 FROM property_expenses e WHERE e.account_id = ? AND e.status = 'pending_approval')
                 OR EXISTS(SELECT 1 FROM invoice_correction_requests r WHERE r.account_id = ? AND r.state = 'pending')
               ) AS has_pending_approvals",
            [$ctx->accountId, $ctx->accountId, $ctx->accountId, $ctx->accountId]
        );
        $buildingScope = $this->ndaruUsers->myBuildingScope($ctx);

        return ApiResponse::ok($request, [
            'account' => $account ? [
                'id' => $account->id,
                'name' => $account->name,
                'currency' => $account->currency,
                'timezone' => $account->timezone,
                'locale' => $account->locale,
            ] : null,
            'role' => $ctx->role,
            'isSuperAdmin' => (bool) ($buildingScope['isSuperAdmin'] ?? false),
            'buildingScope' => $buildingScope,
            'backendStage' => 'laravel-production',
            'domainModulesConnected' => true,
            'navigation' => [
                'hasParkingSlots' => (bool) ($nav->has_parking_slots ?? false),
                'hasStaff' => (bool) ($nav->has_staff ?? false),
                'hasPendingApprovals' => (bool) ($nav->has_pending_approvals ?? false),
            ],
            'services' => [
                'database' => true,
                'queue' => true,
                'storageDriver' => 'local',
                'storageAvailable' => true,
                'fileScanMode' => 'unscanned',
                'scannerConfigured' => false,
                'recoveryTransport' => (string) config('ndaru.recovery_transport', 'dev-spool'),
            ],
        ]);
    }

    public function resources(Request $request, string $accountId): JsonResponse
    {
        $ctx = $this->ctx($request);
        $rows = DB::select(
            "SELECT r.id, r.display_name AS name, r.parent_kind AS kind,
                    (p.id IS NOT NULL) AS propertyRecord,
                    (t.id IS NOT NULL) AS tenantRecord,
                    (l.id IS NOT NULL) AS leaseRecord,
                    l.state AS leaseState
             FROM protected_resources r
             LEFT JOIN properties p ON p.account_id = r.account_id AND p.id = r.id
             LEFT JOIN tenants t ON t.account_id = r.account_id AND t.id = r.id
             LEFT JOIN leases l ON l.account_id = r.account_id AND l.id = r.id
             WHERE r.account_id = ? AND r.state = 'active'
             ORDER BY r.id LIMIT 100",
            [$ctx->accountId]
        );

        return ApiResponse::ok($request, array_map(fn ($r) => [
            'id' => $r->id,
            'name' => $r->name,
            'kind' => $r->kind,
            'propertyRecord' => (bool) $r->propertyRecord,
            'tenantRecord' => (bool) $r->tenantRecord,
            'leaseRecord' => (bool) $r->leaseRecord,
            'leaseState' => $r->leaseState,
        ], $rows));
    }

    public function auditEvents(Request $request, string $accountId): JsonResponse
    {
        $ctx = $this->ctx($request);
        $this->ndaruUsers->requireSuperAdmin($ctx);
        $rows = DB::select(
            'SELECT id, actor_user_id AS actorId, process_identity AS process, action_code AS action,
                    target_type AS targetType, target_id AS targetId, occurred_at AS occurredAt,
                    request_id AS requestId, reason
             FROM audit_events WHERE account_id = ? ORDER BY occurred_at DESC, id LIMIT 25',
            [$ctx->accountId]
        );
        return ApiResponse::ok($request, array_map(fn ($r) => [
            'id' => $r->id,
            'actorId' => $r->actorId,
            'process' => $r->process,
            'action' => $r->action,
            'targetType' => $r->targetType,
            'targetId' => $r->targetId,
            'occurredAt' => Carbon::parse($r->occurredAt, 'UTC')->toISOString(),
            'requestId' => $r->requestId,
            'reason' => $r->reason,
        ], $rows));
    }

    public function capabilities(Request $request, string $accountId): JsonResponse
    {
        $ctx = $this->ctx($request);
        $grants = DB::select(
            'SELECT permission_code AS permission, resource_id AS resourceId
             FROM membership_grants WHERE account_id = ? AND membership_id = ?',
            [$ctx->accountId, $ctx->contextId]
        );
        return ApiResponse::ok($request, [
            'manageMembers' => $ctx->isSuperAdmin,
            'readParties' => $ctx->isSuperAdmin,
            'manageParties' => $ctx->isSuperAdmin,
            'grants' => $grants,
        ]);
    }

    public function accountProfile(Request $request, string $accountId): JsonResponse
    {
        $ctx = $this->ctx($request);
        $row = DB::selectOne(
            'SELECT id, name, state, default_currency AS defaultCurrency, timezone, locale, version, landlord_party_id AS landlordPartyId
             FROM landlord_accounts WHERE id = ?',
            [$ctx->accountId]
        );
        if (!$row) {
            throw ApiProblem::missing();
        }
        return ApiResponse::ok($request, $row);
    }

    public function listNdaruUsers(Request $request, string $accountId): JsonResponse
    {
        return ApiResponse::ok($request, $this->ndaruUsers->listUsers($this->ctx($request)));
    }

    public function createNdaruUser(Request $request, string $accountId): JsonResponse
    {
        return ApiResponse::ok($request, $this->ndaruUsers->createUser($this->ctx($request), $request->all()), 201);
    }

    public function updateNdaruUserAccess(Request $request, string $accountId, string $id): JsonResponse
    {
        if (!Str::isUuid($id)) {
            throw ApiProblem::bad('Invalid membership ID.');
        }
        $version = $this->expectedVersion($request);
        return ApiResponse::ok($request, $this->ndaruUsers->updateUserAccess($this->ctx($request), strtolower($id), $request->all(), $version));
    }

    public function deactivateNdaruUser(Request $request, string $accountId, string $id): JsonResponse
    {
        if (!Str::isUuid($id)) {
            throw ApiProblem::bad('Invalid membership ID.');
        }
        $version = $this->expectedVersion($request);
        return ApiResponse::ok($request, $this->ndaruUsers->deactivateUser($this->ctx($request), strtolower($id), $request->all(), $version));
    }

    public function inspectInvitation(Request $request): JsonResponse
    {
        $token = (string) $request->input('token', '');
        if ($token === '') {
            throw ApiProblem::bad('Invitation token is required.');
        }
        return ApiResponse::ok($request, $this->ndaruUsers->inspectInvitation($token));
    }

    public function acceptInvitation(Request $request): JsonResponse
    {
        $token = (string) $request->input('token', '');
        $password = $request->input('password');
        if ($token === '') {
            throw ApiProblem::bad('Invitation token is required.');
        }
        if ($password !== null && (!is_string($password) || strlen($password) < 12 || strlen($password) > 128)) {
            throw ApiProblem::bad('Password must be at least 12 characters.');
        }
        $requestId = (string) $request->attributes->get('requestId', '');
        $ctx = null;
        $header = $request->header('Authorization');
        if (is_string($header) && str_starts_with($header, 'Bearer ')) {
            $ctx = $this->auth->authenticate(substr($header, 7), $requestId);
        }
        return ApiResponse::ok($request, $this->ndaruUsers->acceptInvitation($token, $password, $ctx, $requestId));
    }
}
