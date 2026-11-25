import { dependency } from './errors.js';
export async function serviceDeadline<T>(
  operation: PromiseLike<T>,
  milliseconds: number,
  message = 'A required service did not respond in time.',
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(operation),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(dependency(message)), milliseconds);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
export function redisConnection(url: string, worker = false) {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new Error('REDIS_URL is invalid.');
  }
  if (
    !['redis:', 'rediss:'].includes(u.protocol) ||
    !u.hostname ||
    u.search ||
    u.hash ||
    !/^\/(?:0|[1-9][0-9]*)?$/.test(u.pathname || '/')
  )
    throw new Error('REDIS_URL must identify a Redis host and numeric database.');
  const db = Number(u.pathname.slice(1) || 0);
  if (!Number.isSafeInteger(db) || db > 2147483647)
    throw new Error('REDIS_URL database is invalid.');
  return {
    host: u.hostname.replace(/^\[|\]$/g, ''),
    port: Number(u.port) || 6379,
    db,
    username: u.username ? decodeURIComponent(u.username) : undefined,
    password: u.password ? decodeURIComponent(u.password) : undefined,
    tls: u.protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest: worker ? null : 1,
    enableOfflineQueue: worker,
    connectTimeout: 2000,
    lazyConnect: true,
  };
}
