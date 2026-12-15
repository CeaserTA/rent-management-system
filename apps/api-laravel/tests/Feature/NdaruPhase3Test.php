<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Str;
use Tests\TestCase;

class NdaruPhase3Test extends TestCase
{
    private const ORIGIN = 'http://127.0.0.1:8000';

    private function apiHeaders(?string $token = null, array $extra = []): array
    {
        return array_merge([
            'Origin' => self::ORIGIN,
            'Accept' => 'application/json',
        ], $token ? ['Authorization' => 'Bearer ' . $token] : [], $extra);
    }

    private function bootstrapAndLogin(): array
    {
        $suffix = substr((string) Str::uuid(), 0, 8);
        $email = "phase3-sa-{$suffix}@ndaru.test";
        $password = 'NdaruPhase3Pass!2026';

        $buffer = new \Symfony\Component\Console\Output\BufferedOutput();
        $exit = Artisan::call('ndaru:bootstrap', [
            '--create' => true,
            '--super-admin-email' => $email,
            '--super-admin-name' => 'Phase3 Super Admin',
            '--super-admin-password' => $password,
        ], $buffer);
        $rawOut = trim($buffer->fetch());
        $this->assertSame(0, $exit, 'ndaru:bootstrap --create failed: ' . $rawOut);
        $created = json_decode(substr($rawOut, strpos($rawOut, '{'), strrpos($rawOut, '}') - strpos($rawOut, '{') + 1), true, 512, JSON_THROW_ON_ERROR);
        $acct = $created['organizationId'];

        $login = $this->postJson('/api/v1/auth/login', ['email' => $email, 'password' => $password], $this->apiHeaders());
        $login->assertStatus(200);
        $baseToken = $login->json('data.accessToken');
        $ctx = collect($login->json('data.contexts'))->first(fn ($c) => $c['accountId'] === $acct);

        $sel = $this->postJson('/api/v1/auth/active-account', [
            'accountId' => $ctx['accountId'],
            'contextType' => $ctx['contextType'],
            'contextId' => $ctx['contextId'],
        ], $this->apiHeaders($baseToken));
        $sel->assertStatus(200);

        return ['accountId' => $acct, 'token' => (string) $sel->json('data.accessToken')];
    }

    public function test_tenants_private_files_and_leases_lifecycle(): void
    {
        $fx = $this->bootstrapAndLogin();
        $acct = $fx['accountId'];
        $token = $fx['token'];

        // Setup: Active building + active room
        $bRes = $this->postJson("/api/v1/accounts/{$acct}/properties", [
            'name' => 'Bugolobi Suites',
            'propertyType' => 'apartment_building',
            'addressLine1' => 'Plot 15 Bugolobi',
            'city' => 'Kampala',
            'district' => 'Nakawa',
            'countryCode' => 'UG',
            'currency' => 'UGX',
            'timezone' => 'Africa/Kampala',
            'totalFloors' => 3,
            'totalParkingSlots' => 5,
            'autoActivateSoleOwner' => true,
        ], $this->apiHeaders($token))->assertStatus(201);
        $propId = $bRes->json('data.id');

        $uRes = $this->postJson("/api/v1/accounts/{$acct}/properties/{$propId}/units", [
            'name' => 'B-201',
            'roomType' => 'apartment',
            'floorWing' => 'Floor 2',
            'bedrooms' => 2,
            'bathrooms' => '2',
            'baseRent' => '1400000',
            'defaultDeposit' => '1400000',
        ], $this->apiHeaders($token))->assertStatus(201);
        $unitId = $uRes->json('data.id');

        // 1. Create tenant with encrypted NIN/TIN + contact person
        $this->getJson("/api/v1/accounts/{$acct}/tenants/capabilities", $this->apiHeaders($token))
            ->assertStatus(200)
            ->assertJsonPath('data.createTenant', true);

        $tRes = $this->postJson("/api/v1/accounts/{$acct}/tenants", [
            'fullName' => 'Sarah Namusoke',
            'phone' => '+256772555111',
            'email' => 'sarah.namusoke@example.test',
            'contactPersonName' => 'Peter Namusoke',
            'contactPersonPhone' => '+256772555222',
            'nin' => 'CF900123456789UG',
            'tin' => '1009876543',
        ], $this->apiHeaders($token));
        $tRes->assertStatus(201)
            ->assertJsonPath('data.state', 'prospect')
            ->assertJsonPath('data.hasPrivateIdentifiers', true)
            ->assertJsonPath('data.contactPersonName', 'Peter Namusoke');
        $tenantId = $tRes->json('data.id');
        $tenantVer = $tRes->json('data.version');

        // Reveal encrypted NIN/TIN
        $rev = $this->postJson("/api/v1/accounts/{$acct}/tenants/{$tenantId}/identifiers/reveal", [], $this->apiHeaders($token));
        $rev->assertStatus(200)
            ->assertJsonPath('data.nin', 'CF900123456789UG')
            ->assertJsonPath('data.tin', '1009876543');

        // Record formal identity document & reveal it
        $idRec = $this->postJson("/api/v1/accounts/{$acct}/tenants/{$tenantId}/identity", [
            'documentType' => 'national_id',
            'issuingCountry' => 'UG',
            'identifier' => 'CF900123456789UG',
        ], $this->apiHeaders($token, ['If-Match' => (string) $tenantVer]));
        $idRec->assertStatus(201);
        $docId = $idRec->json('data.currentIdentityId');
        $tenantVer = $idRec->json('data.version');

        $this->postJson("/api/v1/accounts/{$acct}/tenants/{$tenantId}/identity/{$docId}/reveal", [], $this->apiHeaders($token))
            ->assertStatus(200)
            ->assertJsonPath('data.identifier', 'CF900123456789UG');

        // 2. Private file upload -> complete -> attach -> signed download (outside public_html)
        $pdfBytes = "%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n";
        $sha = hash('sha256', $pdfBytes);
        $intent = $this->postJson("/api/v1/accounts/{$acct}/files/upload-intents", [
            'parentId' => $tenantId,
            'filename' => 'sarah-national-id.pdf',
            'contentType' => 'application/pdf',
            'byteSize' => strlen($pdfBytes),
            'sha256' => $sha,
            'sensitivity' => 'identity',
        ], $this->apiHeaders($token));
        $intent->assertStatus(201)->assertJsonPath('data.scanState', 'quarantine');
        $fileId = $intent->json('data.id');
        $uploadUrl = $intent->json('data.upload.url');

        // Upload raw bytes using signed ticket
        $up = $this->call('PUT', $uploadUrl, [], [], [], ['CONTENT_TYPE' => 'application/octet-stream'], $pdfBytes);
        $up->assertStatus(200)->assertJsonPath('data.uploaded', true);

        // Complete upload (promotes quarantine -> clean)
        $comp = $this->postJson("/api/v1/accounts/{$acct}/files/{$fileId}/complete", [], $this->apiHeaders($token, ['If-Match' => '1']));
        $comp->assertStatus(200)->assertJsonPath('data.scanState', 'clean');

        // Attach to tenant identity document
        $this->postJson("/api/v1/accounts/{$acct}/tenants/{$tenantId}/identity-files", [
            'documentId' => $docId,
            'fileId' => $fileId,
        ], $this->apiHeaders($token, ['If-Match' => (string) $tenantVer]))->assertStatus(201);

        // Signed download returns exact bytes; bad ticket returns 403
        $dlTicket = $this->getJson("/api/v1/accounts/{$acct}/files/{$fileId}/download", $this->apiHeaders($token));
        $dlTicket->assertStatus(200);
        $dlRes = $this->get($dlTicket->json('data.url'));
        $dlRes->assertStatus(200)
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Content-Type', 'application/pdf');
        $this->assertSame($pdfBytes, $dlRes->getContent());

        $this->get("/api/v1/accounts/{$acct}/files/{$fileId}/content?ticket=forged-token")->assertStatus(403);

        // Tenant portal invitation
        $pInv = $this->postJson("/api/v1/accounts/{$acct}/tenants/{$tenantId}/portal-invitations", [
            'email' => 'sarah.namusoke@example.test',
        ], $this->apiHeaders($token, ['If-Match' => (string) $tenantVer]));
        $pInv->assertStatus(201)->assertJsonPath('data.state', 'pending');

        // 3. Leases: options -> create draft -> schedule preview -> activate -> auto-promote tenant
        $opts = $this->getJson("/api/v1/accounts/{$acct}/leases/options", $this->apiHeaders($token));
        $opts->assertStatus(200)->assertJsonCount(1, 'data.units')->assertJsonCount(1, 'data.tenants');

        $leaseCreate = $this->postJson("/api/v1/accounts/{$acct}/leases", [
            'tenantId' => $tenantId,
            'unitId' => $unitId,
            'startOn' => '2026-12-15',
            'endExclusive' => '2027-12-15',
            'reason' => 'Initial 12-month tenancy',
            'terms' => [
                'billingCycle' => 'monthly',
                'rent' => '1400000',
                'deposit' => '1400000',
                'dueDay' => 5,
                'graceDays' => 3,
                'feeEnabled' => false,
                'prorationRule' => 'actual_days',
                'advancePeriods' => 1,
            ],
        ], $this->apiHeaders($token));
        $leaseCreate->assertStatus(201);
        $leaseId = $leaseCreate->json('data.id');
        $leaseVer = $leaseCreate->json('data.version');

        // Schedule preview
        $this->postJson("/api/v1/accounts/{$acct}/leases/{$leaseId}/schedule-preview", ['count' => 6], $this->apiHeaders($token))
            ->assertStatus(200)
            ->assertJsonCount(6, 'data.periods');

        // Activate lease -> tenant automatically promoted from prospect to active
        $act = $this->postJson("/api/v1/accounts/{$acct}/leases/{$leaseId}/activate", [
            'reason' => 'Signed lease and handed over keys',
        ], $this->apiHeaders($token, ['If-Match' => (string) $leaseVer]));
        $act->assertStatus(200)
            ->assertJsonPath('data.state', 'active')
            ->assertJsonPath('data.deposit.initialExpectedAmount', '1400000.0000');
        $leaseVer = $act->json('data.version');

        $this->getJson("/api/v1/accounts/{$acct}/tenants/{$tenantId}", $this->apiHeaders($token))
            ->assertStatus(200)
            ->assertJsonPath('data.state', 'active');

        // Overlapping lease on the same room is blocked (409)
        $overlapDraft = $this->postJson("/api/v1/accounts/{$acct}/leases", [
            'tenantId' => $tenantId,
            'unitId' => $unitId,
            'startOn' => '2027-01-01',
            'endExclusive' => '2027-06-01',
            'reason' => 'Overlapping test',
            'terms' => ['billingCycle' => 'monthly', 'rent' => '1400000', 'deposit' => '0'],
        ], $this->apiHeaders($token))->assertStatus(201);
        $this->postJson("/api/v1/accounts/{$acct}/leases/" . $overlapDraft->json('data.id') . '/activate', [
            'reason' => 'Should conflict',
        ], $this->apiHeaders($token, ['If-Match' => '1']))->assertStatus(409);

        // Lease amendment
        $amend = $this->postJson("/api/v1/accounts/{$acct}/leases/{$leaseId}/amendments", [
            'effectiveFrom' => '2027-06-01',
            'reason' => 'Mid-year agreed rent adjustment',
            'terms' => [
                'billingCycle' => 'monthly',
                'rent' => '1500000',
                'deposit' => '1400000',
                'dueDay' => 5,
                'graceDays' => 3,
                'feeEnabled' => false,
                'prorationRule' => 'actual_days',
                'advancePeriods' => 0,
            ],
        ], $this->apiHeaders($token, ['If-Match' => (string) $leaseVer]));
        $amend->assertStatus(201)->assertJsonCount(2, 'data.termsVersions');
        $leaseVer = $amend->json('data.version');

        // Save move-out record
        $mo = $this->postJson("/api/v1/accounts/{$acct}/leases/{$leaseId}/move-out", [
            'noticeOn' => '2027-11-01',
            'intendedVacatingOn' => '2027-11-30',
            'inspectionState' => 'ready',
            'keysReturned' => true,
            'notes' => 'Unit inspected in good condition',
        ], $this->apiHeaders($token, ['If-Match' => (string) $leaseVer]));
        $mo->assertStatus(200)
            ->assertJsonPath('data.moveOut.keysReturned', true)
            ->assertJsonPath('data.moveOut.inspectionState', 'ready');
    }
}
