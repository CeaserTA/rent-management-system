<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\ParkingService;
use App\Support\ApiProblem;
use App\Support\ApiResponse;
use App\Support\AuthContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class ParkingController extends Controller
{
    public function __construct(private readonly ParkingService $parking) {}

    private function ctx(Request $request): AuthContext
    {
        return $request->attributes->get('authContext');
    }

    public function overview(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->parking->overview($this->ctx($request)));
    }

    public function updateBuilding(Request $request, string $accountId, string $propertyId): JsonResponse
    {
        if (!Str::isUuid($propertyId)) {
            throw ApiProblem::bad('Invalid building ID.');
        }
        return ApiResponse::ok($request, $this->parking->updateBuildingConfig($this->ctx($request), $propertyId, $request->all()));
    }

    public function createBooking(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->parking->createBooking($this->ctx($request), $request->all()), 201);
    }

    public function updateBooking(Request $request, string $accountId, string $id): JsonResponse
    {
        if (!Str::isUuid($id)) {
            throw ApiProblem::bad('Invalid booking ID.');
        }
        return ApiResponse::ok($request, $this->parking->updateBooking($this->ctx($request), $id, $request->all()));
    }
}
