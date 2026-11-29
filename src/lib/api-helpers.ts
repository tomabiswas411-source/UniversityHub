import { NextResponse, NextRequest } from "next/server";
import { ApiError } from "@/lib/session";

/** Standard JSON success response */
function ok<T>(data: T, init?: number) {
  return NextResponse.json({ success: true, data }, { status: init ?? 200 });
}

/**
 * Wrap a route handler: converts ApiError & unexpected errors to JSON.
 * Never leaks internals: unexpected errors are logged server-side and
 * replaced with a generic message; known Prisma errors map to friendly
 * 409/404 responses.
 */
export async function handle<T>(fn: () => Promise<T>) {
  try {
    const data = await fn();
    // Phase 3 D31-33: pass through pre-built responses. Previously a
    // handler returning `badRequest(...)` had its NextResponse re-wrapped
    // by ok() → the client got 200 {success:true,data:{}} instead of the
    // intended 400, silently masking every such early-exit.
    if (data instanceof NextResponse) return data;
    return ok(data);
  } catch (err) {
    if (err instanceof ApiError) {
      return NextResponse.json(
        { success: false, error: err.message },
        { status: err.status }
      );
    }
    console.error("[api] unexpected error:", err);

    // Known Prisma error codes → friendly, non-leaking responses
    const code =
      typeof err === "object" && err !== null
        ? (err as { code?: string }).code
        : undefined;
    if (code === "P2002") {
      return NextResponse.json(
        { success: false, error: "That value already exists (duplicate)" },
        { status: 409 }
      );
    }
    if (code === "P2025") {
      return NextResponse.json(
        { success: false, error: "Record not found" },
        { status: 404 }
      );
    }
    if (code === "P2003") {
      // Phase 3 D31-33: a FK violation means the referenced row is gone —
      // a state conflict (409), not a malformed request (400).
      return NextResponse.json(
        { success: false, error: "That record references something that does not exist (invalid selection)" },
        { status: 409 }
      );
    }

    return NextResponse.json(
      { success: false, error: "Something went wrong. Please try again." },
      { status: 500 }
    );
  }
}

export function badRequest(message: string) {
  return NextResponse.json({ success: false, error: message }, { status: 400 });
}

/* ------------------------------------------------------------------ */
/* In-memory rate limiting (login endpoints) — no external deps.       */
/* ------------------------------------------------------------------ */

const RATE_LIMIT_MAX = 10; // attempts
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000; // per 5 minutes

type RateBucket = { count: number; resetAt: number };
const rateBuckets = new Map<string, RateBucket>();

/**
 * Sliding-window limiter keyed by "ip:identifier".
 * Throws ApiError(429) once the caller exceeds `max` attempts inside the
 * window. Expired buckets are cleaned up on access — no timers needed.
 */
export function rateLimit(
  key: string,
  max: number = RATE_LIMIT_MAX,
  windowMs: number = RATE_LIMIT_WINDOW_MS
): void {
  const now = Date.now();

  // Opportunistic cleanup keeps the map bounded on abusive traffic —
  // sweeping on every check is a cheap O(n) pass over a small map and
  // stops the bucket map from growing unbounded between checks.
  for (const [k, v] of rateBuckets) {
    if (v.resetAt <= now) rateBuckets.delete(k);
  }

  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  bucket.count += 1;
  if (bucket.count > max) {
    throw new ApiError(429, "Too many attempts. Try again in a few minutes.");
  }
}

/**
 * Mutation abuse-protection limiter (Phase 7, D85-87).
 *
 * Keyed by `scope:ip` — the same coarse key style as the login limiter.
 * Scope separates route families (e.g. "manage-post", "exam") so one
 * busy endpoint never starves another; the IP component caps a single
 * abusive client. Session user id is deliberately NOT part of the key:
 * the point of this limiter is to cap per-client WRITE volume regardless
 * of which session the client holds, and swapping accounts must not
 * reset the budget. Limits are generous (30-80 per 5 min) so real usage
 * never trips — this is flood protection, not authorization.
 *
 * Per-instance in-memory only (same store as rateLimit): multi-region
 * deployments would each keep their own counters, which is acceptable —
 * the backstop's job is to blunt abuse spikes, not to meter billing.
 * Throws ApiError(429) via rateLimit once the budget is exhausted.
 */
export function mutationRateLimit(
  req: NextRequest,
  scope: string,
  max = 40,
  windowMs: number = 5 * 60 * 1000
): void {
  rateLimit(`${scope}:${getClientIp(req)}`, max, windowMs);
}

/**
 * Best-effort client IP. The FIRST x-forwarded-for hop is client-supplied
 * and trivially spoofable (rotating it defeats the limiter); the LAST hop
 * is the one appended by the closest trusted proxy, so prefer that.
 */
export function getClientIp(req: NextRequest): string {
  const real = req.headers.get("x-real-ip");
  if (real?.trim()) return real.trim();
  const fwd = req.headers.get("x-forwarded-for");
  const hops = fwd?.split(",").map((h) => h.trim()).filter(Boolean) ?? [];
  return hops[hops.length - 1] || "unknown";
}
