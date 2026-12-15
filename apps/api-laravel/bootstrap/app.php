<?php

use App\Http\Middleware\NdaruAuthenticate;
use App\Http\Middleware\NdaruRequestContext;
use App\Support\ApiProblem;
use App\Support\ApiResponse;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware) {
        $middleware->encryptCookies(except: [
            'rental_refresh',
            'rental_csrf',
            '__Secure-rental_refresh',
            '__Secure-rental_csrf',
        ]);
        $middleware->api(prepend: [
            NdaruRequestContext::class,
        ]);
        $middleware->alias([
            'ndaru.auth' => NdaruAuthenticate::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions) {
        $exceptions->render(function (ApiProblem $e, Request $request) {
            return ApiResponse::error($request, $e);
        });
    })->create();
