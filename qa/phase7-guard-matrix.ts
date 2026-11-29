/**
 * Phase 7 (D85-89) — security guard matrix.
 *
 * Verifies the middleware backstop + role walls + mutation rate limiting:
 *   1. unauthenticated protected API  → 401 FROM MIDDLEWARE (security headers present)
 *   2-4. wrong-role cookie            → 403 (middleware passed, handler role wall)
 *   5.  dept admin scoped read        → 200 (no regression on happy path)
 *   6.  page navigation               → 200 + X-Frame-Options: SAMEORIGIN
 *   7.  mutation flood                → 429 once the per-5-min budget is spent
 *   +  one authenticated 200 GET per role (super_admin / dept_admin / teacher / student)
 *
 * Run while dev server is up: bun qa/phase7-guard-matrix.ts
 * Exit code 1 on any FAIL.
 */
// Module scope — keeps these script-local names from colliding with the
// other qa/* matrices (which declare the same helpers as global scripts).
export {};

const BASE = "http://localhost:3000";

type Jar = { cookie?: string };

interface Res {
  status: number;
  json: any;
  headers: Headers;
  setCookie?: string;
}

async function req(
  path: string,
  opts: { method?: string; body?: unknown; jar?: Jar } = {}
): Promise<Res> {
  const res = await fetch(BASE + path, {
    method: opts.method ?? "GET",
    headers: {
      "content-type": "application/json",
      ...(opts.jar?.cookie ? { cookie: opts.jar.cookie } : {}),
    },
    ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
    redirect: "manual",
  });
  const setCookie = res.headers.getSetCookie?.()[0] ?? res.headers.get("set-cookie") ?? undefined;
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 120) };
  }
  return { status: res.status, json, headers: res.headers, setCookie };
}

function takeSessionCookie(setCookie?: string): string | undefined {
  if (!setCookie) return undefined;
  return setCookie.split(";")[0];
}

async function login(
  path: string,
  body: Record<string, unknown>
): Promise<{ jar: Jar; user: any }> {
  const r = await req(path, { method: "POST", body });
  const cookie = takeSessionCookie(r.setCookie);
  if (r.status !== 200 || !cookie) {
    throw new Error(
      `login ${path} failed: ${r.status} ${JSON.stringify(r.json).slice(0, 200)}`
    );
  }
  return { jar: { cookie }, user: r.json?.data?.user ?? null };
}

let failures = 0;

function check(
  name: string,
  pass: boolean,
  detail: string
): void {
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? `  [${detail}]` : ""}`);
  if (!pass) failures += 1;
}

async function main() {
  // ---------- sessions ----------
  const superA = await login("/api/auth/login", {
    email: "admin@universityhub.com",
    password: "Admin@2025",
  });
  const dept = await login("/api/auth/login", {
    email: "head.ice@ru.ac.bd",
    password: "Head@2025",
  });
  const teacher = await login("/api/auth/login", {
    email: "teacher1.ice@ru.ac.bd",
    password: "Teacher@2025",
  });
  const student = await login("/api/auth/student-login", {
    universitySlug: "ru",
    studentIdNumber: "2103001",
    rollNumber: "2103001",
  });
  console.log(
    `sessions: super=${superA.user?.role} dept=${dept.user?.role} teacher=${teacher.user?.role} student=${student.user?.role}`
  );

  // 1 — unauthenticated protected API → 401 from MIDDLEWARE, with headers.
  const anon = await req("/api/manage/overview");
  check(
    "1. unauth GET /api/manage/overview → 401 middleware JSON",
    anon.status === 401 &&
      anon.json?.success === false &&
      anon.json?.error === "Authentication required",
    `status=${anon.status} body=${JSON.stringify(anon.json).slice(0, 80)}`
  );
  check(
    "1b. middleware security header on 401 (x-content-type-options: nosniff)",
    (anon.headers.get("x-content-type-options") ?? "") === "nosniff",
    `x-content-type-options=${anon.headers.get("x-content-type-options")}`
  );
  check(
    "1c. middleware security header on 401 (x-frame-options: SAMEORIGIN)",
    (anon.headers.get("x-frame-options") ?? "") === "SAMEORIGIN",
    `x-frame-options=${anon.headers.get("x-frame-options")}`
  );

  // 1d — forged/expired token must also 401 from the middleware (jose verify).
  const forged = await req("/api/manage/overview", {
    jar: { cookie: "uh_session= forged.sig.value" },
  });
  check(
    "1d. forged uh_session → 401 (middleware JWT verify)",
    forged.status === 401 &&
      forged.json?.error === "Authentication required",
    `status=${forged.status}`
  );

  // 2 — student cookie on dept-admin surface → 403 (middleware passed it through).
  const studentOnManage = await req("/api/manage/overview", { jar: student.jar });
  check(
    "2. student GET /api/manage/overview → 403",
    studentOnManage.status === 403,
    `status=${studentOnManage.status} body=${JSON.stringify(studentOnManage.json).slice(0, 80)}`
  );

  // 3 — teacher cookie on super-admin surface → 403.
  const teacherOnAdmin = await req("/api/admin/overview", { jar: teacher.jar });
  check(
    "3. teacher GET /api/admin/overview → 403",
    teacherOnAdmin.status === 403,
    `status=${teacherOnAdmin.status}`
  );

  // 4 — dept admin cookie on billing (platform-owner surface) → 403.
  const deptOnBilling = await req("/api/billing/invoices", { jar: dept.jar });
  check(
    "4. dept_admin GET /api/billing/invoices → 403",
    deptOnBilling.status === 403,
    `status=${deptOnBilling.status}`
  );

  // 5 — dept admin scoped read still works (no regression).
  const departmentId = dept.user?.departmentId as string | undefined;
  const deptExam = await req(
    `/api/exam?departmentId=${encodeURIComponent(departmentId ?? "")}`,
    { jar: dept.jar }
  );
  check(
    "5. dept_admin GET /api/exam?departmentId=<own> → 200",
    deptExam.status === 200 && deptExam.json?.success === true,
    `status=${deptExam.status} departmentId=${departmentId ?? "MISSING"}`
  );

  // 6 — page navigation carries security headers.
  const page = await req("/");
  check(
    "6. GET / (page) → 200 with x-frame-options: SAMEORIGIN",
    page.status === 200 &&
      (page.headers.get("x-frame-options") ?? "") === "SAMEORIGIN",
    `status=${page.status} x-frame-options=${page.headers.get("x-frame-options")}`
  );

  // ---------- authenticated 200 GET per role (no regression) ----------
  const superOverview = await req("/api/admin/overview", { jar: superA.jar });
  check(
    "7a. super_admin GET /api/admin/overview → 200",
    superOverview.status === 200 && superOverview.json?.success === true,
    `status=${superOverview.status}`
  );
  const teacherOverview = await req("/api/teacher/overview", { jar: teacher.jar });
  check(
    "7b. teacher GET /api/teacher/overview → 200",
    teacherOverview.status === 200 && teacherOverview.json?.success === true,
    `status=${teacherOverview.status}`
  );
  const studentDash = await req("/api/student/dashboard", { jar: student.jar });
  check(
    "7c. student GET /api/student/dashboard → 200",
    studentDash.status === 200 && studentDash.json?.success === true,
    `status=${studentDash.status}`
  );

  // 8 — mutation rate limit: billing/remind is 6 / 5 min (per session).
  // Hammer 8×; the budget must exhaust → final attempt 429.
  const statuses: number[] = [];
  for (let i = 0; i < 8; i += 1) {
    const r = await req("/api/billing/remind", {
      method: "POST",
      jar: superA.jar,
      body: {},
    });
    statuses.push(r.status);
    if (r.status === 429) break; // budget exhausted — no need to spam further
  }
  const got429 = statuses.includes(429);
  check(
    "8. mutation rate limit on /api/billing/remind → 429 after budget",
    got429 && statuses[statuses.length - 1] === 429,
    `attempts=${statuses.join(",")}`
  );

  console.log(
    failures === 0
      ? "\nGUARD MATRIX: ALL PASS"
      : `\nGUARD MATRIX: ${failures} FAILURE(S)`
  );
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("FATAL", err);
  process.exit(1);
});
