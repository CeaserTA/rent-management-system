<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class HealthController extends Controller
{
    public function live(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, ['status' => 'live']);
    }

    public function ready(Request $request): JsonResponse
    {
        try {
            DB::selectOne('SELECT 1 AS ok');
            return ApiResponse::ok($request, ['status' => 'ready']);
        } catch (\Throwable) {
            return ApiResponse::ok($request, ['status' => 'dependencies_pending'], 503);
        }
    }
}
