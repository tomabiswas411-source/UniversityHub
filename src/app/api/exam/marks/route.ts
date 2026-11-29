import { NextRequest } from "next/server";
import { handle, mutationRateLimit } from "@/lib/api-helpers";
import { db } from "@/lib/db";
import { requireSession, ApiError } from "@/lib/session";
import { assertDepartmentAccess } from "@/lib/auth";
import { percentToGrade, resultPct } from "@/lib/grades";
import { logAdminAction } from "@/lib/audit";

/**
 * Exam marks-entry API (Phase 6 D79-80).
 *
 * GET /api/exam/marks?examId=    → exam + roster + existing marks sheet
 * POST /api/exam/marks           → bulk upsert marks (one transaction)
 *
 * The roster mirrors the teacher results tab exactly: every ACTIVE
 * student of the course's batch (program + semester) in the same
 * department — merged with any saved ExamMark rows.
 */

const SHEET_CAP = 500; // hard cap on rows per save (rosters are batch-sized)

/** Trim + hard length cap for free-text fields. */
function cleanStr(v: unknown, max: number): string {
  return String(v).trim().slice(0, max);
}

/**
 * Shared exam-load + access guard. Teacher must teach the exam's course
 * (Schedule linkage); dept_admin must be in the exam's department;
 * super_admin passes; students are always rejected.
 */
async function loadExamForWrite(session: Awaited<ReturnType<typeof requireSession>>, examId: string) {
  if (session.role === "student") {
    throw new ApiError(403, "Students cannot access exam marks entry");
  }
  const exam = await db.exam.findUnique({
    where: { id: examId },
    include: {
      course: { select: { code: true, name: true, departmentId: true, programId: true, semester: true } },
    },
  });
  if (!exam) throw new ApiError(404, "Exam not found");

  assertDepartmentAccess(session, exam.course.departmentId);
  if (session.role === "teacher") {
    const own = await db.schedule.findFirst({
      where: { courseId: exam.courseId, teacherId: session.userId, isActive: true },
      select: { id: true },
    });
    if (!own) throw new ApiError(403, "You can only manage exams for courses you teach");
  }
  return exam;
}

/* ------------------------------------------------------------------ */
/* GET — marks sheet (exam + roster + existing marks)                  */
/* ------------------------------------------------------------------ */
export async function GET(req: NextRequest) {
  return handle(async () => {
    const session = await requireSession();
    const url = new URL(req.url);
    const examId = url.searchParams.get("examId");
    if (!examId) throw new ApiError(400, "examId query param is required");

    const exam = await loadExamForWrite(session, examId);

    const [marks, roster] = await Promise.all([
      db.examMark.findMany({
        where: { examId },
        include: { student: { select: { fullName: true, rollNumber: true } } },
      }),
      // Same roster source the teacher results tab uses: ACTIVE students
      // of the course's program+semester batch in the same department.
      db.user.findMany({
        where: {
          departmentId: exam.course.departmentId,
          role: "student",
          isActive: true,
          programId: exam.course.programId,
          semester: exam.course.semester,
        },
        select: { id: true, fullName: true, rollNumber: true },
        orderBy: { rollNumber: "asc" },
        take: SHEET_CAP,
      }),
    ]);

    const marksByStudent = new Map(
      marks.map((m) => [
        m.studentId,
        { marks: m.marks, grade: m.grade, remarks: m.remarks },
      ])
    );

    // Roster is the spine — students with saved marks but no longer on the
    // active roster (deactivated/transferred) still surface so nothing
    // silently disappears from the sheet.
    const rows = [
      ...roster.map((st) => {
        const m = marksByStudent.get(st.id);
        return {
          studentId: st.id,
          fullName: st.fullName,
          rollNumber: st.rollNumber,
          marks: m?.marks ?? null,
          grade: m?.grade ?? null,
          remarks: m?.remarks ?? null,
        };
      }),
      ...marks
        .filter((m) => !roster.some((st) => st.id === m.studentId))
        .map((m) => ({
          studentId: m.studentId,
          fullName: m.student.fullName,
          rollNumber: m.student.rollNumber,
          marks: m.marks,
          grade: m.grade,
          remarks: m.remarks,
        })),
    ];

    return {
      exam: {
        id: exam.id,
        title: exam.title,
        examType: exam.examType,
        examDate: exam.examDate,
        maxMarks: exam.maxMarks,
        status: exam.status,
        courseCode: exam.course.code,
        courseName: exam.course.name,
      },
      rows,
      savedCount: marks.length,
    };
  });
}

/* ------------------------------------------------------------------ */
/* POST — bulk save marks (single transaction)                         */
/* ------------------------------------------------------------------ */
export async function POST(req: NextRequest) {
  return handle(async () => {
    const session = await requireSession();
    // Phase 7 D85-87: write-flood guard — 30 bulk saves / 5 min per client IP.
    mutationRateLimit(req, "exam-marks", 30);
    const body = (await req.json().catch(() => null)) as {
      examId?: unknown;
      entries?: unknown;
    } | null;
    if (!body) throw new ApiError(400, "Invalid request body");

    const examId = typeof body.examId === "string" ? body.examId.trim() : "";
    if (!examId) throw new ApiError(400, "examId is required");

    const entriesRaw = Array.isArray(body.entries) ? body.entries : null;
    if (!entriesRaw || entriesRaw.length === 0) {
      throw new ApiError(400, "Enter marks for at least one student");
    }
    if (entriesRaw.length > SHEET_CAP) {
      throw new ApiError(400, "Too many entries in one save");
    }

    const exam = await loadExamForWrite(session, examId);

    if (exam.status === "published") {
      throw new ApiError(409, "This exam is already published — marks can no longer be edited");
    }

    // Validate every entry BEFORE writing anything — one bad row rejects
    // the whole save with the offending students listed, so a teacher
    // never discovers a typo by half the sheet failing.
    const offending: string[] = [];
    const parsed: { studentId: string; marks: number; remarks: string | null }[] = [];
    for (const raw of entriesRaw) {
      const e = raw as { studentId?: unknown; marks?: unknown; remarks?: unknown };
      const studentId = typeof e.studentId === "string" ? e.studentId.trim() : "";
      const marks = Number(e.marks);
      if (!studentId) {
        offending.push("(missing student)");
        continue;
      }
      if (!Number.isFinite(marks) || marks < 0 || marks > exam.maxMarks) {
        offending.push(`student ${studentId}: ${Number.isFinite(marks) ? marks : "not a number"}`);
        continue;
      }
      parsed.push({
        studentId,
        marks: Math.round(marks * 100) / 100,
        remarks:
          e.remarks === undefined || e.remarks === null || e.remarks === ""
            ? null
            : cleanStr(e.remarks, 500),
      });
    }
    if (offending.length > 0) {
      throw new ApiError(
        400,
        `Invalid marks (must be between 0 and ${exam.maxMarks}): ${offending.slice(0, 5).join("; ")}${offending.length > 5 ? ` and ${offending.length - 5} more` : ""}`
      );
    }
    // Duplicate student rows in one payload would upsert twice — dedupe
    // keeping the LAST value the teacher typed.
    const byStudent = new Map<string, { marks: number; remarks: string | null }>();
    for (const p of parsed) {
      byStudent.set(p.studentId, { marks: p.marks, remarks: p.remarks });
    }

    // Grade letters are computed server-side from marks/maxMarks on the
    // UGC scale (marks are the fact, the letter is their shadow).
    const ops = [...byStudent.entries()].map(([studentId, v]) => {
      const grade = percentToGrade(resultPct({ marks: v.marks, maxMarks: exam.maxMarks })).letter;
      return db.examMark.upsert({
        where: { examId_studentId: { examId, studentId } },
        create: {
          examId,
          studentId,
          marks: v.marks,
          maxMarks: exam.maxMarks,
          grade,
          remarks: v.remarks,
          enteredBy: session.userId,
        },
        update: {
          marks: v.marks,
          maxMarks: exam.maxMarks,
          grade,
          remarks: v.remarks,
          enteredBy: session.userId,
        },
      });
    });

    // ONE transaction: every upsert AND the status flip land together.
    await db.$transaction([
      ...ops,
      db.exam.update({ where: { id: exam.id }, data: { status: "marks_entered" } }),
    ]);

    await logAdminAction({
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      universityId: session.universityId,
      departmentId: session.departmentId,
      action: "update",
      entity: "exam_marks",
      entityId: exam.id,
      entityLabel: `${exam.course.code} — ${exam.title}`,
      detail: `Marks entered for ${byStudent.size} students`,
    });

    return { saved: byStudent.size, exam: { status: "marks_entered" } };
  });
}
