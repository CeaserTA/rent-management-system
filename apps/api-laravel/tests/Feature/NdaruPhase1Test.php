<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class NdaruPhase1Test extends TestCase
{
    private const ORIGIN = 'http://127.0.0.1:8000';

    private function apiHeaders(?string $token = null, array $extra = []): array
    {
        return array_merge([
            'Origin' => self::ORIGIN,
            'Accept' => 'application/json',
        ], $token ? ['Authorization' => 'Bearer ' . $token] : [], $extra);
    }

    private function bootstrapFixture(): array
    {
        $suffix = substr((string) Str::uuid(), 0, 8);
        $email = "laravel-sa-{$suffix}@ndaru.test";
        $password = 'NdaruLaravelPass!2026';

        $buffer = new \Symfony\Component\Console\Output\BufferedOutput();
        $exit = Artisan::call('ndaru:bootstrap', [
            '--create' => true,
            '--super-admin-email' => $email,
            '--super-admin-name' => 'Laravel Super Admin',
            '--super-admin-password' => $password,
        ], $buffer);
        $rawOut = trim($buffer->fetch());
        $this->assertSame(0, $exit, 'ndaru:bootstrap --create failed: ' . $rawOut);
        $jsonStart = strpos($rawOut, '{');
        $jsonEnd = strrpos($rawOut, '}');
        $this->assertNotFalse($jsonStart, 'Expected JSON in bootstrap output, got: ' . $rawOut);
        $created = json_decode(substr($rawOut, $jsonStart, $jsonEnd - $jsonStart + 1), true, 512, JSON_THROW_ON_ERROR);
        $accountId = $created['organizationId'];

        // Seed two buildings directly in MariaDB for per-building role tests
        $buildingA = (string) Str::uuid();
        $buildingB = (string) Str::uuid();
        DB::statement("SET @app_property_timezone='Africa/Kampala', @app_property_local_date='2026-12-15'");
        foreach ([[$buildingA, 'Building Alpha'], [$buildingB, 'Building Beta']] as [$pid, $pname]) {
            DB::insert(
                "INSERT INTO protected_resources(id, account_id, parent_kind, display_name, access_class, state)
                 VALUES(?, ?, 'property', ?, 'staff', 'active')",
                [$pid, $accountId, $pname]
            );
            DB::insert(
                "INSERT INTO properties(id, account_id, name, property_type, address_line1, city, district, country_code, currency, timezone, state)
                 VALUES(?, ?, ?, 'apartment_building', 'Plot 1', 'Kampala', 'Central', 'UG', 'UGX', 'Africa/Kampala', 'draft')",
                [$pid, $accountId, $pname]
            );
        }

        return [
            'accountId' => $accountId,
            'membershipId' => $created['membershipId'],
            'email' => $email,
            'password' => $password,
            'buildingA' => $buildingA,
            'buildingB' => $buildingB,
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
        $contexts = $login->json('data.contexts');
        $ctx = collect($contexts)->first(fn ($c) => $c['accountId'] === $accountId && $c['contextType'] === 'membership');
        $this->assertNotNull($ctx, 'Expected membership context for ' . $email);

        $sel = $this->postJson('/api/v1/auth/active-account', [
            'accountId' => $ctx['accountId'],
            'contextType' => $ctx['contextType'],
            'contextId' => $ctx['contextId'],
        ], $this->apiHeaders($baseToken));
        $sel->assertStatus(200);
        return (string) $sel->json('data.accessToken');
    }

    public function test_health_and_retired_saas_routes_return_expected_statuses(): void
    {
        $this->getJson('/api/v1/health/live')->assertStatus(200)->assertJsonPath('data.status', 'live');
        $this->getJson('/api/v1/health/ready')->assertStatus(200)->assertJsonPath('data.status', 'ready');

        $fakeOrg = (string) Str::uuid();
        $retired = [
            ['POST', '/api/v1/auth/signup'],
            ['GET', '/api/v1/public/billing'],
            ['POST', '/api/v1/public/enquiries'],
            ['GET', '/api/v1/platform/accounts'],
            ['GET', '/api/v1/platform/billing'],
            ['GET', "/api/v1/accounts/{$fakeOrg}/subscription"],
            ['GET', "/api/v1/accounts/{$fakeOrg}/support-messages"],
        ];
        foreach ($retired as [$method, $uri]) {
            $res = $this->json($method, $uri, [], $this->apiHeaders());
            $res->assertStatus(410)->assertJsonPath('error.code', 'ENDPOINT_RETIRED');
        }
    }

    public function test_auth_profile_password_and_session_revocation(): void
    {
        $fx = $this->bootstrapFixture();
        $token1 = $this->loginAndSelect($fx['email'], $fx['password'], $fx['accountId']);
        $token2 = $this->loginAndSelect($fx['email'], $fx['password'], $fx['accountId']);

        $me = $this->getJson('/api/v1/auth/me', $this->apiHeaders($token1));
        $me->assertStatus(200)
            ->assertJsonPath('data.platformPermissions', [])
            ->assertJsonPath('data.activeContext.isSuperAdmin', true)
            ->assertJsonPath('data.user.email', $fx['email']);

        $this->patchJson('/api/v1/auth/profile', ['displayName' => 'Updated Admin Name'], $this->apiHeaders($token1))
            ->assertStatus(200)
            ->assertJsonPath('data.displayName', 'Updated Admin Name');

        $this->postJson('/api/v1/auth/password', [
            'currentPassword' => 'WrongPassword!2026',
            'newPassword' => 'NewValidPassword!2026',
        ], $this->apiHeaders($token1))->assertStatus(400);

        $pw = $this->postJson('/api/v1/auth/password', [
            'currentPassword' => $fx['password'],
            'newPassword' => 'NewValidPassword!2026',
        ], $this->apiHeaders($token1));
        $pw->assertStatus(200);
        $freshToken = $pw->json('data.accessToken');
        $this->assertNotEmpty($freshToken);

        // Second session is revoked immediately
        $this->getJson('/api/v1/auth/me', $this->apiHeaders($token2))->assertStatus(401);
        // Fresh token works with updated name
        $this->getJson('/api/v1/auth/me', $this->apiHeaders($freshToken))
            ->assertStatus(200)
            ->assertJsonPath('data.user.displayName', 'Updated Admin Name');
    }

    public function test_ndaru_users_invite_accept_dual_role_access_change_and_last_super_admin_guard(): void
    {
        $fx = $this->bootstrapFixture();
        $saToken = $this->loginAndSelect($fx['email'], $fx['password'], $fx['accountId']);

        $dualEmail = 'dual-' . substr((string) Str::uuid(), 0, 8) . '@ndaru.test';
        $created = $this->postJson("/api/v1/accounts/{$fx['accountId']}/ndaru-users", [
            'displayName' => 'Dual Role Member',
            'email' => $dualEmail,
            'isSuperAdmin' => false,
            'defaultPropertyId' => $fx['buildingA'],
            'assignments' => [
                ['propertyId' => $fx['buildingA'], 'buildingRole' => 'manager', 'isPrimary' => true],
                ['propertyId' => $fx['buildingB'], 'buildingRole' => 'staff', 'isPrimary' => false],
            ],
        ], $this->apiHeaders($saToken));

        $created->assertStatus(201)->assertJsonPath('data.deliveryState', 'queued');
        $inviteToken = $created->json('data.testToken');
        $dualMembershipId = $created->json('data.id');
        $this->assertNotEmpty($inviteToken);

        // Inspect + accept invitation
        $this->postJson('/api/v1/invitations/inspect', ['token' => $inviteToken], $this->apiHeaders())
            ->assertStatus(200)
            ->assertJsonPath('data.requiresPassword', true);

        $this->postJson('/api/v1/invitations/accept', [
            'token' => $inviteToken,
            'password' => 'DualLaravelPass!2026',
        ], $this->apiHeaders())->assertStatus(200);

        // Replay rejected
        $this->postJson('/api/v1/invitations/accept', [
            'token' => $inviteToken,
            'password' => 'DualLaravelPass!2026',
        ], $this->apiHeaders())->assertStatus(422);

        // Dual user logs in and checks buildingScope
        $dualToken = $this->loginAndSelect($dualEmail, 'DualLaravelPass!2026', $fx['accountId']);
        $foundation = $this->getJson("/api/v1/accounts/{$fx['accountId']}/foundation", $this->apiHeaders($dualToken));
        $foundation->assertStatus(200)
            ->assertJsonPath('data.buildingScope.isSuperAdmin', false)
            ->assertJsonPath('data.buildingScope.primaryPropertyId', $fx['buildingA']);
        $this->assertCount(2, $foundation->json('data.buildingScope.assignments'));

        // Super Admin updates dual user access -> stale token immediately rejected (401)
        $list = $this->getJson("/api/v1/accounts/{$fx['accountId']}/ndaru-users", $this->apiHeaders($saToken));
        $list->assertStatus(200);
        $dualRow = collect($list->json('data.users'))->firstWhere('id', $dualMembershipId);
        $saRow = collect($list->json('data.users'))->firstWhere('id', $fx['membershipId']);

        $this->postJson(
            "/api/v1/accounts/{$fx['accountId']}/ndaru-users/{$dualMembershipId}/access",
            [
                'isSuperAdmin' => false,
                'defaultPropertyId' => $fx['buildingB'],
                'assignments' => [
                    ['propertyId' => $fx['buildingB'], 'buildingRole' => 'staff', 'isPrimary' => true],
                ],
                'reason' => 'Reassigned exclusively to Building Beta',
                'confirmed' => true,
            ],
            $this->apiHeaders($saToken, ['If-Match' => (string) $dualRow['version']])
        )->assertStatus(200);

        // Stale dual token must fail immediately with 401
        $this->getJson("/api/v1/accounts/{$fx['accountId']}/foundation", $this->apiHeaders($dualToken))
            ->assertStatus(401);

        // Last active Super Admin cannot be demoted or deactivated (409)
        $this->postJson(
            "/api/v1/accounts/{$fx['accountId']}/ndaru-users/{$fx['membershipId']}/access",
            [
                'isSuperAdmin' => false,
                'defaultPropertyId' => $fx['buildingA'],
                'assignments' => [
                    ['propertyId' => $fx['buildingA'], 'buildingRole' => 'manager', 'isPrimary' => true],
                ],
                'reason' => 'Attempt to demote sole Super Admin',
                'confirmed' => true,
            ],
            $this->apiHeaders($saToken, ['If-Match' => (string) $saRow['version']])
        )->assertStatus(409);

        $this->postJson(
            "/api/v1/accounts/{$fx['accountId']}/ndaru-users/{$fx['membershipId']}/deactivate",
            ['reason' => 'Attempt to deactivate sole Super Admin', 'confirmed' => true],
            $this->apiHeaders($saToken, ['If-Match' => (string) $saRow['version']])
        )->assertStatus(409);
    }
}
