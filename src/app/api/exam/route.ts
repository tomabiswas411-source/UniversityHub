import { NextRequest } from "next/server";
import { handle, mutationRateLimit } from "@/lib/api-helpers";
import { db } from "@/lib/db";
import { requireSession, ApiError, type SessionPayload } from "@/lib/session";
import { assertDepartmentAccess } from "@/lib/auth";
import { percentToGrade, resultPct } from "@/lib/grades";
import { logAdminAction, auditActor } from "@/lib/audit";

/**
 * Exam scheduling & lifecycle API (Phase 6 D79-80).
 *
 * GET    /api/exam?courseId=|departmentId=   → list exams (role-scoped)
 * POST   /api/exam                            → schedule an exam (teacher/dept_admin)
 * PATCH  /api/exam?id=                        → edit scheduled exam OR action:"publish"
 * DELETE /api/exam?id=                        → delete a scheduled exam only
 *
 * Publishing an exam writes Result rows (the student-visible record) from
 * its ExamMark rows in ONE transaction — marks are the fact, the letter is
 * always computed server-side on the UGC scale via @/lib/grades.
 */

const VALID_EXAM_TYPES = new Set(["ct1", "ct2", "midterm", "final", "assignment"]);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Hard caps — mirrors the take:100 convention across the codebase. */
const LIST_CAP = 100;

/** Trim + hard length cap for free-text fields. */
function cleanStr(v: unknown, max: number): string {
  return String(v).trim().slice(0, max);
}

/** Number coercion with a friendly 400 instead of an opaque Prisma 500. */
function cleanNum(v: unknown, name: string): number {
  const n = Number(v);
  if (!Number.isFinite(n)) throw new ApiError(400, `${name} must be a number`);
  return n;
}

/**
 * Course-teaching guard for teachers: a teacher may only act on courses
 * they actually teach (Schedule linkage) — same ownership check the
 * teacher results flow enforces. dept_admin/super_admin pass through
 * after the department check.
 */
async function assertCourseAccess(
  session: SessionPayload,
  courseId: string
): Promise<{ id: string; departmentId: string; programId: string; semester: number; code: string; name: string }> {
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, departmentId: true, programId: true, semester: true, code: true, name: true },
  });
  if (!course) throw new ApiError(404, "Course not found");
  assertDepartmentAccess(session, course.departmentId);
  if (session.role === "teacher") {
    const own = await db.schedule.findFirst({
      where: { courseId, teacherId: session.userId, isActive: true },
      select: { id: true },
    });
    if (!own) throw new ApiError(403, "You can only manage exams for courses you teach");
  }
  return course;
}

/**
 * Exam-scoped permission check used by PATCH: the creator, any teacher
 * of the exam's course, a dept_admin of the exam's department, or a
 * super_admin. Students and foreign teachers are rejected.
 */
async function assertExamAccess(
  session: SessionPayload,
  exam: { departmentId: string; courseId: string; createdBy: string | null }
): Promise<void> {
  if (session.role === "super_admin") return;
  if (session.role === "dept_admin") {
    if (session.departmentId !== exam.departmentId) {
      throw new ApiError(403, "Access denied for this department");
    }
    return;
  }
  if (session.role !== "teacher") throw new ApiError(403, "Access denied");
  // Creator always allowed
  if (exam.createdBy && exam.createdBy === session.userId) return;
  // Other teachers of the same course may also act (co-teaching)
  const own = await db.schedule.findFirst({
    where: { courseId: exam.courseId, teacherId: session.userId, isActive: true },
    select: { id: true },
  });
  if (!own) throw new ApiError(403, "You can only manage exams for courses you teach");
}

/* ------------------------------------------------------------------ */
/* GET — list exams                                                    */
/* ------------------------------------------------------------------ */
export async function GET(req: NextRequest) {
  return handle(async () => {
    const session = await requireSession();
    if (session.role === "student") {
      throw new ApiError(403, "Students cannot view the exam management area");
    }

    const url = new URL(req.url);
    const courseId = url.searchParams.get("courseId");
    const departmentIdParam = url.searchParams.get("departmentId");

    const where: Record<string, unknown> = {};

    if (courseId) {
      // Single-course scope — still role-checked so a teacher cannot
      // enumerate another teacher's course exams.
      const course = await db.course.findUnique({
        where: { id: courseId },
        select: { id: true, departmentId: true },
      });
      if (!course) throw new ApiError(404, "Course not found");
      assertDepartmentAccess(session, course.departmentId);
      where.courseId = courseId;
      if (session.role === "teacher") {
        where.course = { schedules: { some: { teacherId: session.userId } } };
      }
    } else if (session.role === "teacher") {
      // Teacher scope: ONLY exams of courses they teach (Schedule linkage,
      // same source the results tab uses). A passed departmentId (their own
      // or otherwise) can never widen a teacher's view beyond their courses.
      where.departmentId = session.departmentId ?? "__none__";
      where.course = { schedules: { some: { teacherId: session.userId } } };
    } else {
      // dept_admin / super_admin — department scoped.
      const departmentId = departmentIdParam ?? session.departmentId;
      if (!departmentId) throw new ApiError(400, "departmentId is required");
      assertDepartmentAccess(session, departmentId);
      where.departmentId = departmentId;
    }

    const exams = await db.exam.findMany({
      where,
      include: {
        course: { select: { code: true, name: true, programId: true, semester: true } },
        _count: { select: { marks: true } },
      },
      orderBy: { examDate: "desc" },
      take: LIST_CAP,
    });

    // Enrolled count per course batch (marks-entered vs enrolled coverage
    // in the review UI). One grouped aggregate instead of a per-exam count
    // — COST GUARD.
    const pairs = [...new Set(exams.map((e) => `${e.course.programId}|${e.course.semester}`))];
    const enrolledMap = new Map<string, number>();
    if (pairs.length) {
      const counts = await db.user.groupBy({
        by: ["programId", "semester"],
        where: {
          role: "student",
          isActive: true,
          OR: pairs.map((p) => {
            const [programId, semester] = p.split("|");
            return { programId, semester: Number(semester) };
          }),
        },
        _count: { id: true },
      });
      for (const c of counts) {
        enrolledMap.set(`${c.programId}|${c.semester}`, c._count.id);
      }
    }

    return {
      exams: exams.map((e) => ({
        id: e.id,
        departmentId: e.departmentId,
        courseId: e.courseId,
        title: e.title,
        examType: e.examType,
        examDate: e.examDate,
        startTime: e.startTime,
        durationMin: e.durationMin,
        room: e.room,
        maxMarks: e.maxMarks,
        status: e.status,
        createdBy: e.createdBy,
        courseCode: e.course.code,
        courseName: e.course.name,
        marksEntered: e._count.marks,
        enrolledCount: enrolledMap.get(`${e.course.programId}|${e.course.semester}`) ?? null,
      })),
    };
  });
}

/* ------------------------------------------------------------------ */
/* POST — schedule an exam                                             */
/* ------------------------------------------------------------------ */
export async function POST(req: NextRequest) {
  return handle(async () => {
    const session = await requireSession();
    if (session.role !== "teacher" && session.role !== "dept_admin" && session.role !== "super_admin") {
      throw new ApiError(403, "Only teachers and department admins can schedule exams");
    }
    // Phase 7 D85-87: write-flood guard — 40 mutations / 5 min per client IP.
    mutationRateLimit(req, "exam", 40);

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) throw new ApiError(400, "Invalid request body");

    const courseId = typeof body.courseId === "string" ? body.courseId.trim() : "";
    const title = typeof body.title === "string" ? cleanStr(body.title, 150) : "";
    const examType = typeof body.examType === "string" ? body.examType.trim() : "";
    const examDate = typeof body.examDate === "string" ? body.examDate.trim() : "";

    if (!courseId) throw new ApiError(400, "Course is required");
    if (!title) throw new ApiError(400, "Exam title is required");
    if (!VALID_EXAM_TYPES.has(examType)) {
      throw new ApiError(400, "Exam type must be ct1, ct2, midterm, final or assignment");
    }
    if (!DATE_RE.test(examDate)) {
      throw new ApiError(400, "Exam date must be a valid date (YYYY-MM-DD)");
    }

    // Optional fields — validated only when provided (past & future dates
    // both allowed; startTime must look like "HH:MM").
    const startTimeRaw =
      body.startTime === undefined || body.startTime === null || body.startTime === ""
        ? null
        : String(body.startTime).trim();
    if (startTimeRaw && !TIME_RE.test(startTimeRaw)) {
      throw new ApiError(400, "Start time must be a valid time (HH:MM)");
    }
    let durationMin: number | null = null;
    if (body.durationMin !== undefined && body.durationMin !== null && body.durationMin !== "") {
      const d = cleanNum(body.durationMin, "Duration");
      if (!Number.isInteger(d) || d < 5 || d > 600) {
        throw new ApiError(400, "Duration must be between 5 and 600 minutes");
      }
      durationMin = d;
    }
    const room =
      body.room === undefined || body.room === null || body.room === "" ? null : cleanStr(body.room, 80);
    let maxMarks = 100;
    if (body.maxMarks !== undefined && body.maxMarks !== null && body.maxMarks !== "") {
      const m = cleanNum(body.maxMarks, "Max marks");
      if (!Number.isInteger(m) || m < 1 || m > 200) {
        throw new ApiError(400, "Max marks must be a whole number between 1 and 200");
      }
      maxMarks = m;
    }

    const course = await assertCourseAccess(session, courseId);

    const exam = await db.exam.create({
      data: {
        departmentId: course.departmentId,
        courseId,
        title,
        examType,
        examDate,
        startTime: startTimeRaw,
        durationMin,
        room,
        maxMarks,
        status: "scheduled",
        createdBy: session.userId,
      },
      include: { course: { select: { code: true, name: true } } },
    });

    await logAdminAction({
      ...auditActor(session),
      action: "create",
      entity: "exam",
      entityId: exam.id,
      entityLabel: `${course.code} — ${title}`,
      detail: `${examType} scheduled for ${examDate}${room ? ` in ${room}` : ""}`,
    });

    return { exam };
  });
}

/* ------------------------------------------------------------------ */
/* PATCH — edit a scheduled exam OR publish (marks_entered → published)*/
/* ------------------------------------------------------------------ */
export async function PATCH(req: NextRequest) {
  return handle(async () => {
    const session = await requireSession();
    // Phase 7 D85-87: write-flood guard — 40 mutations / 5 min per client IP.
    mutationRateLimit(req, "exam", 40);
    const url = new URL(req.url);
    const id = url.searchParams.get("id");
    if (!id) throw new ApiError(400, "id query param is required");

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = typeof body.action === "string" ? body.action : "";

    const exam = await db.exam.findUnique({
      where: { id },
      include: { course: { select: { code: true, name: true } } },
    });
    if (!exam) throw new ApiError(404, "Exam not found");

    /* ---------------- publish flow ---------------- */
    if (action === "publish") {
      await assertExamAccess(session, exam);
      if (exam.status !== "marks_entered") {
        throw new ApiError(
          409,
          exam.status === "published"
            ? "This exam is already published"
            : "Enter marks before publishing — publish requires marks_entered status"
        );
      }

      const marks = await db.examMark.findMany({ where: { examId: exam.id } });
      if (marks.length === 0) {
        throw new ApiError(409, "No marks entered for this exam yet");
      }

      // ONE transaction: every Result row + the status flip land together,
      // so a mid-failure can never leave half-published results behind.
      const resultOps = marks.map((m) => {
        const grade = percentToGrade(resultPct({ marks: m.marks, maxMarks: m.maxMarks })).letter;
        return db.result.upsert({
          where: {
            courseId_studentId_examType: {
              courseId: exam.courseId,
              studentId: m.studentId,
              examType: exam.examType,
            },
          },
          create: {
            departmentId: exam.departmentId,
            courseId: exam.courseId,
            studentId: m.studentId,
            enteredBy: exam.createdBy ?? session.userId,
            examType: exam.examType,
            marks: m.marks,
            maxMarks: m.maxMarks,
            grade,
            remarks: m.remarks ?? null,
          },
          update: {
            marks: m.marks,
            maxMarks: m.maxMarks,
            grade,
            remarks: m.remarks ?? null,
          },
        });
      });
      await db.$transaction([
        ...resultOps,
        db.exam.update({ where: { id: exam.id }, data: { status: "published" } }),
      ]);

      await logAdminAction({
        ...auditActor(session),
        action: "update",
        entity: "exam",
        entityId: exam.id,
        entityLabel: `${exam.course.code} — ${exam.title}`,
        detail: `Exam published: ${marks.length} results written`,
      });

      return { published: true, resultsWritten: marks.length };
    }

    /* ---------------- edit flow (scheduled only) ---------------- */
    await assertExamAccess(session, exam);
    if (exam.status !== "scheduled") {
      throw new ApiError(
        409,
        "Only scheduled exams can be edited — this exam already has marks or is published"
      );
    }

    const data: Record<string, unknown> = {};
    if (body.title !== undefined) {
      const t = cleanStr(body.title, 150);
      if (!t) throw new ApiError(400, "Exam title cannot be empty");
      data.title = t;
    }
    if (body.examDate !== undefined) {
      const d = String(body.examDate).trim();
      if (!DATE_RE.test(d)) throw new ApiError(400, "Exam date must be a valid date (YYYY-MM-DD)");
      data.examDate = d;
    }
    if (body.startTime !== undefined) {
      const s = body.startTime === null || body.startTime === "" ? null : String(body.startTime).trim();
      if (s && !TIME_RE.test(s)) throw new ApiError(400, "Start time must be a valid time (HH:MM)");
      data.startTime = s;
    }
    if (body.durationMin !== undefined) {
      if (body.durationMin === null || body.durationMin === "") {
        data.durationMin = null;
      } else {
        const d = cleanNum(body.durationMin, "Duration");
        if (!Number.isInteger(d) || d < 5 || d > 600) {
          throw new ApiError(400, "Duration must be between 5 and 600 minutes");
        }
        data.durationMin = d;
      }
    }
    if (body.room !== undefined) {
      data.room = body.room === null || body.room === "" ? null : cleanStr(body.room, 80);
    }
    if (body.maxMarks !== undefined) {
      const m = cleanNum(body.maxMarks, "Max marks");
      if (!Number.isInteger(m) || m < 1 || m > 200) {
        throw new ApiError(400, "Max marks must be a whole number between 1 and 200");
      }
      data.maxMarks = m;
    }
    if (Object.keys(data).length === 0) throw new ApiError(400, "Nothing to update");

    const updated = await db.exam.update({
      where: { id: exam.id },
      data,
      include: { course: { select: { code: true, name: true } } },
    });

    await logAdminAction({
      ...auditActor(session),
      action: "update",
      entity: "exam",
      entityId: exam.id,
      entityLabel: `${exam.course.code} — ${exam.title}`,
      detail: `Exam details updated (${Object.keys(data).join(", ")})`,
    });

    return { exam: updated };
  });
}

/* ------------------------------------------------------------------ */
/* DELETE — scheduled exams only                                       */
/* ------------------------------------------------------------------ */
export async function DELETE(req: NextRequest) {
  return handle(async () => {
    const session = await requireSession();
    // Phase 7 D85-87: write-flood guard — 40 mutations / 5 min per client IP.
    mutationRateLimit(req, "exam", 40);
    const url = new URL(req.url);
    const id = url.searchParams.get("id");
    if (!id) throw new ApiError(400, "id query param is required");

    const exam = await db.exam.findUnique({
      where: { id },
      include: { course: { select: { code: true } } },
    });
    if (!exam) throw new ApiError(404, "Exam not found");

    // Delete permission: the creator, any dept_admin of the same
    // department, or a super_admin.
    const isCreator = exam.createdBy === session.userId;
    const isDeptAdmin =
      session.role === "dept_admin" && session.departmentId === exam.departmentId;
    const isSuper = session.role === "super_admin";
    if (!isCreator && !isDeptAdmin && !isSuper) {
      throw new ApiError(403, "Only the exam creator or a department admin can delete exams");
    }

    if (exam.status !== "scheduled") {
      throw new ApiError(409, "published/mark-entered exams cannot be deleted — void it instead");
    }

    await db.exam.delete({ where: { id: exam.id } });

    await logAdminAction({
      ...auditActor(session),
      action: "delete",
      entity: "exam",
      entityId: exam.id,
      entityLabel: `${exam.course.code} — ${exam.title}`,
      detail: `Scheduled exam deleted (${exam.examType}, ${exam.examDate})`,
    });

    return { deleted: true };
  });
}
