<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\TenantsService;
use App\Support\ApiProblem;
use App\Support\ApiResponse;
use App\Support\AuthContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class TenantsController extends Controller
{
    public function __construct(private readonly TenantsService $tenants) {}

    private function ctx(Request $request): AuthContext
    {
        return $request->attributes->get('authContext');
    }

    private function uuid(string $value): string
    {
        if (!Str::isUuid($value)) {
            throw ApiProblem::bad('Invalid identifier.');
        }
        return strtolower($value);
    }

    private function expectedVersion(Request $request): int
    {
        $raw = $request->header('If-Match');
        if (!is_string($raw) || !preg_match('/^"?[1-9][0-9]*"?$/', $raw)) {
            throw ApiProblem::bad('If-Match with the expected record version is required.');
        }
        return (int) str_replace('"', '', $raw);
    }

    public function capabilities(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->tenants->capabilities($this->ctx($request)));
    }

    public function list(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->tenants->list($this->ctx($request), $request->query()));
    }

    public function create(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->tenants->create($this->ctx($request), $request->all()), 201);
    }

    public function detail(Request $request, string $accountId, string $tenantId): JsonResponse
    {
        return ApiResponse::ok($request, $this->tenants->detail($this->ctx($request), $this->uuid($tenantId)));
    }

    public function edit(Request $request, string $accountId, string $tenantId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->tenants->edit($this->ctx($request), $this->uuid($tenantId), $request->all(), $this->expectedVersion($request))
        );
    }

    public function changeState(Request $request, string $accountId, string $tenantId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->tenants->changeState(
                $this->ctx($request),
                $this->uuid($tenantId),
                (string) $request->input('state', ''),
                (string) $request->input('reason', ''),
                false,
                $this->expectedVersion($request)
            )
        );
    }

    public function archive(Request $request, string $accountId, string $tenantId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->tenants->changeState(
                $this->ctx($request),
                $this->uuid($tenantId),
                'past',
                (string) $request->input('reason', ''),
                true,
                $this->expectedVersion($request)
            )
        );
    }

    public function revealIdentifiers(Request $request, string $accountId, string $tenantId): JsonResponse
    {
        return ApiResponse::ok($request, $this->tenants->revealIdentifiers($this->ctx($request), $this->uuid($tenantId)));
    }

    public function identityHistory(Request $request, string $accountId, string $tenantId): JsonResponse
    {
        return ApiResponse::ok($request, $this->tenants->identityHistory($this->ctx($request), $this->uuid($tenantId)));
    }

    public function recordIdentity(Request $request, string $accountId, string $tenantId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->tenants->recordIdentity($this->ctx($request), $this->uuid($tenantId), $request->all(), $this->expectedVersion($request)),
            201
        );
    }

    public function revealIdentity(Request $request, string $accountId, string $tenantId, string $documentId): JsonResponse
    {
        return ApiResponse::ok($request, $this->tenants->revealIdentity($this->ctx($request), $this->uuid($tenantId), $this->uuid($documentId)));
    }

    public function identityFiles(Request $request, string $accountId, string $tenantId): JsonResponse
    {
        return ApiResponse::ok($request, $this->tenants->identityFiles($this->ctx($request), $this->uuid($tenantId)));
    }

    public function attachIdentityFile(Request $request, string $accountId, string $tenantId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->tenants->attachIdentityFile(
                $this->ctx($request),
                $this->uuid($tenantId),
                $this->uuid((string) $request->input('documentId', '')),
                $this->uuid((string) $request->input('fileId', '')),
                $this->expectedVersion($request)
            ),
            201
        );
    }

    public function portalAccess(Request $request, string $accountId, string $tenantId): JsonResponse
    {
        return ApiResponse::ok($request, $this->tenants->portalAccess($this->ctx($request), $this->uuid($tenantId)));
    }

    public function invitePortal(Request $request, string $accountId, string $tenantId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->tenants->invitePortal(
                $this->ctx($request),
                $this->uuid($tenantId),
                (string) $request->input('email', ''),
                $this->expectedVersion($request)
            ),
            201
        );
    }

    public function revokePortalAccess(Request $request, string $accountId, string $tenantId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->tenants->revokePortalAccess(
                $this->ctx($request),
                $this->uuid($tenantId),
                (string) $request->input('reason', ''),
                $this->expectedVersion($request)
            )
        );
    }

    public function portalProfile(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->tenants->portalProfile($this->ctx($request)));
    }

    public function editPortalProfile(Request $request, string $accountId, ?string $tenantId = null): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->tenants->editPortalProfile(
                $this->ctx($request),
                $request->all(),
                $this->expectedVersion($request),
                $tenantId ? $this->uuid($tenantId) : null
            )
        );
    }
}
