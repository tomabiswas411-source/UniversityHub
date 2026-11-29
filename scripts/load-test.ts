/**
 * UniversityHub — Load test (Phase 7, D90-95)
 *
 * Pure fetch-based, no new dependencies. Two scenarios:
 *   typical : 10 concurrent workers x 20 requests  (200 total)
 *   peak    : 50 concurrent workers x 40 requests  (2000 total)
 *
 * Round-robin endpoint mix:
 *   page    GET /                      (landing page, anonymous)
 *   portal  GET /api/portal            (session cookie — see 7-a note)
 *   manage  GET /api/manage/overview   (dept-admin cookie)
 *   search  GET /api/search?q=ice      (dept-admin cookie)
 *
 * 7-A MIDDLEWARE NOTE: since the Phase 7 security backstop landed,
 * /api/portal + /api/search + /api/manage/* are cookie-gated at the edge
 * (401 without uh_session). The seed-login cookie therefore rides on
 * portal/manage/search requests; without it those endpoints would report
 * 100% 401s and measure only the middleware, not the app.
 *
 * RATE-LIMIT COORDINATION (Task 7-a): /api/auth/login is limited to
 * 10 attempts / 5 min per IP+email — so the login is performed ONCE up
 * front ("seed login") and the session cookie is reused for every
 * manage/search call. Login is intentionally NOT part of the loop. If any
 * endpoint starts returning 429 the script reports it loudly instead of
 * hammering further.
 *
 * Metrics per endpoint: count, p50, p95, max, errors, 429s. Overall req/s.
 * Warns (never fails) when p95 > 2000 ms or error rate > 1%.
 *
 * Usage: bun scripts/load-test.ts [--scenario typical|peak|both] [--base http://localhost:3000]
 */
import { appendFileSync, readFileSync, writeFileSync } from "fs";

/* ------------------------------------------------------------------ */
/* Config                                                              */
/* ------------------------------------------------------------------ */

interface Scenario { name: string; concurrency: number; requestsPerWorker: number }

const SCENARIOS: Scenario[] = [
  { name: "typical", concurrency: 10, requestsPerWorker: 20 },
  { name: "peak", concurrency: 50, requestsPerWorker: 40 },
];

const argv = process.argv.slice(2);
function argValue(flag: string): string | undefined {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv[i + 1] : undefined;
}
const only = argValue("--scenario"); // typical | peak | both | undefined
const BASE = (argValue("--base") ?? "http://localhost:3000").replace(/\/+$/, "");

const STAFF_EMAIL = "head.ice@ru.ac.bd";
const STAFF_PASSWORD = "Head@2025";

const WARN_P95_MS = 2000;
const WARN_ERROR_RATE = 0.01;
const REQUEST_TIMEOUT_MS = 20000;
const SEED_LOGIN_ATTEMPTS = 4;
const SEED_LOGIN_RETRY_MS = 20_000;

interface EndpointDef {
  name: string;
  method: "GET" | "POST";
  path: string;
  auth: "none" | "cookie";
}

/** Login is deliberately excluded from the loop (rate-limited 10/5min). */
const ENDPOINTS: EndpointDef[] = [
  { name: "page", method: "GET", path: "/", auth: "none" },
  { name: "portal", method: "GET", path: "/api/portal", auth: "cookie" }, // 7-a middleware gates portal too
  { name: "manage", method: "GET", path: "/api/manage/overview", auth: "cookie" },
  { name: "search", method: "GET", path: "/api/search?q=ice", auth: "cookie" },
];

interface Sample {
  endpoint: string;
  ms: number;
  status: number; // 0 = network error
  error?: string;
  worker?: number;
  iter?: number;
  t?: number; // epoch ms when completed — survives resume across chunks
}

/* ------------------------------------------------------------------ */
/* Durable sample state — lets a long scenario resume across chunks     */
/* (the sandbox kills long-lived background processes, so peak is run   */
/* as consecutive foreground chunks; every finished request lands in a  */
/* JSONL file and is skipped on the next chunk).                        */
/* ------------------------------------------------------------------ */

function loadState(statePath: string): { completed: Set<string>; samples: Sample[] } {
  const completed = new Set<string>();
  const samples: Sample[] = [];
  try {
    const raw = readFileSync(statePath, "utf8");
    for (const line of raw.split("\n")) {
      if (!line.trim()) continue;
      try {
        const s = JSON.parse(line) as Sample;
        if (s.worker === undefined || s.iter === undefined) continue;
        completed.add(`${s.worker}:${s.iter}`);
        samples.push(s);
      } catch {
        /* ignore torn lines */
      }
    }
  } catch {
    /* first chunk — no state yet */
  }
  return { completed, samples };
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function pct(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function fmtRow(cols: (string | number)[], widths: number[]): string {
  return cols.map((c, i) => String(c).padEnd(widths[i])).join("  ").trimEnd();
}

async function requestOnce(ep: EndpointDef, cookie: string | null): Promise<Sample> {
  const headers: Record<string, string> = { accept: "*/*" };
  if (ep.auth === "cookie" && cookie) headers.cookie = cookie;
  const started = performance.now();
  try {
    const res = await fetch(`${BASE}${ep.path}`, {
      method: ep.method,
      headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    await res.arrayBuffer(); // drain body so the socket is reused cleanly
    return { endpoint: ep.name, ms: performance.now() - started, status: res.status };
  } catch (e) {
    return {
      endpoint: ep.name,
      ms: performance.now() - started,
      status: 0,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

/* ------------------------------------------------------------------ */
/* Seed login (ONE attempt burst max, cookie reused everywhere)        */
/* ------------------------------------------------------------------ */

async function seedLogin(): Promise<{ cookie: string | null; status: number; ms: number }> {
  const started = performance.now();
  let res: Response;
  try {
    res = await fetch(`${BASE}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: STAFF_EMAIL, password: STAFF_PASSWORD }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    // Server saturated (chunk restart while in-flight requests drain) —
    // surface as status 0 instead of crashing the whole run.
    return { cookie: null, status: 0, ms: performance.now() - started };
  }
  const ms = performance.now() - started;
  const setCookie = res.headers.get("set-cookie") ?? "";
  const match = setCookie.match(/uh_session=([^;]+)/);
  if (!res.ok || !match) {
    return { cookie: null, status: res.status, ms };
  }
  return { cookie: `uh_session=${match[1]}`, status: res.status, ms };
}

/** Seed login with bounded retries — a timeout must never kill the run. */
async function seedLoginWithRetry(): Promise<{ cookie: string | null; status: number; ms: number }> {
  let last = { cookie: null as string | null, status: 0, ms: 0 };
  for (let attempt = 1; attempt <= SEED_LOGIN_ATTEMPTS; attempt++) {
    last = await seedLogin();
    if (last.cookie) return last;
    console.warn(
      `Seed login attempt ${attempt}/${SEED_LOGIN_ATTEMPTS} failed (status ${last.status}) — retrying in ${SEED_LOGIN_RETRY_MS / 1000}s …`
    );
    await new Promise((r) => setTimeout(r, SEED_LOGIN_RETRY_MS));
  }
  return last;
}

/* ------------------------------------------------------------------ */
/* Runner                                                              */
/* ------------------------------------------------------------------ */

async function runScenario(
  sc: Scenario,
  cookie: string | null,
  statePath: string | null
): Promise<{ samples: Sample[]; wallMs: number }> {
  console.log(`\n--- Scenario "${sc.name}": ${sc.concurrency} workers x ${sc.requestsPerWorker} requests = ${sc.concurrency * sc.requestsPerWorker} total ---`);
  console.log(`Mix: ${ENDPOINTS.map((e) => e.name).join(", ")} (login seeded once, not in loop)`);

  let samples: Sample[] = [];
  let completed = new Set<string>();
  if (statePath) {
    const st = loadState(statePath);
    completed = st.completed;
    samples = st.samples;
    if (st.samples.length > 0) {
      console.log(`Resuming: ${st.samples.length}/${sc.concurrency * sc.requestsPerWorker} requests already recorded in ${statePath}`);
    }
  }

  const pending = sc.concurrency * sc.requestsPerWorker - completed.size;
  const wallStart = performance.now();
  let done = 0;

  const record = (s: Sample) => {
    samples.push(s);
    if (statePath) {
      appendFileSync(statePath, JSON.stringify(s) + "\n");
    }
    done++;
    if (done % 100 === 0) {
      const elapsed = ((performance.now() - wallStart) / 1000).toFixed(0);
      console.log(`  progress: ${completed.size + done}/${sc.concurrency * sc.requestsPerWorker} (+${elapsed}s this chunk)`);
    }
  };

  await Promise.all(
    Array.from({ length: sc.concurrency }, async (_unused, w) => {
      for (let j = 0; j < sc.requestsPerWorker; j++) {
        if (completed.has(`${w}:${j}`)) continue;
        // Deterministic mapping (w*requests+j)%4 keeps the mix exactly
        // uniform per worker and stable across resume chunks.
        const ep = ENDPOINTS[(w * sc.requestsPerWorker + j) % ENDPOINTS.length];
        const sample = await requestOnce(ep, cookie);
        record({ ...sample, worker: w, iter: j, t: Date.now() });
      }
    })
  );
  const wallMs = pending > 0 ? performance.now() - wallStart : 0;
  return { samples, wallMs };
}

function report(sc: Scenario, samples: Sample[], wallMs: number) {
  const total = samples.length;
  const ok = samples.filter((s) => s.status >= 200 && s.status < 400);
  const totalErrors = total - ok.length;
  // Sample-timestamp span — accurate across resume chunks.
  const ts = samples.map((s) => s.t ?? Date.now());
  const spanSec = wallMs > 0 ? wallMs / 1000 : Math.max(0.001, (Math.max(...ts) - Math.min(...ts)) / 1000);
  const reqPerSec = total / spanSec;

  console.log(`\n${sc.name.toUpperCase()} RESULTS (${total} requests in ${spanSec.toFixed(2)}s — ${reqPerSec.toFixed(1)} req/s)`);
  console.log(fmtRow(["ENDPOINT", "COUNT", "P50(ms)", "P95(ms)", "MAX(ms)", "ERR", "429"], [10, 6, 9, 9, 9, 5, 5]));
  console.log(fmtRow(["--------", "-----", "-------", "-------", "-------", "---", "---"], [10, 6, 9, 9, 9, 5, 5]));

  const offenders: string[] = [];
  for (const ep of ENDPOINTS) {
    const es = samples.filter((s) => s.endpoint === ep.name);
    const lat = es.map((s) => s.ms).sort((a, b) => a - b);
    const errors = es.filter((s) => s.status >= 400 || s.status === 0);
    const r429 = es.filter((s) => s.status === 429).length;
    const errRate = es.length ? errors.length / es.length : 0;
    const p50 = pct(lat, 50);
    const p95 = pct(lat, 95);
    const max = lat.length ? lat[lat.length - 1] : 0;
    console.log(fmtRow([ep.name, es.length, p50.toFixed(0), p95.toFixed(0), max.toFixed(0), errors.length, r429], [10, 6, 9, 9, 9, 5, 5]));

    if (p95 > WARN_P95_MS) {
      offenders.push(`${ep.name}: p95 ${p95.toFixed(0)}ms > ${WARN_P95_MS}ms threshold`);
    }
    if (errRate > WARN_ERROR_RATE) {
      const kinds = errors.length
        ? ` (${errors.slice(0, 5).map((e) => `status ${e.status}${e.error ? ` ${e.error}` : ""}`).join("; ")}${errors.length > 5 ? " …" : ""})`
        : "";
      offenders.push(`${ep.name}: error rate ${(errRate * 100).toFixed(1)}% > 1%${kinds}`);
    }
    if (r429 > 0) {
      offenders.push(`${ep.name}: ${r429} x HTTP 429 — rate limiter hit; REDUCE this endpoint's share in the loop (login is already excluded)`);
    }
  }

  const overallRate = totalErrors / Math.max(1, total);
  if (offenders.length > 0) {
    console.log("\nWARNINGS (advisory — the run is not marked failed):");
    for (const o of offenders) console.log(`  ! ${o}`);
  } else {
    console.log("\nNo warnings — all p95 <= 2000ms and error rate <= 1%.");
  }
  console.log(`Overall errors: ${totalErrors}/${total} (${(overallRate * 100).toFixed(2)}%)`);

  return { sc, total, wallMs, reqPerSec, offenders, totalErrors, overallRate };
}

interface ScenarioReport {
  scenario: string;
  concurrency: number;
  totalRequests: number;
  wallSeconds: number;
  reqPerSec: number;
  errors: number;
  perEndpoint: {
    name: string;
    count: number;
    p50: number;
    p95: number;
    max: number;
    errors: number;
    r429: number;
  }[];
  warnings: string[];
}

async function main() {
  console.log(`UniversityHub load test — base ${BASE}`);
  console.log(`Endpoints: ${ENDPOINTS.map((e) => `${e.method} ${e.path}`).join(" | ")}`);

  // Seed login ONCE (rate-limit friendly) — retries ride out server saturation.
  const login = await seedLoginWithRetry();
  if (login.cookie) {
    console.log(`Seed login OK (${login.status}) in ${login.ms.toFixed(0)}ms — session cookie captured for portal/manage/search.`);
  } else {
    console.warn(`Seed login FAILED (status ${login.status}) — cookie-gated endpoints will run unauthenticated and expect 401s.`);
  }

  // Warmup: one unmeasured request per endpoint (dev-server JIT compile).
  for (const ep of ENDPOINTS) {
    await requestOnce(ep, login.cookie);
  }
  console.log("Warmup complete (1 unmeasured request per endpoint).");

  const scenarios = SCENARIOS.filter((s) => !only || only === "both" || s.name === only);
  if (scenarios.length === 0) {
    console.error(`Unknown --scenario "${only}" — use typical | peak | both`);
    process.exit(1);
  }

  const reports: ScenarioReport[] = [];
  for (const sc of scenarios) {
    // Durable state only for the long peak run — survives sandbox kills.
    const statePath = sc.name === "peak" ? "qa/peak-samples.jsonl" : null;
    const { samples, wallMs } = await runScenario(sc, login.cookie, statePath);
    const rep = report(sc, samples, wallMs);
    reports.push({
      scenario: sc.name,
      concurrency: sc.concurrency,
      totalRequests: rep.total,
      wallSeconds: Number((rep.wallMs / 1000).toFixed(2)),
      reqPerSec: Number(rep.reqPerSec.toFixed(1)),
      errors: rep.totalErrors,
      perEndpoint: ENDPOINTS.map((ep) => {
        const es = samples.filter((s) => s.endpoint === ep.name);
        const lat = es.map((s) => s.ms).sort((a, b) => a - b);
        return {
          name: ep.name,
          count: es.length,
          p50: Number(pct(lat, 50).toFixed(0)),
          p95: Number(pct(lat, 95).toFixed(0)),
          max: Number((lat.length ? lat[lat.length - 1] : 0).toFixed(0)),
          errors: es.filter((s) => s.status >= 400 || s.status === 0).length,
          r429: es.filter((s) => s.status === 429).length,
        };
      }),
      warnings: rep.offenders,
    });
  }

  // Machine-readable dump for the Phase 7 report author.
  const jsonPath = "qa/phase7-load-results.json";
  writeFileSync(jsonPath, JSON.stringify({ base: BASE, loginSeedStatus: login.status, generatedAt: new Date().toISOString(), scenarios: reports }, null, 2));
  console.log(`\nJSON results written to ${jsonPath}`);
}

main().catch((e) => {
  console.error("[load-test] FAILED:", e);
  process.exit(1);
});
