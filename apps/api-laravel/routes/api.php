<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\BillingController;
use App\Http\Controllers\Api\ExpensesController;
use App\Http\Controllers\Api\FilesController;
use App\Http\Controllers\Api\FoundationController;
use App\Http\Controllers\Api\HealthController;
use App\Http\Controllers\Api\LeasesController;
use App\Http\Controllers\Api\NotificationsController;
use App\Http\Controllers\Api\ParkingController;
use App\Http\Controllers\Api\PaymentsController;
use App\Http\Controllers\Api\PropertiesController;
use App\Http\Controllers\Api\ReportsController;
use App\Http\Controllers\Api\TenantsController;
use App\Support\ApiProblem;
use Illuminate\Support\Facades\Route;

$retired = fn (string $msg = 'This endpoint has been retired.') => function () use ($msg) {
    throw ApiProblem::gone($msg);
};

Route::prefix('v1')->group(function () use ($retired) {
    // Health
    Route::get('/health/live', [HealthController::class, 'live']);
    Route::get('/health/ready', [HealthController::class, 'ready']);

    // Public Auth
    Route::get('/auth/csrf', [AuthController::class, 'csrf']);
    Route::post('/auth/login', [AuthController::class, 'login']);
    Route::post('/auth/refresh', [AuthController::class, 'refresh']);
    Route::post('/auth/logout', [AuthController::class, 'logout']);
    Route::post('/auth/recovery/request', [AuthController::class, 'requestRecovery']);

    // Public Invitations
    Route::post('/invitations/inspect', [FoundationController::class, 'inspectInvitation']);
    Route::post('/invitations/accept', [FoundationController::class, 'acceptInvitation']);

    // Public ticket-authenticated private file content upload/download
    Route::put('/accounts/{accountId}/files/{id}/content', [FilesController::class, 'uploadContent']);
    Route::get('/accounts/{accountId}/files/{id}/content', [FilesController::class, 'downloadContent']);

    // Retired SaaS endpoints (CR-012) -> consistent 410 Gone
    Route::post('/auth/signup', $retired('Self-service signup has been retired. Ask a Ndaru Rentals Super Admin for an invitation.'));
    Route::any('/public/{any}', $retired('Public SaaS endpoints have been retired.'))->where('any', '.*');
    Route::any('/platform/{any}', $retired('Platform administration console has been retired.'))->where('any', '.*');
    Route::any('/accounts/{accountId}/subscription', $retired('Commercial subscriptions have been retired.'));
    Route::any('/accounts/{accountId}/support-messages', $retired('SaaS support ticketing has been retired.'));
    Route::any('/accounts/{accountId}/support-messages/{any}', $retired('SaaS support ticketing has been retired.'))->where('any', '.*');

    // Authenticated routes
    Route::middleware('ndaru.auth')->group(function () use ($retired) {
        Route::get('/auth/me', [AuthController::class, 'me']);
        Route::get('/auth/sessions', [AuthController::class, 'sessions']);
        Route::post('/auth/sessions/{id}/revoke', [AuthController::class, 'revokeSession']);
        Route::post('/auth/active-account', [AuthController::class, 'selectAccount']);
        Route::patch('/auth/profile', [AuthController::class, 'updateProfile']);
        Route::post('/auth/password', [AuthController::class, 'changePassword']);

        Route::get('/accounts', [FoundationController::class, 'accounts']);
        Route::get('/accounts/{accountId}/foundation', [FoundationController::class, 'foundation']);
        Route::get('/accounts/{accountId}/foundation/resources', [FoundationController::class, 'resources']);
        Route::get('/accounts/{accountId}/audit-events', [FoundationController::class, 'auditEvents']);
        Route::get('/accounts/{accountId}/capabilities', [FoundationController::class, 'capabilities']);
        Route::get('/accounts/{accountId}/profile', [FoundationController::class, 'accountProfile']);

        // Ndaru Rentals Users & per-building roles (Super Admin)
        Route::get('/accounts/{accountId}/ndaru-users', [FoundationController::class, 'listNdaruUsers']);
        Route::post('/accounts/{accountId}/ndaru-users', [FoundationController::class, 'createNdaruUser']);
        Route::post('/accounts/{accountId}/ndaru-users/{id}/access', [FoundationController::class, 'updateNdaruUserAccess']);
        Route::post('/accounts/{accountId}/ndaru-users/{id}/deactivate', [FoundationController::class, 'deactivateNdaruUser']);

        // Phase 2: Buildings, Rooms, Ownership & Reservations
        Route::get('/accounts/{accountId}/properties/capabilities', [PropertiesController::class, 'capabilities']);
        Route::get('/accounts/{accountId}/properties/rooms', [PropertiesController::class, 'rooms']);
        Route::get('/accounts/{accountId}/properties', [PropertiesController::class, 'list']);
        Route::post('/accounts/{accountId}/properties', [PropertiesController::class, 'create']);
        Route::get('/accounts/{accountId}/properties/{propertyId}', [PropertiesController::class, 'detail']);
        Route::post('/accounts/{accountId}/properties/{propertyId}', [PropertiesController::class, 'edit']);
        Route::post('/accounts/{accountId}/properties/{propertyId}/activate', [PropertiesController::class, 'activate']);
        Route::post('/accounts/{accountId}/properties/{propertyId}/archive', $retired('Building archiving has been retired.'));
        Route::post('/accounts/{accountId}/properties/{propertyId}/delete', [PropertiesController::class, 'deleteProperty']);

        Route::get('/accounts/{accountId}/properties/{propertyId}/units', [PropertiesController::class, 'units']);
        Route::post('/accounts/{accountId}/properties/{propertyId}/units', [PropertiesController::class, 'createUnit']);
        Route::post('/accounts/{accountId}/properties/{propertyId}/units/{unitId}', [PropertiesController::class, 'editUnit']);
        Route::post('/accounts/{accountId}/properties/{propertyId}/units/{unitId}/archive', $retired('Room archiving has been retired.'));
        Route::post('/accounts/{accountId}/properties/{propertyId}/units/{unitId}/delete', [PropertiesController::class, 'deleteUnit']);

        Route::get('/accounts/{accountId}/properties/{propertyId}/ownership', [PropertiesController::class, 'ownership']);
        Route::get('/accounts/{accountId}/properties/{propertyId}/ownership-options', [PropertiesController::class, 'ownershipOptions']);
        Route::post('/accounts/{accountId}/properties/{propertyId}/ownership', [PropertiesController::class, 'draftOwnership']);
        Route::post('/accounts/{accountId}/properties/{propertyId}/ownership/{arrangementId}', [PropertiesController::class, 'editOwnership']);
        Route::post('/accounts/{accountId}/properties/{propertyId}/ownership/{arrangementId}/activate', [PropertiesController::class, 'activateOwnership']);

        Route::get('/accounts/{accountId}/properties/{propertyId}/units/{unitId}/reservations', [PropertiesController::class, 'reservations']);
        Route::post('/accounts/{accountId}/properties/{propertyId}/units/{unitId}/reservations', [PropertiesController::class, 'createReservation']);
        Route::post('/accounts/{accountId}/properties/{propertyId}/units/{unitId}/reservations/{reservationId}/cancel', [PropertiesController::class, 'cancelReservation']);

        Route::get('/accounts/{accountId}/ownership-parties', [PropertiesController::class, 'listParties']);
        Route::post('/accounts/{accountId}/ownership-parties', [PropertiesController::class, 'createParty']);

        // Phase 2: Parking
        Route::get('/accounts/{accountId}/parking', [ParkingController::class, 'overview']);
        Route::patch('/accounts/{accountId}/parking/buildings/{propertyId}', [ParkingController::class, 'updateBuilding']);
        Route::post('/accounts/{accountId}/parking/bookings', [ParkingController::class, 'createBooking']);
        Route::patch('/accounts/{accountId}/parking/bookings/{id}', [ParkingController::class, 'updateBooking']);

        // Phase 3: Tenants & Tenant Portal
        Route::get('/accounts/{accountId}/tenants/capabilities', [TenantsController::class, 'capabilities']);
        Route::get('/accounts/{accountId}/tenants', [TenantsController::class, 'list']);
        Route::post('/accounts/{accountId}/tenants', [TenantsController::class, 'create']);
        Route::get('/accounts/{accountId}/tenants/{tenantId}', [TenantsController::class, 'detail']);
        Route::post('/accounts/{accountId}/tenants/{tenantId}', [TenantsController::class, 'edit']);
        Route::post('/accounts/{accountId}/tenants/{tenantId}/state', [TenantsController::class, 'changeState']);
        Route::post('/accounts/{accountId}/tenants/{tenantId}/archive', [TenantsController::class, 'archive']);
        Route::post('/accounts/{accountId}/tenants/{tenantId}/identifiers/reveal', [TenantsController::class, 'revealIdentifiers']);
        Route::get('/accounts/{accountId}/tenants/{tenantId}/identity-history', [TenantsController::class, 'identityHistory']);
        Route::post('/accounts/{accountId}/tenants/{tenantId}/identity', [TenantsController::class, 'recordIdentity']);
        Route::post('/accounts/{accountId}/tenants/{tenantId}/identity/{documentId}/reveal', [TenantsController::class, 'revealIdentity']);
        Route::get('/accounts/{accountId}/tenants/{tenantId}/identity-files', [TenantsController::class, 'identityFiles']);
        Route::post('/accounts/{accountId}/tenants/{tenantId}/identity-files', [TenantsController::class, 'attachIdentityFile']);
        Route::get('/accounts/{accountId}/tenants/{tenantId}/portal-access', [TenantsController::class, 'portalAccess']);
        Route::post('/accounts/{accountId}/tenants/{tenantId}/portal-invitations', [TenantsController::class, 'invitePortal']);
        Route::post('/accounts/{accountId}/tenants/{tenantId}/portal-access/revoke', [TenantsController::class, 'revokePortalAccess']);

        Route::get('/accounts/{accountId}/tenant-portal', [TenantsController::class, 'portalProfile']);
        Route::post('/accounts/{accountId}/tenant-portal', [TenantsController::class, 'editPortalProfile']);
        Route::post('/accounts/{accountId}/tenant-portal/{tenantId}', [TenantsController::class, 'editPortalProfile']);

        // Phase 3: Private Files (outside public_html)
        Route::get('/accounts/{accountId}/files', [FilesController::class, 'list']);
        Route::post('/accounts/{accountId}/files/upload-intents', [FilesController::class, 'intent']);
        Route::get('/accounts/{accountId}/files/{id}', [FilesController::class, 'inspect']);
        Route::post('/accounts/{accountId}/files/{id}/complete', [FilesController::class, 'complete']);
        Route::get('/accounts/{accountId}/files/{id}/download', [FilesController::class, 'download']);

        // Phase 3: Leases, Amendments, Documents & Move-out
        Route::get('/accounts/{accountId}/leases/capabilities', [LeasesController::class, 'capabilities']);
        Route::get('/accounts/{accountId}/leases/options', [LeasesController::class, 'options']);
        Route::get('/accounts/{accountId}/leases', [LeasesController::class, 'list']);
        Route::post('/accounts/{accountId}/leases', [LeasesController::class, 'create']);
        Route::get('/accounts/{accountId}/leases/{leaseId}', [LeasesController::class, 'detail']);
        Route::post('/accounts/{accountId}/leases/{leaseId}', [LeasesController::class, 'edit']);
        Route::post('/accounts/{accountId}/leases/{leaseId}/cancel', [LeasesController::class, 'cancel']);
        Route::post('/accounts/{accountId}/leases/{leaseId}/activate', [LeasesController::class, 'activate']);
        Route::post('/accounts/{accountId}/leases/{leaseId}/amendments', [LeasesController::class, 'amend']);
        Route::post('/accounts/{accountId}/leases/{leaseId}/schedule-preview', [LeasesController::class, 'schedulePreview']);
        Route::get('/accounts/{accountId}/leases/{leaseId}/documents', [LeasesController::class, 'documents']);
        Route::post('/accounts/{accountId}/leases/{leaseId}/documents', [LeasesController::class, 'attachDocument']);
        Route::get('/accounts/{accountId}/leases/{leaseId}/move-out', [LeasesController::class, 'moveOut']);
        Route::post('/accounts/{accountId}/leases/{leaseId}/move-out', [LeasesController::class, 'saveMoveOut']);

        // Phase 4: Rent Invoices & Billing
        Route::get('/accounts/{accountId}/invoices/capabilities', [BillingController::class, 'capabilities']);
        Route::get('/accounts/{accountId}/invoices', [BillingController::class, 'list']);
        Route::get('/accounts/{accountId}/invoices/{invoiceId}', [BillingController::class, 'detail']);
        Route::get('/accounts/{accountId}/invoices/{invoiceId}/calculation', [BillingController::class, 'calculation']);
        Route::post('/accounts/{accountId}/invoices/{invoiceId}/charges', [BillingController::class, 'addCharge']);
        Route::post('/accounts/{accountId}/invoices/{invoiceId}/correction-requests', [BillingController::class, 'requestCorrection']);
        Route::post('/accounts/{accountId}/invoices/{invoiceId}/correction-requests/{requestId}/decision', [BillingController::class, 'decideCorrection']);
        Route::get('/accounts/{accountId}/billing/runs', [BillingController::class, 'runs']);
        Route::post('/accounts/{accountId}/billing/run', [BillingController::class, 'runBatch']);
        Route::post('/accounts/{accountId}/leases/{leaseId}/billing', [BillingController::class, 'runForLease']);

        // Phase 4: Payments, Allocations, Receipt Reversals, Deposits & Move-out Financial Closure
        Route::get('/accounts/{accountId}/payments/record-options', [PaymentsController::class, 'recordOptions']);
        Route::get('/accounts/{accountId}/payments/record-context/{leaseId}', [PaymentsController::class, 'recordContext']);
        Route::get('/accounts/{accountId}/payments', [PaymentsController::class, 'list']);
        Route::post('/accounts/{accountId}/payments/cash', [PaymentsController::class, 'recordCash']);
        Route::post('/accounts/{accountId}/payments/reverse', [PaymentsController::class, 'reverse']);
        Route::get('/accounts/{accountId}/payments/{paymentId}', [PaymentsController::class, 'detail']);

        Route::get('/accounts/{accountId}/deposits/leases/{leaseId}', [PaymentsController::class, 'depositSummary']);
        Route::post('/accounts/{accountId}/deposits/entries', [PaymentsController::class, 'recordDepositEntry']);

        Route::post('/accounts/{accountId}/move-outs/leases/{leaseId}/complete', [PaymentsController::class, 'completeMoveOut']);

        // Phase 5: Expenses & Approvals
        Route::get('/accounts/{accountId}/expenses/summary', [ExpensesController::class, 'summary']);
        Route::get('/accounts/{accountId}/expenses', [ExpensesController::class, 'list']);
        Route::post('/accounts/{accountId}/expenses', [ExpensesController::class, 'create']);
        Route::get('/accounts/{accountId}/expenses/{id}', [ExpensesController::class, 'getById']);
        Route::post('/accounts/{accountId}/expenses/{id}/decision', [ExpensesController::class, 'decide']);
        Route::post('/accounts/{accountId}/expenses/{id}/reverse', [ExpensesController::class, 'reverse']);

        // Phase 5: Reports, Dashboard KPIs, Tasks & Exports
        Route::get('/accounts/{accountId}/reports/dashboard/tasks', [ReportsController::class, 'dashboardTasks']);
        Route::get('/accounts/{accountId}/reports/dashboard', [ReportsController::class, 'dashboard']);
        Route::get('/accounts/{accountId}/reports/essential', [ReportsController::class, 'essential']);
        Route::get('/accounts/{accountId}/reports/rental-summary', [ReportsController::class, 'rentalSummary']);
        Route::get('/accounts/{accountId}/reports/ownership-shares', [ReportsController::class, 'ownershipShares']);
        Route::get('/accounts/{accountId}/reports/tax-summary', [ReportsController::class, 'taxSummary']);
        Route::get('/accounts/{accountId}/reports/performance', [ReportsController::class, 'performance']);
        Route::get('/accounts/{accountId}/reports/overdue-invoices', [ReportsController::class, 'overdueInvoices']);
        Route::get('/accounts/{accountId}/reports/tenant-balances', [ReportsController::class, 'tenantBalances']);
        Route::get('/accounts/{accountId}/reports/issued', [ReportsController::class, 'listIssued']);
        Route::post('/accounts/{accountId}/reports/issued', $retired('Saving locked report copies has been retired.'));
        Route::get('/accounts/{accountId}/reports/export', [ReportsController::class, 'export']);

        // Phase 5: SMS Notifications & Reminders
        Route::get('/accounts/{accountId}/notifications/config', [NotificationsController::class, 'getConfig']);
        Route::put('/accounts/{accountId}/notifications/config', [NotificationsController::class, 'updateConfig']);
        Route::get('/accounts/{accountId}/notifications', [NotificationsController::class, 'list']);
        Route::post('/accounts/{accountId}/notifications/manual', [NotificationsController::class, 'sendManual']);
        Route::post('/accounts/{accountId}/notifications/evaluate-reminders', [NotificationsController::class, 'evaluateReminders']);
        Route::post('/accounts/{accountId}/notifications/{id}/retry', [NotificationsController::class, 'retry']);
    });
});
