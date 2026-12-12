import { z } from 'zod';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { redisConnection } from './service-timeout.js';
const bool = z.enum(['true', 'false']).transform((v) => v === 'true');
function isWithin(parent: string, child: string) {
  const path = relative(parent, child);
  return path === '' || (path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path));
}
function privateHomeStorage(storageDir: string, home: string | undefined) {
  if (!home || !isAbsolute(home) || !isAbsolute(storageDir)) return false;
  const homePath = resolve(home);
  const storagePath = resolve(storageDir);
  const relativeToHome = relative(homePath, storagePath);
  return (
    relativeToHome !== '' &&
    isWithin(homePath, storagePath) &&
    !isWithin(resolve(homePath, 'public_html'), storagePath)
  );
}
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_HOST: z.string().default('127.0.0.1'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  WEB_ORIGIN: z.url(),
  DATABASE_URL: z.union([z.string().startsWith('postgresql://'), z.string().startsWith('mysql://')]),
  WORKER_DATABASE_URL: z
    .union([z.string().startsWith('postgresql://'), z.string().startsWith('mysql://')])
    .optional(),
  ACCOUNTS_DATABASE_URL: z
    .union([z.string().startsWith('postgresql://'), z.string().startsWith('mysql://')])
    .optional(),
  INVITATION_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(48),
  INVITATION_SPOOL_DIR: z.string().default('../../.cache/phase2/invitations'),
  INVITATION_TRANSPORT: z.enum(['dev-spool', 'smtp']).default('dev-spool'),
  TENANT_IDENTITY_KEY: z
    .string()
    .regex(/^[A-Za-z0-9_-]{43}$/)
    .optional(),
  AUTH_JWT_SECRET: z.string().min(32),
  AUTH_TOKEN_PEPPER: z.string().min(32),
  JWT_ISSUER: z.string().default('rental-api'),
  JWT_AUDIENCE: z.string().default('rental-web'),
  ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(600),
  REFRESH_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  RECOVERY_TTL_MINUTES: z.coerce.number().int().min(5).max(60).default(15),
  COOKIE_SECURE: bool.default(false),
  RECOVERY_TRANSPORT: z.enum(['dev-spool', 'smtp']).default('dev-spool'),
  RECOVERY_SPOOL_DIR: z.string().default('../../.cache/phase1/recovery'),
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_DIR: z.string().default('../../.cache/phase1/objects'),
  FILE_SCAN_MODE: z.enum(['clamav', 'unscanned']).default('clamav'),
  MAX_UPLOAD_BYTES: z.coerce.number().int().min(1).max(20971520).default(10485760),
  FILE_URL_TTL_SECONDS: z.coerce.number().int().min(30).max(600).default(300),
  SCANNER_DRIVER: z.enum(['clamav']).default('clamav'),
  CLAMAV_HOST: z.string().default('127.0.0.1'),
  CLAMAV_PORT: z.coerce.number().int().default(3310),
  REDIS_URL: z.string().default('redis://127.0.0.1:6379'),
  BACKGROUND_JOBS: z.enum(['bullmq', 'database-cron']).default('bullmq'),
  QUEUE_NAME: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,64}$/)
    .default('rental-foundation'),
  QUEUE_PREFIX: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,64}$/)
    .default('rental'),
  QUEUE_READY_TIMEOUT_MS: z.coerce.number().int().min(100).max(30000).default(3000),
  WORKER_ENABLED: bool.default(false),
  BILLING_ENGINE: z.enum(['native', 'outbox', 'disabled']).default('disabled'),
  BILLING_POLL_MS: z.coerce.number().int().min(1000).max(3600000).default(60000),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().default(465),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.string().optional(),
  SMTP_TLS_CA_FILE: z.string().optional(),
  SMTP_TLS_SERVERNAME: z.string().optional(),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().default('rental-private'),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  NDARU_ORGANIZATION_ID: z.uuid().optional(),
});
export type Config = z.infer<typeof schema>;
export function config(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse({
    ...env,
    API_PORT: env.API_PORT ?? env.PORT ?? '4000',
    BILLING_ENGINE: env.BILLING_ENGINE ?? (env.NODE_ENV === 'production' ? 'disabled' : 'native'),
  });
  if (!parsed.success)
    throw new Error(
      'Invalid/missing configuration: ' +
        parsed.error.issues.map((i) => i.path.join('.')).join(', '),
    );
  const c = parsed.data;
  if (
    c.AUTH_JWT_SECRET === c.AUTH_TOKEN_PEPPER ||
    c.AUTH_JWT_SECRET.startsWith('REPLACE_') ||
    c.AUTH_TOKEN_PEPPER.startsWith('REPLACE_')
  )
    throw new Error('Distinct random authentication secrets required.');
  const origin = new URL(c.WEB_ORIGIN);
  if (origin.origin !== c.WEB_ORIGIN) throw new Error('WEB_ORIGIN must be an exact origin.');
  if (
    c.NODE_ENV === 'production' &&
    (!c.COOKIE_SECURE ||
      origin.protocol !== 'https:' ||
      c.RECOVERY_TRANSPORT !== 'smtp' ||
      c.INVITATION_TRANSPORT !== 'smtp')
  )
    throw new Error('Production requires secure cookies, HTTPS origin and SMTP recovery.');
  if (c.NODE_ENV === 'production' && c.STORAGE_DRIVER === 'local') {
    if (!privateHomeStorage(c.STORAGE_DIR, env.HOME))
      throw new Error('Production local storage must use an absolute private path inside HOME and outside public_html.');
  }
  if (
    (c.RECOVERY_TRANSPORT === 'smtp' || c.INVITATION_TRANSPORT === 'smtp') &&
    ![c.SMTP_HOST, c.SMTP_USER, c.SMTP_PASSWORD, c.SMTP_FROM].every(Boolean)
  )
    throw new Error('SMTP recovery configuration is incomplete.');
  if (
    c.STORAGE_DRIVER === 's3' &&
    ![c.S3_ENDPOINT, c.S3_ACCESS_KEY_ID, c.S3_SECRET_ACCESS_KEY].every(Boolean)
  )
    throw new Error('Private S3 configuration is incomplete.');
  if (c.FILE_SCAN_MODE === 'unscanned' && !c.DATABASE_URL.startsWith('mysql://'))
    throw new Error('Unscanned private-file mode is supported only with the MariaDB schema.');
  if (c.NODE_ENV === 'production' && !c.ACCOUNTS_DATABASE_URL)
    throw new Error('Production account administration database is required.');
  if (c.NODE_ENV === 'production' && !c.TENANT_IDENTITY_KEY)
    throw new Error('Protected tenant identity key is required in production.');
  if (
    c.TENANT_IDENTITY_KEY &&
    [c.AUTH_JWT_SECRET, c.AUTH_TOKEN_PEPPER].includes(c.TENANT_IDENTITY_KEY)
  )
    throw new Error('Protected identity key must be separate from authentication secrets.');
  if (
    c.NODE_ENV === 'production' &&
    c.DATABASE_URL.startsWith('mysql://') &&
    c.BACKGROUND_JOBS !== 'database-cron'
  )
    throw new Error('MariaDB production deployments require BACKGROUND_JOBS=database-cron.');
  if (c.BACKGROUND_JOBS === 'bullmq') redisConnection(c.REDIS_URL);
  return c;
}
