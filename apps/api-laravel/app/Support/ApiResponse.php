<?php

namespace App\Support;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ApiResponse
{
    public static function ok(Request $request, mixed $data, int $status = 200): JsonResponse
    {
        $requestId = (string) $request->attributes->get('requestId', '');
        return response()
            ->json([
                'data' => $data,
                'meta' => ['requestId' => $requestId],
            ], $status)
            ->header('Cache-Control', 'no-store')
            ->header('X-Request-Id', $requestId);
    }

    public static function error(Request $request, ApiProblem $problem): JsonResponse
    {
        $requestId = (string) $request->attributes->get('requestId', '');
        $error = [
            'code' => $problem->errorCode,
            'message' => $problem->getMessage(),
        ];
        if ($problem->fields && count($problem->fields) > 0) {
            $error['fields'] = $problem->fields;
        }
        return response()
            ->json([
                'error' => $error,
                'meta' => ['requestId' => $requestId],
            ], $problem->status)
            ->header('Cache-Control', 'no-store')
            ->header('X-Request-Id', $requestId);
    }
}
