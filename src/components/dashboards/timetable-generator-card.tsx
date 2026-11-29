"use client";

/* ============================================================
 * Phase 6 D76-78 — Smart Timetable Generator card (dept_admin).
 *
 * Hosted by the dept-admin panel (props: departmentId). Self-fetches
 * programs / courses / time slots from the existing /api/manage/*
 * endpoints, asks /api/department/timetable for a conflict-free
 * PROPOSAL (POST), renders it on a weekly grid, and applies it (PUT)
 * only on the admin's explicit confirmation. Nothing is written until
 * "Apply to timetable" succeeds — manual schedules stay untouched.
 * ============================================================ */

import { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Loader2,
  Wand2,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { apiGet, apiPost } from "@/lib/api-client";
import { toast } from "@/hooks/use-toast";
import {
  DAYS_OF_WEEK,
  DAY_LABELS,
  type ApiResponse,
  type CourseDTO,
  type ProgramDTO,
  type TimeSlotDTO,
} from "@/types";

/* ---------------- API payload types (mirror the route) ---------------- */

interface ProposedPlacement {
  courseId: string;
  courseCode: string;
  courseName: string;
  courseType: "theory" | "lab";
  teacherId: string;
  teacherName: string;
  roomId: string;
  roomNumber: string;
  dayOfWeek: string;
  timeSlotId: string;
  endTimeSlotId: string | null;
  startTime: string;
  endTime: string;
  conflictChecked: true;
}

interface TimetableProposal {
  programId: string;
  programName: string;
  semester: number;
  placements: ProposedPlacement[];
  unplaced: { courseCode: string; reason: string }[];
  stats: {
    coursesRequested: number;
    classesPlanned: number;
    daysUsed: number;
    teacherLoad: { teacherId: string; teacherName: string; classes: number }[];
    violations: number;
  };
}

interface ApplyResult {
  created: number;
  skipped: { courseCode: string; reason: string }[];
  programId: string;
  semester: number;
}

interface ConflictItem {
  index: number;
  courseCode: string;
  reason: string;
}

/* ---------------- helpers ---------------- */

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : "Something went wrong";
}

/** "Dr. Md. Abdur Rahman" → "Md. Rahman" — compact chip label. */
function shortTeacherName(fullName: string): string {
  const titles = new Set(["dr", "prof", "mr", "ms", "mrs"]);
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter((p) => {
      const bare = p.toLowerCase().replace(/\.$/, "");
      return !titles.has(bare) || bare === "md"; // "Md." is part of names in BD
    });
  if (parts.length === 0) return fullName;
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1]}`;
}

const CHIP_CLASS: Record<"theory" | "lab", string> = {
  theory:
    "bg-emerald-100 text-emerald-900 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-900",
  lab: "bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-900",
};

/* ============================================================
 * Component — default export TimetableGeneratorCard
 * ============================================================ */

export default function TimetableGeneratorCard({
  departmentId,
  onApplied,
}: {
  departmentId: string;
  /** Called after a successful apply so the host can refresh its schedule data. */
  onApplied?: () => void;
}) {
  /* -------- reference data (self-fetched from existing endpoints) -------- */
  const [programs, setPrograms] = useState<ProgramDTO[]>([]);
  const [courses, setCourses] = useState<CourseDTO[]>([]);
  const [slots, setSlots] = useState<TimeSlotDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!departmentId) return;
    setLoading(true);
    setLoadError(null);
    // A host-driven department switch invalidates anything on screen.
    setProposal(null);
    setApplyResult(null);
    setApplyError(null);
    setGenError(null);
    try {
      const q = `?departmentId=${encodeURIComponent(departmentId)}`;
      const [p, c, t] = await Promise.all([
        apiGet<ProgramDTO[]>(`/api/manage/programs${q}`),
        apiGet<(CourseDTO & { program?: { shortName?: string | null } | null })[]>(
          `/api/manage/courses${q}`
        ),
        apiGet<TimeSlotDTO[]>(`/api/manage/timeslots${q}`),
      ]);
      setPrograms(p.filter((x) => x.isActive));
      setCourses(c);
      setSlots(t);
    } catch (err) {
      setLoadError(errMsg(err));
    } finally {
      setLoading(false);
    }
  }, [departmentId]);

  useEffect(() => {
    void load();
  }, [load]);

  /* -------- selection state -------- */
  // "" = not chosen yet → derived to the first program (no effect needed).
  const [programChoice, setProgramChoice] = useState<string>("");
  const [semester, setSemester] = useState<string>("1");
  const programId = programChoice || programs[0]?.id || "";

  // null = "all available selected" (the default); a Set = explicit picks.
  const [pickedCourseIds, setPickedCourseIds] = useState<Set<string> | null>(null);

  const availableCourses = useMemo(
    () =>
      courses
        .filter(
          (c) =>
            c.isActive &&
            c.programId === programId &&
            c.semester === Number(semester)
        )
        .sort((a, b) => a.code.localeCompare(b.code)),
    [courses, programId, semester]
  );

  const isSelected = (id: string): boolean =>
    pickedCourseIds ? pickedCourseIds.has(id) : true;

  const toggleCourse = (id: string, checked: boolean): void => {
    const next = new Set(pickedCourseIds ?? availableCourses.map((c) => c.id));
    if (checked) next.add(id);
    else next.delete(id);
    setPickedCourseIds(next);
  };

  const selectedCount = pickedCourseIds
    ? availableCourses.filter((c) => pickedCourseIds.has(c.id)).length
    : availableCourses.length;

  // Program/semester change resets to "all selected" via wrappers (no effects).
  // A stale proposal from the previous selection must not survive a switch.
  const clearProposalState = (): void => {
    setProposal(null);
    setGenError(null);
    setApplyResult(null);
    setApplyError(null);
  };
  const changeProgram = (v: string): void => {
    setProgramChoice(v);
    setPickedCourseIds(null);
    clearProposalState();
  };
  const changeSemester = (v: string): void => {
    setSemester(v);
    setPickedCourseIds(null);
    clearProposalState();
  };

  /* -------- proposal + apply state -------- */
  const [generating, setGenerating] = useState(false);
  const [proposal, setProposal] = useState<TimetableProposal | null>(null);
  const [genError, setGenError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [applyResult, setApplyResult] = useState<ApplyResult | null>(null);
  const [applyError, setApplyError] = useState<{
    message: string;
    conflicts: ConflictItem[];
  } | null>(null);

  const generate = useCallback(async () => {
    if (!programId) return;
    setGenerating(true);
    setGenError(null);
    setApplyError(null);
    setApplyResult(null);
    setProposal(null);
    try {
      const body = {
        programId,
        semester: Number(semester),
        courses: availableCourses
          .filter((c) => (pickedCourseIds ? pickedCourseIds.has(c.id) : true))
          .map((c) => c.id),
      };
      const data = await apiPost<TimetableProposal>("/api/department/timetable", body);
      setProposal(data);
    } catch (err) {
      setGenError(errMsg(err));
    } finally {
      setGenerating(false);
    }
  }, [programId, semester, availableCourses, pickedCourseIds]);

  /**
   * PUT goes through a tiny local fetch (same conventions as api-client:
   * same-origin credentials + JSON envelope) so the structured 409 payload
   * (`conflicts[]`) stays available for the inline error panel — the shared
   * helper collapses non-2xx responses into a plain Error.
   */
  const apply = useCallback(async () => {
    if (!proposal || proposal.placements.length === 0) return;
    setApplying(true);
    setApplyError(null);
    try {
      const res = await fetch("/api/department/timetable", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          programId: proposal.programId,
          semester: proposal.semester,
          placements: proposal.placements,
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | (ApiResponse<ApplyResult> & { conflicts?: ConflictItem[] })
        | null;
      if (!res.ok || !json || !json.success) {
        if (res.status === 401) {
          throw new Error("Session expired — please sign in again.");
        }
        setApplyError({
          message: json?.error ?? `Request failed (${res.status})`,
          conflicts: json?.conflicts ?? [],
        });
        return;
      }
      const data = json.data as ApplyResult;
      setApplyResult(data);
      setProposal(null);
      toast({
        title: "Timetable applied",
        description: `${data.created} class${data.created === 1 ? "" : "es"} created${
          data.skipped.length > 0 ? `, ${data.skipped.length} skipped` : ""
        }.`,
      });
      onApplied?.();
    } catch (err) {
      setApplyError({ message: errMsg(err), conflicts: [] });
    } finally {
      setApplying(false);
    }
  }, [proposal, onApplied]);

  /* -------- derived grid data -------- */
  const gridSlots = useMemo(
    () => slots.filter((s) => s.isActive).sort((a, b) => a.slotOrder - b.slotOrder),
    [slots]
  );

  const selectedProgram = programs.find((p) => p.id === programId) ?? null;

  const chipFor = (day: string, slotId: string): ProposedPlacement | null =>
    proposal?.placements.find((p) => p.dayOfWeek === day && p.timeSlotId === slotId) ?? null;

  const continuationFor = (day: string, slotId: string): ProposedPlacement | null =>
    proposal?.placements.find((p) => p.dayOfWeek === day && p.endTimeSlotId === slotId) ?? null;

  /* ---------------- render ---------------- */

  return (
    <Card className="gap-4">
      <CardHeader>
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            <CalendarDays className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <CardTitle className="text-base sm:text-lg">Smart Timetable Generator</CardTitle>
            <CardDescription className="text-xs sm:text-sm">
              Auto-arrange a conflict-free weekly routine for a batch. You review the
              proposal first — nothing is written until you apply it.
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {loading ? (
          <div className="space-y-3" aria-busy="true" aria-label="Loading generator data">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-9 w-40" />
          </div>
        ) : loadError ? (
          <div className="flex flex-col items-start gap-3 rounded-lg border border-rose-200 bg-rose-50 p-4 dark:border-rose-900 dark:bg-rose-950/30">
            <p className="flex items-center gap-2 text-sm font-medium text-rose-700 dark:text-rose-300">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              {loadError}
            </p>
            <Button size="sm" variant="outline" onClick={() => void load()}>
              Try again
            </Button>
          </div>
        ) : programs.length === 0 ? (
          <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            No active programs yet. Create a program first — the generator arranges the
            courses of one program and semester at a time.
          </div>
        ) : (
          <>
            {/* ---------- configuration ---------- */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Program</Label>
                <Select value={programId} onValueChange={changeProgram}>
                  <SelectTrigger aria-label="Select program" className="w-full">
                    <SelectValue placeholder="Select program" />
                  </SelectTrigger>
                  <SelectContent>
                    {programs.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Semester</Label>
                <Select value={semester} onValueChange={changeSemester}>
                  <SelectTrigger aria-label="Select semester" className="w-full">
                    <SelectValue placeholder="Select semester" />
                  </SelectTrigger>
                  <SelectContent>
                    {Array.from({ length: 8 }, (_, i) => i + 1).map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        Semester {n}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* ---------- course checklist ---------- */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-medium text-muted-foreground">
                  Courses ({selectedCount}/{availableCourses.length} selected)
                </Label>
                <div className="flex gap-1.5">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    onClick={() => setPickedCourseIds(null)}
                    disabled={availableCourses.length === 0}
                  >
                    All
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    onClick={() =>
                      setPickedCourseIds(new Set(availableCourses.map((c) => c.id)))
                    }
                    disabled={availableCourses.length === 0}
                  >
                    None
                  </Button>
                </div>
              </div>
              {availableCourses.length === 0 ? (
                <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
                  No active courses for {selectedProgram?.shortName ?? "this program"} —
                  semester {semester}. Add courses or pick another semester.
                </p>
              ) : (
                <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border p-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:w-1.5">
                  {availableCourses.map((c) => (
                    <label
                      key={c.id}
                      className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-muted/60"
                    >
                      <Checkbox
                        checked={isSelected(c.id)}
                        onCheckedChange={(v) => toggleCourse(c.id, v === true)}
                        aria-label={`Include ${c.code}`}
                      />
                      <span className="font-semibold">{c.code}</span>
                      <span className="min-w-0 flex-1 truncate text-muted-foreground">
                        {c.name}
                      </span>
                      <Badge
                        variant="outline"
                        className={
                          c.type === "lab"
                            ? "shrink-0 border-amber-300 text-amber-700 dark:border-amber-900 dark:text-amber-300"
                            : "shrink-0 border-emerald-300 text-emerald-700 dark:border-emerald-900 dark:text-emerald-300"
                        }
                      >
                        {c.type}
                      </Badge>
                      <span className="w-14 shrink-0 text-right text-xs text-muted-foreground">
                        {c.creditHours}cr
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <Button
              onClick={() => void generate()}
              disabled={generating || !programId || selectedCount === 0}
              className="w-full sm:w-auto"
            >
              {generating ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Wand2 className="h-4 w-4" aria-hidden="true" />
              )}
              {generating ? "Generating…" : "Generate proposal"}
            </Button>

            {genError && (
              <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                {genError}
              </div>
            )}

            {/* ---------- proposal ---------- */}
            {proposal && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25 }}
                className="space-y-4"
                aria-label="Generated timetable proposal"
              >
                {/* stats row */}
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary" data-testid="classes-planned">
                    {proposal.stats.classesPlanned} classes planned
                  </Badge>
                  <Badge variant="secondary">{proposal.stats.daysUsed} days used</Badge>
                  <Badge variant="secondary">
                    {proposal.stats.coursesRequested} courses requested
                  </Badge>
                  {proposal.stats.violations === 0 ? (
                    <Badge className="border-transparent bg-emerald-600 text-white">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      0 conflicts
                    </Badge>
                  ) : (
                    <Badge variant="destructive">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      {proposal.stats.violations} conflicts
                    </Badge>
                  )}
                  {proposal.stats.teacherLoad.map((t) => (
                    <Badge
                      key={t.teacherId}
                      variant="outline"
                      className="text-muted-foreground"
                      title={t.teacherName}
                    >
                      {shortTeacherName(t.teacherName)}: {t.classes}
                    </Badge>
                  ))}
                </div>

                {/* weekly grid */}
                <div className="overflow-x-auto rounded-xl border">
                  <Table className="min-w-[640px] text-xs sm:min-w-[760px] sm:text-sm">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="sticky left-0 z-10 w-24 bg-muted/95 backdrop-blur sm:w-32">
                          Time
                        </TableHead>
                        {DAYS_OF_WEEK.map((d) => (
                          <TableHead key={d} className="text-center">
                            {DAY_LABELS[d]}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {gridSlots.map((slot) => (
                        <TableRow
                          key={slot.id}
                          className={
                            slot.isBreak ? "bg-muted/40 text-muted-foreground" : undefined
                          }
                        >
                          <TableCell className="sticky left-0 z-10 bg-card align-middle backdrop-blur">
                            <p className="text-[11px] font-semibold leading-tight sm:text-xs">
                              {slot.startTime}
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              {slot.isBreak ? "Break" : slot.label}
                            </p>
                          </TableCell>
                          {DAYS_OF_WEEK.map((day) => {
                            const chip = chipFor(day, slot.id);
                            const cont = continuationFor(day, slot.id);
                            return (
                              <TableCell
                                key={`${day}-${slot.id}`}
                                className={
                                  slot.isBreak
                                    ? "bg-muted/30 p-1 align-top"
                                    : "p-1 align-top"
                                }
                              >
                                {chip && (
                                  <div
                                    className={`rounded-md px-1.5 py-1 ${CHIP_CLASS[chip.courseType]}`}
                                    title={`${chip.courseName} · ${chip.teacherName} · ${chip.startTime}–${chip.endTime}`}
                                  >
                                    <p className="font-bold leading-tight">{chip.courseCode}</p>
                                    <p className="truncate text-[10px] leading-tight opacity-80 sm:text-[11px]">
                                      {chip.roomNumber} · {shortTeacherName(chip.teacherName)}
                                      {chip.courseType === "lab" ? " · 2-period" : ""}
                                    </p>
                                  </div>
                                )}
                                {!chip && cont && (
                                  <div className="rounded-md border border-dashed px-1.5 py-1 text-[10px] text-muted-foreground">
                                    <span className="font-semibold">{cont.courseCode}</span> lab
                                    cont.
                                  </div>
                                )}
                              </TableCell>
                            );
                          })}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                {/* unplaced list */}
                {proposal.unplaced.length > 0 && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/30">
                    <p className="flex items-center gap-2 text-sm font-semibold text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                      {proposal.unplaced.length} course
                      {proposal.unplaced.length === 1 ? "" : "s"} could not be fully placed
                    </p>
                    <ul className="mt-2 space-y-1">
                      {proposal.unplaced.map((u, i) => (
                        <li
                          key={`${u.courseCode}-${i}`}
                          className="text-xs text-amber-800 dark:text-amber-200"
                        >
                          <span className="font-bold">{u.courseCode}</span> — {u.reason}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-400">
                      Everything else was arranged. Place the listed courses manually or
                      free up rooms/slots, then generate again.
                    </p>
                  </div>
                )}

                {/* apply */}
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    onClick={() => void apply()}
                    disabled={
                      applying ||
                      proposal.placements.length === 0
                    }
                  >
                    {applying ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    )}
                    {applying
                      ? "Applying…"
                      : `Apply to timetable (${proposal.placements.length} classes)`}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setProposal(null);
                      setGenError(null);
                    }}
                    disabled={applying}
                  >
                    Discard
                  </Button>
                  <span className="text-xs text-muted-foreground">
                    Applying creates {proposal.placements.length} schedule row
                    {proposal.placements.length === 1 ? "" : "s"} atomically. Existing manual
                    schedules are never modified.
                  </span>
                </div>

                {applyError && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 dark:border-rose-900 dark:bg-rose-950/30">
                    <p className="flex items-center gap-2 text-sm font-semibold text-rose-700 dark:text-rose-300">
                      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                      {applyError.message}
                    </p>
                    {applyError.conflicts.length > 0 && (
                      <ul className="mt-2 space-y-1">
                        {applyError.conflicts.map((c) => (
                          <li
                            key={`${c.index}-${c.courseCode}`}
                            className="text-xs text-rose-700 dark:text-rose-200"
                          >
                            <span className="font-bold">{c.courseCode}</span> — {c.reason}
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="mt-2 text-[11px] text-rose-600 dark:text-rose-400">
                      Nothing was saved. Regenerate the proposal to get a plan against the
                      current timetable.
                    </p>
                  </div>
                )}
              </motion.div>
            )}

            {/* ---------- success result ---------- */}
            {applyResult && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25 }}
                className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/30"
                role="status"
              >
                <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {applyResult.created} class{applyResult.created === 1 ? "" : "es"} created
                  {applyResult.skipped.length > 0
                    ? `, ${applyResult.skipped.length} skipped`
                    : " on the timetable"}
                </p>
                {applyResult.skipped.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {applyResult.skipped.map((s, i) => (
                      <li
                        key={`${s.courseCode}-${i}`}
                        className="text-xs text-emerald-800 dark:text-emerald-200"
                      >
                        <span className="font-bold">{s.courseCode}</span> — {s.reason}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-2 text-[11px] text-emerald-700 dark:text-emerald-400">
                  The weekly timetable for this batch is live. Generate a new proposal any
                  time — already-placed classes are detected and skipped.
                </p>
              </motion.div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
