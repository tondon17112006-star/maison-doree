import type { RequestHandler } from 'express';
import { AppError } from './error-handler.js';

// Cheap per-process guard runs before hashing/SQL. The auth service additionally
// persists per-identity/IP budgets in SQL for restart and multi-process safety.
export function authRateLimit(now: () => number = Date.now): RequestHandler {
  const buckets = new Map<string, { count: number; until: number }>();
  const windowMs = 60_000;
  return (request, response, next) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Referrer-Policy', 'no-referrer');
    const at = now();
    const key = request.ip ?? request.socket.remoteAddress ?? 'unknown';
    let bucket = buckets.get(key);
    if (!bucket || bucket.until <= at) {
      for (const [address, entry] of buckets) if (entry.until <= at) buckets.delete(address);
      if (buckets.size >= 10_000) {
        response.setHeader('Retry-After', '60');
        next(new AppError(429, 'AUTH_RATE_LIMITED', 'Có quá nhiều yêu cầu. Vui lòng thử lại sau một phút.'));
        return;
      }
      bucket = { count: 0, until: at + windowMs };
      buckets.set(key, bucket);
    }
    bucket.count++;
    if (bucket.count > 30) {
      response.setHeader('Retry-After', String(Math.max(1, Math.ceil((bucket.until - at) / 1000))));
      next(new AppError(429, 'AUTH_RATE_LIMITED', 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.'));
      return;
    }
    next();
  };
}
