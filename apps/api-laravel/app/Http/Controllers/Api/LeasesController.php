<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\LeasesService;
use App\Support\ApiProblem;
use App\Support\ApiResponse;
use App\Support\AuthContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class LeasesController extends Controller
{
    public function __construct(private readonly LeasesService $leases) {}

    private function ctx(Request $request): AuthContext
    {
        return $request->attributes->get('authContext');
    }

    private function uuid(string $value): string
    {
        if (!Str::isUuid($value)) {
            throw ApiProblem::bad('Invalid lease identifier.');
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
        return ApiResponse::ok($request, $this->leases->capabilities($this->ctx($request)));
    }

    public function options(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->leases->options($this->ctx($request), $request->query()));
    }

    public function list(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->leases->list($this->ctx($request), $request->query()));
    }

    public function create(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->leases->create($this->ctx($request), $request->all()), 201);
    }

    public function detail(Request $request, string $accountId, string $leaseId): JsonResponse
    {
        return ApiResponse::ok($request, $this->leases->detail($this->ctx($request), $this->uuid($leaseId)));
    }

    public function edit(Request $request, string $accountId, string $leaseId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->leases->edit($this->ctx($request), $this->uuid($leaseId), $request->all(), $this->expectedVersion($request))
        );
    }

    public function cancel(Request $request, string $accountId, string $leaseId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->leases->cancel($this->ctx($request), $this->uuid($leaseId), (string) $request->input('reason', ''), $this->expectedVersion($request))
        );
    }

    public function activate(Request $request, string $accountId, string $leaseId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->leases->activate($this->ctx($request), $this->uuid($leaseId), $request->all(), $this->expectedVersion($request))
        );
    }

    public function amend(Request $request, string $accountId, string $leaseId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->leases->amend($this->ctx($request), $this->uuid($leaseId), $request->all(), $this->expectedVersion($request)),
            201
        );
    }

    public function schedulePreview(Request $request, string $accountId, string $leaseId): JsonResponse
    {
        $count = (int) $request->input('count', 6);
        return ApiResponse::ok($request, $this->leases->schedulePreview($this->ctx($request), $this->uuid($leaseId), $count));
    }

    public function documents(Request $request, string $accountId, string $leaseId): JsonResponse
    {
        return ApiResponse::ok($request, $this->leases->documents($this->ctx($request), $this->uuid($leaseId)));
    }

    public function attachDocument(Request $request, string $accountId, string $leaseId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->leases->attachDocument(
                $this->ctx($request),
                $this->uuid($leaseId),
                $this->uuid((string) $request->input('fileId', '')),
                $this->expectedVersion($request)
            ),
            201
        );
    }

    public function moveOut(Request $request, string $accountId, string $leaseId): JsonResponse
    {
        return ApiResponse::ok($request, $this->leases->moveOut($this->ctx($request), $this->uuid($leaseId)));
    }

    public function saveMoveOut(Request $request, string $accountId, string $leaseId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->leases->saveMoveOut($this->ctx($request), $this->uuid($leaseId), $request->all(), $this->expectedVersion($request))
        );
    }
}
