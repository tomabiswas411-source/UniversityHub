import { NextRequest } from "next/server";
import { handle, rateLimit } from "@/lib/api-helpers";
import { requireSession, ApiError } from "@/lib/session";
import { db } from "@/lib/db";
import { askLlm } from "@/lib/ai";
import { bdDaysAgoISO, bdTodayISO } from "@/lib/date-bd";

/**
 * Ask Hub (Phase 6, D71-73) — natural-language analytics over LIVE data.
 *
 * GET  /api/ai/ask   → 6 English question hints computed from real data flags
 * POST /api/ai/ask   → { question } → grounded answer built from a JSON
 *                      "context pack" scoped to the caller:
 *                      dept_admin → own department; super_admin → whole
 *                      platform (+ per-university rollup).
 *
 * Only dept_admin / super_admin may call either method. Every LLM answer is
 * restricted to the JSON context — the model is told to say so when the
 * data cannot answer the question.
 */

const ADMIN_ROLES = new Set(["dept_admin", "super_admin"]);
const MAX_CONTEXT_CHARS = 6000;
const RATE_MAX = 12;
const RATE_WINDOW_MS = 5 * 60 * 1000;

interface AttendanceRow {
  status: string;
  courseId: string;
  courseCode: string;
  studentId: string;
  date: string;
  departmentId?: string;
}

interface CourseAgg {
  code: string;
  total: number;
  present: number;
  late: number;
  absent: number;
  excused: number;
}

/** Require an admin session and return it (Ask Hub is admin-only). */
async function requireAdminSession() {
  const session = await requireSession();
  if (!ADMIN_ROLES.has(session.role)) {
    throw new ApiError(
      403,
      "Ask Hub is only available to department and platform administrators"
    );
  }
  if (session.role === "dept_admin" && !session.departmentId) {
    throw new ApiError(403, "Your account is not linked to a department");
  }
  return session;
}

/** Validate the question body (1–500 chars). */
function parseQuestion(body: unknown): string {
  if (typeof body !== "object" || body === null) {
    throw new ApiError(400, "A question is required");
  }
  const raw = (body as { question?: unknown }).question;
  if (typeof raw !== "string") {
    throw new ApiError(400, "A question is required");
  }
  const question = raw.trim();
  if (question.length < 1 || question.length > 500) {
    throw new ApiError(400, "The question must be between 1 and 500 characters");
  }
  return question;
}

/* ------------------------------------------------------------------ */
/* Attendance aggregation (JS over raw rows, per spec)                 */
/* ------------------------------------------------------------------ */

function aggregateAttendance(
  rows: AttendanceRow[],
  univNameByDept?: Map<string, string>
) {
  const status = { present: 0, absent: 0, late: 0, excused: 0 };
  const byCourse = new Map<string, CourseAgg>();
  const absentByStudent = new Map<string, number>();
  const byUniversity = new Map<
    string,
    { present: number; absent: number; late: number; excused: number }
  >();

  for (const row of rows) {
    const s = row.status as keyof typeof status;
    const known = s === "present" || s === "absent" || s === "late" || s === "excused";
    if (known) status[s] += 1;
    let course = byCourse.get(row.courseId);
    if (!course) {
      course = { code: row.courseCode, total: 0, present: 0, late: 0, absent: 0, excused: 0 };
      byCourse.set(row.courseId, course);
    }
    course.total += 1;
    if (known) course[s] += 1;
    if (s === "absent") {
      absentByStudent.set(row.studentId, (absentByStudent.get(row.studentId) ?? 0) + 1);
    }
    if (univNameByDept && row.departmentId) {
      const univ = univNameByDept.get(row.departmentId);
      if (univ) {
        const bucket =
          byUniversity.get(univ) ?? { present: 0, absent: 0, late: 0, excused: 0 };
        if (known) bucket[s] += 1;
        byUniversity.set(univ, bucket);
      }
    }
  }

  const total = rows.length;
  const pct = (part: number) => (total ? Math.round((part / total) * 100) : 0);

  const perCourse = [...byCourse.values()]
    .filter((c) => c.total >= 5)
    .map((c) => ({
      code: c.code,
      total: c.total,
      ratePct: c.total ? Math.round(((c.present + c.late) / c.total) * 100) : 0,
      absent: c.absent,
    }))
    .sort((a, b) => a.ratePct - b.ratePct)
    .slice(0, 8);

  const topAbsentStudents = [...absentByStudent.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([studentId, absent]) => ({ studentId, absent }));

  const attendance: Record<string, unknown> = {
    total,
    present: status.present,
    absent: status.absent,
    late: status.late,
    excused: status.excused,
    ratePct: pct(status.present + status.late),
    legend: "ratePct=(present+late)/total*100",
    perCourse,
    topAbsentStudents,
  };

  if (univNameByDept) {
    attendance.byUniversity = [...byUniversity.entries()]
      .map(([name, b]) => ({
        name,
        present: b.present,
        absent: b.absent,
        late: b.late,
        excused: b.excused,
      }))
      .sort((a, b) => b.absent - a.absent)
      .slice(0, 20);
  }

  return attendance;
}

/* ------------------------------------------------------------------ */
/* Context pack                                                        */
/* ------------------------------------------------------------------ */

/** Stringify the pack and trim the biggest optional lists if it overflows. */
function packToJson(pack: Record<string, unknown>): string {
  let json = JSON.stringify(pack);
  if (json.length <= MAX_CONTEXT_CHARS) return json;

  const trimmed: Record<string, unknown> = { ...pack };
  if (trimmed.attendanceLast30Days) {
    const attendance = {
      ...(trimmed.attendanceLast30Days as Record<string, unknown>),
    };
    if (Array.isArray(attendance.perCourse)) {
      attendance.perCourse = attendance.perCourse.slice(0, 4);
    }
    if (Array.isArray(attendance.byUniversity)) {
      attendance.byUniversity = attendance.byUniversity.slice(0, 10);
    }
    trimmed.attendanceLast30Days = attendance;
  }
  if (trimmed.results && typeof trimmed.results === "object") {
    const results = { ...(trimmed.results as Record<string, unknown>) };
    if (Array.isArray(results.recentAvgMarksPerCourse)) {
      results.recentAvgMarksPerCourse = results.recentAvgMarksPerCourse.slice(0, 3);
    }
    trimmed.results = results;
  }
  if (Array.isArray(trimmed.universities)) {
    trimmed.universities = trimmed.universities.slice(0, 10);
  }
  json = JSON.stringify(trimmed);
  if (json.length <= MAX_CONTEXT_CHARS) return json;

  // Last resort: drop the bulk arrays, keep the headline numbers.
  delete trimmed.universities;
  if (trimmed.attendanceLast30Days) {
    const slim = { ...(trimmed.attendanceLast30Days as Record<string, unknown>) };
    delete slim.byUniversity;
    delete slim.perCourse;
    trimmed.attendanceLast30Days = slim;
  }
  return JSON.stringify(trimmed);
}

async function buildContextPack(
  role: "dept_admin" | "super_admin",
  departmentId: string | null
) {
  const isSuper = role === "super_admin";
  // dept_admin guaranteed non-null by requireAdminSession; super admin omits
  // the key entirely so the query is platform-wide.
  const deptWhere: { departmentId?: string } = isSuper
    ? {}
    : { departmentId: departmentId ?? "" };
  const since = bdDaysAgoISO(30);

  const [
    students,
    teachers,
    courses,
    programs,
    activeRooms,
    notices,
    attendanceRows,
    scheduleByDay,
    resultsByExam,
    recentResults,
  ] = await Promise.all([
    db.user.count({ where: { ...deptWhere, role: "student" } }),
    db.user.count({ where: { ...deptWhere, role: "teacher" } }),
    db.course.count({ where: deptWhere }),
    db.program.count({ where: deptWhere }),
    db.room.count({ where: { ...deptWhere, isActive: true } }),
    db.notice.count({ where: deptWhere }),
    db.attendance.findMany({
      where: { ...deptWhere, date: { gte: since } },
      select: {
        status: true,
        courseId: true,
        courseCode: true,
        studentId: true,
        date: true,
        ...(isSuper ? { departmentId: true } : {}),
      },
    }),
    db.schedule.groupBy({
      by: ["dayOfWeek"],
      where: { ...deptWhere, isActive: true },
      _count: { _all: true },
    }),
    db.result.groupBy({
      by: ["examType"],
      where: deptWhere,
      _count: { _all: true },
    }),
    db.result.findMany({
      where: deptWhere,
      orderBy: { updatedAt: "desc" },
      take: 20,
      select: {
        courseId: true,
        examType: true,
        marks: true,
        maxMarks: true,
        course: { select: { code: true } },
      },
    }),
  ]);

  // Attendance rows → aggregated stats. Super admin additionally rolls up
  // per university, which needs a departmentId → university name map.
  let univNameByDept: Map<string, string> | undefined;
  if (isSuper) {
    const departments = await db.department.findMany({
      select: { id: true, university: { select: { name: true } } },
    });
    univNameByDept = new Map(
      departments.map((d) => [d.id, d.university?.name ?? "Unknown university"])
    );
  }
  const attendance = aggregateAttendance(
    attendanceRows as AttendanceRow[],
    univNameByDept
  );

  // Recent results → avg marks per course (JS agg over the last 20 rows).
  const byCourse = new Map<string, { code: string; n: number; sum: number; sumMax: number }>();
  for (const r of recentResults) {
    const bucket = byCourse.get(r.courseId) ?? {
      code: r.course.code,
      n: 0,
      sum: 0,
      sumMax: 0,
    };
    bucket.n += 1;
    bucket.sum += r.marks;
    bucket.sumMax += r.maxMarks;
    byCourse.set(r.courseId, bucket);
  }
  const recentAvgMarksPerCourse = [...byCourse.values()]
    .map((b) => ({
      code: b.code,
      results: b.n,
      avgMarks: Math.round((b.sum / b.n) * 10) / 10,
      avgPct: b.sumMax ? Math.round((b.sum / b.sumMax) * 100) : 0,
    }))
    .sort((a, b) => b.results - a.results)
    .slice(0, 5);

  const scheduleActiveByDay: Record<string, number> = {};
  for (const row of scheduleByDay) {
    scheduleActiveByDay[row.dayOfWeek] = row._count._all;
  }
  const byExamType: Record<string, number> = {};
  for (const row of resultsByExam) {
    byExamType[row.examType] = row._count._all;
  }

  const pack: Record<string, unknown> = {
    scope: isSuper
      ? { type: "platform" }
      : { type: "department", departmentId },
    counts: { students, teachers, courses, programs, activeRooms, notices },
    attendanceLast30Days: attendance,
    scheduleActiveByDay,
    results: { byExamType, recentAvgMarksPerCourse },
    dataAsOf: bdTodayISO(),
  };

  if (isSuper) {
    const [universities, totalUniversities, userRollup] = await Promise.all([
      db.university.findMany({
        select: {
          id: true,
          name: true,
          isActive: true,
          plan: { select: { name: true } },
        },
        orderBy: { name: "asc" },
        take: 20,
      }),
      db.university.count(),
      db.user.groupBy({
        by: ["universityId", "role"],
        where: {
          role: { in: ["student", "teacher"] },
          universityId: { not: null },
        },
        _count: { _all: true },
      }),
    ]);
    const countsByUniv = new Map<string, { students: number; teachers: number }>();
    for (const row of userRollup) {
      if (!row.universityId) continue;
      const bucket =
        countsByUniv.get(row.universityId) ?? { students: 0, teachers: 0 };
      if (row.role === "student") bucket.students += row._count._all;
      if (row.role === "teacher") bucket.teachers += row._count._all;
      countsByUniv.set(row.universityId, bucket);
    }
    pack.universities = universities.map((u) => {
      const c = countsByUniv.get(u.id) ?? { students: 0, teachers: 0 };
      return {
        name: u.name,
        plan: u.plan?.name ?? "none",
        isActive: u.isActive,
        students: c.students,
        teachers: c.teachers,
      };
    });
    pack.totalUniversities = totalUniversities;
  }

  return pack;
}

/* ------------------------------------------------------------------ */
/* Handlers                                                            */
/* ------------------------------------------------------------------ */

export async function GET() {
  return handle(async () => {
    const session = await requireAdminSession();
    const isSuper = session.role === "super_admin";
    const deptWhere: { departmentId?: string } = isSuper
      ? {}
      : { departmentId: session.departmentId ?? "" };
    const since = bdDaysAgoISO(30);

    const [hasAttendance, hasResults, hasSchedules, ungraded] = await Promise.all([
      db.attendance.count({
        where: { ...deptWhere, date: { gte: since } },
      }),
      db.result.count({ where: deptWhere }),
      db.schedule.count({ where: { ...deptWhere, isActive: true } }),
      db.assignmentSubmission.count({ where: { ...deptWhere, grade: null } }),
    ]);

    // Two questions are always offered; the rest depend on live data flags.
    const suggestions: string[] = [
      "Which students were absent most in the last 30 days?",
      "Which course has the lowest attendance this month?",
    ];
    if (hasResults > 0) {
      suggestions.push("How are students performing across recent exams?");
    }
    if (hasSchedules > 0) {
      suggestions.push("Which weekday has the heaviest class schedule?");
    }
    if (ungraded > 0) {
      suggestions.push("How many assignment submissions still need grading?");
    }
    if (isSuper) {
      suggestions.push("How many universities are active on each plan?");
    } else {
      suggestions.push("How many students, teachers and courses do we have?");
    }
    while (suggestions.length < 6) {
      suggestions.push("Summarize the state of our data right now");
    }
    return { suggestions: suggestions.slice(0, 6) };
  });
}

export async function POST(req: NextRequest) {
  return handle(async () => {
    const session = await requireAdminSession();
    rateLimit(`ask:${session.userId}`, RATE_MAX, RATE_WINDOW_MS);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      throw new ApiError(400, "Invalid JSON body");
    }
    const question = parseQuestion(body);

    const pack = await buildContextPack(
      session.role as "dept_admin" | "super_admin",
      session.departmentId
    );
    const contextJson = packToJson(pack);

    const answer = await askLlm(
      [
        {
          role: "system",
          content: `You are Ask Hub, the analytics assistant inside UniversityHub. Answer ONLY from the JSON context. If the answer is not in the data, say so. Be concise (max 180 words), use short bullet points, cite concrete numbers. The caller is a ${session.role}.`,
        },
        {
          role: "user",
          content: `Context JSON:\n${contextJson}\n\nQuestion: ${question}`,
        },
      ],
      {
        unavailableMessage:
          "AI service is unavailable right now. Please try again shortly.",
        emptyMessage: "The AI service returned an empty response. Please try again.",
      }
    );

    return { answer, dataDate: bdTodayISO() };
  });
}
