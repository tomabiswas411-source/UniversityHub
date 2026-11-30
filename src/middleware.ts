/**
 * Edge middleware — Phase 7 security backstop (D85-89).
 *
 * Two jobs, zero DB calls, no per-request logging:
 *
 * 1. AUTH BACKSTOP for the protected API surface. `requireSession()` in
 *    src/lib/session.ts remains the source of truth (it verifies the JWT
 *    with jose AND re-reads the user row + tenant state on every call —
 *    strictly stronger than anything this file could do). The middleware
 *    is a cheap outer wall: a request with NO `uh_session` cookie never
 *    reaches the protected route handlers at all, and an UNGUARDED route
 *    cannot silently ship (any route under a protected prefix without its
 *    own session call still gets 401s for anonymous callers).
 *
 *    - D93-95 load-test finding: `jose.jwtVerify()` inside the dev-mode
 *      middleware sandbox SERIALIZED the whole server (10 parallel page
 *      loads: 30ms → 7300ms each, every request behind one queue). The
 *      signature check therefore lives where it already runs per request
 *      anyway — `getSession()`/`requireSession()` on the Node runtime —
 *      and this file does the cheap cookie-PRESENCE check only.
 *    - Failure NEVER redirects — this is an API surface, so it answers
 *      401 { success:false, error:"Authentication required" }.
 *    - /api/maintenance/cleanup is EXEMPT: Vercel Cron (vercel.json)
 *      calls it with `Authorization: Bearer $CRON_SECRET` and the route
 *      runs its own constant-time bearer check + super_admin fallback.
 *
 * 2. SECURITY HEADERS on every response that passes through, including
 *    page navigations (Next 16 runs middleware on both pages and APIs).
 *
 * Rate limiting intentionally stays in src/lib/api-helpers.ts (Node
 * runtime, per-instance memory) — middleware must stay fast and stateless.
 */
import { NextRequest, NextResponse } from "next/server";

/** Cookie name — MUST match SESSION_COOKIE in src/lib/session.ts. */
const SESSION_COOKIE = "uh_session";

/**
 * Protected prefixes. Matching is segment-aware (`/api/admin` matches
 * `/api/admin/overview` and `/api/admin` itself, but not `/api/adminX`).
 * Anything under /api NOT in this list stays public (login, student-login,
 * attendance, portal, university public data…).
 */
const PROTECTED_PREFIXES = [
  "/api/admin",
  "/api/manage",
  "/api/teacher",
  "/api/student",
  "/api/exam",
  "/api/billing",
  "/api/ai",
  "/api/notifications",
  "/api/push",
  "/api/search",
  "/api/maintenance",
];
// Phase-7 launch-gate fix: /api/portal, /api/department,
// /api/university-departments are PUBLIC data endpoints consumed by the
// anonymous login portal (home-view / login-view / pricing-view /
// department-view) — they were wrongly listed here and the middleware
// 401 wall broke the public portal. /api/auth/me must answer 200
// { user: null } for anonymous callers (auth bootstrap contract) and
// /api/auth/logout must stay a no-op for expired sessions. All five
// handlers own their access control; the middleware comment above
// already promised they stay public.

/**
 * Routes that skip the cookie check because they authenticate themselves
 * (own header/secret verification inside the handler).
 */
const SELF_AUTH_PATHS = new Set(["/api/maintenance/cleanup"]);

/** Mirror of getSecretKey() in src/lib/session.ts. — removed: JWT signature
 * verification lives in session.ts (Node runtime); see the header note on
 * the D93-95 dev-sandbox serialization finding. */

/** Attach the platform security headers to any middleware response. */
function withSecurityHeaders(res: NextResponse): NextResponse {
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("X-Frame-Options", "SAMEORIGIN");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set(
    "Permissions-Policy",
    "camera=(self), microphone=(), geolocation=(self)"
  );
  res.headers.set("X-DNS-Prefetch-Control", "off");
  return res;
}

/** The one JSON answer for every auth failure on the API surface. */
function unauthorized(): NextResponse {
  return withSecurityHeaders(
    NextResponse.json(
      { success: false, error: "Authentication required" },
      { status: 401 }
    )
  );
}

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
}

export async function middleware(req: NextRequest): Promise<NextResponse> {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith("/api/")) {
    // Route authenticates itself (bearer secret) — pass through.
    if (SELF_AUTH_PATHS.has(pathname) || !isProtectedPath(pathname)) {
      return withSecurityHeaders(NextResponse.next());
    }

    const token = req.cookies.get(SESSION_COOKIE)?.value;
    if (!token) return unauthorized();

    // Cookie PRESENCE only. Signature + expiry are verified per request by
    // getSession()/requireSession() (jose, HS256, exp claim) on the Node
    // runtime — running jwtVerify here serialized all traffic in dev.
    return withSecurityHeaders(NextResponse.next());
  }

  // Page navigations & everything else — security headers only.
  return withSecurityHeaders(NextResponse.next());
}

/**
 * Run on everything except Next.js internals and static assets that never
 * need headers. This keeps both the API backstop (all /api/* paths) and
 * the security-header pass on page navigations, while excluding the
 * hot static paths so middleware adds no latency where it has no job.
 */
export const config = {
  matcher: [
    "/((?!_next/|favicon.png|robots.txt|manifest.json|sw.js|offline.html|notification.mp3|logo.svg|icons/|apple-touch-icon.png|sitemap.xml).*)",
  ],
};
