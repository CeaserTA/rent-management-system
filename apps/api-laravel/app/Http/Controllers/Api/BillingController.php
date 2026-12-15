<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\BillingService;
use App\Support\ApiProblem;
use App\Support\ApiResponse;
use App\Support\AuthContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class BillingController extends Controller
{
    public function __construct(private readonly BillingService $billing) {}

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
        return ApiResponse::ok($request, $this->billing->capabilities($this->ctx($request)));
    }

    public function list(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->billing->list($this->ctx($request), $request->query()));
    }

    public function detail(Request $request, string $accountId, string $invoiceId): JsonResponse
    {
        return ApiResponse::ok($request, $this->billing->detail($this->ctx($request), $this->uuid($invoiceId)));
    }

    public function calculation(Request $request, string $accountId, string $invoiceId): JsonResponse
    {
        return ApiResponse::ok($request, $this->billing->calculation($this->ctx($request), $this->uuid($invoiceId)));
    }

    public function addCharge(Request $request, string $accountId, string $invoiceId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->billing->addCharge($this->ctx($request), $this->uuid($invoiceId), $request->all(), $this->expectedVersion($request)),
            201
        );
    }

    public function requestCorrection(Request $request, string $accountId, string $invoiceId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->billing->requestCorrection($this->ctx($request), $this->uuid($invoiceId), $request->all(), $this->expectedVersion($request)),
            201
        );
    }

    public function decideCorrection(Request $request, string $accountId, string $invoiceId, string $requestId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->billing->decideCorrection(
                $this->ctx($request),
                $this->uuid($invoiceId),
                $this->uuid($requestId),
                (string) $request->input('decision', ''),
                (string) $request->input('reason', ''),
                $this->expectedVersion($request)
            )
        );
    }

    public function runs(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->billing->runs($this->ctx($request)));
    }

    public function runBatch(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->billing->run($this->ctx($request), null));
    }

    public function runForLease(Request $request, string $accountId, string $leaseId): JsonResponse
    {
        return ApiResponse::ok($request, $this->billing->run($this->ctx($request), $this->uuid($leaseId)));
    }
}
