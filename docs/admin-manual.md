# UniversityHub — Administrator Manual

**Audience:** Super Admin (platform owner) and Dept Admin (department head / office staff)
**Version:** v0.9.0 · 2026-11-29 · covers Phases 1–6 as shipped
**Companion docs:** [Teacher & Student Guides](teacher-student-guides.md) · [Deployment Runbook](deployment-runbook.md) · [Launch Checklist](launch-checklist.md) · [Beta Onboarding](beta-onboarding.md)

---

## 1. Getting started (staff login)

1. Open the portal URL and pick **Staff login**. Sign in with the **email + password** created for you by the platform owner (super admin) or your department office.
2. Passwords are **at least 8 characters** — the app rejects shorter ones on both the client and the server.
3. After login you land on your dashboard (`?view=dashboard`). The left rail lists your tabs; on phones the tabs collapse to a scrollable pill row with a fixed bottom nav.
4. Sessions are httpOnly JWT cookies. If your university's subscription expires or the account is deactivated, the session is re-verified per request and you are signed out with a clear message.

**Shell features available in every role:**

| Feature | Where | What it does |
|---|---|---|
| Language toggle (EN/বাংলা) | Header | Switches the whole shell (nav, sidebar, tabs, help center, tour) between English and Bengali; persists per user and syncs `<html lang>` for screen readers. |
| Help Center | Header (life-buoy icon) or `?view=help` | Live-search FAQ, a quick guide for your role, contact-support card, and a **Replay tour** button. |
| Onboarding tour | First login (once per user) | Step-by-step walkthrough of your tabs, deep-linked. Replay it any time from Help Center → **Replay tour**. |
| Global search | Header or **Ctrl/Cmd+K** | Role-scoped search across students, teachers, courses, notices and classes with deep links into tabs. |
| Notification bell | Header | Unread feed, "While you were away" digest, and a settings dialog with per-category sound rules, browser notifications and digest switches. |

---

## 2. Super Admin guide

The Super Admin dashboard has **8 tabs**: Universities · Platform Users · Plans & Billing · Analytics · AI Assistant · Report Center · Activity · System Control.

### 2.1 Universities

- **Create / edit / delete** universities (tenants). Each has a unique **slug** used in the student login URL and login selector.
- Fields include contact email (validated), website URL (must be `http(s)://`), logo, address and about text. Editing enforces the same format validation as creating.
- **Staff provisioning:** open a university and create its dept admins / teachers directly. Provisioning enforces the plan's `maxTeachers` cap — over-cap attempts fail with a clear 409 (see §4).
- **Activate / deactivate toggle** per university; a deactivated university's users are blocked at login *and* mid-session.
- **Plan & expiry:** assign or change the subscription plan and see `planExpiresAt`. When a plan swap or cap reduction is requested, the server compares current active departments/teachers/students against the new caps and returns a 409 listing exactly what to reduce first.
- **Subscription expiry:** an expired university cannot log in; existing staff sessions are killed. Renew by extending `planExpiresAt` (or see §2.3 — paying an invoice extends the expiry automatically).

### 2.2 Platform Users

- Browse every user across all tenants; filter by role and search.
- Actions: **activate/deactivate**, **reset password** (min 8 chars), **change role** (super_admin · dept_admin · teacher · student).
- Create **additional super admins** here (platform-owner account management — never rely on a single super admin).

### 2.3 Plans & Billing

**Plans CRUD:** Free / Basic / Standard / Premium with `maxDepartments`, `maxTeachers`, `maxStudents` (use `-1` for unlimited), monthly/yearly prices and a feature list. Editing a plan re-syncs its slug and checks duplicate names; cap reductions are validated against live usage as in §2.1.

**Invoice lifecycle (new):** `open → paid | void` ("Overdue" is derived at read time for open invoices past their due date — it is never a stored status).

1. **Create** — pick university, plan, period (monthly/yearly), due date. Numbering is transactional `INV-YYYY-NNNN` with a retry on a rare number clash.
2. **Mark paid** — records method (bKash / bank / card / cash), paid-at and note. If the university's subscription would expire before the invoice period ends, **mark-paid extends `planExpiresAt` out to the period end** (toggleable in the dialog). Paid invoices are terminal — they can never be re-paid or voided.
3. **Remind** — fans out a payment-reminder notification to the university's dept admins. Rate-limited.
4. **Void** — cancels an open invoice; no effect on the subscription.

**Billing card UI:** summary tiles, filters by university/status, the mark-paid dialog, remind, and **Export CSV** (`universityhub-invoices-YYYY-MM-DD.csv`). The invoice list page is hard-capped at **200 rows** per fetch — the summary tiles always aggregate the full set, so totals stay correct.

### 2.4 Analytics

- **Commercial:** MRR, ARR, growth, plan mix, university leaderboard.
- **Retention:** cohorts grouped by university signup month.
- **Adoption:** feature-adoption heat grid per tenant with **CSV export** (`platform-adoption-*.csv`, UTF-8 BOM so it opens cleanly in Excel).
- Platform-wide attendance usage stats.

### 2.5 AI Assistant (Ask Hub)

- Ask natural-language questions about any tenant or the platform ("Which course has the lowest attendance this week?").
- Ask Hub is **admin-only** (super admin + dept admin), reads a **live, grounded context pack** (≤ 6,000 characters of your real data — it cannot invent numbers), answers in ≤ 180 words with concrete figures, and says so when the data doesn't contain an answer.
- Rate limit: **12 questions per 5 minutes** per user. Suggestion chips show good example questions.
- Trust rule: verify anything decision-critical against the underlying tabs before acting on it.

### 2.6 Report Center

- **University profile sheet** — a branded printable profile per tenant (print-to-PDF via the browser print dialog).

### 2.7 Activity (audit log)

- Every admin/manage mutation writes an **AuditLog** row: actor, role, university/department scope, action (create / update / deactivate / delete / broadcast / cleanup / force_close / import / promote), entity, human-readable label and a short detail line.
- Filter by **actor, target entity, university and date range**. Cron sweeps appear with a null actor ("system").

### 2.8 System Control

| Card | What it does |
|---|---|
| **Platform health** | Live row counts for every model (universities, departments, users, routines, attendance records, QR sessions, notices, assignments, results, class changes, notifications). |
| **Data retention & cleanup** | Run the **retention sweep** manually (same job the daily Vercel cron runs) — prunes expired notices, stale schedule changes, dead push subscriptions, etc. The response returns per-table counters. |
| **Live QR sessions** | Lists every open attendance window platform-wide with a **kill-switch** (force close) for a rogue/forgotten window. |
| **Platform broadcast** | Send a notification to all users in scope; delivery is batched (no silent truncation) and the toast reports the delivered count. |
| **Platform guarantees** | Status of the platform's standing guarantees (FK enforcement, audit coverage). |

---

## 3. Dept Admin guide

The Dept Admin dashboard has **15 tabs**: Overview · Analytics · AI Assistant · Schedule · Class Changes · Teachers · Students · Courses · Programs · Rooms & Slots · Notices · Assignments · Exams · Results · Report Center.

### 3.1 Overview
Daily pulse: headcounts, attendance rate, live QR windows, pinned notices, and a compact **recent-activity card** (your department's audit trail) plus the **attendance shortage watchlist** (students under the 75% exam-permission line) with CSV export.

### 3.2 Analytics
- Per-course **weekly attendance trend lines** (6 weeks, top-5 marked courses).
- **Auto at-risk list** — students below 75% with 3+ marked classes, live from the register.
- **Teacher workload** balance and weekly density charts.
- Result summaries for your department.

### 3.3 AI Assistant (Ask Hub)
Same assistant as the super admin, scoped to your department's live data. See §2.5 for limits and guidance. Use it for "which batch is drifting", "who has the heaviest load this week", etc.

### 3.4 Schedule
- Build the weekly routine: pick program + semester batch, then add classes (course · teacher · room · slot · day). Theory and lab types render differently on the grid.
- **Clash detection** — the same teacher, room or batch cannot be double-booked; the server rejects conflicts.
- **Smart Timetable Generator** (dept_admin-only button on this tab):
  1. **Generate proposal** — a deterministic greedy + backtracking-lite pass that honors teacher/room/batch conflicts (including physical time overlap), reserves **2 contiguous slots for labs**, sizes session counts from credit hours and round-robins days.
  2. **Review the proposal** — nothing is written until you apply. Unplaced courses are listed with a per-item **reason** (e.g. no free lab block).
  3. **Resolve unplaced** items (free a room/slot, split a lab, drop a constraint) and regenerate.
  4. **Apply** — transactional; already-existing identical classes are skipped (duplicate-safe) and genuine conflicts return a 409 per item. Deep-validation reports `violations: 0` before apply, and the whole action is audit-logged.
  5. Manual schedules are never rewritten silently — the generator only adds what it proposed.

### 3.5 Class Changes
Cancel / reschedule / time-change / room-change / **extra class** for a specific date, with a reason. Everyone in the batch (and the teacher) is notified instantly; the routine grid shows Cancelled / Moved / Room / Extra badges. Changes auto-expire via the retention sweep.

### 3.6 Teachers
- Add teachers (name, email, password ≥ 8 chars, designation, phone, office room) — subject to the plan's `maxTeachers` cap.
- **Import CSV** — bulk import with template download, dry-run preview and row-level error report (plan-cap aware, atomic commit: a bad row aborts nothing partial).
- Deactivate/reactivate; teacher changes sync into the routine automatically.

### 3.7 Students
- Add students (ID number + roll number are their login — unique per university), program, semester, section, guardian phone.
- **Import CSV** — same dry-run/atomic pipeline as teachers.
- **Promote Semester** — batch promotion dialog (moves a whole program batch to the next semester, bounded by program length; individuals can be held back or moved down from the teacher side). Students are notified of the move.
- Deactivate/reactivate.

### 3.8 Courses
Add courses per program: code (unique per department), name, credit hours, type (theory/lab), semester. Renaming a course syncs the routine; deleting is guarded when the course is referenced by schedules/results.

### 3.9 Programs
Programs (BSc, MSc…) define the **semester count** that bounds batch promotion. One shortName per department.

### 3.10 Rooms & Slots
- **Rooms:** number, building, type (classroom/lab/seminar), capacity.
- **Time slots:** ordered periods with start/end times and break flags. The whole department shares one slot grid, so define it before building routines.

### 3.11 Notices
- Post notices with **category** (academic / exam / event / general / schedule_change / assignment), **audience** (all / students / teachers), optional program + semester targeting, pinning, **expiry date** (Dhaka-day safe — expires at the end of that Bangladesh day) and **attachment URL**.
- **AI Draft** — compose with tone presets (formal / friendly / urgent) in **English or বাংলা**, then copy the draft into the form and edit before posting. Never post AI output without reading it.
- Schedule changes auto-generate linked notices.

### 3.12 Assignments
Department-wide view of assignments and submissions: who has submitted, late flags, grades given. Teachers own the grading workflow (see the teacher guide); this tab is your oversight layer.

### 3.13 Exams
- The exam chain: **create** (course, type CT-1/CT-2/midterm/final/assignment, date, room, max marks) → **marks sheet** → **publish** → **distribution**.
- **Marks sheet:** roster of the course batch with per-row validation (0 ≤ marks ≤ maxMarks — a wrong value is rejected with the row named). The sheet saves atomically; a published exam's marks are locked (409).
- **Publish queue** (ExamReviewCard): review exams with marks entered, then publish — publishing writes the student-facing **Result** rows transactionally. Students see the result and get a notification.
- **Distribution:** 9-bucket grade distribution with average/max/min/median/pass-rate and top-3.
- **Delete rules:** a scheduled exam can be deleted; an exam with marks entered or published **cannot** be deleted (409 — "published/mark-entered exams cannot be deleted — void it instead" workflow: keep records, or correct marks before publishing).

### 3.14 Results
Direct results management (the student-visible single source of truth): per course + exam type + student, with marks, max marks, UGC grade letter and remarks. Unique per (course, student, exam type). Use the Exams tab for the guided chain; use this tab for corrections and non-exam entries.

### 3.15 Report Center
Print-to-PDF sheets:
- **Student transcript** — all courses, credit-weighted GPA (unofficial, UGC 4.00 scale note included).
- **Batch result sheet** — a program+semester cohort on one page.
- **Attendance summary** — per course rates with the 75% shortage line flagged.

---

## 4. Plan caps & cap messages

- Plans cap **departments, teachers and students** (`-1` = unlimited). Caps bite on **create**: the 21st teacher on a 20-teacher plan is rejected, not silently squeezed.
- **Over-cap create → HTTP 409** with a message like: `N active teachers (plan allows M)` (same shape for students/departments).
- **Downgrade validation:** swapping a plan or lowering caps compares current active counts and returns a **409 listing what to reduce first** (e.g. "5 departments > 2"). Reduce usage, then retry.
- Super-admin staff provisioning and dept-side creates enforce the same caps (single transaction — no race gaps).

---

## 5. Language, help & onboarding

- **Bengali/English toggle** in the header — translates the whole shell plus tab labels; persists per user.
- **Help Center** — searchable FAQ (including "what happens below 75% attendance?" and plan-cap explanations), role quick guides, contact-support card.
- **Onboarding tour** — plays once per user, deep-links into your tabs; replay from Help Center → **Replay tour**.

---

## 6. Common tasks (recipes)

### Add a teacher
1. **Teachers** tab → *Add teacher* → fill name, email, designation, password (≥ 8 chars) → save.
2. Many at once? **Teachers** → *Import CSV* → download template → fill rows → dry-run preview → confirm (atomic).
3. Blocked with a 409 mentioning "plan allows"? The plan cap is reached — ask the super admin to upgrade the plan (Plans & Billing) or deactivate a leaver first.

### Promote a semester batch
1. **Students** tab → *Promote Semester*.
2. Choose the program and current semester; the dialog bounds the target by the program's semester count.
3. Confirm — moved students get a notification, and their routine/courses follow the new semester.

### Publish exam results
1. **Exams** tab → *Create exam* (course, type, date, max marks).
2. Open the **marks sheet** → enter marks per row (validated 0…maxMarks) → save (atomic).
3. Review the **distribution** if you want a sanity check.
4. In the publish queue, hit **Publish** — Result rows are written and students are notified. After publishing, marks are locked; deletion is refused (409).

### Renew a subscription (super admin)
1. **Plans & Billing** → *Create invoice* for the university (plan + period + due date).
2. Payment received? → **Mark paid** with method + note. Tick the extension toggle so `planExpiresAt` stretches to the period end.
3. Need to nudge? → **Remind** fans a reminder notification to the university's admins.
4. Verify on **Universities**: the expiry date moved, and staff can log in again if it had lapsed.

---

## 7. Troubleshooting

| Symptom | Meaning | What to do |
|---|---|---|
| **401** "session expired / not signed in" | No valid session (logged out, cookie expired, or tenant lapsed). | Log in again. If it loops, check whether your university shows as active/unexpired (super admin → Universities). |
| **403** | Signed in but not allowed: wrong role for that endpoint/tab. | You clicked into something your role can't do. Ask the super admin/dept admin to perform it, or request a role change on Platform Users. |
| **409** (duplicate / conflict) | Uniqueness or schedule clash: duplicate email/roll/course code, timetable overlap, invoice already paid/voided, exam delete-after-publish. | Read the message — it names the conflicting item; change the value or resolve the clash. |
| **409** with "plan allows …" | Plan cap reached (see §4). | Free up seats (deactivate leavers) or upgrade the plan. |
| **409** "Too many attempts…" (HTTP 429) | Rate limit hit — logins 10/5 min, Ask Hub 12/5 min, AI Draft 15/5 min. | Wait a few minutes and retry. |
| **400** "action must be …" / field messages | Invalid input (bad marks range, bad status, missing deviceId on QR scan). | Correct the form value; the message names the field. |
| **Env-var guard in dev.log:** `[db] TURSO env vars not set — falling back to local SQLite file (dev only).` | The sandbox wiped `.env`; the app is silently using an empty local SQLite instead of Turso. | **Stop and restore** — see [Deployment Runbook → env-drift guard](deployment-runbook.md#3-local-dev--env-drift-guard). Production refuses to start this way (hard error instead). |
| QR scan says "already present / window closed" | The scan-vs-sweep race: the window closed as you scanned, so the student was marked absent truthfully. | The amber card confirms it — re-open a short window for latecomers if fair. |
| Notice disappeared | Its expiry date passed (Dhaka end-of-day). | Re-post or extend the expiry. |
