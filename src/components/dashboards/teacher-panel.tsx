"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { motion } from "framer-motion";
import {
 AlertTriangle,
 BarChart3,
 BookOpen,
 Building2,
 CalendarClock,
 CalendarDays,
 CheckCheck,
 ChevronDown,
 ChevronRight,
 RefreshCw,
 ClipboardCheck,
 ClipboardList,
 Clock,
 Download,
 GraduationCap,
 TriangleAlert,
 History,
 Inbox,
 ListChecks,
 Loader2,
 MapPin,
 Megaphone,
 MousePointerClick,
 Paperclip,
 Pencil,
 Pin,
 Plus,
 Save,
 Send,
 Trash2,
 TrendingUp,
 UserCheck,
 Users,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api-client";
import { letterTone } from "@/lib/format";
import { bdDaysAgoISO, bdNearestMeetingISO, bdTodayISO, bdWeekday, daysUntilDate } from "@/lib/date-bd";
import { percentToGrade } from "@/lib/grades";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";
import { timeAgo } from "@/components/shared/notification-bell";
import { QRAttendanceCard } from "@/components/dashboards/qr-attendance-card";
import { ClassActionDialog } from "@/components/dashboards/class-action-dialog";
import { AttendanceSheetCard } from "@/components/dashboards/attendance-sheet-card";
import { RoomFinder } from "@/components/dashboards/teacher-room-finder";
import ExamManagerCard from "@/components/dashboards/exam-manager-card";
import { AiNoticeComposer } from "@/components/shared/ai-notice-composer";
import AskHubCard from "@/components/shared/ask-hub-card";
import {
 TeacherStudentsTab,
 type StudentsScopeState,
} from "@/components/dashboards/teacher-students-tab";
import {
 TeacherDocumentsTab,
 type DocumentsScopeState,
} from "@/components/dashboards/teacher-documents-tab";
import {
 ChangeTypeBadge,
 CategoryBadge,
 DASHBOARD_SECTIONS,
 EmptyState,
 ExamTypeBadge,
 GRADIENT_BTN,
 MOBILE_TABS_LIST,
 MOBILE_TABS_FADE,
 MOBILE_TAB_TRIGGER,
 PanelLoader,
 SectionCard,
 StatCard,
 TimetableGrid,
} from "@/components/dashboards/dashboard-shared";
import {
 CHART_COLORS,
 ChartCard,
 HBarChart,
 StatPill,
 VBarChart,
} from "@/components/dashboards/analytics-charts";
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
import { Separator } from "@/components/ui/separator";
import {
 Table,
 TableBody,
 TableCell,
 TableHead,
 TableHeader,
 TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import type {
 AssignmentDTO,
 CourseDTO,
 NoticeDTO,
 ResultDTO,
 RoomDTO,
 ScheduleChangeDTO,
 ScheduleDTO,
 TimeSlotDTO,
} from "@/types";
import { DAYS_OF_WEEK, DAY_LABELS } from "@/types";

/* ============================================================
 TeacherPanel — "Aurora Royale" teacher cockpit
 Tabs: My Schedule · Attendance · Class Changes · Students ·
 Assignments · Results · Notices · Documents · Insights
============================================================ */

type ResultRow = ResultDTO & {
 student: { fullName: string; rollNumber: string | null; studentIdNumber: string };
};
type StudentRow = { id: string; fullName: string; rollNumber: string | null; studentIdNumber: string };
type AssignmentRow = AssignmentDTO & { course?: { code: string; name: string } };
type ChangeFormType = "cancelled" | "rescheduled" | "room_changed" | "time_changed" | "extra_class";

/* Phase 2 (D17-18) — teacher grading: GET /api/teacher/submissions response.
   Roster rows joined with each student's submission (null = not submitted). */
type SubmissionDetail = {
 id: string;
 text: string | null;
 fileName: string | null;
 fileURL: string | null; /* data URL */
 submittedAt: string;
 resubmitted: boolean;
 grade: number | null;
 feedback: string | null;
 gradedByName: string | null;
 gradedAt: string | null;
 isLate: boolean;
};
type SubmissionsRow = {
 studentId: string;
 studentName: string;
 rollNumber: string | null;
 studentIdNumber: string | null;
 photoURL: string | null;
 submission: SubmissionDetail | null;
};
type SubmissionsResponse = {
 assignment: { id: string; title: string; dueDate: string | null; maxMarks: number | null; courseCode: string };
 rows: SubmissionsRow[];
 submittedCount: number;
 rosterCount: number;
};
type GradeSubmissionResponse = {
 submission: { id: string; grade: number | null; feedback: string | null; gradedByName: string | null; gradedAt: string | null };
};

const EXAM_LABELS: Record<string, string> = { ct1: "CT-1", ct2: "CT-2", midterm: "Midterm", final: "Final" };

/* Attendance status options — compact segmented control */
const ATT_OPTIONS = [
 { value: "present", label: "Present", active: "bg-emerald-600 text-white", idle: "text-emerald-700 dark:text-emerald-300" },
 { value: "absent", label: "Absent", active: "bg-rose-600 text-white", idle: "text-rose-700 dark:text-rose-300" },
 { value: "late", label: "Late", active: "bg-amber-500 text-white", idle: "text-amber-700 dark:text-amber-300" },
 { value: "excused", label: "Excused", active: "bg-slate-600 text-white", idle: "text-slate-600 dark:text-slate-300" },
] as const;

/* Subtle framer-motion entrance: fade + 12px slide, staggered */
function FadeIn({ index = 0, className, children }: { index?: number; className?: string; children: ReactNode }) {
 return (
 <motion.div
 initial={{ opacity: 0, y: 12 }}
 animate={{ opacity: 1, y: 0 }}
 transition={{ delay: Math.min(index * 0.05, 0.5), duration: 0.3 }}
 className={className}
 >
 {children}
 </motion.div>
 );
}

/* Styled long-list scroller */
const SCROLL =
 "max-h-96 overflow-y-auto pr-1 [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#2D4F35]/30 dark:[&::-webkit-scrollbar-thumb]:bg-[#4A7C58]/40";

function errMsg(err: unknown): string {
 return err instanceof Error ? err.message : "Something went wrong. Please try again.";
}

/* The university runs on Asia/Dhaka time — the schedule "today", the
   next-class highlight and change effective-dates all use it, so the
   dashboard stays consistent no matter where the teacher travels.
   bdTodayISO/bdWeekday come from @/lib/date-bd (single implementation). */
const DHAKA_TZ = "Asia/Dhaka";

/** A schedule change is "live" only once its effective date has arrived. */
function isChangeEffective(effectiveDate: string): boolean {
 return effectiveDate.slice(0, 10) <= bdTodayISO();
}

function fmtDate(value: string): string {
 const d = new Date(value.length === 10 ? `${value}T00:00:00` : value);
 if (Number.isNaN(d.getTime())) return value;
 return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function dayLabel(day: string | null): string | null {
 if (!day) return null;
 return (DAY_LABELS as Record<string, string>)[day] ?? day;
}

/** "→ Fri 10:00 · Room 302" style summary of where a change moves the class. */
function changeTargetSuffix(c: ScheduleChangeDTO | null | undefined): string | null {
 if (!c || c.changeType === "cancelled") return null;
 const parts: string[] = [];
 if (c.changeType !== "room_changed") {
 const day = c.newDay ? dayLabel(c.newDay) : null;
 if (day) parts.push(day);
 if (c.newStartTime) parts.push(c.newStartTime);
 }
 if (c.newRoomNumber) parts.push(`Room ${c.newRoomNumber}`);
 return parts.length > 0 ? `→ ${parts.join(" · ")}` : null;
}

function hhmmToMinutes(t: string): number {
 const [h, m] = t.split(":").map(Number);
 return (h || 0) * 60 + (m || 0);
}

function dueChip(due: string | null): { text: string; cls: string } {
 if (!due) return { text: "No due date", cls: "bg-muted text-muted-foreground" };
 // Day-diff comes from the Dhaka calendar (daysUntilDate), not the
 // browser clock — labels match the student dashboard exactly. The
 // date part is sliced so both "YYYY-MM-DD" and full ISO timestamps
 // ("…T00:00:00.000Z") resolve to the same calendar day.
 const diff = daysUntilDate(due.slice(0, 10));
 if (Number.isNaN(diff)) return { text: due, cls: "bg-muted text-muted-foreground" };
 const text =
 diff < 0 ? "Overdue" : diff === 0 ? "Due today" : diff === 1 ? "Due tomorrow" : `Due in ${diff}d`;
 const cls =
 diff < 0
 ? "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
 : diff <= 3
 ? "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
 : "bg-muted text-muted-foreground";
 return { text: `${text} · ${fmtDate(due)}`, cls };
}

function parseMarks(raw: string): number | null {
 const t = raw.trim();
 if (t === "") return null;
 const n = Number(t);
 return Number.isNaN(n) ? null : n;
}

export function TeacherPanel({
 tab,
 onTabChange,
}: {
 /** Active section — mirrors the ?tab= URL param (sidebar rail). */
 tab?: string;
 onTabChange?: (tab: string) => void;
}) {
 const user = useAuthStore((s) => s.user);
 const mounted = useMountedFlag();

 /* ---------------- overview data ---------------- */
 const [loading, setLoading] = useState(true);
 const [overviewError, setOverviewError] = useState<string | null>(null);
 const [schedules, setSchedules] = useState<ScheduleDTO[]>([]);
 const [courses, setCourses] = useState<CourseDTO[]>([]);
 const [changes, setChanges] = useState<ScheduleChangeDTO[]>([]);
 const [rooms, setRooms] = useState<RoomDTO[]>([]);
 const [timeSlots, setTimeSlots] = useState<TimeSlotDTO[]>([]);
 const [stats, setStats] = useState({ totalClasses: 0, todayClasses: 0, totalCourses: 0, myStudents: 0 });
 const [activeTab, setActiveTab] = useState("schedule");
 /* URL-driven section wins when valid (sidebar rail navigation);
    in-page pill clicks fall back to local state and sync the URL. */
 const effectiveTab =
 tab && DASHBOARD_SECTIONS.teacher.some((s) => s.value === tab)
 ? tab
 : activeTab;

 /* ---------------- Students / Documents scope (lifted) ----------------
 Kept here so switching between tabs doesn't wipe the teacher's
 course/program selection, search text or row selection — the tabs
 themselves keep doing the data fetching. */
 const [studentsScope, setStudentsScope] = useState<StudentsScopeState>({
 scopeMode: "course",
 courseId: "",
 programId: "",
 semester: "1",
 search: "",
 selectedIds: [],
 });
 const patchStudentsScope = useCallback((patch: Partial<StudentsScopeState>) => {
 setStudentsScope((prev) => ({ ...prev, ...patch }));
 }, []);
 const [documentsScope, setDocumentsScope] = useState<DocumentsScopeState>({
 studentCourseId: "",
 matrixScheduleId: "",
 dayScheduleId: "",
 dayDate: "",
 resultsCourseId: "",
 });
 const patchDocumentsScope = useCallback((patch: Partial<DocumentsScopeState>) => {
 setDocumentsScope((prev) => ({ ...prev, ...patch }));
 }, []);

 /* ---------------- insights (Day 42, lazy-loaded) ---------------- */
 interface TeacherInsights {
 hasData: boolean;
 totalEntries: number;
 courseCount: number;
 assignmentCount: number;
 weeklyLoad: { label: string; value: number }[];
 courseStats: {
 courseId: string;
 courseCode: string;
 courseName: string;
 creditHours: number;
 totalEntries: number;
 avgPct: number;
 grade: string;
 gpaPoint: number;
 examBreakdown: { examType: string; count: number; avgPct: number }[];
 topStudents: { name: string; roll: string | null; avgPct: number }[];
 atRiskStudents: { name: string; roll: string | null; avgPct: number }[];
 }[];
 upcomingAssignments: { id: string; title: string; dueDate: string | null }[];
 }
 const [insights, setInsights] = useState<TeacherInsights | null>(null);
 const [insightsLoading, setInsightsLoading] = useState(false);
 /* Load failure vs "still loading" — without this the deep-link effect
 would refire on every failure (infinite refetch + toast spam). */
 const [insightsError, setInsightsError] = useState<string | null>(null);
 const loadInsights = useCallback(async () => {
 setInsightsLoading(true);
 try {
 const data = await apiGet<TeacherInsights>("/api/teacher/insights");
 setInsights(data);
 setInsightsError(null);
 } catch (err) {
 setInsightsError(errMsg(err));
 toast({ title: "Failed to load insights", description: errMsg(err), variant: "destructive" });
 } finally {
 setInsightsLoading(false);
 }
 }, []);

 /* ---------------- attendance (role capability loop) ---------------- */
 interface AttScheduleInfo {
 id: string;
 courseId: string;
 courseCode: string;
 courseName: string;
 startTime: string;
 endTime: string;
 dayOfWeek: string;
 semester: number;
 }
 const [attScheduleId, setAttScheduleId] = useState("");
 const [attDate, setAttDate] = useState(bdTodayISO());
 const [attSchedule, setAttSchedule] = useState<AttScheduleInfo | null>(null);
 const [attStudents, setAttStudents] = useState<StudentRow[]>([]);
 const [attStatuses, setAttStatuses] = useState<Record<string, string>>({});
 const [attRecentDates, setAttRecentDates] = useState<string[]>([]);
 const [attBatchCounts, setAttBatchCounts] = useState<{ semester: number; count: number }[]>([]);
 const [attLoading, setAttLoading] = useState(false);
 const [attSaving, setAttSaving] = useState(false);
 /* Bumped whenever attendance data changes (manual save, QR finalize)
    so the Master Attendance Sheet re-reads itself. */
 const [sheetRefresh, setSheetRefresh] = useState(0);
 /* Request-sequence guard: switching class/date fires overlapping loads —
    only the newest response may touch state (stale-response race guard). */
 const attReqSeq = useRef(0);

 const loadAttendance = useCallback(async (scheduleId: string, date: string) => {
 if (!scheduleId) {
 attReqSeq.current += 1; // invalidate any in-flight fetch
 setAttStudents([]);
 setAttStatuses({});
 setAttSchedule(null);
 setAttRecentDates([]);
 setAttBatchCounts([]);
 return;
 }
 const seq = ++attReqSeq.current;
 setAttLoading(true);
 try {
 const data = await apiGet<{
 schedule: AttScheduleInfo;
 students: StudentRow[];
 existing: Record<string, string>;
 markedCount: number;
 recentDates: string[];
 batchCounts?: { semester: number; count: number }[];
 }>(`/api/teacher/attendance?scheduleId=${encodeURIComponent(scheduleId)}&date=${encodeURIComponent(date)}`);
 if (seq !== attReqSeq.current) return; // stale — a newer load superseded it
 setAttSchedule(data.schedule);
 setAttStudents(data.students);
 setAttStatuses({ ...data.existing });
 setAttRecentDates(data.recentDates ?? []);
 setAttBatchCounts(data.batchCounts ?? []);
 } catch (err) {
 if (seq !== attReqSeq.current) return;
 toast({ title: "Failed to load roster", description: errMsg(err), variant: "destructive" });
 } finally {
 if (seq === attReqSeq.current) setAttLoading(false);
 }
 }, []);

 useEffect(() => {
 void loadAttendance(attScheduleId, attDate);
 }, [attScheduleId, attDate, loadAttendance]);

 const attSummary = useMemo(() => {
 const counts = { present: 0, absent: 0, late: 0, excused: 0 };
 let unmarked = 0;
 for (const st of attStudents) {
 const s = attStatuses[st.id];
 if (!s) unmarked++;
 else if (s in counts) counts[s as keyof typeof counts]++;
 }
 return { ...counts, unmarked };
 }, [attStudents, attStatuses]);

 function setAllStatus(status: string) {
 const next: Record<string, string> = {};
 for (const st of attStudents) next[st.id] = status;
 setAttStatuses(next);
 }

 async function saveAttendance() {
 if (!attScheduleId) return;
 const entries = attStudents
 .map((st) => ({ studentId: st.id, status: attStatuses[st.id] ?? "" }))
 .filter((e) => e.status !== "");
 if (entries.length === 0) {
 toast({
 title: "Nothing to save",
 description: "Mark at least one student present, absent, late or excused.",
 variant: "destructive",
 });
 return;
 }
 setAttSaving(true);
 try {
 const data = await apiPost<{ saved: number; absentNotified: number }>("/api/teacher/attendance", {
 scheduleId: attScheduleId,
 date: attDate,
 entries,
 });
 toast({
 title: "Attendance saved",
 description: `${data.saved ?? entries.length} students marked${data.absentNotified ? ` · ${data.absentNotified} absent alert${data.absentNotified === 1 ? "" : "s"} sent` : ""}.`,
 });
 void loadAttendance(attScheduleId, attDate);
 setSheetRefresh((n) => n + 1);
 } catch (err) {
 toast({ title: "Failed to save attendance", description: errMsg(err), variant: "destructive" });
 } finally {
 setAttSaving(false);
 }
 }

 /* ---------------- my notices (teacher publishes) ---------------- */
 const [myNotices, setMyNotices] = useState<NoticeDTO[] | null>(null);
 const [myNoticesLoading, setMyNoticesLoading] = useState(false);
 /* Load failure vs "still loading" — without this the deep-link effect
 would refire on every failure (infinite refetch + toast spam). */
 const [noticesError, setNoticesError] = useState<string | null>(null);
 const [noticeOpen, setNoticeOpen] = useState(false);
 const [nTitle, setNTitle] = useState("");
 const [nContent, setNContent] = useState("");
 const [nCategory, setNCategory] = useState("general");
 const [nAudience, setNAudience] = useState("all");
 const [nCourseId, setNCourseId] = useState("none");
 const [nPinned, setNPinned] = useState(false);
 const [nSubmitting, setNSubmitting] = useState(false);
 const [noticeDeleteId, setNoticeDeleteId] = useState<string | null>(null);
 const [noticeDeleting, setNoticeDeleting] = useState(false);

 const loadMyNotices = useCallback(async () => {
 setMyNoticesLoading(true);
 try {
 const data = await apiGet<{ notices: NoticeDTO[] }>("/api/teacher/notices");
 setMyNotices(data.notices);
 setNoticesError(null);
 } catch (err) {
 setNoticesError(errMsg(err));
 toast({ title: "Failed to load your notices", description: errMsg(err), variant: "destructive" });
 } finally {
 setMyNoticesLoading(false);
 }
 }, []);

 async function submitNotice(e: FormEvent<HTMLFormElement>) {
 e.preventDefault();
 if (!nTitle.trim() || !nContent.trim()) {
 toast({ title: "Missing information", description: "Title and content are required.", variant: "destructive" });
 return;
 }
 setNSubmitting(true);
 try {
 const body: Record<string, unknown> = {
 title: nTitle.trim(),
 content: nContent.trim(),
 category: nCategory,
 audience: nAudience,
 isPinned: nPinned,
 };
 if (nCourseId !== "none") body.courseId = nCourseId;
 const data = await apiPost<{ notified: number }>("/api/teacher/notices", body);
 toast({ title: "Notice published", description: `Notified ${data.notified ?? 0} people.` });
 setNTitle("");
 setNContent("");
 setNCategory("general");
 setNAudience("all");
 setNCourseId("none");
 setNPinned(false);
 setMyNotices(null); // force reload on next visit
 void loadMyNotices();
 } catch (err) {
 toast({ title: "Couldn't publish notice", description: errMsg(err), variant: "destructive" });
 } finally {
 setNSubmitting(false);
 }
 }

 async function confirmNoticeDelete() {
 if (!noticeDeleteId) return;
 setNoticeDeleting(true);
 try {
 await apiDelete<{ deleted: boolean }>(`/api/teacher/notices?id=${encodeURIComponent(noticeDeleteId)}`);
 setMyNotices((prev) => prev?.filter((n) => n.id !== noticeDeleteId) ?? null);
 toast({ title: "Notice deleted", description: "The notice has been removed." });
 setNoticeDeleteId(null);
 } catch (err) {
 toast({ title: "Failed to delete notice", description: errMsg(err), variant: "destructive" });
 } finally {
 setNoticeDeleting(false);
 }
 }

 const handleTabChange = useCallback(
 (v: string) => {
 setActiveTab(v);
 onTabChange?.(v);
 if (v === "insights" && !insights && !insightsLoading && !insightsError) void loadInsights();
 if (v === "notices" && myNotices === null && !myNoticesLoading && !noticesError) void loadMyNotices();
 },
 [insights, insightsLoading, insightsError, loadInsights, myNotices, myNoticesLoading, noticesError, loadMyNotices, onTabChange]
 );

 /* Deep links (sidebar rail URL navigation, ?tab=insights) skip
    handleTabChange — drive the lazy loads off effectiveTab directly so
    the tab never shows the stale "open this tab again" placeholder.
    A previous failure blocks the auto-retry; the rendered error card's
    Retry button is the way back in. */
 useEffect(() => {
 if (effectiveTab === "insights" && !insights && !insightsLoading && !insightsError) void loadInsights();
 if (effectiveTab === "notices" && myNotices === null && !myNoticesLoading && !noticesError) void loadMyNotices();
 }, [effectiveTab, insights, insightsLoading, insightsError, loadInsights, myNotices, myNoticesLoading, noticesError, loadMyNotices]);

 const loadOverview = useCallback(async () => {
 setLoading(true);
 try {
 const data = await apiGet<{
 schedules: ScheduleDTO[];
 courses: CourseDTO[];
 changes: ScheduleChangeDTO[];
 rooms: RoomDTO[];
 timeSlots: TimeSlotDTO[];
 stats: { totalClasses: number; todayClasses: number; totalCourses: number; myStudents: number };
 }>("/api/teacher/overview");
 setSchedules(data.schedules);
 setCourses(data.courses);
 setChanges(data.changes);
 setRooms(data.rooms ?? []);
 setTimeSlots(data.timeSlots ?? []);
 setStats(
 data.stats ?? {
 totalClasses: data.schedules.length,
 todayClasses: 0,
 totalCourses: data.courses.length,
 myStudents: 0,
 }
 );
 setOverviewError(null);
 } catch (err) {
 // Surfaced as a retryable error card (not the misleading "No classes
 // scheduled" empty states) — see the overviewError render below.
 setOverviewError(errMsg(err));
 toast({ title: "Failed to load dashboard", description: errMsg(err), variant: "destructive" });
 } finally {
 setLoading(false);
 }
 }, []);

 useEffect(() => {
 void loadOverview();
 }, [loadOverview]);

 /* ---------------- derived: synthetic timetable ----------------
 Overview schedules carry startTime/endTime but no resolvable
 timeSlotId, so we build synthetic slots (id = startTime) and
 remap each schedule's timeSlotId onto its startTime so the
 shared TimetableGrid rows line up. */
 const syntheticSlots = useMemo<TimeSlotDTO[]>(() => {
 const seen = new Map<string, TimeSlotDTO>();
 for (const s of schedules) {
 if (!seen.has(s.startTime)) {
 seen.set(s.startTime, {
 id: s.startTime,
 departmentId: "",
 label: s.startTime,
 startTime: s.startTime,
 endTime: s.endTime,
 slotOrder: 0,
 isBreak: false,
 isActive: true,
 });
 }
 }
 return Array.from(seen.values())
 .sort((a, b) => a.startTime.localeCompare(b.startTime))
 .map((slot, i) => ({ ...slot, slotOrder: i }));
 }, [schedules]);

 const gridSchedules = useMemo(
 () => schedules.map((s) => ({ ...s, timeSlotId: s.startTime })),
 [schedules]
 );

 const today = bdWeekday();
 const todayStr = bdTodayISO();
 const todays = useMemo(
 () =>
 schedules
 .filter((s) => s.dayOfWeek === today)
 .sort((a, b) => a.startTime.localeCompare(b.startTime)),
 [schedules, today]
 );

 /* Courses actually taught by this teacher — the overview returns the
    whole department catalogue, so counting distinct courses from the
    timetable keeps the stat honest. */
 const assignedCourseCount = useMemo(
 () => new Set(schedules.map((s) => s.courseId)).size,
 [schedules]
 );

 /* Greeting + header date follow the Asia/Dhaka clock (DHAKA_TZ), not
 the visitor's browser — they must match the Dhaka weekday used for
 "Today's Classes", or a teacher abroad sees a foreign greeting/date
 above a Dhaka-day schedule. */
 const greeting = (() => {
 const h = Number(
 new Intl.DateTimeFormat("en-US", { timeZone: DHAKA_TZ, hour: "numeric", hourCycle: "h23" })
 .formatToParts(new Date())
 .find((p) => p.type === "hour")?.value
 );
 if (h < 12) return "Good morning";
 if (h < 17) return "Good afternoon";
 return "Good evening";
 })();

 /* ---------------- class change form ---------------- */
 const [ccScheduleId, setCcScheduleId] = useState("");
 const [ccType, setCcType] = useState<ChangeFormType>("cancelled");
 const [ccDay, setCcDay] = useState("");
 const [ccSlot, setCcSlot] = useState("keep"); // "keep" | timeSlotId
 const [ccRoom, setCcRoom] = useState("keep"); // "keep" | roomId
 const [ccDate, setCcDate] = useState(() => bdTodayISO());
 const [ccReason, setCcReason] = useState("");
 const [ccSubmitting, setCcSubmitting] = useState(false);

 const ccSchedule = useMemo(
 () => schedules.find((s) => s.id === ccScheduleId) ?? null,
 [schedules, ccScheduleId]
 );
 const showDay = ccType === "rescheduled" || ccType === "extra_class";
 const showSlot = ccType === "rescheduled" || ccType === "time_changed" || ccType === "extra_class";
 const showRoom = ccType !== "cancelled";
 const slotOptional = ccType === "rescheduled";
 const roomOptional = ccType !== "room_changed";

 async function submitChange(e: FormEvent<HTMLFormElement>) {
 e.preventDefault();
 if (!ccScheduleId) {
 toast({ title: "Pick a class", description: "Select which class you want to change.", variant: "destructive" });
 return;
 }
 if (showDay && !ccDay) {
 toast({ title: "Pick a day", description: "Choose the day for this class change.", variant: "destructive" });
 return;
 }
 if (showSlot && !slotOptional && ccSlot === "keep") {
 toast({ title: "Pick a time slot", description: "Choose the new time slot.", variant: "destructive" });
 return;
 }
 if (showRoom && !roomOptional && ccRoom === "keep") {
 toast({ title: "Pick a new room", description: "Use the free-room finder below to choose a room.", variant: "destructive" });
 return;
 }
 if (!ccReason.trim()) {
 toast({ title: "Reason required", description: "Students will see why the class changed.", variant: "destructive" });
 return;
 }
 setCcSubmitting(true);
 try {
 const body: Record<string, unknown> = {
 scheduleId: ccScheduleId,
 changeType: ccType,
 reason: ccReason.trim(),
 };
 if (ccDate) body.effectiveDate = ccDate;
 if (ccType !== "cancelled") {
 if (showDay) body.newDay = ccDay;
 if (ccSlot !== "keep") body.newTimeSlotId = ccSlot;
 if (ccRoom !== "keep") body.newRoomId = ccRoom;
 }
 const data = await apiPost<{ change: ScheduleChangeDTO; notified: number }>("/api/teacher/class-change", body);
 setChanges((prev) => [data.change, ...prev]);
 toast({ title: "Change announced", description: `Notified ${data.notified ?? 0} students.` });
 setCcType("cancelled");
 setCcDay("");
 setCcSlot("keep");
 setCcRoom("keep");
 setCcReason("");
 } catch (err) {
 toast({ title: "Couldn't submit change", description: errMsg(err), variant: "destructive" });
 } finally {
 setCcSubmitting(false);
 }
 }

 /* ---------------- class action dialog (click a class → manage) ----------------
 One dialog serves the timetable grid, the Today list and the
 All-Classes list. Latest change per schedule powers the status
 badges everywhere, same convention as the department routine. */
 const [actionSchedule, setActionSchedule] = useState<ScheduleDTO | null>(null);
 const [actionOpen, setActionOpen] = useState(false);

 const openClassAction = useCallback((s: ScheduleDTO) => {
 // Resolve the ORIGINAL schedule object: the timetable grid remaps
 // timeSlotId → startTime for row alignment, and the dialog's room
 // finder needs the real timeSlotId or every room would look "Free".
 setActionSchedule(schedules.find((x) => x.id === s.id) ?? s);
 setActionOpen(true);
 }, [schedules]);

 const latestChangeBySchedule = useMemo(() => {
 const m = new Map<string, ScheduleChangeDTO>();
 for (const c of changes) {
 // A future-dated change must NOT restyle its class yet — only
 // changes that are in effect as of today (Dhaka) show badges.
 if (!isChangeEffective(c.effectiveDate)) continue;
 if (!m.has(c.scheduleId)) m.set(c.scheduleId, c);
 }
 return m;
 }, [changes]);

 const activeChangesFor = useCallback(
 (scheduleId: string) =>
 changes.filter((c) => c.scheduleId === scheduleId && isChangeEffective(c.effectiveDate)).slice(0, 5),
 [changes]
 );

 /* Next upcoming class today (Dhaka clock) — subtle highlight below.
    Cancelled classes never count as "next"; if nothing is upcoming
    (or it's ambiguous) the highlight is silently skipped. */
 const nowMinutes = hhmmToMinutes(
 new Intl.DateTimeFormat("en-GB", {
 timeZone: DHAKA_TZ,
 hour: "2-digit",
 minute: "2-digit",
 hourCycle: "h23",
 }).format(new Date())
 );
 const nextClassId = useMemo(() => {
 for (const s of todays) {
 if (latestChangeBySchedule.get(s.id)?.changeType === "cancelled") continue;
 if (hhmmToMinutes(s.startTime) > nowMinutes) return s.id;
 }
 return null;
 }, [todays, latestChangeBySchedule, nowMinutes]);

 function handleClassActionSubmitted(change: ScheduleChangeDTO, notified: number) {
 setChanges((prev) => [change, ...prev]);
 toast({
 title: "Change announced",
 description: `${change.courseCode} · ${change.changeType.replace("_", " ")} — ${notified} student${notified === 1 ? "" : "s"} notified.`,
 });
 }

 /* ---------------- assignments ---------------- */
 const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
 const [assignmentsLoading, setAssignmentsLoading] = useState(false);
 const [assignmentFilter, setAssignmentFilter] = useState("all");
 const [dialogOpen, setDialogOpen] = useState(false);
 const [editingId, setEditingId] = useState<string | null>(null);
 const [aCourseId, setACourseId] = useState("");
 const [aTitle, setATitle] = useState("");
 const [aDesc, setADesc] = useState("");
 const [aDue, setADue] = useState("");
 const [aMax, setAMax] = useState("");
 const [aSubmitting, setASubmitting] = useState(false);
 const [deleteId, setDeleteId] = useState<string | null>(null);
 const [deleting, setDeleting] = useState(false);
 /* Stale-response guard for the course-filter switcher */
 const assignmentsReqSeq = useRef(0);

 const loadAssignments = useCallback(async () => {
 const seq = ++assignmentsReqSeq.current;
 setAssignmentsLoading(true);
 try {
 const qs = assignmentFilter !== "all" ? `?courseId=${encodeURIComponent(assignmentFilter)}` : "";
 const data = await apiGet<{ assignments: AssignmentRow[] }>(`/api/teacher/assignments${qs}`);
 if (seq !== assignmentsReqSeq.current) return; // stale filter response — drop
 setAssignments(data.assignments);
 } catch (err) {
 if (seq !== assignmentsReqSeq.current) return;
 toast({ title: "Failed to load assignments", description: errMsg(err), variant: "destructive" });
 } finally {
 if (seq === assignmentsReqSeq.current) setAssignmentsLoading(false);
 }
 }, [assignmentFilter]);

 useEffect(() => {
 if (effectiveTab !== "assignments") return;
 void loadAssignments();
 }, [effectiveTab, assignmentFilter, loadAssignments]);

 /* ---------------- assignment submissions (grading, Phase 2 D17-18) ---------------- */
 const [subsDialogId, setSubsDialogId] = useState<string | null>(null);
 const [subsData, setSubsData] = useState<SubmissionsResponse | null>(null);
 const [subsLoading, setSubsLoading] = useState(false);
 const [subsErr, setSubsErr] = useState<string | null>(null);
 /* Per-submission grade form drafts, keyed by submission id. */
 const [gradeDrafts, setGradeDrafts] = useState<Record<string, { grade: string; feedback: string }>>({});
 const [openSubDetails, setOpenSubDetails] = useState<Record<string, boolean>>({});
 const [savingGradeId, setSavingGradeId] = useState<string | null>(null);
 /* Stale-response guard when assignments are opened in quick succession */
 const subsReqSeq = useRef(0);

 const loadSubmissions = useCallback(async (assignmentId: string) => {
 const seq = ++subsReqSeq.current;
 setSubsLoading(true);
 setSubsErr(null);
 try {
 const data = await apiGet<SubmissionsResponse>(`/api/teacher/submissions?id=${encodeURIComponent(assignmentId)}`);
 if (seq !== subsReqSeq.current) return; // stale dialog response — drop
 setSubsData(data);
 /* Seed each grade form with the submission's current grade/feedback. */
 setGradeDrafts((prev) => {
 const next = { ...prev };
 for (const row of data.rows) {
 if (!row.submission) continue;
 next[row.submission.id] = {
 grade: row.submission.grade != null ? String(row.submission.grade) : "",
 feedback: row.submission.feedback ?? "",
 };
 }
 return next;
 });
 } catch (err) {
 if (seq !== subsReqSeq.current) return;
 setSubsErr(errMsg(err));
 } finally {
 if (seq === subsReqSeq.current) setSubsLoading(false);
 }
 }, []);

 function openSubmissions(a: AssignmentRow) {
 setSubsDialogId(a.id);
 setSubsData(null);
 setSubsErr(null);
 setOpenSubDetails({});
 void loadSubmissions(a.id);
 }

 async function saveGrade(row: SubmissionsRow) {
 const sub = row.submission;
 if (!sub) return;
 const draft = gradeDrafts[sub.id] ?? { grade: "", feedback: "" };
 /* Client-side mirror of the server's validation — fail fast with a toast. */
 const trimmed = draft.grade.trim();
 let gradeValue: number | null = null;
 if (trimmed !== "") {
 const n = Number(trimmed);
 const max = subsData?.assignment.maxMarks ?? null;
 if (!Number.isFinite(n) || n < 0) {
 toast({ title: "Invalid grade", description: "Grade must be a number that is 0 or more.", variant: "destructive" });
 return;
 }
 if (max != null && n > max) {
 toast({ title: "Grade too high", description: `Grade cannot exceed the max marks (${max}).`, variant: "destructive" });
 return;
 }
 gradeValue = n;
 }
 setSavingGradeId(sub.id);
 try {
 const data = await apiPut<GradeSubmissionResponse>(
 `/api/teacher/grade-submission?id=${encodeURIComponent(sub.id)}`,
 { grade: gradeValue, feedback: draft.feedback }
 );
 /* Patch the saved grade into the local row so the badges update instantly. */
 setSubsData((prev) => {
 if (!prev) return prev;
 return {
 ...prev,
 rows: prev.rows.map((r) =>
 r.submission?.id === sub.id && r.submission
 ? {
 ...r,
 submission: {
 ...r.submission,
 grade: data.submission.grade,
 feedback: data.submission.feedback,
 gradedByName: data.submission.gradedByName,
 gradedAt: data.submission.gradedAt,
 },
 }
 : r
 ),
 };
 });
 setGradeDrafts((prev) => ({
 ...prev,
 [sub.id]: {
 grade: data.submission.grade != null ? String(data.submission.grade) : "",
 feedback: data.submission.feedback ?? "",
 },
 }));
 toast({ title: "Submission graded", description: `${row.studentName} has been notified.` });
 } catch (err) {
 toast({ title: "Couldn't save grade", description: errMsg(err), variant: "destructive" });
 } finally {
 setSavingGradeId(null);
 }
 }

 function openAssignmentDialog(a?: AssignmentRow) {
 if (a) {
 setEditingId(a.id);
 setACourseId(a.courseId);
 setATitle(a.title);
 setADesc(a.description ?? "");
 setADue(a.dueDate ? a.dueDate.slice(0, 10) : "");
 setAMax(a.maxMarks != null ? String(a.maxMarks) : "");
 } else {
 setEditingId(null);
 setACourseId(assignmentFilter !== "all" ? assignmentFilter : (courses[0]?.id ?? ""));
 setATitle("");
 setADesc("");
 setADue("");
 setAMax("");
 }
 setDialogOpen(true);
 }

 async function submitAssignment(e: FormEvent<HTMLFormElement>) {
 e.preventDefault();
 if (!aCourseId) {
 toast({ title: "Course required", description: "Select the course this assignment belongs to.", variant: "destructive" });
 return;
 }
 if (!aTitle.trim()) {
 toast({ title: "Title required", description: "Give the assignment a clear title.", variant: "destructive" });
 return;
 }
 const maxTrim = aMax.trim();
 if (maxTrim !== "") {
 const n = Number(maxTrim);
 if (Number.isNaN(n) || n <= 0) {
 toast({ title: "Invalid max marks", description: "Enter a positive number or leave the field empty.", variant: "destructive" });
 return;
 }
 }
 setASubmitting(true);
 try {
 const body: Record<string, unknown> = { courseId: aCourseId, title: aTitle.trim(), description: aDesc.trim() };
 if (aDue) body.dueDate = aDue;
 if (maxTrim !== "") body.maxMarks = Number(maxTrim);
 if (editingId) {
 const { courseId: _ignored, ...updateBody } = body;
 await apiPut<{ assignment: AssignmentDTO }>(`/api/teacher/assignments?id=${encodeURIComponent(editingId)}`, updateBody);
 toast({ title: "Assignment updated" });
 } else {
 const data = await apiPost<{ assignment: AssignmentDTO; notified: number }>("/api/teacher/assignments", body);
 toast({ title: "Assignment published", description: `Assignment published to ${data.notified ?? 0} students.` });
 }
 setDialogOpen(false);
 void loadAssignments();
 } catch (err) {
 toast({ title: editingId ? "Couldn't update assignment" : "Couldn't publish assignment", description: errMsg(err), variant: "destructive" });
 } finally {
 setASubmitting(false);
 }
 }

 async function confirmDelete() {
 if (!deleteId) return;
 setDeleting(true);
 try {
 await apiDelete<{ deleted: boolean }>(`/api/teacher/assignments?id=${encodeURIComponent(deleteId)}`);
 setAssignments((prev) => prev.filter((a) => a.id !== deleteId));
 toast({ title: "Assignment deleted", description: "The assignment has been removed." });
 setDeleteId(null);
 } catch (err) {
 toast({ title: "Failed to delete", description: errMsg(err), variant: "destructive" });
 } finally {
 setDeleting(false);
 }
 }

 /* ---------------- results ---------------- */
 const [rCourseId, setRCourseId] = useState("");
 const [rCourse, setRCourse] = useState<CourseDTO | null>(null);
 const [results, setResults] = useState<ResultRow[]>([]);
 const [students, setStudents] = useState<StudentRow[]>([]);
 const [resultsLoading, setResultsLoading] = useState(false);
 const [examType, setExamType] = useState("ct1");
 const [marks, setMarks] = useState<Record<string, string>>({});
 const [savingResults, setSavingResults] = useState(false);
 /* Marks scale of the entry sheet — derived from the loaded result rows
 (first row of the selected exam type, else the first loaded row, else
 the historical default 20). Hardcoding /20 rejected valid marks and
 computed wrong grades on any course kept on a different scale. */
 const [maxMarks, setMaxMarks] = useState(20);
 /* Stale-response guard for rapid course switching in the Results tab */
 const resultsReqSeq = useRef(0);

 const loadResults = useCallback(async (courseId: string) => {
 const seq = ++resultsReqSeq.current;
 setResultsLoading(true);
 try {
 const data = await apiGet<{ results: ResultRow[]; students: StudentRow[]; course: CourseDTO }>(
 `/api/teacher/results?courseId=${encodeURIComponent(courseId)}`
 );
 if (seq !== resultsReqSeq.current) return; // stale — newer course selected
 setResults(data.results);
 setStudents(data.students);
 setRCourse(data.course);
 } catch (err) {
 if (seq !== resultsReqSeq.current) return;
 toast({ title: "Failed to load results", description: errMsg(err), variant: "destructive" });
 } finally {
 if (seq === resultsReqSeq.current) setResultsLoading(false);
 }
 }, []);

 useEffect(() => {
 if (!rCourseId) {
 setResults([]);
 setStudents([]);
 setRCourse(null);
 return;
 }
 void loadResults(rCourseId);
 }, [rCourseId, loadResults]);

 /* Pre-fill marks from existing results of the selected exam type */
 useEffect(() => {
 const pre: Record<string, string> = {};
 for (const r of results) {
 if (r.examType === examType && !(r.studentId in pre)) pre[r.studentId] = String(r.marks);
 }
 setMarks(pre);
 /* Scale follows the loaded result set (updates on every load): a row of
 the exam type being edited is the best signal, else any loaded row. */
 const typedRow = results.find((r) => r.examType === examType);
 setMaxMarks(typedRow?.maxMarks ?? results[0]?.maxMarks ?? 20);
 }, [results, examType]);

 const filledCount = Object.values(marks).filter((v) => v.trim() !== "").length;

 async function saveResults() {
 if (!rCourseId) return;
 const entries: Array<{ studentId: string; marks: number; grade: string }> = [];
 for (const st of students) {
 const raw = (marks[st.id] ?? "").trim();
 if (raw === "") continue;
 const n = Number(raw);
 if (Number.isNaN(n) || n < 0 || n > maxMarks) {
 toast({
 title: "Invalid marks",
 description: `${st.fullName}: enter a number between 0 and ${maxMarks}.`,
 variant: "destructive",
 });
 return;
 }
 entries.push({ studentId: st.id, marks: n, grade: percentToGrade((n / maxMarks) * 100).letter });
 }
 if (entries.length === 0) {
 toast({ title: "Nothing to save", description: "Fill in at least one student's marks first.", variant: "destructive" });
 return;
 }
 setSavingResults(true);
 try {
 const data = await apiPost<{ saved: number }>("/api/teacher/results", {
 courseId: rCourseId,
 examType,
 entries,
 // Keep the server's bounds check and stored scale in sync with the
 // scale this sheet was derived from.
 maxMarks,
 });
 toast({
 title: "Results saved",
 description: `${data.saved ?? entries.length} result${(data.saved ?? entries.length) === 1 ? "" : "s"} published to students.`,
 });
 await loadResults(rCourseId);
 } catch (err) {
 toast({ title: "Failed to save results", description: errMsg(err), variant: "destructive" });
 } finally {
 setSavingResults(false);
 }
 }

 /* ---------------- guards ---------------- */
 if (!mounted) return <PanelLoader label="Preparing your cockpit…" />;
 if (loading) return <PanelLoader label="Loading your dashboard…" />;

 /* Overview failed: everything below would render misleading empty
 states ("No classes scheduled"), so stop here with a retryable
 error card in the panel's existing card language. */
 if (overviewError) {
 return (
 <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
 <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-rose-200 bg-rose-50/60 p-10 text-center dark:border-rose-900/60 dark:bg-rose-950/20">
 <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-rose-100 dark:bg-rose-950/50">
 <TriangleAlert className="h-6 w-6 text-rose-600 dark:text-rose-300" />
 </div>
 <p className="text-sm font-bold text-rose-800 dark:text-rose-200">Couldn&apos;t load your dashboard</p>
 <p className="max-w-sm text-xs text-rose-700/90 dark:text-rose-300/80">{overviewError}</p>
 <Button variant="outline" size="sm" className="mt-1" onClick={() => void loadOverview()}>
 <RefreshCw className="h-3.5 w-3.5" />
 Retry
 </Button>
 </div>
 </div>
 );
 }

 const teacherName = user?.fullName ?? "Teacher";
 const departmentName = user?.departmentName ?? null;
 const longToday = new Intl.DateTimeFormat("en-US", {
 timeZone: DHAKA_TZ,
 weekday: "long",
 month: "long",
 day: "numeric",
 }).format(new Date());

 return (
 <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
 {/* ---------- header banner ---------- */}
 <motion.header
 initial={{ opacity: 0, y: 12 }}
 animate={{ opacity: 1, y: 0 }}
 transition={{ duration: 0.35 }}
 className="relative overflow-hidden rounded-2xl hero-gradient p-5 text-white shadow-lg shadow-[#241C15]/25 sm:p-6"
 >
 <div aria-hidden className="shimmer-line absolute inset-x-0 bottom-0 h-px" />
 <div className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
 <div className="pointer-events-none absolute -bottom-20 left-1/3 h-40 w-40 rounded-full bg-amber-300/20 blur-2xl" />
 <div className="relative flex flex-wrap items-center justify-between gap-4">
 <div className="min-w-0 space-y-1.5">
 <div className="flex flex-wrap items-center gap-2">
 <h1 className="text-xl font-bold sm:text-2xl">
 {greeting}, {teacherName}
 </h1>
 <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-semibold backdrop-blur">Teacher</span>
 </div>
 <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-white/85">
 {departmentName && (
 <span className="inline-flex items-center gap-1.5">
 <Building2 className="h-4 w-4" />
 {departmentName}
 </span>
 )}
 <span className="inline-flex items-center gap-1.5">
 <CalendarDays className="h-4 w-4" />
 {longToday}
 </span>
 </p>
 </div>
 <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/15 backdrop-blur">
 <GraduationCap className="h-7 w-7" />
 </div>
 </div>
 </motion.header>

 {/* ---------- stats row ---------- */}
 <div className="grid grid-cols-2 gap-4 sm:grid-cols-2 xl:grid-cols-4">
 <StatCard icon={CalendarClock} label="Today's Classes" value={todays.length} sub={dayLabel(today) ?? "Today"} tone="amber" delay={0} />
 <StatCard icon={CalendarDays} label="Weekly Classes" value={stats.totalClasses} sub="This week" tone="violet" delay={0.06} />
 <StatCard icon={BookOpen} label="Courses" value={assignedCourseCount} sub="Assigned to you" tone="fuchsia" delay={0.12} />
 <StatCard icon={Users} label="My Students" value={stats.myStudents} sub="Across your batches" tone="emerald" delay={0.18} />
 </div>

 {/* ---------- tabs ---------- */}
 <Tabs value={effectiveTab} onValueChange={handleTabChange} className="w-full">
 {/* lg+: the sidebar rail owns section navigation — the in-page
    strip is removed so nothing floats in the middle of the page.
    Below lg: one compact scrollable pill row. */}
 <div className="relative">
 <TabsList className={MOBILE_TABS_LIST}>
 {DASHBOARD_SECTIONS.teacher.map((s) => (
 <TabsTrigger key={s.value} value={s.value} className={MOBILE_TAB_TRIGGER}>
 {s.label}
 </TabsTrigger>
 ))}
 </TabsList>
 <div className={MOBILE_TABS_FADE} />
 </div>

 {/* ============ MY SCHEDULE ============ */}
 <TabsContent value="schedule" className="mt-4 space-y-6">
 {schedules.length === 0 || syntheticSlots.length === 0 ? (
 <EmptyState
 icon={CalendarDays}
 title="No classes scheduled"
 hint="Your weekly timetable will appear here once the department assigns classes to you."
 />
 ) : (
 <FadeIn className="space-y-2">
 <p className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
 <MousePointerClick className="h-3.5 w-3.5 text-[#2D4F35] dark:text-[#7FB08F]" />
 Click any class to <span className="font-semibold text-[#2D4F35] dark:text-[#7FB08F]">cancel</span> or <span className="font-semibold text-[#2D4F35] dark:text-[#7FB08F]">reschedule</span> it — students are notified instantly.
 </p>
 <TimetableGrid
 schedules={gridSchedules}
 timeSlots={syntheticSlots}
 showTeacher={false}
 onClassClick={openClassAction}
 latestChangeBySchedule={latestChangeBySchedule}
 />
 </FadeIn>
 )}

 <SectionCard
 title={`Today · ${dayLabel(today) ?? "Classes"}`}
 icon={CalendarClock}
 action={<Badge variant="secondary">{todays.length} classes</Badge>}
 >
 {todays.length === 0 ? (
 <EmptyState icon={CalendarClock} title="No classes today" hint="Enjoy the free day — or get a head start on tomorrow." />
 ) : (
 <div className="space-y-2.5">
 {todays.map((s, i) => {
 const change = latestChangeBySchedule.get(s.id);
 const cancelled = change?.changeType === "cancelled";
 const target = changeTargetSuffix(change);
 const isNext = nextClassId === s.id;
 return (
 <FadeIn key={s.id} index={i}>
 <button
 type="button"
 onClick={() => openClassAction(s)}
 aria-label={`Manage ${s.courseCode} — open cancel and reschedule options`}
 className={cn(
 "group flex w-full flex-wrap items-center gap-3 rounded-xl border p-3 text-left transition-all hover:-translate-y-px hover:border-[#2D4F35]/40 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2D4F35]",
 cancelled
 ? "border-rose-300/70 bg-rose-50/60 dark:border-rose-900/60 dark:bg-rose-950/20"
 : "bg-muted/30",
 isNext && "ring-2 ring-[#2D4F35]/40 ring-offset-1 dark:ring-[#7FB08F]/40"
 )}
 >
 <div className="flex h-11 w-20 shrink-0 flex-col items-center justify-center rounded-lg bg-gradient-to-br from-[#2D4F35] to-[#4A7C58] text-white shadow-md shadow-[#2D4F35]/30">
 <span className="flex items-center gap-1 text-xs font-bold">
 <Clock className="h-3 w-3" />
 {s.startTime}
 </span>
 <span className="text-[10px] opacity-80">to {s.endTime}</span>
 </div>
 <div className="min-w-0 flex-1">
 <p className={cn("truncate text-sm font-semibold", cancelled && "line-through decoration-rose-400/80 decoration-2")}>
 {s.courseCode} · {s.courseName}
 </p>
 <p className="flex items-center gap-1 text-xs text-muted-foreground">
 <MapPin className="h-3 w-3" /> Room {change?.changeType === "room_changed" && change.newRoomNumber ? change.newRoomNumber : s.roomNumber}
 </p>
 </div>
 {isNext && (
 <span className="inline-flex items-center rounded-full bg-[#2D4F35] px-2 py-0.5 text-[10px] font-bold text-white dark:bg-[#7FB08F] dark:text-[#241C15]">
 Next
 </span>
 )}
 {change && <ChangeTypeBadge type={change.changeType} />}
 {target && (
 <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
 {target}
 </span>
 )}
 <span
 className={cn(
 "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
 s.classType === "lab"
 ? "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
 : "bg-green/10 text-green"
 )}
 >
 {s.classType === "lab" ? "Lab" : "Theory"}
 </span>
 <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-[#2D4F35] dark:group-hover:text-[#7FB08F]" />
 </button>
 </FadeIn>
 );
 })}
 </div>
 )}
 </SectionCard>

 {/* ---- All classes · grouped by day ---- */}
 {schedules.length > 0 && (
 <SectionCard
 title="All Classes · This Week"
 icon={ListChecks}
 action={<Badge variant="secondary">{schedules.length} total</Badge>}
 >
 <p className="mb-3 flex items-center gap-1.5 text-xs text-muted-foreground">
 <MousePointerClick className="h-3.5 w-3.5 text-[#2D4F35] dark:text-[#7FB08F]" />
 Every class you teach — tap one to cancel, reschedule, change room/time or add an extra class.
 </p>
 <div className="space-y-4">
 {DAYS_OF_WEEK.map((day) => {
 const dayClasses = schedules
 .filter((s) => s.dayOfWeek === day)
 .sort((a, b) => a.startTime.localeCompare(b.startTime));
 if (dayClasses.length === 0) return null;
 const isTodayDay = day === today;
 return (
 <div key={day}>
 <div className="mb-2 flex items-center gap-2">
 <h4
 className={cn(
 "flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide",
 isTodayDay ? "text-[#8A7000] dark:text-gold" : "text-muted-foreground"
 )}
 >
 {DAY_LABELS[day]}
 {isTodayDay && (
 <span className="rounded-full bg-gold/25 px-1.5 py-0.5 text-[9px] font-bold text-[#8A7000] dark:text-gold">TODAY</span>
 )}
 </h4>
 <span className="text-[10px] text-muted-foreground/70">{dayClasses.length} class{dayClasses.length === 1 ? "" : "es"}</span>
 <span className="h-px flex-1 bg-border" />
 </div>
 <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
 {dayClasses.map((s) => {
 const change = latestChangeBySchedule.get(s.id);
 const cancelled = change?.changeType === "cancelled";
 const target = changeTargetSuffix(change);
 return (
 <button
 key={s.id}
 type="button"
 onClick={() => openClassAction(s)}
 aria-label={`Manage ${s.courseCode} — open cancel and reschedule options`}
 className={cn(
 "group flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition-all hover:-translate-y-px hover:border-[#2D4F35]/40 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2D4F35]",
 cancelled
 ? "border-rose-300/70 bg-rose-50/60 dark:border-rose-900/60 dark:bg-rose-950/20"
 : "bg-card"
 )}
 >
 <span className="flex h-9 w-14 shrink-0 flex-col items-center justify-center rounded-lg bg-[#2D4F35]/10 text-[#2D4F35] dark:bg-[#7FB08F]/15 dark:text-[#7FB08F]">
 <span className="text-xs font-bold">{s.startTime}</span>
 <span className="text-[9px] opacity-75">{s.endTime}</span>
 </span>
 <span className="min-w-0 flex-1">
 <span className={cn("block truncate text-sm font-semibold", cancelled && "line-through decoration-rose-400/80 decoration-2")}>
 {s.courseCode}
 </span>
 <span className="block truncate text-[11px] text-muted-foreground">
 Room {change?.changeType === "room_changed" && change.newRoomNumber ? change.newRoomNumber : s.roomNumber} · Sem {s.semester}
 </span>
 </span>
 {change && <ChangeTypeBadge type={change.changeType} />}
 {target && (
 <span className="hidden max-w-[160px] truncate text-[11px] font-semibold text-emerald-700 md:inline dark:text-emerald-300" title={target}>
 {target}
 </span>
 )}
 <span
 className={cn(
 "hidden shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold sm:inline-flex",
 s.classType === "lab"
 ? "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
 : "bg-green/10 text-green"
 )}
 >
 {s.classType === "lab" ? "Lab" : "Theory"}
 </span>
 <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-[#2D4F35] dark:group-hover:text-[#7FB08F]" />
 </button>
 );
 })}
 </div>
 </div>
 );
 })}
 </div>
 </SectionCard>
 )}
 </TabsContent>

 {/* ============ ATTENDANCE ============ */}
 <TabsContent value="attendance" className="mt-4">
 <SectionCard
 title="Take Attendance"
 icon={UserCheck}
 action={
 attSchedule ? (
 <Badge variant="outline" className="border-border text-green ">
 {attSchedule.courseCode} · {attSchedule.startTime}
 </Badge>
 ) : undefined
 }
 >
 <div className="space-y-4">
 <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
 <div className="space-y-1.5">
 <Label htmlFor="att-class">Class</Label>
 <Select value={attScheduleId} onValueChange={(v) => {
 // Launch-gate fix: when the selected class does not meet today, snap the
 // date to its most recent meeting day — the server rejects registers
 // filed for a day the class does not meet (400 "meets on tuesday…"),
 // and today-as-default made that error unavoidable without a manual
 // date-picker detour. The date input stays fully editable.
 setAttScheduleId(v);
 const picked = schedules.find((x) => x.id === v);
 if (picked) setAttDate(bdNearestMeetingISO(picked.dayOfWeek));
 }}>
 <SelectTrigger id="att-class">
 <SelectValue placeholder="Select a class" />
 </SelectTrigger>
 <SelectContent>
 {schedules.length === 0 && (
 <SelectItem value="__none" disabled>
 No classes assigned to you
 </SelectItem>
 )}
 {schedules.map((s) => (
 <SelectItem key={s.id} value={s.id}>
 {s.courseCode} · {dayLabel(s.dayOfWeek)} · {s.startTime}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </div>
 <div className="space-y-1.5">
 <Label htmlFor="att-date">Date</Label>
 <Input
 id="att-date"
 type="date"
 value={attDate}
 min={bdDaysAgoISO(7)}
 max={bdTodayISO()}
 onChange={(e) => setAttDate(e.target.value)}
 />
 </div>
 </div>

 {attRecentDates.length > 0 && (
 <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
 <History className="h-3 w-3" />
 Recent dates:
 {attRecentDates.map((d) => (
 <button
 key={d}
 type="button"
 className="rounded-full border px-2 py-0.5 font-semibold text-[#2D4F35] transition-colors hover:bg-green/10 dark:text-[#7FB08F]"
 onClick={() => setAttDate(d)}
 >
 {fmtDate(d)}
 </button>
 ))}
 </div>
 )}

 {!attScheduleId ? (
 <EmptyState
 icon={UserCheck}
 title="Select a class"
 hint="Pick one of your classes and take daily attendance — absent students are notified automatically."
 />
 ) : attLoading ? (
 <PanelLoader label="Loading roster…" />
 ) : attStudents.length === 0 ? (
 <div className="rounded-xl border border-amber-300/60 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/30">
 <p className="flex items-center gap-2 text-sm font-bold text-amber-800 dark:text-amber-300">
 <Users className="h-4 w-4" />
 No students in this class batch yet
 </p>
 <p className="mt-1 text-xs text-amber-700/90 dark:text-amber-400/80">
 Attendance matches students by <span className="font-semibold">program + semester</span>.
 This class is <span className="font-semibold">semester {attSchedule?.semester ?? "?"}</span>, but no active student is in it right now.
 {attBatchCounts.length > 0 && (
 <>
 {" "}Students currently exist in: {""}
 {attBatchCounts.map((b) => `Semester ${b.semester} (${b.count})`).join(", ")}.
 </>
 )}
 </p>
 <p className="mt-2 text-xs text-amber-700/90 dark:text-amber-400/80">
 Fix: open the <span className="font-semibold">Students</span> tab → move students into semester {attSchedule?.semester ?? "?"} (or hold them back), then come back here.
 </p>
 </div>
 ) : (
 <>
 <div className="flex flex-wrap items-center gap-2">
 <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300">
 Present {attSummary.present}
 </Badge>
 <Badge className="bg-rose-100 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-300">
 Absent {attSummary.absent}
 </Badge>
 <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-100 dark:bg-amber-950/50 dark:text-amber-300">
 Late {attSummary.late}
 </Badge>
 {attSummary.excused > 0 && (
 <Badge className="bg-slate-200 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300">
 Excused {attSummary.excused}
 </Badge>
 )}
 {attSummary.unmarked > 0 && (
 <Badge variant="outline">Unmarked {attSummary.unmarked}</Badge>
 )}
 <span className="ml-auto flex gap-2">
 <Button
 type="button"
 variant="outline"
 size="sm"
 className="h-8"
 onClick={() => setAllStatus("present")}
 >
 <CheckCheck className="mr-1 h-3.5 w-3.5" />
 All present
 </Button>
 <Button
 type="button"
 variant="outline"
 size="sm"
 className="h-8"
 onClick={() => setAllStatus("")}
 disabled={Object.keys(attStatuses).length === 0}
 >
 Clear
 </Button>
 </span>
 </div>

 <div className="overflow-x-auto rounded-xl border">
 <Table>
 <TableHeader>
 <TableRow className="bg-muted/60">
 <TableHead className="min-w-[160px]">Student</TableHead>
 <TableHead className="w-[70px]">Roll</TableHead>
 <TableHead className="min-w-[260px] text-right">Status</TableHead>
 </TableRow>
 </TableHeader>
 <TableBody>
 {attStudents.map((st) => {
 const current = attStatuses[st.id] ?? "";
 return (
 <TableRow key={st.id}>
 <TableCell>
 <p className="text-sm font-medium">{st.fullName}</p>
 <p className="text-[11px] text-muted-foreground">{st.studentIdNumber}</p>
 </TableCell>
 <TableCell className="text-xs text-muted-foreground">{st.rollNumber || "—"}</TableCell>
 <TableCell>
 <div
 role="group"
 aria-label={`Attendance status for ${st.fullName}`}
 className="flex flex-wrap justify-end gap-1"
 >
 {ATT_OPTIONS.map((opt) => {
 const isActive = current === opt.value;
 return (
 <button
 key={opt.value}
 type="button"
 aria-pressed={isActive}
 className={cn(
 "rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-all",
 isActive
 ? `${opt.active} border-transparent shadow-sm`
 : `bg-background ${opt.idle} hover:bg-muted`
 )}
 onClick={() =>
 setAttStatuses((m) => ({ ...m, [st.id]: isActive ? "" : opt.value }))
 }
 >
 {opt.label}
 </button>
 );
 })}
 </div>
 </TableCell>
 </TableRow>
 );
 })}
 </TableBody>
 </Table>
 </div>

 <div className="flex justify-end">
 <Button className={GRADIENT_BTN} onClick={() => void saveAttendance()} disabled={attSaving}>
 {attSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
 {attSaving ? "Saving…" : `Save Attendance (${attSummary.present + attSummary.absent + attSummary.late + attSummary.excused})`}
 </Button>
 </div>
 </>
 )}
 </div>
 </SectionCard>

 {/* QR self check-in — students scan & mark themselves present.
 Shares the class + date selection and the same Attendance table. */}
 <QRAttendanceCard
 scheduleId={attScheduleId}
 date={attDate}
 totalStudents={attStudents.length}
 courseLabel={attSchedule ? `${attSchedule.courseCode} · ${attSchedule.startTime}` : undefined}
 onRosterRefresh={() => {
 void loadAttendance(attScheduleId, attDate);
 setSheetRefresh((n) => n + 1);
 }}
 />

 {/* Master sheet — ONE register per subject; every slot & every day accumulates here */}
 <AttendanceSheetCard
 courseId={attSchedule?.courseId ?? ""}
 courseLabel={attSchedule?.courseCode}
 refreshSignal={sheetRefresh}
 />
 </TabsContent>

 {/* ============ CLASS CHANGES ============ */}
 <TabsContent value="changes" className="mt-4 grid gap-6 lg:grid-cols-5">
 <FadeIn className="lg:col-span-2">
 <SectionCard title="Request a Change" icon={CalendarClock}>
 <form onSubmit={submitChange} className="space-y-4">
 <div className="space-y-1.5">
 <Label htmlFor="cc-schedule">Class</Label>
 <Select value={ccScheduleId} onValueChange={setCcScheduleId}>
 <SelectTrigger id="cc-schedule">
 <SelectValue placeholder="Select a class" />
 </SelectTrigger>
 <SelectContent>
 {schedules.length === 0 && (
 <SelectItem value="__none" disabled>
 No classes assigned to you
 </SelectItem>
 )}
 {schedules.map((s) => (
 <SelectItem key={s.id} value={s.id}>
 {s.courseCode} · {dayLabel(s.dayOfWeek)} · {s.startTime} · {s.roomNumber}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </div>

 <div className="space-y-1.5">
 <Label htmlFor="cc-type">Change type</Label>
 <Select value={ccType} onValueChange={(v) => { setCcType(v as ChangeFormType); setCcSlot("keep"); setCcRoom("keep"); }}>
 <SelectTrigger id="cc-type">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="cancelled">Cancelled</SelectItem>
 <SelectItem value="rescheduled">Rescheduled (another day / time)</SelectItem>
 <SelectItem value="room_changed">Room Change</SelectItem>
 <SelectItem value="time_changed">Time Change</SelectItem>
 <SelectItem value="extra_class">Extra Class</SelectItem>
 </SelectContent>
 </Select>
 </div>

 {ccSchedule && ccType !== "cancelled" && (
 <div className="rounded-xl border bg-muted/30 p-3 text-xs">
 <p className="font-semibold">Current: {ccSchedule.courseCode}</p>
 <p className="mt-0.5 text-muted-foreground">
 {dayLabel(ccSchedule.dayOfWeek)} · {ccSchedule.startTime}–{ccSchedule.endTime} · Room {ccSchedule.roomNumber}
 </p>
 </div>
 )}

 {showDay && (
 <div className="space-y-1.5">
 <Label htmlFor="cc-day">{ccType === "extra_class" ? "Extra class day" : "New day"} *</Label>
 <Select value={ccDay} onValueChange={setCcDay}>
 <SelectTrigger id="cc-day">
 <SelectValue placeholder="Pick a day" />
 </SelectTrigger>
 <SelectContent>
 {DAYS_OF_WEEK.map((d) => (
 <SelectItem key={d} value={d}>
 {DAY_LABELS[d]}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </div>
 )}

 {showSlot && (
 <div className="space-y-1.5">
 <Label htmlFor="cc-slot">New time {slotOptional ? "(optional)" : "*"}</Label>
 <Select value={ccSlot} onValueChange={setCcSlot}>
 <SelectTrigger id="cc-slot">
 <SelectValue placeholder="Pick a time slot" />
 </SelectTrigger>
 <SelectContent>
 {slotOptional && (
 <SelectItem value="keep">
 Keep current time ({ccSchedule?.startTime ?? "—"})
 </SelectItem>
 )}
 {timeSlots.map((t) => (
 <SelectItem key={t.id} value={t.id}>
 {t.label} · {t.startTime}–{t.endTime}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </div>
 )}

 {showRoom && (
 <div className="space-y-1.5">
 <Label htmlFor="cc-room">New room {roomOptional ? "(optional)" : "*"}</Label>
 <Select value={ccRoom} onValueChange={setCcRoom}>
 <SelectTrigger id="cc-room">
 <SelectValue placeholder="Pick a room" />
 </SelectTrigger>
 <SelectContent>
 {roomOptional && (
 <SelectItem value="keep">
 Keep current room ({ccSchedule?.roomNumber ?? "—"})
 </SelectItem>
 )}
 {rooms.map((r) => (
 <SelectItem key={r.id} value={r.id}>
 Room {r.roomNumber}
 {r.building ? ` · ${r.building}` : ""} · cap {r.capacity}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 {ccSchedule && (
 <div className="pt-1">
 <RoomFinder
 key={`${ccScheduleId}-${ccType}`}
 initialDay={ccDay || ccSchedule.dayOfWeek}
 initialSlot={ccSlot !== "keep" ? ccSlot : ccSchedule.timeSlotId}
 selectedRoomId={ccRoom !== "keep" ? ccRoom : null}
 onSelectRoom={(roomId) => setCcRoom(roomId)}
 timeSlots={timeSlots}
 />
 </div>
 )}
 </div>
 )}

 <div className="space-y-1.5">
 <Label htmlFor="cc-date">Effective date</Label>
 <Input id="cc-date" type="date" value={ccDate} min={todayStr} onChange={(e) => setCcDate(e.target.value)} />
 </div>

 <div className="space-y-1.5">
 <Label htmlFor="cc-reason">Reason *</Label>
 <Textarea
 id="cc-reason"
 rows={3}
 placeholder="Explain briefly — this is shared with your students…"
 value={ccReason}
 onChange={(e) => setCcReason(e.target.value)}
 required
 />
 </div>

 <Button type="submit" disabled={ccSubmitting} className={cn("w-full", GRADIENT_BTN)}>
 {ccSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
 {ccSubmitting ? "Notifying…" : "Notify Students"}
 </Button>
 </form>
 </SectionCard>
 </FadeIn>

 <FadeIn index={1} className="lg:col-span-3">
 <SectionCard
 title="Change History"
 icon={History}
 action={<Badge variant="secondary">{changes.length} changes</Badge>}
 >
 {changes.length === 0 ? (
 <EmptyState
 icon={History}
 title="No changes yet"
 hint="Requests you submit will appear here, along with student notification status."
 />
 ) : (
 <div className={SCROLL}>
 <div className="space-y-3">
 {changes.map((c, i) => {
 const newDayLbl = dayLabel(c.newDay);
 return (
 <FadeIn key={c.id} index={i} className="rounded-xl border p-3 transition-shadow hover:shadow-md">
 <div className="flex flex-wrap items-center gap-2">
 <ChangeTypeBadge type={c.changeType} />
 <span className="text-sm font-semibold">{c.courseCode}</span>
 <span className="truncate text-xs text-muted-foreground">{c.courseName}</span>
 <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">{timeAgo(c.createdAt)}</span>
 </div>
 <p className="mt-1.5 line-clamp-2 text-xs text-muted-foreground">{c.reason}</p>
 <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
 {c.originalStartTime && (
 <span className="rounded-md bg-muted px-1.5 py-0.5 text-muted-foreground line-through">
 {dayLabel(c.originalDay) ?? ""} {c.originalStartTime}
 {c.originalRoomNumber ? ` · R ${c.originalRoomNumber}` : ""}
 </span>
 )}
 {(c.newStartTime || newDayLbl || c.newRoomNumber) && (
 <>
 <span className="text-muted-foreground">→</span>
 <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
 {newDayLbl ? `${newDayLbl} ` : ""}
 {c.newStartTime ?? ""}
 {c.newRoomNumber ? ` · R ${c.newRoomNumber}` : ""}
 </span>
 </>
 )}
 <span className="text-muted-foreground">· Effective {fmtDate(c.effectiveDate)}</span>
 </div>
 </FadeIn>
 );
 })}
 </div>
 </div>
 )}
 </SectionCard>
 </FadeIn>
 </TabsContent>

 {/* ============ STUDENTS (full control) ============ */}
 <TabsContent value="students">
 <TeacherStudentsTab
 courses={courses}
 scope={studentsScope}
 onScopeChange={patchStudentsScope}
 />
 </TabsContent>

 {/* ============ DOCUMENTS (downloads) ============ */}
 <TabsContent value="documents">
 <TeacherDocumentsTab
 courses={courses}
 schedules={schedules}
 scope={documentsScope}
 onScopeChange={patchDocumentsScope}
 />
 </TabsContent>

 {/* ============ ASSIGNMENTS ============ */}
 <TabsContent value="assignments" className="mt-4 space-y-6">
 <SectionCard
 title="My Assignments"
 icon={ClipboardList}
 action={
 <div className="flex flex-wrap items-center gap-2">
 <Select value={assignmentFilter} onValueChange={setAssignmentFilter}>
 <SelectTrigger className="h-9 w-[170px] sm:w-[200px]">
 <SelectValue placeholder="All courses" />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="all">All courses</SelectItem>
 {courses.map((c) => (
 <SelectItem key={c.id} value={c.id}>
 {c.code} · {c.name}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 <Button size="sm" className={cn("h-9", GRADIENT_BTN)} onClick={() => openAssignmentDialog()}>
 <Plus className="h-4 w-4" /> New Assignment
 </Button>
 </div>
 }
 >
 {assignmentsLoading ? (
 <PanelLoader label="Loading assignments…" />
 ) : assignments.length === 0 ? (
 <EmptyState
 icon={ClipboardList}
 title="No assignments"
 hint="Publish your first assignment — enrolled students are notified instantly."
 />
 ) : (
 <div className={SCROLL}>
 <div className="space-y-3">
 {assignments.map((a, i) => {
 const due = dueChip(a.dueDate);
 const code = a.courseCode ?? a.course?.code;
 return (
 <FadeIn key={a.id} index={i} className="rounded-xl border p-4">
 <div className="flex items-start justify-between gap-2">
 <div className="min-w-0">
 <div className="flex flex-wrap items-center gap-2">
 <h4 className="text-sm font-bold">{a.title}</h4>
 {code && (
 <Badge
 variant="outline"
 className="border-amber-300 text-amber-700 dark:border-amber-800 dark:text-amber-300"
 >
 {code}
 </Badge>
 )}
 </div>
 {a.description && (
 <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{a.description}</p>
 )}
 </div>
 <div className="flex shrink-0 items-center gap-1">
 <Button
 variant="ghost"
 size="icon"
 className="h-9 w-9 sm:h-8 sm:w-8 shrink-0 text-[#2D4F35] hover:bg-green/10 dark:text-[#7FB08F]"
 onClick={() => openSubmissions(a)}
 aria-label={`View submissions for ${a.title}`}
 >
 <Inbox className="h-4 w-4" />
 </Button>
 <Button
 variant="ghost"
 size="icon"
 className="h-9 w-9 sm:h-8 sm:w-8 text-[#2D4F35] hover:bg-green/10 dark:text-[#7FB08F]"
 onClick={() => openAssignmentDialog(a)}
 aria-label={`Edit assignment ${a.title}`}
 >
 <Pencil className="h-4 w-4" />
 </Button>
 <Button
 variant="ghost"
 size="icon"
 className="h-9 w-9 sm:h-8 sm:w-8 shrink-0 text-rose-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
 onClick={() => setDeleteId(a.id)}
 aria-label={`Delete assignment ${a.title}`}
 >
 <Trash2 className="h-4 w-4" />
 </Button>
 </div>
 </div>
 <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
 <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold", due.cls)}>
 <CalendarDays className="h-3 w-3" />
 {due.text}
 </span>
 {a.maxMarks != null && (
 <span className="rounded-full bg-green/10 px-2 py-0.5 font-semibold text-green ">
 {a.maxMarks} marks
 </span>
 )}
 <span className="ml-auto text-muted-foreground">{timeAgo(a.createdAt)}</span>
 </div>
 </FadeIn>
 );
 })}
 </div>
 </div>
 )}
 </SectionCard>

 {/* New assignment dialog */}
 <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
 <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
 <DialogHeader>
 <DialogTitle>{editingId ? "Edit Assignment" : "New Assignment"}</DialogTitle>
 <DialogDescription>
 {editingId
 ? "Update the details — enrolled students are notified of the change."
 : "Enrolled students of the selected course are notified instantly."}
 </DialogDescription>
 </DialogHeader>
 <form onSubmit={submitAssignment} className="space-y-4">
 <div className="space-y-1.5">
 <Label htmlFor="a-course">Course *</Label>
 <Select
 value={aCourseId}
 onValueChange={setACourseId}
 disabled={Boolean(editingId)}
 >
 <SelectTrigger id="a-course">
 <SelectValue placeholder="Select a course" />
 </SelectTrigger>
 <SelectContent>
 {courses.map((c) => (
 <SelectItem key={c.id} value={c.id}>
 {c.code} · {c.name}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 {editingId && (
 <p className="text-xs text-muted-foreground">
 Course can&apos;t be changed after publishing — edit the title, due date or description instead.
 </p>
 )}
 </div>
 <div className="space-y-1.5">
 <Label htmlFor="a-title">Title *</Label>
 <Input
 id="a-title"
 placeholder="e.g. Assignment 1 — Sorting algorithms"
 value={aTitle}
 onChange={(e) => setATitle(e.target.value)}
 required
 />
 </div>
 <div className="space-y-1.5">
 <Label htmlFor="a-desc">Description</Label>
 <Textarea
 id="a-desc"
 rows={3}
 placeholder="Instructions, chapters covered, submission format…"
 value={aDesc}
 onChange={(e) => setADesc(e.target.value)}
 />
 </div>
 <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
 <div className="space-y-1.5">
 <Label htmlFor="a-due">Due date</Label>
 <Input id="a-due" type="date" value={aDue} onChange={(e) => setADue(e.target.value)} />
 </div>
 <div className="space-y-1.5">
 <Label htmlFor="a-max">Max marks</Label>
 <Input
 id="a-max"
 type="number"
 min={1}
 placeholder="Optional, e.g. 20"
 value={aMax}
 onChange={(e) => setAMax(e.target.value)}
 />
 </div>
 </div>
 <DialogFooter className="gap-2">
 <Button type="button" variant="outline" onClick={() => setDialogOpen(false)} disabled={aSubmitting}>
 Cancel
 </Button>
 <Button type="submit" className={GRADIENT_BTN} disabled={aSubmitting}>
 {aSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : editingId ? <Save className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
 {aSubmitting ? "Saving…" : editingId ? "Save Changes" : "Publish Assignment"}
 </Button>
 </DialogFooter>
 </form>
 </DialogContent>
 </Dialog>

 {/* Delete confirmation */}
 <AlertDialog open={deleteId !== null} onOpenChange={(o) => { if (!o) setDeleteId(null); }}>
 <AlertDialogContent>
 <AlertDialogHeader>
 <AlertDialogTitle>Delete this assignment?</AlertDialogTitle>
 <AlertDialogDescription>
 This permanently removes the assignment for all students. This action cannot be undone.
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
 {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
 Delete
 </AlertDialogAction>
 </AlertDialogFooter>
 </AlertDialogContent>
 </AlertDialog>

 {/* Submissions / grading dialog (Phase 2 D17-18) */}
 <Dialog open={subsDialogId !== null} onOpenChange={(o) => { if (!o) setSubsDialogId(null); }}>
 <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
 <DialogHeader>
 <DialogTitle className="flex flex-wrap items-center gap-2">
 {subsData ? subsData.assignment.title : "Submissions"}
 {subsData && subsData.assignment.courseCode && (
 <Badge variant="outline" className="border-amber-300 text-amber-700 dark:border-amber-800 dark:text-amber-300">
 {subsData.assignment.courseCode}
 </Badge>
 )}
 </DialogTitle>
 <DialogDescription>Review student submissions, leave grades and private feedback.</DialogDescription>
 </DialogHeader>
 {subsLoading ? (
 <PanelLoader label="Loading submissions…" />
 ) : subsErr ? (
 <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-10 text-center">
 <AlertTriangle className="h-6 w-6 text-rose-500" />
 <p className="text-sm font-semibold text-rose-600 dark:text-rose-400">{subsErr}</p>
 <Button
 variant="outline"
 size="sm"
 onClick={() => { if (subsDialogId) void loadSubmissions(subsDialogId); }}
 >
 <RefreshCw className="h-4 w-4" /> Try again
 </Button>
 </div>
 ) : subsData ? (
 <div className="space-y-3">
 {/* summary — due chip + how many turned it in */}
 <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/40 px-3 py-2 text-xs">
 <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold", dueChip(subsData.assignment.dueDate).cls)}>
 <CalendarDays className="h-3 w-3" />
 {dueChip(subsData.assignment.dueDate).text}
 </span>
 <span className="ml-auto font-bold text-[#2D4F35] dark:text-[#7FB08F]">
 {subsData.submittedCount} of {subsData.rosterCount} submitted
 </span>
 </div>
 {/* roster rows — submitted first (newest), then not-submitted by roll (server-sorted) */}
 <div className="max-h-[55vh] space-y-3 overflow-y-auto pr-1">
 {subsData.rows.length === 0 ? (
 <p className="py-6 text-center text-sm text-muted-foreground">No students enrolled in this course yet.</p>
 ) : (
 subsData.rows.map((row) => {
 const sub = row.submission;
 const draft = (sub && gradeDrafts[sub.id]) ?? { grade: "", feedback: "" };
 const detailOpen = sub ? Boolean(openSubDetails[sub.id]) : false;
 const maxMarks = subsData?.assignment.maxMarks ?? null;
 return (
 <div key={row.studentId} className="rounded-xl border p-4">
 <div className="flex items-start justify-between gap-2">
 <div className="min-w-0">
 <div className="flex flex-wrap items-center gap-2">
 <p className="text-sm font-bold">{row.studentName}</p>
 {row.rollNumber && (
 <Badge variant="outline" className="text-[11px] font-medium text-muted-foreground">
 Roll {row.rollNumber}
 </Badge>
 )}
 </div>
 <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
 {!sub ? (
 <Badge variant="outline" className="bg-muted text-muted-foreground">Not submitted</Badge>
 ) : (
 <>
 <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold", sub.isLate ? "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300" : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300")}>
 <CheckCheck className="h-3 w-3" />
 {sub.isLate ? "Submitted · Late" : "Submitted"}
 </span>
 <span className="text-muted-foreground">{timeAgo(sub.submittedAt)}</span>
 {sub.resubmitted && (
 <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 font-semibold text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
 <RefreshCw className="h-3 w-3" /> Re-submitted
 </span>
 )}
 {sub.grade != null && (
 <span className="inline-flex items-center gap-1 rounded-full bg-green/10 px-2 py-0.5 font-semibold text-green">
 <GraduationCap className="h-3 w-3" />
 {maxMarks != null ? `${sub.grade}/${maxMarks}` : sub.grade}
 </span>
 )}
 {sub.gradedByName && sub.gradedAt && (
 <span className="text-muted-foreground">Graded by {sub.gradedByName} · {timeAgo(sub.gradedAt)}</span>
 )}
 </>
 )}
 </div>
 </div>
 {sub && (
 <Button
 variant="ghost"
 size="icon"
 className="h-8 w-8 shrink-0 text-muted-foreground"
 onClick={() => setOpenSubDetails((prev) => ({ ...prev, [sub.id]: !prev[sub.id] }))}
 aria-expanded={detailOpen}
 aria-label={detailOpen ? `Hide submission from ${row.studentName}` : `Show submission from ${row.studentName}`}
 >
 <ChevronDown className={cn("h-4 w-4 transition-transform", detailOpen && "rotate-180")} />
 </Button>
 )}
 </div>
 {sub && (
 <div className="mt-3 space-y-3 border-t pt-3">
 {detailOpen && (
 <div className="space-y-2">
 {sub.text && (
 <p className="whitespace-pre-wrap rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">{sub.text}</p>
 )}
 {sub.fileURL && (
 <a
 href={sub.fileURL}
 download={sub.fileName ?? "submission"}
 className="inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold text-[#2D4F35] transition-colors hover:bg-green/10 dark:text-[#7FB08F]"
 >
 <Paperclip className="h-3.5 w-3.5 shrink-0" />
 <span className="truncate">{sub.fileName ?? "Attached file"}</span>
 <Download className="h-3.5 w-3.5 shrink-0" />
 </a>
 )}
 {!sub.text && !sub.fileURL && (
 <p className="text-xs italic text-muted-foreground">Submitted without text or an attached file.</p>
 )}
 </div>
 )}
 {/* grade form */}
 <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
 <div className="space-y-1.5 sm:w-36">
 <Label htmlFor={`grade-${sub.id}`}>Grade{maxMarks != null ? ` / ${maxMarks}` : ""}</Label>
 <Input
 id={`grade-${sub.id}`}
 type="number"
 min={0}
 max={maxMarks ?? undefined}
 placeholder={maxMarks != null ? `≤ ${maxMarks}` : "Marks"}
 value={draft.grade}
 onChange={(e) => setGradeDrafts((prev) => ({ ...prev, [sub.id]: { ...draft, grade: e.target.value } }))}
 />
 </div>
 <div className="flex-1 space-y-1.5">
 <Label htmlFor={`fb-${sub.id}`}>Feedback</Label>
 <Textarea
 id={`fb-${sub.id}`}
 rows={2}
 placeholder="Private feedback for this student…"
 value={draft.feedback}
 onChange={(e) => setGradeDrafts((prev) => ({ ...prev, [sub.id]: { ...draft, feedback: e.target.value } }))}
 />
 </div>
 </div>
 <div className="flex items-center justify-end gap-2">
 {sub.grade != null && (
 <span className="mr-auto text-[11px] text-muted-foreground">
 Current: {maxMarks != null ? `${sub.grade}/${maxMarks}` : sub.grade}{sub.gradedByName ? ` · by ${sub.gradedByName}` : ""}
 </span>
 )}
 <Button
 size="sm"
 className={cn("h-9", GRADIENT_BTN)}
 disabled={savingGradeId === sub.id}
 onClick={() => void saveGrade(row)}
 >
 {savingGradeId === sub.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
 {savingGradeId === sub.id ? "Saving…" : "Save Grade"}
 </Button>
 </div>
 </div>
 )}
 </div>
 );
 })
 )}
 </div>
 </div>
 ) : null}
 </DialogContent>
 </Dialog>
 </TabsContent>

 {/* ============ EXAMS (Phase 6 D79-80) ============ */}
 <TabsContent value="exams" className="mt-4">
 <ExamManagerCard role="teacher" />
 </TabsContent>

 {/* ============ RESULTS ============ */}
 <TabsContent value="results" className="mt-4">
 <SectionCard
 title="Result Entry"
 icon={ClipboardCheck}
 action={
 rCourse ? (
 <Badge variant="outline" className="border-border text-green ">
 {rCourse.code} · {rCourse.name}
 </Badge>
 ) : undefined
 }
 >
 <div className="space-y-5">
 <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
 <div className="space-y-1.5">
 <Label htmlFor="r-course">Course</Label>
 <Select value={rCourseId} onValueChange={setRCourseId}>
 <SelectTrigger id="r-course">
 <SelectValue placeholder="Select a course" />
 </SelectTrigger>
 <SelectContent>
 {courses.length === 0 && (
 <SelectItem value="__none" disabled>
 No courses assigned to you
 </SelectItem>
 )}
 {courses.map((c) => (
 <SelectItem key={c.id} value={c.id}>
 {c.code} · {c.name}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </div>
 <div className="space-y-1.5">
 <Label htmlFor="r-exam">Exam type</Label>
 <Select value={examType} onValueChange={setExamType} disabled={!rCourseId}>
 <SelectTrigger id="r-exam">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="ct1">CT-1</SelectItem>
 <SelectItem value="ct2">CT-2</SelectItem>
 <SelectItem value="midterm">Midterm</SelectItem>
 <SelectItem value="final">Final</SelectItem>
 </SelectContent>
 </Select>
 </div>
 </div>

 {!rCourseId ? (
 <EmptyState icon={BookOpen} title="Select a course" hint="Choose one of your courses to enter or update results." />
 ) : resultsLoading ? (
 <PanelLoader label="Loading results…" />
 ) : (
 <>
 {/* existing published entries */}
 <div className="space-y-1.5">
 <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
 <Users className="h-3.5 w-3.5" /> Published entries ({results.length})
 </p>
 {results.length === 0 ? (
 <p className="rounded-xl border border-dashed p-4 text-center text-xs text-muted-foreground">
 No results published for this course yet.
 </p>
 ) : (
 <div className={SCROLL}>
 <div className="space-y-2">
 {results.map((r, i) => (
 <FadeIn key={r.id} index={i} className="flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2">
 <div className="min-w-0 flex-1">
 <p className="truncate text-sm font-medium">{r.student.fullName}</p>
 <p className="text-[11px] text-muted-foreground">
 {r.student.rollNumber || r.student.studentIdNumber}
 </p>
 </div>
 <ExamTypeBadge examType={r.examType} />
 <span className="text-sm font-bold">
 {r.marks}
 <span className="text-xs font-normal text-muted-foreground">/{r.maxMarks}</span>
 </span>
 {r.grade && (
 <Badge
 variant="secondary"
 className={letterTone(r.grade)}
 >
 {r.grade}
 </Badge>
 )}
 </FadeIn>
 ))}
 </div>
 </div>
 )}
 </div>

 <Separator />

 {/* entry sheet */}
 {students.length === 0 ? (
 <EmptyState icon={Users} title="No students enrolled" hint="No active students are enrolled in this course yet." />
 ) : (
 <>
 <div className="flex flex-wrap items-center justify-between gap-2">
 <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
 <Save className="h-3.5 w-3.5" /> Entry sheet · {EXAM_LABELS[examType] ?? examType}
 </p>
 <p className="text-[11px] text-muted-foreground">Marks (out of 20) · grades compute live</p>
 </div>
 <div className="overflow-x-auto rounded-xl border">
 <Table>
 <TableHeader>
 <TableRow className="bg-muted/60">
 <TableHead className="min-w-[180px]">Student</TableHead>
 <TableHead className="w-[70px]">Roll</TableHead>
 <TableHead className="w-[130px]">Marks (out of 20)</TableHead>
 <TableHead className="w-[70px] text-center">Grade</TableHead>
 </TableRow>
 </TableHeader>
 <TableBody>
 {students.map((st) => {
 const val = marks[st.id] ?? "";
 const num = parseMarks(val);
 // Grades come from the shared UGC scale (lib/grades) — percent uses the
 // row-derived marks scale, not a hardcoded /20.
 const liveGrade = num === null ? null : percentToGrade((num / maxMarks) * 100).letter;
 return (
 <TableRow key={st.id}>
 <TableCell>
 <p className="text-sm font-medium">{st.fullName}</p>
 <p className="text-[11px] text-muted-foreground">{st.studentIdNumber}</p>
 </TableCell>
 <TableCell className="text-xs text-muted-foreground">{st.rollNumber || "—"}</TableCell>
 <TableCell>
 <Input
 type="number"
 min={0}
 max={20}
 inputMode="numeric"
 className="h-8 w-24"
 placeholder="—"
 aria-label={`Marks for ${st.fullName}`}
 value={val}
 onChange={(e) => setMarks((m) => ({ ...m, [st.id]: e.target.value }))}
 />
 </TableCell>
 <TableCell className="text-center">
 {liveGrade === null ? (
 <span className="text-xs text-muted-foreground">—</span>
 ) : (
 <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold", letterTone(liveGrade))}>
 {liveGrade}
 </span>
 )}
 </TableCell>
 </TableRow>
 );
 })}
 </TableBody>
 </Table>
 </div>
 <div className="flex justify-end">
 <Button className={GRADIENT_BTN} onClick={() => void saveResults()} disabled={savingResults}>
 {savingResults ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
 {savingResults ? "Saving…" : `Save All${filledCount > 0 ? ` (${filledCount})` : ""}`}
 </Button>
 </div>
 </>
 )}
 </>
 )}
 </div>
 </SectionCard>
 </TabsContent>

 {/* ============ NOTICES (teacher publishes) ============ */}
 <TabsContent value="notices" className="mt-4 grid gap-6 lg:grid-cols-5">
 <FadeIn className="lg:col-span-2">
 <SectionCard
 title="Publish a Notice"
 icon={Megaphone}
 action={<AiNoticeComposer tone="formal" />}
 >
 <form onSubmit={submitNotice} className="space-y-4">
 <div className="space-y-1.5">
 <Label htmlFor="n-title">Title *</Label>
 <Input
 id="n-title"
 placeholder="e.g. Tomorrow's class starts 15 minutes late"
 value={nTitle}
 onChange={(e) => setNTitle(e.target.value)}
 required
 />
 </div>
 <div className="space-y-1.5">
 <Label htmlFor="n-content">Content *</Label>
 <Textarea
 id="n-content"
 rows={4}
 placeholder="Write the full notice here…"
 value={nContent}
 onChange={(e) => setNContent(e.target.value)}
 required
 />
 </div>
 <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
 <div className="space-y-1.5">
 <Label htmlFor="n-category">Category</Label>
 <Select value={nCategory} onValueChange={setNCategory}>
 <SelectTrigger id="n-category">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="general">General</SelectItem>
 <SelectItem value="academic">Academic</SelectItem>
 <SelectItem value="exam">Exam</SelectItem>
 <SelectItem value="event">Event</SelectItem>
 <SelectItem value="assignment">Assignment</SelectItem>
 </SelectContent>
 </Select>
 </div>
 <div className="space-y-1.5">
 <Label htmlFor="n-audience">Notify</Label>
 <Select value={nAudience} onValueChange={setNAudience}>
 <SelectTrigger id="n-audience">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="all">Students + Teachers</SelectItem>
 <SelectItem value="students">Students only</SelectItem>
 <SelectItem value="teachers">Teachers only</SelectItem>
 </SelectContent>
 </Select>
 </div>
 </div>
 <div className="space-y-1.5">
 <Label htmlFor="n-course">Scope (optional)</Label>
 <Select value={nCourseId} onValueChange={setNCourseId}>
 <SelectTrigger id="n-course">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="none">Whole department</SelectItem>
 {courses.map((c) => (
 <SelectItem key={c.id} value={c.id}>
 {c.code} · {c.name} (batch only)
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 <p className="text-xs text-muted-foreground">
 Picking a course limits the notice to that batch (program + semester).
 </p>
 </div>
 <div className="flex items-center justify-between rounded-xl border p-3">
 <div>
 <p className="text-sm font-medium">Pinned</p>
 <p className="text-xs text-muted-foreground">Pinned notices stay on top of the feed.</p>
 </div>
 <Switch checked={nPinned} onCheckedChange={setNPinned} aria-label="Pin notice" />
 </div>
 <Button type="submit" disabled={nSubmitting} className={cn("w-full", GRADIENT_BTN)}>
 {nSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
 {nSubmitting ? "Publishing…" : "Publish Notice"}
 </Button>
 </form>
 </SectionCard>
 </FadeIn>

 <FadeIn index={1} className="lg:col-span-3">
 <SectionCard
 title="My Notices"
 icon={Megaphone}
 action={
 myNotices ? <Badge variant="secondary">{myNotices.length} published</Badge> : undefined
 }
 >
 {myNoticesLoading && !myNotices ? (
 <PanelLoader label="Loading your notices…" />
 ) : noticesError && !myNotices ? (
 <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-rose-200 bg-rose-50/60 p-8 text-center dark:border-rose-900/60 dark:bg-rose-950/20">
 <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-100 dark:bg-rose-950/50">
 <TriangleAlert className="h-5 w-5 text-rose-600 dark:text-rose-300" />
 </div>
 <p className="text-sm font-bold text-rose-800 dark:text-rose-200">Couldn&apos;t load your notices</p>
 <p className="max-w-sm text-xs text-rose-700/90 dark:text-rose-300/80">{noticesError}</p>
 <Button
 variant="outline"
 size="sm"
 className="mt-1"
 onClick={() => {
 setNoticesError(null);
 void loadMyNotices();
 }}
 >
 <RefreshCw className="h-3.5 w-3.5" />
 Retry
 </Button>
 </div>
 ) : !myNotices || myNotices.length === 0 ? (
 <EmptyState
 icon={Megaphone}
 title="No notices yet"
 hint="Publish your first notice — students and teachers are notified instantly."
 />
 ) : (
 <div className={SCROLL}>
 <div className="space-y-3">
 {myNotices.map((n, i) => (
 <FadeIn key={n.id} index={i} className="rounded-xl border p-3 transition-shadow hover:shadow-md">
 <div className="flex items-start justify-between gap-2">
 <div className="min-w-0">
 <div className="flex items-center gap-1.5">
 {n.isPinned && <Pin className="h-3.5 w-3.5 shrink-0 text-amber-500" />}
 {n.isAutoGenerated && <Badge variant="outline" className="h-4 border-dashed px-1.5 py-0 text-[9px] font-bold uppercase tracking-wide">Auto</Badge>}
 <p className="truncate text-sm font-semibold">{n.title}</p>
 </div>
 <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{n.content}</p>
 </div>
 <Button
 variant="ghost"
 size="icon"
 aria-label={`Delete notice ${n.title}`}
 className="h-9 w-9 sm:h-8 sm:w-8 shrink-0 text-rose-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
 onClick={() => setNoticeDeleteId(n.id)}
 >
 <Trash2 className="h-4 w-4" />
 </Button>
 </div>
 <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
 <CategoryBadge category={n.category} />
 {n.audience && n.audience !== "all" && (
 <span className="inline-flex items-center gap-0.5 rounded-full bg-muted px-2 py-0.5 font-semibold">
 <Users className="h-3 w-3" /> {n.audience === "students" ? "Students" : "Teachers"} only
 </span>
 )}
 {n.semester != null && (
 <span className="rounded-full bg-muted px-2 py-0.5 font-semibold">Sem {n.semester} batch</span>
 )}
 <span className="ml-auto">{timeAgo(n.createdAt)}</span>
 </div>
 </FadeIn>
 ))}
 </div>
 </div>
 )}
 </SectionCard>
 </FadeIn>

 {/* notice delete confirm */}
 <AlertDialog open={noticeDeleteId !== null} onOpenChange={(o) => { if (!o) setNoticeDeleteId(null); }}>
 <AlertDialogContent>
 <AlertDialogHeader>
 <AlertDialogTitle>Delete this notice?</AlertDialogTitle>
 <AlertDialogDescription>
 This removes the notice for everyone in the department. This action cannot be undone.
 </AlertDialogDescription>
 </AlertDialogHeader>
 <AlertDialogFooter>
 <AlertDialogCancel disabled={noticeDeleting}>Cancel</AlertDialogCancel>
 <AlertDialogAction
 className="bg-rose-600 text-white hover:bg-rose-700"
 disabled={noticeDeleting}
 onClick={(e) => {
 e.preventDefault();
 void confirmNoticeDelete();
 }}
 >
 {noticeDeleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
 Delete
 </AlertDialogAction>
 </AlertDialogFooter>
 </AlertDialogContent>
 </AlertDialog>
 </TabsContent>

 {/* ============ INSIGHTS (Day 42) ============ */}
 <TabsContent value="insights" className="mt-4 space-y-4">
 <AskHubCard role="teacher" />
 {insightsLoading && !insights ? (
 <PanelLoader label="Analysing your class performance…" />
 ) : insightsError && !insights ? (
 <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-rose-200 bg-rose-50/60 p-8 text-center dark:border-rose-900/60 dark:bg-rose-950/20">
 <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-100 dark:bg-rose-950/50">
 <TriangleAlert className="h-5 w-5 text-rose-600 dark:text-rose-300" />
 </div>
 <p className="text-sm font-bold text-rose-800 dark:text-rose-200">Couldn&apos;t load your insights</p>
 <p className="max-w-sm text-xs text-rose-700/90 dark:text-rose-300/80">{insightsError}</p>
 <Button
 variant="outline"
 size="sm"
 className="mt-1"
 onClick={() => {
 setInsightsError(null);
 void loadInsights();
 }}
 >
 <RefreshCw className="h-3.5 w-3.5" />
 Retry
 </Button>
 </div>
 ) : !insights ? (
 <EmptyState
 icon={TrendingUp}
 title="Insights unavailable"
 hint="We couldn't load your insights just now — switch tabs and come back, or refresh the page."
 />
 ) : insights.courseStats.length === 0 ? (
 <EmptyState
 icon={BarChart3}
 title="No results entered yet"
 hint="Enter results in the Results tab — insights will appear automatically."
 />
 ) : (
 <>
 <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
 <StatPill label="Mark Entries" value={insights.totalEntries} tone="green" />
 <StatPill label="Courses Graded" value={insights.courseStats.length} tone="navy" />
 <StatPill label="Assignments Given" value={insights.assignmentCount} tone="gold" />
 <StatPill
 label="Needs Attention"
 value={insights.courseStats.reduce((a, c) => a + c.atRiskStudents.length, 0)}
 tone="rust"
 />
 </div>

 <ChartCard title="Weekly Teaching Load" icon={CalendarDays} height={220}>
 <VBarChart data={insights.weeklyLoad} color={CHART_COLORS.green} valueLabel="Classes" />
 </ChartCard>

 {insights.courseStats.map((c) => (
 <SectionCard
 key={c.courseId}
 title={`${c.courseCode} — ${c.courseName}`}
 icon={BookOpen}
 action={
 <div className="flex items-center gap-2">
 <Badge variant="outline" className="font-display text-sm font-bold">
 {c.grade}
 </Badge>
 <Badge className="bg-[#2D4F35] text-white hover:bg-[#3A6B47]">
 Avg {c.avgPct}%
 </Badge>
 </div>
 }
 >
 <div className="space-y-4">
 <div className="grid gap-4 md:grid-cols-2">
 <div className="h-44">
 <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
 Average by exam type
 </p>
 <VBarChart
 data={c.examBreakdown.map((e) => ({
 label: e.examType === "ct1" ? "CT-1" : e.examType === "ct2" ? "CT-2" : e.examType.charAt(0).toUpperCase() + e.examType.slice(1),
 value: e.avgPct,
 }))}
 color={CHART_COLORS.gold}
 valueLabel="Avg %"
 />
 </div>
 <div className="h-44">
 <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
 Top performers (≥70%)
 </p>
 {c.topStudents.length === 0 ? (
 <div className="flex h-[85%] items-center justify-center rounded-xl border border-dashed text-xs text-muted-foreground">
 No one above 70% yet
 </div>
 ) : (
 <HBarChart
 data={c.topStudents.map((s) => ({
 label: s.name.split(" ")[0] + (s.roll ? ` · ${s.roll}` : ""),
 value: s.avgPct,
 }))}
 color={CHART_COLORS.green}
 />
 )}
 </div>
 </div>

 {c.atRiskStudents.length > 0 && (
 <div className="rounded-xl border border-[#C8442E]/30 bg-[#C8442E]/5 p-3">
 <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#C8442E]">
 <AlertTriangle className="h-3.5 w-3.5" />
 At-risk students (below 40%) — {c.atRiskStudents.length}
 </p>
 <div className="flex flex-wrap gap-1.5">
 {c.atRiskStudents.map((s) => (
 <Badge key={s.name + s.roll} variant="outline" className="border-[#C8442E]/40 text-[#C8442E]">
 {s.name}
 {s.roll ? ` · ${s.roll}` : ""} — {s.avgPct}%
 </Badge>
 ))}
 </div>
 </div>
 )}
 </div>
 </SectionCard>
 ))}

 {insights.upcomingAssignments.length > 0 && (
 <SectionCard title="Upcoming deadlines" icon={ClipboardList}>
 <div className="space-y-2">
 {insights.upcomingAssignments.map((a) => (
 <div key={a.id} className="flex items-center justify-between rounded-xl border px-3 py-2 text-sm">
 <p className="truncate font-medium">{a.title}</p>
 {/* fmtDate parses date-only strings as a local calendar date —
 new Date("YYYY-MM-DD") shifts the day for UTC-negative visitors
 (same fix as dueChip). */}
 <Badge variant="outline">{a.dueDate ? fmtDate(a.dueDate) : "No due date"}</Badge>
 </div>
 ))}
 </div>
 </SectionCard>
 )}
 </>
 )}
 </TabsContent>
 </Tabs>

 {/* class action dialog — opened from the timetable grid, the
 Today list or the All-Classes list (one shared instance) */}
 <ClassActionDialog
 schedule={actionSchedule}
 open={actionOpen}
 onOpenChange={setActionOpen}
 rooms={rooms}
 timeSlots={timeSlots}
 activeChanges={actionSchedule ? activeChangesFor(actionSchedule.id) : []}
 onSubmitted={handleClassActionSubmitted}
 />
 </div>
 );
}

/* Client-side mount flag to avoid SSR/CSR date drift (greetings, "today" lists) */
const emptySubscribe = () => () => {};
function useMountedFlag(): boolean {
 return useSyncExternalStore(emptySubscribe, () => true, () => false);
}
