<?php

namespace App\Support;

use RuntimeException;

class ApiProblem extends RuntimeException
{
    public function __construct(
        public readonly int $status,
        public readonly string $errorCode,
        string $message,
        public readonly ?array $fields = null,
    ) {
        parent::__construct($message);
    }

    public static function bad(string $message = 'Malformed request.', ?array $fields = null): self
    {
        return new self(400, 'INVALID_REQUEST', $message, $fields);
    }

    public static function unauthorized(string $message = 'Sign in again to continue.'): self
    {
        return new self(401, 'UNAUTHENTICATED', $message);
    }

    public static function denied(string $message = 'This action is not permitted.'): self
    {
        return new self(403, 'FORBIDDEN', $message);
    }

    public static function missing(string $message = 'Record not found.'): self
    {
        return new self(404, 'NOT_FOUND', $message);
    }

    public static function conflict(string $message): self
    {
        return new self(409, 'CONFLICT', $message);
    }

    public static function gone(string $message = 'This endpoint has been retired.'): self
    {
        return new self(410, 'ENDPOINT_RETIRED', $message);
    }

    public static function invalidInvitation(string $message = 'Invitation is invalid or expired.'): self
    {
        return new self(422, 'INVALID_INVITATION', $message);
    }
}
