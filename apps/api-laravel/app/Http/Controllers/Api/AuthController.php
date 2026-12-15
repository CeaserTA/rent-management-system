<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\AuthService;
use App\Support\ApiProblem;
use App\Support\ApiResponse;
use App\Support\AuthContext;
use App\Support\CryptoHelper;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Cookie;

class AuthController extends Controller
{
    public function __construct(private readonly AuthService $auth) {}

    private function cookieName(string $kind): string
    {
        return (config('ndaru.cookie_secure') ? '__Secure-' : '') . 'rental_' . $kind;
    }

    private function makeCookie(string $name, string $value, ?Carbon $expires = null): Cookie
    {
        return Cookie::create(
            name: $name,
            value: $value,
            expire: $expires ? $expires->getTimestamp() : 0,
            path: '/api/v1/auth',
            domain: null,
            secure: (bool) config('ndaru.cookie_secure', false),
            httpOnly: true,
            raw: false,
            sameSite: Cookie::SAMESITE_STRICT,
        );
    }

    private function clearCookie(string $name): Cookie
    {
        return Cookie::create(
            name: $name,
            value: '',
            expire: 1,
            path: '/api/v1/auth',
            domain: null,
            secure: (bool) config('ndaru.cookie_secure', false),
            httpOnly: true,
            raw: false,
            sameSite: Cookie::SAMESITE_STRICT,
        );
    }

    private function ctx(Request $request): AuthContext
    {
        return $request->attributes->get('authContext');
    }

    public function csrf(Request $request): JsonResponse
    {
        $token = CryptoHelper::csrfToken();
        return ApiResponse::ok($request, ['csrfToken' => $token])
            ->withCookie($this->makeCookie($this->cookieName('csrf'), $token));
    }

    public function login(Request $request): JsonResponse
    {
        $email = (string) $request->input('email', '');
        $password = (string) $request->input('password', '');
        if (!filter_var(trim($email), FILTER_VALIDATE_EMAIL) || $password === '' || strlen($password) > 128) {
            throw ApiProblem::bad('Enter a valid email address and password.');
        }

        $requestId = (string) $request->attributes->get('requestId', '');
        $result = $this->auth->login($email, $password, $requestId);
        $csrf = CryptoHelper::csrfToken();

        return ApiResponse::ok($request, array_merge($result['data'], ['csrfToken' => $csrf]))
            ->withCookie($this->makeCookie($this->cookieName('refresh'), $result['raw'], $result['expires']))
            ->withCookie($this->makeCookie($this->cookieName('csrf'), $csrf));
    }

    public function refresh(Request $request): JsonResponse
    {
        CryptoHelper::verifyCsrf(
            $request->header('x-csrf-token'),
            $request->cookie($this->cookieName('csrf'))
        );
        $requestId = (string) $request->attributes->get('requestId', '');
        $result = $this->auth->refresh($request->cookie($this->cookieName('refresh')), $requestId);

        return ApiResponse::ok($request, $result['data'])
            ->withCookie($this->makeCookie($this->cookieName('refresh'), $result['raw'], $result['expires']));
    }

    public function logout(Request $request): JsonResponse
    {
        CryptoHelper::verifyCsrf(
            $request->header('x-csrf-token'),
            $request->cookie($this->cookieName('csrf'))
        );
        $requestId = (string) $request->attributes->get('requestId', '');
        $this->auth->logout($request->cookie($this->cookieName('refresh')), $requestId);

        return ApiResponse::ok($request, ['signedOut' => true])
            ->withCookie($this->clearCookie($this->cookieName('refresh')))
            ->withCookie($this->clearCookie($this->cookieName('csrf')));
    }

    public function me(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->auth->me($this->ctx($request)));
    }

    public function sessions(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->auth->sessions($this->ctx($request)));
    }

    public function revokeSession(Request $request, string $id): JsonResponse
    {
        if (!Str::isUuid($id)) {
            throw ApiProblem::bad('Invalid session ID.');
        }
        $this->auth->revokeSession($this->ctx($request), strtolower($id));
        return ApiResponse::ok($request, ['revoked' => true]);
    }

    public function selectAccount(Request $request): JsonResponse
    {
        $accountId = (string) $request->input('accountId', '');
        $contextType = (string) $request->input('contextType', '');
        $contextId = (string) $request->input('contextId', '');
        if (!Str::isUuid($accountId) || !Str::isUuid($contextId) || !in_array($contextType, ['membership', 'tenant'], true)) {
            throw ApiProblem::bad('Invalid account context selection.');
        }
        $data = $this->auth->selectContext($this->ctx($request), $accountId, $contextType, $contextId);
        return ApiResponse::ok($request, $data);
    }

    public function updateProfile(Request $request): JsonResponse
    {
        $displayName = (string) $request->input('displayName', '');
        return ApiResponse::ok($request, $this->auth->updateMyProfile($this->ctx($request), $displayName));
    }

    public function changePassword(Request $request): JsonResponse
    {
        $current = (string) $request->input('currentPassword', '');
        $next = (string) $request->input('newPassword', '');
        if ($current === '') {
            throw ApiProblem::bad('Current password is required.', ['currentPassword' => 'Current password is required.']);
        }
        return ApiResponse::ok($request, $this->auth->changeMyPassword($this->ctx($request), $current, $next));
    }

    public function requestRecovery(Request $request): JsonResponse
    {
        $email = (string) $request->input('email', '');
        if (!filter_var(trim($email), FILTER_VALIDATE_EMAIL)) {
            throw ApiProblem::bad('Enter a valid email address.', ['email' => 'Enter a valid email address.']);
        }
        return ApiResponse::ok($request, [
            'accepted' => true,
            'message' => 'If an active account matches that email, password recovery instructions have been queued.',
        ], 202);
    }
}
