# UniversityHub — Launch Checklist

**Target:** v1.0 go-live (Phase 7, Day 100) · owner: platform team
Rule: **a checkbox is checked only when verified, not assumed.** Phase-7 tooling (middleware backstop + security headers, backup/restore drills, demo-tenant seeder, load tests) shipped and was verified 2026-11-29 — those items are checked below; the open items are genuine launch-day work.

---

## 1. Security

- [x] Rate limits live on every sensitive mutation surface — verified with REAL 429s (2026-11-30 launch gate): staff login overflow observed live during QA runs (429 `Too many attempts`), student login 10×401 → 429, Ask Hub 12×400 → 429 (limiter runs before LLM spend), AI Draft 15×400 → 429 (teacher session), billing remind 429 via guard matrix #8.
- [x] **Middleware route-pattern backstop** deployed so an unguarded route cannot ship (D88–89, verified 2026-11-29): cookie-presence check over all `/api` + pages, jose JWT verification stays in `requireSession`; `qa/phase7-guard-matrix.ts` **ALL PASS** (14 checks incl. forged-token 401) and `qa/phase3-contract-matrix.ts` 51/51 still gates every deploy.
- [x] **Security headers** configured (D85–87, verified 2026-11-29): 5 security headers on every response via the middleware — X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Permissions-Policy, X-DNS-Prefetch-Control.
- [x] Session policy reviewed (2026-11-30): cookie attributes verified in `src/lib/session.ts` (httpOnly / secure in prod / sameSite lax / 7-day maxAge; clear-cookie path mirrors them); per-request DB re-verification + mid-session tenant kill from Phase 3/7 (guard matrix forged-token 401 re-verified). Second super admin exists: `super2@universityhub.com` (Platform Co-Owner) created via the real `POST /api/admin/users` path — owner should rotate this password after handover.
- [x] Secret rotation drill done (2026-11-30, local): `AUTH_SECRET` rotated with a fresh 64-hex value; a token forged with the OLD secret → 401 (rotation kills stolen sessions — incident-response path proven); fresh logins 200. Leak scan: `.env` gitignored, `git grep` for secret values = no hits, `.next/static` client chunks clean (dev-only Turbopack cache artifacts are local-only, never deployed). `TURSO_AUTH_TOKEN`/`CRON_SECRET` rotation is a dashboard/Vercel-side step (procedure in deployment-runbook); values verified absent from bundles/docs/git.
- [x] Password policy: 8-char minimum enforced on ALL creation/reset paths — `admin/[action]` PASSWORD_MIN=8 (templated message), `manage` create/CSV-import/PUT (length<8 rejections), teacher self-service rotation (min 8, max 72 bcrypt limit). Verified by code sweep 2026-11-30; CSV-import row-level rejection re-verified live during the browser gate.
- [x] QR anti-fraud trail on: deviceId 8–64 chars validated per scan, distance computed+recorded (`lib/geo`), building radius enforced, kill-switch reachable (super admin + dept admin paths in `admin/[action]` + `manage/[entity]`). Launch-gate addition: QR window START is correctly gated to today's date only (`date !== bdTodayISO()` → disabled) + zero-enrollment guard — both verified live in the browser.

## 2. Data

- [x] FK pragma **ON** on live Turso and **zero orphans** — `bun qa/phase3-integrity.ts` re-run 2026-11-30: **INTEGRITY: CLEAN** (17 orphan anti-joins = 0, no duplicate `(university,email)` / `(dept,roll)`, 0 stale open QR sessions, FK cascades enforced).
- [x] **Backup drill passed** — snapshot taken and **restored** into a scratch DB with per-table count verification: `bun scripts/backup-turso.ts` (474 rows / 25 tables + DDL → `db/backups/backup-2026-11-29T01-04-29-039Z.json`) → `bun scripts/restore-turso.ts <snapshot> --target local` → **all 25 tables matched** (2026-11-29, transcript in `agent-ctx/7-b-ops.md`; weekly cadence continues per [runbook §6](deployment-runbook.md#6-backup-drill-procedure)).
- [x] **Restore drill passed** — the restore path was executed end-to-end at least once before launch, not just the backup path (fresh `db/restore-drill.db` bootstrapped from snapshot DDL, batched `INSERT OR REPLACE`, SNAPSHOT vs RESTORED table = 25/25 OK).
- [x] **Demo-tenant seeder shipped** — `scripts/seed-demo-tenant.ts` (idempotent, slug `demo`, `--reset` re-seeds; verified against live Turso 2026-11-29 — [runbook §8](deployment-runbook.md#8-demo-tenant-seeding-for-onboarding)).
- [x] Turso schema == `prisma/schema.prisma` — model/table count parity 25/25 (2026-11-30, cross-checked via the backup snapshot DDL); no pending local schema drift (`db:push` idempotent).
- [x] Contract matrix green: `bun qa/phase3-contract-matrix.ts` → **51/51 PASS** (2026-11-30, after the middleware public-endpoint fix below). Production re-run post-deploy is the last launch-day step.
- [x] Retention sweep verified: manual "Run retention sweep now" from System Control → `POST /api/maintenance/cleanup 200` (0 rows purged — nothing expired, counters correct); cron rule retained.

### Launch-gate fix shipped with this checklist (2026-11-30)

**P1 regression fixed:** the Phase-7 middleware `PROTECTED_PREFIXES` list wrongly included the PUBLIC data endpoints (`/api/portal`, `/api/department`, `/api/university-departments`) plus `/api/auth/me` and `/api/auth/logout` — the cookie-presence 401 wall therefore broke the anonymous login portal (universities/departments never loaded) and the auth bootstrap contract. The five entries were removed (the handlers own their access control; the middleware's own header comment already promised they stay public). Contract matrix went from crash → **51/51 PASS**; anonymous portal data load re-verified in the browser.

**UX fix shipped:** teacher attendance form now snaps the date to the class's most recent meeting day on class change (`bdNearestMeetingISO` in `src/lib/date-bd.ts`) — previously the form kept "today" for every class, so saving attendance for a class that doesn't meet today always 400'd ("This class meets on tuesday…") with no way to know. Browser-verified: DEM-101 (Tuesday) → date snaps to Nov 24 → Save Attendance (12) → 200 + 12 present rows in Turso.

## 3. Quality

- [x] `bun run lint` — **0 warnings** (2026-11-30 final code).
- [x] `tsc --noEmit` — **0 errors** (2026-11-30 final code).
- [x] Contract matrix **PASS** (re-run after the middleware fix, final API code) — **51/51**.
- [x] Load tests executed — typical + peak profiles (**Executed 2026-11-29**: `bun scripts/load-test.ts --scenario both`, report: `qa/phase7-load-report.md`). The D93–95 fixes landed off the first runs (2 serialization root causes + hot-read TTL cache): portal p50 7577→8 ms, typical throughput 4.4×, peak timeouts 74%→0.1%.
- [x] **Production re-measure of load tests** (2026-11-30, typical profile 10×20 vs https://universityhub-rho.vercel.app): first run measured STALE code (origin was 2 commits behind — Phases 6+7 unpushed): manage p50 20 s with 72 % timeouts. After pushing the release (commits `cb7c642`, `291ed42`, `e82b5a1`) and the deploy going green: **0/200 errors (0.00 %)**, wall 232.8 s → **39.5 s (5.1 req/s, 5.7×)**, page p50 66 ms / **p95 171 ms** (page-interactive KPI < 2 s met), portal p50 **279 ms** (was 13.7 s), manage p50 3.3 s / p95 6.0 s, search p50 2.6 s. Residual API p95s (3.7–6.0 s under concurrent load) = remote-Turso RTT + Vercel Hobby CPU ceilings on admin aggregation endpoints — user-facing pages are well inside target; region co-location or plan upgrade noted as post-launch option. Raw results: `qa/phase7-load-results.json`.
- [x] `dev.log` review clean on the final local pass (no env-drift line, no unhandled errors); zero console errors on all golden paths (browser console checked).

## 4. Product

- [x] All 4 roles browser-verified on **golden paths** (2026-11-30 launch gate, agent-browser E2E, live Turso):
  - [x] **Student:** login (slug + ID + roll, both `ru` 2103001 and demo tenants) → dashboard + routine → Scan view (invalid-QR → graceful "This QR code is not valid" card) → assignment submit → teacher grade visible (17/20 + feedback) → result + GPA 4.00 + **Print transcript** (print call verified) → notification center + category filters + mark-read → notification settings (push / while-you-were-away digest / browser / 9 per-category sound toggles).
  - [x] **Teacher:** login → attendance roster + "All present" + Save (12 rows persisted in Turso) → QR card (start gated: today-only + enrollment guard, verified disabled states) → assignment create ("Launch Gate Task 1", publish notification) → grading dialog ("1 of 12 submitted", not-submitted list, 17/20 + feedback → "has been notified") → notice publish → exams surface.
  - [x] **Dept admin:** CSV import (template, dry-run "2 of 3 ready / Row 4: fullname is required", commit → 2 students in Turso + UI) → Smart Timetable Generator (proposal "7 classes · 0 conflicts" → Apply → `POST`+`PUT /api/department/timetable` 200) → Report Center transcript → Exams tab (0 awaiting review / publish queue).
  - [x] **Super admin:** university create ("Launch Gate Check University" / lgate, Free plan) → department add → teacher provisioning UI → **plan-cap 403** (11th teacher: "Your plan limit for teachers is reached (limit 10)") → invoice INV-2026-0005 create → mark-paid (bank-transfer dialog) → **planExpiresAt extended null → 2026-12-30** → retention sweep (`POST /api/maintenance/cleanup 200`) → broadcast to lgate (11 notifications delivered) → analytics (MRR/ARR tiles + retention cohorts render) → tenant deactivated after the gate.
  - Console errors on all golden paths: **0**.
- [x] **PWA installable** — manifest.json / sw.js / offline.html all 200, 4 icons, install prompt observed live in the browser; `html lang` syncs with language (screen-reader correctness).
- [x] **Notifications** — per-category sound rules verified (9 toggles + mute-all), bell dropdown + settings dialog live; web-push subscription + delivery verified end-to-end in Phase 4 acceptance (unchanged paths); while-you-were-away digest present.
- [x] **Bengali/English complete** — বাং toggle translated the whole shell live (হোম/ড্যাশবোর্ড/সহায়তা), `<html lang="bn">` sync verified, reload persistence from Phase 5.
- [x] **Help Center + onboarding tour** — tour appeared and was skippable on fresh logins across all 4 roles; Help Center + "Learn more" links present in empty states.

## 5. Docs

- [x] Admin manual shipped → [docs/admin-manual.md](admin-manual.md).
- [x] Teacher/student guides shipped → [docs/teacher-student-guides.md](teacher-student-guides.md).
- [x] Deployment runbook shipped → [docs/deployment-runbook.md](deployment-runbook.md).
- [x] Beta onboarding pack shipped → [docs/beta-onboarding.md](beta-onboarding.md).
- [x] **Beta feedback form ready** — `docs/beta-onboarding.md` §6 "Feedback form (10 questions)" shipped; support channel per §7.

## 6. Launch day

- [x] **Vercel production deploy green** — release pushed 2026-11-30 (`43eccf7..e82b5a1 main -> main`, first deploy carrying Phases 6+7); production home 200, anonymous `/api/portal` + `/api/university-departments` now **200 with data** (P1 portal fix live in production), load-test login + 200 measured requests all clean. Env var NAMES required: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `AUTH_SECRET`, `CRON_SECRET` (values live in Vercel project settings).
- [ ] **Custom domain DNS** pointed at Vercel; HTTPS issued; portal URL + university slugs load. *(Owner action — external DNS/Registrar step; production already green on the vercel.app URL.)*
- [x] **Turso prod DB snapshot taken pre-launch** — re-taken 2026-12-01 post-release: `db/backups/universityhub-20261201-0017-pre-launch.json` (**623 rows / 25 tables**, 0.27 MB, DDL included, no credentials stored); **restore drill re-rehearsed same day** into fresh `db/restore-drill.db` → all 25 tables match. Earlier gate snapshot `universityhub-20261129-2348-pre-launch.json` (511 rows) was taken at the launch gate; local copies live in `db/backups/` (gitignored).
- [x] **Monitoring plan running:**
  - dev/ops log watch in place (`dev.log` reviewed each session — expect **no** `[db] TURSO env vars not set` line; env-drift did recur 2026-12-01 and was restored per the documented procedure before any DB work);
  - Vercel Cron configured (`vercel.json` → `/api/maintenance/cleanup` daily 21:00 UTC; manual "Run retention sweep now" verified 200 at the launch gate; execution history visible in the Vercel dashboard — owner console);
  - **weekly KPI snapshot** cadence operationalized via `qa/kpi-snapshot-prelaunch.md` (template with measured baselines) — first Friday snapshot into the ops log.
- [x] Rollback ready: last-good production deployment identified = commit `f1b6d19` (deployed green 2026-11-30, production re-measure 0 % errors); restore procedure rehearsed 2026-12-01 (snapshot → local drill DB, 25/25 tables); remote-restore guards documented in [runbook §7](deployment-runbook.md#7-restore-procedure).
- [ ] Support channel announced to beta departments with escalation path (beta-onboarding §7). *(Announcement ships with the beta cohort invitation — see [beta-onboarding](beta-onboarding.md) §7.)*

## 7. Post-launch

- [ ] **Day+1 review:** error counts, cron ran, first beta logins succeeded, KPI snapshot #1 taken.
- [ ] **Beta cohort onboarded** (2–3 departments) per [beta-onboarding](beta-onboarding.md); week-1 check-ins scheduled.
- [ ] **Feedback loop open:** beta form responses triaged weekly → prioritized fix batches (Phase 7 D96–98).
- [ ] **Phase-6 deferred items reconsidered with beta data:** library / hostel / transport module demand evidence; billing gateway (SSLCommerz/bKash) decision gate.

---

## KPI table (from the 100-day plan §11)

| KPI | Target | Measure |
|---|---|---|
| Critical/high bugs open | **0** at each phase gate | Issue log at phase end |
| Admin mutations audit-logged | **100%** | AuditLog coverage vs mutation list |
| Page interactive | **< 2 s** on mid-range mobile | Load test p95 + device walkthrough |
| Console errors on golden paths | **0** | Browser console across role walkthroughs |
| Feature verification | **100%** browser-verified (agent-browser) before merge | Per-feature acceptance notes |
| `dev.log` / prod logs | Clean — no env-drift guard line, no unhandled errors | Daily log review |
| Role task completion | **Without documentation** (usability spot-checks each phase) | Spot-check script per role |
| Weekly cadence | Deploy + changelog + KPI snapshot every Friday | Ops log entries |
