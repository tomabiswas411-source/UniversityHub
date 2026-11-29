/**
 * Tiny in-memory TTL read cache for hot GET endpoints (Phase 7, D93-95).
 *
 * WHY: the libsql driver adapter serializes queries (~100-150 ms per round
 * trip to Turso from this region), so heavy dashboards built from several
 * queries scale linearly with concurrent viewers: 10 parallel overview
 * loads took ~11 s. Caching the read for a few seconds turns "N viewers ×
 * M queries" into "1 execution + N-1 cache hits".
 *
 * Design:
 * - Bounded size with opportunistic expiry sweep (no timers).
 * - Keyed by scope (departmentId / slug / role) so tenants never see each
 *   other's data.
 * - Mutations call invalidate(prefix) so stale windows stay short: writes
 *   from ANY route that touches the cached tables bust the cache, and the
 *   remaining TTL (10-30 s) only exists as a safety net for mutations this
 *   codebase doesn't know about (e.g. direct scripts).
 * - Per-instance memory only — serverless instances each keep their own
 *   cache, which is fine (correctness holds because every instance still
 *   invalidates on its own writes and TTLs are short).
 */

interface CacheEntry {
  value: unknown;
  expiresAt: number;
}

const MAX_ENTRIES = 600;

const store = new Map<string, CacheEntry>();
/** In-flight refills — single-flight so a TTL expiry under concurrency
 *  triggers ONE re-execution, not one per waiting request (stampede guard).
 *  Also serves requests that arrive while the first execution is running. */
const inflight = new Map<string, Promise<unknown>>();

export function cachedRead<T>(
  key: string,
  ttlMs: number,
  fn: () => Promise<T>
): Promise<T> {
  const hit = store.get(key);
  if (hit && hit.expiresAt > Date.now()) {
    return Promise.resolve(hit.value as T);
  }
  const pending = inflight.get(key);
  if (pending) {
    return pending as Promise<T>;
  }
  const exec = fn()
    .then((value) => {
      // Opportunistic sweep keeps the map bounded between expiries.
      if (store.size >= MAX_ENTRIES) {
        const now = Date.now();
        for (const [k, v] of store) {
          if (v.expiresAt <= now) store.delete(k);
        }
        // Still full (all entries fresh)? Drop the oldest keys — Map keeps
        // insertion order, so the first entries are the oldest.
        while (store.size >= MAX_ENTRIES) {
          const oldest = store.keys().next();
          if (oldest.done) break;
          store.delete(oldest.value);
        }
      }
      store.set(key, { value, expiresAt: Date.now() + ttlMs });
      return value;
    })
    .finally(() => {
      inflight.delete(key);
    }) as Promise<T>;
  inflight.set(key, exec);
  return exec;
}

/** Invalidate every cached entry whose key starts with `prefix`. A refill
 *  already in flight may still land its (slightly stale) value afterwards —
 *  bounded by the execution time (~seconds) and the TTL itself, which is
 *  the standard small window any write-through-less cache accepts. */
export function invalidateReadCache(prefix: string): void {
  for (const k of store.keys()) {
    if (k.startsWith(prefix)) store.delete(k);
  }
}

export const READ_CACHE_TTL = {
  /** Dept overview / directory reads — short, mutations bust explicitly. */
  overview: 10_000,
  /** Role-scoped search — negligible staleness, big QPS saver. */
  search: 10_000,
  /** Public portal (university + departments + notices) — 30 s is fine. */
  portal: 30_000,
} as const;
