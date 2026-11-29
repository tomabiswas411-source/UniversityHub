import { NextRequest } from "next/server";
import { handle, rateLimit } from "@/lib/api-helpers";
import { requireSession, ApiError } from "@/lib/session";
import { db } from "@/lib/db";
import { askLlm, extractJsonBlock, stripCodeFences } from "@/lib/ai";

/**
 * AI composer (Phase 6, D74-75) — two modes, dept_admin + teacher only.
 *
 * POST /api/ai/compose
 *   { mode: "notice",   topic, tone, language?, extra? }
 *     → LLM drafts a university/class notice → STRICT JSON {title, body}.
 *       dept_admin drafts department notices; teacher drafts class notices.
 *   { mode: "workload", tone }
 *     → caller's REAL workload numbers are computed first and fed to the
 *       LLM, which returns a short plain-text insight.
 *       teacher → own weekly load; dept_admin → per-teacher load balance.
 *
 * Returns { title?, body?, text?, mode }. Rate limited to 15 calls / 5 min.
 */

const RATE_MAX = 15;
const RATE_WINDOW_MS = 5 * 60 * 1000;

type Tone = "formal" | "friendly" | "urgent";
type Language = "en" | "bn";
type Mode = "notice" | "workload";

const TONES: Tone[] = ["formal", "friendly", "urgent"];
const LANGUAGES: Language[] = ["en", "bn"];

const TONE_TEXT: Record<Tone, string> = {
  formal: "formal and professional",
  friendly: "warm and encouraging",
  urgent: "urgent and action-driven",
};

function parseBody(raw: unknown): {
  mode: Mode;
  topic: string;
  tone: Tone;
  language: Language;
  extra: string;
} {
  if (typeof raw !== "object" || raw === null) {
    throw new ApiError(400, "Invalid request body");
  }
  const body = raw as Record<string, unknown>;

  const mode = body.mode;
  if (mode !== "notice" && mode !== "workload") {
    throw new ApiError(400, "mode must be 'notice' or 'workload'");
  }
  const toneRaw = body.tone ?? "formal";
  if (typeof toneRaw !== "string" || !TONES.includes(toneRaw as Tone)) {
    throw new ApiError(400, "tone must be formal, friendly or urgent");
  }
  const languageRaw = body.language ?? "en";
  if (
    typeof languageRaw !== "string" ||
    !LANGUAGES.includes(languageRaw as Language)
  ) {
    throw new ApiError(400, "language must be 'en' or 'bn'");
  }
  const topicRaw = body.topic ?? "";
  if (typeof topicRaw !== "string") {
    throw new ApiError(400, "topic must be a string");
  }
  const extraRaw = body.extra ?? "";
  if (typeof extraRaw !== "string") {
    throw new ApiError(400, "extra must be a string");
  }

  const topic = topicRaw.trim().slice(0, 300);
  if (mode === "notice" && topic.length < 1) {
    throw new ApiError(400, "A topic is required to draft a notice");
  }
  return {
    mode,
    topic,
    tone: toneRaw as Tone,
    language: languageRaw as Language,
    extra: extraRaw.trim().slice(0, 500),
  };
}

/* ------------------------------------------------------------------ */
/* Notice mode                                                         */
/* ------------------------------------------------------------------ */

async function composeNotice(
  topic: string,
  tone: Tone,
  language: Language,
  extra: string
): Promise<{ title: string; body: string }> {
  const langText = language === "bn" ? "Bengali (বাংলা)" : "English";
  const content = await askLlm(
    [
      {
        role: "system",
        content:
          'You draft university notices for UniversityHub. Output STRICT JSON {"title":"...","body":"..."} and nothing else — no markdown fences, no commentary. The title is at most 12 words. The body is at most 120 words, plain text, ready to publish.',
      },
      {
        role: "user",
        content: [
          `Topic: ${topic}`,
          `Tone: ${TONE_TEXT[tone]}`,
          `Language: ${langText}`,
          extra ? `Extra context to incorporate: ${extra}` : "",
          "Return only the JSON object.",
        ]
          .filter(Boolean)
          .join("\n"),
      },
    ],
    {
      unavailableMessage:
        "AI service is unavailable right now. Please try again shortly.",
    }
  );

  const parsed = extractJsonBlock(content);
  const title = typeof parsed?.title === "string" ? parsed.title.trim() : "";
  const bodyText = typeof parsed?.body === "string" ? parsed.body.trim() : "";
  if (!title || !bodyText) {
    throw new ApiError(
      502,
      "The AI returned an unreadable draft. Please try again."
    );
  }
  return { title, body: bodyText };
}

/* ------------------------------------------------------------------ */
/* Workload mode                                                       */
/* ------------------------------------------------------------------ */

async function teacherWorkloadInsight(teacherId: string): Promise<string> {
  const [weeklyClasses, byDayRows, courseRows, toGrade, totalSubmissions] =
    await Promise.all([
      db.schedule.count({ where: { teacherId, isActive: true } }),
      db.schedule.groupBy({
        by: ["dayOfWeek"],
        where: { teacherId, isActive: true },
        _count: { _all: true },
      }),
      db.schedule.groupBy({
        by: ["courseId"],
        where: { teacherId, isActive: true },
      }),
      db.assignmentSubmission.count({
        where: { assignment: { teacherId }, grade: null },
      }),
      db.assignmentSubmission.count({
        where: { assignment: { teacherId } },
      }),
    ]);

  const classesByDay: Record<string, number> = {};
  for (const row of byDayRows) {
    classesByDay[row.dayOfWeek] = row._count._all;
  }
  const ungradedPct = totalSubmissions
    ? Math.round((toGrade / totalSubmissions) * 100)
    : 0;

  const data = JSON.stringify({
    weeklyClasses,
    classesByDay,
    distinctCourses: courseRows.length,
    assignmentSubmissionsToGrade: toGrade,
    totalSubmissionsReceived: totalSubmissions,
    ungradedPct,
  });

  return stripCodeFences(
    await askLlm(
      [
        {
          role: "system",
          content:
            "You are a workload insights assistant inside UniversityHub. Using ONLY the JSON data provided, write 3-4 sentences of practical, encouraging insight about this teacher's weekly workload and grading queue. Plain text only — no markdown, no bullet points, no JSON. Cite the concrete numbers.",
        },
        { role: "user", content: `Data JSON:\n${data}` },
      ],
      {
        unavailableMessage:
          "AI service is unavailable right now. Please try again shortly.",
      }
    )
  );
}

async function deptWorkloadInsight(
  departmentId: string | null
): Promise<string> {
  const dept = departmentId
    ? await db.department.findUnique({
        where: { id: departmentId },
        select: { name: true },
      })
    : null;

  const [grouped, activeTeachers] = await Promise.all([
    db.schedule.groupBy({
      by: ["teacherId", "teacherName"],
      where: { departmentId: departmentId ?? undefined, isActive: true },
      _count: { _all: true },
    }),
    departmentId
      ? db.user.count({ where: { departmentId, role: "teacher" } })
      : 0,
  ]);

  const topLoaded = grouped
    .map((g) => ({ name: g.teacherName, weeklyClasses: g._count._all }))
    .sort((a, b) => b.weeklyClasses - a.weeklyClasses)
    .slice(0, 12);
  const totalActiveClasses = grouped.reduce((sum, g) => sum + g._count._all, 0);

  const data = JSON.stringify({
    department: dept?.name ?? "your department",
    activeTeachers,
    totalActiveClasses,
    perTeacherWeeklyClasses: topLoaded,
  });

  return stripCodeFences(
    await askLlm(
      [
        {
          role: "system",
          content:
            "You are a workload insights assistant inside UniversityHub. Using ONLY the JSON data provided, write 3-4 sentences about how balanced the weekly teaching load is across this department. Mention the busiest and lightest teachers by name (only from the list given) and suggest one concrete rebalancing action. Plain text only — no markdown, no bullet points, no JSON. Cite the concrete numbers.",
        },
        { role: "user", content: `Data JSON:\n${data}` },
      ],
      {
        unavailableMessage:
          "AI service is unavailable right now. Please try again shortly.",
      }
    )
  );
}

/* ------------------------------------------------------------------ */
/* Handler                                                             */
/* ------------------------------------------------------------------ */

export async function POST(req: NextRequest) {
  return handle(async () => {
    const session = await requireSession();
    if (session.role !== "dept_admin" && session.role !== "teacher") {
      throw new ApiError(
        403,
        "The AI composer is only available to teachers and department admins"
      );
    }
    rateLimit(`compose:${session.userId}`, RATE_MAX, RATE_WINDOW_MS);

    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      throw new ApiError(400, "Invalid JSON body");
    }
    const { mode, topic, tone, language, extra } = parseBody(raw);

    if (mode === "notice") {
      const { title, body } = await composeNotice(topic, tone, language, extra);
      return { title, body, mode };
    }

    const text =
      session.role === "teacher"
        ? await teacherWorkloadInsight(session.userId)
        : await deptWorkloadInsight(session.departmentId);
    if (!text.trim()) {
      throw new ApiError(
        502,
        "The AI service returned an empty response. Please try again."
      );
    }
    return { text, mode };
  });
}
