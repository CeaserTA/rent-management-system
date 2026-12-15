<?php

namespace App\Support;

class AuthContext
{
    public function __construct(
        public readonly string $userId,
        public readonly string $familyId,
        public readonly int $authVersion,
        public readonly string $requestId,
        public readonly ?string $accountId = null,
        public readonly ?string $contextId = null,
        public readonly ?string $contextType = null,
        public readonly ?string $role = null,
        public readonly ?int $grantVersion = null,
        public readonly bool $isSuperAdmin = false,
    ) {}
}
