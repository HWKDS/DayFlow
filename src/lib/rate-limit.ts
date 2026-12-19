interface RateLimitEntry {
  timestamps: number[];
}

const store = new Map<string, RateLimitEntry>();

/**
 * Sliding-window rate limiter keyed by client IP + email.
 * Default: max 8 attempts per 15 minutes.
 *
 * NOTE (Serverless Deployment): This store lives in process memory, so on
 * multi-instance serverless platforms (such as Vercel), limits are enforced
 * per warm instance rather than globally shared across regions. For strict
 * distributed rate limiting, back this helper with Upstash Redis or Vercel KV.
 */
export function checkRateLimit(
  key: string,
  maxAttempts: number = 8,
  windowMs: number = 15 * 60 * 1000
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const now = Date.now();
  const cutoff = now - windowMs;

  const entry = store.get(key) ?? { timestamps: [] };
  entry.timestamps = entry.timestamps.filter((t) => t > cutoff);

  if (entry.timestamps.length >= maxAttempts) {
    const oldest = entry.timestamps[0];
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + windowMs - now) / 1000)
    );
    store.set(key, entry);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  entry.timestamps.push(now);
  store.set(key, entry);

  // Opportunistic cleanup to keep memory bounded
  if (store.size > 1000) {
    for (const [k, v] of store.entries()) {
      const kept = v.timestamps.filter((t) => t > cutoff);
      if (kept.length === 0) store.delete(k);
      else store.set(k, { timestamps: kept });
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxAttempts - entry.timestamps.length),
    retryAfterSeconds: 0,
  };
}

export function resetRateLimit(key: string): void {
  store.delete(key);
}
