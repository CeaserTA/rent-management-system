<?php

namespace App\Services;

use App\Support\ApiProblem;
use App\Support\AuthContext;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ParkingService
{
    public function __construct(private readonly PropertiesService $properties) {}

    public function overview(AuthContext $ctx): array
    {
        if (!$ctx->accountId || $ctx->contextType !== 'membership') {
            throw ApiProblem::denied();
        }
        $buildings = DB::select(
            "SELECT p.id, p.name, p.currency, p.total_parking_slots, p.default_parking_rate,
                    COALESCE((SELECT SUM(b.slots_booked) FROM parking_bookings b WHERE b.account_id = p.account_id AND b.property_id = p.id AND b.status = 'active'), 0) AS booked_slots
             FROM properties p
             WHERE p.account_id = ? AND p.state <> 'archived'
             ORDER BY p.name ASC",
            [$ctx->accountId]
        );

        $bookings = DB::select(
            "SELECT b.id, b.property_id AS propertyId, p.name AS propertyName, p.currency,
                    b.tenant_id AS tenantId, t.full_name AS tenantName,
                    b.slots_booked AS slotsBooked, b.rate_per_slot AS ratePerSlot,
                    b.start_date AS startDate, b.end_date AS endDate, b.status, b.booked_by AS bookedBy,
                    b.remarks, b.created_at AS createdAt,
                    COALESCE((SELECT SUM(pp.amount) FROM parking_payments pp WHERE pp.account_id = b.account_id AND pp.booking_id = b.id), 0) AS totalPaid
             FROM parking_bookings b
             JOIN properties p ON p.account_id = b.account_id AND p.id = b.property_id
             JOIN tenants t ON t.account_id = b.account_id AND t.id = b.tenant_id
             WHERE b.account_id = ?
             ORDER BY b.created_at DESC LIMIT 200",
            [$ctx->accountId]
        );

        $payments = DB::select(
            "SELECT pp.id, pp.booking_id AS bookingId, pp.receipt_number AS receiptNumber,
                    pp.amount, pp.currency, pp.payment_date AS paymentDate, pp.period_label AS periodLabel,
                    pp.payment_method AS paymentMethod, pp.reference, pp.remarks,
                    t.full_name AS tenantName, p.name AS propertyName
             FROM parking_payments pp
             JOIN parking_bookings b ON b.account_id = pp.account_id AND b.id = pp.booking_id
             JOIN properties p ON p.account_id = b.account_id AND p.id = b.property_id
             JOIN tenants t ON t.account_id = b.account_id AND t.id = b.tenant_id
             WHERE pp.account_id = ?
             ORDER BY pp.payment_date DESC, pp.created_at DESC LIMIT 200",
            [$ctx->accountId]
        );

        $tenants = DB::select(
            "SELECT id, full_name AS fullName, COALESCE(email, '') AS email FROM tenants WHERE account_id = ? AND archived_at IS NULL ORDER BY full_name ASC LIMIT 200",
            [$ctx->accountId]
        );

        $mappedBuildings = array_map(fn ($b) => [
            'id' => $b->id,
            'name' => $b->name,
            'currency' => $b->currency,
            'totalSlots' => $b->total_parking_slots !== null ? (int) $b->total_parking_slots : 0,
            'totalParkingSlots' => $b->total_parking_slots !== null ? (int) $b->total_parking_slots : 0,
            'defaultParkingRate' => $b->default_parking_rate !== null ? (float) $b->default_parking_rate : null,
            'bookedSlots' => (int) $b->booked_slots,
            'availableSlots' => max(0, ((int) ($b->total_parking_slots ?? 0)) - ((int) $b->booked_slots)),
        ], $buildings);

        $mappedBookings = array_map(fn ($b) => [
            'id' => $b->id,
            'propertyId' => $b->propertyId,
            'propertyName' => $b->propertyName,
            'currency' => $b->currency,
            'tenantId' => $b->tenantId,
            'tenantName' => $b->tenantName,
            'slotsBooked' => (int) $b->slotsBooked,
            'ratePerSlot' => (float) $b->ratePerSlot,
            'monthlyTotal' => ((int) $b->slotsBooked) * ((float) $b->ratePerSlot),
            'startDate' => $b->startDate,
            'endDate' => $b->endDate,
            'status' => $b->status,
            'bookedBy' => $b->bookedBy ?? 'landlord',
            'remarks' => $b->remarks,
            'totalPaid' => (float) ($b->totalPaid ?? 0),
            'createdAt' => Carbon::parse($b->createdAt, 'UTC')->toISOString(),
        ], $bookings);

        $totalSlots = array_sum(array_column($mappedBuildings, 'totalSlots'));
        $totalSlotsBooked = array_sum(array_column($mappedBuildings, 'bookedSlots'));
        $activeBookings = count(array_filter($mappedBookings, fn ($b) => $b['status'] === 'active'));
        $monthlyRevenue = array_sum(array_map(
            fn ($b) => $b['status'] === 'active' ? $b['monthlyTotal'] : 0.0,
            $mappedBookings
        ));
        $primaryCurrency = $mappedBuildings[0]['currency'] ?? 'UGX';

        return [
            'summary' => [
                'activeBookings' => $activeBookings,
                'totalSlots' => $totalSlots,
                'totalSlotsBooked' => $totalSlotsBooked,
                'availableSlots' => max(0, $totalSlots - $totalSlotsBooked),
                'monthlyRevenue' => $monthlyRevenue,
                'currency' => $primaryCurrency,
            ],
            'buildings' => $mappedBuildings,
            'bookings' => $mappedBookings,
            'payments' => $payments,
            'tenants' => $tenants,
        ];
    }

    public function updateBuildingConfig(AuthContext $ctx, string $propertyId, array $input): array
    {
        $pid = strtolower($propertyId);
        if (!$this->properties->can($ctx, ['properties.manage'], $pid)) {
            throw ApiProblem::denied();
        }
        $slots = array_key_exists('totalParkingSlots', $input) ? ($input['totalParkingSlots'] !== null ? (int) $input['totalParkingSlots'] : null) : null;
        $rate = array_key_exists('defaultParkingRate', $input) ? ($input['defaultParkingRate'] !== null ? (float) $input['defaultParkingRate'] : null) : null;
        if (($slots !== null && $slots < 0) || ($rate !== null && $rate < 0)) {
            throw ApiProblem::bad('Parking slots and rate must be zero or positive.');
        }

        return DB::transaction(function () use ($ctx, $pid, $slots, $rate) {
            $prop = DB::selectOne("SELECT id, timezone FROM properties WHERE account_id = ? AND id = ? AND state <> 'archived' FOR UPDATE", [$ctx->accountId, $pid]);
            if (!$prop) {
                throw ApiProblem::missing();
            }
            $today = Carbon::now($prop->timezone ?: 'Africa/Kampala')->format('Y-m-d');
            DB::statement('SET @app_property_timezone = ?, @app_property_local_date = ?', [$prop->timezone ?: 'Africa/Kampala', $today]);
            DB::update(
                'UPDATE properties SET total_parking_slots = ?, default_parking_rate = ?, version = version + 1 WHERE account_id = ? AND id = ?',
                [$slots, $rate, $ctx->accountId, $pid]
            );
            return ['id' => $pid, 'totalParkingSlots' => $slots, 'defaultParkingRate' => $rate];
        });
    }

    public function createBooking(AuthContext $ctx, array $input): array
    {
        $pid = strtolower((string) ($input['propertyId'] ?? ''));
        $tid = strtolower((string) ($input['tenantId'] ?? ''));
        $slots = (int) ($input['slotsBooked'] ?? 0);
        $startDate = (string) ($input['startDate'] ?? '');
        if (!Str::isUuid($pid) || !Str::isUuid($tid) || $slots < 1 || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $startDate)) {
            throw ApiProblem::bad('Provide building, tenant, positive slots, and start date.');
        }
        if (!$this->properties->can($ctx, ['properties.manage'], $pid)) {
            throw ApiProblem::denied();
        }

        return DB::transaction(function () use ($ctx, $pid, $tid, $slots, $startDate, $input) {
            $prop = DB::selectOne("SELECT id, total_parking_slots, default_parking_rate FROM properties WHERE account_id = ? AND id = ? AND state <> 'archived' FOR UPDATE", [$ctx->accountId, $pid]);
            if (!$prop) {
                throw ApiProblem::missing();
            }
            $booked = DB::selectOne("SELECT COALESCE(SUM(slots_booked), 0) AS n FROM parking_bookings WHERE account_id = ? AND property_id = ? AND status = 'active'", [$ctx->accountId, $pid]);
            $available = ((int) ($prop->total_parking_slots ?? 0)) - ((int) ($booked->n ?? 0));
            if ($slots > $available) {
                throw ApiProblem::conflict("Only {$available} parking slot(s) available for this building.");
            }
            $rate = isset($input['ratePerSlot']) ? (float) $input['ratePerSlot'] : (float) ($prop->default_parking_rate ?? 0);
            $id = (string) Str::uuid();
            DB::insert(
                "INSERT INTO parking_bookings(id, account_id, property_id, tenant_id, slots_booked, rate_per_slot, start_date, end_date, status, remarks, created_by)
                 VALUES(?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)",
                [$id, $ctx->accountId, $pid, $tid, $slots, $rate, $startDate, $input['endDate'] ?? null, $input['remarks'] ?? null, $ctx->userId]
            );
            return ['id' => $id, 'status' => 'active', 'slotsBooked' => $slots, 'ratePerSlot' => $rate];
        });
    }

    public function updateBooking(AuthContext $ctx, string $bookingId, array $input): array
    {
        $bid = strtolower($bookingId);
        $status = (string) ($input['status'] ?? '');
        if (!in_array($status, ['ended', 'cancelled'], true)) {
            throw ApiProblem::bad('Status must be ended or cancelled.');
        }
        return DB::transaction(function () use ($ctx, $bid, $status, $input) {
            $row = DB::selectOne('SELECT id, property_id FROM parking_bookings WHERE account_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $bid]);
            if (!$row) {
                throw ApiProblem::missing();
            }
            if (!$this->properties->can($ctx, ['properties.manage'], $row->property_id)) {
                throw ApiProblem::denied();
            }
            DB::update(
                'UPDATE parking_bookings SET status = ?, remarks = COALESCE(?, remarks) WHERE account_id = ? AND id = ?',
                [$status, $input['remarks'] ?? null, $ctx->accountId, $bid]
            );
            return ['id' => $bid, 'status' => $status];
        });
    }
}
