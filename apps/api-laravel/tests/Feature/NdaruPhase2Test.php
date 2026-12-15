<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class NdaruPhase2Test extends TestCase
{
    private const ORIGIN = 'http://127.0.0.1:8000';

    private function apiHeaders(?string $token = null, array $extra = []): array
    {
        return array_merge([
            'Origin' => self::ORIGIN,
            'Accept' => 'application/json',
        ], $token ? ['Authorization' => 'Bearer ' . $token] : [], $extra);
    }

    private function bootstrapOrg(): array
    {
        $suffix = substr((string) Str::uuid(), 0, 8);
        $email = "phase2-sa-{$suffix}@ndaru.test";
        $password = 'NdaruPhase2Pass!2026';

        $buffer = new \Symfony\Component\Console\Output\BufferedOutput();
        $exit = Artisan::call('ndaru:bootstrap', [
            '--create' => true,
            '--super-admin-email' => $email,
            '--super-admin-name' => 'Phase2 Super Admin',
            '--super-admin-password' => $password,
        ], $buffer);
        $rawOut = trim($buffer->fetch());
        $this->assertSame(0, $exit, 'ndaru:bootstrap --create failed: ' . $rawOut);
        $created = json_decode(substr($rawOut, strpos($rawOut, '{'), strrpos($rawOut, '}') - strpos($rawOut, '{') + 1), true, 512, JSON_THROW_ON_ERROR);

        return [
            'accountId' => $created['organizationId'],
            'email' => $email,
            'password' => $password,
        ];
    }

    private function loginAndSelect(string $email, string $password, string $accountId): string
    {
        $login = $this->postJson('/api/v1/auth/login', [
            'email' => $email,
            'password' => $password,
        ], $this->apiHeaders());
        $login->assertStatus(200);
        $baseToken = $login->json('data.accessToken');
        $ctx = collect($login->json('data.contexts'))
            ->first(fn ($c) => $c['accountId'] === $accountId && $c['contextType'] === 'membership');
        $this->assertNotNull($ctx);

        $sel = $this->postJson('/api/v1/auth/active-account', [
            'accountId' => $ctx['accountId'],
            'contextType' => $ctx['contextType'],
            'contextId' => $ctx['contextId'],
        ], $this->apiHeaders($baseToken));
        $sel->assertStatus(200);
        return (string) $sel->json('data.accessToken');
    }

    public function test_buildings_ownership_rooms_reservations_and_parking_lifecycle(): void
    {
        $fx = $this->bootstrapOrg();
        $acct = $fx['accountId'];
        $token = $this->loginAndSelect($fx['email'], $fx['password'], $acct);

        // 1. Capabilities
        $cap = $this->getJson("/api/v1/accounts/{$acct}/properties/capabilities", $this->apiHeaders($token));
        $cap->assertStatus(200)->assertJsonPath('data.createProperty', true);

        // 2. Create building with sole-owner auto-activation
        $createA = $this->postJson("/api/v1/accounts/{$acct}/properties", [
            'name' => 'Kololo Heights',
            'propertyType' => 'apartment_building',
            'addressLine1' => 'Plot 12 Kololo Hill',
            'city' => 'Kampala',
            'district' => 'Central',
            'countryCode' => 'UG',
            'currency' => 'UGX',
            'timezone' => 'Africa/Kampala',
            'totalFloors' => 4,
            'totalParkingSlots' => 10,
            'autoActivateSoleOwner' => true,
        ], $this->apiHeaders($token));
        $createA->assertStatus(201)
            ->assertJsonPath('data.name', 'Kololo Heights')
            ->assertJsonPath('data.state', 'active')
            ->assertJsonPath('data.ownershipMode', 'sole');
        $buildingA = $createA->json('data.id');
        $versionA = $createA->json('data.version');

        // 3. Edit building with optimistic locking
        $editPayload = [
            'name' => 'Kololo Heights Annex',
            'propertyType' => 'apartment_building',
            'addressLine1' => 'Plot 12 Kololo Hill',
            'city' => 'Kampala',
            'district' => 'Central',
            'countryCode' => 'UG',
            'currency' => 'UGX',
            'timezone' => 'Africa/Kampala',
            'totalFloors' => 5,
            'totalParkingSlots' => 12,
        ];
        $staleEdit = $this->postJson("/api/v1/accounts/{$acct}/properties/{$buildingA}", $editPayload, $this->apiHeaders($token, ['If-Match' => (string) ($versionA + 99)]));
        $this->assertTrue(in_array($staleEdit->status(), [409, 412], true));

        $goodEdit = $this->postJson("/api/v1/accounts/{$acct}/properties/{$buildingA}", $editPayload, $this->apiHeaders($token, ['If-Match' => (string) $versionA]));
        $goodEdit->assertStatus(200)
            ->assertJsonPath('data.name', 'Kololo Heights Annex')
            ->assertJsonPath('data.totalFloors', 5)
            ->assertJsonPath('data.totalParkingSlots', 12);

        // 4. Add rooms (Apartment + Shop)
        $room1 = $this->postJson("/api/v1/accounts/{$acct}/properties/{$buildingA}/units", [
            'name' => 'A-101',
            'roomType' => 'apartment',
            'floorWing' => 'Floor 1',
            'bedrooms' => 2,
            'bathrooms' => '2',
            'baseRent' => '1500000',
            'defaultDeposit' => '1500000',
        ], $this->apiHeaders($token));
        $room1->assertStatus(201)->assertJsonPath('data.name', 'A-101');
        $unit1Id = $room1->json('data.id');
        $unit1Ver = $room1->json('data.version');

        $room2 = $this->postJson("/api/v1/accounts/{$acct}/properties/{$buildingA}/units", [
            'name' => 'S-01',
            'roomType' => 'shop',
            'floorWing' => 'Ground',
            'baseRent' => '900000',
            'defaultDeposit' => '900000',
        ], $this->apiHeaders($token));
        $room2->assertStatus(201)->assertJsonPath('data.roomType', 'shop');
        $unit2Id = $room2->json('data.id');
        $unit2Ver = $room2->json('data.version');

        // Edit room 1
        $editRoom1 = $this->postJson("/api/v1/accounts/{$acct}/properties/{$buildingA}/units/{$unit1Id}", [
            'name' => 'A-101',
            'roomType' => 'apartment',
            'floorWing' => 'Floor 1',
            'bedrooms' => 3,
            'bathrooms' => '2',
            'baseRent' => '1800000',
            'defaultDeposit' => '1500000',
        ], $this->apiHeaders($token, ['If-Match' => (string) $unit1Ver]));
        $editRoom1->assertStatus(200)->assertJsonPath('data.bedrooms', 3);

        // Cross-building Rooms list
        $roomsList = $this->getJson("/api/v1/accounts/{$acct}/properties/rooms?search=A-101", $this->apiHeaders($token));
        $roomsList->assertStatus(200)
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.items.0.name', 'A-101')
            ->assertJsonPath('data.items.0.propertyName', 'Kololo Heights Annex');

        // Reservations create & cancel
        $resCreate = $this->postJson("/api/v1/accounts/{$acct}/properties/{$buildingA}/units/{$unit1Id}/reservations", [
            'startOn' => '2027-01-01',
            'endExclusive' => '2028-01-01',
            'expiresAt' => '2026-12-25T23:59:59Z',
            'reason' => 'Holding for January intake',
        ], $this->apiHeaders($token));
        $resCreate->assertStatus(201)->assertJsonPath('data.state', 'active');
        $resId = $resCreate->json('data.id');
        $resVer = $resCreate->json('data.version');

        $resList = $this->getJson("/api/v1/accounts/{$acct}/properties/{$buildingA}/units/{$unit1Id}/reservations", $this->apiHeaders($token));
        $resList->assertStatus(200)->assertJsonCount(1, 'data');

        $resCancel = $this->postJson("/api/v1/accounts/{$acct}/properties/{$buildingA}/units/{$unit1Id}/reservations/{$resId}/cancel", [
            'reason' => 'Prospect withdrew',
        ], $this->apiHeaders($token, ['If-Match' => (string) $resVer]));
        $resCancel->assertStatus(200)->assertJsonPath('data.state', 'cancelled');

        // Retired archive routes return 410 Gone
        $this->postJson("/api/v1/accounts/{$acct}/properties/{$buildingA}/archive", [], $this->apiHeaders($token))
            ->assertStatus(410);
        $this->postJson("/api/v1/accounts/{$acct}/properties/{$buildingA}/units/{$unit2Id}/archive", [], $this->apiHeaders($token))
            ->assertStatus(410);

        // Delete room 2 succeeds; delete building A fails because room 1 exists
        $this->postJson("/api/v1/accounts/{$acct}/properties/{$buildingA}/units/{$unit2Id}/delete", [
            'reason' => 'Removed test shop unit',
        ], $this->apiHeaders($token, ['If-Match' => (string) $unit2Ver]))->assertStatus(200);

        $latestA = $this->getJson("/api/v1/accounts/{$acct}/properties/{$buildingA}", $this->apiHeaders($token));
        $this->postJson("/api/v1/accounts/{$acct}/properties/{$buildingA}/delete", [
            'reason' => 'Should be blocked',
        ], $this->apiHeaders($token, ['If-Match' => (string) $latestA->json('data.version')]))
            ->assertStatus(409);

        // 5. Draft building + Joint 60/40 ownership + activate
        $createDraft = $this->postJson("/api/v1/accounts/{$acct}/properties", [
            'name' => 'Ntinda Plaza',
            'propertyType' => 'commercial',
            'addressLine1' => 'Plot 7 Ntinda Road',
            'city' => 'Kampala',
            'district' => 'Nakawa',
            'countryCode' => 'UG',
            'currency' => 'UGX',
            'timezone' => 'Africa/Kampala',
            'totalFloors' => 3,
            'totalParkingSlots' => 6,
            'autoActivateSoleOwner' => false,
        ], $this->apiHeaders($token));
        $createDraft->assertStatus(201)->assertJsonPath('data.state', 'draft');
        $buildingB = $createDraft->json('data.id');
        $verB = $createDraft->json('data.version');

        $landlordPartyId = $cap->json('data.landlordPartyId');
        $this->assertNotEmpty($landlordPartyId);
        $p2 = $this->postJson("/api/v1/accounts/{$acct}/ownership-parties", [
            'partyType' => 'organization',
            'legalName' => 'Ndaru Holdings Ltd',
        ], $this->apiHeaders($token))->assertStatus(201)->json('data.id');

        $arrDraft = $this->postJson("/api/v1/accounts/{$acct}/properties/{$buildingB}/ownership", [
            'effectiveFrom' => '2026-12-01',
            'shares' => [
                ['partyId' => $landlordPartyId, 'percentage' => 60],
                ['partyId' => $p2, 'percentage' => 40],
            ],
        ], $this->apiHeaders($token));
        $arrDraft->assertStatus(201)->assertJsonPath('data.state', 'draft');
        $arrId = $arrDraft->json('data.id');
        $arrVer = $arrDraft->json('data.version');

        $this->postJson("/api/v1/accounts/{$acct}/properties/{$buildingB}/ownership/{$arrId}/activate", [
            'reason' => 'Confirmed signed agreement',
        ], $this->apiHeaders($token, ['If-Match' => (string) $arrVer]))
            ->assertStatus(200)
            ->assertJsonPath('data.state', 'active');

        $this->postJson("/api/v1/accounts/{$acct}/properties/{$buildingB}/activate", [], $this->apiHeaders($token, ['If-Match' => (string) $verB]))
            ->assertStatus(200)
            ->assertJsonPath('data.state', 'active');

        // 6. Parking overview & building config update
        $park = $this->getJson("/api/v1/accounts/{$acct}/parking", $this->apiHeaders($token));
        $park->assertStatus(200);
        $totalSlots = collect($park->json('data.buildings'))->sum('totalParkingSlots');
        $this->assertSame(18, $totalSlots);

        $updPark = $this->patchJson("/api/v1/accounts/{$acct}/parking/buildings/{$buildingB}", [
            'totalParkingSlots' => 20,
            'defaultParkingRate' => 150000,
        ], $this->apiHeaders($token));
        $updPark->assertStatus(200)->assertJsonPath('data.totalParkingSlots', 20);

        // 7. Delete empty draft building succeeds
        $createEmpty = $this->postJson("/api/v1/accounts/{$acct}/properties", [
            'name' => 'Temp Draft Building',
            'propertyType' => 'single_family',
            'addressLine1' => 'Plot 99',
            'city' => 'Kampala',
            'district' => 'Central',
            'countryCode' => 'UG',
            'currency' => 'UGX',
            'timezone' => 'Africa/Kampala',
            'autoActivateSoleOwner' => false,
        ], $this->apiHeaders($token))->assertStatus(201);
        $this->postJson("/api/v1/accounts/{$acct}/properties/" . $createEmpty->json('data.id') . '/delete', [
            'reason' => 'Created by mistake',
        ], $this->apiHeaders($token, ['If-Match' => (string) $createEmpty->json('data.version')]))
            ->assertStatus(200)
            ->assertJsonPath('data.deleted', true);
    }

    public function test_per_building_rbac_enforces_manager_vs_staff_vs_unassigned(): void
    {
        $fx = $this->bootstrapOrg();
        $acct = $fx['accountId'];
        $saToken = $this->loginAndSelect($fx['email'], $fx['password'], $acct);

        // Create 3 buildings: A (Manager), B (Staff), C (Unassigned)
        $mkB = function (string $name) use ($acct, $saToken): string {
            $res = $this->postJson("/api/v1/accounts/{$acct}/properties", [
                'name' => $name,
                'propertyType' => 'apartment_building',
                'addressLine1' => "Plot {$name}",
                'city' => 'Kampala',
                'district' => 'Central',
                'countryCode' => 'UG',
                'currency' => 'UGX',
                'timezone' => 'Africa/Kampala',
                'autoActivateSoleOwner' => true,
            ], $this->apiHeaders($saToken));
            $res->assertStatus(201);
            return (string) $res->json('data.id');
        };
        $bA = $mkB('Building A');
        $bB = $mkB('Building B');
        $bC = $mkB('Building C');

        // Invite multi-role user
        $userEmail = 'multi-role-' . substr((string) Str::uuid(), 0, 8) . '@ndaru.test';
        $invite = $this->postJson("/api/v1/accounts/{$acct}/ndaru-users", [
            'displayName' => 'Multi Role User',
            'email' => $userEmail,
            'isSuperAdmin' => false,
            'defaultPropertyId' => $bA,
            'assignments' => [
                ['propertyId' => $bA, 'buildingRole' => 'manager', 'isPrimary' => true],
                ['propertyId' => $bB, 'buildingRole' => 'staff', 'isPrimary' => false],
            ],
        ], $this->apiHeaders($saToken));
        $invite->assertStatus(201);
        $rawToken = $invite->json('data.testToken');

        $this->postJson('/api/v1/invitations/accept', [
            'token' => $rawToken,
            'password' => 'MultiRolePass!2026',
        ], $this->apiHeaders())->assertStatus(200);

        $userToken = $this->loginAndSelect($userEmail, 'MultiRolePass!2026', $acct);

        // List properties -> only A and B visible, never C
        $list = $this->getJson("/api/v1/accounts/{$acct}/properties", $this->apiHeaders($userToken));
        $list->assertStatus(200);
        $visibleIds = collect($list->json('data.items'))->pluck('id')->all();
        $this->assertContains($bA, $visibleIds);
        $this->assertContains($bB, $visibleIds);
        $this->assertNotContains($bC, $visibleIds);

        // Building A (Manager): can create unit
        $this->postJson("/api/v1/accounts/{$acct}/properties/{$bA}/units", [
            'name' => 'M-101',
            'roomType' => 'apartment',
            'baseRent' => '1000000',
            'defaultDeposit' => '1000000',
        ], $this->apiHeaders($userToken))->assertStatus(201);

        // Building B (Staff): can read detail, cannot create unit
        $this->getJson("/api/v1/accounts/{$acct}/properties/{$bB}", $this->apiHeaders($userToken))->assertStatus(200);
        $this->postJson("/api/v1/accounts/{$acct}/properties/{$bB}/units", [
            'name' => 'S-101',
            'roomType' => 'apartment',
            'baseRent' => '1000000',
            'defaultDeposit' => '1000000',
        ], $this->apiHeaders($userToken))->assertStatus(403);

        // Building C (Unassigned): direct GET and POST both 403
        $this->getJson("/api/v1/accounts/{$acct}/properties/{$bC}", $this->apiHeaders($userToken))->assertStatus(403);
        $this->postJson("/api/v1/accounts/{$acct}/properties/{$bC}/units", [
            'name' => 'X-101',
            'roomType' => 'apartment',
            'baseRent' => '1000000',
            'defaultDeposit' => '1000000',
        ], $this->apiHeaders($userToken))->assertStatus(403);
    }
}
