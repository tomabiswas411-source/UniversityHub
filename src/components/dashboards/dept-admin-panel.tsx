"use client";

/* The dialog components intentionally hydrate their form state when the
 * controlled `open` prop flips — a deliberate sync-on-open pattern for every
 * editor dialog in this file. */
/* eslint-disable react-hooks/set-state-in-effect */

import {
 useCallback,
 useEffect,
 useMemo,
 useRef,
 useState,
 type ChangeEvent,
 type ReactNode,
} from "react";
import { motion } from "framer-motion";
import {
 ArrowLeftRight,
 ArrowRight,
 Award,
 BarChart3,
 Ban,
 BookOpen,
 CalendarDays,
 CalendarX2,
 Clock,
 DoorOpen,
 Download,
 FileText,
 GraduationCap,
 LayoutGrid,
 Loader2,
 Megaphone,
 Paperclip,
 Pencil,
 Pin,
 Plus,
 Power,
 RefreshCw,
 Scale,
 ScanLine,
 Search,
 Trash2,
 TrendingDown,
 Upload,
 Users,
} from "lucide-react";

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
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import {
 DASHBOARD_SECTIONS,
 EmptyState,
 GRADIENT_BTN,
 ExamTypeBadge,
 GRADIENT_ICON,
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
 DonutChart,
 HBarChart,
 MultiLineChart,
 StatPill,
 VBarChart,
} from "@/components/dashboards/analytics-charts";
import { timeAgo } from "@/components/shared/notification-bell";
import { DeptReportCenter } from "@/components/dashboards/report-sheets";
import { NotificationDeliveryCard } from "@/components/dashboards/notification-delivery-card";
import AskHubCard from "@/components/shared/ask-hub-card";
import { AiNoticeComposer } from "@/components/shared/ai-notice-composer";
import ExamManagerCard from "@/components/dashboards/exam-manager-card";
import ExamReviewCard from "@/components/dashboards/exam-review-card";
import TimetableGeneratorCard from "@/components/dashboards/timetable-generator-card";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api-client";
import { downloadCsv, downloadCsvText } from "@/lib/csv";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";
import { useT } from "@/store/lang-store";
import type {
 CourseDTO,
 DayOfWeek,
 DeptStatsDTO,
 NoticeDTO,
 ProgramDTO,
 RoomDTO,
 ScheduleDTO,
 TimeSlotDTO,
 UserDTO,
} from "@/types";
import { DAYS_OF_WEEK, DAY_LABELS } from "@/types";

/* ============================================================
 DeptAdminPanel — "Aurora Royale" command center for a
 Department Head managing exactly ONE department.
 ============================================================ */

/* ---------------- local row / payload types ---------------- */

/** Students come back with a nested program object (shape may vary). */
type StudentRow = UserDTO & {
 program?: { shortName?: string | null } | null;
 programName?: string | null;
};

type CourseRow = CourseDTO & { programShortName?: string | null };

interface ManageOverview {
 teachers: UserDTO[];
 students: StudentRow[];
 courses: CourseRow[];
 rooms: RoomDTO[];
 timeSlots: TimeSlotDTO[];
 programs: ProgramDTO[];
 notices: NoticeDTO[];
 schedules: ScheduleDTO[];
}

interface DeptAnalytics {
 hasData: boolean;
 totalResults: number;
 avgPerformance: number;
 passRate: number;
 recentChanges: number;
 noticesCount: number;
 gradeDistribution: { letter: string; count: number }[];
 examAverages: { label: string; value: number; count: number }[];
 teacherLoad: { label: string; value: number }[];
 weeklyDensity: { label: string; value: number }[];
 studentsPerProgram: { label: string; value: number }[];
 studentsPerSemester: { label: string; value: number }[];
 coursesPerSemester: { label: string; value: number }[];
 attendanceTrend?: {
 hasData: boolean;
 series: string[];
 rows: Record<string, string | number>[];
 weeks: number;
 };
 workload?: {
 hasData: boolean;
 balance: number;
 busiest: string | null;
 lightest: string | null;
 avgLoad: number;
 teachers: number;
 };
 attendance: {
 hasData: boolean;
 rate: number;
 totalMarked: number;
 present: number;
 absent: number;
 late: number;
 excused: number;
 perCourse: { courseId: string; label: string; value: number }[];
 };
}

type ManageEntity =
 | "teachers"
 | "students"
 | "courses"
 | "rooms"
 | "timeslots"
 | "programs"
 | "notices"
 | "schedules";

/* ---------------- oversight payload types (Class Changes / attendance
 register / QR sessions — GET /api/manage/{changes|attendance-report|sessions}) */

interface ChangeRow {
 id: string;
 changeType: string;
 effectiveDate: string;
 reason: string;
 courseCode: string;
 courseName: string;
 teacherName: string;
 originalStartTime: string | null;
 originalEndTime: string | null;
 originalRoomNumber: string | null;
 originalDay: string | null;
 newStartTime: string | null;
 newEndTime: string | null;
 newRoomNumber: string | null;
 newDay: string | null;
 createdAt: string;
}

interface ChangesResponse {
 changes: ChangeRow[];
 counts: Record<string, number>;
 windowDays: number;
}

interface AttReportRow {
 studentId: string;
 fullName: string;
 rollNumber: string | null;
 studentIdNumber: string | null;
 programShort: string | null;
 semester: number | null;
 isActive: boolean;
 present: number;
 late: number;
 absent: number;
 excused: number;
 marked: number;
 rate: number | null;
}

interface AttReportResponse {
 students: AttReportRow[];
 summary: {
 totalStudents: number;
 totalMarked: number;
 deptRate: number | null;
 shortStudents: number;
 shortageLine: number;
 };
}

interface DeptSessionRow {
 id: string;
 date: string;
 durationSec: number;
 startsAt: string;
 expiresAt: string;
 presentCount: number;
 geoRadiusM: number | null;
 schedule: { courseCode: string; courseName?: string | null; semester?: number | null };
 teacher: { fullName: string };
}

interface ClosedSessionRow {
 id: string;
 date: string;
 presentCount: number;
 expiresAt: string;
 schedule: { courseCode: string };
 teacher: { fullName: string };
}

interface SessionsResponse {
 active: DeptSessionRow[];
 closedToday: ClosedSessionRow[];
}

const CHANGE_TYPE_META: Record<string, { label: string; cls: string }> = {
 cancelled: { label: "Cancelled", cls: "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300" },
 rescheduled: { label: "Rescheduled", cls: "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300" },
 room_changed: { label: "Room moved", cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300" },
 time_changed: { label: "Time moved", cls: "bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300" },
 extra_class: { label: "Extra class", cls: "bg-violet-100 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300" },
};

const fmtDayLabel = (d: string | null): string => {
 if (!d) return "—";
 const idx = DAYS_OF_WEEK.indexOf(d as (typeof DAYS_OF_WEEK)[number]);
 return idx >= 0 ? DAY_LABELS[idx] : d;
};

interface TeacherPayload {
 fullName: string;
 email: string;
 password?: string;
 designation: string | null;
 phone: string | null;
 officeRoom: string | null;
 bio: string | null;
}

interface StudentPayload {
 fullName: string;
 studentIdNumber: string;
 rollNumber: string;
 programId: string | null;
 semester: number | null;
 section: string | null;
 phone: string | null;
}

interface CoursePayload {
 code: string;
 name: string;
 programId: string;
 semester: number;
 type: "theory" | "lab";
 creditHours?: number;
}

interface RoomPayload {
 roomNumber: string;
 building: string | null;
 type: "classroom" | "lab" | "seminar";
 capacity?: number;
}

interface SlotPayload {
 label: string;
 startTime: string;
 endTime: string;
 slotOrder?: number;
 isBreak: boolean;
}

interface ProgramPayload {
 name: string;
 shortName: string;
 semesterCount?: number;
}

interface NoticePayload {
 title: string;
 content: string;
 category: NoticeDTO["category"];
 audience: NoticeDTO["audience"];
 programId: string | null;
 semester: number | null;
 isPinned: boolean;
 attachmentURL: string | null;
 expiryDate: string | null;
}

/* D13: dept-wide assignment / result oversight rows (manage API) */
interface DeptAssignmentRow {
 id: string;
 title: string;
 description: string;
 dueDate: string | null;
 maxMarks: number | null;
 courseId: string;
 course?: { code: string; name: string } | null;
 teacher?: { fullName: string } | null;
 createdAt: string;
}

interface DeptResultRow {
 id: string;
 courseId: string;
 examType: string;
 marks: number;
 maxMarks: number;
 grade: string | null;
 course?: { code: string; name: string } | null;
 student?: {
 fullName: string;
 rollNumber: string | null;
 studentIdNumber: string | null;
 } | null;
 updatedAt: string;
}

/* D10-11: CSV import preview contract */
interface ImportRowError {
 row: number; // 1-based file row (header = 1); -1 = already in database
 message: string;
}

interface ImportPreview {
 totalRows: number;
 valid: number;
 errors: ImportRowError[];
 committed: boolean;
}

interface SchedulePayload {
 courseId: string;
 teacherId: string;
 roomId: string;
 timeSlotId: string;
 programId: string;
 semester: number;
 dayOfWeek: DayOfWeek;
}

interface ScheduleEditPayload {
 dayOfWeek: DayOfWeek;
 timeSlotId: string;
 /** optional room move — applied together with the day/slot change */
 roomId?: string;
}

type DeleteTarget = {
 kind: ManageEntity;
 id: string;
 label: string;
};

/* ---------------- constants ---------------- */

const NOTICE_CATEGORIES: Array<{ value: NoticeDTO["category"]; label: string }> = [
 { value: "academic", label: "Academic" },
 { value: "exam", label: "Exam" },
 { value: "event", label: "Event" },
 { value: "general", label: "General" },
 { value: "schedule_change", label: "Schedule change" },
 { value: "assignment", label: "Assignment" },
];

const AUDIENCES: Array<{ value: NoticeDTO["audience"]; label: string }> = [
 { value: "all", label: "Everyone" },
 { value: "students", label: "Students only" },
 { value: "teachers", label: "Teachers only" },
];

const ROOM_TYPES: Array<{ value: RoomDTO["type"]; label: string }> = [
 { value: "classroom", label: "Classroom" },
 { value: "lab", label: "Lab" },
 { value: "seminar", label: "Seminar" },
];

/* Tab sections come from DASHBOARD_SECTIONS.dept_admin (dashboard-shared) —
   the shared rail + this panel's pill strip must stay identical. */

/* ---------------- helpers ---------------- */

function errMsg(err: unknown): string {
 return err instanceof Error ? err.message : "Something went wrong";
}

function programShortOf(s: StudentRow): string {
 return s.program?.shortName ?? s.programName ?? "";
}

/* ---------------- tiny UI atoms ---------------- */

function Field({
 label,
 required,
 children,
}: {
 label: string;
 required?: boolean;
 children: ReactNode;
}) {
 return (
 <div className="space-y-1.5">
 <Label className="text-xs font-medium text-muted-foreground">
 {label}
 {required && <span className="text-rose-500"> *</span>}
 </Label>
 {children}
 </div>
 );
}

function NoticeCategoryBadge({ category }: { category: NoticeDTO["category"] }) {
 const map: Record<NoticeDTO["category"], { label: string; cls: string }> = {
 academic: {
 label: "Academic",
 cls: "bg-green/10 text-green",
 },
 exam: {
 label: "Exam",
 cls: "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300",
 },
 event: {
 label: "Event",
 cls: "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
 },
 general: { label: "General", cls: "bg-muted text-muted-foreground" },
 schedule_change: {
 label: "Schedule",
 cls: "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
 },
 assignment: {
 label: "Assignment",
 cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
 },
 };
 const item = map[category] ?? map.general;
 return (
 <span
 className={cn(
 "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
 item.cls
 )}
 >
 {item.label}
 </span>
 );
}

function AudienceBadge({ audience }: { audience: NoticeDTO["audience"] }) {
 const map: Record<NoticeDTO["audience"], { label: string; cls: string }> = {
 all: {
 label: "Everyone",
 cls: "bg-green/10 text-green",
 },
 students: {
 label: "Students",
 cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
 },
 teachers: {
 label: "Teachers",
 cls: "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
 },
 };
 const item = map[audience] ?? map.all;
 return (
 <span
 className={cn(
 "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
 item.cls
 )}
 >
 {item.label}
 </span>
 );
}

function RoomTypeBadge({ type }: { type: RoomDTO["type"] }) {
 const map: Record<RoomDTO["type"], { label: string; cls: string }> = {
 classroom: {
 label: "Classroom",
 cls: "bg-green/10 text-green",
 },
 lab: {
 label: "Lab",
 cls: "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
 },
 seminar: {
 label: "Seminar",
 cls: "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
 },
 };
 const item = map[type] ?? map.classroom;
 return (
 <span
 className={cn(
 "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
 item.cls
 )}
 >
 {item.label}
 </span>
 );
}

function ConfirmDialog({
 open,
 onOpenChange,
 title,
 description,
 loading = false,
 confirmLabel = "Delete",
 onConfirm,
}: {
 open: boolean;
 onOpenChange: (open: boolean) => void;
 title: string;
 description: string;
 loading?: boolean;
 /** "Deactivate" for user rows (the API soft-deletes accounts). */
 confirmLabel?: string;
 onConfirm: () => void;
}) {
 return (
 <AlertDialog open={open} onOpenChange={onOpenChange}>
 <AlertDialogContent>
 <AlertDialogHeader>
 <AlertDialogTitle>{title}</AlertDialogTitle>
 <AlertDialogDescription>{description}</AlertDialogDescription>
 </AlertDialogHeader>
 <AlertDialogFooter>
 <AlertDialogCancel disabled={loading}>Cancel</AlertDialogCancel>
 {/* preventDefault keeps the dialog open while the async delete runs */}
 <AlertDialogAction
 className="bg-rose-600 text-white hover:bg-rose-700"
 onClick={(e) => {
 e.preventDefault();
 onConfirm();
 }}
 disabled={loading}
 >
 {loading && <Loader2 className="h-4 w-4 animate-spin" />}
 {confirmLabel}
 </AlertDialogAction>
 </AlertDialogFooter>
 </AlertDialogContent>
 </AlertDialog>
 );
}

/* ============================================================
 Main panel
 ============================================================ */

export function DeptAdminPanel({
 tab,
 onTabChange,
}: {
 /** Active section — mirrors the ?tab= URL param (sidebar rail). */
 tab?: string;
 onTabChange?: (tab: string) => void;
}) {
 const user = useAuthStore((s) => s.user);
 const departmentId = user?.departmentId ?? null;
 /* D65-66: inline help hints (InfoHint tips) read the active language. */
 const t = useT();

 /* Section state — URL-driven when valid (sidebar rail), local pill
    clicks sync back to the URL via onTabChange. */
 const [localTab, setLocalTab] = useState("overview");
 const activeTab =
 tab && DASHBOARD_SECTIONS.dept_admin.some((t) => t.value === tab) ? tab : localTab;
 const handleTabChange = (v: string) => {
 setLocalTab(v);
 onTabChange?.(v);
 };

 /* -------- data -------- */
 const [loading, setLoading] = useState(true);
 const [stats, setStats] = useState<DeptStatsDTO | null>(null);
 const [teachers, setTeachers] = useState<UserDTO[]>([]);
 const [students, setStudents] = useState<StudentRow[]>([]);
 const [courses, setCourses] = useState<CourseRow[]>([]);
 const [rooms, setRooms] = useState<RoomDTO[]>([]);
 const [slots, setSlots] = useState<TimeSlotDTO[]>([]);
 const [programs, setPrograms] = useState<ProgramDTO[]>([]);
 const [notices, setNotices] = useState<NoticeDTO[]>([]);
 const [schedules, setSchedules] = useState<ScheduleDTO[]>([]);
 const [analytics, setAnalytics] = useState<DeptAnalytics | null>(null);
 // Analytics load failure vs "still loading" — without this the tab spins forever
 const [analyticsError, setAnalyticsError] = useState<string | null>(null);
 const [analyticsLoading, setAnalyticsLoading] = useState(false);

 /* -------- dialogs -------- */
 const [teacherOpen, setTeacherOpen] = useState(false);
 const [editingTeacher, setEditingTeacher] = useState<UserDTO | null>(null);
 const [studentOpen, setStudentOpen] = useState(false);
 const [editingStudent, setEditingStudent] = useState<StudentRow | null>(null);
 const [courseOpen, setCourseOpen] = useState(false);
 const [editingCourse, setEditingCourse] = useState<CourseRow | null>(null);
 const [programOpen, setProgramOpen] = useState(false);
 const [editingProgram, setEditingProgram] = useState<ProgramDTO | null>(null);
 const [roomOpen, setRoomOpen] = useState(false);
 const [editingRoom, setEditingRoom] = useState<RoomDTO | null>(null);
 const [slotOpen, setSlotOpen] = useState(false);
 const [editingSlot, setEditingSlot] = useState<TimeSlotDTO | null>(null);
 const [noticeOpen, setNoticeOpen] = useState(false);
 const [editingNotice, setEditingNotice] = useState<NoticeDTO | null>(null);
 const [addClassOpen, setAddClassOpen] = useState(false);
 const [editClassOpen, setEditClassOpen] = useState(false);
 const [editingSchedule, setEditingSchedule] = useState<ScheduleDTO | null>(null);
 const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
 const [deleting, setDeleting] = useState(false);

 /* -------- D10-11: CSV import -------- */
 const [importEntity, setImportEntity] = useState<"teachers" | "students" | null>(null);

 /* -------- D12: batch semester promotion -------- */
 const [promoteOpen, setPromoteOpen] = useState(false);

 /* -------- D13: assignments + results oversight (lazy tabs) -------- */
 const [assignments, setAssignments] = useState<DeptAssignmentRow[] | null>(null);
 const [assignmentsLoading, setAssignmentsLoading] = useState(false);
 const [assignmentsError, setAssignmentsError] = useState<string | null>(null);
 const [editingAssignment, setEditingAssignment] = useState<DeptAssignmentRow | null>(null);
 const [deleteAssignmentTarget, setDeleteAssignmentTarget] = useState<DeptAssignmentRow | null>(null);
 const [assignmentBusy, setAssignmentBusy] = useState(false);
 const [results, setResults] = useState<DeptResultRow[] | null>(null);
 const [resultsLoading, setResultsLoading] = useState(false);
 const [resultsError, setResultsError] = useState<string | null>(null);
 const [resultCourseFilter, setResultCourseFilter] = useState("all");
 const [resultExamFilter, setResultExamFilter] = useState("all");

 /* -------- search -------- */
 const [teacherQuery, setTeacherQuery] = useState("");
 const [studentQuery, setStudentQuery] = useState("");

 /* ---------------- loaders ---------------- */

 /* Monotonic request id — a stale overview/stats response (e.g. one
 that was in flight while a save's silent reload landed) must never
 overwrite the fresher post-save data. */
 const loadReqSeq = useRef(0);

 const load = useCallback(
 async (silent = false) => {
 if (!departmentId) {
 setLoading(false);
 return;
 }
 if (!silent) setLoading(true);
 const seq = ++loadReqSeq.current;
 try {
 const q = `?departmentId=${departmentId}`;
 const [ov, st] = await Promise.all([
 apiGet<ManageOverview>(`/api/manage/overview${q}`),
 apiGet<DeptStatsDTO>(`/api/manage/stats${q}`),
 ]);
 if (seq !== loadReqSeq.current) return; // stale — a newer load superseded it
 setTeachers(ov.teachers ?? []);
 setStudents(ov.students ?? []);
 setCourses(ov.courses ?? []);
 setRooms(ov.rooms ?? []);
 setSlots(ov.timeSlots ?? []);
 setPrograms(ov.programs ?? []);
 setNotices(ov.notices ?? []);
 setSchedules(ov.schedules ?? []);
 setStats(st ?? null);
 } catch (err) {
 if (seq !== loadReqSeq.current) return;
 toast({
 title: "Failed to load department data",
 description: errMsg(err),
 variant: "destructive",
 });
 } finally {
 if (!silent && seq === loadReqSeq.current) setLoading(false);
 }
 },
 [departmentId]
 );

 useEffect(() => {
 void load();
 }, [load]);

 /* Analytics is lazy — fetched the first time the Analytics tab is
    activated (pill click or deep link), never on panel mount. */
 const loadAnalytics = useCallback(async () => {
 if (!departmentId || analyticsLoading) return;
 setAnalyticsLoading(true);
 try {
 const v = await apiGet<DeptAnalytics>(
 `/api/manage/analytics?departmentId=${departmentId}`
 );
 setAnalytics(v);
 setAnalyticsError(null);
 } catch (err) {
 setAnalytics(null);
 setAnalyticsError(errMsg(err));
 } finally {
 setAnalyticsLoading(false);
 }
 }, [departmentId, analyticsLoading]);

 useEffect(() => {
 if (activeTab === "analytics" && !analytics && !analyticsLoading && !analyticsError) {
 void loadAnalytics();
 }
 }, [activeTab, analytics, analyticsLoading, analyticsError, loadAnalytics]);

 /* -------- oversight data: Class Changes tab (lazy) -------- */
 const [changes, setChanges] = useState<ChangesResponse | null>(null);
 const [changesLoading, setChangesLoading] = useState(false);
 const [changesError, setChangesError] = useState<string | null>(null);
 const [changeTypeFilter, setChangeTypeFilter] = useState("all");

 const loadChanges = useCallback(async () => {
 if (!departmentId || changesLoading) return;
 setChangesLoading(true);
 try {
 const v = await apiGet<ChangesResponse>(
 `/api/manage/changes?departmentId=${departmentId}`
 );
 setChanges(v);
 setChangesError(null);
 } catch (err) {
 setChanges(null);
 setChangesError(errMsg(err));
 } finally {
 setChangesLoading(false);
 }
 }, [departmentId, changesLoading]);

 useEffect(() => {
 if (activeTab === "changes" && !changes && !changesLoading && !changesError) {
 void loadChanges();
 }
 }, [activeTab, changes, changesLoading, changesError, loadChanges]);

 /* -------- oversight data: per-student attendance register (lazy,
      fetched the first time the Analytics tab opens — the shortage
      watchlist card lives there, next to the attendance charts) -------- */
 const [attReport, setAttReport] = useState<AttReportResponse | null>(null);
 const [attReportLoading, setAttReportLoading] = useState(false);
 const [attReportError, setAttReportError] = useState<string | null>(null);
 const [attQuery, setAttQuery] = useState("");
 const [attProgramFilter, setAttProgramFilter] = useState("all");
 const [attSemesterFilter, setAttSemesterFilter] = useState("all");

 const loadAttReport = useCallback(async () => {
 if (!departmentId || attReportLoading) return;
 setAttReportLoading(true);
 try {
 const v = await apiGet<AttReportResponse>(
 `/api/manage/attendance-report?departmentId=${departmentId}`
 );
 setAttReport(v);
 setAttReportError(null);
 } catch (err) {
 setAttReport(null);
 setAttReportError(errMsg(err));
 } finally {
 setAttReportLoading(false);
 }
 }, [departmentId, attReportLoading]);

 useEffect(() => {
 if (activeTab === "analytics" && !attReport && !attReportLoading && !attReportError) {
 void loadAttReport();
 }
 }, [activeTab, attReport, attReportLoading, attReportError, loadAttReport]);

 /* -------- D13: assignments loader (lazy, Assignments tab) -------- */
 const loadAssignments = useCallback(async () => {
 if (!departmentId || assignmentsLoading) return;
 setAssignmentsLoading(true);
 try {
 const v = await apiGet<{ assignments: DeptAssignmentRow[] }>(
 `/api/manage/assignments?departmentId=${departmentId}`
 );
 setAssignments(v.assignments ?? []);
 setAssignmentsError(null);
 } catch (err) {
 setAssignments(null);
 setAssignmentsError(errMsg(err));
 } finally {
 setAssignmentsLoading(false);
 }
 }, [departmentId, assignmentsLoading]);

 useEffect(() => {
 if (
 activeTab === "assignments" &&
 !assignments &&
 !assignmentsLoading &&
 !assignmentsError
 ) {
 void loadAssignments();
 }
 }, [activeTab, assignments, assignmentsLoading, assignmentsError, loadAssignments]);

 async function deleteAssignment() {
 if (!deleteAssignmentTarget) return;
 setAssignmentBusy(true);
 try {
 await apiDelete(
 `/api/teacher/assignments?id=${encodeURIComponent(deleteAssignmentTarget.id)}`
 );
 toast({
 title: "Assignment deleted",
 description: deleteAssignmentTarget.title,
 });
 setDeleteAssignmentTarget(null);
 await loadAssignments();
 } catch (err) {
 toast({ title: "Delete failed", description: errMsg(err), variant: "destructive" });
 } finally {
 setAssignmentBusy(false);
 }
 }

 async function submitAssignmentEdit(
 id: string,
 payload: Record<string, unknown>
 ): Promise<boolean> {
 try {
 await apiPut(`/api/teacher/assignments?id=${encodeURIComponent(id)}`, payload);
 toast({ title: "Assignment updated" });
 await loadAssignments();
 return true;
 } catch (err) {
 toast({ title: "Update failed", description: errMsg(err), variant: "destructive" });
 return false;
 }
 }

 /* -------- D13: results loader (lazy, Results tab) -------- */
 const loadResults = useCallback(async () => {
 if (!departmentId || resultsLoading) return;
 setResultsLoading(true);
 try {
 const v = await apiGet<{ results: DeptResultRow[] }>(
 `/api/manage/results?departmentId=${departmentId}`
 );
 setResults(v.results ?? []);
 setResultsError(null);
 } catch (err) {
 setResults(null);
 setResultsError(errMsg(err));
 } finally {
 setResultsLoading(false);
 }
 }, [departmentId, resultsLoading]);

 useEffect(() => {
 if (activeTab === "results" && !results && !resultsLoading && !resultsError) {
 void loadResults();
 }
 }, [activeTab, results, resultsLoading, resultsError, loadResults]);

 const filteredResults = useMemo(() => {
 if (!results) return [];
 return results.filter(
 (r) =>
 (resultCourseFilter === "all" || r.courseId === resultCourseFilter) &&
 (resultExamFilter === "all" || r.examType === resultExamFilter)
 );
 }, [results, resultCourseFilter, resultExamFilter]);

 /* -------- oversight data: live QR windows (Overview card) -------- */
 const [deptSessions, setDeptSessions] = useState<SessionsResponse | null>(null);
 const [deptSessionsLoading, setDeptSessionsLoading] = useState(false);
 const [killingSessionId, setKillingSessionId] = useState<string | null>(null);

 const loadDeptSessions = useCallback(async () => {
 if (!departmentId || deptSessionsLoading) return;
 setDeptSessionsLoading(true);
 try {
 const v = await apiGet<SessionsResponse>(
 `/api/manage/sessions?departmentId=${departmentId}`
 );
 setDeptSessions(v);
 } catch {
 // Silent — the Overview card simply stays empty; not a blocker.
 setDeptSessions({ active: [], closedToday: [] });
 } finally {
 setDeptSessionsLoading(false);
 }
 }, [departmentId, deptSessionsLoading]);

 useEffect(() => {
 // Same stability pattern as the analytics loader: the loading flag is
 // part of the guard, so the changing callback identity converges instead
 // of looping.
 if (!deptSessions && !deptSessionsLoading) void loadDeptSessions();
 }, [deptSessions, deptSessionsLoading, loadDeptSessions]);

 async function killDeptSession(id: string, label: string) {
 if (!departmentId) return;
 setKillingSessionId(id);
 try {
 await apiDelete(`/api/manage/sessions?departmentId=${departmentId}&id=${id}`);
 toast({
 title: "QR window closed",
 description: `${label} is no longer accepting check-ins.`,
 });
 await loadDeptSessions();
 } catch (err) {
 toast({ title: "Could not close the window", description: errMsg(err), variant: "destructive" });
 } finally {
 setKillingSessionId(null);
 }
 }

 /* CSV export of the attendance register — worst-first, same order the
    watchlist shows. Excel opens it directly (BOM handled by the helper). */
 function exportAttReportCsv() {
 if (!attReport) return;
 const line = attReport.summary.shortageLine;
 const esc = (v: unknown) => {
 const s = String(v ?? "");
 return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
 };
 const csv = [
 ["Student Attendance Register — department-wide"],
 [],
 ["Name", "Roll", "ID No", "Program", "Semester", "Marked", "Present", "Late", "Absent", "Excused", "Rate %", "Status"],
 ...attReport.students.map((r) => [
 r.fullName, r.rollNumber ?? "", r.studentIdNumber ?? "",
 r.programShort ?? "", r.semester ?? "", r.marked, r.present,
 r.late, r.absent, r.excused, r.rate ?? "",
 r.rate === null ? "not marked yet" : r.rate < line ? `below ${line}%` : "ok",
 ]),
 [],
 ["Department rate", attReport.summary.deptRate ?? ""],
 [`Students below ${line}%`, attReport.summary.shortStudents],
 ].map((r) => (r as (string | number)[]).map(esc).join(",")).join("\n");
 downloadCsvText(`attendance-register-${new Date().toISOString().slice(0, 10)}.csv`, csv);
 }

 /* ---------------- generic save / delete ---------------- */

 async function saveEntity<T>(
 entity: ManageEntity,
 payload: T,
 id: string | null,
 labels: { add: string; update: string; fail: string }
 ): Promise<boolean> {
 if (!departmentId) return false;
 try {
 if (id) {
 await apiPut(`/api/manage/${entity}?departmentId=${departmentId}&id=${id}`, payload);
 } else {
 await apiPost(`/api/manage/${entity}?departmentId=${departmentId}`, payload);
 }
 toast({ title: id ? labels.update : labels.add });
 await load(true);
 return true;
 } catch (err) {
 // 409 conflicts etc. surface the server's descriptive message here
 toast({ title: labels.fail, description: errMsg(err), variant: "destructive" });
 return false;
 }
 }

 async function confirmDelete() {
 if (!deleteTarget || !departmentId) return;
 const { kind, id, label } = deleteTarget;
 setDeleting(true);
 try {
 await apiDelete(`/api/manage/${kind}?departmentId=${departmentId}&id=${id}`);
 toast({ title: "Deleted", description: `${label} has been removed.` });
 setDeleteTarget(null);
 await load(true);
 } catch (err) {
 toast({ title: "Delete failed", description: errMsg(err), variant: "destructive" });
 } finally {
 setDeleting(false);
 }
 }

 /* Activate / deactivate a teacher or student — the same soft-delete
 contract the delete action uses (PUT /api/manage/{teachers|students}?id=),
 so admins can restore accounts instead of only removing them.
 /api/manage/users does not exist — route by the row's role. */
 const [togglingUserId, setTogglingUserId] = useState<string | null>(null);

 async function toggleUserActive(u: {
 id: string;
 role: string;
 fullName: string;
 isActive: boolean;
 }) {
 setTogglingUserId(u.id);
 try {
 await apiPut(
 `/api/manage/${u.role === "teacher" ? "teachers" : "students"}?id=${encodeURIComponent(u.id)}`,
 { isActive: !u.isActive }
 );
 toast({
 title: u.isActive ? "Account deactivated" : "Account activated",
 description: `${u.fullName} is now ${u.isActive ? "inactive" : "active"}.`,
 });
 await load(true);
 } catch (err) {
 toast({ title: "Could not update the account", description: errMsg(err), variant: "destructive" });
 } finally {
 setTogglingUserId(null);
 }
 }

 /* ---------------- derived data ---------------- */

 const sortedSlots = useMemo(
 () =>
 [...slots].sort(
 (a, b) => a.slotOrder - b.slotOrder || a.startTime.localeCompare(b.startTime)
 ),
 [slots]
 );

 const programMap = useMemo(
 () => new Map(programs.map((p) => [p.id, p])),
 [programs]
 );

 const sortedNotices = useMemo(
 () =>
 [...notices].sort(
 (a, b) =>
 Number(b.isPinned) - Number(a.isPinned) ||
 new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
 ),
 [notices]
 );

 const pinnedNotices = useMemo(
 () => sortedNotices.filter((n) => n.isPinned).slice(0, 4),
 [sortedNotices]
 );

 const sortedSchedules = useMemo(() => {
 const dayIdx = new Map(DAYS_OF_WEEK.map((d, i) => [d, i] as const));
 return [...schedules].sort(
 (a, b) =>
 (dayIdx.get(a.dayOfWeek) ?? 0) - (dayIdx.get(b.dayOfWeek) ?? 0) ||
 a.startTime.localeCompare(b.startTime)
 );
 }, [schedules]);

 const filteredTeachers = useMemo(() => {
 const q = teacherQuery.trim().toLowerCase();
 if (!q) return teachers;
 return teachers.filter((t) =>
 [t.fullName, t.email, t.designation].some((v) =>
 (v ?? "").toLowerCase().includes(q)
 )
 );
 }, [teachers, teacherQuery]);

 const filteredStudents = useMemo(() => {
 const q = studentQuery.trim().toLowerCase();
 if (!q) return students;
 return students.filter((s) =>
 [s.fullName, s.rollNumber, s.studentIdNumber, s.section].some((v) =>
 (v ?? "").toLowerCase().includes(q)
 )
 );
 }, [students, studentQuery]);

 const quickCounts = [
 { label: "Teachers", value: teachers.length, icon: GraduationCap },
 { label: "Students", value: students.length, icon: Users },
 { label: "Courses", value: courses.length, icon: BookOpen },
 { label: "Rooms", value: rooms.length, icon: DoorOpen },
 { label: "Time Slots", value: slots.length, icon: Clock },
 { label: "Programs", value: programs.length, icon: LayoutGrid },
 ];

 /* ---------------- dialog openers ---------------- */

 const openAddTeacher = () => {
 setEditingTeacher(null);
 setTeacherOpen(true);
 };
 const openEditTeacher = (t: UserDTO) => {
 setEditingTeacher(t);
 setTeacherOpen(true);
 };
 const openAddStudent = () => {
 setEditingStudent(null);
 setStudentOpen(true);
 };
 const openEditStudent = (s: StudentRow) => {
 setEditingStudent(s);
 setStudentOpen(true);
 };
 const openAddCourse = () => {
 setEditingCourse(null);
 setCourseOpen(true);
 };
 const openEditCourse = (c: CourseRow) => {
 setEditingCourse(c);
 setCourseOpen(true);
 };
 const openAddProgram = () => {
 setEditingProgram(null);
 setProgramOpen(true);
 };
 const openEditProgram = (p: ProgramDTO) => {
 setEditingProgram(p);
 setProgramOpen(true);
 };
 const openAddRoom = () => {
 setEditingRoom(null);
 setRoomOpen(true);
 };
 const openEditRoom = (r: RoomDTO) => {
 setEditingRoom(r);
 setRoomOpen(true);
 };
 const openAddSlot = () => {
 setEditingSlot(null);
 setSlotOpen(true);
 };
 const openEditSlot = (sl: TimeSlotDTO) => {
 setEditingSlot(sl);
 setSlotOpen(true);
 };
 const openEditClass = (s: ScheduleDTO) => {
 setEditingSchedule(s);
 setEditClassOpen(true);
 };

 /* ============================================================
 Render
 ============================================================ */

 if (!departmentId) {
 return (
 <EmptyState
 icon={Users}
 title="No department linked to your account"
 hint="Ask the university super admin to attach your account to a department, then sign in again."
 />
 );
 }

 if (loading) {
 return <PanelLoader label="Loading department control panel…" />;
 }

 return (
 <div className="space-y-6">
 {/* ---------- header strip ---------- */}
 <motion.div
 initial={{ opacity: 0, y: 12 }}
 animate={{ opacity: 1, y: 0 }}
 transition={{ duration: 0.35 }}
 >
 <header className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#241C15] via-[#2D4F35] to-[#241C15] p-5 text-white shadow-lg shadow-[#2D4F35]/25 sm:p-6">
 <div
 aria-hidden
 className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-white/10 blur-2xl"
 />
 <div
 aria-hidden
 className="pointer-events-none absolute -bottom-16 left-1/3 h-40 w-40 rounded-full bg-amber-300/20 blur-3xl"
 />
 <div className="relative flex flex-wrap items-start justify-between gap-3">
 <div className="min-w-0">
 <p className="truncate text-[11px] font-semibold uppercase tracking-[0.2em] text-white/75">
 {user?.universityName ?? "University"} ·{" "}
 {user?.departmentName ?? "Department"}
 </p>
 <h1 className="mt-1 text-xl font-bold sm:text-2xl">
 Department Control Panel
 </h1>
 <p className="mt-1 text-sm text-white/85">
 Welcome back, {user?.fullName} — run your department from one place.
 </p>
 </div>
 <Badge className="border border-white/30 bg-white/15 px-3 py-1.5 text-white backdrop-blur">
 Department Head
 </Badge>
 </div>
 </header>
 </motion.div>

 {/* ---------- stats row ---------- */}
 <section
 aria-label="Department statistics"
 className="grid grid-cols-2 gap-4 lg:grid-cols-4"
 >
 <StatCard
 icon={GraduationCap}
 label="Teachers"
 value={stats?.totalTeachers ?? teachers.length}
 tone="violet"
 delay={0}
 />
 <StatCard
 icon={Users}
 label="Students"
 value={stats?.totalStudents ?? students.length}
 tone="fuchsia"
 delay={0.05}
 />
 <StatCard
 icon={BookOpen}
 label="Courses"
 value={stats?.totalCourses ?? courses.length}
 tone="amber"
 delay={0.1}
 />
 <StatCard
 icon={CalendarDays}
 label="Today's Classes"
 value={stats?.todayClasses ?? 0}
 tone="emerald"
 delay={0.15}
 />
 </section>

 {/* ---------- tabs ---------- */}
 <Tabs value={activeTab} onValueChange={handleTabChange} className="gap-4">
 {/* lg+: sidebar rail owns sections; below lg: one pill row */}
 <div className="relative">
 <TabsList className={MOBILE_TABS_LIST}>
 {DASHBOARD_SECTIONS.dept_admin.map((t) => (
 <TabsTrigger key={t.value} value={t.value} className={cn(MOBILE_TAB_TRIGGER)}>
 <t.icon className="h-3.5 w-3.5" />
 <span>{t.label}</span>
 </TabsTrigger>
 ))}
 </TabsList>
 <div className={MOBILE_TABS_FADE} />
 </div>

 {/* ===== Overview ===== */}
 <TabsContent value="overview" className="space-y-4">
 <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
 <SectionCard
 title="Weekly Timetable"
 icon={CalendarDays}
 className="xl:col-span-2"
 action={<Badge variant="outline">{schedules.length} classes</Badge>}
 >
 {schedules.length === 0 || sortedSlots.length === 0 ? (
 <EmptyState
 icon={CalendarDays}
 title="No classes scheduled yet"
 hint="Head to the Schedule tab to add your first class."
 />
 ) : (
 <TimetableGrid schedules={schedules} timeSlots={sortedSlots} />
 )}
 </SectionCard>

 <div className="space-y-4">
 <SectionCard title="Quick Counts" icon={LayoutGrid}>
 <div className="grid grid-cols-2 gap-2">
 {quickCounts.map((qc) => (
 <div
 key={qc.label}
 className="flex items-center gap-2 rounded-xl border p-2.5"
 >
 <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-green/10 ">
 <qc.icon className="h-4 w-4 text-green" />
 </span>
 <div className="min-w-0">
 <p className="text-lg font-bold leading-none">{qc.value}</p>
 <p className="truncate text-[11px] text-muted-foreground">
 {qc.label}
 </p>
 </div>
 </div>
 ))}
 </div>
 </SectionCard>

 <SectionCard
 title="Pinned Notices"
 icon={Pin}
 action={
 <Badge className="bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
 {pinnedNotices.length}
 </Badge>
 }
 >
 {pinnedNotices.length === 0 ? (
 <EmptyState
 icon={Megaphone}
 title="No pinned notices"
 hint="Pin important notices from the Notices tab."
 />
 ) : (
 <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
 {pinnedNotices.map((n) => (
 <div key={n.id} className="rounded-xl border p-3">
 <div className="flex items-center gap-1.5">
 <Pin className="h-3.5 w-3.5 shrink-0 text-amber-500" />
 <p className="truncate text-sm font-semibold">{n.title}</p>
 </div>
 <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
 {n.content}
 </p>
 <div className="mt-2 flex flex-wrap items-center gap-1.5">
 <NoticeCategoryBadge category={n.category} />
 <span className="text-[11px] text-muted-foreground">
 {timeAgo(n.createdAt)}
 </span>
 </div>
 </div>
 ))}
 </div>
 )}
 </SectionCard>
 <SectionCard
 title="Live QR Attendance Windows"
 icon={ScanLine}
 hint={t("hintQrWindows")}
 action={
 <div className="flex items-center gap-2">
 {deptSessionsLoading && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
 <Button
 variant="ghost"
 size="icon"
 aria-label="Refresh live windows"
 className="h-8 w-8 text-muted-foreground"
 disabled={deptSessionsLoading}
 onClick={() => void loadDeptSessions()}
 >
 <RefreshCw className="h-3.5 w-3.5" />
 </Button>
 <Badge variant="outline">{deptSessions?.active.length ?? 0} live</Badge>
 </div>
 }
 >
 {!deptSessions ? (
 <p className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
 <Loader2 className="h-4 w-4 animate-spin" /> Checking for live windows…
 </p>
 ) : deptSessions.active.length === 0 ? (
 <div>
 <EmptyState
 icon={ScanLine}
 title="No live QR windows"
 hint="When a teacher opens a QR attendance window it appears here with a force-close control."
 />
 {deptSessions.closedToday.length > 0 && (
 <div className="mt-1 border-t pt-3">
 <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
 Closed in the last 24h
 </p>
 <div className="space-y-1.5">
 {deptSessions.closedToday.slice(0, 4).map((s) => (
 <div key={s.id} className="flex items-center gap-2 text-xs text-muted-foreground">
 <CalendarX2 className="h-3.5 w-3.5 shrink-0" />
 <span className="font-medium text-foreground">{s.schedule.courseCode}</span>
 <span>· {s.teacher.fullName}</span>
 <span className="ml-auto shrink-0">{s.presentCount} present</span>
 </div>
 ))}
 </div>
 </div>
 )}
 </div>
 ) : (
 <div className="space-y-2">
 {deptSessions.active.map((s) => {
 const expired = new Date(s.expiresAt).getTime() < Date.now();
 return (
 <div key={s.id} className="flex flex-wrap items-center gap-2 rounded-xl border p-3">
 <div className="min-w-0 flex-1">
 <p className="truncate text-sm font-semibold">
 {s.schedule.courseCode}
 {s.schedule.semester ? (
 <span className="ml-1.5 text-xs font-normal text-muted-foreground">
 · Semester {s.schedule.semester}
 </span>
 ) : null}
 </p>
 <p className="truncate text-xs text-muted-foreground">
 {s.teacher.fullName} · {s.date} · window {new Date(s.startsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}–{new Date(s.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
 {s.geoRadiusM != null ? ` · geo ±${s.geoRadiusM}m` : ""}
 </p>
 </div>
 <Badge variant="outline" className="shrink-0">{s.presentCount} checked in</Badge>
 <Button
 size="sm"
 variant="destructive"
 className="h-9 shrink-0"
 disabled={killingSessionId === s.id}
 aria-label={`Force close ${s.schedule.courseCode} window`}
 onClick={() =>
 void killDeptSession(s.id, `${s.schedule.courseCode} (${s.teacher.fullName})`)
 }
 >
 {killingSessionId === s.id ? (
 <Loader2 className="h-4 w-4 animate-spin" />
 ) : (
 <Ban className="h-4 w-4" />
 )}
 Force close
 </Button>
 {expired && (
 <p className="w-full text-[11px] text-muted-foreground">
 Expired — waiting for the teacher to finalize the register.
 </p>
 )}
 </div>
 );
 })}
 {deptSessions.closedToday.length > 0 && (
 <p className="pt-1 text-[11px] text-muted-foreground">
 {deptSessions.closedToday.length} window{deptSessions.closedToday.length === 1 ? "" : "s"} closed in the last 24h.
 </p>
 )}
 </div>
 )}
 </SectionCard>
 </div>
 </div>
 </TabsContent>

 {/* ===== Analytics (Day 41) ===== */}
 <TabsContent value="analytics" className="space-y-4">
 {!analytics && analyticsError ? (
 <SectionCard
 title="Analytics unavailable"
 icon={BarChart3}
 className="text-sm text-muted-foreground"
 >
 <div className="flex flex-col items-center gap-3 py-6 text-center">
 <p>{analyticsError}</p>
 <Button
 className={cn("h-10", GRADIENT_BTN)}
 onClick={() => void loadAnalytics()}
 disabled={analyticsLoading}
 >
 {analyticsLoading && <Loader2 className="h-4 w-4 animate-spin" />}
 Retry
 </Button>
 </div>
 </SectionCard>
 ) : !analytics ? (
 <PanelLoader label="Crunching department numbers…" />
 ) : (
 <>
 {/* KPI row */}
 <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
 <StatPill label="Result Entries" value={analytics.totalResults} tone="navy" />
 <StatPill
 label="Avg Performance"
 value={`${analytics.avgPerformance}%`}
 tone={analytics.avgPerformance >= 60 ? "green" : analytics.avgPerformance >= 40 ? "gold" : "rust"}
 />
 <StatPill
 label="Pass Rate"
 value={`${analytics.passRate}%`}
 tone={analytics.passRate >= 70 ? "green" : "gold"}
 />
 {analytics.attendance?.hasData ? (
 <StatPill
 label="Attendance Rate"
 value={`${analytics.attendance.rate}%`}
 tone={analytics.attendance.rate >= 75 ? "green" : analytics.attendance.rate >= 60 ? "gold" : "rust"}
 />
 ) : (
 <StatPill label="Schedule Changes (30d)" value={analytics.recentChanges} tone="gold" />
 )}
 </div>

 {analytics.attendance?.hasData && (
 <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
 <ChartCard title="Attendance Rate by Course (lowest first)" icon={Users} height={280}>
 <VBarChart
 data={analytics.attendance.perCourse.map((c) => ({ label: c.label, value: c.value }))}
 color={CHART_COLORS.green}
 valueLabel="Attendance %"
 hint="Teachers mark attendance daily from their dashboard."
 />
 </ChartCard>
 <ChartCard title="Attendance Summary" icon={Users} height={280}>
 <div className="grid h-full grid-cols-2 gap-3">
 <StatPill label="Entries Marked" value={analytics.attendance.totalMarked} tone="navy" />
 <StatPill label="Present" value={analytics.attendance.present} tone="green" />
 <StatPill label="Absent" value={analytics.attendance.absent} tone="rust" />
 <StatPill label="Late" value={analytics.attendance.late} tone="gold" />
 </div>
 </ChartCard>
 </div>
 )}

 {/* ===== D43: per-course attendance trend (weekly lines, last 6 weeks) ===== */}
 {analytics.attendanceTrend?.hasData && (
 <ChartCard
 title="Attendance Trend by Course (weekly)"
 icon={TrendingDown}
 height={320}
 >
 <MultiLineChart
 rows={analytics.attendanceTrend.rows}
 series={analytics.attendanceTrend.series}
 hint="Weekly rate per course over the last six weeks; the five most-marked courses are shown."
 />
 </ChartCard>
 )}

 {/* ===== D44: auto at-risk list (<75%, from the register data) ===== */}
 {attReport && attReport.students.some((s) => s.rate !== null && s.marked >= 3 && s.rate < 75) && (
 <SectionCard
 title={`Auto At-Risk List — below ${attReport.summary.shortageLine}%`}
 icon={TrendingDown}
 hint={t("hintAtRisk")}
 action={
 <Badge className="bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
 {attReport.students.filter((s) => s.rate !== null && s.marked >= 3 && s.rate < 75).length} students
 </Badge>
 }
 >
 <div className="max-h-64 overflow-y-auto">
 <table className="w-full text-sm">
 <thead className="sticky top-0 bg-muted/80 backdrop-blur">
 <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
 <th className="px-3 py-2 font-medium">Student</th>
 <th className="px-2 py-2 text-center font-medium">Marked</th>
 <th className="px-2 py-2 text-center font-medium">Absent</th>
 <th className="px-3 py-2 text-right font-medium">Rate</th>
 </tr>
 </thead>
 <tbody>
 {attReport.students
 .filter((s) => s.rate !== null && s.marked >= 3 && s.rate < 75)
 .sort((a, b) => (a.rate ?? 0) - (b.rate ?? 0))
 .map((s) => (
 <tr key={s.studentId} className="border-t">
 <td className="px-3 py-2">
 <p className="truncate font-medium">{s.fullName}</p>
 <p className="truncate text-[11px] text-muted-foreground">
 {[s.rollNumber, s.programShort, s.semester ? `S${s.semester}` : ""].filter(Boolean).join(" · ") || "—"}
 </p>
 </td>
 <td className="px-2 py-2 text-center tabular-nums">{s.marked}</td>
 <td className="px-2 py-2 text-center tabular-nums text-rose-600">{s.absent}</td>
 <td className="px-3 py-2 text-right">
 <Badge className="bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">{s.rate}%</Badge>
 </td>
 </tr>
 ))}
 </tbody>
 </table>
 </div>
 <p className="mt-2 text-[11px] text-muted-foreground">
 Students with at least 3 marks and a rate below the 75% exam-permission line. Late counts as attended.
 </p>
 </SectionCard>
 )}

 {/* ===== Attendance shortage watchlist (dept register) ===== */}
 {!attReport && attReportError ? (
 <SectionCard title="Attendance Register unavailable" icon={Users}>
 <div className="flex flex-col items-center gap-3 py-4 text-center">
 <p className="text-sm text-muted-foreground">{attReportError}</p>
 <Button className={cn("h-10", GRADIENT_BTN)} onClick={() => void loadAttReport()} disabled={attReportLoading}>
 {attReportLoading && <Loader2 className="h-4 w-4 animate-spin" />}
 Retry
 </Button>
 </div>
 </SectionCard>
 ) : !attReport ? (
 <SectionCard title="Attendance Register" icon={Users}>
 <p className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
 <Loader2 className="h-4 w-4 animate-spin" /> Building the per-student register…
 </p>
 </SectionCard>
 ) : (
 <SectionCard
 title="Attendance Register — who needs attention"
 icon={Users}
 action={
 <Button
 size="sm"
 variant="outline"
 className="h-9 gap-1.5"
 aria-label="Export attendance register as CSV"
 disabled={attReport.students.length === 0}
 onClick={exportAttReportCsv}
 >
 <Download className="h-4 w-4" />
 CSV
 </Button>
 }
 >
 <div className="space-y-3">
 {/* summary row */}
 <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
 <StatPill
 label="Dept Rate"
 value={attReport.summary.deptRate === null ? "—" : `${attReport.summary.deptRate}%`}
 tone={attReport.summary.deptRate === null ? "navy" : attReport.summary.deptRate >= 75 ? "green" : attReport.summary.deptRate >= 60 ? "gold" : "rust"}
 />
 <StatPill
 label={`Below ${attReport.summary.shortageLine}%`}
 value={attReport.summary.shortStudents}
 tone={attReport.summary.shortStudents > 0 ? "rust" : "green"}
 />
 <StatPill label="Marks Filed" value={attReport.summary.totalMarked} tone="navy" />
 <StatPill label="Students" value={attReport.summary.totalStudents} tone="navy" />
 </div>

 {/* filters */}
 <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
 <div className="relative">
 <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
 <Input
 value={attQuery}
 onChange={(e) => setAttQuery(e.target.value)}
 placeholder="Search name / roll / ID…"
 className="pl-9"
 aria-label="Search attendance register"
 />
 </div>
 <Select value={attProgramFilter} onValueChange={setAttProgramFilter}>
 <SelectTrigger aria-label="Filter by program"><SelectValue placeholder="All programs" /></SelectTrigger>
 <SelectContent>
 <SelectItem value="all">All programs</SelectItem>
 {programs.map((p) => (
 <SelectItem key={p.id} value={p.id}>{p.shortName || p.name}</SelectItem>
 ))}
 </SelectContent>
 </Select>
 <Select value={attSemesterFilter} onValueChange={setAttSemesterFilter}>
 <SelectTrigger aria-label="Filter by semester"><SelectValue placeholder="All semesters" /></SelectTrigger>
 <SelectContent>
 <SelectItem value="all">All semesters</SelectItem>
 {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
 <SelectItem key={n} value={String(n)}>Semester {n}</SelectItem>
 ))}
 </SelectContent>
 </Select>
 </div>

 {/* register table */}
 {(() => {
 const q = attQuery.trim().toLowerCase();
 const filtered = attReport.students.filter((r) => {
 if (attProgramFilter !== "all") {
 const pid = programs.find((p) => p.id === attProgramFilter);
 if (pid && r.programShort !== (pid.shortName || pid.name)) return false;
 }
 if (attSemesterFilter !== "all" && String(r.semester ?? "") !== attSemesterFilter) return false;
 if (q) {
 const hay = `${r.fullName} ${r.rollNumber ?? ""} ${r.studentIdNumber ?? ""}`.toLowerCase();
 if (!hay.includes(q)) return false;
 }
 return true;
 });
 if (filtered.length === 0) {
 return (
 <EmptyState
 icon={Users}
 title={attReport.students.length === 0 ? "No attendance marked yet" : "No students match the filters"}
 hint={attReport.students.length === 0 ? "The register fills up as teachers mark attendance." : undefined}
 />
 );
 }
 return (
 <div className="max-h-96 overflow-y-auto rounded-xl border">
 <table className="w-full text-sm">
 <thead className="sticky top-0 bg-muted/80 backdrop-blur">
 <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
 <th className="px-3 py-2 font-medium">Student</th>
 <th className="px-2 py-2 text-center font-medium">Marked</th>
 <th className="px-2 py-2 text-center font-medium">P</th>
 <th className="px-2 py-2 text-center font-medium">L</th>
 <th className="px-2 py-2 text-center font-medium">A</th>
 <th className="px-3 py-2 text-right font-medium">Rate</th>
 </tr>
 </thead>
 <tbody>
 {filtered.map((r) => (
 <tr key={r.studentId} className="border-t">
 <td className="px-3 py-2">
 <div className="flex items-center gap-2">
 <span
 aria-label={r.isActive ? "Active" : "Inactive"}
 className={cn("h-2 w-2 shrink-0 rounded-full", r.isActive ? "bg-emerald-500" : "bg-rose-400")}
 />
 <div className="min-w-0">
 <p className="truncate font-medium">{r.fullName}</p>
 <p className="truncate text-[11px] text-muted-foreground">
 {[r.rollNumber, r.studentIdNumber, r.programShort, r.semester ? `S${r.semester}` : ""]
 .filter(Boolean)
 .join(" · ") || "—"}
 </p>
 </div>
 </div>
 </td>
 <td className="px-2 py-2 text-center tabular-nums">{r.marked}</td>
 <td className="px-2 py-2 text-center tabular-nums text-emerald-600">{r.present}</td>
 <td className="px-2 py-2 text-center tabular-nums text-amber-600">{r.late}</td>
 <td className="px-2 py-2 text-center tabular-nums text-rose-600">{r.absent}</td>
 <td className="px-3 py-2 text-right">
 {r.rate === null ? (
 <span className="text-xs text-muted-foreground">not marked</span>
 ) : (
 <Badge
 className={cn(
 "tabular-nums",
 r.rate < attReport.summary.shortageLine
 ? "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
 : r.rate < 85
 ? "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
 : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
 )}
 >
 {r.rate}%
 </Badge>
 )}
 </td>
 </tr>
 ))}
 </tbody>
 </table>
 </div>
 );
 })()}
 <p className="text-[11px] text-muted-foreground">
 Sorted worst attendance first. Present + late both count as attended; excused marks are excluded, matching every other rate on the platform.
 </p>
 </div>
 </SectionCard>
 )}

 <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
 <ChartCard title="Grade Distribution" icon={BarChart3} height={280}>
 <VBarChart
 data={analytics.gradeDistribution.map((g) => ({ label: g.letter, value: g.count }))}
 color={CHART_COLORS.green}
 valueLabel="Students"
 hint="Grades appear here once teachers enter results."
 />
 </ChartCard>
 <ChartCard title="Average Score by Exam Type" icon={BarChart3} height={280}>
 <VBarChart
 data={analytics.examAverages}
 color={CHART_COLORS.gold}
 valueLabel="Avg %"
 hint="Shows once CT / midterm / final results are entered."
 />
 </ChartCard>
 {/* ===== D45: workload balance strip ===== */}
 {analytics.workload?.hasData && (
 <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
 <StatPill
 label="Workload Balance"
 value={`${analytics.workload.balance}/100`}
 tone={analytics.workload.balance >= 80 ? "green" : analytics.workload.balance >= 55 ? "gold" : "rust"}
 />
 <StatPill label="Avg / Teacher" value={analytics.workload.avgLoad} tone="navy" />
 <StatPill label="Heaviest" value={analytics.workload.busiest?.split(" ")[0] ?? "—"} tone="rust" />
 <StatPill label="Lightest" value={analytics.workload.lightest?.split(" ")[0] ?? "—"} tone="navy" />
 </div>
 )}
 <ChartCard
 title="Teacher Workload (classes per week)"
 icon={analytics.workload?.hasData ? Scale : Users}
 height={300}
 >
 <HBarChart
 data={analytics.teacherLoad}
 color={CHART_COLORS.navy}
 hint="Add classes in the Schedule tab to see workload."
 />
 </ChartCard>
 <ChartCard title="Weekly Class Density" icon={CalendarDays} height={300}>
 <VBarChart
 data={analytics.weeklyDensity}
 color={CHART_COLORS.green}
 valueLabel="Classes"
 />
 </ChartCard>
 <ChartCard title="Students per Program" icon={GraduationCap} height={260}>
 <DonutChart
 data={analytics.studentsPerProgram}
 hint="Enroll students to see program distribution."
 />
 </ChartCard>
 <ChartCard title="Students per Semester" icon={LayoutGrid} height={260}>
 <VBarChart
 data={analytics.studentsPerSemester}
 color={CHART_COLORS.rust}
 valueLabel="Students"
 />
 </ChartCard>
 </div>

 <SectionCard title="How these numbers work" icon={BarChart3} className="text-xs text-muted-foreground">
 <p>
 Performance is the average of all entered marks as a percentage, graded on the
 Bangladesh UGC 4.00 scale (A+ ≥ 80%, A ≥ 75% … D ≥ 40%). Pass rate counts entries
 at D or above. Attendance is counted from teachers&apos; daily marks — present and
 late both count as attended; excused entries are excluded.
 </p>
 </SectionCard>
 </>
 )}
 </TabsContent>

 {/* ===== Schedule ===== */}
 <TabsContent value="schedule" className="space-y-4">
 <SectionCard
 title="Full Weekly Timetable"
 icon={CalendarDays}
 action={
 <Button
 size="sm"
 className={cn("h-10 sm:h-9", GRADIENT_BTN)}
 onClick={() => setAddClassOpen(true)}
 >
 <Plus className="h-4 w-4" />
 Add Class
 </Button>
 }
 >
 {schedules.length === 0 || sortedSlots.length === 0 ? (
 <EmptyState
 icon={CalendarDays}
 title="Nothing on the timetable"
 hint="Add time slots first, then schedule classes into them."
 />
 ) : (
 <TimetableGrid schedules={schedules} timeSlots={sortedSlots} />
 )}
 </SectionCard>

 <SectionCard title={`All Classes (${schedules.length})`} icon={LayoutGrid}>
 <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
 {sortedSchedules.map((s, i) => (
 <motion.div
 key={s.id}
 initial={{ opacity: 0, y: 8 }}
 animate={{ opacity: 1, y: 0 }}
 transition={{ delay: Math.min(i * 0.03, 0.2), duration: 0.25 }}
 className="flex items-center gap-3 rounded-xl border p-3"
 >
 <div className="flex h-11 w-14 shrink-0 flex-col items-center justify-center rounded-lg bg-gradient-to-br from-amber-100 to-amber-50 dark:from-amber-950/40 dark:to-amber-950/20">
 <span className="text-[10px] font-bold uppercase text-green">
 {DAY_LABELS[s.dayOfWeek].slice(0, 3)}
 </span>
 <span className="text-[11px] font-semibold">{s.startTime}</span>
 </div>
 <div className="min-w-0 flex-1">
 <p className="flex items-center gap-1.5 truncate text-sm font-semibold">
 <span className="truncate">
 {s.courseCode} — {s.courseName}
 </span>
 {s.classType === "lab" && (
 <Badge className="bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
 Lab
 </Badge>
 )}
 </p>
 <p className="truncate text-xs text-muted-foreground">
 {s.teacherName} · {s.roomNumber} ·{" "}
 {programMap.get(s.programId)?.shortName ?? "—"} · Sem {s.semester}
 </p>
 </div>
 <Button
 variant="ghost"
 size="icon"
 aria-label={`Edit time for ${s.courseCode}`}
 className="h-10 w-10 sm:h-9 sm:w-9"
 onClick={() => openEditClass(s)}
 >
 <Pencil className="h-4 w-4" />
 </Button>
 <Button
 variant="ghost"
 size="icon"
 aria-label={`Delete ${s.courseCode} on ${DAY_LABELS[s.dayOfWeek]}`}
 className="h-10 w-10 text-rose-600 hover:text-rose-700 sm:h-9 sm:w-9"
 onClick={() =>
 setDeleteTarget({
 kind: "schedules",
 id: s.id,
 label: `${s.courseCode} (${DAY_LABELS[s.dayOfWeek]} ${s.startTime})`,
 })
 }
 >
 <Trash2 className="h-4 w-4" />
 </Button>
 </motion.div>
 ))}
 {schedules.length === 0 && (
 <EmptyState
 icon={CalendarDays}
 title="No classes scheduled"
 hint="Use “Add Class” to build the weekly routine."
 />
 )}
 </div>
 </SectionCard>

 {/* Phase 6 D76-78: conflict-free auto-arrangement with review + apply */}
 <TimetableGeneratorCard departmentId={departmentId} />
 </TabsContent>

 {/* ===== AI Assistant (Phase 6 D71-75) ===== */}
 <TabsContent value="ai" className="space-y-4">
 <AskHubCard role="dept_admin" />
 </TabsContent>

 {/* ===== Class Changes (dept-wide audit) ===== */}
 <TabsContent value="changes" className="space-y-4">
 {!changes && changesError ? (
 <SectionCard title="Class Changes unavailable" icon={ArrowLeftRight}>
 <div className="flex flex-col items-center gap-3 py-4 text-center">
 <p className="text-sm text-muted-foreground">{changesError}</p>
 <Button className={cn("h-10", GRADIENT_BTN)} onClick={() => void loadChanges()} disabled={changesLoading}>
 {changesLoading && <Loader2 className="h-4 w-4 animate-spin" />}
 Retry
 </Button>
 </div>
 </SectionCard>
 ) : !changes ? (
 <PanelLoader label="Loading class changes…" />
 ) : (
 <SectionCard
 title="Class Change Log"
 icon={ArrowLeftRight}
 action={
 <Badge variant="outline">
 {changes.changes.length} total
 </Badge>
 }
 >
 <div className="space-y-3">
 <p className="text-xs text-muted-foreground">
 Every cancellation, reschedule and room/time move your teachers filed — the audit trail behind the notices students receive.
 </p>

 {/* type filter chips */}
 <div className="flex flex-wrap items-center gap-1.5">
 {(["all", ...Object.keys(CHANGE_TYPE_META)] as string[]).map((t) => {
 const active = changeTypeFilter === t;
 const count =
 t === "all"
 ? changes.changes.length
 : (changes.counts[t] ?? 0);
 return (
 <button
 key={t}
 type="button"
 aria-pressed={active}
 onClick={() => setChangeTypeFilter(t)}
 className={cn(
 "min-h-8 rounded-full border px-3 text-xs font-medium transition-colors",
 active
 ? "border-transparent bg-primary text-primary-foreground"
 : "bg-muted/60 text-muted-foreground hover:bg-muted"
 )}
 >
 {t === "all" ? "All" : CHANGE_TYPE_META[t]?.label ?? t}
 {count > 0 && <span className="ml-1 opacity-70">{count}</span>}
 </button>
 );
 })}
 </div>

 {/* change cards */}
 <div className="max-h-[32rem] space-y-2 overflow-y-auto pr-1">
 {(() => {
 const list =
 changeTypeFilter === "all"
 ? changes.changes
 : changes.changes.filter((c) => c.changeType === changeTypeFilter);
 if (list.length === 0) {
 return (
 <EmptyState
 icon={ArrowLeftRight}
 title={
 changeTypeFilter === "all"
 ? "No class changes yet"
 : "No changes of this type in the last 30 days"
 }
 hint={
 changeTypeFilter === "all"
 ? "When a teacher cancels or moves a class, it is logged here and students are notified automatically."
 : undefined
 }
 />
 );
 }
 return list.map((c, i) => {
 const meta = CHANGE_TYPE_META[c.changeType] ?? {
 label: c.changeType,
 cls: "bg-muted text-muted-foreground",
 };
 return (
 <motion.div
 key={c.id}
 initial={{ opacity: 0, y: 8 }}
 animate={{ opacity: 1, y: 0 }}
 transition={{ delay: Math.min(i * 0.02, 0.15), duration: 0.25 }}
 className="rounded-xl border p-3"
 >
 <div className="flex flex-wrap items-center gap-2">
 <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", meta.cls)}>
 {meta.label}
 </span>
 <p className="truncate text-sm font-semibold">
 {c.courseCode} — {c.courseName}
 </p>
 <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">
 {timeAgo(c.createdAt)}
 </span>
 </div>
 <p className="mt-1.5 text-xs text-muted-foreground">
 <span className="font-medium text-foreground">{c.teacherName}</span>
 · effective {c.effectiveDate}
 {c.originalStartTime ? (
 <>
 · was {fmtDayLabel(c.originalDay)} {c.originalStartTime.slice(0, 5)}
 {c.originalRoomNumber ? ` @ ${c.originalRoomNumber}` : ""}
 </>
 ) : null}
 {c.newStartTime ? (
 <>
 → now {fmtDayLabel(c.newDay)} {c.newStartTime.slice(0, 5)}
 {c.newEndTime ? `–${c.newEndTime.slice(0, 5)}` : ""}
 {c.newRoomNumber ? ` @ ${c.newRoomNumber}` : ""}
 </>
 ) : null}
 </p>
 {c.reason && (
 <p className="mt-1 line-clamp-2 text-xs text-muted-foreground/90">
 Reason: {c.reason}
 </p>
 )}
 </motion.div>
 );
 });
 })()}
 </div>
 </div>
 </SectionCard>
 )}
 </TabsContent>

 {/* ===== Teachers ===== */}
 <TabsContent value="teachers" className="space-y-4">
 <SectionCard
 title={`Teachers (${teachers.length})`}
 icon={GraduationCap}
 action={
 <div className="flex items-center gap-2">
 <Button
 size="sm"
 variant="outline"
 className="h-10 sm:h-9"
 onClick={() => setImportEntity("teachers")}
 >
 <Upload className="h-4 w-4" />
 Import CSV
 </Button>
 <Button
 size="sm"
 className={cn("h-10 sm:h-9", GRADIENT_BTN)}
 onClick={openAddTeacher}
 >
 <Plus className="h-4 w-4" />
 Add Teacher
 </Button>
 </div>
 }
 >
 <div className="space-y-3">
 <div className="relative">
 <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
 <Input
 value={teacherQuery}
 onChange={(e) => setTeacherQuery(e.target.value)}
 placeholder="Search by name, email or designation…"
 className="pl-9"
 aria-label="Search teachers"
 />
 </div>
 <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
 {filteredTeachers.map((t, i) => (
 <motion.div
 key={t.id}
 initial={{ opacity: 0, y: 8 }}
 animate={{ opacity: 1, y: 0 }}
 transition={{ delay: Math.min(i * 0.03, 0.2), duration: 0.25 }}
 className="flex items-center gap-3 rounded-xl border p-3"
 >
 <span
 className={cn(
 "flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold",
 GRADIENT_ICON
 )}
 >
 {initials(t.fullName)}
 </span>
 <div className="min-w-0 flex-1">
 <div className="flex items-center gap-1.5">
 <p className="truncate text-sm font-semibold">{t.fullName}</p>
 <span
 aria-label={t.isActive ? "Active" : "Inactive"}
 className={cn(
 "h-2 w-2 shrink-0 rounded-full",
 t.isActive ? "bg-emerald-500" : "bg-rose-400"
 )}
 />
 </div>
 <p className="truncate text-xs text-muted-foreground">
 {[t.designation, t.email].filter(Boolean).join(" · ") || "—"}
 </p>
 {(t.phone || t.officeRoom) && (
 <p className="truncate text-[11px] text-muted-foreground/80">
 {[t.phone, t.officeRoom ? `Office ${t.officeRoom}` : ""]
 .filter(Boolean)
 .join(" · ")}
 </p>
 )}
 </div>
 <Button
 variant="ghost"
 size="icon"
 aria-label={t.isActive ? `Deactivate ${t.fullName}` : `Activate ${t.fullName}`}
 title={t.isActive ? "Deactivate (they lose sign-in access)" : "Activate (they can sign in again)"}
 className="h-10 w-10 sm:h-9 sm:w-9 text-muted-foreground hover:text-foreground"
 disabled={togglingUserId === t.id}
 onClick={() => void toggleUserActive(t)}
 >
 {togglingUserId === t.id ? (
 <Loader2 className="h-4 w-4 animate-spin" />
 ) : (
 <Power className="h-4 w-4" />
 )}
 </Button>
 <Button
 variant="ghost"
 size="icon"
 aria-label={`Edit ${t.fullName}`}
 className="h-10 w-10 sm:h-9 sm:w-9"
 onClick={() => openEditTeacher(t)}
 >
 <Pencil className="h-4 w-4" />
 </Button>
 <Button
 variant="ghost"
 size="icon"
 aria-label={`Delete ${t.fullName}`}
 className="h-10 w-10 text-rose-600 hover:text-rose-700 sm:h-9 sm:w-9"
 onClick={() =>
 setDeleteTarget({ kind: "teachers", id: t.id, label: t.fullName })
 }
 >
 <Trash2 className="h-4 w-4" />
 </Button>
 </motion.div>
 ))}
 {filteredTeachers.length === 0 && (
 <EmptyState
 icon={GraduationCap}
 title={teacherQuery ? "No teachers match your search" : "No teachers yet"}
 hint={teacherQuery ? undefined : "Add faculty members so they can view and manage routines."}
 />
 )}
 </div>
 </div>
 </SectionCard>
 </TabsContent>

 {/* ===== Students ===== */}
 <TabsContent value="students" className="space-y-4">
 <SectionCard
 title={`Students (${students.length})`}
 icon={Users}
 action={
 <div className="flex flex-wrap items-center gap-2">
 <Button
 size="sm"
 variant="outline"
 className="h-10 sm:h-9"
 onClick={() => setImportEntity("students")}
 >
 <Upload className="h-4 w-4" />
 Import CSV
 </Button>
 <Button
 size="sm"
 variant="outline"
 className="h-10 sm:h-9"
 onClick={() => setPromoteOpen(true)}
 >
 <ArrowRight className="h-4 w-4" />
 Promote Semester
 </Button>
 <Button
 size="sm"
 className={cn("h-10 sm:h-9", GRADIENT_BTN)}
 onClick={openAddStudent}
 >
 <Plus className="h-4 w-4" />
 Add Student
 </Button>
 </div>
 }
 >
 <div className="space-y-3">
 <div className="relative">
 <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
 <Input
 value={studentQuery}
 onChange={(e) => setStudentQuery(e.target.value)}
 placeholder="Search by name, roll or ID number…"
 className="pl-9"
 aria-label="Search students"
 />
 </div>
 <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
 {filteredStudents.map((s, i) => {
 const prog = programShortOf(s);
 return (
 <motion.div
 key={s.id}
 initial={{ opacity: 0, y: 8 }}
 animate={{ opacity: 1, y: 0 }}
 transition={{ delay: Math.min(i * 0.03, 0.2), duration: 0.25 }}
 className="flex items-center gap-3 rounded-xl border p-3"
 >
 <span
 className={cn(
 "flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold",
 GRADIENT_ICON
 )}
 >
 {initials(s.fullName)}
 </span>
 <div className="min-w-0 flex-1">
 <div className="flex items-center gap-1.5">
 <p className="truncate text-sm font-semibold">{s.fullName}</p>
 <span
 aria-label={s.isActive ? "Active" : "Inactive"}
 className={cn(
 "h-2 w-2 shrink-0 rounded-full",
 s.isActive ? "bg-emerald-500" : "bg-rose-400"
 )}
 />
 </div>
 <p className="truncate text-xs text-muted-foreground">
 Roll {s.rollNumber ?? "—"} · ID {s.studentIdNumber ?? "—"}
 </p>
 <div className="mt-1 flex flex-wrap gap-1">
 {prog && (
 <Badge className="bg-green/10 text-green">
 {prog}
 </Badge>
 )}
 {typeof s.semester === "number" && (
 <Badge variant="outline">Sem {s.semester}</Badge>
 )}
 {s.section && <Badge variant="outline">Sec {s.section}</Badge>}
 </div>
 </div>
 <Button
 variant="ghost"
 size="icon"
 aria-label={s.isActive ? `Deactivate ${s.fullName}` : `Activate ${s.fullName}`}
 title={s.isActive ? "Deactivate (they lose sign-in access)" : "Activate (they can sign in again)"}
 className="h-10 w-10 sm:h-9 sm:w-9 text-muted-foreground hover:text-foreground"
 disabled={togglingUserId === s.id}
 onClick={() => void toggleUserActive(s)}
 >
 {togglingUserId === s.id ? (
 <Loader2 className="h-4 w-4 animate-spin" />
 ) : (
 <Power className="h-4 w-4" />
 )}
 </Button>
 <Button
 variant="ghost"
 size="icon"
 aria-label={`Edit ${s.fullName}`}
 className="h-10 w-10 sm:h-9 sm:w-9"
 onClick={() => openEditStudent(s)}
 >
 <Pencil className="h-4 w-4" />
 </Button>
 <Button
 variant="ghost"
 size="icon"
 aria-label={`Delete ${s.fullName}`}
 className="h-10 w-10 text-rose-600 hover:text-rose-700 sm:h-9 sm:w-9"
 onClick={() =>
 setDeleteTarget({
 kind: "students",
 id: s.id,
 label: s.fullName,
 })
 }
 >
 <Trash2 className="h-4 w-4" />
 </Button>
 </motion.div>
 );
 })}
 {filteredStudents.length === 0 && (
 <EmptyState
 icon={Users}
 title={studentQuery ? "No students match your search" : "No students yet"}
 hint={studentQuery ? undefined : "Enroll students — they sign in with ID number + roll."}
 />
 )}
 </div>
 </div>
 </SectionCard>
 </TabsContent>

 {/* ===== Courses ===== */}
 <TabsContent value="courses" className="space-y-4">
 <SectionCard
 title={`Courses (${courses.length})`}
 icon={BookOpen}
 action={
 <Button
 size="sm"
 className={cn("h-10 sm:h-9", GRADIENT_BTN)}
 onClick={openAddCourse}
 >
 <Plus className="h-4 w-4" />
 Add Course
 </Button>
 }
 >
 {courses.length === 0 ? (
 <EmptyState
 icon={BookOpen}
 title="No courses yet"
 hint="Create courses per program and semester before scheduling classes."
 helpLink
 />
 ) : (
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
 {courses.map((c, i) => (
 <motion.div
 key={c.id}
 initial={{ opacity: 0, y: 8 }}
 animate={{ opacity: 1, y: 0 }}
 transition={{ delay: Math.min(i * 0.03, 0.2), duration: 0.25 }}
 className="rounded-xl border p-3"
 >
 <div className="flex items-start justify-between gap-2">
 <Badge
 className="bg-green/10 font-mono text-green"
 >
 {c.code}
 </Badge>
 <div className="flex shrink-0 gap-1">
 <Button
 variant="ghost"
 size="icon"
 aria-label={`Edit ${c.code}`}
 className="h-10 w-10 sm:h-8 sm:w-8"
 onClick={() => openEditCourse(c)}
 >
 <Pencil className="h-4 w-4" />
 </Button>
 <Button
 variant="ghost"
 size="icon"
 aria-label={`Delete ${c.code}`}
 className="h-10 w-10 text-rose-600 hover:text-rose-700 sm:h-8 sm:w-8"
 onClick={() =>
 setDeleteTarget({
 kind: "courses",
 id: c.id,
 label: `${c.code} — ${c.name}`,
 })
 }
 >
 <Trash2 className="h-4 w-4" />
 </Button>
 </div>
 </div>
 <p className="mt-2 line-clamp-2 text-sm font-semibold">{c.name}</p>
 <div className="mt-2 flex flex-wrap items-center gap-1.5">
 <Badge variant="outline">
 {c.programShortName ?? programMap.get(c.programId)?.shortName ?? "—"}
 </Badge>
 <Badge variant="outline">Sem {c.semester}</Badge>
 <Badge
 className={cn(
 c.type === "lab"
 ? "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
 : "bg-green/10 text-green"
 )}
 >
 {c.type === "lab" ? "Lab" : "Theory"}
 </Badge>
 <span className="text-[11px] text-muted-foreground">
 {c.creditHours} credits
 </span>
 </div>
 </motion.div>
 ))}
 </div>
 )}
 </SectionCard>
 </TabsContent>

 {/* ===== Programs ===== */}
 <TabsContent value="programs" className="space-y-4">
 <SectionCard
 title={`Programs (${programs.length})`}
 icon={LayoutGrid}
 action={
 <Button
 size="sm"
 className={cn("h-10 sm:h-9", GRADIENT_BTN)}
 onClick={openAddProgram}
 >
 <Plus className="h-4 w-4" />
 Add Program
 </Button>
 }
 >
 {programs.length === 0 ? (
 <EmptyState
 icon={LayoutGrid}
 title="No programs yet"
 hint="Programs (e.g. BSc CSE) organise students, courses and routines."
 />
 ) : (
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
 {programs.map((p, i) => (
 <motion.div
 key={p.id}
 initial={{ opacity: 0, y: 8 }}
 animate={{ opacity: 1, y: 0 }}
 transition={{ delay: Math.min(i * 0.03, 0.2), duration: 0.25 }}
 className="rounded-xl border p-3"
 >
 <div className="flex items-start justify-between gap-2">
 <Badge className="bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
 {p.shortName}
 </Badge>
 <div className="flex shrink-0 gap-1">
 <Button
 variant="ghost"
 size="icon"
 aria-label={`Edit ${p.name}`}
 className="h-10 w-10 sm:h-8 sm:w-8"
 onClick={() => openEditProgram(p)}
 >
 <Pencil className="h-4 w-4" />
 </Button>
 <Button
 variant="ghost"
 size="icon"
 aria-label={`Delete ${p.name}`}
 className="h-10 w-10 text-rose-600 hover:text-rose-700 sm:h-8 sm:w-8"
 onClick={() =>
 setDeleteTarget({
 kind: "programs",
 id: p.id,
 label: `${p.name} (${p.shortName})`,
 })
 }
 >
 <Trash2 className="h-4 w-4" />
 </Button>
 </div>
 </div>
 <p className="mt-2 truncate text-sm font-semibold">{p.name}</p>
 <p className="mt-0.5 text-xs text-muted-foreground">
 {p.semesterCount} semesters
 </p>
 </motion.div>
 ))}
 </div>
 )}
 </SectionCard>
 </TabsContent>

 {/* ===== Rooms & Slots ===== */}
 <TabsContent value="rooms" className="space-y-4">
 <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
 <SectionCard
 title={`Rooms (${rooms.length})`}
 icon={DoorOpen}
 action={
 <Button
 size="sm"
 variant="outline"
 className="h-10 sm:h-8"
 onClick={openAddRoom}
 >
 <Plus className="h-3.5 w-3.5" />
 Add Room
 </Button>
 }
 >
 <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
 {rooms.map((r) => (
 <div
 key={r.id}
 className="flex items-center gap-3 rounded-xl border p-3"
 >
 <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-green/10 ">
 <DoorOpen className="h-4 w-4 text-green" />
 </span>
 <div className="min-w-0 flex-1">
 <p className="truncate text-sm font-semibold">{r.roomNumber}</p>
 <p className="truncate text-xs text-muted-foreground">
 {r.building ?? "—"} · {r.capacity || 0} seats
 </p>
 </div>
 <RoomTypeBadge type={r.type} />
 <Button
 variant="ghost"
 size="icon"
 aria-label={`Edit room ${r.roomNumber}`}
 className="h-10 w-10 sm:h-8 sm:w-8"
 onClick={() => openEditRoom(r)}
 >
 <Pencil className="h-4 w-4" />
 </Button>
 <Button
 variant="ghost"
 size="icon"
 aria-label={`Delete room ${r.roomNumber}`}
 className="h-10 w-10 text-rose-600 hover:text-rose-700 sm:h-8 sm:w-8"
 onClick={() =>
 setDeleteTarget({
 kind: "rooms",
 id: r.id,
 label: `Room ${r.roomNumber}`,
 })
 }
 >
 <Trash2 className="h-4 w-4" />
 </Button>
 </div>
 ))}
 {rooms.length === 0 && (
 <EmptyState
 icon={DoorOpen}
 title="No rooms yet"
 hint="Add classrooms and labs so classes have somewhere to happen."
 />
 )}
 </div>
 </SectionCard>

 <SectionCard
 title={`Time Slots (${sortedSlots.length})`}
 icon={Clock}
 action={
 <Button
 size="sm"
 variant="outline"
 className="h-10 sm:h-8"
 onClick={openAddSlot}
 >
 <Plus className="h-3.5 w-3.5" />
 Add Slot
 </Button>
 }
 >
 <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
 {sortedSlots.map((sl) => (
 <div
 key={sl.id}
 className={cn(
 "flex items-center gap-3 rounded-xl border p-3",
 sl.isBreak &&
 "border-amber-200 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/20"
 )}
 >
 <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-[11px] font-bold">
 {sl.slotOrder}
 </span>
 <div className="min-w-0 flex-1">
 <p className="flex items-center gap-1.5 truncate text-sm font-semibold">
 <span className="truncate">{sl.label}</span>
 {sl.isBreak && (
 <Badge className="bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
 Break
 </Badge>
 )}
 </p>
 <p className="text-xs text-muted-foreground">
 {sl.startTime} – {sl.endTime}
 </p>
 </div>
 <Button
 variant="ghost"
 size="icon"
 aria-label={`Edit slot ${sl.label}`}
 className="h-10 w-10 sm:h-8 sm:w-8"
 onClick={() => openEditSlot(sl)}
 >
 <Pencil className="h-4 w-4" />
 </Button>
 <Button
 variant="ghost"
 size="icon"
 aria-label={`Delete slot ${sl.label}`}
 className="h-10 w-10 text-rose-600 hover:text-rose-700 sm:h-8 sm:w-8"
 onClick={() =>
 setDeleteTarget({
 kind: "timeslots",
 id: sl.id,
 label: `Slot ${sl.label} (${sl.startTime})`,
 })
 }
 >
 <Trash2 className="h-4 w-4" />
 </Button>
 </div>
 ))}
 {sortedSlots.length === 0 && (
 <EmptyState
 icon={Clock}
 title="No time slots yet"
 hint="Define the daily period structure first — classes slot into these."
 />
 )}
 </div>
 </SectionCard>
 </div>
 </TabsContent>

 {/* ===== Notices ===== */}
 <TabsContent value="notices" className="space-y-4">
 <SectionCard
 title={`Notices (${notices.length})`}
 icon={Megaphone}
 action={
 <>
 <AiNoticeComposer tone="formal" />
 <Button
 size="sm"
 className={cn("h-10 sm:h-9", GRADIENT_BTN)}
 onClick={() => {
 setEditingNotice(null);
 setNoticeOpen(true);
 }}
 >
 <Plus className="h-4 w-4" />
 Add Notice
 </Button>
 </>
 }
 >
 <div className="max-h-96 space-y-3 overflow-y-auto pr-1">
 {sortedNotices.map((n, i) => (
 <motion.div
 key={n.id}
 initial={{ opacity: 0, y: 8 }}
 animate={{ opacity: 1, y: 0 }}
 transition={{ delay: Math.min(i * 0.03, 0.2), duration: 0.25 }}
 className={cn(
 "rounded-xl border p-3",
 n.isPinned && "border-amber-200 bg-amber-50/50 dark:border-amber-900/50 dark:bg-amber-950/10"
 )}
 >
 <div className="flex items-start justify-between gap-2">
 <div className="min-w-0">
 <div className="flex items-center gap-1.5">
 {n.isPinned && (
 <Pin className="h-3.5 w-3.5 shrink-0 text-amber-500" />
 )}
 <p className="truncate text-sm font-semibold">{n.title}</p>
 </div>
 <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
 {n.content}
 </p>
 </div>
 <div className="flex shrink-0 items-center gap-1">
 <Button
 variant="ghost"
 size="icon"
 aria-label={`Edit notice ${n.title}`}
 className="h-10 w-10 shrink-0 text-[#2D4F35] hover:bg-green/10 sm:h-8 sm:w-8 dark:text-[#7FB08F]"
 onClick={() => {
 setEditingNotice(n);
 setNoticeOpen(true);
 }}
 >
 <Pencil className="h-4 w-4" />
 </Button>
 <Button
 variant="ghost"
 size="icon"
 aria-label={`Delete notice ${n.title}`}
 className="h-10 w-10 shrink-0 text-rose-600 hover:text-rose-700 sm:h-8 sm:w-8"
 onClick={() =>
 setDeleteTarget({ kind: "notices", id: n.id, label: n.title })
 }
 >
 <Trash2 className="h-4 w-4" />
 </Button>
 </div>
 </div>
 <div className="mt-2 flex flex-wrap items-center gap-1.5">
 <NoticeCategoryBadge category={n.category} />
 <AudienceBadge audience={n.audience} />
 {n.programId && (
 <Badge variant="outline">
 {programMap.get(n.programId)?.shortName ?? "Program"}
 </Badge>
 )}
 {typeof n.semester === "number" && (
 <Badge variant="outline">Sem {n.semester}</Badge>
 )}
 {n.expiryDate && (
 <Badge
 className={
 new Date(n.expiryDate).getTime() < Date.now()
 ? "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
 : "bg-muted text-muted-foreground"
 }
 >
 {new Date(n.expiryDate).getTime() < Date.now() ? "Expired" : "Until"}{" "}
 {new Date(n.expiryDate).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
 </Badge>
 )}
 {n.attachmentURL && (
 <a
 href={n.attachmentURL}
 target="_blank"
 rel="noopener noreferrer"
 className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2D4F35] underline-offset-2 hover:underline dark:text-[#7FB08F]"
 >
 <Paperclip className="h-3 w-3" />
 Attachment
 </a>
 )}
 <span className="ml-auto text-[11px] text-muted-foreground">
 {timeAgo(n.createdAt)}
 </span>
 </div>
 </motion.div>
 ))}
 {sortedNotices.length === 0 && (
 <EmptyState
 icon={Megaphone}
 title="No notices yet"
 hint="Publish academic, exam or event notices for students and teachers."
 />
 )}
 </div>
 </SectionCard>

 {/* ===== D51: notification delivery log ===== */}
 <NotificationDeliveryCard departmentId={departmentId} />
 </TabsContent>

 {/* ===== Assignments oversight (D13) ===== */}
 <TabsContent value="assignments" className="space-y-4">
 <SectionCard
 title={`Assignments (${assignments?.length ?? 0})`}
 icon={FileText}
 action={
 <Button
 size="sm"
 variant="outline"
 className="h-8"
 onClick={() => void loadAssignments()}
 >
 <RefreshCw className="mr-1 h-3.5 w-3.5" />
 Refresh
 </Button>
 }
 >
 {assignmentsLoading && !assignments ? (
 <PanelLoader label="Loading assignments…" />
 ) : assignmentsError && !assignments ? (
 <EmptyState icon={FileText} title="Couldn't load assignments" hint={assignmentsError} />
 ) : !assignments || assignments.length === 0 ? (
 <EmptyState
 icon={FileText}
 title="No assignments in this department yet"
 hint="Teachers publish assignments from their dashboard — everything appears here for oversight."
 />
 ) : (
 <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
 {assignments.map((a) => {
 const overdue = a.dueDate
 ? new Date(`${a.dueDate}T23:59:59+06:00`).getTime() < Date.now()
 : false;
 return (
 <div
 key={a.id}
 className="flex items-start justify-between gap-2 rounded-xl border p-3"
 >
 <div className="min-w-0">
 <p className="truncate text-sm font-semibold">{a.title}</p>
 <p className="line-clamp-1 text-xs text-muted-foreground">
 {a.description || "No description"}
 </p>
 <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
 {a.course?.code && (
 <Badge variant="outline">{a.course.code}</Badge>
 )}
 {a.teacher?.fullName && (
 <Badge variant="outline">{a.teacher.fullName}</Badge>
 )}
 {a.maxMarks != null && (
 <Badge variant="outline">Max {a.maxMarks}</Badge>
 )}
 {a.dueDate && (
 <Badge
 className={
 overdue
 ? "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
 : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
 }
 >
 {overdue ? "Overdue" : "Due"} {a.dueDate.slice(0, 10)}
 </Badge>
 )}
 </div>
 </div>
 <div className="flex shrink-0 gap-1">
 <Button
 variant="ghost"
 size="icon"
 aria-label={`Edit ${a.title}`}
 className="h-10 w-10 sm:h-8 sm:w-8"
 onClick={() => setEditingAssignment(a)}
 >
 <Pencil className="h-4 w-4" />
 </Button>
 <Button
 variant="ghost"
 size="icon"
 aria-label={`Delete ${a.title}`}
 className="h-10 w-10 text-rose-600 hover:text-rose-700 sm:h-8 sm:w-8"
 onClick={() => setDeleteAssignmentTarget(a)}
 >
 <Trash2 className="h-4 w-4" />
 </Button>
 </div>
 </div>
 );
 })}
 </div>
 )}
 </SectionCard>
 </TabsContent>

 {/* ===== Exams (Phase 6 D79-80: scheduling + review flow) ===== */}
 <TabsContent value="exams" className="space-y-4">
 <ExamManagerCard role="dept_admin" />
 <ExamReviewCard departmentId={departmentId} />
 </TabsContent>

 {/* ===== Results oversight (D13) ===== */}
 <TabsContent value="results" className="space-y-4">
 <SectionCard
 title={`Results (${filteredResults.length}${results ? ` of ${results.length}` : ""})`}
 icon={Award}
 action={
 <div className="flex flex-wrap items-center gap-2">
 <Select
 value={resultCourseFilter}
 onValueChange={setResultCourseFilter}
 >
 <SelectTrigger className="h-9 w-40">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="all">All courses</SelectItem>
 {courses.map((c) => (
 <SelectItem key={c.id} value={c.id}>
 {c.code}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 <Select
 value={resultExamFilter}
 onValueChange={setResultExamFilter}
 >
 <SelectTrigger className="h-9 w-32">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="all">All exams</SelectItem>
 <SelectItem value="ct1">CT-1</SelectItem>
 <SelectItem value="ct2">CT-2</SelectItem>
 <SelectItem value="midterm">Midterm</SelectItem>
 <SelectItem value="final">Final</SelectItem>
 <SelectItem value="assignment">Assignment</SelectItem>
 </SelectContent>
 </Select>
 <Button
 size="sm"
 variant="outline"
 className="h-9"
 onClick={() => {
 if (filteredResults.length === 0) return;
 downloadCsv(
 `results-overview-${new Date().toISOString().slice(0, 10)}.csv`,
 [
 ["course", "student", "roll", "exam", "marks", "max", "grade"],
 ...filteredResults.map((r) => [
 r.course?.code ?? "",
 r.student?.fullName ?? "",
 r.student?.rollNumber ?? "",
 r.examType,
 String(r.marks),
 String(r.maxMarks),
 r.grade ?? "",
 ]),
 ]
 );
 }}
 >
 <Download className="mr-1 h-3.5 w-3.5" />
 CSV
 </Button>
 </div>
 }
 >
 {resultsLoading && !results ? (
 <PanelLoader label="Loading results…" />
 ) : resultsError && !results ? (
 <EmptyState icon={Award} title="Couldn't load results" hint={resultsError} />
 ) : !results || results.length === 0 ? (
 <EmptyState
 icon={Award}
 title="No results entered yet"
 hint="Results teachers publish appear here for department-wide oversight."
 />
 ) : filteredResults.length === 0 ? (
 <EmptyState icon={Award} title="No results match these filters" />
 ) : (
 <div className="max-h-[480px] overflow-auto rounded-xl border">
 <table className="w-full min-w-[560px] border-collapse text-sm">
 <thead className="sticky top-0 z-10">
 <tr className="bg-muted/95 text-left text-[10px] font-bold uppercase tracking-wide text-muted-foreground backdrop-blur">
 <th className="px-3 py-2.5">Course</th>
 <th className="px-3 py-2.5">Student</th>
 <th className="px-3 py-2.5">Roll</th>
 <th className="px-3 py-2.5">Exam</th>
 <th className="px-3 py-2.5">Marks</th>
 <th className="px-3 py-2.5">Grade</th>
 </tr>
 </thead>
 <tbody>
 {filteredResults.map((r) => (
 <tr key={r.id} className="border-t">
 <td className="px-3 py-2 font-semibold">
 {r.course?.code ?? "—"}
 </td>
 <td className="px-3 py-2">{r.student?.fullName ?? "—"}</td>
 <td className="px-3 py-2 text-muted-foreground">
 {r.student?.rollNumber ?? "—"}
 </td>
 <td className="px-3 py-2">
 <ExamTypeBadge examType={r.examType} />
 </td>
 <td className="px-3 py-2">
 {r.marks}/{r.maxMarks}
 </td>
 <td className="px-3 py-2 font-bold">{r.grade ?? "—"}</td>
 </tr>
 ))}
 </tbody>
 </table>
 </div>
 )}
 </SectionCard>
 </TabsContent>

 {/* ===== D46-48: Report Center ===== */}
 <TabsContent value="reports" className="space-y-4">
 <DeptReportCenter
 departmentId={departmentId}
 students={students.map((s) => ({ id: s.id, fullName: s.fullName, rollNumber: s.rollNumber }))}
 courses={courses.map((c) => ({ id: c.id, code: c.code, name: c.name }))}
 programs={programs.map((p) => ({ id: p.id, shortName: p.shortName, name: p.name }))}
 />
 </TabsContent>
 </Tabs>

 {/* ---------- D10-11: CSV import dialog ---------- */}
 {importEntity && departmentId && (
 <ImportCsvDialog
 key={importEntity}
 entity={importEntity}
 departmentId={departmentId}
 onClose={() => {
 setImportEntity(null);
 void load(true);
 }}
 />
 )}

 {/* ---------- D12: batch semester promotion ---------- */}
 <PromoteSemesterDialog
 open={promoteOpen}
 onOpenChange={setPromoteOpen}
 students={students}
 programs={programs}
 onDone={() => void load(true)}
 />

 {/* ---------- D13: assignment edit ---------- */}
 <AssignmentEditDialog
 open={!!editingAssignment}
 onOpenChange={(o) => {
 if (!o) setEditingAssignment(null);
 }}
 assignment={editingAssignment}
 onSubmit={submitAssignmentEdit}
 />

 {/* ---------- D13: delete assignment confirm ---------- */}
 <AlertDialog
 open={!!deleteAssignmentTarget}
 onOpenChange={(o) => {
 if (!o) setDeleteAssignmentTarget(null);
 }}
 >
 <AlertDialogContent>
 <AlertDialogHeader>
 <AlertDialogTitle>
 Delete “{deleteAssignmentTarget?.title}”?
 </AlertDialogTitle>
 <AlertDialogDescription>
 The assignment is removed for every student it was visible to.
 This action cannot be undone.
 </AlertDialogDescription>
 </AlertDialogHeader>
 <AlertDialogFooter>
 <AlertDialogCancel disabled={assignmentBusy}>Cancel</AlertDialogCancel>
 <AlertDialogAction
 className="bg-rose-600 text-white hover:bg-rose-700"
 disabled={assignmentBusy}
 onClick={(e) => {
 e.preventDefault();
 void deleteAssignment();
 }}
 >
 {assignmentBusy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
 Delete assignment
 </AlertDialogAction>
 </AlertDialogFooter>
 </AlertDialogContent>
 </AlertDialog>

 {/* ---------- shared delete confirm ---------- */}
 {/* Teachers/students are soft-deleted (deactivated) by the API — the
 copy must say "deactivate", not "permanently removed". */}
 <ConfirmDialog
 open={!!deleteTarget}
 onOpenChange={(open) => {
 if (!open) setDeleteTarget(null);
 }}
 title={
 deleteTarget?.kind === "teachers" || deleteTarget?.kind === "students"
 ? "Deactivate this account?"
 : "Delete this item?"
 }
 description={
 deleteTarget
 ? deleteTarget.kind === "teachers" || deleteTarget.kind === "students"
 ? `${deleteTarget.label} will be deactivated and can no longer sign in. Their records are kept — you can reactivate them anytime from their row.`
 : `${deleteTarget.label} will be permanently removed. This action cannot be undone.`
 : ""
 }
 confirmLabel={
 deleteTarget?.kind === "teachers" || deleteTarget?.kind === "students"
 ? "Deactivate"
 : "Delete"
 }
 loading={deleting}
 onConfirm={() => void confirmDelete()}
 />

 {/* ---------- teacher dialog ---------- */}
 <TeacherDialog
 open={teacherOpen}
 onOpenChange={setTeacherOpen}
 teacher={editingTeacher}
 onSubmit={(payload) =>
 saveEntity("teachers", payload, editingTeacher?.id ?? null, {
 add: "Teacher added",
 update: "Teacher updated",
 fail: "Could not save teacher",
 })
 }
 />

 {/* ---------- student dialog ---------- */}
 <StudentDialog
 open={studentOpen}
 onOpenChange={setStudentOpen}
 student={editingStudent}
 programs={programs}
 onSubmit={(payload) =>
 saveEntity("students", payload, editingStudent?.id ?? null, {
 add: "Student added",
 update: "Student updated",
 fail: "Could not save student",
 })
 }
 />

 {/* ---------- course dialog ---------- */}
 <CourseDialog
 open={courseOpen}
 onOpenChange={setCourseOpen}
 course={editingCourse}
 programs={programs}
 onSubmit={(payload) =>
 saveEntity("courses", payload, editingCourse?.id ?? null, {
 add: "Course added",
 update: "Course updated",
 fail: "Could not save course",
 })
 }
 />

 {/* ---------- program dialog ---------- */}
 <ProgramDialog
 open={programOpen}
 onOpenChange={setProgramOpen}
 program={editingProgram}
 onSubmit={(payload) =>
 saveEntity("programs", payload, editingProgram?.id ?? null, {
 add: "Program added",
 update: "Program updated",
 fail: "Could not save program",
 })
 }
 />

 {/* ---------- room dialog ---------- */}
 <RoomDialog
 open={roomOpen}
 onOpenChange={setRoomOpen}
 room={editingRoom}
 onSubmit={(payload) =>
 saveEntity("rooms", payload, editingRoom?.id ?? null, {
 add: "Room added",
 update: "Room updated",
 fail: "Could not save room",
 })
 }
 />

 {/* ---------- time slot dialog ---------- */}
 <SlotDialog
 open={slotOpen}
 onOpenChange={setSlotOpen}
 slot={editingSlot}
 onSubmit={(payload) =>
 saveEntity("timeslots", payload, editingSlot?.id ?? null, {
 add: "Time slot added",
 update: "Time slot updated",
 fail: "Could not save time slot",
 })
 }
 />

 {/* ---------- notice dialog ---------- */}
 <NoticeDialog
 open={noticeOpen}
 onOpenChange={(open) => {
 setNoticeOpen(open);
 if (!open) setEditingNotice(null);
 }}
 notice={editingNotice}
 programs={programs}
 onSubmit={(payload) =>
 saveEntity("notices", payload, editingNotice?.id ?? null, {
 add: "Notice published",
 update: "Notice updated",
 fail: "Could not save notice",
 })
 }
 />

 {/* ---------- add class dialog ---------- */}
 <AddScheduleDialog
 open={addClassOpen}
 onOpenChange={setAddClassOpen}
 programs={programs}
 courses={courses}
 teachers={teachers}
 rooms={rooms}
 slots={sortedSlots}
 onSubmit={(payload) =>
 saveEntity("schedules", payload, null, {
 add: "Class scheduled",
 update: "Class scheduled",
 fail: "Could not schedule class",
 })
 }
 />

 {/* ---------- edit class day/slot dialog ---------- */}
 <EditScheduleDialog
 open={editClassOpen && !!editingSchedule}
 onOpenChange={setEditClassOpen}
 schedule={editingSchedule}
 slots={sortedSlots}
 rooms={rooms}
 onSubmit={(payload) =>
 saveEntity("schedules", payload, editingSchedule?.id ?? null, {
 add: "Class updated",
 update: "Class updated",
 fail: "Could not update class",
 })
 }
 />
 </div>
 );
}

/* ============================================================
 Entity dialogs (local, self-contained)
 ============================================================ */

/* ---------------- Teacher ---------------- */

interface TeacherFormState {
 fullName: string;
 email: string;
 password: string;
 designation: string;
 phone: string;
 officeRoom: string;
 bio: string;
}

const EMPTY_TEACHER_FORM: TeacherFormState = {
 fullName: "",
 email: "",
 password: "",
 designation: "",
 phone: "",
 officeRoom: "",
 bio: "",
};

function TeacherDialog({
 open,
 onOpenChange,
 teacher,
 onSubmit,
}: {
 open: boolean;
 onOpenChange: (v: boolean) => void;
 teacher: UserDTO | null;
 onSubmit: (payload: TeacherPayload) => Promise<boolean>;
}) {
 const [form, setForm] = useState<TeacherFormState>(EMPTY_TEACHER_FORM);
 const [saving, setSaving] = useState(false);
 const isEdit = !!teacher;

 useEffect(() => {
 if (open) {
 setForm(
 teacher
 ? {
 fullName: teacher.fullName ?? "",
 email: teacher.email ?? "",
 password: "",
 designation: teacher.designation ?? "",
 phone: teacher.phone ?? "",
 officeRoom: teacher.officeRoom ?? "",
 bio: teacher.bio ?? "",
 }
 : EMPTY_TEACHER_FORM
 );
 }
 }, [open, teacher]);

 const upd =
 (key: keyof TeacherFormState) =>
 (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
 setForm((f) => ({ ...f, [key]: e.target.value }));

 async function handleSave() {
 if (!form.fullName.trim() || !form.email.trim() || (!isEdit && !form.password.trim())) {
 toast({
 title: "Missing information",
 description: "Name, email and a password are required.",
 variant: "destructive",
 });
 return;
 }
 // Server rejects passwords under 8 characters — catch it client-side.
 const pwTrimmed = form.password.trim();
 if (pwTrimmed && pwTrimmed.length < 8) {
 toast({
 title: "Password too short",
 description: "Passwords must be at least 8 characters.",
 variant: "destructive",
 });
 return;
 }
 const payload: TeacherPayload = {
 fullName: form.fullName.trim(),
 email: form.email.trim(),
 designation: form.designation.trim() || null,
 phone: form.phone.trim() || null,
 officeRoom: form.officeRoom.trim() || null,
 bio: form.bio.trim() || null,
 };
 if (!isEdit || pwTrimmed) payload.password = pwTrimmed;
 setSaving(true);
 const ok = await onSubmit(payload);
 setSaving(false);
 if (ok) onOpenChange(false);
 }

 return (
 <Dialog open={open} onOpenChange={onOpenChange}>
 <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
 <DialogHeader>
 <DialogTitle>{isEdit ? "Edit Teacher" : "Add Teacher"}</DialogTitle>
 <DialogDescription>
 {isEdit
 ? "Update faculty details. Leave the password blank to keep the current one."
 : "The teacher will sign in with email + password."}
 </DialogDescription>
 </DialogHeader>
 <div className="grid grid-cols-1 gap-3">
 <Field label="Full name" required>
 <Input value={form.fullName} onChange={upd("fullName")} placeholder="Dr. Ayesha Rahman" />
 </Field>
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
 <Field label="Email" required>
 <Input type="email" value={form.email} onChange={upd("email")} placeholder="ayesha@university.edu" />
 </Field>
 <Field label={isEdit ? "Reset password (optional)" : "Password"} required={!isEdit}>
 <Input
 type="password"
 value={form.password}
 onChange={upd("password")}
 placeholder={isEdit ? "Leave blank to keep current" : "Set a login password"}
 />
 {form.password.trim().length > 0 && form.password.trim().length < 8 && (
 <p className="text-[11px] text-rose-600">Password must be at least 8 characters.</p>
 )}
 </Field>
 </div>
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
 <Field label="Designation">
 <Input value={form.designation} onChange={upd("designation")} placeholder="Associate Professor" />
 </Field>
 <Field label="Phone">
 <Input value={form.phone} onChange={upd("phone")} placeholder="+880 1xxx xxxxxx" />
 </Field>
 </div>
 <Field label="Office room">
 <Input value={form.officeRoom} onChange={upd("officeRoom")} placeholder="Room 502, Building A" />
 </Field>
 <Field label="Bio">
 <Textarea
 rows={3}
 value={form.bio}
 onChange={upd("bio")}
 placeholder="Short public bio shown on teacher profiles…"
 />
 </Field>
 </div>
 <DialogFooter className="gap-2">
 <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
 Cancel
 </Button>
 <Button className={cn("h-10", GRADIENT_BTN)} onClick={() => void handleSave()} disabled={saving}>
 {saving && <Loader2 className="h-4 w-4 animate-spin" />}
 {isEdit ? "Save changes" : "Add teacher"}
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>
 );
}

/* ---------------- Student ---------------- */

interface StudentFormState {
 fullName: string;
 studentIdNumber: string;
 rollNumber: string;
 programId: string; // "" = none
 semester: string;
 section: string;
 phone: string;
}

const EMPTY_STUDENT_FORM: StudentFormState = {
 fullName: "",
 studentIdNumber: "",
 rollNumber: "",
 programId: "",
 semester: "",
 section: "",
 phone: "",
};

function StudentDialog({
 open,
 onOpenChange,
 student,
 programs,
 onSubmit,
}: {
 open: boolean;
 onOpenChange: (v: boolean) => void;
 student: StudentRow | null;
 programs: ProgramDTO[];
 onSubmit: (payload: StudentPayload) => Promise<boolean>;
}) {
 const [form, setForm] = useState<StudentFormState>(EMPTY_STUDENT_FORM);
 const [saving, setSaving] = useState(false);
 const isEdit = !!student;

 useEffect(() => {
 if (open) {
 setForm(
 student
 ? {
 fullName: student.fullName ?? "",
 studentIdNumber: student.studentIdNumber ?? "",
 rollNumber: student.rollNumber ?? "",
 programId: student.programId ?? "",
 semester: student.semester != null ? String(student.semester) : "",
 section: student.section ?? "",
 phone: student.phone ?? "",
 }
 : EMPTY_STUDENT_FORM
 );
 }
 }, [open, student]);

 const upd =
 (key: keyof StudentFormState) =>
 (e: ChangeEvent<HTMLInputElement>) =>
 setForm((f) => ({ ...f, [key]: e.target.value }));

 async function handleSave() {
 if (!form.fullName.trim() || !form.studentIdNumber.trim() || !form.rollNumber.trim()) {
 toast({
 title: "Missing information",
 description: "Name, ID number and roll number are required.",
 variant: "destructive",
 });
 return;
 }
 const payload: StudentPayload = {
 fullName: form.fullName.trim(),
 studentIdNumber: form.studentIdNumber.trim(),
 rollNumber: form.rollNumber.trim(),
 programId: form.programId || null,
 semester: form.semester ? Number(form.semester) : null,
 section: form.section.trim() || null,
 phone: form.phone.trim() || null,
 };
 setSaving(true);
 const ok = await onSubmit(payload);
 setSaving(false);
 if (ok) onOpenChange(false);
 }

 return (
 <Dialog open={open} onOpenChange={onOpenChange}>
 <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
 <DialogHeader>
 <DialogTitle>{isEdit ? "Edit Student" : "Add Student"}</DialogTitle>
 <DialogDescription>
 Students sign in with their ID number + roll — no password needed.
 </DialogDescription>
 </DialogHeader>
 <div className="grid grid-cols-1 gap-3">
 <Field label="Full name" required>
 <Input value={form.fullName} onChange={upd("fullName")} placeholder="Nafis Ahmed" />
 </Field>
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
 <Field label="ID number" required>
 <Input value={form.studentIdNumber} onChange={upd("studentIdNumber")} placeholder="223015068" />
 </Field>
 <Field label="Roll number" required>
 <Input value={form.rollNumber} onChange={upd("rollNumber")} placeholder="68" />
 </Field>
 </div>
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
 <Field label="Program">
 <Select
 value={form.programId || "none"}
 onValueChange={(v) => setForm((f) => ({ ...f, programId: v === "none" ? "" : v }))}
 >
 <SelectTrigger className="w-full">
 <SelectValue placeholder="Select program" />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="none">No program</SelectItem>
 {programs.map((p) => (
 <SelectItem key={p.id} value={p.id}>
 {p.shortName} — {p.name}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </Field>
 <Field label="Semester">
 <Input type="number" min={1} value={form.semester} onChange={upd("semester")} placeholder="3" />
 </Field>
 </div>
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
 <Field label="Section">
 <Input value={form.section} onChange={upd("section")} placeholder="A" />
 </Field>
 <Field label="Phone">
 <Input value={form.phone} onChange={upd("phone")} placeholder="+880 1xxx xxxxxx" />
 </Field>
 </div>
 </div>
 <DialogFooter className="gap-2">
 <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
 Cancel
 </Button>
 <Button className={cn("h-10", GRADIENT_BTN)} onClick={() => void handleSave()} disabled={saving}>
 {saving && <Loader2 className="h-4 w-4 animate-spin" />}
 {isEdit ? "Save changes" : "Add student"}
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>
 );
}

/* ---------------- Course ---------------- */

interface CourseFormState {
 code: string;
 name: string;
 programId: string;
 semester: string;
 creditHours: string;
 type: "theory" | "lab";
}

const EMPTY_COURSE_FORM: CourseFormState = {
 code: "",
 name: "",
 programId: "",
 semester: "",
 creditHours: "3",
 type: "theory",
};

function CourseDialog({
 open,
 onOpenChange,
 course,
 programs,
 onSubmit,
}: {
 open: boolean;
 onOpenChange: (v: boolean) => void;
 course: CourseRow | null;
 programs: ProgramDTO[];
 onSubmit: (payload: CoursePayload) => Promise<boolean>;
}) {
 const [form, setForm] = useState<CourseFormState>(EMPTY_COURSE_FORM);
 const [saving, setSaving] = useState(false);
 const isEdit = !!course;

 useEffect(() => {
 if (open) {
 setForm(
 course
 ? {
 code: course.code ?? "",
 name: course.name ?? "",
 programId: course.programId ?? "",
 semester: course.semester != null ? String(course.semester) : "",
 creditHours: course.creditHours != null ? String(course.creditHours) : "3",
 type: course.type ?? "theory",
 }
 : EMPTY_COURSE_FORM
 );
 }
 }, [open, course]);

 async function handleSave() {
 if (!form.code.trim() || !form.name.trim() || !form.programId || !form.semester) {
 toast({
 title: "Missing information",
 description: "Code, name, program and semester are required.",
 variant: "destructive",
 });
 return;
 }
 const payload: CoursePayload = {
 code: form.code.trim(),
 name: form.name.trim(),
 programId: form.programId,
 semester: Number(form.semester),
 type: form.type,
 ...(form.creditHours !== "" ? { creditHours: Number(form.creditHours) } : {}),
 };
 setSaving(true);
 const ok = await onSubmit(payload);
 setSaving(false);
 if (ok) onOpenChange(false);
 }

 return (
 <Dialog open={open} onOpenChange={onOpenChange}>
 <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
 <DialogHeader>
 <DialogTitle>{isEdit ? "Edit Course" : "Add Course"}</DialogTitle>
 <DialogDescription>Courses feed directly into the weekly routine.</DialogDescription>
 </DialogHeader>
 <div className="grid grid-cols-1 gap-3">
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
 <Field label="Course code" required>
 <Input
 value={form.code}
 onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
 placeholder="CSE 223"
 className="font-mono"
 />
 </Field>
 <Field label="Semester" required>
 <Input
 type="number"
 min={1}
 value={form.semester}
 onChange={(e) => setForm((f) => ({ ...f, semester: e.target.value }))}
 placeholder="3"
 />
 </Field>
 </div>
 <Field label="Course name" required>
 <Input
 value={form.name}
 onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
 placeholder="Data Structures & Algorithms"
 />
 </Field>
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
 <Field label="Program" required>
 <Select
 value={form.programId || undefined}
 onValueChange={(v) => setForm((f) => ({ ...f, programId: v }))}
 >
 <SelectTrigger className="w-full">
 <SelectValue placeholder="Select program" />
 </SelectTrigger>
 <SelectContent>
 {programs.map((p) => (
 <SelectItem key={p.id} value={p.id}>
 {p.shortName} — {p.name}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </Field>
 <Field label="Type">
 <Select
 value={form.type}
 onValueChange={(v) => setForm((f) => ({ ...f, type: v === "lab" ? "lab" : "theory" }))}
 >
 <SelectTrigger className="w-full">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="theory">Theory</SelectItem>
 <SelectItem value="lab">Lab</SelectItem>
 </SelectContent>
 </Select>
 </Field>
 </div>
 <Field label="Credit hours">
 <Input
 type="number"
 min={0}
 step={0.5}
 value={form.creditHours}
 onChange={(e) => setForm((f) => ({ ...f, creditHours: e.target.value }))}
 />
 </Field>
 </div>
 <DialogFooter className="gap-2">
 <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
 Cancel
 </Button>
 <Button className={cn("h-10", GRADIENT_BTN)} onClick={() => void handleSave()} disabled={saving}>
 {saving && <Loader2 className="h-4 w-4 animate-spin" />}
 {isEdit ? "Save changes" : "Add course"}
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>
 );
}

/* ---------------- Program ---------------- */

interface ProgramFormState {
 name: string;
 shortName: string;
 semesterCount: string;
}

const EMPTY_PROGRAM_FORM: ProgramFormState = {
 name: "",
 shortName: "",
 semesterCount: "8",
};

function ProgramDialog({
 open,
 onOpenChange,
 program,
 onSubmit,
}: {
 open: boolean;
 onOpenChange: (v: boolean) => void;
 program: ProgramDTO | null;
 onSubmit: (payload: ProgramPayload) => Promise<boolean>;
}) {
 const [form, setForm] = useState<ProgramFormState>(EMPTY_PROGRAM_FORM);
 const [saving, setSaving] = useState(false);
 const isEdit = !!program;

 useEffect(() => {
 if (open) {
 setForm(
 program
 ? {
 name: program.name ?? "",
 shortName: program.shortName ?? "",
 semesterCount:
 program.semesterCount != null ? String(program.semesterCount) : "8",
 }
 : EMPTY_PROGRAM_FORM
 );
 }
 }, [open, program]);

 async function handleSave() {
 if (!form.name.trim() || !form.shortName.trim()) {
 toast({
 title: "Missing information",
 description: "Program name and short name are required.",
 variant: "destructive",
 });
 return;
 }
 const payload: ProgramPayload = {
 name: form.name.trim(),
 shortName: form.shortName.trim(),
 ...(form.semesterCount !== "" ? { semesterCount: Number(form.semesterCount) } : {}),
 };
 setSaving(true);
 const ok = await onSubmit(payload);
 setSaving(false);
 if (ok) onOpenChange(false);
 }

 return (
 <Dialog open={open} onOpenChange={onOpenChange}>
 <DialogContent className="sm:max-w-md">
 <DialogHeader>
 <DialogTitle>{isEdit ? "Edit Program" : "Add Program"}</DialogTitle>
 <DialogDescription>Programs group students and courses into degrees.</DialogDescription>
 </DialogHeader>
 <div className="grid grid-cols-1 gap-3">
 <Field label="Program name" required>
 <Input
 value={form.name}
 onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
 placeholder="BSc in Computer Science & Engineering"
 />
 </Field>
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
 <Field label="Short name" required>
 <Input
 value={form.shortName}
 onChange={(e) => setForm((f) => ({ ...f, shortName: e.target.value }))}
 placeholder="CSE"
 />
 </Field>
 <Field label="Semesters">
 <Input
 type="number"
 min={1}
 value={form.semesterCount}
 onChange={(e) => setForm((f) => ({ ...f, semesterCount: e.target.value }))}
 />
 </Field>
 </div>
 </div>
 <DialogFooter className="gap-2">
 <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
 Cancel
 </Button>
 <Button className={cn("h-10", GRADIENT_BTN)} onClick={() => void handleSave()} disabled={saving}>
 {saving && <Loader2 className="h-4 w-4 animate-spin" />}
 {isEdit ? "Save changes" : "Add program"}
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>
 );
}

/* ---------------- Room ---------------- */

interface RoomFormState {
 roomNumber: string;
 building: string;
 type: RoomDTO["type"];
 capacity: string;
}

const EMPTY_ROOM_FORM: RoomFormState = {
 roomNumber: "",
 building: "",
 type: "classroom",
 capacity: "40",
};

function RoomDialog({
 open,
 onOpenChange,
 room,
 onSubmit,
}: {
 open: boolean;
 onOpenChange: (v: boolean) => void;
 room: RoomDTO | null;
 onSubmit: (payload: RoomPayload) => Promise<boolean>;
}) {
 const [form, setForm] = useState<RoomFormState>(EMPTY_ROOM_FORM);
 const [saving, setSaving] = useState(false);
 const isEdit = !!room;

 useEffect(() => {
 if (open) {
 setForm(
 room
 ? {
 roomNumber: room.roomNumber ?? "",
 building: room.building ?? "",
 type: room.type ?? "classroom",
 capacity: room.capacity != null ? String(room.capacity) : "40",
 }
 : EMPTY_ROOM_FORM
 );
 }
 }, [open, room]);

 async function handleSave() {
 if (!form.roomNumber.trim()) {
 toast({
 title: "Missing information",
 description: "Room number is required.",
 variant: "destructive",
 });
 return;
 }
 const payload: RoomPayload = {
 roomNumber: form.roomNumber.trim(),
 building: form.building.trim() || null,
 type: form.type,
 ...(form.capacity !== "" ? { capacity: Number(form.capacity) } : {}),
 };
 setSaving(true);
 const ok = await onSubmit(payload);
 setSaving(false);
 if (ok) onOpenChange(false);
 }

 return (
 <Dialog open={open} onOpenChange={onOpenChange}>
 <DialogContent className="sm:max-w-md">
 <DialogHeader>
 <DialogTitle>{isEdit ? "Edit Room" : "Add Room"}</DialogTitle>
 <DialogDescription>Rooms are where scheduled classes take place.</DialogDescription>
 </DialogHeader>
 <div className="grid grid-cols-1 gap-3">
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
 <Field label="Room number" required>
 <Input
 value={form.roomNumber}
 onChange={(e) => setForm((f) => ({ ...f, roomNumber: e.target.value }))}
 placeholder="301"
 />
 </Field>
 <Field label="Capacity">
 <Input
 type="number"
 min={0}
 value={form.capacity}
 onChange={(e) => setForm((f) => ({ ...f, capacity: e.target.value }))}
 />
 </Field>
 </div>
 <Field label="Building">
 <Input
 value={form.building}
 onChange={(e) => setForm((f) => ({ ...f, building: e.target.value }))}
 placeholder="Building A"
 />
 </Field>
 <Field label="Type">
 <Select
 value={form.type}
 onValueChange={(v) =>
 setForm((f) => ({
 ...f,
 type: v === "lab" ? "lab" : v === "seminar" ? "seminar" : "classroom",
 }))
 }
 >
 <SelectTrigger className="w-full">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 {ROOM_TYPES.map((t) => (
 <SelectItem key={t.value} value={t.value}>
 {t.label}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </Field>
 </div>
 <DialogFooter className="gap-2">
 <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
 Cancel
 </Button>
 <Button className={cn("h-10", GRADIENT_BTN)} onClick={() => void handleSave()} disabled={saving}>
 {saving && <Loader2 className="h-4 w-4 animate-spin" />}
 {isEdit ? "Save changes" : "Add room"}
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>
 );
}

/* ---------------- Time slot ---------------- */

interface SlotFormState {
 label: string;
 startTime: string;
 endTime: string;
 slotOrder: string;
 isBreak: boolean;
}

const EMPTY_SLOT_FORM: SlotFormState = {
 label: "",
 startTime: "",
 endTime: "",
 slotOrder: "1",
 isBreak: false,
};

function SlotDialog({
 open,
 onOpenChange,
 slot,
 onSubmit,
}: {
 open: boolean;
 onOpenChange: (v: boolean) => void;
 slot: TimeSlotDTO | null;
 onSubmit: (payload: SlotPayload) => Promise<boolean>;
}) {
 const [form, setForm] = useState<SlotFormState>(EMPTY_SLOT_FORM);
 const [saving, setSaving] = useState(false);
 const isEdit = !!slot;

 useEffect(() => {
 if (open) {
 setForm(
 slot
 ? {
 label: slot.label ?? "",
 startTime: slot.startTime ?? "",
 endTime: slot.endTime ?? "",
 slotOrder: slot.slotOrder != null ? String(slot.slotOrder) : "1",
 isBreak: slot.isBreak,
 }
 : EMPTY_SLOT_FORM
 );
 }
 }, [open, slot]);

 async function handleSave() {
 if (!form.label.trim() || !form.startTime || !form.endTime) {
 toast({
 title: "Missing information",
 description: "Label, start time and end time are required.",
 variant: "destructive",
 });
 return;
 }
 const payload: SlotPayload = {
 label: form.label.trim(),
 startTime: form.startTime,
 endTime: form.endTime,
 isBreak: form.isBreak,
 ...(form.slotOrder !== "" ? { slotOrder: Number(form.slotOrder) } : {}),
 };
 setSaving(true);
 const ok = await onSubmit(payload);
 setSaving(false);
 if (ok) onOpenChange(false);
 }

 return (
 <Dialog open={open} onOpenChange={onOpenChange}>
 <DialogContent className="sm:max-w-md">
 <DialogHeader>
 <DialogTitle>{isEdit ? "Edit Time Slot" : "Add Time Slot"}</DialogTitle>
 <DialogDescription>
 The daily period structure — classes are scheduled into these slots.
 </DialogDescription>
 </DialogHeader>
 <div className="grid grid-cols-1 gap-3">
 <Field label="Label" required>
 <Input
 value={form.label}
 onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))}
 placeholder="Period 1 / Lunch break"
 />
 </Field>
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
 <Field label="Start time" required>
 <Input
 type="time"
 value={form.startTime}
 onChange={(e) => setForm((f) => ({ ...f, startTime: e.target.value }))}
 />
 </Field>
 <Field label="End time" required>
 <Input
 type="time"
 value={form.endTime}
 onChange={(e) => setForm((f) => ({ ...f, endTime: e.target.value }))}
 />
 </Field>
 </div>
 <Field label="Slot order">
 <Input
 type="number"
 min={0}
 value={form.slotOrder}
 onChange={(e) => setForm((f) => ({ ...f, slotOrder: e.target.value }))}
 />
 </Field>
 <div className="flex items-center justify-between rounded-xl border p-3">
 <div>
 <p className="text-sm font-medium">Break</p>
 <p className="text-xs text-muted-foreground">
 Breaks are highlighted amber on the timetable.
 </p>
 </div>
 <Switch
 checked={form.isBreak}
 onCheckedChange={(v) => setForm((f) => ({ ...f, isBreak: v }))}
 aria-label="Mark as break"
 />
 </div>
 </div>
 <DialogFooter className="gap-2">
 <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
 Cancel
 </Button>
 <Button className={cn("h-10", GRADIENT_BTN)} onClick={() => void handleSave()} disabled={saving}>
 {saving && <Loader2 className="h-4 w-4 animate-spin" />}
 {isEdit ? "Save changes" : "Add slot"}
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>
 );
}

/* ---------------- Notice ---------------- */

interface NoticeFormState {
 title: string;
 content: string;
 category: NoticeDTO["category"];
 audience: NoticeDTO["audience"];
 programId: string; // "" = all programs
 semester: string;
 isPinned: boolean;
 attachmentURL: string;
 expiryDate: string; // yyyy-mm-dd (date input), "" = never expires
}

const EMPTY_NOTICE_FORM: NoticeFormState = {
 title: "",
 content: "",
 category: "general",
 audience: "all",
 programId: "",
 semester: "",
 isPinned: false,
 attachmentURL: "",
 expiryDate: "",
};

function NoticeDialog({
 open,
 onOpenChange,
 notice,
 programs,
 onSubmit,
}: {
 open: boolean;
 onOpenChange: (v: boolean) => void;
 notice: NoticeDTO | null;
 programs: ProgramDTO[];
 onSubmit: (payload: NoticePayload) => Promise<boolean>;
}) {
 const [form, setForm] = useState<NoticeFormState>(EMPTY_NOTICE_FORM);
 const [saving, setSaving] = useState(false);

 useEffect(() => {
 if (!open) return;
 if (notice) {
 setForm({
 title: notice.title,
 content: notice.content,
 category: notice.category,
 audience: notice.audience,
 programId: notice.programId ?? "",
 semester: notice.semester != null ? String(notice.semester) : "",
 isPinned: notice.isPinned,
 attachmentURL: notice.attachmentURL ?? "",
 expiryDate: notice.expiryDate ? notice.expiryDate.slice(0, 10) : "",
 });
 } else {
 setForm(EMPTY_NOTICE_FORM);
 }
 }, [open, notice]);

 async function handleSave() {
 if (!form.title.trim() || !form.content.trim()) {
 toast({
 title: "Missing information",
 description: "Title and content are required.",
 variant: "destructive",
 });
 return;
 }
 const payload: NoticePayload = {
 title: form.title.trim(),
 content: form.content.trim(),
 category: form.category,
 audience: form.audience,
 programId: form.programId || null,
 semester: form.semester ? Number(form.semester) : null,
 isPinned: form.isPinned,
 attachmentURL: form.attachmentURL.trim() || null,
 expiryDate: form.expiryDate || null,
 };
 setSaving(true);
 const ok = await onSubmit(payload);
 setSaving(false);
 if (ok) onOpenChange(false);
 }

 return (
 <Dialog open={open} onOpenChange={onOpenChange}>
 <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
 <DialogHeader>
 <DialogTitle>{notice ? "Edit Notice" : "Add Notice"}</DialogTitle>
 <DialogDescription>
 {notice
 ? "Update the notice — changes are visible to students and teachers immediately."
 : "Pinned notices appear first for students and teachers."}
 </DialogDescription>
 </DialogHeader>
 <div className="grid grid-cols-1 gap-3">
 <Field label="Title" required>
 <Input
 value={form.title}
 onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
 placeholder="Midterm exam routine published"
 />
 </Field>
 <Field label="Content" required>
 <Textarea
 rows={4}
 value={form.content}
 onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))}
 placeholder="Write the full notice here…"
 />
 </Field>
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
 <Field label="Category">
 <Select
 value={form.category}
 onValueChange={(v) =>
 setForm((f) => ({ ...f, category: v as NoticeDTO["category"] }))
 }
 >
 <SelectTrigger className="w-full">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 {NOTICE_CATEGORIES.map((c) => (
 <SelectItem key={c.value} value={c.value}>
 {c.label}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </Field>
 <Field label="Audience">
 <Select
 value={form.audience}
 onValueChange={(v) =>
 setForm((f) => ({ ...f, audience: v as NoticeDTO["audience"] }))
 }
 >
 <SelectTrigger className="w-full">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 {AUDIENCES.map((a) => (
 <SelectItem key={a.value} value={a.value}>
 {a.label}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </Field>
 </div>
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
 <Field label="Program (optional)">
 <Select
 value={form.programId || "none"}
 onValueChange={(v) =>
 setForm((f) => ({ ...f, programId: v === "none" ? "" : v }))
 }
 >
 <SelectTrigger className="w-full">
 <SelectValue placeholder="All programs" />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="none">All programs</SelectItem>
 {programs.map((p) => (
 <SelectItem key={p.id} value={p.id}>
 {p.shortName} — {p.name}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </Field>
 <Field label="Semester (optional)">
 <Input
 type="number"
 min={1}
 value={form.semester}
 onChange={(e) => setForm((f) => ({ ...f, semester: e.target.value }))}
 placeholder="All semesters"
 />
 </Field>
 </div>
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
 <Field label="Attachment link (optional)">
 <Input
 type="url"
 value={form.attachmentURL}
 onChange={(e) => setForm((f) => ({ ...f, attachmentURL: e.target.value }))}
 placeholder="https://drive.google.com/…"
 />
 </Field>
 <Field label="Expires on (optional)">
 <Input
 type="date"
 value={form.expiryDate}
 onChange={(e) => setForm((f) => ({ ...f, expiryDate: e.target.value }))}
 />
 </Field>
 </div>
 <div className="flex items-center justify-between rounded-xl border p-3">
 <div>
 <p className="text-sm font-medium">Pinned</p>
 <p className="text-xs text-muted-foreground">
 Pinned notices stay on top of everyone&apos;s feed.
 </p>
 </div>
 <Switch
 checked={form.isPinned}
 onCheckedChange={(v) => setForm((f) => ({ ...f, isPinned: v }))}
 aria-label="Pin notice"
 />
 </div>
 </div>
 <DialogFooter className="gap-2">
 <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
 Cancel
 </Button>
 <Button className={cn("h-10", GRADIENT_BTN)} onClick={() => void handleSave()} disabled={saving}>
 {saving && <Loader2 className="h-4 w-4 animate-spin" />}
 {notice ? "Save changes" : "Publish notice"}
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>
 );
}

/* ---------------- Add class (schedule) ---------------- */

interface ScheduleFormState {
 programId: string;
 semester: string;
 courseId: string;
 teacherId: string;
 dayOfWeek: string;
 timeSlotId: string;
 roomId: string;
}

const EMPTY_SCHEDULE_FORM: ScheduleFormState = {
 programId: "",
 semester: "",
 courseId: "",
 teacherId: "",
 dayOfWeek: "",
 timeSlotId: "",
 roomId: "",
};

function AddScheduleDialog({
 open,
 onOpenChange,
 programs,
 courses,
 teachers,
 rooms,
 slots,
 onSubmit,
}: {
 open: boolean;
 onOpenChange: (v: boolean) => void;
 programs: ProgramDTO[];
 courses: CourseRow[];
 teachers: UserDTO[];
 rooms: RoomDTO[];
 slots: TimeSlotDTO[];
 onSubmit: (payload: SchedulePayload) => Promise<boolean>;
}) {
 const [form, setForm] = useState<ScheduleFormState>(EMPTY_SCHEDULE_FORM);
 const [saving, setSaving] = useState(false);

 useEffect(() => {
 if (!open) return;
 // Auto-select the program when only one exists (smoother flow),
 // otherwise start blank.
 setForm(
 programs.length === 1 ? { ...EMPTY_SCHEDULE_FORM, programId: programs[0].id } : EMPTY_SCHEDULE_FORM
 );
 }, [open, programs]);

 const courseOptions = courses.filter(
 (c) =>
 c.programId === form.programId &&
 (form.semester === "" || c.semester === Number(form.semester))
 );

 async function handleSave() {
 const missingLabels: string[] = [];
 if (!form.programId) missingLabels.push("program");
 if (!form.semester) missingLabels.push("semester");
 if (!form.courseId) missingLabels.push("course");
 if (!form.teacherId) missingLabels.push("teacher");
 if (!form.dayOfWeek) missingLabels.push("day");
 if (!form.timeSlotId) missingLabels.push("time slot");
 if (!form.roomId) missingLabels.push("room");
 if (missingLabels.length > 0) {
 toast({
 title: "Missing information",
 description: `Please choose: ${missingLabels.join(", ")}.`,
 variant: "destructive",
 });
 return;
 }
 const payload: SchedulePayload = {
 courseId: form.courseId,
 teacherId: form.teacherId,
 roomId: form.roomId,
 timeSlotId: form.timeSlotId,
 programId: form.programId,
 semester: Number(form.semester),
 dayOfWeek: form.dayOfWeek as DayOfWeek,
 };
 setSaving(true);
 const ok = await onSubmit(payload);
 setSaving(false);
 if (ok) onOpenChange(false);
 }

 return (
 <Dialog open={open} onOpenChange={onOpenChange}>
 <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
 <DialogHeader>
 <DialogTitle>Add Class</DialogTitle>
 <DialogDescription>
 The server checks room / teacher conflicts and rejects overlaps.
 </DialogDescription>
 </DialogHeader>
 <div className="grid grid-cols-1 gap-3">
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
 <Field label="Program" required>
 <Select
 value={form.programId || undefined}
 onValueChange={(v) => setForm((f) => ({ ...f, programId: v, courseId: "" }))}
 >
 <SelectTrigger className="w-full">
 <SelectValue placeholder="Select program" />
 </SelectTrigger>
 <SelectContent>
 {programs.map((p) => (
 <SelectItem key={p.id} value={p.id}>
 {p.shortName} — {p.name}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </Field>
 <Field label="Semester" required>
 <Select
 value={form.semester || undefined}
 onValueChange={(v) => setForm((f) => ({ ...f, semester: v, courseId: "" }))}
 disabled={!form.programId}
 >
 <SelectTrigger className="w-full">
 <SelectValue
 placeholder={form.programId ? "Select semester" : "Select program first"}
 />
 </SelectTrigger>
 <SelectContent>
 {(() => {
 const program = programs.find((p) => p.id === form.programId);
 const count = program?.semesterCount ?? 8;
 return Array.from({ length: count }, (_, i) => i + 1).map((n) => (
 <SelectItem key={n} value={String(n)}>
 Semester {n}
 </SelectItem>
 ));
 })()}
 </SelectContent>
 </Select>
 </Field>
 </div>
 <Field label="Course" required>
 {/* Keyed by program+semester so the Radix select remounts and
 never shows a stale course after the filter changes. */}
 <Select
 key={`${form.programId}|${form.semester}`}
 value={form.courseId || undefined}
 onValueChange={(v) => setForm((f) => ({ ...f, courseId: v }))}
 disabled={!form.programId}
 >
 <SelectTrigger className="w-full">
 <SelectValue
 placeholder={form.programId ? "Select course" : "Select program first"}
 />
 </SelectTrigger>
 <SelectContent>
 {courseOptions.map((c) => (
 <SelectItem key={c.id} value={c.id}>
 {c.code} — {c.name}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 {form.programId && courseOptions.length === 0 && (
 <p className="text-[11px] text-rose-600">
 No course matches this program / semester — add one in the Courses tab.
 </p>
 )}
 </Field>
 <Field label="Teacher" required>
 <Select
 value={form.teacherId || undefined}
 onValueChange={(v) => setForm((f) => ({ ...f, teacherId: v }))}
 >
 <SelectTrigger className="w-full">
 <SelectValue placeholder="Select teacher" />
 </SelectTrigger>
 <SelectContent>
 {/* Inactive teachers can't take classes — keep them out of the picker */}
 {teachers
 .filter((t) => t.isActive)
 .map((t) => (
 <SelectItem key={t.id} value={t.id}>
 {t.fullName}
 {t.designation ? ` · ${t.designation}` : ""}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 {form.teacherId && !teachers.some((t) => t.id === form.teacherId && t.isActive) && (
 <p className="text-[11px] text-rose-600">
 The selected teacher is inactive — pick an active one or reactivate them from the Teachers tab.
 </p>
 )}
 </Field>
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
 <Field label="Day" required>
 <Select
 value={form.dayOfWeek || undefined}
 onValueChange={(v) => setForm((f) => ({ ...f, dayOfWeek: v }))}
 >
 <SelectTrigger className="w-full">
 <SelectValue placeholder="Select day" />
 </SelectTrigger>
 <SelectContent>
 {DAYS_OF_WEEK.map((d) => (
 <SelectItem key={d} value={d}>
 {DAY_LABELS[d]}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </Field>
 <Field label="Time slot" required>
 <Select
 value={form.timeSlotId || undefined}
 onValueChange={(v) => setForm((f) => ({ ...f, timeSlotId: v }))}
 >
 <SelectTrigger className="w-full">
 <SelectValue placeholder="Select slot" />
 </SelectTrigger>
 <SelectContent>
 {/* Break slots are not schedulable — keep classes out of breaks */}
 {slots.filter((sl) => !sl.isBreak).map((sl) => (
 <SelectItem key={sl.id} value={sl.id}>
 {sl.startTime} – {sl.endTime} · {sl.label}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </Field>
 </div>
 <Field label="Room" required>
 <Select
 value={form.roomId || undefined}
 onValueChange={(v) => setForm((f) => ({ ...f, roomId: v }))}
 >
 <SelectTrigger className="w-full">
 <SelectValue placeholder="Select room" />
 </SelectTrigger>
 <SelectContent>
 {rooms.map((r) => (
 <SelectItem key={r.id} value={r.id}>
 {r.roomNumber}
 {r.building ? ` · ${r.building}` : ""}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </Field>
 </div>
 <DialogFooter className="gap-2">
 <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
 Cancel
 </Button>
 <Button className={cn("h-10", GRADIENT_BTN)} onClick={() => void handleSave()} disabled={saving}>
 {saving && <Loader2 className="h-4 w-4 animate-spin" />}
 Schedule class
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>
 );
}

/* ---------------- Edit class (day / slot / room) ---------------- */

function EditScheduleDialog({
 open,
 onOpenChange,
 schedule,
 slots,
 rooms,
 onSubmit,
}: {
 open: boolean;
 onOpenChange: (v: boolean) => void;
 schedule: ScheduleDTO | null;
 slots: TimeSlotDTO[];
 rooms?: RoomDTO[];
 onSubmit: (payload: ScheduleEditPayload) => Promise<boolean>;
}) {
 const [day, setDay] = useState<string>("");
 const [slotId, setSlotId] = useState<string>("");
 const [roomId, setRoomId] = useState<string>("");
 const [saving, setSaving] = useState(false);

 useEffect(() => {
 if (open && schedule) {
 setDay(schedule.dayOfWeek);
 setSlotId(schedule.timeSlotId);
 setRoomId(schedule.roomId ?? "");
 }
 }, [open, schedule]);

 async function handleSave() {
 if (!day || !slotId) {
 toast({
 title: "Missing information",
 description: "Pick both a day and a time slot.",
 variant: "destructive",
 });
 return;
 }
 setSaving(true);
 const payload: ScheduleEditPayload = {
 dayOfWeek: day as DayOfWeek,
 timeSlotId: slotId,
 };
 if (roomId) payload.roomId = roomId;
 const ok = await onSubmit(payload);
 setSaving(false);
 if (ok) onOpenChange(false);
 }

 return (
 <Dialog open={open} onOpenChange={onOpenChange}>
 <DialogContent className="sm:max-w-md">
 <DialogHeader>
 <DialogTitle>Edit Class Time</DialogTitle>
 <DialogDescription>
 {schedule
 ? `Move ${schedule.courseCode} to another day, time slot or room. Conflicts are rejected by the server.`
 : "Move this class to another day, time slot or room."}
 </DialogDescription>
 </DialogHeader>
 <div className="grid grid-cols-1 gap-3">
 <Field label="Day" required>
 <Select value={day || undefined} onValueChange={setDay}>
 <SelectTrigger className="w-full">
 <SelectValue placeholder="Select day" />
 </SelectTrigger>
 <SelectContent>
 {DAYS_OF_WEEK.map((d) => (
 <SelectItem key={d} value={d}>
 {DAY_LABELS[d]}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </Field>
 <Field label="Time slot" required>
 <Select value={slotId || undefined} onValueChange={setSlotId}>
 <SelectTrigger className="w-full">
 <SelectValue placeholder="Select slot" />
 </SelectTrigger>
 <SelectContent>
 {/* Break slots are not schedulable; keep the current slot visible */}
 {slots.filter((sl) => !sl.isBreak || sl.id === slotId).map((sl) => (
 <SelectItem key={sl.id} value={sl.id}>
 {sl.startTime} – {sl.endTime} · {sl.label}
 {sl.isBreak ? " (Break)" : ""}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </Field>
 {rooms && rooms.length > 0 && (
 <Field label="Room">
 <Select value={roomId || undefined} onValueChange={setRoomId}>
 <SelectTrigger className="w-full">
 <SelectValue placeholder="Select room" />
 </SelectTrigger>
 <SelectContent>
 {rooms.map((r) => (
 <SelectItem key={r.id} value={r.id}>
 {r.roomNumber}
 {r.building ? ` · ${r.building}` : ""}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </Field>
 )}
 </div>
 <DialogFooter className="gap-2">
 <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
 Cancel
 </Button>
 <Button
 className={cn("h-10", GRADIENT_BTN)}
 onClick={() => void handleSave()}
 disabled={saving || !day || !slotId}
 >
 {saving && <Loader2 className="h-4 w-4 animate-spin" />}
 Save changes
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>
 );
}

/* ---------------- CSV import (D10-11) ---------------- */

const IMPORT_TEMPLATES: Record<"teachers" | "students", string> = {
 teachers:
 "fullname,email,password,designation,phone,officeroom\nDr. Ayesha Rahman,ayesha@university.edu,Secret@123,Lecturer,+8801700000000,Room 301",
 students:
 "fullname,studentidnumber,rollnumber,program,semester,section,phone\nRakib Hasan,2103007,2103007,BSc,1,A,+8801800000000",
};

function ImportCsvDialog({
 entity,
 departmentId,
 onClose,
}: {
 entity: "teachers" | "students";
 departmentId: string;
 onClose: () => void;
}) {
 const [csvText, setCsvText] = useState("");
 const [fileName, setFileName] = useState("");
 const [preview, setPreview] = useState<ImportPreview | null>(null);
 const [busy, setBusy] = useState(false);
 const [committing, setCommitting] = useState(false);

 function onFile(e: ChangeEvent<HTMLInputElement>) {
 const file = e.target.files?.[0];
 if (!file) return;
 setFileName(file.name);
 const reader = new FileReader();
 reader.onload = () => {
 setCsvText(String(reader.result ?? ""));
 setPreview(null);
 };
 reader.readAsText(file);
 }

 async function runDry() {
 setBusy(true);
 try {
 const res = await apiPost<ImportPreview>("/api/manage/import", {
 departmentId,
 entity,
 csv: csvText,
 dryRun: true,
 });
 setPreview(res);
 } catch (err) {
 toast({
 title: "Preview failed",
 description: errMsg(err),
 variant: "destructive",
 });
 } finally {
 setBusy(false);
 }
 }

 async function commit() {
 setCommitting(true);
 try {
 const res = await apiPost<ImportPreview>("/api/manage/import", {
 departmentId,
 entity,
 csv: csvText,
 dryRun: false,
 });
 toast({
 title: `Imported ${res.valid} ${entity === "teachers" ? "teacher(s)" : "student(s)"}`,
 description:
 res.errors.length > 0
 ? `${res.errors.length} row(s) were skipped — see the report.`
 : "Every row was created successfully.",
 });
 onClose();
 } catch (err) {
 toast({
 title: "Import failed",
 description: errMsg(err),
 variant: "destructive",
 });
 } finally {
 setCommitting(false);
 }
 }

 return (
 <Dialog open onOpenChange={(o) => !o && onClose()}>
 <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
 <DialogHeader>
 <DialogTitle>
 Import {entity === "teachers" ? "Teachers" : "Students"} via CSV
 </DialogTitle>
 <DialogDescription>
 Rows are validated first — nothing is written until you commit. Plan
 limits are enforced at commit time.
 </DialogDescription>
 </DialogHeader>
 <div className="grid grid-cols-1 gap-3">
 <div className="flex flex-wrap items-center gap-2">
 <Button
 size="sm"
 variant="outline"
 className="h-9"
 onClick={() =>
 downloadCsvText(`template-${entity}.csv`, IMPORT_TEMPLATES[entity])
 }
 >
 <Download className="mr-1 h-3.5 w-3.5" />
 Template
 </Button>
 <Label
 htmlFor="import-csv-file"
 className="flex h-9 flex-1 cursor-pointer items-center gap-2 rounded-md border border-input bg-transparent px-3 text-sm text-muted-foreground shadow-xs transition-colors hover:bg-accent/50"
 >
 <Upload className="h-3.5 w-3.5" />
 <span className="truncate">
 {fileName || "Choose a .csv file…"}
 </span>
 </Label>
 <Input
 id="import-csv-file"
 type="file"
 accept=".csv,text/csv"
 className="sr-only"
 onChange={onFile}
 />
 </div>
 <Textarea
 rows={5}
 value={csvText}
 onChange={(e) => {
 setCsvText(e.target.value);
 setPreview(null);
 }}
 placeholder="…or paste CSV rows here (first row = header)"
 className="font-mono text-xs"
 />
 {preview && (
 <div className="rounded-xl border p-3">
 <p className="text-sm font-semibold">
 {preview.valid} of {preview.totalRows} row(s) ready to import
 </p>
 {preview.errors.length > 0 && (
 <div className="mt-2 max-h-40 space-y-1 overflow-y-auto">
 {preview.errors.map((e, i) => (
 <p
 key={`${e.row}-${i}`}
 className="rounded bg-rose-50 px-2 py-1 text-[11px] text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
 >
 {e.row > 0 ? `Row ${e.row}` : "Existing record"}: {e.message}
 </p>
 ))}
 </div>
 )}
 </div>
 )}
 </div>
 <DialogFooter className="gap-2">
 <Button variant="outline" onClick={onClose} disabled={busy || committing}>
 Cancel
 </Button>
 <Button
 variant="outline"
 className="h-10"
 onClick={() => void runDry()}
 disabled={busy || committing || !csvText.trim()}
 >
 {busy && <Loader2 className="h-4 w-4 animate-spin" />}
 Preview
 </Button>
 <Button
 className={cn("h-10", GRADIENT_BTN)}
 onClick={() => void commit()}
 disabled={busy || committing || !preview || preview.valid === 0}
 >
 {committing && <Loader2 className="h-4 w-4 animate-spin" />}
 Import {preview ? `${preview.valid} row(s)` : ""}
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>
 );
}

/* ---------------- Batch semester promotion (D12) ---------------- */

function PromoteSemesterDialog({
 open,
 onOpenChange,
 students,
 programs,
 onDone,
}: {
 open: boolean;
 onOpenChange: (v: boolean) => void;
 students: StudentRow[];
 programs: ProgramDTO[];
 onDone: () => void;
}) {
 const [programId, setProgramId] = useState("all");
 const [fromSem, setFromSem] = useState("");
 const [toSem, setToSem] = useState("");
 const [busy, setBusy] = useState(false);

 useEffect(() => {
 if (open) {
 setProgramId("all");
 setFromSem("");
 setToSem("");
 }
 }, [open]);

 const targets = useMemo(() => {
 const from = Number(fromSem);
 if (!Number.isInteger(from) || from < 1) return [];
 return students.filter(
 (s) =>
 s.isActive &&
 s.semester === from &&
 (programId === "all" || s.programId === programId)
 );
 }, [students, fromSem, programId]);

 async function submit() {
 const to = Number(toSem);
 if (!Number.isInteger(to) || to < 1 || to > 12) {
 toast({
 title: "Target semester must be between 1 and 12",
 variant: "destructive",
 });
 return;
 }
 if (targets.length === 0) {
 toast({
 title: "No students match this scope",
 description: "Check the program and current semester selection.",
 variant: "destructive",
 });
 return;
 }
 setBusy(true);
 try {
 const res = await apiPost<{ moved?: number }>(
 "/api/teacher/students-move",
 { studentIds: targets.map((s) => s.id), toSemester: to }
 );
 toast({
 title: `${res.moved ?? targets.length} student(s) promoted`,
 description: `Semester ${fromSem} → ${toSem}.`,
 });
 onOpenChange(false);
 onDone();
 } catch (err) {
 toast({
 title: "Promotion failed",
 description: errMsg(err),
 variant: "destructive",
 });
 } finally {
 setBusy(false);
 }
 }

 return (
 <Dialog open={open} onOpenChange={onOpenChange}>
 <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
 <DialogHeader>
 <DialogTitle>Promote Semester</DialogTitle>
 <DialogDescription>
 Move every active student in a batch to the next semester at once.
 Program-length limits are enforced server-side.
 </DialogDescription>
 </DialogHeader>
 <div className="grid grid-cols-1 gap-3">
 <Field label="Program">
 <Select
 value={programId}
 onValueChange={setProgramId}
 >
 <SelectTrigger className="w-full">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="all">All programs</SelectItem>
 {programs.map((p) => (
 <SelectItem key={p.id} value={p.id}>
 {p.shortName} — {p.name}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </Field>
 <div className="grid grid-cols-2 gap-3">
 <Field label="Current semester" required>
 <Input
 type="number"
 min={1}
 max={12}
 value={fromSem}
 onChange={(e) => setFromSem(e.target.value)}
 placeholder="e.g. 1"
 />
 </Field>
 <Field label="Promote to semester" required>
 <Input
 type="number"
 min={1}
 max={12}
 value={toSem}
 onChange={(e) => setToSem(e.target.value)}
 placeholder="e.g. 2"
 />
 </Field>
 </div>
 <div className="rounded-xl border bg-muted/40 p-3 text-sm">
 {fromSem && Number(fromSem) >= 1 ? (
 <>
 <span className="font-bold">{targets.length}</span> active
 student(s) in semester {fromSem}
 {programId !== "all" && (
 <span className="text-muted-foreground">
 {" "}
 in{" "}
 {programs.find((p) => p.id === programId)?.shortName ?? "the selected program"}
 </span>
 )}{" "}
 will be moved to semester {toSem || "—"}.
 </>
 ) : (
 <span className="text-muted-foreground">
 Enter the current semester to preview the affected batch.
 </span>
 )}
 </div>
 </div>
 <DialogFooter className="gap-2">
 <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
 Cancel
 </Button>
 <Button
 className={cn("h-10", GRADIENT_BTN)}
 onClick={() => void submit()}
 disabled={busy || targets.length === 0 || !toSem}
 >
 {busy && <Loader2 className="h-4 w-4 animate-spin" />}
 Promote {targets.length > 0 ? `${targets.length} student(s)` : ""}
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>
 );
}

/* ---------------- Assignment edit (D13) ---------------- */

function AssignmentEditDialog({
 open,
 onOpenChange,
 assignment,
 onSubmit,
}: {
 open: boolean;
 onOpenChange: (v: boolean) => void;
 assignment: DeptAssignmentRow | null;
 onSubmit: (
 id: string,
 payload: Record<string, unknown>
 ) => Promise<boolean>;
}) {
 const [form, setForm] = useState({
 title: "",
 description: "",
 dueDate: "",
 maxMarks: "",
 });
 const [saving, setSaving] = useState(false);

 useEffect(() => {
 if (!open || !assignment) return;
 setForm({
 title: assignment.title,
 description: assignment.description ?? "",
 dueDate: assignment.dueDate ? assignment.dueDate.slice(0, 10) : "",
 maxMarks: assignment.maxMarks != null ? String(assignment.maxMarks) : "",
 });
 }, [open, assignment]);

 async function handleSave() {
 if (!assignment) return;
 if (!form.title.trim()) {
 toast({
 title: "Title is required",
 variant: "destructive",
 });
 return;
 }
 setSaving(true);
 const ok = await onSubmit(assignment.id, {
 title: form.title.trim(),
 description: form.description.trim(),
 dueDate: form.dueDate || null,
 maxMarks: form.maxMarks === "" ? null : Number(form.maxMarks),
 });
 setSaving(false);
 if (ok) onOpenChange(false);
 }

 return (
 <Dialog open={open} onOpenChange={onOpenChange}>
 <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
 <DialogHeader>
 <DialogTitle>Edit Assignment</DialogTitle>
 <DialogDescription>
 {assignment?.course?.code
 ? `${assignment.course.code} — ${assignment.teacher?.fullName ?? "Faculty"}`
 : "Department oversight edit"}{" "}
 · students are notified when details change.
 </DialogDescription>
 </DialogHeader>
 <div className="grid grid-cols-1 gap-3">
 <Field label="Title" required>
 <Input
 value={form.title}
 onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
 />
 </Field>
 <Field label="Description">
 <Textarea
 rows={4}
 value={form.description}
 onChange={(e) =>
 setForm((f) => ({ ...f, description: e.target.value }))
 }
 />
 </Field>
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
 <Field label="Due date">
 <Input
 type="date"
 value={form.dueDate}
 onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
 />
 </Field>
 <Field label="Max marks">
 <Input
 type="number"
 min={0}
 value={form.maxMarks}
 onChange={(e) => setForm((f) => ({ ...f, maxMarks: e.target.value }))}
 placeholder="e.g. 20"
 />
 </Field>
 </div>
 </div>
 <DialogFooter className="gap-2">
 <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
 Cancel
 </Button>
 <Button
 className={cn("h-10", GRADIENT_BTN)}
 onClick={() => void handleSave()}
 disabled={saving}
 >
 {saving && <Loader2 className="h-4 w-4 animate-spin" />}
 Save changes
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>
 );
}
