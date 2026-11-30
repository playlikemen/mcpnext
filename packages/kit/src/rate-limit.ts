export interface RateLimiter {
  take(key: string): { readonly allowed: boolean; readonly retryAfterSeconds: number };
}

/**
 * Fixed one-minute window per key, held in memory. On Workers this is per isolate,
 * so it is a best-effort brake rather than an exact quota.
 */
export function createRateLimiter(
  perMinute: number,
  now: () => number = Date.now,
  maxKeys = 50_000,
): RateLimiter {
  const windows = new Map<string, { start: number; count: number }>();
  return {
    take(key) {
      if (perMinute <= 0) return { allowed: true, retryAfterSeconds: 0 };
      const t = now();
      const current = windows.get(key);
      if (!current || t - current.start >= 60_000) {
        if (windows.size >= maxKeys) windows.clear();
        windows.set(key, { start: t, count: 1 });
        return { allowed: true, retryAfterSeconds: 0 };
      }
      if (current.count >= perMinute) {
        return { allowed: false, retryAfterSeconds: Math.ceil((current.start + 60_000 - t) / 1000) };
      }
      windows.set(key, { start: current.start, count: current.count + 1 });
      return { allowed: true, retryAfterSeconds: 0 };
    },
  };
}
