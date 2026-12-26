interface Bucket {
  count: number;
  resetAt: number;
}

const globalStore = globalThis as unknown as {
  __workbenchRateLimits?: Map<string, Bucket>;
};

function store(): Map<string, Bucket> {
  if (!globalStore.__workbenchRateLimits) {
    globalStore.__workbenchRateLimits = new Map();
  }
  return globalStore.__workbenchRateLimits;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

function pruneExpired(map: Map<string, Bucket>, now: number): void {
  if (map.size < 200) return;
  for (const [key, bucket] of map) {
    if (bucket.resetAt <= now) map.delete(key);
  }
}

export function checkRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const map = store();
  pruneExpired(map, now);
  let bucket = map.get(key);
  if (!bucket || now >= bucket.resetAt) {
    bucket = { count: 0, resetAt: now + windowMs };
    map.set(key, bucket);
  }
  if (bucket.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterMs: Math.max(0, bucket.resetAt - now),
    };
  }
  bucket.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - bucket.count),
    retryAfterMs: 0,
  };
}

export function clientKeyFromRequest(request: Request): string {
  // Do not trust client-supplied forwarding headers unless the deployment is
  // explicitly behind a proxy that overwrites them (see Caddyfile).
  if (process.env.TRUST_PROXY !== '1') return 'local';
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const parts = forwarded
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    return parts[parts.length - 1] || 'local';
  }
  return 'local';
}

export function rateLimitConfig(): { limit: number; windowMs: number } {
  const limit = Number(process.env.RUN_RATE_LIMIT || 30);
  const windowMs = Number(process.env.RUN_RATE_WINDOW_MS || 60_000);
  return {
    limit: Number.isFinite(limit) && limit > 0 ? limit : 30,
    windowMs: Number.isFinite(windowMs) && windowMs > 0 ? windowMs : 60_000,
  };
}
