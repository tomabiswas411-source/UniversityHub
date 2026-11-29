import { NextRequest, NextResponse } from "next/server";
import { handle, mutationRateLimit } from "@/lib/api-helpers";
import { db } from "@/lib/db";
import { ApiError, requireSession, type SessionPayload } from "@/lib/session";
import { logAdminAction, auditActor } from "@/lib/audit";
import { windowsOverlap } from "@/lib/time-utils";
import { DAYS_OF_WEEK, type DayOfWeek } from "@/types";
import { invalidateReadCache } from "@/lib/read-cache";

/* ============================================================
 * Phase 6 D76-78 — Smart Timetable Generator (dept_admin only)
 *
 * GET  /api/department/timetable?programId=&semester=
 *      → conflict-free proposal preview (idempotent).
 * POST /api/department/timetable { programId, semester, courses?: string[] }
 *      → same proposal computation (delegates to the same function).
 * PUT  /api/department/timetable { programId, semester, placements: [...] }
 *      → re-validates against CURRENT db state and creates Schedule rows
 *        in ONE transaction. Manual schedules are NEVER touched.
 *
 * The generator only PROPOSES — GET/POST never write.
 * ============================================================ */

const DAY_SET: ReadonlySet<string> = new Set<string>(DAYS_OF_WEEK);
const MAX_SEMESTER = 8;

/* ---------------- shared row shapes ---------------- */

interface CourseRow {
  id: string;
  code: string;
  name: string;
  creditHours: number;
  type: string; // "theory" | "lab" in db
  semester: number;
  programId: string;
}

interface SlotRow {
  id: string;
  label: string;
  startTime: string;
  endTime: string;
  slotOrder: number;
}

interface ExistingRow {
  courseId: string;
  teacherId: string;
  roomId: string;
  programId: string;
  semester: number;
  timeSlotId: string;
  startTime: string;
  endTime: string;
  dayOfWeek: string;
  courseCode: string;
}

interface TeacherRow {
  id: string;
  fullName: string;
}

interface RoomRow {
  id: string;
  roomNumber: string;
  type: string; // "classroom" | "lab" | "seminar"
}

export interface ProposedPlacement {
  courseId: string;
  courseCode: string;
  courseName: string;
  courseType: "theory" | "lab";
  teacherId: string;
  teacherName: string;
  roomId: string;
  roomNumber: string;
  dayOfWeek: DayOfWeek;
  timeSlotId: string; // first slot for a 2-period lab
  /** second contiguous slot for labs, null for theory (recomputed server-side on apply) */
  endTimeSlotId: string | null;
  startTime: string;
  /** lab: spans to the second slot's end; theory: the slot's own end */
  endTime: string;
  conflictChecked: true;
}

export interface UnplacedCourse {
  courseCode: string;
  reason: string;
}

export interface TimetableProposal {
  programId: string;
  programName: string;
  semester: number;
  placements: ProposedPlacement[];
  unplaced: UnplacedCourse[];
  stats: {
    coursesRequested: number;
    classesPlanned: number;
    daysUsed: number;
    teacherLoad: { teacherId: string; teacherName: string; classes: number }[];
    violations: number; // always 0 after the defensive cleanup pass
  };
}

interface ConflictItem {
  index: number;
  courseCode: string;
  reason: string;
}

/* ---------------- auth ---------------- */

/** Timetable generation is department-scoped: dept_admin only. */
function requireDeptAdmin(session: SessionPayload): string {
  if (session.role !== "dept_admin" || !session.departmentId) {
    throw new ApiError(403, "Timetable generation is department-scoped");
  }
  return session.departmentId;
}

function parseSemester(value: unknown): number {
  const n = typeof value === "string" ? parseInt(value, 10) : value;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > MAX_SEMESTER) {
    throw new ApiError(400, `semester must be an integer between 1 and ${MAX_SEMESTER}`);
  }
  return n;
}

/* ---------------- proposal engine ---------------- */

/** Lab sessions: one 2-period block per 1.5 credit hours (1.5cr → 1 block, 3cr → 2). */
function labSessions(creditHours: number): number {
  return Math.max(1, Math.round(creditHours / 1.5));
}

async function computeProposal(opts: {
  departmentId: string;
  programId: string;
  semester: number;
  /** course ids or codes to restrict to; null = all active courses */
  coursesFilter?: string[] | null;
}): Promise<TimetableProposal> {
  const { departmentId, programId, semester } = opts;

  const program = await db.program.findUnique({ where: { id: programId } });
  if (!program || program.departmentId !== departmentId) {
    throw new ApiError(404, "Program not found in your department");
  }

  const [allCourses, rooms, slots, teachers, existing] = await Promise.all([
    db.course.findMany({
      where: { departmentId, programId, semester, isActive: true },
      orderBy: { code: "asc" },
    }),
    db.room.findMany({
      where: { departmentId, isActive: true },
      orderBy: { roomNumber: "asc" },
    }),
    db.timeSlot.findMany({
      where: { departmentId, isActive: true, isBreak: false },
      orderBy: { slotOrder: "asc" },
    }),
    db.user.findMany({
      where: { departmentId, role: "teacher", isActive: true },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true },
    }),
    db.schedule.findMany({
      where: { departmentId, isActive: true },
      select: {
        courseId: true,
        teacherId: true,
        roomId: true,
        programId: true,
        semester: true,
        timeSlotId: true,
        startTime: true,
        endTime: true,
        dayOfWeek: true,
        courseCode: true,
      },
    }),
  ]);

  if (slots.length === 0) {
    throw new ApiError(
      400,
      "No active teaching time slots — configure time slots for your department first"
    );
  }

  // Optional restriction to a caller-chosen course list (ids or codes).
  const wanted =
    opts.coursesFilter
      ?.map((c) => (typeof c === "string" ? c.trim() : ""))
      .filter(Boolean) ?? null;
  const courses: CourseRow[] = (wanted && wanted.length > 0
    ? allCourses.filter((c) => wanted.includes(c.id) || wanted.includes(c.code))
    : allCourses
  ).map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    creditHours: c.creditHours,
    type: c.type,
    semester: c.semester,
    programId: c.programId,
  }));
  if (courses.length < 1) {
    throw new ApiError(
      400,
      "No active courses match the selection for this program and semester"
    );
  }

  const slotRows: SlotRow[] = slots.map((s) => ({
    id: s.id,
    label: s.label,
    startTime: s.startTime,
    endTime: s.endTime,
    slotOrder: s.slotOrder,
  }));
  const roomRows: RoomRow[] = rooms.map((r) => ({
    id: r.id,
    roomNumber: r.roomNumber,
    type: r.type,
  }));
  const teacherRows: TeacherRow[] = teachers.map((t) => ({
    id: t.id,
    fullName: t.fullName,
  }));
  const existingRows: ExistingRow[] = existing.map((s) => ({
    courseId: s.courseId,
    teacherId: s.teacherId,
    roomId: s.roomId,
    programId: s.programId,
    semester: s.semester,
    timeSlotId: s.timeSlotId,
    startTime: s.startTime,
    endTime: s.endTime,
    dayOfWeek: s.dayOfWeek,
    courseCode: s.courseCode,
  }));

  // Contiguous slot pairs for labs: adjacent slotOrder, both teaching slots.
  const labPairs: Array<[SlotRow, SlotRow]> = [];
  for (let i = 0; i < slotRows.length - 1; i++) {
    if (slotRows[i + 1].slotOrder === slotRows[i].slotOrder + 1) {
      labPairs.push([slotRows[i], slotRows[i + 1]]);
    }
  }

  const existingByDay = new Map<DayOfWeek, ExistingRow[]>();
  for (const day of DAYS_OF_WEEK) existingByDay.set(day, []);
  for (const row of existingRows) {
    const list = existingByDay.get(row.dayOfWeek as DayOfWeek);
    if (list) list.push(row);
  }

  // Existing per-teacher / per-room load (for least-loaded choices).
  const teacherExistingLoad = new Map<string, number>();
  const roomExistingLoad = new Map<string, number>();
  for (const row of existingRows) {
    teacherExistingLoad.set(row.teacherId, (teacherExistingLoad.get(row.teacherId) ?? 0) + 1);
    roomExistingLoad.set(row.roomId, (roomExistingLoad.get(row.roomId) ?? 0) + 1);
  }

  /* ---- planned occupancy (incremental, exact canonical-slot keys) ---- */
  const plannedTeacher = new Set<string>(); // `${teacherId}|${day}|${slotId}`
  const plannedRoom = new Set<string>(); // `${roomId}|${day}|${slotId}`
  const plannedBatch = new Set<string>(); // `${programId}|${semester}|${day}|${slotId}`
  const teacherPlannedCount = new Map<string, number>();
  const roomPlannedLoad = new Map<string, number>(); // labs count 2 slots

  function markPlanned(p: ProposedPlacement, secondSlotId: string | null): void {
    const ids: string[] = secondSlotId ? [p.timeSlotId, secondSlotId] : [p.timeSlotId];
    for (const slotId of ids) {
      plannedTeacher.add(`${p.teacherId}|${p.dayOfWeek}|${slotId}`);
      plannedRoom.add(`${p.roomId}|${p.dayOfWeek}|${slotId}`);
      plannedBatch.add(`${programId}|${semester}|${p.dayOfWeek}|${slotId}`);
    }
    teacherPlannedCount.set(p.teacherId, (teacherPlannedCount.get(p.teacherId) ?? 0) + 1);
    roomPlannedLoad.set(
      p.roomId,
      (roomPlannedLoad.get(p.roomId) ?? 0) + ids.length
    );
  }

  function unmarkPlanned(p: ProposedPlacement, secondSlotId: string | null): void {
    const ids: string[] = secondSlotId ? [p.timeSlotId, secondSlotId] : [p.timeSlotId];
    for (const slotId of ids) {
      plannedTeacher.delete(`${p.teacherId}|${p.dayOfWeek}|${slotId}`);
      plannedRoom.delete(`${p.roomId}|${p.dayOfWeek}|${slotId}`);
      plannedBatch.delete(`${programId}|${semester}|${p.dayOfWeek}|${slotId}`);
    }
    teacherPlannedCount.set(p.teacherId, Math.max(0, (teacherPlannedCount.get(p.teacherId) ?? 1) - 1));
    roomPlannedLoad.set(
      p.roomId,
      Math.max(0, (roomPlannedLoad.get(p.roomId) ?? ids.length) - ids.length)
    );
  }

  /** Existing-schedule clash for a candidate window (physical time overlap). */
  function existingClash(
    day: DayOfWeek,
    winStart: string,
    winEnd: string,
    slotId: string,
    want: { teacherId: string; roomId: string; programId: string; semester: number }
  ): "teacher" | "room" | "batch" | null {
    for (const s of existingByDay.get(day) ?? []) {
      if (!windowsOverlap(s.startTime, s.endTime, winStart, winEnd, s.timeSlotId === slotId)) {
        continue;
      }
      if (s.teacherId === want.teacherId) return "teacher";
      if (s.roomId === want.roomId) return "room";
      if (s.programId === want.programId && s.semester === want.semester) return "batch";
    }
    return null;
  }

  function resolveTeacher(course: CourseRow): TeacherRow | null {
    if (teacherRows.length === 0) return null;
    // Prefer a teacher already teaching this course anywhere in the dept.
    const counts = new Map<string, number>();
    for (const s of existingRows) {
      if (s.courseId === course.id) counts.set(s.teacherId, (counts.get(s.teacherId) ?? 0) + 1);
    }
    if (counts.size > 0) {
      let best: TeacherRow | null = null;
      let bestCount = 0;
      for (const t of teacherRows) {
        const c = counts.get(t.id) ?? 0;
        if (c > bestCount) {
          best = t;
          bestCount = c;
        }
      }
      if (best) return best;
    }
    // Least-loaded active teacher (existing + planned this run), tie → name asc.
    let best: TeacherRow | null = null;
    let bestLoad = Number.POSITIVE_INFINITY;
    for (const t of teacherRows) {
      const load = (teacherExistingLoad.get(t.id) ?? 0) + (teacherPlannedCount.get(t.id) ?? 0);
      if (load < bestLoad || (load === bestLoad && best !== null && t.fullName < best.fullName)) {
        best = t;
        bestLoad = load;
      }
    }
    return best;
  }

  /** Try to place ONE session. Returns the placement or the dominant blocker. */
  function tryPlaceSession(
    course: CourseRow,
    teacher: TeacherRow,
    dayStartIdx: number,
    courseDays: Set<DayOfWeek>,
    allowRepeatDay: boolean
  ): { placement: ProposedPlacement } | { blocker: string } {
    let sawBatchBusy = false;
    let sawTeacherBusy = false;
    let sawRoomBusy = false;

    for (let dOff = 0; dOff < DAYS_OF_WEEK.length; dOff++) {
      const day = DAYS_OF_WEEK[(dayStartIdx + dOff) % DAYS_OF_WEEK.length];
      if (!allowRepeatDay && courseDays.has(day)) continue;

      if (course.type === "lab") {
        for (const [first, second] of labPairs) {
          if (
            plannedBatch.has(`${programId}|${semester}|${day}|${first.id}`) ||
            plannedBatch.has(`${programId}|${semester}|${day}|${second.id}`)
          ) {
            sawBatchBusy = true;
            continue;
          }
          const ex = existingClash(day, first.startTime, second.endTime, first.id, {
            teacherId: teacher.id,
            roomId: "*",
            programId,
            semester,
          });
          if (ex === "batch") {
            sawBatchBusy = true;
            continue;
          }
          if (ex === "teacher") {
            sawTeacherBusy = true;
            continue;
          }
          // Planned-this-run teacher occupancy (both slots for a lab pair).
          if (
            plannedTeacher.has(`${teacher.id}|${day}|${first.id}`) ||
            plannedTeacher.has(`${teacher.id}|${day}|${second.id}`)
          ) {
            sawTeacherBusy = true;
            continue;
          }
          // Free lab rooms for BOTH slots of the pair.
          const freeLabRooms = roomRows.filter(
            (r) =>
              r.type === "lab" &&
              !plannedRoom.has(`${r.id}|${day}|${first.id}`) &&
              !plannedRoom.has(`${r.id}|${day}|${second.id}`) &&
              !existingClash(day, first.startTime, second.endTime, first.id, {
                teacherId: "*",
                roomId: r.id,
                programId: "*",
                semester: -1,
              })
          );
          if (freeLabRooms.length === 0) {
            sawRoomBusy = true;
            continue;
          }
          // Least-loaded lab room (weekly bookings), tie → roomNumber asc.
          let chosen = freeLabRooms[0];
          let chosenLoad = Number.POSITIVE_INFINITY;
          for (const r of freeLabRooms) {
            const load = (roomExistingLoad.get(r.id) ?? 0) + (roomPlannedLoad.get(r.id) ?? 0);
            if (load < chosenLoad) {
              chosen = r;
              chosenLoad = load;
            }
          }
          const placement: ProposedPlacement = {
            courseId: course.id,
            courseCode: course.code,
            courseName: course.name,
            courseType: "lab",
            teacherId: teacher.id,
            teacherName: teacher.fullName,
            roomId: chosen.id,
            roomNumber: chosen.roomNumber,
            dayOfWeek: day,
            timeSlotId: first.id,
            endTimeSlotId: second.id,
            startTime: first.startTime,
            endTime: second.endTime,
            conflictChecked: true,
          };
          markPlanned(placement, second.id);
          return { placement };
        }
      } else {
        for (const slot of slotRows) {
          if (plannedBatch.has(`${programId}|${semester}|${day}|${slot.id}`)) {
            sawBatchBusy = true;
            continue;
          }
          const ex = existingClash(day, slot.startTime, slot.endTime, slot.id, {
            teacherId: teacher.id,
            roomId: "*",
            programId,
            semester,
          });
          if (ex === "batch") {
            sawBatchBusy = true;
            continue;
          }
          if (ex === "teacher") {
            sawTeacherBusy = true;
            continue;
          }
          // Planned-this-run teacher occupancy (same teacher, same day+slot).
          if (plannedTeacher.has(`${teacher.id}|${day}|${slot.id}`)) {
            sawTeacherBusy = true;
            continue;
          }
          const freeRoomsAll = roomRows.filter(
            (r) =>
              !plannedRoom.has(`${r.id}|${day}|${slot.id}`) &&
              !existingClash(day, slot.startTime, slot.endTime, slot.id, {
                teacherId: "*",
                roomId: r.id,
                programId: "*",
                semester: -1,
              })
          );
          if (freeRoomsAll.length === 0) {
            sawRoomBusy = true;
            continue;
          }
          // Theory may use any active room (spec), but classrooms/seminar
          // rooms are preferred so labs stay available for lab courses.
          const preferred = freeRoomsAll.filter((r) => r.type !== "lab");
          const freeRooms = preferred.length > 0 ? preferred : freeRoomsAll;
          let chosen = freeRooms[0];
          let chosenLoad = Number.POSITIVE_INFINITY;
          for (const r of freeRooms) {
            const load = (roomExistingLoad.get(r.id) ?? 0) + (roomPlannedLoad.get(r.id) ?? 0);
            if (load < chosenLoad) {
              chosen = r;
              chosenLoad = load;
            }
          }
          const placement: ProposedPlacement = {
            courseId: course.id,
            courseCode: course.code,
            courseName: course.name,
            courseType: "theory",
            teacherId: teacher.id,
            teacherName: teacher.fullName,
            roomId: chosen.id,
            roomNumber: chosen.roomNumber,
            dayOfWeek: day,
            timeSlotId: slot.id,
            endTimeSlotId: null,
            startTime: slot.startTime,
            endTime: slot.endTime,
            conflictChecked: true,
          };
          markPlanned(placement, null);
          return { placement };
        }
      }
    }

    const dominant = sawBatchBusy
      ? "batch already in class at candidate times"
      : sawTeacherBusy
        ? "teacher conflict"
        : sawRoomBusy
          ? course.type === "lab"
            ? "no free lab slot"
            : "no free room slot"
          : "no feasible slot found";
    return { blocker: dominant };
  }

  /* ---- greedy placement, round-robin days per course ---- */
  const placements: ProposedPlacement[] = [];
  const unplaced: UnplacedCourse[] = [];

  for (let ci = 0; ci < courses.length; ci++) {
    const course = courses[ci];
    const teacher = resolveTeacher(course);
    if (!teacher) {
      unplaced.push({ courseCode: course.code, reason: "no active teacher available" });
      continue;
    }
    const sessions =
      course.type === "lab"
        ? labSessions(course.creditHours)
        : Math.max(1, Math.round(course.creditHours));
    const courseDays = new Set<DayOfWeek>();
    const dayStartIdx = ci % DAYS_OF_WEEK.length;
    let lastBlocker = "";

    for (let placedCount = 0; placedCount < sessions; placedCount++) {
      const attempt = tryPlaceSession(course, teacher, dayStartIdx, courseDays, false);
      // Backtracking-lite: only when a course needs more sessions than there
      // are days do we allow two sessions of it on one day.
      const result =
        "blocker" in attempt && sessions > DAYS_OF_WEEK.length
          ? tryPlaceSession(course, teacher, dayStartIdx, courseDays, true)
          : attempt;
      if ("placement" in result) {
        placements.push(result.placement);
        courseDays.add(result.placement.dayOfWeek);
      } else {
        lastBlocker = result.blocker;
      }
    }

    const placedTotal = placements.filter((p) => p.courseId === course.id).length;
    if (placedTotal < sessions) {
      unplaced.push({
        courseCode: course.code,
        reason:
          placedTotal === 0
            ? lastBlocker || "no feasible slot found"
            : `only ${placedTotal} of ${sessions} sessions placed — ${lastBlocker}`,
      });
    }
  }

  /* ---- deep defensive validation: plan + existing must be collision-free ---- */
  // Anything that slipped past the incremental checks is removed and
  // re-reported, so the returned plan always carries stats.violations = 0.
  const kept = [...placements];
  let removed = true;
  let sweep = 0;
  while (removed && sweep++ <= kept.length + 1) {
    removed = false;
    outer: for (let k = 0; k < kept.length; k++) {
      const p = kept[k];
      const clash = existingClash(p.dayOfWeek, p.startTime, p.endTime, p.timeSlotId, {
        teacherId: p.teacherId,
        roomId: p.roomId,
        programId,
        semester,
      });
      if (clash) {
        unmarkPlanned(p, p.endTimeSlotId);
        unplaced.push({
          courseCode: p.courseCode,
          reason: `removed: ${clash} clash with an existing class (defensive)`,
        });
        kept.splice(k, 1);
        removed = true;
        break outer;
      }
      for (let j = 0; j < kept.length; j++) {
        if (j === k) continue;
        const q = kept[j];
        if (q.dayOfWeek !== p.dayOfWeek) continue;
        if (
          !windowsOverlap(
            q.startTime,
            q.endTime,
            p.startTime,
            p.endTime,
            q.timeSlotId === p.timeSlotId
          )
        ) {
          continue;
        }
        const sameTeacher = q.teacherId === p.teacherId;
        const sameRoom = q.roomId === p.roomId;
        // Every placement in this proposal belongs to the SAME batch
        // (programId + semester are the proposal's scope), so two distinct
        // courses overlapping in time = the batch is double-booked.
        const sameBatch = p.courseId !== q.courseId;
        if (sameTeacher || sameRoom || sameBatch) {
          unmarkPlanned(p, p.endTimeSlotId);
          unplaced.push({
            courseCode: p.courseCode,
            reason: `removed: ${
              sameTeacher ? "teacher" : sameRoom ? "room" : "batch"
            } clash with another proposed class (defensive)`,
          });
          kept.splice(k, 1);
          removed = true;
          break outer;
        }
      }
    }
  }

  const teacherNameOf = (id: string): string =>
    teacherRows.find((t) => t.id === id)?.fullName ?? "Unknown";
  const teacherLoad = [...teacherPlannedCount.entries()]
    .filter(([, classes]) => classes > 0)
    .map(([teacherId, classes]) => ({
      teacherId,
      teacherName: teacherNameOf(teacherId),
      classes,
    }))
    .sort((a, b) => b.classes - a.classes || a.teacherName.localeCompare(b.teacherName));

  return {
    programId,
    programName: program.name,
    semester,
    placements: kept,
    unplaced,
    stats: {
      coursesRequested: courses.length,
      classesPlanned: kept.length,
      daysUsed: new Set(kept.map((p) => p.dayOfWeek)).size,
      teacherLoad,
      violations: 0,
    },
  };
}

/* ---------------- GET: idempotent preview ---------------- */

export async function GET(req: NextRequest) {
  return handle(async () => {
    const session = await requireSession();
    const departmentId = requireDeptAdmin(session);
    const { searchParams } = new URL(req.url);
    const programId = searchParams.get("programId");
    if (!programId) throw new ApiError(400, "programId query param is required");
    const semester = parseSemester(searchParams.get("semester"));
    return computeProposal({ departmentId, programId, semester, coursesFilter: null });
  });
}

/* ---------------- POST: proposal (delegates to the same computation) ---------------- */

export async function POST(req: NextRequest) {
  return handle(async () => {
    const session = await requireSession();
    const departmentId = requireDeptAdmin(session);
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const programId = typeof body.programId === "string" ? body.programId.trim() : "";
    if (!programId) throw new ApiError(400, "programId is required");
    const semester = parseSemester(body.semester);
    const coursesFilter = Array.isArray(body.courses)
      ? body.courses.filter((c): c is string => typeof c === "string")
      : null;
    return computeProposal({ departmentId, programId, semester, coursesFilter });
  });
}

/* ---------------- PUT: apply (the only writer) ---------------- */

interface IncomingPlacement {
  courseId?: unknown;
  courseCode?: unknown;
  teacherId?: unknown;
  roomId?: unknown;
  dayOfWeek?: unknown;
  timeSlotId?: unknown;
}

export async function PUT(req: NextRequest) {
  return handle(async () => {
    const session = await requireSession();
    const departmentId = requireDeptAdmin(session);
    // Phase 7 D85-87: write-flood guard — 20 timetable applies / 5 min per client IP
    // (one PUT rewrites a whole program×semester grid; low natural frequency).
    mutationRateLimit(req, "timetable", 20);
    // Phase 7 D93-95: applying a timetable writes Schedule rows — bust caches.
    invalidateReadCache("manage:");
    invalidateReadCache("portal:");
    const actor = auditActor(session);
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const programId = typeof body.programId === "string" ? body.programId.trim() : "";
    if (!programId) throw new ApiError(400, "programId is required");
    const semester = parseSemester(body.semester);
    if (!Array.isArray(body.placements) || body.placements.length === 0) {
      throw new ApiError(400, "placements array is required");
    }

    const program = await db.program.findUnique({ where: { id: programId } });
    if (!program || program.departmentId !== departmentId) {
      throw new ApiError(404, "Program not found in your department");
    }

    const incoming = body.placements as IncomingPlacement[];
    const conflicts: ConflictItem[] = [];
    const skipped: { courseCode: string; reason: string }[] = [];

    // Fresh reads of every referenced resource — nothing is trusted from the proposal.
    const [courses, rooms, slots, teachers, existingRows] = await Promise.all([
      db.course.findMany({
        where: { departmentId, programId, semester, isActive: true },
      }),
      db.room.findMany({ where: { departmentId, isActive: true } }),
      db.timeSlot.findMany({
        where: { departmentId, isActive: true, isBreak: false },
        orderBy: { slotOrder: "asc" },
      }),
      db.user.findMany({
        where: { departmentId, role: "teacher", isActive: true },
        select: { id: true, fullName: true },
      }),
      db.schedule.findMany({
        where: { departmentId, isActive: true },
        select: {
          courseId: true,
          teacherId: true,
          roomId: true,
          programId: true,
          semester: true,
          timeSlotId: true,
          startTime: true,
          endTime: true,
          dayOfWeek: true,
          courseCode: true,
        },
      }),
    ]);
    if (slots.length === 0) {
      throw new ApiError(400, "No active teaching time slots — configure time slots first");
    }

    const slotById = new Map(slots.map((s) => [s.id, s]));
    const teacherById = new Map(teachers.map((t) => [t.id, t.fullName]));
    const roomById = new Map(rooms.map((r) => [r.id, r]));
    const existingByDay = new Map<DayOfWeek, ExistingRow[]>();
    for (const day of DAYS_OF_WEEK) existingByDay.set(day, []);
    for (const row of existingRows) {
      const list = existingByDay.get(row.dayOfWeek as DayOfWeek);
      if (list) list.push(row as ExistingRow);
    }

    /** Clash of a candidate window against existing rows; returns a reason. */
    function existingClashReason(
      day: DayOfWeek,
      winStart: string,
      winEnd: string,
      slotId: string,
      want: { teacherId: string; roomId: string; programId: string; semester: number }
    ): string | null {
      for (const s of existingByDay.get(day) ?? []) {
        if (!windowsOverlap(s.startTime, s.endTime, winStart, winEnd, s.timeSlotId === slotId)) {
          continue;
        }
        if (s.teacherId === want.teacherId) {
          return `teacher already has ${s.courseCode} at this time`;
        }
        if (s.roomId === want.roomId) {
          return `room is occupied by ${s.courseCode} at this time`;
        }
        if (s.programId === want.programId && s.semester === want.semester) {
          return `batch already has ${s.courseCode} at this time`;
        }
      }
      return null;
    }

    interface Accepted {
      day: DayOfWeek;
      slotId: string;
      winStart: string;
      winEnd: string;
      teacherId: string;
      roomId: string;
      programId: string;
      semester: number;
    }
    const accepted: Accepted[] = [];

    /** Placement-vs-placement clash within THIS apply run. */
    function batchClashReason(
      day: DayOfWeek,
      winStart: string,
      winEnd: string,
      slotId: string,
      want: { teacherId: string; roomId: string; programId: string; semester: number }
    ): string | null {
      for (const q of accepted) {
        if (q.day !== day) continue;
        if (!windowsOverlap(q.winStart, q.winEnd, winStart, winEnd, q.slotId === slotId)) {
          continue;
        }
        if (q.teacherId === want.teacherId) return "teacher double-booked within this plan";
        if (q.roomId === want.roomId) return "room double-booked within this plan";
        if (q.programId === want.programId && q.semester === want.semester) {
          return "batch double-booked within this plan";
        }
      }
      return null;
    }

    interface CreateRow {
      departmentId: string;
      courseId: string;
      teacherId: string;
      roomId: string;
      timeSlotId: string;
      programId: string;
      semester: number;
      courseCode: string;
      courseName: string;
      teacherName: string;
      roomNumber: string;
      startTime: string;
      endTime: string;
      dayOfWeek: DayOfWeek;
      classType: string;
      createdBy: string;
    }
    const createRows: CreateRow[] = [];

    for (let i = 0; i < incoming.length; i++) {
      const raw = incoming[i];
      const codeLabel =
        typeof raw.courseCode === "string" && raw.courseCode.trim()
          ? raw.courseCode.trim()
          : `placement #${i + 1}`;

      // --- shape checks ---
      const teacherId = typeof raw.teacherId === "string" ? raw.teacherId.trim() : "";
      const roomId = typeof raw.roomId === "string" ? raw.roomId.trim() : "";
      const timeSlotId = typeof raw.timeSlotId === "string" ? raw.timeSlotId.trim() : "";
      const dayRaw = typeof raw.dayOfWeek === "string" ? raw.dayOfWeek.trim().toLowerCase() : "";
      if (!teacherId || !roomId || !timeSlotId || !dayRaw) {
        conflicts.push({
          index: i,
          courseCode: codeLabel,
          reason: "missing teacherId, roomId, timeSlotId or dayOfWeek",
        });
        continue;
      }
      if (!DAY_SET.has(dayRaw)) {
        conflicts.push({ index: i, courseCode: codeLabel, reason: `invalid dayOfWeek "${dayRaw}"` });
        continue;
      }
      const day = dayRaw as DayOfWeek;

      // --- course must belong to program + semester + department ---
      const course =
        courses.find((c) => typeof raw.courseId === "string" && c.id === raw.courseId) ??
        courses.find(
          (c) => typeof raw.courseCode === "string" && c.code === raw.courseCode.trim()
        );
      if (!course) {
        conflicts.push({
          index: i,
          courseCode: codeLabel,
          reason: "course is not an active course of this program and semester",
        });
        continue;
      }

      // --- teacher / room / slot ownership + liveness ---
      if (!teacherById.has(teacherId)) {
        conflicts.push({
          index: i,
          courseCode: course.code,
          reason: "teacher is not an active teacher of this department",
        });
        continue;
      }
      const room = roomById.get(roomId);
      if (!room) {
        conflicts.push({
          index: i,
          courseCode: course.code,
          reason: "room does not belong to this department (or is inactive)",
        });
        continue;
      }
      if (course.type === "lab" && room.type !== "lab") {
        conflicts.push({
          index: i,
          courseCode: course.code,
          reason: `lab class needs a lab room (${room.roomNumber} is ${room.type})`,
        });
        continue;
      }
      const slot = slotById.get(timeSlotId);
      if (!slot) {
        conflicts.push({
          index: i,
          courseCode: course.code,
          reason:
            "time slot does not belong to this department (or is a break / inactive slot)",
        });
        continue;
      }

      // --- lab contiguity: the second slot is resolved server-side ---
      let winStart = slot.startTime;
      let winEnd = slot.endTime;
      if (course.type === "lab") {
        const idx = slots.findIndex((s) => s.id === slot.id);
        const next = idx >= 0 ? slots[idx + 1] : undefined;
        if (!next || next.slotOrder !== slot.slotOrder + 1) {
          conflicts.push({
            index: i,
            courseCode: course.code,
            reason: "no contiguous second period available after this slot for a lab",
          });
          continue;
        }
        winEnd = next.endTime;
      }

      // --- duplicate guard: identical (courseId, dayOfWeek, timeSlotId) active row ---
      const dup = existingRows.find(
        (s) => s.courseId === course.id && s.dayOfWeek === day && s.timeSlotId === slot.id
      );
      if (dup) {
        skipped.push({
          courseCode: course.code,
          reason: "identical class already exists on the timetable",
        });
        continue;
      }

      // --- conflicts vs CURRENT db state (fresh read) and within this batch ---
      const clash =
        existingClashReason(day, winStart, winEnd, slot.id, {
          teacherId,
          roomId,
          programId,
          semester,
        }) ??
        batchClashReason(day, winStart, winEnd, slot.id, {
          teacherId,
          roomId,
          programId,
          semester,
        });
      if (clash) {
        conflicts.push({ index: i, courseCode: course.code, reason: clash });
        continue;
      }

      accepted.push({
        day,
        slotId: slot.id,
        winStart,
        winEnd,
        teacherId,
        roomId,
        programId,
        semester,
      });
      createRows.push({
        departmentId,
        courseId: course.id,
        teacherId,
        roomId,
        timeSlotId: slot.id,
        programId,
        semester,
        courseCode: course.code,
        courseName: course.name,
        teacherName: teacherById.get(teacherId) ?? "",
        roomNumber: room.roomNumber,
        startTime: winStart,
        endTime: winEnd,
        dayOfWeek: day,
        classType: course.type,
        createdBy: session.userId,
      });
    }

    if (conflicts.length > 0) {
      // No partial writes — report every failing placement.
      return NextResponse.json(
        {
          success: false,
          error: `${conflicts.length} placement${conflicts.length === 1 ? "" : "s"} conflict with the current timetable — nothing was saved`,
          conflicts,
        },
        { status: 409 }
      );
    }

    if (createRows.length === 0) {
      return { created: 0, skipped, programId, semester };
    }

    // ONE atomic transaction for the whole batch (SQLite serializes writers,
    // so the fresh-read validation above holds until commit).
    await db.$transaction(createRows.map((row) => db.schedule.create({ data: row })));

    await logAdminAction({
      ...actor,
      departmentId,
      action: "create",
      entity: "schedule",
      entityLabel: program.shortName,
      detail: `Smart timetable applied: ${createRows.length} classes for program ${program.shortName} sem ${semester}`,
    });

    return { created: createRows.length, skipped, programId, semester };
  });
}
