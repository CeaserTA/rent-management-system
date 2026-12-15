<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Str;
use Tests\TestCase;

class NdaruPhase5Test extends TestCase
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
        $email = "phase5-sa-{$suffix}@ndaru.test";
        $password = 'NdaruPhase5Pass!2026';

        $buffer = new \Symfony\Component\Console\Output\BufferedOutput();
        $exit = Artisan::call('ndaru:bootstrap', [
            '--create' => true,
            '--super-admin-email' => $email,
            '--super-admin-name' => 'Phase5 Super Admin',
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

    public function test_expenses_reports_notifications_and_cron_scheduler(): void
    {
        $fx = $this->bootstrapAndLogin();
        $acct = $fx['accountId'];
        $token = $fx['token'];

        // Setup: Building -> Room -> Tenant -> Active Lease -> Issued Invoice
        $propId = $this->postJson("/api/v1/accounts/{$acct}/properties", [
            'name' => 'Naguru Court',
            'propertyType' => 'apartment_building',
            'addressLine1' => 'Plot 3 Naguru',
            'city' => 'Kampala',
            'district' => 'Nakawa',
            'countryCode' => 'UG',
            'currency' => 'UGX',
            'timezone' => 'Africa/Kampala',
            'totalFloors' => 2,
            'totalParkingSlots' => 4,
            'autoActivateSoleOwner' => true,
        ], $this->apiHeaders($token))->assertStatus(201)->json('data.id');

        $unitId = $this->postJson("/api/v1/accounts/{$acct}/properties/{$propId}/units", [
            'name' => 'N-101',
            'roomType' => 'apartment',
            'baseRent' => '1000000',
            'defaultDeposit' => '1000000',
        ], $this->apiHeaders($token))->assertStatus(201)->json('data.id');

        $tenantId = $this->postJson("/api/v1/accounts/{$acct}/tenants", [
            'fullName' => 'Grace Akello',
            'phone' => '+256772888999',
            'email' => 'grace.akello@ndaru.test',
            'contactPersonName' => 'John Akello',
            'contactPersonEmail' => 'john.contact@ndaru.test',
        ], $this->apiHeaders($token))->assertStatus(201)->json('data.id');

        $leaseId = $this->postJson("/api/v1/accounts/{$acct}/leases", [
            'tenantId' => $tenantId,
            'unitId' => $unitId,
            'startOn' => '2026-12-15',
            'endExclusive' => '2027-12-15',
            'reason' => 'Initial lease',
            'terms' => [
                'billingCycle' => 'monthly',
                'rent' => '1000000',
                'deposit' => '1000000',
                'dueDay' => 16,
                'graceDays' => 0,
                'feeEnabled' => false,
                'prorationRule' => 'none',
                'advancePeriods' => 0,
            ],
        ], $this->apiHeaders($token))->assertStatus(201)->json('data.id');

        $this->postJson("/api/v1/accounts/{$acct}/leases/{$leaseId}/activate", [
            'reason' => 'Activated',
        ], $this->apiHeaders($token, ['If-Match' => '1']))->assertStatus(200);

        $this->postJson("/api/v1/accounts/{$acct}/leases/{$leaseId}/billing", [], $this->apiHeaders($token))
            ->assertStatus(200)
            ->assertJsonPath('data.issuedCount', 1);

        // 1. Expenses: Super Admin auto-authorized, summary, reverse
        $exp = $this->postJson("/api/v1/accounts/{$acct}/expenses", [
            'propertyId' => $propId,
            'amount' => '250000',
            'expenseDate' => '2026-12-15',
            'category' => 'utilities',
            'vendorName' => 'UMEME',
            'description' => 'Common area electricity bill',
        ], $this->apiHeaders($token));
        $exp->assertStatus(201)->assertJsonPath('data.status', 'authorized');
        $expId = $exp->json('data.id');

        $this->getJson("/api/v1/accounts/{$acct}/expenses/summary", $this->apiHeaders($token))
            ->assertStatus(200)
            ->assertJsonPath('data.categories.0.total', '250000.0000');

        // 2. Reports: dashboard, tasks, rental-summary, essential, CSV export, retired POST /issued
        $dash = $this->getJson("/api/v1/accounts/{$acct}/reports/dashboard?periodStart=2026-12-01&periodEnd=2026-12-31", $this->apiHeaders($token));
        $dash->assertStatus(200)
            ->assertJsonPath('data.portfolio.propertiesCount', 1)
            ->assertJsonPath('data.portfolio.occupiedUnits', 1)
            ->assertJsonPath('data.financialByCurrency.0.authorizedExpenses', 250000);

        $tasks = $this->getJson("/api/v1/accounts/{$acct}/reports/dashboard/tasks", $this->apiHeaders($token));
        $tasks->assertStatus(200)
            ->assertJsonPath('data.setup.unitAdded', true)
            ->assertJsonPath('data.setup.tenantAdded', true);

        $this->getJson("/api/v1/accounts/{$acct}/reports/essential?report=rent_collection", $this->apiHeaders($token))
            ->assertStatus(200)
            ->assertJsonCount(1, 'data.rows');

        $csv = $this->get("/api/v1/accounts/{$acct}/reports/export?report=rent_collection", $this->apiHeaders($token));
        $csv->assertStatus(200)->assertHeader('X-Export-SHA256');
        $this->assertStringContainsString('Naguru Court', $csv->getContent());

        $this->postJson("/api/v1/accounts/{$acct}/reports/issued", [], $this->apiHeaders($token))
            ->assertStatus(410);

        // Reverse expense
        $this->postJson("/api/v1/accounts/{$acct}/expenses/{$expId}/reverse", [
            'reason' => 'Duplicate entry',
        ], $this->apiHeaders($token))
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'reversed');

        // 3. Notifications: Email-only (tenant email, never contact person) + deduplicated reminders + auto payment receipt + Artisan cron
        $emailNotice = $this->postJson("/api/v1/accounts/{$acct}/notifications/manual", [
            'tenantId' => $tenantId,
            'messageBody' => 'Hello Grace, welcome to Naguru Court!',
        ], $this->apiHeaders($token));
        $emailNotice->assertStatus(201)
            ->assertJsonPath('data.channel', 'email')
            ->assertJsonPath('data.recipientEmail', 'grace.akello@ndaru.test')
            ->assertJsonPath('data.status', 'sent');

        // Evaluate reminders -> queues 1 upcoming_rent_reminder email for invoice due 2026-12-16
        $eval1 = $this->postJson("/api/v1/accounts/{$acct}/notifications/evaluate-reminders", [
            'asOfDate' => '2026-12-15',
        ], $this->apiHeaders($token));
        $eval1->assertStatus(200)->assertJsonPath('data.sent', 1);

        // Re-running same day deduplicates via schedule_key (sent = 0, skipped = 1)
        $eval2 = $this->postJson("/api/v1/accounts/{$acct}/notifications/evaluate-reminders", [
            'asOfDate' => '2026-12-15',
        ], $this->apiHeaders($token));
        $eval2->assertStatus(200)
            ->assertJsonPath('data.sent', 0)
            ->assertJsonPath('data.skipped', 1);

        // Recording a payment automatically sends a payment_receipt email to tenant
        $this->postJson("/api/v1/accounts/{$acct}/payments/cash", [
            'leaseId' => $leaseId,
            'amount' => '1000000',
            'method' => 'cash',
            'receivedAt' => '2026-12-15T12:00:00Z',
        ], $this->apiHeaders($token))->assertStatus(201);

        $notifList = $this->getJson("/api/v1/accounts/{$acct}/notifications", $this->apiHeaders($token))->assertStatus(200);
        $eventTypes = collect($notifList->json('data.items'))->pluck('eventType')->all();
        $this->assertContains('payment_receipt', $eventTypes);

        // Artisan cron command runs cleanly
        $buf = new \Symfony\Component\Console\Output\BufferedOutput();
        $code = Artisan::call('ndaru:run-scheduled', ['--as-of' => '2026-12-15'], $buf);
        $this->assertSame(0, $code);

        $cfg = $this->getJson("/api/v1/accounts/{$acct}/notifications/config", $this->apiHeaders($token));
        $cfg->assertStatus(200)->assertJsonPath('data.automaticRemindersEnabled', true);
        $this->assertNotNull($cfg->json('data.lastReminderRunAt'));
    }
}
