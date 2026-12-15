<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\ExpensesService;
use App\Support\ApiProblem;
use App\Support\ApiResponse;
use App\Support\AuthContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class ExpensesController extends Controller
{
    public function __construct(private readonly ExpensesService $expenses) {}

    private function ctx(Request $request): AuthContext
    {
        return $request->attributes->get('authContext');
    }

    private function uuid(string $value): string
    {
        if (!Str::isUuid($value)) {
            throw ApiProblem::bad('Invalid expense identifier.');
        }
        return strtolower($value);
    }

    public function create(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->expenses->create($this->ctx($request), $request->all()), 201);
    }

    public function list(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->expenses->list($this->ctx($request), $request->query()));
    }

    public function summary(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->expenses->categorySummary($this->ctx($request), $request->query()));
    }

    public function getById(Request $request, string $accountId, string $id): JsonResponse
    {
        return ApiResponse::ok($request, $this->expenses->getById($this->ctx($request), $this->uuid($id)));
    }

    public function decide(Request $request, string $accountId, string $id): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->expenses->decide(
                $this->ctx($request),
                $this->uuid($id),
                (string) $request->input('decision', ''),
                (string) $request->input('reason', '')
            )
        );
    }

    public function reverse(Request $request, string $accountId, string $id): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->expenses->reverse($this->ctx($request), $this->uuid($id), (string) $request->input('reason', ''))
        );
    }
}
