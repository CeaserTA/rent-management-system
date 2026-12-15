<?php

namespace App\Services;

use App\Support\ApiProblem;
use App\Support\AuthContext;
use App\Support\CryptoHelper;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class FilesService
{
    private const ALLOWED_MIMES = [
        'application/pdf',
        'image/jpeg',
        'image/png',
        'image/webp',
    ];
    private const MAX_BYTES = 10485760; // 10 MB

    public function __construct(private readonly PropertiesService $properties) {}

    private function storageRoot(): string
    {
        $configured = env('PRIVATE_STORAGE_PATH');
        $root = is_string($configured) && trim($configured) !== '' ? trim($configured) : storage_path('app/private-ndaru');
        if (!is_dir($root)) {
            @mkdir($root, 0750, true);
        }
        return rtrim($root, DIRECTORY_SEPARATOR);
    }

    private function safePath(string $objectKey): string
    {
        $clean = ltrim(str_replace(['..', '\\'], ['', '/'], $objectKey), '/');
        return $this->storageRoot() . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $clean);
    }

    private function view(object $row): array
    {
        return [
            'id' => $row->id,
            'parentId' => $row->parent_id,
            'filename' => $row->original_name,
            'contentType' => $row->content_type,
            'byteSize' => (int) $row->byte_size,
            'sensitivity' => $row->sensitivity,
            'scanState' => $row->scan_state,
            'version' => (int) $row->version,
            'createdAt' => Carbon::parse($row->created_at, 'UTC')->toISOString(),
        ];
    }

    private function canAccessResource(AuthContext $ctx, string $parentId, string $perm, bool $identity = false): bool
    {
        if ($ctx->contextType === 'tenant') {
            if ($perm !== 'files.read' || $identity) {
                return false;
            }
            $own = DB::selectOne(
                "SELECT 1 AS ok FROM protected_resources
                 WHERE account_id = ? AND id = ? AND owner_user_id = ? AND access_class = 'tenant_read'",
                [$ctx->accountId, strtolower($parentId), $ctx->userId]
            );
            return $own !== null;
        }
        if ($ctx->contextType !== 'membership' || $ctx->role === 'coowner') {
            return false;
        }
        if ($this->properties->isPrincipal($ctx)) {
            return true;
        }
        $pid = strtolower($parentId);
        $codes = $identity ? [$perm, 'tenants.identity'] : [$perm];
        $ph = implode(',', array_fill(0, count($codes), '?'));
        $row = DB::selectOne(
            "SELECT 1 AS ok FROM membership_grants g
             WHERE g.account_id = ? AND g.membership_id = ? AND g.permission_code IN ($ph)
               AND (
                 g.resource_id IS NULL
                 OR g.resource_id = ?
                 OR EXISTS (SELECT 1 FROM leases l WHERE l.account_id = g.account_id AND l.id = ? AND l.property_id = g.resource_id)
                 OR EXISTS (SELECT 1 FROM leases l WHERE l.account_id = g.account_id AND l.tenant_id = ? AND l.property_id = g.resource_id)
                 OR (EXISTS (SELECT 1 FROM tenants t WHERE t.account_id = g.account_id AND t.id = ?) AND NOT EXISTS (SELECT 1 FROM leases l WHERE l.account_id = g.account_id AND l.tenant_id = ?))
               )
             LIMIT 1",
            array_merge([$ctx->accountId, $ctx->contextId], $codes, [$pid, $pid, $pid, $pid, $pid])
        );
        return $row !== null;
    }

    private function issueTicket(AuthContext $ctx, string $fileId, string $mode): array
    {
        $raw = CryptoHelper::opaqueToken();
        $ttl = max(60, (int) env('FILE_URL_TTL_SECONDS', 300));
        $expiresAt = Carbon::now('UTC')->addSeconds($ttl);
        $claims = [
            'sub' => $ctx->userId,
            'sid' => $ctx->familyId,
            'uv' => $ctx->authVersion,
            'accountId' => $ctx->accountId,
            'contextId' => $ctx->contextId,
            'contextType' => $ctx->contextType,
            'role' => $ctx->role,
            'gv' => $ctx->grantVersion,
        ];
        DB::insert(
            'INSERT INTO file_tickets(id, account_id, file_id, token_hash, mode, claims, expires_at)
             VALUES(?, ?, ?, ?, ?, ?, ?)',
            [
                (string) Str::uuid(),
                $ctx->accountId,
                $fileId,
                CryptoHelper::hmacHex($raw),
                $mode,
                json_encode($claims, JSON_THROW_ON_ERROR),
                $expiresAt->format('Y-m-d H:i:s.u'),
            ]
        );
        return [
            'url' => "/api/v1/accounts/{$ctx->accountId}/files/{$fileId}/content?ticket={$raw}",
            'expiresAt' => $expiresAt->toISOString(),
        ];
    }

    public function list(AuthContext $ctx): array
    {
        if (!$ctx->accountId) {
            throw ApiProblem::denied();
        }
        $rows = DB::select(
            'SELECT * FROM files WHERE account_id = ? ORDER BY created_at DESC LIMIT 100',
            [$ctx->accountId]
        );
        $items = [];
        foreach ($rows as $r) {
            if ($this->canAccessResource($ctx, $r->parent_id, 'files.read', $r->sensitivity === 'identity')) {
                $items[] = $this->view($r);
            }
        }
        return ['items' => $items];
    }

    public function inspect(AuthContext $ctx, string $fileId): array
    {
        $row = DB::selectOne('SELECT * FROM files WHERE account_id = ? AND id = ?', [$ctx->accountId, strtolower($fileId)]);
        if (!$row) {
            throw ApiProblem::missing();
        }
        if (!$this->canAccessResource($ctx, $row->parent_id, 'files.read', $row->sensitivity === 'identity')) {
            throw ApiProblem::denied();
        }
        return $this->view($row);
    }

    public function createIntent(AuthContext $ctx, array $input): array
    {
        $parentId = strtolower(trim((string) ($input['parentId'] ?? '')));
        $filename = trim((string) ($input['filename'] ?? ''));
        $contentType = strtolower(trim((string) ($input['contentType'] ?? '')));
        $byteSize = (int) ($input['byteSize'] ?? 0);
        $sha256 = strtolower(trim((string) ($input['sha256'] ?? '')));
        $sensitivity = (string) ($input['sensitivity'] ?? 'standard');

        if (!Str::isUuid($parentId) || $filename === '' || !in_array($contentType, self::ALLOWED_MIMES, true) || $byteSize <= 0 || $byteSize > self::MAX_BYTES || !preg_match('/^[a-f0-9]{64}$/', $sha256) || !in_array($sensitivity, ['standard', 'identity'], true)) {
            throw ApiProblem::bad('Check file name, supported type (PDF/JPEG/PNG/WebP), size (max 10 MB), and SHA-256.');
        }

        if (!$this->canAccessResource($ctx, $parentId, 'files.upload', $sensitivity === 'identity')) {
            throw ApiProblem::denied();
        }

        $isLease = DB::selectOne('SELECT 1 AS ok FROM leases WHERE account_id = ? AND id = ?', [$ctx->accountId, $parentId]) !== null;
        if ($sensitivity === 'identity' && $isLease) {
            throw ApiProblem::bad('Lease documents use standard sensitivity; identity evidence belongs to the tenant record.');
        }
        $isTenant = DB::selectOne('SELECT 1 AS ok FROM tenants WHERE account_id = ? AND id = ?', [$ctx->accountId, $parentId]) !== null;
        if ($sensitivity !== 'identity' && $isTenant) {
            throw ApiProblem::bad('Tenant identity copies require identity sensitivity.');
        }

        return DB::transaction(function () use ($ctx, $parentId, $filename, $contentType, $byteSize, $sha256, $sensitivity) {
            $id = (string) Str::uuid();
            $objectKey = "accounts/{$ctx->accountId}/quarantine/{$id}";
            DB::insert(
                "INSERT INTO files(id, account_id, parent_id, opaque_object_key, original_name, content_type, byte_size, sha256, sensitivity, scan_state, uploader)
                 VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, 'quarantine', ?)",
                [$id, $ctx->accountId, $parentId, $objectKey, $filename, $contentType, $byteSize, $sha256, $sensitivity, $ctx->userId]
            );
            $ticket = $this->issueTicket($ctx, $id, 'upload');
            DB::insert(
                'INSERT INTO audit_events(account_id, actor_user_id, action_code, target_type, target_id, request_id, reason)
                 VALUES(?, ?, ?, ?, ?, ?, ?)',
                [$ctx->accountId, $ctx->userId, 'file.upload_intent_created', 'file', $id, $ctx->requestId, 'Upload intent created']
            );
            return [
                'id' => $id,
                'version' => 1,
                'scanState' => 'quarantine',
                'upload' => array_merge($ticket, [
                    'method' => 'PUT',
                    'contentType' => 'application/octet-stream',
                ]),
            ];
        });
    }

    private function matchesMagicBytes(string $contentType, string $bytes): bool
    {
        return match ($contentType) {
            'application/pdf' => str_starts_with($bytes, '%PDF-'),
            'image/png' => str_starts_with($bytes, "\x89PNG\r\n\x1a\n"),
            'image/jpeg' => str_starts_with($bytes, "\xFF\xD8\xFF"),
            'image/webp' => strlen($bytes) >= 12 && substr($bytes, 0, 4) === 'RIFF' && substr($bytes, 8, 4) === 'WEBP',
            default => false,
        };
    }

    public function uploadContent(string $accountId, string $fileId, string $ticket, string $rawBytes): array
    {
        $aid = strtolower($accountId);
        $fid = strtolower($fileId);
        if ($ticket === '') {
            throw ApiProblem::denied('Upload ticket is required.');
        }

        $tRow = DB::selectOne(
            "SELECT * FROM file_tickets
             WHERE account_id = ? AND file_id = ? AND token_hash = ? AND mode = 'upload' AND expires_at > UTC_TIMESTAMP(6)",
            [$aid, $fid, CryptoHelper::hmacHex($ticket)]
        );
        if (!$tRow) {
            throw ApiProblem::denied('Upload ticket is invalid or expired.');
        }

        $file = DB::selectOne('SELECT * FROM files WHERE account_id = ? AND id = ?', [$aid, $fid]);
        if (!$file) {
            throw ApiProblem::missing();
        }
        if (strlen($rawBytes) !== (int) $file->byte_size) {
            throw ApiProblem::bad('Uploaded file size does not match the declared size.');
        }
        $actualHash = hash('sha256', $rawBytes);
        if (!hash_equals(strtolower((string) $file->sha256), $actualHash)) {
            throw ApiProblem::bad('Uploaded file checksum does not match SHA-256.');
        }
        if (!$this->matchesMagicBytes((string) $file->content_type, $rawBytes)) {
            throw ApiProblem::bad('File contents do not match the declared file type.');
        }

        $path = $this->safePath((string) $file->opaque_object_key);
        $dir = dirname($path);
        if (!is_dir($dir)) {
            @mkdir($dir, 0750, true);
        }
        file_put_contents($path, $rawBytes, LOCK_EX);

        return ['uploaded' => true, 'byteSize' => strlen($rawBytes), 'sha256' => $actualHash];
    }

    public function completeUpload(AuthContext $ctx, string $fileId, int $expectedVersion): array
    {
        $fid = strtolower($fileId);
        return DB::transaction(function () use ($ctx, $fid, $expectedVersion) {
            $file = DB::selectOne('SELECT * FROM files WHERE account_id = ? AND id = ? FOR UPDATE', [$ctx->accountId, $fid]);
            if (!$file) {
                throw ApiProblem::missing();
            }
            if (!$this->canAccessResource($ctx, $file->parent_id, 'files.upload', $file->sensitivity === 'identity')) {
                throw ApiProblem::denied();
            }
            if ((int) $file->version !== $expectedVersion) {
                throw ApiProblem::conflict('File state changed since you loaded it.');
            }

            $qPath = $this->safePath((string) $file->opaque_object_key);
            if (!is_file($qPath)) {
                throw ApiProblem::bad('File content has not been uploaded yet.');
            }

            // Promote from quarantine to clean private directory outside public_html
            $cleanKey = "accounts/{$ctx->accountId}/clean/{$fid}";
            $cleanPath = $this->safePath($cleanKey);
            $dir = dirname($cleanPath);
            if (!is_dir($dir)) {
                @mkdir($dir, 0750, true);
            }
            @rename($qPath, $cleanPath);

            DB::update(
                "UPDATE files SET clean_object_key = ?, scan_state = 'clean', version = version + 1 WHERE account_id = ? AND id = ?",
                [$cleanKey, $ctx->accountId, $fid]
            );
            DB::insert(
                'INSERT INTO document_links(account_id, file_id, parent_id) VALUES(?, ?, ?)',
                [$ctx->accountId, $fid, $file->parent_id]
            );
            DB::delete("DELETE FROM file_tickets WHERE account_id = ? AND file_id = ? AND mode = 'upload'", [$ctx->accountId, $fid]);

            $updated = DB::selectOne('SELECT * FROM files WHERE account_id = ? AND id = ?', [$ctx->accountId, $fid]);
            return $this->view($updated);
        });
    }

    public function downloadTicket(AuthContext $ctx, string $fileId): array
    {
        $fid = strtolower($fileId);
        $file = DB::selectOne('SELECT * FROM files WHERE account_id = ? AND id = ?', [$ctx->accountId, $fid]);
        if (!$file) {
            throw ApiProblem::missing();
        }
        if (!$this->canAccessResource($ctx, $file->parent_id, 'files.read', $file->sensitivity === 'identity')) {
            throw ApiProblem::denied();
        }
        if ($file->scan_state !== 'clean' || !$file->clean_object_key) {
            throw ApiProblem::conflict('This file is held for review and cannot be downloaded.');
        }
        return $this->issueTicket($ctx, $fid, 'download');
    }

    public function downloadContent(string $accountId, string $fileId, string $ticket): array
    {
        $aid = strtolower($accountId);
        $fid = strtolower($fileId);
        if ($ticket === '') {
            throw ApiProblem::denied('Download ticket is required.');
        }

        $tRow = DB::selectOne(
            "SELECT * FROM file_tickets
             WHERE account_id = ? AND file_id = ? AND token_hash = ? AND mode = 'download' AND expires_at > UTC_TIMESTAMP(6)",
            [$aid, $fid, CryptoHelper::hmacHex($ticket)]
        );
        if (!$tRow) {
            throw ApiProblem::denied('Download ticket is invalid or expired.');
        }

        $file = DB::selectOne('SELECT * FROM files WHERE account_id = ? AND id = ?', [$aid, $fid]);
        if (!$file || $file->scan_state !== 'clean' || !$file->clean_object_key) {
            throw ApiProblem::missing();
        }

        $path = $this->safePath((string) $file->clean_object_key);
        if (!is_file($path)) {
            throw ApiProblem::missing('Stored file content could not be found.');
        }

        return [
            'name' => (string) $file->original_name,
            'type' => (string) $file->content_type,
            'bytes' => file_get_contents($path),
        ];
    }
}
