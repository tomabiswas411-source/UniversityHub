import { NextRequest } from "next/server";
import { handle } from "@/lib/api-helpers";
import { db } from "@/lib/db";
import { requireSession, ApiError } from "@/lib/session";
import { assertDepartmentAccess } from "@/lib/auth";
import { gradeDistribution, passRate, resultPct, percentToGrade } from "@/lib/grades";

/**
 * Exam grade-distribution API (Phase 6 D79-80).
 *
 * GET /api/exam/distribution?id=  → grade buckets + summary stats + top-3
 *
 * Access: the exam owner (creator), a teacher of the exam's course, a
 * dept_admin of the exam's department, or a super_admin. Students and
 * unrelated teachers are rejected (mark-level data is sensitive until
 * the dept decides to release it).
 */

const STATS_CAP = 2000; // generous — one exam's marks are batch-sized

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export async function GET(req: NextRequest) {
  return handle(async () => {
    const session = await requireSession();
    if (session.role === "student") {
      throw new ApiError(403, "Students cannot view exam distributions");
    }

    const url = new URL(req.url);
    const id = url.searchParams.get("id");
    if (!id) throw new ApiError(400, "id query param is required");

    const exam = await db.exam.findUnique({
      where: { id },
      include: {
        course: { select: { code: true, name: true, departmentId: true } },
        marks: {
          include: { student: { select: { fullName: true, rollNumber: true } } },
          orderBy: { marks: "desc" },
          take: STATS_CAP,
        },
      },
    });
    if (!exam) throw new ApiError(404, "Exam not found");

    assertDepartmentAccess(session, exam.course.departmentId);
    if (session.role === "teacher") {
      const isOwner = exam.createdBy === session.userId;
      let ownsCourse = isOwner;
      if (!ownsCourse) {
        const own = await db.schedule.findFirst({
          where: { courseId: exam.courseId, teacherId: session.userId, isActive: true },
          select: { id: true },
        });
        ownsCourse = Boolean(own);
      }
      if (!ownsCourse) {
        throw new ApiError(403, "Only the exam owner or a department admin can view distributions");
      }
    }

    const rows = exam.marks;
    const raws = rows.map((m) => ({ marks: m.marks, maxMarks: m.maxMarks, examType: exam.examType }));

    // Grade buckets reuse the shared grades lib — same scale as every
    // analytics card and the student GPA header.
    const buckets = gradeDistribution(raws);
    const pass = passRate(raws);

    const values = rows.map((m) => m.marks);
    const avg = values.length ? round2(values.reduce((a, b) => a + b, 0) / values.length) : null;
    const max = values.length ? Math.max(...values) : null;
    const min = values.length ? Math.min(...values) : null;
    let median: number | null = null;
    if (values.length) {
      const sorted = [...values].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      median =
        sorted.length % 2 === 0 ? round2((sorted[mid - 1] + sorted[mid]) / 2) : round2(sorted[mid]);
    }

    const toStudentRow = (m: (typeof rows)[number]) => ({
      studentId: m.studentId,
      fullName: m.student.fullName,
      rollNumber: m.student.rollNumber,
      marks: m.marks,
      grade: percentToGrade(resultPct({ marks: m.marks, maxMarks: m.maxMarks })).letter,
    });

    // rows come ordered marks desc — top3 = first three, lowest = last three.
    const top3 = rows.slice(0, 3).map(toStudentRow);
    const lowest3 = rows
      .slice(-3)
      .reverse()
      .map(toStudentRow);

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
      totalEntered: rows.length,
      distribution: buckets,
      stats: { avg, max, min, median, passRate: pass },
      top3,
      lowest3,
    };
  });
}
