<?php

namespace App\Services;

use App\Support\ApiProblem;
use App\Support\AuthContext;
use App\Support\CryptoHelper;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class TenantsService
{
    private const READ_CODES = ['tenants.read', 'tenants.manage', 'tenants.identity', 'tenants.verify', 'tenants.invite'];
    private const STATES = ['prospect', 'active', 'past', 'blacklisted'];
    private const DOC_TYPES = ['national_id', 'passport', 'driving_permit', 'other'];

    public function __construct(private readonly PropertiesService $properties) {}

    private function rootAccount(AuthContext $ctx): object
    {
        if (!$ctx->accountId || !$ctx->contextId) {
            throw ApiProblem::denied();
        }
        $root = DB::selectOne(
            "SELECT id, principal_user_id, default_currency, timezone FROM landlord_accounts WHERE id = ? AND state = 'active'",
            [$ctx->accountId]
        );
        if (!$root) {
            throw ApiProblem::missing();
        }
        return $root;
    }

    public function isPrincipal(AuthContext $ctx, ?object $root = null): bool
    {
        return $this->properties->isPrincipal($ctx, $root);
    }

    public function can(AuthContext $ctx, array $codes, ?string $tenantId = null): bool
    {
        if ($ctx->contextType !== 'membership' || $ctx->role === 'coowner') {
            return false;
        }
        if ($this->isPrincipal($ctx)) {
            return true;
        }
        $ph = implode(',', array_fill(0, count($codes), '?'));
        if ($tenantId === null) {
            $row = DB::selectOne(
                "SELECT 1 AS ok FROM membership_grants
                 WHERE account_id = ? AND membership_id = ? AND permission_code IN ($ph)
                 LIMIT 1",
                array_merge([$ctx->accountId, $ctx->contextId], $codes)
            );
            return $row !== null;
        }
        $tid = strtolower($tenantId);
        $row = DB::selectOne(
            "SELECT 1 AS ok FROM membership_grants g
             WHERE g.account_id = ? AND g.membership_id = ? AND g.permission_code IN ($ph)
               AND (
                 g.resource_id IS NULL
                 OR g.resource_id = ?
                 OR EXISTS (
                   SELECT 1 FROM leases l
                   WHERE l.account_id = g.account_id AND l.tenant_id = ? AND l.property_id = g.resource_id
                 )
                 OR NOT EXISTS (
                   SELECT 1 FROM leases l
                   WHERE l.account_id = g.account_id AND l.tenant_id = ?
                 )
               )
             LIMIT 1",
            array_merge([$ctx->accountId, $ctx->contextId], $codes, [$tid, $tid, $tid])
        );
        return $row !== null;
    }

    public function allow(AuthContext $ctx, array $codes, ?string $tenantId = null): void
    {
        if (!$this->can($ctx, $codes, $tenantId)) {
            throw ApiProblem::denied();
        }
    }

    public function capabilities(AuthContext $ctx): array
    {
        $root = $this->rootAccount($ctx);
        if ($ctx->contextType !== 'membership') {
            throw ApiProblem::denied();
        }
        $principal = $this->isPrincipal($ctx, $root);
        $any = $this->can($ctx, self::READ_CODES);
        return [
            'readTenants' => $ctx->role !== 'coowner' && ($principal || $any),
            'createTenant' => $this->can($ctx, ['tenants.manage']),
            'captureIdentifiers' => $this->can($ctx, ['tenants.identity']),
        ];
    }

    private function formatTenantRow(object $t): array
    {
        return [
            'id' => $t->id,
            'resourceId' => $t->resource_id,
            'fullName' => $t->full_name,
            'phone' => $t->phone,
            'email' => $t->email,
            'preferredChannel' => $t->preferred_channel,
            'language' => $t->language,
            'state' => $t->state,
            'currentIdentityId' => $t->current_identity_id,
            'version' => (int) $t->version,
            'archivedAt' => $t->archived_at ? Carbon::parse($t->archived_at, 'UTC')->toISOString() : null,
            'createdAt' => Carbon::parse($t->created_at, 'UTC')->toISOString(),
            'updatedAt' => Carbon::parse($t->updated_at, 'UTC')->toISOString(),
            'contactPersonName' => $t->contact_person_name,
            'contactPersonPhone' => $t->contact_person_phone,
            'contactPersonEmail' => $t->contact_person_email,
        ];
    }

    private function summary(AuthContext $ctx, object $t): array
    {
        $row = $this->formatTenantRow($t);
        $doc = null;
        $ver = null;
        if ($t->current_identity_id) {
            $d = DB::selectOne(
                'SELECT id, document_type AS documentType, issuing_country AS issuingCountry,
                        key_version AS keyVersion, created_at AS recordedAt
                 FROM tenant_identity_documents
                 WHERE account_id = ? AND tenant_id = ? AND id = ?',
                [$ctx->accountId, $t->id, $t->current_identity_id]
            );
            if ($d) {
                $doc = [
                    'id' => $d->id,
                    'documentType' => $d->documentType,
                    'issuingCountry' => $d->issuingCountry,
                    'keyVersion' => (int) $d->keyVersion,
                    'recordedAt' => Carbon::parse($d->recordedAt, 'UTC')->toISOString(),
                ];
                $v = DB::selectOne(
                    'SELECT v.id, v.result, v.verified_at AS verifiedAt, v.verified_by AS verifiedBy, u.display_name AS verifiedByName
                     FROM identity_verifications v
                     JOIN users u ON u.id = v.verified_by
                     WHERE v.account_id = ? AND v.tenant_id = ? AND v.identity_document_id = ?
                     ORDER BY v.sequence DESC LIMIT 1',
                    [$ctx->accountId, $t->id, $d->id]
                );
                if ($v) {
                    $ver = [
                        'id' => $v->id,
                        'result' => $v->result,
                        'verifiedAt' => Carbon::parse($v->verifiedAt, 'UTC')->toISOString(),
                        'verifiedBy' => $v->verifiedBy,
                        'verifiedByName' => $v->verifiedByName,
                    ];
                }
            }
        }

        $hasIdentifiers = DB::selectOne(
            'SELECT 1 AS ok FROM tenant_identifier_revisions WHERE account_id = ? AND tenant_id = ? LIMIT 1',
            [$ctx->accountId, $t->id]
        ) !== null;

        return array_merge($row, [
            'identity' => $doc,
            'hasPrivateIdentifiers' => $hasIdentifiers,
            'verification' => $ver ?? [
                'result' => 'pending',
                'verifiedAt' => null,
                'verifiedBy' => null,
                'verifiedByName' => null,
            ],
            'activationReady' => $t->archived_at === null && $t->state !== 'blacklisted',
        ]);
    }

    public function list(AuthContext $ctx, array $filters = []): array
    {
        $root = $this->rootAccount($ctx);
        if ($ctx->contextType !== 'membership' || $ctx->role === 'coowner') {
            throw ApiProblem::denied();
        }
        $principal = $this->isPrincipal($ctx, $root);
        $readPh = implode(',', array_fill(0, count(self::READ_CODES), '?'));
        $all = $principal || DB::selectOne(
            "SELECT 1 AS ok FROM membership_grants
             WHERE account_id = ? AND membership_id = ? AND permission_code IN ($readPh) AND resource_id IS NULL LIMIT 1",
            array_merge([$ctx->accountId, $ctx->contextId], self::READ_CODES)
        ) !== null;

        $after = isset($filters['after']) && Str::isUuid((string) $filters['after']) ? strtolower((string) $filters['after']) : null;
        $includeArchived = (($filters['includeArchived'] ?? '') === 'true');
        $state = isset($filters['state']) && in_array($filters['state'], self::STATES, true) ? $filters['state'] : null;
        $search = isset($filters['search']) && trim((string) $filters['search']) !== '' ? strtolower(trim((string) $filters['search'])) : null;

        $rows = DB::select(
            "SELECT t.* FROM tenants t
             WHERE t.account_id = ?
               AND (? IS NULL OR t.id > ?)
               AND (? = 1 OR t.archived_at IS NULL)
               AND (? IS NULL OR t.state = ?)
               AND (? IS NULL OR LOWER(CONCAT_WS(' ', t.full_name, COALESCE(t.phone, ''), COALESCE(t.email, ''), COALESCE(t.contact_person_name, ''))) LIKE CONCAT('%', ?, '%'))
               AND (? = 1 OR EXISTS(
                 SELECT 1 FROM membership_grants g
                 WHERE g.account_id = t.account_id AND g.membership_id = ?
                   AND g.permission_code IN ($readPh)
                   AND (
                     g.resource_id IS NULL
                     OR g.resource_id = t.id
                     OR EXISTS(SELECT 1 FROM leases l WHERE l.account_id = t.account_id AND l.tenant_id = t.id AND l.property_id = g.resource_id)
                     OR NOT EXISTS(SELECT 1 FROM leases l WHERE l.account_id = t.account_id AND l.tenant_id = t.id)
                   )
               ))
             ORDER BY t.id ASC LIMIT 100",
            array_merge(
                [$ctx->accountId, $after, $after, $includeArchived ? 1 : 0, $state, $state, $search, $search, $all ? 1 : 0, $ctx->contextId],
                self::READ_CODES
            )
        );

        if (count($rows) === 0) {
            return ['items' => [], 'nextAfter' => null];
        }

        $tenantIds = array_map(fn ($r) => $r->id, $rows);
        $tidPh = implode(',', array_fill(0, count($tenantIds), '?'));

        $leaseRows = DB::select(
            "SELECT l.tenant_id AS tenantId, l.id AS leaseId, l.property_id AS propertyId,
                    p.name AS propertyName, l.unit_id AS unitId, u.name AS unitName, l.currency
             FROM leases l
             JOIN properties p ON p.account_id = l.account_id AND p.id = l.property_id
             JOIN units u ON u.account_id = l.account_id AND u.id = l.unit_id
             WHERE l.account_id = ? AND l.tenant_id IN ($tidPh) AND l.state = 'active'
             ORDER BY l.start_on DESC, l.id DESC",
            array_merge([$ctx->accountId], $tenantIds)
        );
        $leaseByTenant = [];
        foreach ($leaseRows as $lr) {
            if (!isset($leaseByTenant[$lr->tenantId])) {
                $leaseByTenant[$lr->tenantId] = [
                    'leaseId' => $lr->leaseId,
                    'propertyId' => $lr->propertyId,
                    'propertyName' => $lr->propertyName,
                    'unitId' => $lr->unitId,
                    'unitName' => $lr->unitName,
                    'currency' => $lr->currency,
                ];
            }
        }

        $balRows = DB::select(
            "SELECT i.tenant_id AS tenantId, i.currency, SUM(v.balance) AS amountDue
             FROM rent_invoices i
             JOIN invoice_balance_projection v ON v.account_id = i.account_id AND v.invoice_id = i.id
             WHERE i.account_id = ? AND i.tenant_id IN ($tidPh) AND i.document_state = 'issued' AND v.balance > 0
             GROUP BY i.tenant_id, i.currency",
            array_merge([$ctx->accountId], $tenantIds)
        );
        $balByTenant = [];
        foreach ($balRows as $br) {
            $balByTenant[$br->tenantId][] = ['currency' => $br->currency, 'amountDue' => (string) $br->amountDue];
        }

        $items = [];
        foreach ($rows as $t) {
            $s = $this->summary($ctx, $t);
            $s['currentLease'] = $leaseByTenant[$t->id] ?? null;
            $s['balances'] = $balByTenant[$t->id] ?? [];
            $s['flags'] = [
                'manage' => $this->can($ctx, ['tenants.manage'], $t->id),
                'identity' => $this->can($ctx, ['tenants.identity'], $t->id),
                'verify' => $this->can($ctx, ['tenants.verify'], $t->id),
                'invite' => $this->can($ctx, ['tenants.invite'], $t->id),
                'exception' => $principal,
            ];
            $items[] = $s;
        }

        return [
            'items' => $items,
            'nextAfter' => count($items) === 100 ? $items[99]['id'] : null,
        ];
    }

    public function detail(AuthContext $ctx, string $tenantId): array
    {
        $root = $this->rootAccount($ctx);
        $tid = strtolower($tenantId);
        $this->allow($ctx, self::READ_CODES, $tid);

        $row = DB::selectOne('SELECT * FROM tenants WHERE account_id = ? AND id = ?', [$ctx->accountId, $tid]);
        if (!$row) {
            throw ApiProblem::missing();
        }
        $summary = $this->summary($ctx, $row);
        $principal = $this->isPrincipal($ctx, $root);
        $summary['flags'] = [
            'manage' => $this->can($ctx, ['tenants.manage'], $tid),
            'identity' => $this->can($ctx, ['tenants.identity'], $tid),
            'verify' => $this->can($ctx, ['tenants.verify'], $tid),
            'invite' => $this->can($ctx, ['tenants.invite'], $tid),
            'exception' => $principal,
        ];
        return $summary;
    }

    private function validateTenantInput(array $input): array
    {
        $fullName = trim((string) ($input['fullName'] ?? ''));
        $phone = isset($input['phone']) && trim((string) $input['phone']) !== '' ? trim((string) $input['phone']) : null;
        $email = isset($input['email']) && trim((string) $input['email']) !== '' ? strtolower(trim((string) $input['email'])) : null;
        $preferredChannel = (string) ($input['preferredChannel'] ?? ($phone ? 'sms' : 'email'));
        $language = trim((string) ($input['language'] ?? 'en')) ?: 'en';
        $cpName = isset($input['contactPersonName']) && trim((string) $input['contactPersonName']) !== '' ? trim((string) $input['contactPersonName']) : null;
        $cpPhone = isset($input['contactPersonPhone']) && trim((string) $input['contactPersonPhone']) !== '' ? trim((string) $input['contactPersonPhone']) : null;
        $cpEmail = isset($input['contactPersonEmail']) && trim((string) $input['contactPersonEmail']) !== '' ? strtolower(trim((string) $input['contactPersonEmail'])) : null;
        $nin = isset($input['nin']) ? trim((string) $input['nin']) : null;
        $tin = isset($input['tin']) ? trim((string) $input['tin']) : null;

        $fields = [];
        if ($fullName === '' || mb_strlen($fullName) > 200) {
            $fields['fullName'] = 'Enter the tenant full name.';
        }
        if ($phone === null && $email === null) {
            $fields['phone'] = 'Enter a phone number or an email address.';
        }
        if ($email !== null && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $fields['email'] = 'Enter a valid email address.';
        }
        if ($cpEmail !== null && !filter_var($cpEmail, FILTER_VALIDATE_EMAIL)) {
            $fields['contactPersonEmail'] = 'Enter a valid contact person email address.';
        }
        if (!in_array($preferredChannel, ['sms', 'email'], true)) {
            $preferredChannel = $phone ? 'sms' : 'email';
        }
        if ($preferredChannel === 'sms' && $phone === null && $email !== null) {
            $preferredChannel = 'email';
        }
        if ($preferredChannel === 'email' && $email === null && $phone !== null) {
            $preferredChannel = 'sms';
        }
        if (count($fields) > 0) {
            throw ApiProblem::bad(implode(' ', array_values($fields)), $fields);
        }

        return [
            'fullName' => $fullName,
            'phone' => $phone,
            'email' => $email,
            'preferredChannel' => $preferredChannel,
            'language' => $language,
            'contactPersonName' => $cpName,
            'contactPersonPhone' => $cpPhone,
            'contactPersonEmail' => $cpEmail,
            'nin' => $nin,
            'tin' => $tin,
        ];
    }

    public function create(AuthContext $ctx, array $rawInput): array
    {
        $this->rootAccount($ctx);
        $this->allow($ctx, ['tenants.manage']);
        $input = $this->validateTenantInput($rawInput);

        if (($input['nin'] || $input['tin']) && !$this->can($ctx, ['tenants.identity'])) {
            throw ApiProblem::denied('You do not have permission to capture private identifiers.');
        }

        return DB::transaction(function () use ($ctx, $input) {
            $tid = (string) Str::uuid();
            DB::insert(
                "INSERT INTO protected_resources(id, account_id, parent_kind, display_name, access_class, state)
                 VALUES(?, ?, 'tenant', ?, 'staff', 'active')",
                [$tid, $ctx->accountId, $input['fullName']]
            );
            DB::insert(
                "INSERT INTO tenants(id, account_id, resource_id, full_name, phone, email, preferred_channel, language, state, contact_person_name, contact_person_phone, contact_person_email)
                 VALUES(?, ?, ?, ?, ?, ?, ?, ?, 'prospect', ?, ?, ?)",
                [
                    $tid, $ctx->accountId, $tid,
                    $input['fullName'], $input['phone'], $input['email'],
                    $input['preferredChannel'], $input['language'],
                    $input['contactPersonName'], $input['contactPersonPhone'], $input['contactPersonEmail'],
                ]
            );

            if ($input['nin'] !== null || $input['tin'] !== null) {
                $this->storeIdentifierRevision($ctx, $tid, (string) ($input['nin'] ?? ''), (string) ($input['tin'] ?? ''));
            }

            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [$ctx->accountId, $ctx->userId, 'tenant.created', 'tenant', $tid, $ctx->requestId, 'Tenant created']
            );

            return $this->detail($ctx, $tid);
        });
    }

    public function edit(AuthContext $ctx, string $tenantId, array $rawInput, int $expectedVersion): array
    {
        $this->rootAccount($ctx);
        $tid = strtolower($tenantId);
        $this->allow($ctx, ['tenants.manage'], $tid);
        $input = $this->validateTenantInput($rawInput);

        return DB::transaction(function () use ($ctx, $tid, $input, $expectedVersion) {
            $existing = DB::selectOne('SELECT * FROM tenants WHERE account_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $tid]);
            if (!$existing) {
                throw ApiProblem::missing();
            }
            if ($existing->archived_at !== null) {
                throw ApiProblem::conflict('Archived tenant records cannot be changed.');
            }
            if ((int) $existing->version !== $expectedVersion) {
                throw ApiProblem::conflict('Reload the tenant record before making this change.');
            }

            DB::update(
                'UPDATE tenants
                 SET full_name = ?, phone = ?, email = ?, preferred_channel = ?, language = ?,
                     contact_person_name = ?, contact_person_phone = ?, contact_person_email = ?,
                     version = version + 1, updated_at = UTC_TIMESTAMP(6)
                 WHERE account_id = ? AND id = ?',
                [
                    $input['fullName'], $input['phone'], $input['email'],
                    $input['preferredChannel'], $input['language'],
                    $input['contactPersonName'], $input['contactPersonPhone'], $input['contactPersonEmail'],
                    $ctx->accountId, $tid,
                ]
            );
            DB::update(
                'UPDATE protected_resources SET display_name = ? WHERE account_id = ? AND id = ?',
                [$input['fullName'], $ctx->accountId, $existing->resource_id]
            );

            if (($input['nin'] !== null && $input['nin'] !== '') || ($input['tin'] !== null && $input['tin'] !== '')) {
                if (!$this->can($ctx, ['tenants.identity'], $tid)) {
                    throw ApiProblem::denied();
                }
                $this->storeIdentifierRevision($ctx, $tid, (string) ($input['nin'] ?? ''), (string) ($input['tin'] ?? ''));
            }

            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [$ctx->accountId, $ctx->userId, 'tenant.updated', 'tenant', $tid, $ctx->requestId, 'Tenant details updated']
            );

            return $this->detail($ctx, $tid);
        });
    }

    public function changeState(AuthContext $ctx, string $tenantId, string $state, string $reason, bool $archive, int $expectedVersion): array
    {
        $this->rootAccount($ctx);
        $tid = strtolower($tenantId);
        $this->allow($ctx, ['tenants.manage'], $tid);
        if (!in_array($state, self::STATES, true)) {
            throw ApiProblem::bad('Invalid tenant status.');
        }

        return DB::transaction(function () use ($ctx, $tid, $state, $reason, $archive, $expectedVersion) {
            $existing = DB::selectOne('SELECT * FROM tenants WHERE account_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $tid]);
            if (!$existing) {
                throw ApiProblem::missing();
            }
            if ($existing->archived_at !== null) {
                throw ApiProblem::conflict('Archived tenant records cannot be changed.');
            }
            if ((int) $existing->version !== $expectedVersion) {
                throw ApiProblem::conflict('Reload the tenant record before making this change.');
            }
            if ($archive) {
                $activeLease = DB::selectOne(
                    "SELECT 1 AS ok FROM leases WHERE account_id = ? AND tenant_id = ? AND state = 'active' LIMIT 1",
                    [$ctx->accountId, $tid]
                );
                if ($activeLease) {
                    throw ApiProblem::conflict('Cannot archive a tenant with an active lease.');
                }
            }

            DB::update(
                'UPDATE tenants SET state = ?, archived_at = CASE WHEN ? = 1 THEN UTC_TIMESTAMP(6) ELSE archived_at END, version = version + 1, updated_at = UTC_TIMESTAMP(6)
                 WHERE account_id = ? AND id = ?',
                [$state, $archive ? 1 : 0, $ctx->accountId, $tid]
            );
            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [$ctx->accountId, $ctx->userId, $archive ? 'tenant.archived' : 'tenant.state_changed', 'tenant', $tid, $ctx->requestId, trim($reason) ?: 'Tenant status updated']
            );
            return $this->detail($ctx, $tid);
        });
    }

    private function storeIdentifierRevision(AuthContext $ctx, string $tenantId, string $nin, string $tin): void
    {
        $id = (string) Str::uuid();
        DB::insert(
            'INSERT INTO tenant_identifier_revisions(id, account_id, tenant_id, nin_ciphertext, tin_ciphertext, created_by)
             VALUES(?, ?, ?, ?, ?, ?)',
            [
                $id, $ctx->accountId, $tenantId,
                CryptoHelper::encryptString($nin),
                CryptoHelper::encryptString($tin),
                $ctx->userId,
            ]
        );
    }

    public function revealIdentifiers(AuthContext $ctx, string $tenantId): array
    {
        $this->rootAccount($ctx);
        $tid = strtolower($tenantId);
        $this->allow($ctx, ['tenants.identity'], $tid);

        $rev = DB::selectOne(
            'SELECT nin_ciphertext, tin_ciphertext, created_at
             FROM tenant_identifier_revisions
             WHERE account_id = ? AND tenant_id = ?
             ORDER BY sequence DESC LIMIT 1',
            [$ctx->accountId, $tid]
        );

        DB::insert(
            'INSERT INTO identity_audit_events(id, actor_user_id, action_code, session_id, request_id)
             VALUES(?, ?, ?, ?, ?)',
            [(string) Str::uuid(), $ctx->userId, 'tenant.identifiers_revealed', $ctx->familyId, $ctx->requestId]
        );

        return [
            'nin' => $rev ? CryptoHelper::decryptString($rev->nin_ciphertext) : '',
            'tin' => $rev ? CryptoHelper::decryptString($rev->tin_ciphertext) : '',
            'recordedAt' => $rev ? Carbon::parse($rev->created_at, 'UTC')->toISOString() : null,
        ];
    }

    public function recordIdentity(AuthContext $ctx, string $tenantId, array $input, int $expectedVersion): array
    {
        $this->rootAccount($ctx);
        $tid = strtolower($tenantId);
        $this->allow($ctx, ['tenants.identity'], $tid);

        $docType = (string) ($input['documentType'] ?? 'national_id');
        $country = strtoupper(trim((string) ($input['issuingCountry'] ?? 'UG')));
        $identifier = trim((string) ($input['identifier'] ?? ''));
        if (!in_array($docType, self::DOC_TYPES, true) || !preg_match('/^[A-Z]{2}$/', $country) || $identifier === '') {
            throw ApiProblem::bad('Provide document type, 2-letter issuing country, and identifier.');
        }

        return DB::transaction(function () use ($ctx, $tid, $docType, $country, $identifier, $expectedVersion) {
            $existing = DB::selectOne('SELECT * FROM tenants WHERE account_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $tid]);
            if (!$existing) {
                throw ApiProblem::missing();
            }
            if ((int) $existing->version !== $expectedVersion) {
                throw ApiProblem::conflict('Reload the tenant record before making this change.');
            }
            $docId = (string) Str::uuid();
            $blindIndex = CryptoHelper::hmacHex("{$ctx->accountId}:{$docType}:{$country}:" . strtoupper($identifier));
            DB::insert(
                'INSERT INTO tenant_identity_documents(id, account_id, tenant_id, document_type, issuing_country, identifier_ciphertext, blind_index, key_version, created_by)
                 VALUES(?, ?, ?, ?, ?, ?, ?, 1, ?)',
                [$docId, $ctx->accountId, $tid, $docType, $country, CryptoHelper::encryptString($identifier), $blindIndex, $ctx->userId]
            );
            DB::update(
                'UPDATE tenants SET current_identity_id = ?, version = version + 1, updated_at = UTC_TIMESTAMP(6) WHERE account_id = ? AND id = ?',
                [$docId, $ctx->accountId, $tid]
            );
            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [$ctx->accountId, $ctx->userId, 'tenant.identity_recorded', 'tenant', $tid, $ctx->requestId, 'Tenant identity document recorded']
            );
            return $this->detail($ctx, $tid);
        });
    }

    public function identityHistory(AuthContext $ctx, string $tenantId): array
    {
        $this->rootAccount($ctx);
        $tid = strtolower($tenantId);
        $this->allow($ctx, self::READ_CODES, $tid);

        $docs = DB::select(
            'SELECT id, document_type AS documentType, issuing_country AS issuingCountry, key_version AS keyVersion, created_at AS recordedAt
             FROM tenant_identity_documents
             WHERE account_id = ? AND tenant_id = ?
             ORDER BY created_at DESC',
            [$ctx->accountId, $tid]
        );
        return [
            'documents' => array_map(fn ($d) => [
                'id' => $d->id,
                'documentType' => $d->documentType,
                'issuingCountry' => $d->issuingCountry,
                'keyVersion' => (int) $d->keyVersion,
                'recordedAt' => Carbon::parse($d->recordedAt, 'UTC')->toISOString(),
            ], $docs),
            'verifications' => [],
            'exceptions' => [],
        ];
    }

    public function revealIdentity(AuthContext $ctx, string $tenantId, string $documentId): array
    {
        $this->rootAccount($ctx);
        $tid = strtolower($tenantId);
        $did = strtolower($documentId);
        $this->allow($ctx, ['tenants.identity'], $tid);

        $doc = DB::selectOne(
            'SELECT id, document_type AS documentType, issuing_country AS issuingCountry, identifier_ciphertext
             FROM tenant_identity_documents
             WHERE account_id = ? AND tenant_id = ? AND id = ?',
            [$ctx->accountId, $tid, $did]
        );
        if (!$doc) {
            throw ApiProblem::missing();
        }
        DB::insert(
            'INSERT INTO identity_audit_events(id, actor_user_id, action_code, session_id, request_id)
             VALUES(?, ?, ?, ?, ?)',
            [(string) Str::uuid(), $ctx->userId, 'tenant.identity_revealed', $ctx->familyId, $ctx->requestId]
        );
        return [
            'id' => $doc->id,
            'documentType' => $doc->documentType,
            'issuingCountry' => $doc->issuingCountry,
            'identifier' => CryptoHelper::decryptString($doc->identifier_ciphertext),
        ];
    }

    public function identityFiles(AuthContext $ctx, string $tenantId): array
    {
        $this->rootAccount($ctx);
        $tid = strtolower($tenantId);
        $this->allow($ctx, self::READ_CODES, $tid);

        $rows = DB::select(
            'SELECT a.id, a.identity_document_id AS documentId, a.file_id AS fileId, a.attached_at AS attachedAt,
                    f.original_name AS filename, f.content_type AS contentType, f.byte_size AS byteSize, f.scan_state AS scanState
             FROM tenant_identity_attachments a
             JOIN files f ON f.account_id = a.account_id AND f.id = a.file_id
             WHERE a.account_id = ? AND a.tenant_id = ?
             ORDER BY a.attached_at DESC',
            [$ctx->accountId, $tid]
        );
        return array_map(fn ($r) => [
            'id' => $r->id,
            'documentId' => $r->documentId,
            'fileId' => $r->fileId,
            'filename' => $r->filename,
            'contentType' => $r->contentType,
            'byteSize' => (int) $r->byteSize,
            'scanState' => $r->scanState,
            'attachedAt' => Carbon::parse($r->attachedAt, 'UTC')->toISOString(),
        ], $rows);
    }

    public function attachIdentityFile(AuthContext $ctx, string $tenantId, string $documentId, string $fileId, int $expectedVersion): array
    {
        $this->rootAccount($ctx);
        $tid = strtolower($tenantId);
        $did = strtolower($documentId);
        $fid = strtolower($fileId);
        $this->allow($ctx, ['tenants.identity'], $tid);

        return DB::transaction(function () use ($ctx, $tid, $did, $fid, $expectedVersion) {
            $t = DB::selectOne('SELECT version FROM tenants WHERE account_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $tid]);
            if (!$t) {
                throw ApiProblem::missing();
            }
            if ((int) $t->version !== $expectedVersion) {
                throw ApiProblem::conflict('Reload the tenant record before making this change.');
            }
            $id = (string) Str::uuid();
            DB::insert(
                'INSERT INTO tenant_identity_attachments(id, account_id, tenant_id, identity_document_id, file_id, attached_by)
                 VALUES(?, ?, ?, ?, ?, ?)',
                [$id, $ctx->accountId, $tid, $did, $fid, $ctx->userId]
            );
            return [
                'id' => $id,
                'documentId' => $did,
                'fileId' => $fid,
            ];
        });
    }

    public function portalAccess(AuthContext $ctx, string $tenantId): array
    {
        $this->rootAccount($ctx);
        $tid = strtolower($tenantId);
        $this->allow($ctx, self::READ_CODES, $tid);

        $link = DB::selectOne(
            'SELECT l.id, l.user_id AS userId, l.state, l.grant_version AS grantVersion, u.normalized_login AS email, u.display_name AS displayName
             FROM tenant_links l
             JOIN users u ON u.id = l.user_id
             WHERE l.account_id = ? AND l.tenant_id = ?
             ORDER BY l.id DESC LIMIT 1',
            [$ctx->accountId, $tid]
        );
        $invites = DB::select(
            'SELECT id, state, expires_at AS expiresAt, created_at AS createdAt, accepted_at AS acceptedAt, revoked_at AS revokedAt
             FROM tenant_portal_invitations
             WHERE account_id = ? AND tenant_id = ?
             ORDER BY created_at DESC LIMIT 20',
            [$ctx->accountId, $tid]
        );

        return [
            'link' => $link ? [
                'id' => $link->id,
                'userId' => $link->userId,
                'state' => $link->state,
                'email' => $link->email,
                'displayName' => $link->displayName,
            ] : null,
            'invitations' => array_map(fn ($i) => [
                'id' => $i->id,
                'state' => $i->state,
                'expiresAt' => Carbon::parse($i->expiresAt, 'UTC')->toISOString(),
                'createdAt' => Carbon::parse($i->createdAt, 'UTC')->toISOString(),
                'acceptedAt' => $i->acceptedAt ? Carbon::parse($i->acceptedAt, 'UTC')->toISOString() : null,
                'revokedAt' => $i->revokedAt ? Carbon::parse($i->revokedAt, 'UTC')->toISOString() : null,
            ], $invites),
        ];
    }

    public function invitePortal(AuthContext $ctx, string $tenantId, string $email, int $expectedVersion): array
    {
        $this->rootAccount($ctx);
        $tid = strtolower($tenantId);
        $this->allow($ctx, ['tenants.invite'], $tid);
        $cleanEmail = strtolower(trim($email));
        if (!filter_var($cleanEmail, FILTER_VALIDATE_EMAIL)) {
            throw ApiProblem::bad('Enter a valid email address for the tenant portal invitation.');
        }

        return DB::transaction(function () use ($ctx, $tid, $cleanEmail, $expectedVersion) {
            $t = DB::selectOne('SELECT * FROM tenants WHERE account_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $tid]);
            if (!$t) {
                throw ApiProblem::missing();
            }
            if ((int) $t->version !== $expectedVersion) {
                throw ApiProblem::conflict('Reload the tenant record before sending an invitation.');
            }

            $user = DB::selectOne('SELECT id FROM users WHERE normalized_login = ?', [$cleanEmail]);
            $userId = $user ? $user->id : (string) Str::uuid();
            if (!$user) {
                DB::insert(
                    "INSERT INTO users(id, normalized_login, password_hash, display_name, status, credential_state)
                     VALUES(?, ?, ?, ?, 'active', 'invited')",
                    [$userId, $cleanEmail, CryptoHelper::passwordHash(Str::random(32)), $t->full_name]
                );
            }

            $link = DB::selectOne(
                'SELECT id FROM tenant_links WHERE account_id = ? AND tenant_id = ? AND user_id = ?',
                [$ctx->accountId, $tid, $userId]
            );
            $linkId = $link ? $link->id : (string) Str::uuid();
            if (!$link) {
                DB::insert(
                    "INSERT INTO tenant_links(id, account_id, user_id, resource_id, tenant_id, state)
                     VALUES(?, ?, ?, ?, ?, 'invited')",
                    [$linkId, $ctx->accountId, $userId, $t->resource_id, $tid]
                );
            }

            $rawToken = CryptoHelper::opaqueToken();
            $invId = (string) Str::uuid();
            $expiresAt = Carbon::now('UTC')->addDays(7);
            DB::insert(
                "INSERT INTO tenant_portal_invitations(id, account_id, tenant_id, link_id, to_user_id, token_hash, email_ciphertext, expires_at, state, invited_by)
                 VALUES(?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)",
                [
                    $invId, $ctx->accountId, $tid, $linkId, $userId,
                    CryptoHelper::hmacHex($rawToken),
                    CryptoHelper::encryptString($cleanEmail),
                    $expiresAt->format('Y-m-d H:i:s.u'),
                    $ctx->userId,
                ]
            );

            $res = [
                'id' => $invId,
                'linkId' => $linkId,
                'email' => $cleanEmail,
                'state' => 'pending',
                'expiresAt' => $expiresAt->toISOString(),
            ];
            if (app()->environment('local', 'testing')) {
                $res['testToken'] = $rawToken;
            }
            return $res;
        });
    }

    public function revokePortalAccess(AuthContext $ctx, string $tenantId, string $reason, int $expectedVersion): array
    {
        $this->rootAccount($ctx);
        $tid = strtolower($tenantId);
        $this->allow($ctx, ['tenants.invite'], $tid);

        return DB::transaction(function () use ($ctx, $tid, $reason, $expectedVersion) {
            $t = DB::selectOne('SELECT version FROM tenants WHERE account_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $tid]);
            if (!$t) {
                throw ApiProblem::missing();
            }
            if ((int) $t->version !== $expectedVersion) {
                throw ApiProblem::conflict('Reload the tenant record before revoking portal access.');
            }
            DB::update(
                "UPDATE tenant_links SET state = 'revoked', grant_version = grant_version + 1 WHERE account_id = ? AND tenant_id = ?",
                [$ctx->accountId, $tid]
            );
            DB::update(
                "UPDATE tenant_portal_invitations SET state = 'revoked', revoked_at = UTC_TIMESTAMP(6) WHERE account_id = ? AND tenant_id = ? AND state = 'pending'",
                [$ctx->accountId, $tid]
            );
            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [$ctx->accountId, $ctx->userId, 'tenant.portal_revoked', 'tenant', $tid, $ctx->requestId, trim($reason) ?: 'Portal access revoked']
            );
            return ['revoked' => true];
        });
    }

    public function portalProfile(AuthContext $ctx): array
    {
        if ($ctx->contextType !== 'tenant' || !$ctx->accountId || !$ctx->contextId) {
            throw ApiProblem::denied();
        }
        $link = DB::selectOne(
            "SELECT tenant_id FROM tenant_links WHERE account_id = ? AND id = ? AND user_id = ? AND state = 'active' AND grant_version = ?",
            [$ctx->accountId, $ctx->contextId, $ctx->userId, $ctx->grantVersion]
        );
        if (!$link || !$link->tenant_id) {
            throw ApiProblem::denied();
        }
        $t = DB::selectOne('SELECT * FROM tenants WHERE account_id = ? AND id = ?', [$ctx->accountId, $link->tenant_id]);
        if (!$t) {
            throw ApiProblem::missing();
        }
        return $this->summary($ctx, $t);
    }

    public function editPortalProfile(AuthContext $ctx, array $input, int $expectedVersion, ?string $boundTenantId = null): array
    {
        $profile = $this->portalProfile($ctx);
        $tid = $profile['id'];
        if ($boundTenantId !== null && strtolower($boundTenantId) !== $tid) {
            throw ApiProblem::denied();
        }
        $phone = isset($input['phone']) && trim((string) $input['phone']) !== '' ? trim((string) $input['phone']) : null;
        $email = isset($input['email']) && trim((string) $input['email']) !== '' ? strtolower(trim((string) $input['email'])) : null;
        $channel = in_array($input['preferredChannel'] ?? '', ['sms', 'email'], true) ? $input['preferredChannel'] : ($phone ? 'sms' : 'email');
        $lang = trim((string) ($input['language'] ?? 'en')) ?: 'en';

        if ($phone === null && $email === null) {
            throw ApiProblem::bad('Enter a phone number or email address.');
        }

        return DB::transaction(function () use ($ctx, $tid, $phone, $email, $channel, $lang, $expectedVersion) {
            $t = DB::selectOne('SELECT version FROM tenants WHERE account_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $tid]);
            if ((int) $t->version !== $expectedVersion) {
                throw ApiProblem::conflict('Reload your profile before saving.');
            }
            DB::update(
                'UPDATE tenants SET phone = ?, email = ?, preferred_channel = ?, language = ?, version = version + 1, updated_at = UTC_TIMESTAMP(6)
                 WHERE account_id = ? AND id = ?',
                [$phone, $email, $channel, $lang, $ctx->accountId, $tid]
            );
            return $this->portalProfile($ctx);
        });
    }
}
