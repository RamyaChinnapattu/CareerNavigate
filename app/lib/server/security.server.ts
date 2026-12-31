/**
 * Validates that a browser-initiated request's Origin header matches the server host.
 * Requests without an Origin header (e.g., same-origin navigation or server-side calls) are allowed.
 */
export function isAllowedOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const originUrl = new URL(origin);
    const requestUrl = new URL(request.url);
    return originUrl.host === requestUrl.host;
  } catch {
    return false;
  }
}

/**
 * Single-process in-memory sliding-window rate limiter.
 * Note: Protects a single Node.js server instance; multi-instance deployments require a shared store (e.g. Redis).
 */
export function checkSlidingWindowRateLimit(
  store: Map<string, number[]>,
  key: string,
  windowMs: number,
  maxRequests: number
): { limited: boolean; retryAfterSec: number } {
  const now = Date.now();
  const windowStart = now - windowMs;
  const timestamps = (store.get(key) || []).filter((ts) => ts > windowStart);

  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    store.set(key, timestamps);
    return { limited: true, retryAfterSec };
  }

  timestamps.push(now);
  store.set(key, timestamps);
  return { limited: false, retryAfterSec: 0 };
}
