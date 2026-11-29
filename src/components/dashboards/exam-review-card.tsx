"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  ChartNoAxesColumn,
  Inbox,
  Loader2,
  Send,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { apiGet, apiPatch } from "@/lib/api-client";
import { daysUntilDate } from "@/lib/date-bd";
import { cn } from "@/lib/utils";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ExamTypeBadge, SectionCard } from "@/components/dashboards/dashboard-shared";

/* ============================================================
   ExamReviewCard — dept-admin exam review surface (READ-ONLY
   component, Phase 6 D79-80). Lists ALL department exams grouped
   into Pending review / Published / Scheduled, with quick publish
   and distribution peek. Self-contained on purpose: the small
   distribution dialog + fetch helper are deliberately duplicated
   from exam-manager-card (no new shared files allowed).
============================================================ */

export interface ExamReviewCardProps {
  departmentId: string;
}

interface ExamRow {
  id: string;
  departmentId: string;
  courseId: string;
  title: string;
  examType: string;
  examDate: string;
  startTime: string | null;
  durationMin: number | null;
  room: string | null;
  maxMarks: number;
  status: string;
  createdBy: string | null;
  courseCode: string;
  courseName: string;
  marksEntered: number;
  enrolledCount: number | null;
}

interface DistributionData {
  exam: {
    id: string;
    title: string;
    examType: string;
    examDate: string;
    maxMarks: number;
    status: string;
    courseCode: string;
    courseName: string;
  };
  totalEntered: number;
  distribution: { letter: string; count: number }[];
  stats: { avg: number | null; max: number | null; min: number | null; median: number | null; passRate: number };
  top3: { studentId: string; fullName: string; rollNumber: string | null; marks: number; grade: string }[];
  lowest3: { studentId: string; fullName: string; rollNumber: string | null; marks: number; grade: string }[];
}

const PUBLISHED_PEEK = 10;

function bucketBarClass(letter: string): string {
  if (letter === "A+" || letter === "A" || letter === "A-") return "bg-[#2D4F35]";
  if (letter === "B+" || letter === "B" || letter === "B-") return "bg-[#4A7C58]";
  if (letter === "C+" || letter === "C") return "bg-amber-400";
  if (letter === "D") return "bg-amber-500";
  return "bg-rose-500";
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : "Something went wrong. Please try again.";
}

function InlineAlert({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300"
    >
      <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>{message}</span>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  if (status === "published") {
    return (
      <span className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
        Published
      </span>
    );
  }
  if (status === "marks_entered") {
    return (
      <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
        Marks entered
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
      Scheduled
    </span>
  );
}

function dateChip(iso: string) {
  const diff = daysUntilDate(iso);
  let label: string;
  if (diff === 0) label = "Today";
  else if (diff === 1) label = "Tomorrow";
  else if (diff > 1) label = `In ${diff} days`;
  else if (diff === -1) label = "Yesterday";
  else label = `${-diff} days ago`;
  return (
    <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
      {label}
    </span>
  );
}

/** One compact exam row shared by all three groups. */
function ExamRowLine({
  exam,
  action,
}: {
  exam: ExamRow;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="truncate text-sm font-semibold">{exam.title}</p>
          <ExamTypeBadge examType={exam.examType} />
          <StatusBadge status={exam.status} />
        </div>
        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
          {exam.courseCode} · {exam.courseName} · {exam.examDate} {dateChip(exam.examDate)}
          {exam.startTime ? ` · ${exam.startTime}` : ""}
          {exam.room ? ` · ${exam.room}` : ""}
          {` · max ${exam.maxMarks}`}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
          <span className="rounded-md bg-muted px-1.5 py-0.5 font-bold">
            {exam.marksEntered}
            {exam.enrolledCount !== null ? `/${exam.enrolledCount}` : ""}
          </span>
          marks entered
        </span>
        {action}
      </div>
    </div>
  );
}

export default function ExamReviewCard({ departmentId }: ExamReviewCardProps) {
  const [exams, setExams] = useState<ExamRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* publish confirm + action */
  const [publishTarget, setPublishTarget] = useState<ExamRow | null>(null);
  const [publishing, setPublishing] = useState(false);

  /* distribution dialog (self-contained duplicate of the manager's) */
  const [distExam, setDistExam] = useState<ExamRow | null>(null);
  const [distOpen, setDistOpen] = useState(false);
  const [distLoading, setDistLoading] = useState(false);
  const [distData, setDistData] = useState<DistributionData | null>(null);
  const [distError, setDistError] = useState<string | null>(null);

  const loadExams = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiGet<{ exams: ExamRow[] }>(
        `/api/exam?departmentId=${encodeURIComponent(departmentId)}`
      );
      setExams(data.exams ?? []);
      setError(null);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setLoading(false);
    }
  }, [departmentId]);

  useEffect(() => {
    void loadExams();
  }, [loadExams]);

  const groups = useMemo(() => {
    const list = exams ?? [];
    const pending = list
      .filter((e) => e.status === "marks_entered")
      .sort((a, b) => a.examDate.localeCompare(b.examDate));
    const published = list
      .filter((e) => e.status === "published")
      .sort((a, b) => b.examDate.localeCompare(a.examDate))
      .slice(0, PUBLISHED_PEEK);
    const scheduled = list
      .filter((e) => e.status === "scheduled")
      .sort((a, b) => a.examDate.localeCompare(b.examDate));
    return { pending, published, scheduled };
  }, [exams]);

  async function confirmPublish() {
    if (!publishTarget) return;
    setPublishing(true);
    try {
      const data = await apiPatch<{ published: boolean; resultsWritten: number }>(
        `/api/exam?id=${encodeURIComponent(publishTarget.id)}`,
        { action: "publish" }
      );
      toast({
        title: "Exam published",
        description: `${data.resultsWritten ?? 0} result${data.resultsWritten === 1 ? "" : "s"} written to students.`,
      });
      setPublishTarget(null);
      void loadExams();
    } catch (err) {
      toast({ title: "Couldn't publish exam", description: errMsg(err), variant: "destructive" });
    } finally {
      setPublishing(false);
    }
  }

  async function openDistribution(exam: ExamRow) {
    setDistExam(exam);
    setDistOpen(true);
    setDistError(null);
    setDistData(null);
    setDistLoading(true);
    try {
      const data = await apiGet<DistributionData>(
        `/api/exam/distribution?id=${encodeURIComponent(exam.id)}`
      );
      setDistData(data);
    } catch (err) {
      setDistError(errMsg(err));
    } finally {
      setDistLoading(false);
    }
  }

  const distAction = (exam: ExamRow) => (
    <Button variant="outline" size="sm" onClick={() => void openDistribution(exam)}>
      <ChartNoAxesColumn className="h-3.5 w-3.5" aria-hidden />
      Distribution
    </Button>
  );

  return (
    <SectionCard
      title="Exam Review"
      icon={ShieldCheck}
      hint="Exams with entered marks wait here for department approval — publishing writes student results."
      action={
        <Button variant="outline" size="sm" onClick={() => void loadExams()} disabled={loading}>
          <Loader2 className={cn("h-3.5 w-3.5", loading && "animate-spin")} aria-hidden />
          Refresh
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        {error && <InlineAlert message={error} />}
        {loading && !exams ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : exams && exams.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            title="No exams in this department"
            hint="Once teachers schedule exams and enter marks, pending reviews appear here."
          />
        ) : exams ? (
          <>
            {/* -------- pending review (marks_entered) -------- */}
            <section className="flex flex-col gap-2" aria-label="Pending review">
              <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                <Inbox className="h-3.5 w-3.5" aria-hidden />
                Pending review
                <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                  {groups.pending.length}
                </Badge>
              </h4>
              {groups.pending.length === 0 ? (
                <p className="rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
                  Nothing waiting — publish happens as soon as marks are reviewed.
                </p>
              ) : (
                groups.pending.map((exam) => (
                  <ExamRowLine
                    key={exam.id}
                    exam={exam}
                    action={
                      <>
                        {distAction(exam)}
                        <Button
                          size="sm"
                          onClick={() => setPublishTarget(exam)}
                          disabled={publishing}
                        >
                          <Send className="h-3.5 w-3.5" aria-hidden />
                          Publish
                        </Button>
                      </>
                    }
                  />
                ))
              )}
            </section>

            {/* -------- published (recent 10) -------- */}
            <section className="flex flex-col gap-2" aria-label="Published">
              <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                <Send className="h-3.5 w-3.5" aria-hidden />
                Published
                <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                  {groups.published.length}
                </Badge>
              </h4>
              {groups.published.length === 0 ? (
                <p className="rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
                  No published exams yet.
                </p>
              ) : (
                groups.published.map((exam) => (
                  <ExamRowLine key={exam.id} exam={exam} action={distAction(exam)} />
                ))
              )}
            </section>

            {/* -------- scheduled (exam-date order) -------- */}
            <section className="flex flex-col gap-2" aria-label="Scheduled">
              <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                <CalendarDays className="h-3.5 w-3.5" aria-hidden />
                Scheduled
                <Badge className="bg-muted text-muted-foreground">{groups.scheduled.length}</Badge>
              </h4>
              {groups.scheduled.length === 0 ? (
                <p className="rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
                  No upcoming exams scheduled.
                </p>
              ) : (
                groups.scheduled.map((exam) => <ExamRowLine key={exam.id} exam={exam} />)
              )}
            </section>
          </>
        ) : null}
      </div>

      {/* publish confirm */}
      <AlertDialog open={publishTarget !== null} onOpenChange={(open) => !open && setPublishTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Publish this exam?</AlertDialogTitle>
            <AlertDialogDescription>
              {publishTarget
                ? `${publishTarget.title} (${publishTarget.courseCode}) has ${publishTarget.marksEntered} marks entered${publishTarget.enrolledCount !== null ? ` out of ${publishTarget.enrolledCount} enrolled students` : ""}. Publishing writes these as student results and locks the sheet.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={publishing}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={publishing}
              onClick={(e) => {
                e.preventDefault();
                void confirmPublish();
              }}
            >
              {publishing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  Publishing…
                </>
              ) : (
                "Publish results"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* distribution dialog (self-contained duplicate) */}
      <Dialog open={distOpen} onOpenChange={setDistOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Distribution — {distExam?.title}</DialogTitle>
            <DialogDescription>
              {distData
                ? `${distData.exam.courseCode} · ${distData.exam.examType.toUpperCase()} · ${distData.totalEntered} marks entered`
                : "Loading statistics…"}
            </DialogDescription>
          </DialogHeader>

          {distError && <InlineAlert message={distError} />}
          {distLoading && (
            <div className="space-y-2 py-2">
              {[0, 1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-6 w-full" />
              ))}
            </div>
          )}

          {distData && distData.totalEntered === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No marks entered for this exam yet.
            </p>
          )}

          {distData && distData.totalEntered > 0 && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-lg bg-muted px-2 py-1 font-semibold">
                  Avg {distData.stats.avg ?? "—"}
                </span>
                <span className="rounded-lg bg-muted px-2 py-1 font-semibold">
                  Max {distData.stats.max ?? "—"}
                </span>
                <span className="rounded-lg bg-muted px-2 py-1 font-semibold">
                  Min {distData.stats.min ?? "—"}
                </span>
                <span className="rounded-lg bg-muted px-2 py-1 font-semibold">
                  Median {distData.stats.median ?? "—"}
                </span>
                <Badge
                  className={cn(
                    distData.stats.passRate >= 60
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                      : distData.stats.passRate >= 40
                        ? "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
                        : "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
                  )}
                >
                  Pass rate {distData.stats.passRate}%
                </Badge>
              </div>

              <div className="flex flex-col gap-1.5">
                {distData.distribution.map((b) => {
                  const maxCount = Math.max(...distData.distribution.map((x) => x.count), 1);
                  const w = b.count === 0 ? 0 : Math.max((b.count / maxCount) * 100, 6);
                  return (
                    <div key={b.letter} className="flex items-center gap-2">
                      <span className="w-8 text-xs font-bold">{b.letter}</span>
                      <div className="h-3 flex-1 overflow-hidden rounded-full bg-muted">
                        <div
                          className={cn("h-full rounded-full transition-all", bucketBarClass(b.letter))}
                          style={{ width: `${w}%` }}
                        />
                      </div>
                      <span className="w-6 text-right text-xs text-muted-foreground">{b.count}</span>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-xl border p-3">
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  Top scorers
                </p>
                <div className="flex flex-col gap-1.5">
                  {distData.top3.map((s, i) => (
                    <div key={s.studentId} className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-gold/30 text-[10px] font-bold">
                          {i + 1}
                        </span>
                        <span className="truncate font-medium">{s.fullName}</span>
                        <span className="text-muted-foreground">{s.rollNumber ?? ""}</span>
                      </span>
                      <span className="shrink-0 font-bold">
                        {s.marks}/{distData.exam.maxMarks} · {s.grade}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </SectionCard>
  );
}
