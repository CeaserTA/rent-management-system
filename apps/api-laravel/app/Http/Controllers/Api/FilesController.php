<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\FilesService;
use App\Support\ApiProblem;
use App\Support\ApiResponse;
use App\Support\AuthContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Str;

class FilesController extends Controller
{
    public function __construct(private readonly FilesService $files) {}

    private function ctx(Request $request): AuthContext
    {
        return $request->attributes->get('authContext');
    }

    private function uuid(string $value): string
    {
        if (!Str::isUuid($value)) {
            throw ApiProblem::bad('Invalid file identifier.');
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

    public function list(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->files->list($this->ctx($request)));
    }

    public function inspect(Request $request, string $accountId, string $id): JsonResponse
    {
        return ApiResponse::ok($request, $this->files->inspect($this->ctx($request), $this->uuid($id)));
    }

    public function intent(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->files->createIntent($this->ctx($request), $request->all()), 201);
    }

    public function complete(Request $request, string $accountId, string $id): JsonResponse
    {
        return ApiResponse::ok($request, $this->files->completeUpload($this->ctx($request), $this->uuid($id), $this->expectedVersion($request)));
    }

    public function download(Request $request, string $accountId, string $id): JsonResponse
    {
        return ApiResponse::ok($request, $this->files->downloadTicket($this->ctx($request), $this->uuid($id)));
    }

    public function uploadContent(Request $request, string $accountId, string $id): JsonResponse
    {
        $ticket = (string) $request->query('ticket', '');
        $bytes = (string) $request->getContent();
        return ApiResponse::ok($request, $this->files->uploadContent($this->uuid($accountId), $this->uuid($id), $ticket, $bytes));
    }

    public function downloadContent(Request $request, string $accountId, string $id): Response
    {
        $ticket = (string) $request->query('ticket', '');
        $file = $this->files->downloadContent($this->uuid($accountId), $this->uuid($id), $ticket);
        $encoded = rawurlencode($file['name']);
        return response($file['bytes'], 200)
            ->header('Content-Type', $file['type'])
            ->header('X-Content-Type-Options', 'nosniff')
            ->header('Content-Disposition', "attachment; filename=\"download\"; filename*=UTF-8''{$encoded}")
            ->header('Cache-Control', 'no-store');
    }
}
