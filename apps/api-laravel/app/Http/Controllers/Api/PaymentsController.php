<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\PaymentsService;
use App\Support\ApiProblem;
use App\Support\ApiResponse;
use App\Support\AuthContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class PaymentsController extends Controller
{
    public function __construct(private readonly PaymentsService $payments) {}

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

    public function recordOptions(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->payments->recordOptions($this->ctx($request)));
    }

    public function recordContext(Request $request, string $accountId, string $leaseId): JsonResponse
    {
        $inv = $request->query('invoiceId');
        return ApiResponse::ok(
            $request,
            $this->payments->recordContext(
                $this->ctx($request),
                $this->uuid($leaseId),
                is_string($inv) && $inv !== '' ? $this->uuid($inv) : null
            )
        );
    }

    public function recordCash(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->payments->recordCash($this->ctx($request), $request->all()), 201);
    }

    public function list(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->payments->listPayments($this->ctx($request), $request->query()));
    }

    public function detail(Request $request, string $accountId, string $paymentId): JsonResponse
    {
        return ApiResponse::ok($request, $this->payments->paymentDetail($this->ctx($request), $this->uuid($paymentId)));
    }

    public function reverse(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->payments->reversePayment($this->ctx($request), $request->all()));
    }

    public function depositSummary(Request $request, string $accountId, string $leaseId): JsonResponse
    {
        return ApiResponse::ok($request, $this->payments->depositSummary($this->ctx($request), $this->uuid($leaseId)));
    }

    public function recordDepositEntry(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->payments->recordDepositEntry($this->ctx($request), $request->all()), 201);
    }

    public function completeMoveOut(Request $request, string $accountId, string $leaseId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->payments->completeMoveOut($this->ctx($request), $this->uuid($leaseId), $request->all())
        );
    }
}
