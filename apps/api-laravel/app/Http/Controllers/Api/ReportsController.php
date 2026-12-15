<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\ReportsService;
use App\Support\ApiResponse;
use App\Support\AuthContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class ReportsController extends Controller
{
    public function __construct(private readonly ReportsService $reports) {}

    private function ctx(Request $request): AuthContext
    {
        return $request->attributes->get('authContext');
    }

    public function dashboard(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->reports->dashboard($this->ctx($request), $request->query()));
    }

    public function dashboardTasks(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->reports->dashboardTasks($this->ctx($request), $request->query()));
    }

    public function rentalSummary(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->reports->rentalSummary($this->ctx($request), $request->query()));
    }

    public function overdueInvoices(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->reports->overdueInvoices($this->ctx($request), $request->query()));
    }

    public function tenantBalances(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->reports->tenantBalances($this->ctx($request), $request->query()));
    }

    public function essential(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->reports->essentialReport($this->ctx($request), $request->query()));
    }

    public function ownershipShares(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->reports->ownershipShares($this->ctx($request), $request->query()));
    }

    public function taxSummary(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->reports->taxSummary($this->ctx($request), $request->query()));
    }

    public function performance(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->reports->propertyPerformance($this->ctx($request), $request->query()));
    }

    public function listIssued(Request $request): JsonResponse
    {
        return ApiResponse::ok($request, $this->reports->listIssued($this->ctx($request)));
    }

    public function export(Request $request): Response
    {
        $out = $this->reports->exportCsv($this->ctx($request), $request->query());
        return response($out['content'], 200)
            ->header('Content-Type', $out['contentType'])
            ->header('Content-Disposition', 'attachment; filename="' . $out['filename'] . '"')
            ->header('Cache-Control', 'no-store')
            ->header('X-Export-SHA256', $out['sha256']);
    }
}
