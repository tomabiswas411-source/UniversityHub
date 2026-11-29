import { NextRequest } from "next/server";
import { handle, mutationRateLimit } from "@/lib/api-helpers";
import { db } from "@/lib/db";
import { requireRole, ApiError } from "@/lib/session";
import { logAdminAction, auditActor } from "@/lib/audit";
import { hashPassword } from "@/lib/auth";
import { bdEndOfDayUTC } from "@/lib/date-bd";
import { runCleanup } from "@/lib/cleanup";
import { notifyUsers } from "@/lib/push";
import { invalidateReadCache } from "@/lib/read-cache";

/** Trimmed, hard-capped string — long-field caps keep free-text abuse
    from bloating university rows (2000 chars max, 200 for short ones). */
function cleanStr(v: unknown, maxLen: number): string {
  return String(v).trim().slice(0, maxLen);
}

const PASSWORD_MIN = 8;
const PASSWORD_MAX = 72; // bcrypt only hashes the first 72 bytes

function validatePassword(pw: string): void {
  if (pw.length < PASSWORD_MIN) {
    throw new ApiError(
      400,
      `Password must be at least ${PASSWORD_MIN} characters`
    );
  }
  if (pw.length > PASSWORD_MAX) {
    throw new ApiError(
      400,
      "Password must be at most 72 characters (bcrypt limit)"
    );
  }
}

/**
 * Super Admin API.
 * GET /api/admin/overview → platform stats + universities + plans
 * GET /api/admin/users?role=&universityId=&active=&q= → platform user directory
 * PUT /api/admin/users?id= → activate/deactivate · change role · reset password
 * GET /api/admin/system → every model's row count (platform health)
 * POST /api/admin/system-cleanup → run the retention sweep now
 * POST /api/admin/universities → create university
 * PUT /api/admin/universities?id=
 * DELETE /api/admin/universities?id=
 * POST /api/admin/plans → create/update plan
 */
type Ctx = { params: Promise<{ action: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
 const { action } = await ctx.params;
 return handle(async () => {
 const session = await requireRole("super_admin");
 const { searchParams } = new URL(req.url);

 if (action === "overview") {
 const [universities, plans] = await Promise.all([
 db.university.findMany({
 include: {
 plan: { select: { name: true, slug: true } },
 _count: {
 select: {
 departments: true,
 users: { where: { isActive: true } },
 },
 },
 },
 orderBy: { createdAt: "desc" },
 take: 500, // Phase 3 D40-41: hard cap
 }),
 db.plan.findMany({ orderBy: { sortOrder: "asc" } }),
 ]);

 const [totalTeachers, totalStudents, totalSchedules] = await Promise.all([
 db.user.count({ where: { role: "teacher", isActive: true } }),
 db.user.count({ where: { role: "student", isActive: true } }),
 db.schedule.count({ where: { isActive: true } }),
 ]);

 return {
 stats: {
 totalUniversities: universities.length,
 activeUniversities: universities.filter((u) => u.isActive).length,
 totalDepartments: universities.reduce(
 (acc, u) => acc + u._count.departments,
 0
 ),
 totalTeachers,
 totalStudents,
 totalSchedules,
 totalUsers: universities.reduce((acc, u) => acc + u._count.users, 0),
 },
 universities: universities.map((u) => ({
 ...u,
 planName: u.plan?.name ?? null,
 })),
 plans,
 };
 }

 if (action === "analytics") {
 // Day 43 — platform growth & revenue insights
 // Month buckets for "new users per month" — 12 bounded count() queries
 // instead of a take-limited findMany, which undercounts at scale.
 // Buckets split at Dhaka midnight (+06:00, no DST): the old local-clock
 // `new Date(y, m, 1)` bounds filed 00:00–06:00 Dhaka signups under the
 // previous month whenever the server ran UTC.
 const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
 const dhakaNow = new Date(Date.now() + DHAKA_OFFSET_MS);
 const baseYear = dhakaNow.getUTCFullYear();
 const baseMonth = dhakaNow.getUTCMonth();
 const dhakaMonthStart = (m0: number) => {
 const year = baseYear + Math.floor(m0 / 12);
 const month = ((m0 % 12) + 12) % 12;
 return {
 date: new Date(`${year}-${String(month + 1).padStart(2, "0")}-01T00:00:00+06:00`),
 year,
 month,
 };
 };
 const monthBuckets = Array.from({ length: 12 }, (_, i) => {
 const start = dhakaMonthStart(baseMonth - (11 - i));
 const end = dhakaMonthStart(baseMonth - (11 - i) + 1);
 return { start: start.date, end: end.date };
 });
 const [universities, plans, roleCounts, scheduleGroups, deptUniRows, userGrowthCounts, attendanceGroups, assignmentGroups, resultGroups, noticeGroups] =
 await Promise.all([
 db.university.findMany({
 include: {
 plan: { select: { name: true, slug: true, priceMonthly: true, priceYearly: true } },
 _count: {
 select: {
 departments: true,
 users: { where: { isActive: true } },
 },
 },
 },
 orderBy: { createdAt: "asc" },
 }),
 db.plan.findMany({ orderBy: { sortOrder: "asc" } }),
 db.user.groupBy({
 by: ["role"],
 _count: { role: true },
 where: { isActive: true },
 }),
 // schedules live on departments — map them to universities here via a
 // groupBy (the old full findMany loaded every schedule row and grew
 // linearly with platform size).
 db.schedule.groupBy({
 by: ["departmentId"],
 _count: { departmentId: true },
 }),
 db.department.findMany({ select: { id: true, universityId: true } }),
 Promise.all(
 monthBuckets.map((b) =>
 db.user.count({ where: { createdAt: { gte: b.start, lt: b.end } } })
 )
 ),
 // D55: feature-adoption source data — four groupBys over department
 // keys, mapped to universities with the same deptUniRows table.
 db.attendance.groupBy({
 by: ["departmentId"],
 _count: { departmentId: true },
 }),
 db.assignment.groupBy({
 by: ["departmentId"],
 _count: { departmentId: true },
 }),
 db.result.groupBy({
 by: ["departmentId"],
 _count: { departmentId: true },
 }),
 db.notice.groupBy({
 by: ["departmentId"],
 _count: { departmentId: true },
 }),
 ]);

 const uniByDept = new Map(
 deptUniRows.map((d) => [d.id, d.universityId])
 );
 const schedulesByUni = new Map<string, number>();
 let totalSchedules = 0;
 for (const g of scheduleGroups) {
 totalSchedules += g._count.departmentId;
 const uid = uniByDept.get(g.departmentId);
 if (uid) {
 schedulesByUni.set(
 uid,
 (schedulesByUni.get(uid) ?? 0) + g._count.departmentId
 );
 }
 }

 // D55: roll the four department-keyed feature counters up to universities.
 const rollupToUni = (
 groups: { departmentId: string; _count: { departmentId: number } }[]
 ) => {
 const m = new Map<string, number>();
 for (const g of groups) {
 const uid = uniByDept.get(g.departmentId);
 if (uid) m.set(uid, (m.get(uid) ?? 0) + g._count.departmentId);
 }
 return m;
 };
 const attendanceByUni = rollupToUni(attendanceGroups);
 const assignmentsByUni = rollupToUni(assignmentGroups);
 const resultsByUni = rollupToUni(resultGroups);
 const noticesByUni = rollupToUni(noticeGroups);

 // Growth: universities joined per month (last 8 months) — Dhaka months,
 // matching the signup buckets above.
 const months: { label: string; value: number }[] = [];
 for (let i = 7; i >= 0; i--) {
 const d = dhakaMonthStart(baseMonth - i);
 const label = d.date.toLocaleDateString("en-US", {
 month: "short",
 timeZone: "Asia/Dhaka",
 });
 const count = universities.filter((u) => {
 // Shift createdAt into the Dhaka calendar, then compare UTC fields.
 const c = new Date(new Date(u.createdAt).getTime() + DHAKA_OFFSET_MS);
 return c.getUTCFullYear() === d.year && c.getUTCMonth() === d.month;
 }).length;
 months.push({ label, value: count });
 }

 // User growth per month — new signups in each calendar month (last 12)
 const userMonths: { label: string; value: number }[] = monthBuckets.map(
 (b, i) => ({
 label: b.start.toLocaleDateString("en-US", {
 month: "short",
 timeZone: "Asia/Dhaka",
 }),
 value: userGrowthCounts[i],
 })
 );

 // Plan distribution + MRR
 const planDist = plans.map((p) => ({
 label: p.name,
 value: universities.filter((u) => u.planId === p.id).length,
 }));
 const unassignedCount = universities.filter((u) => !u.planId).length;
 if (unassignedCount > 0) planDist.push({ label: "No plan", value: unassignedCount });

 const activeUnis = universities.filter((u) => u.isActive);
 // Money aggregates drift into float dust (e.g. 3 × 19.99 → 59.97000…);
 // round MRR/ARR to 2dp so the dashboard shows clean currency values.
 const mrr =
 Math.round(
 activeUnis.reduce((acc, u) => acc + (u.plan?.priceMonthly ?? 0), 0) * 100
 ) / 100;
 const arr = Math.round(mrr * 12 * 100) / 100;

 // Per-university usage
 const perUniversity = universities
 .map((u) => ({
 id: u.id,
 name: u.shortName || u.name,
 plan: u.plan?.name ?? "—",
 departments: u._count.departments,
 users: u._count.users,
 schedules: schedulesByUni.get(u.id) ?? 0,
 isActive: u.isActive,
 }))
 .sort((a, b) => b.users - a.users);

 // D55: retention cohorts — universities bucketed by signup month with
 // the share still active today. A cohort that onboards and vanishes
 // shows up here long before MRR notices. Matching is by (year, month)
 // pair — never by label, since "Mar" collides across years.
 const cohortBuckets = Array.from({ length: 8 }, (_, i) => {
 const b = dhakaMonthStart(baseMonth - (7 - i));
 return {
 year: b.year,
 month: b.month,
 label: b.date.toLocaleDateString("en-US", { month: "short", timeZone: "Asia/Dhaka" }),
 };
 });
 const retention = cohortBuckets.map((b) => {
 const cohort = universities.filter((u) => {
 const c = new Date(new Date(u.createdAt).getTime() + DHAKA_OFFSET_MS);
 return c.getUTCFullYear() === b.year && c.getUTCMonth() === b.month;
 });
 const active = cohort.filter((u) => u.isActive).length;
 return {
 label: b.label,
 universities: cohort.length,
 active,
 retentionPct: cohort.length === 0 ? null : Math.round((active / cohort.length) * 100),
 };
 }).filter((r) => r.universities > 0);

 // D55: feature-adoption heat — one row per tenant, one column per
 // feature, so the platform owner sees which universities actually
 // USE the product (attendance as the stickiest feature).
 const adoption = universities.map((u) => ({
 id: u.id,
 name: u.shortName || u.name,
 plan: u.plan?.name ?? "—",
 isActive: u.isActive,
 users: u._count.users,
 schedules: schedulesByUni.get(u.id) ?? 0,
 attendance: attendanceByUni.get(u.id) ?? 0,
 assignments: assignmentsByUni.get(u.id) ?? 0,
 results: resultsByUni.get(u.id) ?? 0,
 notices: noticesByUni.get(u.id) ?? 0,
 }));

 const roles = roleCounts.map((r) => ({
 label: r.role.replace("_", " "),
 value: r._count.role,
 }));

 return {
 hasData: universities.length > 0,
 growthMonths: months,
 userGrowth: userMonths,
 planDistribution: planDist,
 mrr,
 arr,
 payingUniversities: activeUnis.filter((u) => (u.plan?.priceMonthly ?? 0) > 0).length,
 perUniversity,
 roles,
 totalSchedules,
 retention,
 adoption,
 };
 }

 if (action === "university") {
 const id = searchParams.get("id");
 if (!id) throw new ApiError(400, "id is required");
 const university = await db.university.findUnique({
 where: { id },
 include: {
 plan: true,
 departments: {
 include: {
 _count: {
 select: {
 users: { where: { role: "teacher", isActive: true } },
 schedules: { where: { isActive: true } },
 },
 },
 },
 },
 users: {
 where: { role: "dept_admin" },
 select: {
 id: true,
 fullName: true,
 email: true,
 departmentId: true,
 isActive: true,
 },
 },
 },
 });
 if (!university) throw new ApiError(404, "University not found");
 return { university };
 }

 if (action === "users") {
 // Platform-wide user directory — the super admin's control panel for
 // every account on the platform. Filters are optional; q is matched
 // inside the Prisma WHERE so counts reflect matching rows. Results are
 // paginated (?page=, 1-based; default page size 100, max 500) — the
 // old silent take-500 cap hid rows past the ceiling with no signal.
 const role = searchParams.get("role");
 const universityId = searchParams.get("universityId");
 const active = searchParams.get("active");
 const q = (searchParams.get("q") ?? "").trim();
 const page = Math.max(1, Math.floor(Number(searchParams.get("page")) || 1));
 const pageSize = Math.min(
 500,
 Math.max(1, Math.floor(Number(searchParams.get("pageSize")) || 100))
 );

 const where: Record<string, unknown> = {};
 if (role && ["super_admin", "dept_admin", "teacher", "student"].includes(role)) {
 where.role = role;
 }
 if (universityId) where.universityId = universityId;
 // C3: active=true → only active, false → only inactive, absent/all → everyone.
 if (active === "true") where.isActive = true;
 if (active === "false") where.isActive = false;
 if (q) {
 where.OR = [
 { fullName: { contains: q } },
 { email: { contains: q } },
 { rollNumber: { contains: q } },
 { studentIdNumber: { contains: q } },
 ];
 }

 const [users, total] = await Promise.all([
 db.user.findMany({
 where,
 select: {
 id: true,
 fullName: true,
 email: true,
 role: true,
 isActive: true,
 studentIdNumber: true,
 rollNumber: true,
 semester: true,
 designation: true,
 createdAt: true,
 university: { select: { id: true, name: true, shortName: true, slug: true } },
 department: { select: { id: true, name: true, shortName: true } },
 },
 orderBy: { createdAt: "desc" },
 skip: (page - 1) * pageSize,
 take: pageSize,
 }),
 // Real total (not users.length) — the client paginates against it.
 db.user.count({ where }),
 ]);

 return { users, total, page, pages: Math.max(1, Math.ceil(total / pageSize)) };
 }

 if (action === "system") {
 // Platform health — one count per model. Bounded, indexed counts only.
 const [
 universities, departments, users, teachers, students,
 schedules, notices, assignments, results, attendance,
 attendanceSessions, notifications, scheduleChanges,
 ] = await Promise.all([
 db.university.count(),
 db.department.count(),
 db.user.count(),
 db.user.count({ where: { role: "teacher", isActive: true } }),
 db.user.count({ where: { role: "student", isActive: true } }),
 db.schedule.count({ where: { isActive: true } }),
 db.notice.count(),
 db.assignment.count(),
 db.result.count(),
 db.attendance.count(),
 db.attendanceSession.count(),
 db.notification.count(),
 db.scheduleChange.count(),
 ]);
 return {
 counts: {
 universities, departments, users, teachers, students,
 schedules, notices, assignments, results, attendance,
 attendanceSessions, notifications, scheduleChanges,
 },
 retention: {
 attendanceSessionDays: 30,
 notificationsReadDays: 14,
 notificationsUnreadDays: 90,
 scheduleChangeDays: 180,
 autoNoticeDays: 60,
 expiredNoticeDays: 30,
 calendarDays: 180,
 },
 };
 }

 if (action === "sessions") {
 // Active QR attendance windows, platform-wide — the super admin's
 // kill-switch for a rogue/forgotten window (the teacher UI cannot
 // close another teacher's session).
 const now = new Date();
 const [active, closedToday] = await Promise.all([
 db.attendanceSession.findMany({
 where: { closed: false, expiresAt: { gt: now } },
 select: {
 id: true,
 date: true,
 durationSec: true,
 startsAt: true,
 expiresAt: true,
 presentCount: true,
 geoRadiusM: true,
 schedule: {
 select: {
 courseCode: true,
 courseName: true,
 semester: true,
 department: { select: { name: true, shortName: true, university: { select: { shortName: true, name: true } } } },
 },
 },
 teacher: { select: { fullName: true } },
 },
 orderBy: { startsAt: "desc" },
 take: 100,
 }),
 db.attendanceSession.findMany({
 where: { closed: true, expiresAt: { gte: new Date(now.getTime() - 24 * 3600 * 1000) } },
 select: {
 id: true,
 date: true,
 closed: true,
 presentCount: true,
 expiresAt: true,
 schedule: { select: { courseCode: true, department: { select: { shortName: true } } } },
 },
 orderBy: { expiresAt: "desc" },
 take: 50,
 }),
 ]);
 return { active, closedToday };
 }

 if (action === "activity") {
 // Platform audit trail (D8) — who did what, filterable. Pagination
 // mirrors the users directory so huge trails stay bounded.
 const q = (searchParams.get("q") ?? "").trim();
 const universityId = searchParams.get("universityId");
 const entity = searchParams.get("entity");
 const page = Math.max(1, Math.floor(Number(searchParams.get("page")) || 1));
 const pageSize = Math.min(
 200,
 Math.max(1, Math.floor(Number(searchParams.get("pageSize")) || 50))
 );
 const where: Record<string, unknown> = {};
 if (universityId) where.universityId = universityId;
 if (entity && entity !== "all") where.entity = entity;
 if (q) {
 where.OR = [
 { actorName: { contains: q } },
 { entityLabel: { contains: q } },
 { detail: { contains: q } },
 ];
 }
 const [logs, total] = await Promise.all([
 db.auditLog.findMany({
 where,
 orderBy: { createdAt: "desc" },
 skip: (page - 1) * pageSize,
 take: pageSize,
 }),
 db.auditLog.count({ where }),
 ]);
 return { logs, total, page, pages: Math.max(1, Math.ceil(total / pageSize)) };
 }

 throw new ApiError(404, "Unknown action");
 });
}

export async function POST(req: NextRequest, ctx: Ctx) {
 const { action } = await ctx.params;
 return handle(async () => {
 const session = await requireRole("super_admin");
 // Phase 7 D85-87: write-flood guard — 40 mutations / 5 min per client IP
 // (login-adjacent credential flows live in /api/auth/* and keep their own tighter limits).
 mutationRateLimit(req, "admin", 40);
 // Phase 7 D93-95: admin writes (staff provisioning, plan/university edits)
 // change tenant directory data — bust the cached manage/portal reads.
 invalidateReadCache("manage:");
 invalidateReadCache("portal:");
 const actor = auditActor(session);
 const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

 if (action === "universities") {
 const {
 name,
 slug,
 shortName,
 address,
 contactEmail,
 contactPhone,
 websiteURL,
 aboutText,
 planId,
 } = body as Record<string, string>;
 if (!name || !slug) {
 throw new ApiError(400, "University name and slug are required");
 }
 // Hard caps: short fields 200, long free-text fields 2000.
 const cleanName = cleanStr(name, 200);
 const cleanShort = shortName ? cleanStr(shortName, 200) : null;
 const cleanAddress = address ? cleanStr(address, 2000) : null;
 const cleanEmail = contactEmail ? cleanStr(contactEmail, 200) : null;
 const cleanPhone = contactPhone ? cleanStr(contactPhone, 200) : null;
 const cleanWebsite = websiteURL ? cleanStr(websiteURL, 2000) : null;
 const cleanAbout = aboutText ? cleanStr(aboutText, 2000) : null;
 const cleanSlug = slug
 .toLowerCase()
 .trim()
 .replace(/[^a-z0-9]+/g, "-")
 .replace(/-{2,}/g, "-")
 .replace(/^-+|-+$/g, "")
 .slice(0, 100);
 if (!cleanSlug || cleanSlug === "-") {
 throw new ApiError(400, "Slug must contain letters or numbers");
 }
 // Same format rules as the manage route — a typo'd email/URL used to
 // land in the DB and render straight onto the public portal page.
 const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
 if (cleanEmail && !EMAIL_RE.test(cleanEmail)) {
 throw new ApiError(400, "Contact email is not a valid email address");
 }
 if (cleanWebsite && !/^https?:\/\/.+/i.test(cleanWebsite)) {
 throw new ApiError(400, "Website URL must start with http:// or https://");
 }
 const existing = await db.university.findUnique({
 where: { slug: cleanSlug },
 });
 if (existing) throw new ApiError(409, "Slug already in use");
 // planId must reference a real plan — an invalid one used to surface
 // as an opaque Prisma FK 500.
 if (planId) {
 const plan = await db.plan.findUnique({ where: { id: planId }, select: { id: true } });
 if (!plan) throw new ApiError(400, "Selected plan does not exist");
 }

 // University + its default SiteSettings row are born together — one
 // transaction so a half-created tenant (no settings) can never exist.
 // P2002 on the slug (concurrent create) → friendly 409.
 const { university } = await db
 .$transaction(async (tx) => {
 const university = await tx.university.create({
 data: {
 name: cleanName,
 slug: cleanSlug,
 shortName: cleanShort,
 address: cleanAddress,
 contactEmail: cleanEmail,
 contactPhone: cleanPhone,
 websiteURL: cleanWebsite,
 aboutText: cleanAbout,
 planId: planId || null,
 },
 });
 await tx.siteSettings.create({
 data: { universityId: university.id, siteName: cleanName },
 });
 return { university };
 })
 .catch((err) => {
 if (err && typeof err === "object" && "code" in err && err.code === "P2002") {
 throw new ApiError(409, "Slug already in use");
 }
 throw err;
 });

 await logAdminAction({
 ...actor,
 universityId: university.id,
 action: "create",
 entity: "university",
 entityId: university.id,
 entityLabel: university.name,
 detail: `planId=${university.planId ?? "none"}`,
 });

 return { university };
 }

 if (action === "users") {
 // Provision a platform super admin OR a Department Head / Teacher.
 const { name, email, password, departmentId, role } =
 body as Record<string, string>;
 const cleanName = typeof name === "string" ? name.trim() : "";
 const cleanEmail = typeof email === "string" ? email.trim() : "";

 // Super-admin creation — platform-level account (no university /
 // department). Previously a second super admin could only be seeded
 // by hand, leaving the platform one lockout away from being unmanaged.
 if (role === "super_admin") {
 if (!cleanName || !cleanEmail || !password) {
 throw new ApiError(400, "name, email and password are required");
 }
 if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
 throw new ApiError(400, "Please provide a valid email address");
 }
 validatePassword(password);
 // NULL universityId rows are distinct under the compound unique, so
 // duplicates must be checked manually here.
 const existingSuper = await db.user.findFirst({
 where: { universityId: null, email: cleanEmail },
 });
 if (existingSuper) {
 throw new ApiError(409, "A super admin with this email already exists");
 }
 const superHash = await hashPassword(password);
 const superAdmin = await db.user.create({
 data: {
 universityId: null,
 departmentId: null,
 role: "super_admin",
 fullName: cleanName,
 email: cleanEmail,
 password: superHash,
 isActive: true,
 },
 });
 await logAdminAction({
 ...actor,
 action: "create",
 entity: "user",
 entityId: superAdmin.id,
 entityLabel: superAdmin.email ?? cleanName,
 detail: "role=super_admin",
 });
 const { password: _spw, ...safeSuper } = superAdmin;
 return { user: safeSuper };
 }

 if (!cleanName || !cleanEmail || !password || !departmentId) {
 throw new ApiError(400, "name, email, password and departmentId are required");
 }
 if (role !== "dept_admin" && role !== "teacher") {
 throw new ApiError(400, "role must be dept_admin or teacher");
 }
 if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
 throw new ApiError(400, "Please provide a valid email address");
 }
 validatePassword(password);

 const department = await db.department.findUnique({
 where: { id: departmentId },
 });
 if (!department) throw new ApiError(404, "Department not found");

 const hashed = await hashPassword(password);
 // Phase 3 D36-37: cap-check + uniqueness + create now run inside one
 // transaction (parity with /api/manage provisioning) so two concurrent
 // provisions can no longer slip past the plan limit between the count
 // and the create (TOCTOU).
 const user = await db.$transaction(async (tx) => {
 // Plan-cap guard (parity with /api/manage): super-admin provisioning must
 // not bypass the university's teacher limit. -1 = unlimited.
 if (role === "teacher") {
 const uni = await tx.university.findUnique({
 where: { id: department.universityId },
 select: { plan: { select: { maxTeachers: true } } },
 });
 const limit = uni?.plan?.maxTeachers ?? -1;
 if (limit >= 0) {
 const activeTeachers = await tx.user.count({
 where: {
 universityId: department.universityId,
 role: "teacher",
 isActive: true,
 },
 });
 if (activeTeachers >= limit) {
 throw new ApiError(
 403,
 `Your plan limit for teachers is reached (limit ${limit}). Upgrade the plan to add more.`
 );
 }
 }
 }

 // Per-university email uniqueness (User.@@unique([universityId, email]))
 const existing = await tx.user.findFirst({
 where: { universityId: department.universityId, email: cleanEmail },
 });
 if (existing) {
 throw new ApiError(
 409,
 "A user with this email already exists in this university"
 );
 }

 return tx.user.create({
 data: {
 universityId: department.universityId,
 departmentId: department.id,
 role, // "dept_admin" | "teacher"
 fullName: cleanName,
 email: cleanEmail,
 password: hashed,
 isActive: true,
 },
 });
 });
 await logAdminAction({
 ...actor,
 universityId: department.universityId,
 departmentId: department.id,
 action: "create",
 entity: role,
 entityId: user.id,
 entityLabel: user.email ?? cleanName,
 detail: `provisioned into ${department.shortName || department.name}`,
 });
 const { password: _pw, ...safeUser } = user;
 return { user: safeUser };
 }

 if (action === "system-cleanup") {
 // Run the retention sweep NOW from the System Control tab.
 // Same idempotent sweep the daily cron uses — safe to repeat.
 const result = await runCleanup();
 await logAdminAction({
 ...actor,
 action: "cleanup",
 entity: "system",
 detail: `purged=${JSON.stringify(result)}`.slice(0, 500),
 });
 return { cleanup: result };
 }

 if (action === "plans") {
 // Create a plan — previously edit-only, so super admins could never
 // add pricing tiers without a DB console.
 const { name, tagline, priceMonthly, priceYearly, maxDepartments, maxStudents, maxTeachers, features, isActive, sortOrder } =
 body as Record<string, unknown>;
 const cleanName = typeof name === "string" ? name.trim() : "";
 if (!cleanName) throw new ApiError(400, "Plan name is required");
 const slug = cleanName
 .toLowerCase()
 .trim()
 .replace(/[^a-z0-9]+/g, "-")
 .replace(/-{2,}/g, "-")
 .replace(/^-+|-+$/g, "");
 if (!slug) throw new ApiError(400, "Plan name must contain letters or numbers");
 const existing = await db.plan.findUnique({ where: { slug } });
 if (existing) throw new ApiError(409, "A plan with this name already exists");
 const intLimit = (v: unknown, label: string, fallback: number): number => {
 if (v === undefined || v === null || v === "") return fallback;
 const n = Math.round(Number(v));
 if (!Number.isInteger(n) || n < -1 || n > 2147483647) {
 throw new ApiError(400, `${label} must be an integer (-1 = unlimited)`);
 }
 return n;
 };
 const featureList = Array.isArray(features)
 ? features.filter((f): f is string => typeof f === "string").slice(0, 20).map((f) => f.slice(0, 100))
 : [];
 const plan = await db.plan.create({
 data: {
 name: cleanStr(cleanName, 60),
 slug,
 tagline: typeof tagline === "string" ? cleanStr(tagline, 200) : null,
 priceMonthly: Math.max(0, Math.round(Number(priceMonthly ?? 0) * 100) / 100),
 priceYearly: Math.max(0, Math.round(Number(priceYearly ?? 0) * 100) / 100),
 maxDepartments: intLimit(maxDepartments, "Max departments", 1),
 maxStudents: intLimit(maxStudents, "Max students", 100),
 maxTeachers: intLimit(maxTeachers, "Max teachers", 5),
 features: JSON.stringify(featureList),
 isActive: isActive === undefined ? true : Boolean(isActive),
 sortOrder: Math.max(0, Math.round(Number(sortOrder ?? 0))),
 },
 });
 await logAdminAction({
 ...actor,
 action: "create",
 entity: "plan",
 entityId: plan.id,
 entityLabel: plan.name,
 detail: `maxD=${plan.maxDepartments} maxT=${plan.maxTeachers} maxS=${plan.maxStudents}`,
 });
 return { plan };
 }

 if (action === "broadcast") {
 // Platform-wide announcement — fans out Notification rows to every
 // active user (optionally scoped to one university / role). Department
 // notices cannot reach across tenants; this is the super admin's only
 // way to talk to the whole platform (downtimes, policy updates).
 const { title, message, link, universityId, audience } = body as Record<string, unknown>;
 const cleanTitle = typeof title === "string" ? title.trim() : "";
 const cleanMessage = typeof message === "string" ? message.trim() : "";
 if (!cleanTitle || !cleanMessage) {
 throw new ApiError(400, "Title and message are required");
 }
 const roles =
 audience === "students"
 ? ["student" as const]
 : audience === "teachers"
 ? ["teacher" as const]
 : audience === "admins"
 ? ["dept_admin" as const]
 : ["student", "teacher", "dept_admin"] as const;
 // Full fan-out in chunks of 500 — the old take-2000 silently truncated
 // large platforms with no error signal.
 const scope = {
 isActive: true,
 role: { in: [...roles] },
 ...(typeof universityId === "string" && universityId ? { universityId } : {}),
 };
 const CHUNK = 500;
 const base = {
 type: "general",
 title: cleanStr(cleanTitle, 150),
 body: cleanStr(cleanMessage, 500),
 link: typeof link === "string" && link.startsWith("/") ? link.slice(0, 200) : "/?view=dashboard",
 };
 let sent = 0;
 let cursor: string | undefined;
 for (;;) {
 const batch = await db.user.findMany({
 where: scope,
 select: { id: true },
 orderBy: { createdAt: "asc" },
 ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
 take: CHUNK,
 });
 if (batch.length === 0) break;
 // D49-51: notifyUsers writes the DB rows (awaited) and fires the
 // web-push batch (fire-and-forget) — broadcast durability never
 // depends on push latency.
 await notifyUsers(
 batch.map((r) => ({ userId: r.id, ...base })),
 { fireAndForget: true }
 );
 sent += batch.length;
 cursor = batch[batch.length - 1].id;
 if (batch.length < CHUNK) break;
 }
 if (sent === 0) {
 throw new ApiError(400, "No active users match this broadcast scope");
 }
 await logAdminAction({
 ...actor,
 universityId: typeof universityId === "string" && universityId ? universityId : null,
 action: "broadcast",
 entity: "notification",
 entityLabel: cleanTitle.slice(0, 100),
 detail: `sent=${sent} audience=${audience ?? "all"}`,
 });
 return { sent };
 }


 throw new ApiError(404, "Unknown action");
 });
}

export async function PUT(req: NextRequest, ctx: Ctx) {
 const { action } = await ctx.params;
 return handle(async () => {
 const session = await requireRole("super_admin");
 // Phase 7 D85-87: write-flood guard — 40 mutations / 5 min per client IP.
 mutationRateLimit(req, "admin", 40);
 // Phase 7 D93-95: admin writes (staff provisioning, plan/university edits)
 // change tenant directory data — bust the cached manage/portal reads.
 invalidateReadCache("manage:");
 invalidateReadCache("portal:");
 const actor = auditActor(session);
 const { searchParams } = new URL(req.url);
 const id = searchParams.get("id");
 const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

 if (action === "universities") {
 if (!id) throw new ApiError(400, "id is required");
 const data: Record<string, unknown> = {};
 // Hard caps per field — short fields 200, long free-text 2000.
 const STRING_CAPS: Record<string, number> = {
 name: 200,
 shortName: 200,
 address: 2000,
 contactEmail: 200,
 contactPhone: 200,
 websiteURL: 2000,
 aboutText: 2000,
 };
 for (const f of Object.keys(STRING_CAPS)) {
 if (body[f] !== undefined)
 data[f] = body[f] ? cleanStr(body[f], STRING_CAPS[f]) : null;
 }
 // Format parity with POST — edits previously skipped the email/URL
 // checks and a typo'd value rendered straight onto the public portal.
 const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
 if (
 typeof data.contactEmail === "string" &&
 data.contactEmail &&
 !EMAIL_RE.test(data.contactEmail)
 ) {
 throw new ApiError(400, "Contact email is not a valid email address");
 }
 if (
 typeof data.websiteURL === "string" &&
 data.websiteURL &&
 !/^https?:\/\/.+/i.test(data.websiteURL)
 ) {
 throw new ApiError(400, "Website URL must start with http:// or https://");
 }
 if (body.planId !== undefined) {
 if (body.planId) {
 const newPlanId = String(body.planId);
 const plan = await db.plan.findUnique({
 where: { id: newPlanId },
 select: {
 id: true,
 name: true,
 maxDepartments: true,
 maxTeachers: true,
 maxStudents: true,
 },
 });
 if (!plan) throw new ApiError(400, "Selected plan does not exist");
 // Plan-downgrade guard: caps only bite on the next create, so moving
 // a tenant onto a plan smaller than its current usage would strand
 // it permanently over-limit. Validate BEFORE the swap.
 const current = await db.university.findUnique({
 where: { id },
 select: { planId: true },
 });
 if (current && current.planId !== newPlanId) {
 const [deptCount, teacherCount, studentCount] = await Promise.all([
 db.department.count({ where: { universityId: id, isActive: true } }),
 db.user.count({ where: { universityId: id, role: "teacher", isActive: true } }),
 db.user.count({ where: { universityId: id, role: "student", isActive: true } }),
 ]);
 const over: string[] = [];
 if (plan.maxDepartments >= 0 && deptCount > plan.maxDepartments)
 over.push(`${deptCount} active departments (plan allows ${plan.maxDepartments})`);
 if (plan.maxTeachers >= 0 && teacherCount > plan.maxTeachers)
 over.push(`${teacherCount} active teachers (plan allows ${plan.maxTeachers})`);
 if (plan.maxStudents >= 0 && studentCount > plan.maxStudents)
 over.push(`${studentCount} active students (plan allows ${plan.maxStudents})`);
 if (over.length > 0) {
 throw new ApiError(
 409,
 `Cannot move this university to the ${plan.name} plan — current usage exceeds it: ${over.join("; ")}. Reduce usage or pick a larger plan.`
 );
 }
 }
 data.planId = newPlanId;
 } else {
 data.planId = null;
 }
 }
 // Subscription expiry (D14) — previously a dead column.
 if (body.planExpiresAt !== undefined) {
 if (body.planExpiresAt === null || body.planExpiresAt === "") {
 data.planExpiresAt = null;
 } else {
 // Phase 3 D34-35: date-only input previously cut the subscription
 // off at UTC midnight (06:00 Dhaka on expiry day). Anchor at
 // 23:59:59 Asia/Dhaka so "valid through Nov 30" covers all of Nov 30.
 const d = bdEndOfDayUTC(String(body.planExpiresAt));
 if (Number.isNaN(d.getTime())) {
 throw new ApiError(400, "planExpiresAt must be a valid date");
 }
 data.planExpiresAt = d;
 }
 }
 if (body.isActive !== undefined) data.isActive = Boolean(body.isActive);
 if (body.slug !== undefined) {
 const cleanSlug = String(body.slug)
 .toLowerCase()
 .trim()
 .replace(/[^a-z0-9-]/g, "-")
 .slice(0, 100);
 const existing = await db.university.findFirst({
 where: { slug: cleanSlug, id: { not: id } },
 });
 if (existing) throw new ApiError(409, "Slug already in use");
 data.slug = cleanSlug;
 }
 if (Object.keys(data).length === 0) {
 throw new ApiError(400, "Nothing to update");
 }
 const updated = await db.university.update({ where: { id }, data });
 await logAdminAction({
 ...actor,
 universityId: updated.id,
 action: data.isActive === false ? "deactivate" : "update",
 entity: "university",
 entityId: updated.id,
 entityLabel: updated.name,
 detail: `fields=${Object.keys(data).join(",")}`,
 });
 return updated;
 }

 if (action === "users") {
 // Platform user control: activate/deactivate · change role · reset password.
 // GUARDS: super_admin accounts are untouchable; you cannot lock
 // yourself out; passwords must be hashed.
 if (!id) throw new ApiError(400, "id is required");
 const target = await db.user.findUnique({ where: { id } });
 if (!target) throw new ApiError(404, "User not found");
 if (target.role === "super_admin") {
 // Another super admin: activate/deactivate + password reset are safe
 // (recovery path for a lost platform owner account). Role changes and
 // identity edits stay locked to avoid a platform lockout.
 if (target.id === session.userId) {
 throw new ApiError(400, "You cannot modify your own account from here");
 }
 const allowedKeys =
 Object.keys(body).length > 0 &&
 Object.keys(body).every((k) => k === "isActive" || k === "password");
 if (!allowedKeys) {
 throw new ApiError(
 400,
 "Super admin accounts only support activate/deactivate and password reset here"
 );
 }
 } else if (target.id === session.userId) {
 throw new ApiError(400, "You cannot modify your own account from here");
 }

 const data: Record<string, unknown> = {};
 if (body.isActive !== undefined) data.isActive = Boolean(body.isActive);
 // Optional student identity fields (trimmed, length-capped like the
 // manage route). Needed when converting a staff account to a student —
 // the student login is ID + Roll, not email + password.
 const sidInput = typeof body.studentIdNumber === "string" ? body.studentIdNumber.trim() : "";
 const rollInput = typeof body.rollNumber === "string" ? body.rollNumber.trim() : "";
 if (sidInput) data.studentIdNumber = sidInput.slice(0, 30);
 if (rollInput) data.rollNumber = rollInput.slice(0, 30);
 if (body.role !== undefined) {
 const role = String(body.role);
 if (!["dept_admin", "teacher", "student"].includes(role)) {
 throw new ApiError(400, "role must be dept_admin, teacher or student");
 }
 if (role !== target.role && target.role === "student" && role !== "student") {
 // Students log in with ID+Roll, not email/password — promoting one
 // to staff without BOTH an email and a password would lock them out
 // of the staff login entirely.
 if (!target.email || !target.password) {
 throw new ApiError(
 400,
 "This student has no staff email/password — provision a staff account instead"
 );
 }
 }
 if (role !== target.role && target.role !== "student" && role === "student") {
 // Demoting staff to student: the student login needs ID+Roll.
 // Accept them from the request body; fall back to stored values.
 const effSid = sidInput || target.studentIdNumber || "";
 const effRoll = rollInput || target.rollNumber || "";
 if (!effSid || !effRoll) {
 throw new ApiError(
 400,
 "Set a student ID number and roll number before converting this account to a student"
 );
 }
 }
 data.role = role;
 }
 if (body.password !== undefined) {
 const pw = String(body.password);
 validatePassword(pw);
 data.password = await hashPassword(pw);
 }
 if (Object.keys(data).length === 0) {
 throw new ApiError(400, "Nothing to update");
 }
 let updated;
 try {
 updated = await db.user.update({ where: { id }, data });
 } catch (err) {
 // The new per-university unique constraints (ID number / roll number /
 // email) are the source of truth for duplicates — map the Prisma
 // violation to a friendly 409 instead of an opaque 500.
 if ((err as { code?: string })?.code === "P2002") {
 throw new ApiError(
 409,
 "Another user in this university already has that email, student ID number or roll number"
 );
 }
 throw err;
 }
 const { password: _pw, ...safeUser } = updated;
 const changeBits: string[] = [];
 if (data.isActive !== undefined) changeBits.push(`isActive=${String(data.isActive)}`);
 if (data.role !== undefined) changeBits.push(`role→${String(data.role)}`);
 if (data.password !== undefined) changeBits.push("password reset");
 if (data.studentIdNumber !== undefined) changeBits.push("studentIdNumber set");
 if (data.rollNumber !== undefined) changeBits.push("rollNumber set");
 await logAdminAction({
 ...actor,
 universityId: updated.universityId,
 departmentId: updated.departmentId,
 action: data.isActive === false ? "deactivate" : "update",
 entity: updated.role,
 entityId: updated.id,
 entityLabel: updated.email ?? updated.fullName,
 detail: changeBits.join(", ") || "update",
 });
 return { user: safeUser };
 }

 if (action === "plans") {
 if (!id) throw new ApiError(400, "id is required");
 const num = (
 v: unknown,
 label: string,
 opts: { min?: number; max?: number; int?: boolean } = {}
 ): number => {
 const n = Number(v);
 if (!Number.isFinite(n)) throw new ApiError(400, `${label} must be a number`);
 if (opts.min !== undefined && n < opts.min)
 throw new ApiError(400, `${label} must be at least ${opts.min}`);
 if (opts.max !== undefined && n > opts.max)
 throw new ApiError(400, `${label} must be at most ${opts.max}`);
 const rounded = Math.round(n * 100) / 100;
 // Plan limits are Int columns — a fractional or > int32 value used to
 // surface as an opaque Prisma 500; reject with a friendly 400 instead.
 if (opts.int) {
 if (!Number.isInteger(rounded))
 throw new ApiError(400, `${label} must be a whole number`);
 if (rounded > 2147483647)
 throw new ApiError(400, `${label} is too large`);
 }
 return rounded;
 };
 const data: Record<string, unknown> = {};
 if (body.name !== undefined) {
 const cleanName = String(body.name).trim();
 if (!cleanName) throw new ApiError(400, "Plan name is required");
 const newSlug = cleanName
 .toLowerCase()
 .replace(/[^a-z0-9]+/g, "-")
 .replace(/-{2,}/g, "-")
 .replace(/^-+|-+$/g, "");
 if (!newSlug) throw new ApiError(400, "Plan name must contain letters or numbers");
 const clash = await db.plan.findFirst({
 where: { slug: newSlug, id: { not: id } },
 });
 if (clash) throw new ApiError(409, "A plan with this name already exists");
 // Slug resync on rename — display name and URL slug previously drifted
 // apart, and duplicate display names became possible on edit.
 data.name = cleanStr(cleanName, 60);
 data.slug = newSlug;
 }
 if (body.tagline !== undefined)
 data.tagline = body.tagline == null ? null : String(body.tagline);
 if (body.priceMonthly !== undefined)
 data.priceMonthly = num(body.priceMonthly, "Monthly price", { min: 0 });
 if (body.priceYearly !== undefined)
 data.priceYearly = num(body.priceYearly, "Yearly price", { min: 0 });
 if (body.maxDepartments !== undefined)
 data.maxDepartments = num(body.maxDepartments, "Max departments", { min: -1, int: true });
 if (body.maxStudents !== undefined)
 data.maxStudents = num(body.maxStudents, "Max students", { min: -1, int: true });
 if (body.maxTeachers !== undefined)
 data.maxTeachers = num(body.maxTeachers, "Max teachers", { min: -1, int: true });
 if (body.isActive !== undefined) data.isActive = Boolean(body.isActive);
 if (body.features !== undefined) {
 // Contract C5: features arrive as an array of strings OR as a JSON
 // string of one — normalize here so the column is stringify-once.
 let features: unknown = body.features;
 if (typeof features === "string") {
 try {
 features = JSON.parse(features);
 } catch {
 throw new ApiError(
 400,
 "features must be an array of strings (or a JSON array string)"
 );
 }
 }
 if (
 !Array.isArray(features) ||
 features.some((f) => typeof f !== "string")
 ) {
 throw new ApiError(
 400,
 "features must be an array of strings (or a JSON array string)"
 );
 }
 data.features = JSON.stringify(features);
 }
 // Cap-reduction guard: lowering caps below what existing tenants already
 // use would make their next create fail with a confusing limit error.
 const capKeys = ["maxDepartments", "maxTeachers", "maxStudents"] as const;
 if (capKeys.some((k) => data[k] !== undefined)) {
 const currentPlan = await db.plan.findUnique({
 where: { id },
 select: {
 name: true,
 maxDepartments: true,
 maxTeachers: true,
 maxStudents: true,
 },
 });
 if (currentPlan) {
 const eff = {
 maxDepartments:
 (data.maxDepartments as number | undefined) ?? currentPlan.maxDepartments,
 maxTeachers:
 (data.maxTeachers as number | undefined) ?? currentPlan.maxTeachers,
 maxStudents:
 (data.maxStudents as number | undefined) ?? currentPlan.maxStudents,
 };
 const unis = await db.university.findMany({
 where: { planId: id, isActive: true },
 select: { id: true, name: true, shortName: true },
 });
 if (unis.length > 0) {
 const uniIds = unis.map((u) => u.id);
 const [deptGroups, teacherGroups, studentGroups] = await Promise.all([
 db.department.groupBy({
 by: ["universityId"],
 _count: true,
 where: { universityId: { in: uniIds }, isActive: true },
 }),
 db.user.groupBy({
 by: ["universityId"],
 _count: true,
 where: { universityId: { in: uniIds }, role: "teacher", isActive: true },
 }),
 db.user.groupBy({
 by: ["universityId"],
 _count: true,
 where: { universityId: { in: uniIds }, role: "student", isActive: true },
 }),
 ]);
 const deptMap = new Map(deptGroups.map((g) => [g.universityId, g._count]));
 const teacherMap = new Map(teacherGroups.map((g) => [g.universityId, g._count]));
 const studentMap = new Map(studentGroups.map((g) => [g.universityId, g._count]));
 const problems: string[] = [];
 for (const u of unis) {
 const bits: string[] = [];
 if (eff.maxDepartments >= 0 && (deptMap.get(u.id) ?? 0) > eff.maxDepartments)
 bits.push(`${deptMap.get(u.id) ?? 0} departments > ${eff.maxDepartments}`);
 if (eff.maxTeachers >= 0 && (teacherMap.get(u.id) ?? 0) > eff.maxTeachers)
 bits.push(`${teacherMap.get(u.id) ?? 0} teachers > ${eff.maxTeachers}`);
 if (eff.maxStudents >= 0 && (studentMap.get(u.id) ?? 0) > eff.maxStudents)
 bits.push(`${studentMap.get(u.id) ?? 0} students > ${eff.maxStudents}`);
 if (bits.length > 0)
 problems.push(`${u.shortName || u.name}: ${bits.join(", ")}`);
 }
 if (problems.length > 0) {
 throw new ApiError(
 409,
 `Cannot lower these caps — universities already exceed them: ${problems.join("; ")}`
 );
 }
 }
 }
 }
 const updatedPlan = await db.plan.update({ where: { id }, data });
 await logAdminAction({
 ...actor,
 action: "update",
 entity: "plan",
 entityId: updatedPlan.id,
 entityLabel: updatedPlan.name,
 detail: `fields=${Object.keys(data).join(",")}`,
 });
 return updatedPlan;
 }

 throw new ApiError(404, "Unknown action");
 });
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
 const { action } = await ctx.params;
 return handle(async () => {
 const session = await requireRole("super_admin");
 // Phase 7 D85-87: write-flood guard — 40 mutations / 5 min per client IP.
 mutationRateLimit(req, "admin", 40);
 // Phase 7 D93-95: admin writes (staff provisioning, plan/university edits)
 // change tenant directory data — bust the cached manage/portal reads.
 invalidateReadCache("manage:");
 invalidateReadCache("portal:");
 const actor = auditActor(session);
 const { searchParams } = new URL(req.url);
 const id = searchParams.get("id");
 if (!id) throw new ApiError(400, "id is required");

 if (action === "universities") {
 // Soft delete: deactivate (keeps data for audit)
 const university = await db.university.update({
 where: { id },
 data: { isActive: false },
 });
 await logAdminAction({
 ...actor,
 universityId: university.id,
 action: "deactivate",
 entity: "university",
 entityId: university.id,
 entityLabel: university.name,
 detail: "soft delete (isActive=false)",
 });
 return { university };
 }

 if (action === "sessions") {
 // Force-close a live QR window platform-wide. The teacher's own
 // finalize still computes absentees; closing here only stops NEW
 // check-ins (same flag the natural expiry sets).
 const session = await db.attendanceSession.findUnique({
 where: { id },
 select: { closed: true },
 });
 if (!session) throw new ApiError(404, "Attendance session not found");
 if (session.closed) return { closed: true, already: true };
 const updated = await db.attendanceSession.update({
 where: { id },
 data: { closed: true },
 select: { id: true, closed: true },
 });
 await logAdminAction({
 ...actor,
 action: "force_close",
 entity: "session",
 entityId: id,
 detail: "QR window force-closed platform-wide",
 });
 return { closed: true, session: updated };
 }

 if (action === "plans") {
 // Hard delete a plan — refused while universities are subscribed so
 // pricing history never silently vanishes; reassign them first.
 const inUse = await db.university.count({ where: { planId: id } });
 if (inUse > 0) {
 throw new ApiError(
 409,
 `${inUse} universit${inUse === 1 ? "y is" : "ies are"} still on this plan — move them to another plan first`
 );
 }
 await db.plan.delete({ where: { id } });
 await logAdminAction({
 ...actor,
 action: "delete",
 entity: "plan",
 entityId: id,
 detail: "hard delete (unused plan)",
 });
 return { deleted: true };
 }

 throw new ApiError(404, "Unknown action");
 });
}
