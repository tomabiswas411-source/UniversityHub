"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  ChartNoAxesColumn,
  ClipboardList,
  Clock,
  DoorOpen,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  TriangleAlert,
  Users,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/api-client";
import { daysUntilDate } from "@/lib/date-bd";
import { percentToGrade, resultPct } from "@/lib/grades";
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
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState, ExamTypeBadge, SectionCard } from "@/components/dashboards/dashboard-shared";

/* ============================================================
   ExamManagerCard — Phase 6 (D79-80) exam module UI.
   Schedule exams, enter marks per roster, publish to Results,
   and inspect grade distribution. Self-contained: resolves the
   acting user from /api/auth/me, courses from the role's own
   list endpoint, exams from /api/exam.
============================================================ */

export interface ExamManagerCardProps {
  role: "dept_admin" | "teacher";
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

interface CourseOption {
  id: string;
  code: string;
  name: string;
}

interface SheetRow {
  studentId: string;
  fullName: string;
  rollNumber: string | null;
  marks: number | null;
  grade: string | null;
  remarks: string | null;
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

const EXAM_TYPE_OPTIONS = [
  { value: "ct1", label: "CT-1" },
  { value: "ct2", label: "CT-2" },
  { value: "midterm", label: "Midterm" },
  { value: "final", label: "Final" },
  { value: "assignment", label: "Assignment" },
] as const;

/** scheduled = outline · marks_entered = amber · published = emerald */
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

/** Grade-bucket bar tint — green top of scale → rose for F. */
function bucketBarClass(letter: string): string {
  if (letter === "A+" || letter === "A" || letter === "A-") return "bg-[#2D4F35]";
  if (letter === "B+" || letter === "B" || letter === "B-") return "bg-[#4A7C58]";
  if (letter === "C+" || letter === "C") return "bg-amber-400";
  if (letter === "D") return "bg-amber-500";
  return "bg-rose-500";
}

/** Styled long-list scroller (matches the dashboard language). */
const SCROLL =
  "max-h-96 overflow-y-auto pr-1 [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#2D4F35]/30 dark:[&::-webkit-scrollbar-thumb]:bg-[#4A7C58]/40";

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

/** Relative date chip: "in 3 days" / "today" / "2 days ago". */
function dateChip(iso: string) {
  const diff = daysUntilDate(iso);
  let label: string;
  if (diff === 0) label = "Today";
  else if (diff === 1) label = "Tomorrow";
  else if (diff > 1) label = `In ${diff} days`;
  else if (diff === -1) label = "Yesterday";
  else label = `${-diff} days ago`;
  const urgent = diff >= 0 && diff <= 3;
  return (
    <span
      className={cn(
        "rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
        urgent
          ? "bg-gold/25 text-[#7A6500] dark:bg-gold/15 dark:text-gold"
          : "bg-muted text-muted-foreground"
      )}
    >
      {label}
    </span>
  );
}

export default function ExamManagerCard({ role }: ExamManagerCardProps) {
  /* ---------------- boot: acting user ---------------- */
  const [deptId, setDeptId] = useState<string | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);

  /* ---------------- courses ---------------- */
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [coursesLoading, setCoursesLoading] = useState(false);

  /* ---------------- exams ---------------- */
  const [exams, setExams] = useState<ExamRow[] | null>(null);
  const [examsLoading, setExamsLoading] = useState(false);
  const [examsError, setExamsError] = useState<string | null>(null);

  /* ---------------- schedule form ---------------- */
  const [fCourseId, setFCourseId] = useState("");
  const [fTitle, setFTitle] = useState("");
  const [fExamType, setFExamType] = useState("ct1");
  const [fExamDate, setFExamDate] = useState("");
  const [fStartTime, setFStartTime] = useState("");
  const [fDurationMin, setFDurationMin] = useState("");
  const [fRoom, setFRoom] = useState("");
  const [fMaxMarks, setFMaxMarks] = useState("100");
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  /* ---------------- delete confirm ---------------- */
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  /* ---------------- marks sheet dialog ---------------- */
  const [sheetExam, setSheetExam] = useState<ExamRow | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetRows, setSheetRows] = useState<SheetRow[]>([]);
  const [sheetLoading, setSheetLoading] = useState(false);
  const [sheetSaving, setSheetSaving] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [sheetSaved, setSheetSaved] = useState<number | null>(null);
  const [marksDraft, setMarksDraft] = useState<Record<string, string>>({});
  const [remarksDraft, setRemarksDraft] = useState<Record<string, string>>({});

  /* ---------------- distribution dialog ---------------- */
  const [distExam, setDistExam] = useState<ExamRow | null>(null);
  const [distOpen, setDistOpen] = useState(false);
  const [distLoading, setDistLoading] = useState(false);
  const [distData, setDistData] = useState<DistributionData | null>(null);
  const [distError, setDistError] = useState<string | null>(null);

  const defaultExamDate = useMemo(() => {
    const d = new Date(Date.now() + 86_400_000);
    return d.toISOString().slice(0, 10);
  }, []);

  /* Boot: resolve the acting user (department scope) — one /api/auth/me
     fetch, mirroring how the other dashboard cards bootstrap. */
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const data = await apiGet<{ user: { departmentId: string | null } | null }>("/api/auth/me");
        if (!alive) return;
        const d = data.user?.departmentId ?? null;
        if (!d) {
          setBootError("No department scope on this session — exam management is department-scoped.");
        } else {
          setDeptId(d);
          setFExamDate(defaultExamDate);
        }
      } catch (err) {
        if (alive) setBootError(errMsg(err));
      } finally {
        if (alive) setBooting(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [defaultExamDate]);

  /* Courses: teacher → own taught courses (teacher/overview scope),
     dept_admin → whole department catalogue (manage/courses). */
  useEffect(() => {
    if (!deptId) return;
    let alive = true;
    setCoursesLoading(true);
    (async () => {
      try {
        if (role === "teacher") {
          const data = await apiGet<{ courses: { id: string; code: string; name: string }[] }>(
            "/api/teacher/overview"
          );
          if (alive) setCourses(data.courses ?? []);
        } else {
          const data = await apiGet<{ id: string; code: string; name: string; isActive: boolean }[]>(
            `/api/manage/courses?departmentId=${encodeURIComponent(deptId)}`
          );
          if (alive) setCourses((data ?? []).filter((c) => c.isActive !== false));
        }
      } catch (err) {
        if (alive) toast({ title: "Failed to load courses", description: errMsg(err), variant: "destructive" });
      } finally {
        if (alive) setCoursesLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [deptId, role]);

  const loadExams = useCallback(async () => {
    if (!deptId) return;
    setExamsLoading(true);
    try {
      const data = await apiGet<{ exams: ExamRow[] }>(
        `/api/exam?departmentId=${encodeURIComponent(deptId)}`
      );
      setExams(data.exams ?? []);
      setExamsError(null);
    } catch (err) {
      setExamsError(errMsg(err));
    } finally {
      setExamsLoading(false);
    }
  }, [deptId]);

  useEffect(() => {
    void loadExams();
  }, [loadExams]);

  /* ---------------- derived ---------------- */
  const counts = useMemo(() => {
    const list = exams ?? [];
    return {
      scheduled: list.filter((e) => e.status === "scheduled").length,
      marksEntered: list.filter((e) => e.status === "marks_entered").length,
      published: list.filter((e) => e.status === "published").length,
    };
  }, [exams]);

  /* ---------------- create exam ---------------- */
  async function createExam(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!fCourseId) {
      setFormError("Select a course first.");
      return;
    }
    const maxMarksNum = Number(fMaxMarks || "100");
    if (!Number.isFinite(maxMarksNum) || maxMarksNum < 1 || maxMarksNum > 200) {
      setFormError("Max marks must be between 1 and 200.");
      return;
    }
    setCreating(true);
    try {
      await apiPost<{ exam: { id: string } }>("/api/exam", {
        courseId: fCourseId,
        title: fTitle.trim(),
        examType: fExamType,
        examDate: fExamDate,
        startTime: fStartTime || undefined,
        durationMin: fDurationMin ? Number(fDurationMin) : undefined,
        room: fRoom.trim() || undefined,
        maxMarks: maxMarksNum,
      });
      toast({ title: "Exam scheduled", description: `${fTitle.trim()} is on the calendar.` });
      setFTitle("");
      setFRoom("");
      setFStartTime("");
      setFDurationMin("");
      void loadExams();
    } catch (err) {
      setFormError(errMsg(err));
    } finally {
      setCreating(false);
    }
  }

  /* ---------------- publish ---------------- */
  const [publishingId, setPublishingId] = useState<string | null>(null);
  async function publishExam(exam: ExamRow) {
    setPublishingId(exam.id);
    try {
      const data = await apiPatch<{ published: boolean; resultsWritten: number }>(
        `/api/exam?id=${encodeURIComponent(exam.id)}`,
        { action: "publish" }
      );
      toast({
        title: "Exam published",
        description: `${data.resultsWritten ?? 0} result${data.resultsWritten === 1 ? "" : "s"} written to students.`,
      });
      void loadExams();
    } catch (err) {
      toast({ title: "Couldn't publish exam", description: errMsg(err), variant: "destructive" });
    } finally {
      setPublishingId(null);
    }
  }

  /* ---------------- delete ---------------- */
  async function confirmDelete() {
    if (!deleteId) return;
    setDeleting(true);
    try {
      await apiDelete<{ deleted: boolean }>(`/api/exam?id=${encodeURIComponent(deleteId)}`);
      toast({ title: "Exam deleted", description: "The scheduled exam was removed." });
      setDeleteId(null);
      void loadExams();
    } catch (err) {
      toast({ title: "Couldn't delete exam", description: errMsg(err), variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  }

  /* ---------------- marks sheet ---------------- */
  async function openSheet(exam: ExamRow) {
    setSheetExam(exam);
    setSheetOpen(true);
    setSheetError(null);
    setSheetSaved(null);
    setMarksDraft({});
    setRemarksDraft({});
    setSheetLoading(true);
    try {
      const data = await apiGet<{ rows: SheetRow[] }>(
        `/api/exam/marks?examId=${encodeURIComponent(exam.id)}`
      );
      // Prefill drafts from saved marks so a re-open never wipes entries.
      const m: Record<string, string> = {};
      const r: Record<string, string> = {};
      for (const row of data.rows) {
        if (row.marks !== null && row.marks !== undefined) m[row.studentId] = String(row.marks);
        if (row.remarks) r[row.studentId] = row.remarks;
      }
      setMarksDraft(m);
      setRemarksDraft(r);
      setSheetRows(data.rows ?? []);
    } catch (err) {
      setSheetError(errMsg(err));
      setSheetRows([]);
    } finally {
      setSheetLoading(false);
    }
  }

  const filledCount = useMemo(
    () => Object.values(marksDraft).filter((v) => v && v.trim() !== "").length,
    [marksDraft]
  );

  async function saveMarks() {
    if (!sheetExam) return;
    setSheetError(null);
    const entries: { studentId: string; marks: number; remarks?: string }[] = [];
    for (const row of sheetRows) {
      const raw = (marksDraft[row.studentId] ?? "").trim();
      if (raw === "") continue;
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0 || n > sheetExam.maxMarks) {
        setSheetError(
          `${row.fullName}: marks must be a number between 0 and ${sheetExam.maxMarks}.`
        );
        return;
      }
      const remarks = (remarksDraft[row.studentId] ?? "").trim();
      entries.push({ studentId: row.studentId, marks: n, remarks: remarks || undefined });
    }
    if (entries.length === 0) {
      setSheetError("Enter marks for at least one student first.");
      return;
    }
    setSheetSaving(true);
    try {
      const data = await apiPost<{ saved: number; exam: { status: string } }>("/api/exam/marks", {
        examId: sheetExam.id,
        entries,
      });
      setSheetSaved(data.saved ?? entries.length);
      toast({
        title: "Marks saved",
        description: `${data.saved ?? entries.length} student${data.saved === 1 ? "" : "s"} recorded.`,
      });
      // Sync local state: exam is now marks_entered; refresh list quietly.
      setSheetExam((prev) => (prev ? { ...prev, status: data.exam.status } : prev));
      setExams((prev) =>
        prev
          ? prev.map((e) =>
              e.id === sheetExam.id
                ? { ...e, status: data.exam.status, marksEntered: Math.max(e.marksEntered, data.saved) }
                : e
            )
          : prev
      );
      void loadExams();
    } catch (err) {
      setSheetError(errMsg(err));
    } finally {
      setSheetSaving(false);
    }
  }

  /* ---------------- distribution ---------------- */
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

  /* ---------------- render ---------------- */
  if (booting) {
    return (
      <SectionCard title="Exams" icon={ClipboardList}>
        <div className="space-y-3">
          <Skeleton className="h-8 w-1/3" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      </SectionCard>
    );
  }

  if (bootError || !deptId) {
    return (
      <SectionCard title="Exams" icon={ClipboardList}>
        <InlineAlert message={bootError ?? "Department scope unavailable."} />
      </SectionCard>
    );
  }

  const courseLabel = (courseId: string) => {
    const c = courses.find((x) => x.id === courseId);
    return c ? `${c.code} — ${c.name}` : courseId;
  };

  return (
    <SectionCard
      title="Exams"
      icon={ClipboardList}
      hint="Schedule exams, enter marks against the batch roster, then publish to write student results."
      action={
        <Button variant="outline" size="sm" onClick={() => void loadExams()} disabled={examsLoading}>
          <RefreshCw className={cn("h-3.5 w-3.5", examsLoading && "animate-spin")} aria-hidden />
          Refresh
        </Button>
      }
    >
      <div className="flex flex-col gap-6">
        {/* status chips */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1">
            <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
            {counts.scheduled} scheduled
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
            <ClipboardList className="h-3.5 w-3.5" aria-hidden />
            {counts.marksEntered} awaiting review
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
            <Send className="h-3.5 w-3.5" aria-hidden />
            {counts.published} published
          </span>
        </div>

        {/* ---------------- schedule form ---------------- */}
        <form onSubmit={createExam} className="rounded-xl border bg-muted/30 p-4">
          <p className="mb-3 flex items-center gap-1.5 text-sm font-bold">
            <Plus className="h-4 w-4" aria-hidden />
            Schedule an exam
          </p>
          {formError && (
            <div className="mb-3">
              <InlineAlert message={formError} />
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="exam-course">Course</Label>
              <Select value={fCourseId} onValueChange={setFCourseId}>
                <SelectTrigger id="exam-course" className="w-full">
                  <SelectValue placeholder={coursesLoading ? "Loading courses…" : "Select course"} />
                </SelectTrigger>
                <SelectContent>
                  {courses.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="exam-title">Title</Label>
              <Input
                id="exam-title"
                value={fTitle}
                onChange={(e) => setFTitle(e.target.value)}
                placeholder="CT-1 · Chapter 1-3"
                maxLength={150}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="exam-type">Exam type</Label>
              <Select value={fExamType} onValueChange={setFExamType}>
                <SelectTrigger id="exam-type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EXAM_TYPE_OPTIONS.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="exam-date">Exam date</Label>
              <Input
                id="exam-date"
                type="date"
                value={fExamDate}
                onChange={(e) => setFExamDate(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="exam-start">Start time</Label>
              <Input
                id="exam-start"
                type="time"
                value={fStartTime}
                onChange={(e) => setFStartTime(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="exam-duration">Duration (min)</Label>
              <Input
                id="exam-duration"
                type="number"
                min={5}
                max={600}
                value={fDurationMin}
                onChange={(e) => setFDurationMin(e.target.value)}
                placeholder="60"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="exam-room">Room</Label>
              <Input
                id="exam-room"
                value={fRoom}
                onChange={(e) => setFRoom(e.target.value)}
                placeholder="Exam Hall 1"
                maxLength={80}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="exam-max">Max marks</Label>
              <Input
                id="exam-max"
                type="number"
                min={1}
                max={200}
                value={fMaxMarks}
                onChange={(e) => setFMaxMarks(e.target.value)}
                required
              />
            </div>
            <div className="flex items-end lg:col-span-2">
              <Button type="submit" disabled={creating || courses.length === 0} className="w-full sm:w-auto">
                {creating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    Scheduling…
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4" aria-hidden />
                    Schedule exam
                  </>
                )}
              </Button>
            </div>
          </div>
        </form>

        {/* ---------------- exams list ---------------- */}
        {examsError && <InlineAlert message={examsError} />}
        {examsLoading && !exams ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : exams && exams.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            title="No exams yet"
            hint={
              role === "teacher"
                ? "Schedule your first exam above — it appears here and for your department head."
                : "No exams scheduled in this department yet."
            }
          />
        ) : exams ? (
          <>
            {/* Desktop table (≥sm) */}
            <div className="hidden sm:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Exam</TableHead>
                    <TableHead>Course</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>When / where</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Marks</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {exams.map((exam) => (
                    <TableRow key={exam.id}>
                      <TableCell className="max-w-[220px]">
                        <p className="truncate font-semibold" title={exam.title}>
                          {exam.title}
                        </p>
                        <p className="text-[11px] text-muted-foreground">{exam.maxMarks} marks</p>
                      </TableCell>
                      <TableCell className="max-w-[180px]">
                        <p className="truncate text-xs font-medium">{exam.courseCode}</p>
                        <p className="truncate text-[11px] text-muted-foreground" title={exam.courseName}>
                          {exam.courseName}
                        </p>
                      </TableCell>
                      <TableCell>
                        <ExamTypeBadge examType={exam.examType} />
                      </TableCell>
                      <TableCell>
                        <p className="flex items-center gap-1.5 text-xs">
                          <CalendarDays className="h-3 w-3 text-muted-foreground" aria-hidden />
                          {exam.examDate} {dateChip(exam.examDate)}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                          {exam.startTime && (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" aria-hidden />
                              {exam.startTime}
                              {exam.durationMin ? ` · ${exam.durationMin}m` : ""}
                            </span>
                          )}
                          {exam.room && (
                            <span className="inline-flex items-center gap-1">
                              <DoorOpen className="h-3 w-3" aria-hidden />
                              {exam.room}
                            </span>
                          )}
                        </p>
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={exam.status} />
                      </TableCell>
                      <TableCell className="text-right text-xs">
                        {exam.enrolledCount !== null
                          ? `${exam.marksEntered}/${exam.enrolledCount}`
                          : String(exam.marksEntered)}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Button variant="outline" size="sm" onClick={() => void openSheet(exam)}>
                            <ClipboardList className="h-3.5 w-3.5" aria-hidden />
                            Marks
                          </Button>
                          {exam.status === "marks_entered" && (
                            <Button
                              size="sm"
                              onClick={() => void publishExam(exam)}
                              disabled={publishingId === exam.id}
                            >
                              {publishingId === exam.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                              ) : (
                                <Send className="h-3.5 w-3.5" aria-hidden />
                              )}
                              Publish
                            </Button>
                          )}
                          {exam.status !== "published" && exam.marksEntered > 0 && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => void openDistribution(exam)}
                            >
                              <ChartNoAxesColumn className="h-3.5 w-3.5" aria-hidden />
                              Stats
                            </Button>
                          )}
                          {exam.status === "scheduled" && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40"
                              onClick={() => setDeleteId(exam.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden />
                              Delete
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {/* Mobile stacked cards (<sm) */}
            <div className="flex flex-col gap-3 sm:hidden">
              {exams.map((exam) => (
                <div key={exam.id} className="rounded-xl border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">{exam.title}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {exam.courseCode} · {exam.courseName}
                      </p>
                    </div>
                    <StatusBadge status={exam.status} />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    <ExamTypeBadge examType={exam.examType} />
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="h-3 w-3" aria-hidden />
                      {exam.examDate} {dateChip(exam.examDate)}
                    </span>
                    {exam.startTime && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" aria-hidden />
                        {exam.startTime}
                        {exam.durationMin ? ` · ${exam.durationMin}m` : ""}
                      </span>
                    )}
                    {exam.room && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3" aria-hidden />
                        {exam.room}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3 w-3" aria-hidden />
                      {exam.enrolledCount !== null
                        ? `${exam.marksEntered}/${exam.enrolledCount} marks`
                        : `${exam.marksEntered} marks`}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={() => void openSheet(exam)}>
                      <ClipboardList className="h-3.5 w-3.5" aria-hidden />
                      Marks
                    </Button>
                    {exam.status === "marks_entered" && (
                      <Button size="sm" onClick={() => void publishExam(exam)} disabled={publishingId === exam.id}>
                        {publishingId === exam.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                        ) : (
                          <Send className="h-3.5 w-3.5" aria-hidden />
                        )}
                        Publish
                      </Button>
                    )}
                    {exam.status !== "published" && exam.marksEntered > 0 && (
                      <Button variant="outline" size="sm" onClick={() => void openDistribution(exam)}>
                        <ChartNoAxesColumn className="h-3.5 w-3.5" aria-hidden />
                        Stats
                      </Button>
                    )}
                    {exam.status === "scheduled" && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-rose-600"
                        onClick={() => setDeleteId(exam.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                        Delete
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : null}
      </div>

      {/* ---------------- delete confirm ---------------- */}
      <AlertDialog open={deleteId !== null} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this exam?</AlertDialogTitle>
            <AlertDialogDescription>
              Only scheduled exams can be deleted. Exams with entered marks must be handled by the
              department instead — this action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-rose-600 text-white hover:bg-rose-700"
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                void confirmDelete();
              }}
            >
              {deleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  Deleting…
                </>
              ) : (
                "Delete exam"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ---------------- marks sheet dialog ---------------- */}
      <Dialog open={sheetOpen} onOpenChange={setSheetOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              Marks sheet — {sheetExam?.title}
              {sheetExam && <StatusBadge status={sheetExam.status} />}
            </DialogTitle>
            <DialogDescription>
              {sheetExam
                ? `${sheetExam.courseCode} · ${sheetExam.examType.toUpperCase()} · out of ${sheetExam.maxMarks} · roster ${sheetExam.marksEntered}${sheetExam.enrolledCount !== null ? `/${sheetExam.enrolledCount}` : ""} entered`
                : ""}
            </DialogDescription>
          </DialogHeader>

          {sheetError && (
            <div className="mb-2">
              <InlineAlert message={sheetError} />
            </div>
          )}
          {sheetSaved !== null && !sheetError && (
            <div
              role="status"
              className="mb-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300"
            >
              Saved {sheetSaved} student{sheetSaved === 1 ? "" : "s"}' marks.
            </div>
          )}

          <div className={SCROLL}>
            {sheetLoading ? (
              <div className="space-y-2 py-2">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-10 w-full" />
                ))}
              </div>
            ) : sheetRows.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No students enrolled in this course&apos;s batch yet.
              </p>
            ) : (
              <div className="flex flex-col gap-1.5 py-1">
                {sheetRows.map((row) => {
                  const raw = marksDraft[row.studentId] ?? "";
                  const n = Number(raw);
                  const invalid = raw.trim() !== "" && (!Number.isFinite(n) || n < 0 || n > (sheetExam?.maxMarks ?? 100));
                  const pct =
                    !invalid && raw.trim() !== "" && Number.isFinite(n)
                      ? resultPct({ marks: n, maxMarks: sheetExam?.maxMarks ?? 100 })
                      : null;
                  return (
                    <div
                      key={row.studentId}
                      className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-2.5 py-2 sm:flex-nowrap"
                    >
                      <div className="min-w-0 flex-1 basis-40">
                        <p className="truncate text-sm font-medium">{row.fullName}</p>
                        <p className="text-[11px] text-muted-foreground">
                          Roll {row.rollNumber ?? "—"}
                          {row.grade ? ` · saved grade ${row.grade}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={sheetExam?.maxMarks ?? 100}
                          value={raw}
                          disabled={sheetExam?.status === "published" || sheetSaving}
                          onChange={(e) =>
                            setMarksDraft((prev) => ({ ...prev, [row.studentId]: e.target.value }))
                          }
                          placeholder="Marks"
                          aria-label={`Marks for ${row.fullName}`}
                          className={cn("w-24", invalid && "border-rose-400 focus-visible:ring-rose-300")}
                        />
                        <span className="w-16 text-[11px] font-semibold text-muted-foreground">
                          {pct !== null ? `${percentToGrade(pct).letter} · ${Math.round(pct)}%` : `/ ${sheetExam?.maxMarks ?? 100}`}
                        </span>
                      </div>
                      <Input
                        value={remarksDraft[row.studentId] ?? ""}
                        disabled={sheetExam?.status === "published" || sheetSaving}
                        onChange={(e) =>
                          setRemarksDraft((prev) => ({ ...prev, [row.studentId]: e.target.value }))
                        }
                        placeholder="Remarks (optional)"
                        aria-label={`Remarks for ${row.fullName}`}
                        className="w-full sm:w-44"
                        maxLength={500}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <DialogFooter className="flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">
              {sheetExam?.status === "published"
                ? "Published — the sheet is read-only."
                : `${filledCount} of ${sheetRows.length} students filled · grades are computed on the UGC scale.`}
            </p>
            <Button
              onClick={() => void saveMarks()}
              disabled={
                sheetLoading ||
                sheetSaving ||
                sheetExam?.status === "published" ||
                filledCount === 0
              }
            >
              {sheetSaving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  Saving…
                </>
              ) : (
                <>
                  <ClipboardList className="h-4 w-4" aria-hidden />
                  Save marks
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ---------------- distribution dialog ---------------- */}
      <Dialog open={distOpen} onOpenChange={setDistOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Distribution — {distExam?.title}
            </DialogTitle>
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

              {/* grade buckets */}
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

              {/* top scorers */}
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
