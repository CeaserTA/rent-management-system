<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Str;
use Tests\TestCase;

class NdaruPhase4Test extends TestCase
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
        $email = "phase4-sa-{$suffix}@ndaru.test";
        $password = 'NdaruPhase4Pass!2026';

        $buffer = new \Symfony\Component\Console\Output\BufferedOutput();
        $exit = Artisan::call('ndaru:bootstrap', [
            '--create' => true,
            '--super-admin-email' => $email,
            '--super-admin-name' => 'Phase4 Super Admin',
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

    public function test_invoices_payments_reversals_deposits_and_move_out_closure(): void
    {
        $fx = $this->bootstrapAndLogin();
        $acct = $fx['accountId'];
        $token = $fx['token'];

        // Setup: Building -> Room -> Tenant -> Active Lease
        $propId = $this->postJson("/api/v1/accounts/{$acct}/properties", [
            'name' => 'Muyenga Residency',
            'propertyType' => 'apartment_building',
            'addressLine1' => 'Plot 8 Muyenga',
            'city' => 'Kampala',
            'district' => 'Makindye',
            'countryCode' => 'UG',
            'currency' => 'UGX',
            'timezone' => 'Africa/Kampala',
            'totalFloors' => 2,
            'totalParkingSlots' => 4,
            'autoActivateSoleOwner' => true,
        ], $this->apiHeaders($token))->assertStatus(201)->json('data.id');

        $unitId = $this->postJson("/api/v1/accounts/{$acct}/properties/{$propId}/units", [
            'name' => 'M-101',
            'roomType' => 'apartment',
            'baseRent' => '1200000',
            'defaultDeposit' => '1200000',
        ], $this->apiHeaders($token))->assertStatus(201)->json('data.id');

        $tenantId = $this->postJson("/api/v1/accounts/{$acct}/tenants", [
            'fullName' => 'David Okello',
            'phone' => '+256772333444',
        ], $this->apiHeaders($token))->assertStatus(201)->json('data.id');

        $leaseId = $this->postJson("/api/v1/accounts/{$acct}/leases", [
            'tenantId' => $tenantId,
            'unitId' => $unitId,
            'startOn' => '2026-12-15',
            'endExclusive' => '2027-12-15',
            'reason' => 'Initial lease',
            'terms' => [
                'billingCycle' => 'monthly',
                'rent' => '1200000',
                'deposit' => '1200000',
                'dueDay' => 20,
                'graceDays' => 5,
                'feeEnabled' => false,
                'prorationRule' => 'none',
                'advancePeriods' => 0,
            ],
        ], $this->apiHeaders($token))->assertStatus(201)->json('data.id');

        $act = $this->postJson("/api/v1/accounts/{$acct}/leases/{$leaseId}/activate", [
            'reason' => 'Activated for billing test',
        ], $this->apiHeaders($token, ['If-Match' => '1']))->assertStatus(200);
        $leaseVer = $act->json('data.version');

        // 1. Run billing for the lease -> issues INV-000001
        $run = $this->postJson("/api/v1/accounts/{$acct}/leases/{$leaseId}/billing", [], $this->apiHeaders($token));
        $run->assertStatus(200)->assertJsonPath('data.issuedCount', 1);
        $invId = $run->json('data.invoices.0.invoiceId');

        // Add additional charge (50,000) -> total due becomes 1,250,000
        $chg = $this->postJson("/api/v1/accounts/{$acct}/invoices/{$invId}/charges", [
            'description' => 'Water & Security',
            'amount' => '50000',
            'reason' => 'Monthly service charge',
        ], $this->apiHeaders($token, ['If-Match' => '1']));
        $chg->assertStatus(201)->assertJsonPath('data.balance', '1250000.0000');

        // 2. Record partial Mobile Money payment (700,000) -> partially_paid, 550,000 left
        $p1 = $this->postJson("/api/v1/accounts/{$acct}/payments/cash", [
            'leaseId' => $leaseId,
            'amount' => '700000',
            'method' => 'mobile_money',
            'reference' => 'MTN-998877',
            'receivedAt' => '2026-12-15T10:00:00Z',
        ], $this->apiHeaders($token));
        $p1->assertStatus(201)->assertJsonPath('data.unallocatedCredit', '0.0000');

        $this->getJson("/api/v1/accounts/{$acct}/invoices/{$invId}", $this->apiHeaders($token))
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'partially_paid')
            ->assertJsonPath('data.balance', '550000.0000');

        // Record Bank transfer overpayment (650,000) -> clears 550,000 + 100,000 credit
        $p2 = $this->postJson("/api/v1/accounts/{$acct}/payments/cash", [
            'leaseId' => $leaseId,
            'amount' => '650000',
            'method' => 'bank_transfer',
            'reference' => 'STANBIC-123',
            'receivedAt' => '2026-12-15T11:00:00Z',
        ], $this->apiHeaders($token));
        $p2->assertStatus(201)->assertJsonPath('data.unallocatedCredit', '100000.0000');
        $p2Id = $p2->json('data.paymentId');

        $this->getJson("/api/v1/accounts/{$acct}/invoices/{$invId}", $this->apiHeaders($token))
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'paid')
            ->assertJsonPath('data.balance', '0.0000');

        // 3. Reverse second receipt -> restores invoice balance to 550,000 (partially_paid)
        $rev = $this->postJson("/api/v1/accounts/{$acct}/payments/reverse", [
            'paymentId' => $p2Id,
            'reason' => 'Entered wrong amount from bank slip',
        ], $this->apiHeaders($token));
        $rev->assertStatus(200)->assertJsonPath('data.status', 'reversed');

        $this->getJson("/api/v1/accounts/{$acct}/invoices/{$invId}", $this->apiHeaders($token))
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'partially_paid')
            ->assertJsonPath('data.balance', '550000.0000');

        // Record corrected payment (550,000) -> invoice paid in full
        $this->postJson("/api/v1/accounts/{$acct}/payments/cash", [
            'leaseId' => $leaseId,
            'amount' => '550000',
            'method' => 'bank_transfer',
            'reference' => 'STANBIC-123-FIX',
            'receivedAt' => '2026-12-15T11:30:00Z',
        ], $this->apiHeaders($token))->assertStatus(201);

        $this->getJson("/api/v1/accounts/{$acct}/invoices/{$invId}", $this->apiHeaders($token))
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'paid')
            ->assertJsonPath('data.balance', '0.0000');

        // 4. Deposits: receive 1,200,000 -> deduct 200,000 -> refund 1,000,000 -> held = 0
        $this->postJson("/api/v1/accounts/{$acct}/deposits/entries", [
            'leaseId' => $leaseId,
            'type' => 'receipt',
            'amount' => '1200000',
            'reason' => 'Deposit collected at move-in',
        ], $this->apiHeaders($token))
            ->assertStatus(201)
            ->assertJsonPath('data.depositAccount.heldBalance', '1200000.0000');

        // Save move-out record first
        $this->postJson("/api/v1/accounts/{$acct}/leases/{$leaseId}/move-out", [
            'noticeOn' => '2026-12-15',
            'intendedVacatingOn' => '2026-12-20',
            'inspectionState' => 'ready',
            'keysReturned' => true,
            'notes' => 'Ready for settlement',
        ], $this->apiHeaders($token, ['If-Match' => (string) $leaseVer]))->assertStatus(200);

        // Move-out completion blocked while deposit is still held
        $this->postJson("/api/v1/accounts/{$acct}/move-outs/leases/{$leaseId}/complete", [
            'residualDebtDisposition' => 'none',
            'reason' => 'Should be blocked while deposit held',
        ], $this->apiHeaders($token))->assertStatus(409);

        // Deduct 200,000 + refund 1,000,000 -> heldBalance = 0
        $this->postJson("/api/v1/accounts/{$acct}/deposits/entries", [
            'leaseId' => $leaseId,
            'type' => 'deduction',
            'amount' => '200000',
            'reason' => 'Wall repainting charge',
        ], $this->apiHeaders($token))
            ->assertStatus(201)
            ->assertJsonPath('data.depositAccount.heldBalance', '1000000.0000');

        $this->postJson("/api/v1/accounts/{$acct}/deposits/entries", [
            'leaseId' => $leaseId,
            'type' => 'refund',
            'amount' => '1000000',
            'reason' => 'Refunded remaining deposit in cash',
        ], $this->apiHeaders($token))
            ->assertStatus(201)
            ->assertJsonPath('data.depositAccount.heldBalance', '0.0000');

        // 5. Complete move-out financial closure -> lease closed, move-out completed
        $this->postJson("/api/v1/accounts/{$acct}/move-outs/leases/{$leaseId}/complete", [
            'residualDebtDisposition' => 'none',
            'reason' => 'All rent and deposit settled',
        ], $this->apiHeaders($token))
            ->assertStatus(200)
            ->assertJsonPath('data.leaseState', 'terminated')
            ->assertJsonPath('data.moveOutState', 'completed')
            ->assertJsonPath('data.outcome', 'settled');
    }
}
