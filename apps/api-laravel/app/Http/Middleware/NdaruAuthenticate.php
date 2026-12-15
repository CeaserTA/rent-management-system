<?php

namespace App\Http\Middleware;

use App\Services\AuthService;
use App\Support\ApiProblem;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class NdaruAuthenticate
{
    public function __construct(private readonly AuthService $auth) {}

    public function handle(Request $request, Closure $next): Response
    {
        $header = $request->header('Authorization');
        if (
            !is_string($header) ||
            strlen($header) > 4096 ||
            !preg_match('/^Bearer [A-Za-z0-9_.-]+$/', $header)
        ) {
            throw ApiProblem::unauthorized();
        }

        $requestId = (string) $request->attributes->get('requestId', '');
        $ctx = $this->auth->authenticate(substr($header, 7), $requestId);

        $targetAccount = $request->route('accountId');
        if (is_string($targetAccount) && strtolower($targetAccount) !== strtolower((string) $ctx->accountId)) {
            throw ApiProblem::missing();
        }

        $override = $request->header('x-account-id') ?? $request->query('accountId');
        if (is_string($override) && $override !== '' && strtolower($override) !== strtolower((string) $ctx->accountId)) {
            throw ApiProblem::missing();
        }

        $request->attributes->set('authContext', $ctx);
        return $next($request);
    }
}
