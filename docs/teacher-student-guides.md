# UniversityHub — Teacher & Student Guides

**Version:** v0.9.0 · 2026-11-29
Companions: [Admin Manual](admin-manual.md) · [Deployment Runbook](deployment-runbook.md)
শেষে শিক্ষার্থীদের জন্য **১০ লাইনের বাংলা কুইকস্টার্ট** আছে (§4)।

---

## 1. Teacher guide

The teacher dashboard has **10 tabs**: My Schedule · Attendance · Class Changes · Students · Assignments · Exams · Results · Notices · Documents · Insights.

### 1.1 Login
- Staff login: **email + password** (created by your department office). Passwords are at least 8 characters; change yours from the account menu → profile (password rotation is self-service).
- The header language toggle, Help Center, onboarding tour and Ctrl/Cmd+K search work for teachers too.

### 1.2 My Schedule
- Weekly grid (Sat–Thu): course code, room and time per class; today's column is highlighted using the **Asia/Dhaka clock** (correct even if your phone is abroad).
- Live **Class Changes** appear right in the cells: ~~Cancelled~~, Moved, Room, Extra badges.
- Tap any class cell to manage it (attendance / change for that class).

### 1.3 Attendance
**Manual register:**
1. Open **Attendance** → pick the class → the roster loads for today's date.
2. Mark present / absent / late / excused per student and save. One row per student per class per date — re-marking updates, never duplicates.

**QR self check-in session lifecycle:**
1. **Open a window** — choose duration (default 120 seconds) and optionally enable the **geo-fence** (your current position + radius, default 150 m). A QR code appears with a random token; the server enforces expiry.
2. **Students scan** — from their menu, Scan QR, during the window. Check-ins land live: the present counter polls one tiny server row (cheap and fast).
3. **Window closes** — an **absent sweep** marks everyone who didn't check in as absent, superseding any older open window for the same class.
4. **Re-open / supersede** — starting a new window for the same class automatically closes the previous one (no double windows).

**Anti-fraud trail (what the system records):**
- **deviceId** — one device can check in **one student per class-date**; a second student scanning the same phone on the same day is rejected.
- **distanceM** — how far the phone was from the classroom at scan time.
- **Geo-fence** — if enabled at window open, students outside the radius cannot check in.
- The QR **kill-switch**: dept admins (department scope) and the super admin (platform scope) can force-close a forgotten window.

### 1.4 Class Changes
Cancel, reschedule, change time or room, or add an **extra class** for a specific date with a reason. Everyone affected is notified instantly; the change shows as a badge on every routine view until its date passes.

### 1.5 Students
Roster by course batch with per-student attendance %; **export the full batch** as CSV (exports always include the whole batch, not just your search filter). Move students between semesters here (promote / hold back / repeat) — the department's Promote Semester dialog uses the same engine.

### 1.6 Assignments & grading
1. **Create** an assignment: course, title, description, due date, max marks, optional attachment URL.
2. The grading dialog shows **"X of Y submitted"**, late flags and a not-submitted list.
3. **Grade:** open a submission (text or file — uploads are capped at 2 MB, doc/image/zip types), give marks (clamped to max marks) and feedback; the student is notified.
4. Students may **re-submit** — content is overwritten but your grade/feedback trail persists until you re-grade.

### 1.7 Exams
The guided chain: **create → marks sheet → publish → distribution**.
1. **Create:** course, type (CT-1 / CT-2 / midterm / final / assignment), date, optional start time/duration/room, max marks.
2. **Marks sheet:** the course roster loads; enter marks per row — each row is validated **0 ≤ marks ≤ maxMarks** before saving (the sheet saves atomically).
3. **Publish:** dept admins see the publish queue; publishing writes the student-facing **Result** rows (transactionally) and notifies students. After publishing, marks are **locked** and the exam cannot be deleted (409).
4. **Distribution:** 9-bucket grade distribution with average/max/min/median/pass-rate and top-3.

### 1.8 Results entry
Direct per-exam-type results (CT/midterm/final/assignment) per course + student, with UGC grade letters and remarks. Unique per (course, student, exam type). Use the **Exams** tab for the guided chain; use **Results** for corrections and standalone entries.

### 1.9 Notices (+ AI Draft)
- Post notices to all / students / teachers, with category, program/semester targeting, pinning, expiry date and attachment URL.
- **AI Draft** opens a composer: pick a tone (formal / friendly / urgent) and language (English / বাংলা), get a draft, **copy it into the notice form and edit before posting**. Rate-limited (15 drafts / 5 min) — always proofread; you are the publisher.

### 1.10 Documents (exports)
Excel-ready CSVs (UTF-8 BOM — Bangla names open correctly):
1. My Weekly Schedule
2. Student List (by course batch)
3. Attendance Master Sheet (rows = students, columns = dates)
4. Attendance Day Sheet (one class · one date)
5. Results Sheet (by course)
6. Assignments List
7. Class Change History
8. My Notices

### 1.11 Insights (workload AI)
Real aggregation of your schedule + grading queue analyzed by the AI: weekly class count across distinct courses, balance commentary and load spikes. Grounded in your live data; suggestions are advisory.

---

## 2. Student guide

The student dashboard has **8 tabs**: Today & Routine · Notices · Assignments · Results · Performance · Alerts · Documents · Profile.

### 2.1 Login
1. Open the portal and pick the university (or type its **slug**).
2. Enter your **ID number** and **roll number** — no password. Keep these private; anyone with both can read your data.
3. Trouble logging in? Contact the department office (they manage rosters), not your teacher.

### 2.2 Today & Routine
- Today's classes on top with a **next-class countdown** ticking on the Dhaka clock (30 s refresh), then the full weekly grid with today highlighted.
- Cancelled/Moved/Room/Extra badges appear in the cells when a class changes.

### 2.3 Notices
Feed with **category filter chips** (academic / exam / event / general / schedule_change / assignment) and **alert-type filters**; pinned notices stay on top; expired notices auto-hide.

### 2.4 Assignments
- See assignments per course with **deadline countdowns**.
- **Submit:** typed text or a file (≤ 2 MB; document/image/zip types; guarded on client and server).
- **Re-submit** before grading if needed — your old content is replaced, grades/feedback remain visible.
- After grading: **marks + teacher feedback** appear right on the card, and you get a notification.

### 2.5 Results + GPA/CGPA + transcript
- Per-course results for every published exam type with UGC grade letters.
- **GPA/CGPA** computed on the Bangladesh UGC 4.00 scale, credit-weighted.
- **Print transcript:** opens a clean printable sheet (browser print → PDF). It is labelled **UNOFFICIAL** — official transcripts come from the registrar.

### 2.6 Performance
- **Attendance heatmap** — a 15-week, Bangladesh-anchored month grid of your presence.
- **Subject-wise trends** and per-course attendance %.
- The **75% shortage banner**: when a course's attendance nears/falls below the 75% exam-permission line, a warning banner shows here (and an alert lands in Alerts; your department sees you on its at-risk list).

### 2.7 Alerts
- Notification feed: class changes, notices, assignments, results, general.
- **Notification preferences** (bell → settings): per-category **sound toggles** (one switch per notification type — class cancelled/rescheduled, room changed, extra class, attendance, assignment, results, notices, general and more), browser (OS) notifications switch, **push subscription** (Enable push — works when the app is closed), and the while-you-were-away **digest**.
- Sounds play only for categories you enabled; the app installs as a PWA for reliable notifications.

### 2.8 Documents (CSV exports)
1. My Weekly Routine
2. My Attendance Ledger
3. My Marksheet
4. My Assignments
5. Department Notices
6. Academic Calendar

### 2.9 Profile self-service
Edit your **phone** and **guardian phone**, upload a **photo** (auto-resized on-device to ≤ 150 KB — no huge uploads), see your program/semester. Academic fields (name, ID, roll, program, semester) are office-managed — ask the department to fix those.

---

## 3. QR attendance — quick reference (both roles)

| Step | Teacher | Student |
|---|---|---|
| Open window | Attendance → class → Start QR window (120 s default; optional geo-fence) | Keep the app open in class |
| During window | Watch the live present counter | Menu → **Scan QR** → point at the code |
| Anti-fraud | One check-in per device per class-date; distance recorded; geo-fence optional | Be inside the room (and radius, if enabled) |
| Window closes | Absent sweep marks the rest absent | Late = absent for that window |
| Mistake? | Re-mark manually in the register | Ask the teacher — they can correct the register |

---

## 4. বাংলা কুইকস্টার্ট (শিক্ষার্থীদের জন্য — ১০ লাইন)

১. লগইন করুন: আপনার বিশ্ববিদ্যালয় বেছে নিন (স্লাগ), তারপর **আইডি নম্বর** ও **রোল নম্বর** দিন — পাসওয়ার্ড লাগে না।
২. **Today & Routine** ট্যাবে আজকের ক্লাস ও পরের ক্লাসের কাউন্টডাউন দেখুন।
৩. **Notices** ট্যাবে পরীক্ষা, ছুটি ও ঘোষণা পড়ুন; উপরের ক্যাটাগরি চিপ দিয়ে ফিল্টার করুন।
৪. ক্লাসের সময় মেনু থেকে **Scan QR** খুলে উপস্থিতি নিশ্চিত করুন — অবশ্যই ক্লাসরুমের ভেতরে থাকতে হবে।
৫. **Assignments** ট্যাবে ডেডলাইনের আগে লেখা বা ফাইল জমা দিন (২ MB পর্যন্ত); প্রয়োজনে আবার জমা দেওয়া যাবে।
৬. শিক্ষক নম্বর প্রকাশ করলে **Results** ট্যাবে GPA/CGPA দেখুন এবং ট্রান্সক্রিপ্ট প্রিন্ট করুন।
৭. **Performance** ট্যাবে উপস্থিতির হিটম্যাপ দেখুন; ৭৫% লাইনের কাছাকাছি গেলে সতর্কবার্তা দেখবেন।
৮. **Alerts** ট্যাবে সাউন্ড ও পুশ নোটিফিকেশন চালু করুন — ক্লাস বদলালে সাথে সাথেই জানা যাবে।
৯. **Documents** ট্যাব থেকে রুটিন, উপস্থিতি ও নম্বরের CSV ডাউনলোড করুন।
১০. হেডারে ভাষা বদলানোর বোতামে **বাংলা/English** চয়েস করুন; কোনো সমস্যা হলে Help Center খুলুন বা বিভাগীয় অফিসে যোগাযোগ করুন।
