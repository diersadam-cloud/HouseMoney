import "server-only";

/**
 * In-memory fixed-window limiter (per server instance). Sufficient for a single
 * household deployment; swap for a shared store (e.g. Postgres/Redis) when running
 * multiple instances. Used for pairing-code and PIN attempts on top of DB lockouts.
 */
const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(key: string, limit: number, windowMs: number): { ok: boolean; retryAfterMs: number } {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 10_000) for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
    return { ok: true, retryAfterMs: 0 };
  }
  b.count++;
  return b.count > limit ? { ok: false, retryAfterMs: b.resetAt - now } : { ok: true, retryAfterMs: 0 };
}

/** True when `key` has reached `limit` in its current window (does not count this call). */
export function isLimited(key: string, limit: number): { limited: boolean; retryAfterMs: number } {
  const b = buckets.get(key), now = Date.now();
  if (!b || b.resetAt <= now) return { limited: false, retryAfterMs: 0 };
  return { limited: b.count >= limit, retryAfterMs: b.resetAt - now };
}

/** Counts one failed attempt (e.g. a wrong pairing code) against `key`. */
export function recordFailure(key: string, windowMs: number) {
  const now = Date.now(), b = buckets.get(key);
  if (!b || b.resetAt <= now) buckets.set(key, { count: 1, resetAt: now + windowMs });
  else b.count++;
}
