<?php

namespace App\Support;

class CryptoHelper
{
    public static function b64uEncode(string $bytes): string
    {
        return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');
    }

    public static function b64uDecode(string $encoded): string
    {
        $pad = strlen($encoded) % 4;
        if ($pad > 0) {
            $encoded .= str_repeat('=', 4 - $pad);
        }
        $decoded = base64_decode(strtr($encoded, '-_', '+/'), true);
        if ($decoded === false) {
            throw ApiProblem::bad('Invalid base64url encoding.');
        }
        return $decoded;
    }

    public static function opaque(): string
    {
        return self::b64uEncode(random_bytes(32));
    }

    public static function pepper(): string
    {
        $pepper = (string) config('ndaru.auth_token_pepper', '');
        if (strlen($pepper) < 32) {
            throw new \RuntimeException('AUTH_TOKEN_PEPPER must be at least 32 characters.');
        }
        return $pepper;
    }

    public static function jwtSecret(): string
    {
        $secret = (string) config('ndaru.auth_jwt_secret', '');
        if (strlen($secret) < 32) {
            throw new \RuntimeException('AUTH_JWT_SECRET must be at least 32 characters.');
        }
        return $secret;
    }

    public static function tokenHash(string $token): string
    {
        return hash_hmac('sha256', $token, self::pepper());
    }

    public static function passwordHash(string $password): string
    {
        $algo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_BCRYPT;
        return password_hash($password, $algo);
    }

    public static function verifyPassword(string $password, ?string $encoded): bool
    {
        if (!$encoded || str_starts_with($encoded, 'scrypt$')) {
            return false;
        }
        return password_verify($password, $encoded);
    }

    public static function issueAccessToken(array $claims): string
    {
        $now = time();
        $ttl = (int) config('ndaru.access_ttl_seconds', 600);
        $header = self::b64uEncode(json_encode(['alg' => 'HS256', 'typ' => 'JWT'], JSON_THROW_ON_ERROR));
        $payload = self::b64uEncode(json_encode(array_merge($claims, [
            'iat' => $now,
            'exp' => $now + $ttl,
            'iss' => (string) config('ndaru.jwt_issuer', 'rental-api'),
            'aud' => (string) config('ndaru.jwt_audience', 'rental-web'),
        ]), JSON_THROW_ON_ERROR));
        $sig = self::b64uEncode(hash_hmac('sha256', $header . '.' . $payload, self::jwtSecret(), true));
        return $header . '.' . $payload . '.' . $sig;
    }

    public static function verifyAccessToken(string $token): array
    {
        $parts = explode('.', $token);
        if (count($parts) !== 3) {
            throw ApiProblem::unauthorized();
        }
        [$h, $p, $s] = $parts;
        try {
            $header = json_decode(self::b64uDecode($h), true, 512, JSON_THROW_ON_ERROR);
            $payload = json_decode(self::b64uDecode($p), true, 512, JSON_THROW_ON_ERROR);
        } catch (\Throwable) {
            throw ApiProblem::unauthorized();
        }
        if (($header['alg'] ?? null) !== 'HS256' || ($header['typ'] ?? null) !== 'JWT') {
            throw ApiProblem::unauthorized();
        }
        $expectedSig = self::b64uEncode(hash_hmac('sha256', $h . '.' . $p, self::jwtSecret(), true));
        if (!hash_equals($expectedSig, $s)) {
            throw ApiProblem::unauthorized();
        }
        $now = time();
        if (
            !is_array($payload) ||
            empty($payload['sub']) ||
            empty($payload['sid']) ||
            !isset($payload['uv']) ||
            !isset($payload['exp']) ||
            (int) $payload['exp'] <= $now ||
            ($payload['iss'] ?? null) !== (string) config('ndaru.jwt_issuer', 'rental-api') ||
            ($payload['aud'] ?? null) !== (string) config('ndaru.jwt_audience', 'rental-web')
        ) {
            throw ApiProblem::unauthorized();
        }
        return $payload;
    }

    public static function csrfToken(): string
    {
        $nonce = self::opaque();
        $sig = self::b64uEncode(hash_hmac('sha256', 'csrf:' . $nonce, self::pepper(), true));
        return $nonce . '.' . $sig;
    }

    public static function verifyCsrf(?string $headerValue, ?string $cookieValue): void
    {
        if (!$headerValue || !$cookieValue) {
            throw ApiProblem::bad('Request verification token required.');
        }
        $parts = explode('.', $headerValue);
        if (count($parts) !== 2 || $parts[0] === '' || $parts[1] === '') {
            throw ApiProblem::bad('Invalid request verification token.');
        }
        [$nonce, $sig] = $parts;
        $expected = self::b64uEncode(hash_hmac('sha256', 'csrf:' . $nonce, self::pepper(), true));
        if (!hash_equals($headerValue, $cookieValue) || !hash_equals($expected, $sig)) {
            throw ApiProblem::bad('Invalid request verification token.');
        }
    }

    public static function encrypt(string $plaintext): string
    {
        $iv = random_bytes(12);
        $key = hash('sha256', 'recovery-delivery:' . self::pepper(), true);
        $tag = '';
        $ciphertext = openssl_encrypt($plaintext, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag, '', 16);
        if ($ciphertext === false) {
            throw new \RuntimeException('Encryption failed.');
        }
        return self::b64uEncode($iv . $tag . $ciphertext);
    }

    public static function decrypt(string $encoded): string
    {
        $all = self::b64uDecode($encoded);
        if (strlen($all) < 28) {
            throw ApiProblem::bad('Invalid encrypted payload.');
        }
        $iv = substr($all, 0, 12);
        $tag = substr($all, 12, 16);
        $ciphertext = substr($all, 28);
        $key = hash('sha256', 'recovery-delivery:' . self::pepper(), true);
        $plaintext = openssl_decrypt($ciphertext, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag);
        if ($plaintext === false) {
            throw ApiProblem::bad('Unable to decrypt payload.');
        }
        return $plaintext;
    }

    public static function opaqueToken(): string
    {
        return self::opaque();
    }

    public static function hmacHex(string $value): string
    {
        return self::tokenHash($value);
    }

    public static function encryptString(string $plaintext): string
    {
        return self::encrypt($plaintext);
    }

    public static function decryptString(string $encoded): string
    {
        return self::decrypt($encoded);
    }

    public static function canonicalJson(mixed $value): string
    {
        if (!is_array($value)) {
            return json_encode($value, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        }
        if (array_is_list($value)) {
            return '[' . implode(',', array_map([self::class, 'canonicalJson'], $value)) . ']';
        }
        ksort($value, SORT_STRING);
        $pairs = [];
        foreach ($value as $k => $v) {
            $pairs[] = json_encode((string) $k) . ':' . self::canonicalJson($v);
        }
        return '{' . implode(',', $pairs) . '}';
    }
}
