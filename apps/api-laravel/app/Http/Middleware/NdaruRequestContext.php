<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

class NdaruRequestContext
{
    public function handle(Request $request, Closure $next): Response
    {
        $requestId = (string) Str::uuid();
        $request->attributes->set('requestId', $requestId);

        $origin = $request->header('Origin');
        $allowedOrigin = (string) config('ndaru.web_origin', '');
        if (
            !in_array($request->method(), ['GET', 'HEAD', 'OPTIONS'], true) &&
            $origin !== null &&
            $allowedOrigin !== '' &&
            $origin !== $allowedOrigin
        ) {
            return response()
                ->json([
                    'error' => [
                        'code' => 'ORIGIN_REJECTED',
                        'message' => 'Request origin is not allowed.',
                    ],
                    'meta' => ['requestId' => $requestId],
                ], 403)
                ->header('X-Request-Id', $requestId)
                ->header('Cache-Control', 'no-store');
        }

        $response = $next($request);
        $response->headers->set('X-Request-Id', $requestId);
        $response->headers->set('Cache-Control', 'no-store');
        return $response;
    }
}
