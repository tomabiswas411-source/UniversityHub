/**
 * UniversityHub — Demo-tenant seed (Phase 7, D90-95)
 *
 * Seeds a small, self-contained "demo" tenant directly into the LIVE app
 * database (Turso when TURSO_* are set — the running app reads the same DB,
 * so the tenant is immediately visible for beta onboarding).
 *
 * IDEMPOTENT: if a University with slug "demo" already exists the script
 * prints "exists — skipping" and exits. Pass --reset to delete the demo
 * tenant first (FK-safe, university-scoped deletes ONLY — no other tenant
 * data is ever touched) and re-seed.
 *
 * Contents: University "Demo University" (cheapest active plan or a created
 * "Demo Free" plan), department CSE, 1 dept_admin + 2 teachers + 12
 * students, program BSc (8 semesters), 4 courses, 2 rooms, 6 time slots
 * (one break), ~10 conflict-free schedules, 3 notices, attendance rows for
 * the last 5 weekdays (present/absent mix) tied to real schedules,
 * SiteSettings + an AuditLog "import" row, and a summary table.
 *
 * Usage:  bun scripts/seed-demo-tenant.ts [--reset]
 */
import { PrismaClient } from "@prisma/client";
import { PrismaLibSQL } from "@prisma/adapter-libsql";
import bcrypt from "bcryptjs";

/* ---------- DB client (same logic as scripts/seed.ts / src/lib/db.ts) ---------- */
const tursoUrl = process.env.TURSO_DATABASE_URL;
const tursoToken = process.env.TURSO_AUTH_TOKEN;
const db = tursoUrl && tursoToken
  ? new PrismaClient({ adapter: new PrismaLibSQL({ url: tursoUrl, authToken: tursoToken }) })
  : (() => {
      console.warn("[seed-demo] TURSO env vars not set — seeding the LOCAL SQLite file instead.");
      return new PrismaClient();
    })();

const SLUG = "demo";
const PW = await bcrypt.hash("Demo@2025", 10);
const DAYS = ["saturday", "sunday", "monday", "tuesday", "wednesday", "thursday"];
const WEEKDAY_NAMES = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/* ---------- helpers ---------- */

/** Dhaka (UTC+6) calendar helpers — attendance dates are Dhaka-local. */
function dhakaDateNDaysAgo(days: number): { date: string; dayName: string } {
  const shifted = new Date(Date.now() + 6 * 60 * 60 * 1000 - days * 24 * 60 * 60 * 1000);
  const date = shifted.toISOString().slice(0, 10); // YYYY-MM-DD of the Dhaka calendar day
  const dayName = WEEKDAY_NAMES[shifted.getUTCDay()];
  return { date, dayName };
}

/** Last N "weekdays" per this app's calendar (Mon-Thu + Sat, Fri is the weekend). */
function lastWeekdays(n: number): { date: string; dayName: string }[] {
  const out: { date: string; dayName: string }[] = [];
  for (let back = 0; back < 21 && out.length < n; back++) {
    const d = dhakaDateNDaysAgo(back);
    if (d.dayName !== "friday") out.push(d);
  }
  return out;
}

/** FK-safe, university-scoped cascade delete (demo tenant ONLY). */
async function deleteDemoTenant(universityId: string) {
  const depts = await db.department.findMany({ where: { universityId }, select: { id: true } });
  const deptIds = depts.map((d) => d.id);

  await db.notification.deleteMany({ where: { user: { universityId } } });
  await db.attendanceSession.deleteMany({ where: { departmentId: { in: deptIds } } });
  await db.attendance.deleteMany({ where: { departmentId: { in: deptIds } } });
  await db.assignmentSubmission.deleteMany({ where: { assignment: { departmentId: { in: deptIds } } } });
  await db.assignment.deleteMany({ where: { departmentId: { in: deptIds } } });
  await db.examMark.deleteMany({ where: { exam: { departmentId: { in: deptIds } } } });
  await db.exam.deleteMany({ where: { departmentId: { in: deptIds } } });
  await db.result.deleteMany({ where: { departmentId: { in: deptIds } } });
  await db.scheduleChange.deleteMany({ where: { departmentId: { in: deptIds } } });
  await db.schedule.deleteMany({ where: { departmentId: { in: deptIds } } });
  await db.notice.deleteMany({ where: { departmentId: { in: deptIds } } });
  await db.academicCalendar.deleteMany({ where: { universityId } });
  await db.invoice.deleteMany({ where: { universityId } });
  await db.siteSettings.deleteMany({ where: { universityId } });
  await db.course.deleteMany({ where: { departmentId: { in: deptIds } } });
  await db.room.deleteMany({ where: { departmentId: { in: deptIds } } });
  await db.timeSlot.deleteMany({ where: { departmentId: { in: deptIds } } });
  await db.program.deleteMany({ where: { departmentId: { in: deptIds } } });
  await db.auditLog.deleteMany({ where: { universityId } });
  await db.user.deleteMany({ where: { universityId } });
  await db.department.deleteMany({ where: { universityId } });
  await db.university.deleteMany({ where: { id: universityId } });
}

async function main() {
  const reset = process.argv.includes("--reset");
  console.log(`[seed-demo] Target DB: ${tursoUrl ? "Turso (live app DB)" : "local SQLite file"}`);
  console.log(`[seed-demo] Looking for university slug "${SLUG}" ...`);

  const existing = await db.university.findUnique({ where: { slug: SLUG } });
  if (existing) {
    if (!reset) {
      console.log(`[seed-demo] exists — skipping (university ${existing.id} "${existing.name}").`);
      console.log("[seed-demo] Hint: re-run with --reset to delete the demo tenant and re-seed.");
      return;
    }
    console.log(`[seed-demo] --reset given — deleting demo tenant ${existing.id} ...`);
    await deleteDemoTenant(existing.id);
    console.log("[seed-demo] Demo tenant deleted.");
  }

  /* ---------- Plan: cheapest active, else create "Demo Free" ---------- */
  let plan = await db.plan.findFirst({
    where: { isActive: true },
    orderBy: { priceMonthly: "asc" },
  });
  if (!plan) {
    plan = await db.plan.create({
      data: {
        name: "Demo Free",
        slug: "demo-free",
        tagline: "Free plan for the demo tenant",
        priceMonthly: 0,
        priceYearly: 0,
        maxDepartments: 2,
        maxStudents: 8,
        maxTeachers: 50,
        sortOrder: 0,
        features: JSON.stringify(["Demo tenant onboarding plan", "Up to 2 departments", "Class routines & notices"]),
      },
    });
    console.log(`[seed-demo] Created fallback plan "${plan.name}" (caps 2/8/50)`);
  } else {
    console.log(`[seed-demo] Using cheapest active plan "${plan.name}" (৳${plan.priceMonthly}/mo)`);
  }

  /* ---------- University ---------- */
  const uni = await db.university.create({
    data: {
      name: "Demo University",
      slug: SLUG,
      shortName: "DEMO",
      address: "Demo Campus Road, Dhaka, Bangladesh",
      contactEmail: "info@demo.edu",
      contactPhone: "+8801700000000",
      websiteURL: "https://demo.edu",
      aboutText:
        "Demo University is a sample tenant shipped with UniversityHub for beta onboarding — explore routines, notices, attendance and more with the demo accounts.",
      planId: plan.id,
      isActive: true,
    },
  });
  console.log(`[seed-demo] University created (${uni.id})`);

  /* ---------- Department / Program ---------- */
  const dept = await db.department.create({
    data: {
      universityId: uni.id,
      name: "Computer Science",
      shortName: "CSE",
      code: "CSE",
      building: "Demo Science Building",
      contactEmail: "cse@demo.edu",
      description: "Sample Computer Science department for the Demo University tenant.",
    },
  });

  const program = await db.program.create({
    data: {
      departmentId: dept.id,
      name: "Bachelor of Science (Demo)",
      shortName: "BSc",
      semesterCount: 8,
    },
  });
  console.log('[seed-demo] Department "Computer Science" (CSE) + program "BSc" (8 semesters) created');

  /* ---------- Users ---------- */
  const head = await db.user.create({
    data: {
      universityId: uni.id,
      departmentId: dept.id,
      role: "dept_admin",
      fullName: "Prof. Dr. Demo Head",
      email: "head.demo@demo.edu",
      password: PW,
      designation: "Department Head & Professor",
      officeRoom: "DEMO-101",
    },
  });

  const teacher1 = await db.user.create({
    data: {
      universityId: uni.id,
      departmentId: dept.id,
      role: "teacher",
      fullName: "Demo Teacher One",
      email: "teacher1.demo@demo.edu",
      password: PW,
      designation: "Assistant Professor",
      officeRoom: "DEMO-201",
    },
  });
  const teacher2 = await db.user.create({
    data: {
      universityId: uni.id,
      departmentId: dept.id,
      role: "teacher",
      fullName: "Demo Teacher Two",
      email: "teacher2.demo@demo.edu",
      password: PW,
      designation: "Lecturer",
      officeRoom: "DEMO-202",
    },
  });

  const students: { id: string; idx: number }[] = [];
  for (let i = 1; i <= 12; i++) {
    const idNum = `demo${String(i).padStart(3, "0")}`; // demo001..demo012
    const s = await db.user.create({
      data: {
        universityId: uni.id,
        departmentId: dept.id,
        role: "student",
        fullName: `Demo Student ${i}`,
        studentIdNumber: idNum,
        rollNumber: idNum, // roll = same per spec
        programId: program.id,
        semester: 1,
        section: "A",
        designation: "Student",
      },
    });
    students.push({ id: s.id, idx: i });
  }
  console.log("[seed-demo] Users created: 1 dept_admin, 2 teachers, 12 students");

  /* ---------- Courses ---------- */
  const courseDefs = [
    { code: "DEM-101", name: "Introduction to Programming", creditHours: 3, type: "theory", semester: 1 },
    { code: "DEM-102", name: "Data Structures", creditHours: 3, type: "theory", semester: 1 },
    { code: "DEM-103", name: "Programming Lab", creditHours: 1.5, type: "lab", semester: 1 },
    { code: "DEM-104", name: "Discrete Mathematics", creditHours: 3, type: "theory", semester: 2 },
  ];
  const courses = await Promise.all(
    courseDefs.map((c) =>
      db.course.create({ data: { ...c, departmentId: dept.id, programId: program.id } })
    )
  );
  const courseByCode = new Map(courses.map((c) => [c.code, c]));

  /* ---------- Rooms & TimeSlots ---------- */
  const roomClass = await db.room.create({
    data: { departmentId: dept.id, roomNumber: "D-101", type: "classroom", capacity: 40, building: "Demo Science Building" },
  });
  const roomLab = await db.room.create({
    data: { departmentId: dept.id, roomNumber: "D-Lab-1", type: "lab", capacity: 30, building: "Demo Science Building" },
  });

  // 6 slots spanning 08:00-13:50 — "5th Period" (12:00-12:50) is the break.
  const slotDefs = [
    { label: "1st Period", startTime: "08:00", endTime: "08:50", slotOrder: 1, isBreak: false },
    { label: "2nd Period", startTime: "09:00", endTime: "09:50", slotOrder: 2, isBreak: false },
    { label: "3rd Period", startTime: "10:00", endTime: "10:50", slotOrder: 3, isBreak: false },
    { label: "4th Period", startTime: "11:00", endTime: "11:50", slotOrder: 4, isBreak: false },
    { label: "5th Period", startTime: "12:00", endTime: "12:50", slotOrder: 5, isBreak: true },
    { label: "6th Period", startTime: "13:00", endTime: "13:50", slotOrder: 6, isBreak: false },
  ];
  const slots = await Promise.all(
    slotDefs.map((s) => db.timeSlot.create({ data: { ...s, departmentId: dept.id } }))
  );
  const teaching = slots
    .filter((s) => !s.isBreak)
    .sort((a, b) => a.slotOrder - b.slotOrder);
  console.log(`[seed-demo] 4 courses, 2 rooms, 6 time slots created (${teaching.length} teaching slots)`);

  /* ---------- Schedules (~10, conflict-free with overlap checks) ---------- */
  const busyTeacher = new Set<string>(); // teacherId|day|slotId
  const busyRoom = new Set<string>(); // roomId|day|slotId
  const busyBatch = new Set<string>(); // programId|sem|day|slotId
  const existingSchedules = await db.schedule.findMany({
    where: { departmentId: dept.id, isActive: true },
    select: { teacherId: true, roomId: true, programId: true, semester: true, timeSlotId: true, dayOfWeek: true },
  });
  for (const s of existingSchedules) {
    busyTeacher.add(`${s.teacherId}|${s.dayOfWeek}|${s.timeSlotId}`);
    busyRoom.add(`${s.roomId}|${s.dayOfWeek}|${s.timeSlotId}`);
    busyBatch.add(`${s.programId}|${s.semester}|${s.dayOfWeek}|${s.timeSlotId}`);
  }

  interface Placement {
    day: string;
    slotIdx: number;
    courseCode: string;
    semester: number;
    teacher: { id: string; fullName: string };
    room: { id: string; roomNumber: string };
  }
  const placements: Placement[] = [
    { day: "saturday", slotIdx: 0, courseCode: "DEM-101", semester: 1, teacher: teacher1, room: roomClass },
    { day: "saturday", slotIdx: 2, courseCode: "DEM-102", semester: 1, teacher: teacher2, room: roomClass },
    { day: "sunday", slotIdx: 1, courseCode: "DEM-103", semester: 1, teacher: teacher1, room: roomLab },
    { day: "sunday", slotIdx: 3, courseCode: "DEM-101", semester: 1, teacher: teacher2, room: roomClass },
    { day: "monday", slotIdx: 0, courseCode: "DEM-102", semester: 1, teacher: teacher1, room: roomClass },
    { day: "monday", slotIdx: 2, courseCode: "DEM-103", semester: 1, teacher: teacher2, room: roomLab },
    { day: "tuesday", slotIdx: 1, courseCode: "DEM-101", semester: 1, teacher: teacher1, room: roomClass },
    { day: "wednesday", slotIdx: 2, courseCode: "DEM-102", semester: 1, teacher: teacher2, room: roomClass },
    { day: "tuesday", slotIdx: 3, courseCode: "DEM-104", semester: 2, teacher: teacher2, room: roomClass },
    { day: "wednesday", slotIdx: 0, courseCode: "DEM-104", semester: 2, teacher: teacher1, room: roomClass },
  ];

  let placed = 0;
  let skipped = 0;
  for (const p of placements) {
    const slot = teaching[p.slotIdx];
    const course = courseByCode.get(p.courseCode);
    if (!slot || !course) {
      skipped++;
      continue;
    }
    const tKey = `${p.teacher.id}|${p.day}|${slot.id}`;
    const rKey = `${p.room.id}|${p.day}|${slot.id}`;
    const bKey = `${program.id}|${p.semester}|${p.day}|${slot.id}`;
    // Overlap check BEFORE create — teacher, room and batch must all be free.
    if (busyTeacher.has(tKey) || busyRoom.has(rKey) || busyBatch.has(bKey)) {
      console.warn(`[seed-demo] overlap detected for ${p.courseCode} ${p.day} ${slot.label} — skipped`);
      skipped++;
      continue;
    }
    busyTeacher.add(tKey);
    busyRoom.add(rKey);
    busyBatch.add(bKey);
    await db.schedule.create({
      data: {
        departmentId: dept.id,
        courseId: course.id,
        teacherId: p.teacher.id,
        roomId: p.room.id,
        timeSlotId: slot.id,
        programId: program.id,
        semester: p.semester,
        courseCode: course.code,
        courseName: course.name,
        teacherName: p.teacher.fullName,
        roomNumber: p.room.roomNumber,
        startTime: slot.startTime,
        endTime: slot.endTime,
        dayOfWeek: p.day,
        classType: course.type === "lab" ? "lab" : "theory",
        createdBy: head.id,
      },
    });
    placed++;
  }
  console.log(`[seed-demo] ${placed} schedules created conflict-free (${skipped} skipped)`);

  /* ---------- Notices ---------- */
  const notices = [
    {
      title: "Welcome to Demo University",
      content:
        "This tenant is a live demo of UniversityHub. Log in as a teacher or student to explore routines, notices, attendance, assignments and results. Start with the department notice board.",
      category: "general",
      audience: "all",
      isPinned: true,
    },
    {
      title: "DEM-101 Class Test Schedule",
      content:
        "The first class test for Introduction to Programming (DEM-101) will be held next week during the 3rd period. Bring your own calculator and university ID card.",
      category: "exam",
      audience: "students",
    },
    {
      title: "Programming Lab Sessions Start This Week",
      content:
        "All Programming Lab (DEM-103) sessions are held in D-Lab-1. Students must submit the previous lab report before entering the lab.",
      category: "academic",
      audience: "students",
    },
  ];
  for (const n of notices) {
    await db.notice.create({
      data: {
        departmentId: dept.id,
        title: n.title,
        content: n.content,
        category: n.category,
        audience: n.audience,
        isPinned: n.isPinned ?? false,
        postedBy: head.id,
        postedByName: head.fullName,
      },
    });
  }
  console.log("[seed-demo] 3 notices created");

  /* ---------- Attendance: last 5 weekdays tied to real schedules ---------- */
  const demoSchedules = await db.schedule.findMany({
    where: { departmentId: dept.id, isActive: true },
  });
  let attendanceRows = 0;
  for (const d of lastWeekdays(5)) {
    const daySchedules = demoSchedules.filter((s) => s.dayOfWeek === d.dayName);
    for (const sch of daySchedules) {
      for (const st of students) {
        // Present/absent mix: every 4th student absent, every 6th late.
        const status = st.idx % 5 === 4 ? "absent" : st.idx % 7 === 6 ? "late" : "present";
        await db.attendance.upsert({
          where: {
            scheduleId_studentId_date: { scheduleId: sch.id, studentId: st.id, date: d.date },
          },
          update: {},
          create: {
            departmentId: sch.departmentId,
            scheduleId: sch.id,
            courseId: sch.courseId,
            studentId: st.id,
            date: d.date,
            status,
            markedBy: sch.teacherId,
            markedByName: sch.teacherName,
            courseCode: sch.courseCode,
          },
        });
        attendanceRows++;
      }
    }
  }
  console.log(`[seed-demo] ${attendanceRows} attendance rows for the last 5 weekdays (${lastWeekdays(5).map((d) => d.date).join(", ")})`);

  /* ---------- SiteSettings + AuditLog ---------- */
  await db.siteSettings.create({
    data: {
      universityId: uni.id,
      siteName: "Demo University",
      heroText: "A live demo tenant of UniversityHub — every department, one platform.",
      academicSession: "Academic Session 2025 (Demo)",
      contactEmail: "info@demo.edu",
      contactPhone: "+8801700000000",
      address: "Demo Campus Road, Dhaka, Bangladesh",
      aboutText:
        "Demo University is sample data for beta onboarding: log in with the demo accounts to explore the full UniversityHub experience.",
      developerName: "UniversityHub",
    },
  });

  await db.auditLog.create({
    data: {
      actorId: null,
      actorName: "System",
      actorRole: "system",
      universityId: uni.id,
      departmentId: null,
      action: "import",
      entity: "university",
      entityId: uni.id,
      entityLabel: "Demo University",
      detail: "Demo tenant seeded",
    },
  });
  console.log("[seed-demo] SiteSettings + AuditLog (import/university) created");

  /* ---------- Summary ---------- */
  const counts = {
    universities: await db.university.count({ where: { slug: SLUG } }),
    departments: await db.department.count({ where: { universityId: uni.id } }),
    users: await db.user.count({ where: { universityId: uni.id } }),
    programs: await db.program.count({ where: { departmentId: dept.id } }),
    courses: await db.course.count({ where: { departmentId: dept.id } }),
    rooms: await db.room.count({ where: { departmentId: dept.id } }),
    timeSlots: await db.timeSlot.count({ where: { departmentId: dept.id } }),
    schedules: await db.schedule.count({ where: { departmentId: dept.id } }),
    notices: await db.notice.count({ where: { departmentId: dept.id } }),
    attendance: await db.attendance.count({ where: { departmentId: dept.id } }),
  };

  console.log("\n================ DEMO TENANT SEEDED — SUMMARY ================");
  console.log("\nLOGINS (password for staff = Demo@2025):");
  console.log("ROLE        LOGIN                              CREDENTIALS");
  console.log("----------  ---------------------------------  ----------------------------------");
  console.log(`dept_admin  head.demo@demo.edu                 password: Demo@2025  (/api/auth/login)`);
  console.log(`teacher     teacher1.demo@demo.edu             password: Demo@2025  (/api/auth/login)`);
  console.log(`teacher     teacher2.demo@demo.edu             password: Demo@2025  (/api/auth/login)`);
  console.log(`students    demo001..demo012 (ID & roll same)  /api/auth/student-login { universitySlug: "demo", studentIdNumber: "demo001", rollNumber: "demo001" }`);
  console.log("\nCOUNTS:");
  for (const [k, v] of Object.entries(counts)) console.log(`  ${k.padEnd(14)} ${v}`);
  console.log("\nThe demo tenant is now visible in the running app (public pages + logins).");
}

main()
  .catch((e) => {
    console.error("[seed-demo] FAILED:", e);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
