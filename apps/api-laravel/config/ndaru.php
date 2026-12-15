<?php

return [
    'auth_jwt_secret' => env('AUTH_JWT_SECRET', ''),
    'auth_token_pepper' => env('AUTH_TOKEN_PEPPER', ''),
    'jwt_issuer' => env('JWT_ISSUER', 'rental-api'),
    'jwt_audience' => env('JWT_AUDIENCE', 'rental-web'),
    'access_ttl_seconds' => (int) env('ACCESS_TTL_SECONDS', 600),
    'refresh_ttl_days' => (int) env('REFRESH_TTL_DAYS', 7),
    'recovery_ttl_minutes' => (int) env('RECOVERY_TTL_MINUTES', 15),
    'invitation_ttl_hours' => (int) env('INVITATION_TTL_HOURS', 48),
    'cookie_secure' => filter_var(env('COOKIE_SECURE', false), FILTER_VALIDATE_BOOL),
    'web_origin' => rtrim((string) env('WEB_ORIGIN', 'http://127.0.0.1:8000'), '/'),
    'organization_id' => env('NDARU_ORGANIZATION_ID') ? strtolower((string) env('NDARU_ORGANIZATION_ID')) : null,
    'invitation_transport' => env('INVITATION_TRANSPORT', 'dev-spool'),
    'recovery_transport' => env('RECOVERY_TRANSPORT', 'dev-spool'),
    'storage_dir' => env('STORAGE_DIR', storage_path('app/private-files')),
];
