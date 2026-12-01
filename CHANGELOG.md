# Changelog

All notable changes to UniversityHub are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versioning is SemVer-ish by milestone (Phase gates).

## v0.9.1 — Launch Gate (2026-11-30)

- **Fixed (P1):** Phase-7 middleware blocked the public login portal — `/api/portal`, `/api/department`, `/api/university-departments`, `/api/auth/me`, `/api/auth/logout` were wrongly in the cookie-wall prefix list; anonymous visitors could not load universities/departments. Removed from the wall; contract matrix 51/51 green again.
- **Fixed (UX):** teacher attendance now defaults the date to the class's most recent meeting day (`bdNearestMeetingISO`) — "today" as universal default made saving for a non-today class always fail with "This class meets on …".
- **Verified:** 4-role browser golden paths (agent-browser, live Turso), contract matrix 51/51, guard matrix 14/14, integrity CLEAN, rate limits (real 429s on all 5 surfaces), password policy, AUTH_SECRET rotation drill, plan-cap 403, invoice→mark-paid→expiry extension, retention sweep, broadcast fan-out, PWA, Bengali i18n, onboarding tour.
- **Ops:** pre-launch Turso snapshot `universityhub-20261129-2348-pre-launch.json`; second super admin provisioned (`super2@universityhub.com` — rotate after handover).

## v1.0.0 — Go-live ready (2026-12-01)

Code-complete v1.0: all 7 phases + the launch gate executed and browser-verified; release deployed to production (`f1b6d19`) and **production re-measure green — 0/200 errors, wall 232.8 s → 39.5 s (5.7×), page p95 171 ms (page-interactive KPI met), portal p50 13.7 s → 279 ms**. Launch-day closure (2026-12-01): fresh pre-launch snapshot `universityhub-20261201-0017-pre-launch.json` (**623 rows / 25 tables**) taken from live Turso + **restore drill re-rehearsed same day (25/25 tables)**; rollback readiness confirmed (last-good deployment `f1b6d19`; runbook §7 guards); monitoring plan operational (cron config verified, dev.log watch, weekly KPI cadence via `qa/kpi-snapshot-prelaunch.md`). Remaining owner actions: custom-domain DNS, dashboard-side `TURSO_AUTH_TOKEN`/`CRON_SECRET` rotation, beta cohort invitations (see `docs/beta-onboarding.md`).

### Shipped — Security & scale (D85–89)
- **Middleware route-pattern backstop** (`src/middleware.ts`): cookie-presence 401 wall over all protected `/api` prefixes + 5 security headers (nosniff, frame-options SAMEORIGIN, referrer-policy, permissions-policy, dns-prefetch) on every response. jose JWT verification deliberately lives in `requireSession()`/`getSession()` (per-request, plus DB liveness re-check) — `jwtVerify` inside the dev middleware sandbox serialized the whole server (load-test finding, D93–95).
- **Mutation rate-limit coverage**: manage 60, admin 40, teacher 80, exam 40 (marks 30), timetable 20, billing 40 per 5 min per client IP, on top of the pre-existing auth/AI/billing-remind limits.
- Session policy review passed: httpOnly + secure-in-prod + sameSite lax + path / + 7-day max age + HS256-pinned jose verification. Secret rotation drill executed at the launch gate (old-secret token → 401).

### Added — Ops & launch (D90–95)
- **Backup/restore drills shipped + verified (2026-11-29)**: `scripts/backup-turso.ts` — read-only full snapshot (474 rows / 25 tables + per-table DDL → `db/backups/backup-<ts>.json`, no credentials stored, live Turso never modified); `scripts/restore-turso.ts --target local` — replays into scratch `db/restore-drill.db` (creates missing tables from snapshot DDL, refuses non-empty targets unless `--force`, parents-before-children batches of 100, per-table count verification → **25/25 matched**). Weekly cadence + before risky changes per `docs/deployment-runbook.md` §6–7.
- **Demo-tenant seeder** `scripts/seed-demo-tenant.ts` — idempotent (slug `demo` → "exists — skipping"; `--reset` = FK-safe university-scoped delete + re-seed): Demo University + CSE dept + 15 users (bcrypt) + 4 courses + rooms/slots + 10 conflict-free schedules + notices + attendance + SiteSettings + audit row; verified against live Turso with curl login proof (`head.demo@demo.edu` / `Demo@2025`).
- **Load tests** `scripts/load-test.ts` — typical 10×20 + peak 50×40 over `GET /`, `/api/portal`, `/api/manage/overview`, `/api/search?q=ice`; ONE seed login (cookie reused, never in the loop), resumable durable chunks, p50/p95/max per endpoint → `qa/phase7-load-results.json` + human report `qa/phase7-load-report.md`. **Post-fix rerun (2026-11-29): typical 0 errors, portal p50 7 577 → 8 ms, wall 129 s → 29.3 s; peak 74 % → 0.10 % errors.** Two systemic serialization root causes fixed (`db.ts` per-request client rebuild; jose-in-middleware sandbox) and hot reads now cached (`src/lib/read-cache.ts`, single-flight + mutation invalidation).

### Deferred (post-beta decision gates)
- Library / hostel / transport stretch module: build only if beta demand evidence supports it (deferred at the D83–84 gate).
- Billing gateway (SSLCommerz/bKash): revisit after beta; offline mark-paid covers current needs.

---

## [Unreleased]

- **Beta cohort onboarding** (2–3 real departments, owner-supported) per `docs/beta-onboarding.md`; custom-domain DNS (owner action); support-channel announcement ships with the cohort invitation.
- Post-launch items: Day+1 review, feedback-loop triage, weekly KPI snapshots, stretch-module/billing-gateway decision gates revisited with beta data.

---

## [0.9.0] — 2026-11-29

Beta-ready milestone: Phases 1–6 executed and browser-verified (Day 1–84), plus the Phase-7 security/scale groundwork (D85–95 shipped + beta program defined; launch-day items remain, see [Unreleased]).

### Phase 1 — Command & Control Completion (D1–14)
- Password policy unified to 8-char minimum (API + dialogs, message templated from `PASSWORD_MIN`); plan-cap enforcement added to super-admin staff provisioning.
- Plan downgrade validation: swapping plans / lowering caps compares live usage and returns a 409 listing what to reduce first; university + plan edit validation parity; broadcast fan-out batched (no silent 2000 truncation) with delivered-count feedback.
- **AuditLog model + `logAdminAction()`** on every admin/manage mutation → super-admin **Activity** tab (actor/target/university/date filters) + dept recent-activity card; second super-admin creation via UI.
- **Bulk CSV import** for teachers & students: template download, dry-run preview, row-level errors, plan-cap aware, atomic commit.
- Dept-admin **batch student promotion** UI (via `/api/teacher/students-move`), **Results & Assignments management tabs**, department activate/deactivate toggle, notice expiryDate + attachmentURL controls.
- **Subscription lifecycle**: `planExpiresAt` enforced at login *and* mid-session; grace banner for staff; Dhaka-day-safe expiry boundary (`bdEndOfDayUTC`).

### Phase 2 — Student Excellence (D15–28)
- **Assignments end-to-end**: student submit (≤ 2 MB, doc/image/zip, client+server guards), re-submit (grading trail kept), teacher grading dialog ("X of Y submitted", late flags, not-submitted list), grade + feedback notifications.
- **Results tab** with per-course grades, UGC 4.00-scale GPA/CGPA (credit-weighted) and **printable transcript** (print-to-PDF, unofficial).
- Notifications center: read/unread, category + alert-type filter chips, pinned notices; **75% shortage banner**; **15-week BD-anchored attendance heatmap**; **next-class countdown** on the Dhaka clock (30 s tick).
- Student self-service profile: phone/guardian edit, photo upload with canvas-resize (≤ 150 KB); dept CSV helper bug fix (`downloadCsvText` → `downloadCsv`).

### Phase 3 — Error Hunt & Data Integrity (D29–42)
- Zero-warning lint + TS-strict clean; dead code removed; build now **fails on type errors** (`ignoreBuildErrors: false`).
- **Contract matrix** `qa/phase3-contract-matrix.ts` — 51/51 PASS (401/403/400/404/200s); `handle()` no longer converts server errors into fake successes.
- Dhaka date integrity (`bdDateTimeText`/`bdDateOnlyText`); concurrency fixes (provisioning in one transaction, QR supersede SQLITE_BUSY → 409, truthful `sweptAbsent`); tenant liveness enforced mid-session.
- **Data integrity** `qa/phase3-integrity.ts`: PRAGMA foreign_keys = 1 verified on live Turso, 17 orphan anti-joins zero, duplicate uniqueness zero; hard `take` caps on 8 unbounded lists; auth before entity validation (slug-probing closed).

### Phase 4 — Advanced Tools I (D43–56)
- Dept analytics upgrade: per-course 6-week attendance trend lines, auto **at-risk list** (< 75%, 3+ marks), teacher workload balance + weekly density charts.
- **Report Center**: dept (student transcript, batch result sheet, attendance summary) + super admin (university profile sheet), print-to-PDF.
- **Notification engine**: VAPID web push with subscription manager + delivery verification, while-you-were-away digest, per-type sound rules (a switch per notification type) — VAPID keypair self-heals via the `PlatformSetting` table.
- **Global search (Ctrl/Cmd+K)** role-scoped across students/teachers/courses/notices/classes with tab deep-links; super-admin **retention cohorts by signup month** + **feature-adoption heat grid** with CSV export (`platform-adoption-*.csv`).

### Phase 5 — User-Friendliness Pass (D57–70)
- Role-scoped **onboarding tour** (once per user, deep-links, replayable from Help Center).
- **Bengali/English i18n**: typed 400+-key dictionary, per-user persistence, header toggle, whole-shell translation (nav, sidebar, search chrome, help center, tour), `<html lang>` sync (single shared lang store — fixed a Turbopack dual-store bug during acceptance).
- **Help Center** (`?view=help`): live-search FAQ, 4 role quick guides, contact-support card.
- A11y pass (skip-link, aria-current, F8 notifications region, focus rings), mobile re-audit at 375 px (zero overflow, safe-area bottom nav), consistent dialog/empty-state patterns.

### Phase 6 — Advanced Tools II (D71–84)
- **Ask Hub AI assistant** (`/api/ai/ask`): grounded natural-language Q&A over live data (≤ 6,000-char context pack, admin-only, ≤ 180-word answers, 12 req/5 min, suggestion chips).
- **AI notice composer** (`/api/ai/compose`, "AI Draft" in dept-admin + teacher Notices; formal/friendly/urgent tones, English/বাংলা, copy-to-form, 15 req/5 min) + **teacher/dept workload insights** (schedule + grading-queue aggregation → LLM balance analysis).
- **Smart Timetable Generator** (`/api/department/timetable` GET preview / POST proposal / PUT apply): greedy + backtracking-lite honoring teacher/room/batch conflicts incl. physical overlap, lab 2-contiguous-slot blocks, credit-hour session counts, per-item unplaced reasons, transactional apply with duplicate-skip + 409 conflicts, manual schedules untouched, audit-logged.
- **Exam module** (Exam/ExamMark): create → marks sheet (per-row 0..maxMarks validation, atomic upsert, UGC grade letters) → 9-bucket distribution (avg/max/min/median/pass-rate/top-3) → publish writes student Results transactionally; delete-after-publish 409; marks lock after publish.
- **Billing** (`/api/billing/invoices` + `/api/billing/remind`): invoice lifecycle open → paid | void (overdue derived at read time), `INV-YYYY-NNNN` transactional numbering, **mark-paid extends `planExpiresAt` to period end**, remind fan-out, BillingCard with summary tiles/filters/Export CSV; 200-row page cap with full-set aggregates.
- **Stretch-module gate decision:** library / hostel / transport **DEFERRED** to post-beta (demand evidence first); billing gateway deferred alongside.

### Phase 7 — security, scale & launch groundwork (D85–100)
- **Added:** rate-limit coverage on auth, AI and billing surfaces (in-memory sliding window, 429 with clear message); retention-sweep cron auth via `CRON_SECRET` bearer.
- **Added (D88–89):** middleware security backstop + 5 security headers on every response — cookie-presence check in the dev-sandbox middleware, matcher over all `/api` routes + pages; jose JWT verification stays in `requireSession` (jose-in-sandbox serialization finding, D93–95).
- **Added (D93–95):** mutation rate-limit coverage — manage 60, admin 40, teacher 80, exam 40/30, timetable 20, billing 40 per 5 min, alongside the auth/AI/billing-remind surfaces above.
- **Added (D90–92):** backup/restore scripts + first snapshot — `scripts/backup-turso.ts` (474 rows / 25 tables + DDL → `db/backups/backup-2026-11-29T01-04-29-039Z.json`, live Turso read-only) and `scripts/restore-turso.ts --target local` restore drill (25/25 per-table counts matched into `db/restore-drill.db`).
- **Added (D92):** `scripts/seed-demo-tenant.ts` — idempotent demo-tenant seeder (slug `demo`, `--reset` re-seeds), verified against live Turso.
- **Added (D93–95):** load tests (`scripts/load-test.ts`) drove 2 systemic serialization fixes (`db.ts` per-request client rebuild; jose-in-middleware sandbox) + a hot-read TTL cache `src/lib/read-cache.ts` (single-flight + mutation invalidation): portal p50 7577→8 ms, typical throughput 4.4× (wall 129 s→29.3 s), peak timeouts 74%→0.1%.
- **Added:** documentation set — `docs/admin-manual.md`, `docs/teacher-student-guides.md` (incl. 10-line Bengali student quickstart), `docs/deployment-runbook.md` (env-drift guard restore procedure, Turso DDL-script pattern, backup/restore drills, rollback), `docs/launch-checklist.md` (security/data/quality/product/docs/launch-day + KPI table), `docs/beta-onboarding.md` (outreach EN/BN, 30-min call script, 10-step setup, feedback form, check-ins).

Remaining planned: secret-rotation drill, beta program execution (2–3 real departments), launch execution — see [Unreleased].

[Unreleased]: https://github.com/universityhub/universityhub/compare/v0.9.0...HEAD
[0.9.0]: https://github.com/universityhub/universityhub/compare/v0.2.1...v0.9.0
