<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\NotificationsService;
use App\Support\ApiProblem;
use App\Support\ApiResponse;
use App\Support\AuthContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class NotificationsController extends Controller
{
    public function __construct(private readonly NotificationsService $notifications) {}

    private function ctx(Request $request): AuthContext
    {
        return $request->attributes->get('authContext');
    }

    private function uuid(string $value): string
    {
        if (!Str::isUuid($value)) {
            throw ApiProblem::bad('Invalid notification identifier.');
        }
        return strtolower($value);
    }

    public function getConfig(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->notifications->getConfig($this->ctx($request)));
    }

    public function updateConfig(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->notifications->updateConfig($this->ctx($request), $request->all()));
    }

    public function list(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->notifications->list($this->ctx($request), $request->query()));
    }

    public function sendManual(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->notifications->sendManual($this->ctx($request), $request->all()), 201);
    }

    public function evaluateReminders(Request $request): JsonResponse
    {
        $asOf = $request->input('asOfDate');
        return ApiResponse::ok(
            $request,
            $this->notifications->evaluateReminders($this->ctx($request), is_string($asOf) ? $asOf : null)
        );
    }

    public function retry(Request $request, string $accountId, string $id): JsonResponse
    {
        return ApiResponse::ok($request, $this->notifications->retry($this->ctx($request), $this->uuid($id)));
    }
}
