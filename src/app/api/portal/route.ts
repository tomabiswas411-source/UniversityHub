import { handle } from "@/lib/api-helpers";
import { db } from "@/lib/db";
import { cachedRead, READ_CACHE_TTL } from "@/lib/read-cache";
import type { PlanDTO, UniversityDTO } from "@/types";

/** Plan.features is a JSON string column — malformed data must not 500. */
function safeParseFeatures(raw: string | null | undefined): string[] {
 try {
 const parsed: unknown = JSON.parse(raw || "[]");
 return Array.isArray(parsed) ? (parsed as string[]) : [];
 } catch {
 return [];
 }
}

/** GET /api/portal — public platform data: universities, plans, stats.
 * Phase 7 D93-95: 30 s public cache — the landing page is anonymous traffic;
 * admin/manage mutations bust it (portal: prefix) so edits surface fast. */
export async function GET() {
 return handle(async () => {
 return cachedRead("portal:landing", READ_CACHE_TTL.portal, async () => {
 const [universities, plans] = await Promise.all([
 db.university.findMany({
 where: { isActive: true },
 include: {
 plan: { select: { name: true } },
 _count: {
 select: {
 departments: { where: { isActive: true } },
 users: { where: { isActive: true } },
 },
 },
 },
 orderBy: { name: "asc" },
 take: 200, // Phase 3 D40-41: hard cap on the public landing list
 }),
 db.plan.findMany({
 where: { isActive: true },
 orderBy: { sortOrder: "asc" },
 }),
 ]);

 const uniIds = universities.map((u) => u.id);
 const [deptCount, teacherCount, studentCount, scheduleCount] =
 await Promise.all([
 db.department.count({ where: { universityId: { in: uniIds } } }),
 db.user.count({
 where: { role: "teacher", isActive: true, universityId: { in: uniIds } },
 }),
 db.user.count({
 where: { role: "student", isActive: true, universityId: { in: uniIds } },
 }),
 db.schedule.count({ where: { isActive: true } }),
 ]);

 const uniDTOs: (UniversityDTO & { planName?: string | null })[] =
 universities.map((u) => ({
 id: u.id,
 name: u.name,
 slug: u.slug,
 shortName: u.shortName,
 logoURL: u.logoURL,
 address: u.address,
 contactEmail: u.contactEmail,
 contactPhone: u.contactPhone,
 websiteURL: u.websiteURL,
 aboutText: u.aboutText,
 facebookURL: u.facebookURL,
 planId: u.planId,
 planName: u.plan?.name ?? null,
 isActive: u.isActive,
 _count: {
 departments: u._count.departments,
 users: u._count.users,
 },
 }));

 const planDTOs: PlanDTO[] = plans.map((p) => ({
 id: p.id,
 name: p.name,
 slug: p.slug,
 tagline: p.tagline,
 priceMonthly: p.priceMonthly,
 priceYearly: p.priceYearly,
 maxDepartments: p.maxDepartments,
 maxStudents: p.maxStudents,
 maxTeachers: p.maxTeachers,
 features: safeParseFeatures(p.features),
 isActive: p.isActive,
 sortOrder: p.sortOrder,
 }));

 return {
 universities: uniDTOs,
 plans: planDTOs,
 stats: {
 universities: uniDTOs.length,
 departments: deptCount,
 teachers: teacherCount,
 students: studentCount,
 schedules: scheduleCount,
 },
 };
 });
 });
}
