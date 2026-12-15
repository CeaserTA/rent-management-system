<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\PropertiesService;
use App\Support\ApiProblem;
use App\Support\ApiResponse;
use App\Support\AuthContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class PropertiesController extends Controller
{
    public function __construct(private readonly PropertiesService $properties) {}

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

    private function expectedVersion(Request $request): int
    {
        $raw = $request->header('If-Match');
        if (!is_string($raw) || !preg_match('/^"?[1-9][0-9]*"?$/', $raw)) {
            throw ApiProblem::bad('If-Match with the expected record version is required.');
        }
        return (int) str_replace('"', '', $raw);
    }

    public function capabilities(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->properties->capabilities($this->ctx($request)));
    }

    public function list(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->properties->list($this->ctx($request), $request->query()));
    }

    public function rooms(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->properties->listRooms($this->ctx($request), $request->query()));
    }

    public function create(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->properties->create($this->ctx($request), $request->all()), 201);
    }

    public function detail(Request $request, string $accountId, string $propertyId): JsonResponse
    {
        return ApiResponse::ok($request, $this->properties->detail($this->ctx($request), $this->uuid($propertyId)));
    }

    public function edit(Request $request, string $accountId, string $propertyId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->properties->edit($this->ctx($request), $this->uuid($propertyId), $request->all(), $this->expectedVersion($request))
        );
    }

    public function activate(Request $request, string $accountId, string $propertyId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->properties->activate($this->ctx($request), $this->uuid($propertyId), $this->expectedVersion($request))
        );
    }

    public function deleteProperty(Request $request, string $accountId, string $propertyId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->properties->deleteProperty(
                $this->ctx($request),
                $this->uuid($propertyId),
                $this->expectedVersion($request),
                (string) $request->input('reason', '')
            )
        );
    }

    public function units(Request $request, string $accountId, string $propertyId): JsonResponse
    {
        return ApiResponse::ok($request, $this->properties->units($this->ctx($request), $this->uuid($propertyId)));
    }

    public function createUnit(Request $request, string $accountId, string $propertyId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->properties->saveUnit($this->ctx($request), $this->uuid($propertyId), null, $request->all(), null),
            201
        );
    }

    public function editUnit(Request $request, string $accountId, string $propertyId, string $unitId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->properties->saveUnit(
                $this->ctx($request),
                $this->uuid($propertyId),
                $this->uuid($unitId),
                $request->all(),
                $this->expectedVersion($request)
            )
        );
    }

    public function deleteUnit(Request $request, string $accountId, string $propertyId, string $unitId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->properties->deleteUnit(
                $this->ctx($request),
                $this->uuid($propertyId),
                $this->uuid($unitId),
                $this->expectedVersion($request),
                (string) $request->input('reason', '')
            )
        );
    }

    public function ownership(Request $request, string $accountId, string $propertyId): JsonResponse
    {
        return ApiResponse::ok($request, $this->properties->ownership($this->ctx($request), $this->uuid($propertyId)));
    }

    public function ownershipOptions(Request $request, string $accountId, string $propertyId): JsonResponse
    {
        return ApiResponse::ok($request, $this->properties->ownershipOptions($this->ctx($request), $this->uuid($propertyId)));
    }

    public function draftOwnership(Request $request, string $accountId, string $propertyId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->properties->draftOwnership($this->ctx($request), $this->uuid($propertyId), null, $request->all(), null),
            201
        );
    }

    public function editOwnership(Request $request, string $accountId, string $propertyId, string $arrangementId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->properties->draftOwnership(
                $this->ctx($request),
                $this->uuid($propertyId),
                $this->uuid($arrangementId),
                $request->all(),
                $this->expectedVersion($request)
            )
        );
    }

    public function activateOwnership(Request $request, string $accountId, string $propertyId, string $arrangementId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->properties->activateOwnership(
                $this->ctx($request),
                $this->uuid($propertyId),
                $this->uuid($arrangementId),
                $request->all(),
                $this->expectedVersion($request)
            )
        );
    }

    public function reservations(Request $request, string $accountId, string $propertyId, string $unitId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->properties->reservations($this->ctx($request), $this->uuid($propertyId), $this->uuid($unitId))
        );
    }

    public function createReservation(Request $request, string $accountId, string $propertyId, string $unitId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->properties->createReservation($this->ctx($request), $this->uuid($propertyId), $this->uuid($unitId), $request->all()),
            201
        );
    }

    public function cancelReservation(Request $request, string $accountId, string $propertyId, string $unitId, string $reservationId): JsonResponse
    {
        return ApiResponse::ok(
            $request,
            $this->properties->cancelReservation(
                $this->ctx($request),
                $this->uuid($propertyId),
                $this->uuid($unitId),
                $this->uuid($reservationId),
                $this->expectedVersion($request),
                (string) $request->input('reason', '')
            )
        );
    }

    public function listParties(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->properties->listOwnershipParties($this->ctx($request)));
    }

    public function createParty(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->properties->createOwnershipParty($this->ctx($request), $request->all()), 201);
    }
}
