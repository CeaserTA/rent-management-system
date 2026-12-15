<?php

namespace App\Console\Commands;

use App\Support\CryptoHelper;
use App\Support\NdaruPermissions;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class BootstrapNdaruCommand extends Command
{
    protected $signature = 'ndaru:bootstrap
        {--create : Create a fresh Ndaru Rentals organization and first Super Admin}
        {--account-id= : Existing organization UUID to bind explicitly}
        {--super-admin-email= : Super Admin email address}
        {--super-admin-name=Ndaru Super Admin : Super Admin display name}
        {--super-admin-password= : Password for --create mode (min 12 chars)}
        {--rename : Rename bound organization to Ndaru Rentals}';

    protected $description = 'Explicitly create or bind the Ndaru Rentals organization and first Super Admin (CR-012)';

    public function handle(): int
    {
        $create = (bool) $this->option('create');
        $accountId = strtolower(trim((string) ($this->option('account-id') ?? '')));
        $email = strtolower(trim((string) ($this->option('super-admin-email') ?? '')));
        $name = trim((string) ($this->option('super-admin-name') ?? 'Ndaru Super Admin'));
        $password = (string) ($this->option('super-admin-password') ?? '');
        $rename = (bool) $this->option('rename');

        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $this->error('--super-admin-email is required.');
            return self::FAILURE;
        }
        if (!$create && !Str::isUuid($accountId)) {
            $this->error('Specify either --create or --account-id=<uuid>. Never auto-selects an account.');
            return self::FAILURE;
        }

        if ($create) {
            if (strlen($password) < 12) {
                $this->error('In --create mode, --super-admin-password (min 12 chars) is required.');
                return self::FAILURE;
            }
            $result = DB::transaction(function () use ($email, $name, $password) {
                $existing = DB::selectOne('SELECT id FROM users WHERE normalized_login = ?', [$email]);
                if ($existing) {
                    $userId = $existing->id;
                } else {
                    $userId = (string) Str::uuid();
                    DB::insert(
                        "INSERT INTO users(id, normalized_login, password_hash, display_name, credential_state, status, auth_version)
                         VALUES(?, ?, ?, ?, 'ready', 'active', 1)",
                        [$userId, $email, CryptoHelper::passwordHash($password), $name]
                    );
                }

                $orgId = (string) Str::uuid();
                $partyId = (string) Str::uuid();
                $membershipId = (string) Str::uuid();

                DB::insert(
                    "INSERT INTO landlord_accounts(id, principal_user_id, name, state, default_currency, timezone, locale)
                     VALUES(?, ?, 'Ndaru Rentals', 'draft', 'UGX', 'Africa/Kampala', 'en-UG')",
                    [$orgId, $userId]
                );
                DB::insert(
                    "INSERT INTO ownership_parties(id, account_id, party_type, legal_name, state)
                     VALUES(?, ?, 'organization', 'Ndaru Rentals', 'active')",
                    [$partyId, $orgId]
                );
                DB::insert(
                    "INSERT INTO memberships(id, account_id, user_id, role_code, is_super_admin, state, grant_version)
                     VALUES(?, ?, ?, 'landlord', TRUE, 'active', 1)",
                    [$membershipId, $orgId, $userId]
                );
                DB::update("UPDATE landlord_accounts SET landlord_party_id = ?, state = 'active' WHERE id = ?", [$partyId, $orgId]);

                foreach (NdaruPermissions::SUPER_ADMIN_PERMISSIONS as $perm) {
                    DB::insert(
                        'INSERT INTO membership_grants(id, account_id, membership_id, permission_code, resource_id) VALUES(?, ?, ?, ?, NULL)',
                        [(string) Str::uuid(), $orgId, $membershipId, $perm]
                    );
                }

                return [
                    'mode' => 'create',
                    'organizationId' => $orgId,
                    'organizationName' => 'Ndaru Rentals',
                    'superAdminUserId' => $userId,
                    'superAdminEmail' => $email,
                    'membershipId' => $membershipId,
                    'nextStep' => "Set NDARU_ORGANIZATION_ID={$orgId} in .env",
                ];
            });

            $this->line(json_encode($result, JSON_PRETTY_PRINT));
            return self::SUCCESS;
        }

        $result = DB::transaction(function () use ($accountId, $email, $rename) {
            $account = DB::selectOne('SELECT id, name, state FROM landlord_accounts WHERE id = ?', [$accountId]);
            if (!$account || $account->state !== 'active') {
                throw new \RuntimeException("Active account {$accountId} not found.");
            }
            if ($rename && $account->name !== 'Ndaru Rentals') {
                DB::update("UPDATE landlord_accounts SET name = 'Ndaru Rentals' WHERE id = ?", [$accountId]);
            }
            $user = DB::selectOne("SELECT id, status FROM users WHERE normalized_login = ?", [$email]);
            if (!$user || $user->status !== 'active') {
                throw new \RuntimeException("Active user {$email} not found.");
            }
            $member = DB::selectOne('SELECT id FROM memberships WHERE account_id = ? AND user_id = ?', [$accountId, $user->id]);
            if ($member) {
                $membershipId = $member->id;
                DB::update(
                    "UPDATE memberships SET is_super_admin = TRUE, state = 'active', grant_version = grant_version + 1
                     WHERE id = ? AND account_id = ?",
                    [$membershipId, $accountId]
                );
            } else {
                $membershipId = (string) Str::uuid();
                DB::insert(
                    "INSERT INTO memberships(id, account_id, user_id, role_code, is_super_admin, state, grant_version)
                     VALUES(?, ?, ?, 'assistant', TRUE, 'active', 1)",
                    [$membershipId, $accountId, $user->id]
                );
            }
            DB::delete('DELETE FROM membership_grants WHERE account_id = ? AND membership_id = ?', [$accountId, $membershipId]);
            foreach (NdaruPermissions::SUPER_ADMIN_PERMISSIONS as $perm) {
                DB::insert(
                    'INSERT INTO membership_grants(id, account_id, membership_id, permission_code, resource_id) VALUES(?, ?, ?, ?, NULL)',
                    [(string) Str::uuid(), $accountId, $membershipId, $perm]
                );
            }
            return [
                'mode' => 'bind',
                'organizationId' => $accountId,
                'organizationName' => $rename ? 'Ndaru Rentals' : $account->name,
                'superAdminUserId' => $user->id,
                'superAdminEmail' => $email,
                'membershipId' => $membershipId,
                'nextStep' => "Set NDARU_ORGANIZATION_ID={$accountId} in .env",
            ];
        });

        $this->line(json_encode($result, JSON_PRETTY_PRINT));
        return self::SUCCESS;
    }
}
