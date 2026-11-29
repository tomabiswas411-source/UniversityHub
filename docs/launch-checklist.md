# UniversityHub — Launch Checklist

**Target:** v1.0 go-live (Phase 7, Day 100) · owner: platform team
Rule: **a checkbox is checked only when verified, not assumed.** Phase-7 tooling (middleware backstop + security headers, backup/restore drills, demo-tenant seeder, load tests) shipped and was verified 2026-11-29 — those items are checked below; the open items are genuine launch-day work.

---

## 1. Security

- [ ] Rate limits live on every sensitive mutation surface: staff login (10/5 min), student login (10/5 min + 30/5 min per-IP), Ask Hub (12/5 min), AI Draft (15/5 min), billing remind — verified with 429 on overflow.
- [x] **Middleware route-pattern backstop** deployed so an unguarded route cannot ship (D88–89, verified 2026-11-29): cookie-presence check over all `/api` + pages, jose JWT verification stays in `requireSession`; `qa/phase7-guard-matrix.ts` **ALL PASS** (14 checks incl. forged-token 401) and `qa/phase3-contract-matrix.ts` 51/51 still gates every deploy.
- [x] **Security headers** configured (D85–87, verified 2026-11-29): 5 security headers on every response via the middleware — X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Permissions-Policy, X-DNS-Prefetch-Control.
- [ ] Session policy reviewed: httpOnly JWT, per-request DB re-verification, expired/deactivated tenants killed mid-session, second super admin exists.
- [ ] Secret rotation drill done for `AUTH_SECRET`, `TURSO_AUTH_TOKEN`, `CRON_SECRET` — no secret values in client bundles, docs, or chat.
- [ ] Password policy: 8-char minimum enforced on all creation/reset paths (API + dialogs), message templated from `PASSWORD_MIN`.
- [ ] QR anti-fraud trail on: deviceId one-per-class-date, distance recording, optional geo-fence, kill-switch reachable (dept + platform).

## 2. Data

- [ ] FK pragma **ON** on live Turso and **zero orphans** — `bun qa/phase3-integrity.ts` passes (17 orphan anti-joins = 0, no duplicate `(university,email)` / `(dept,roll)`, FK cascades enforced).
- [x] **Backup drill passed** — snapshot taken and **restored** into a scratch DB with per-table count verification: `bun scripts/backup-turso.ts` (474 rows / 25 tables + DDL → `db/backups/backup-2026-11-29T01-04-29-039Z.json`) → `bun scripts/restore-turso.ts <snapshot> --target local` → **all 25 tables matched** (2026-11-29, transcript in `agent-ctx/7-b-ops.md`; weekly cadence continues per [runbook §6](deployment-runbook.md#6-backup-drill-procedure)).
- [x] **Restore drill passed** — the restore path was executed end-to-end at least once before launch, not just the backup path (fresh `db/restore-drill.db` bootstrapped from snapshot DDL, batched `INSERT OR REPLACE`, SNAPSHOT vs RESTORED table = 25/25 OK).
- [x] **Demo-tenant seeder shipped** — `scripts/seed-demo-tenant.ts` (idempotent, slug `demo`, `--reset` re-seeds; verified against live Turso 2026-11-29 — [runbook §8](deployment-runbook.md#8-demo-tenant-seeding-for-onboarding)).
- [ ] Turso schema == `prisma/schema.prisma` (both `db:push` and the `qa/create-*-turso.ts` DDL scripts applied; `scripts/sync-indexes.ts` re-run after index changes).
- [ ] Contract matrix green on the production deployment: `bun qa/phase3-contract-matrix.ts` → **51/51 PASS**.
- [ ] Retention sweep verified in production (manual run from System Control returns counters; cron fires at 21:00 UTC daily).

## 3. Quality

- [ ] `bun run lint` — **0 warnings**.
- [ ] `tsc` / build — **0 errors** (build already fails on type errors by config).
- [ ] Contract matrix **PASS** (re-run after the final code freeze commit).
- [x] Load tests executed — typical + peak profiles (**Executed 2026-11-29**: `bun scripts/load-test.ts --scenario both`, report: `qa/phase7-load-report.md`). The D93–95 fixes landed off the first runs (2 serialization root causes + hot-read TTL cache): portal p50 7577→8 ms, typical throughput 4.4×, peak timeouts 74%→0.1%.
- [ ] **Production re-measure of load tests** — p95 within target (page interactive < 2 s on mid-range mobile). First-run sandbox numbers: API p95 7.9–10.5 s (remote-Turso latency dominates), peak 50×40 saturated the dev server; gate stays open pending a production-build rerun (script warns, never fails).
- [ ] `dev.log` review clean on the final local pass; zero console errors on all golden paths.

## 4. Product

- [ ] All 4 roles browser-verified on **golden paths**:
  - [ ] **Student:** login (slug + ID + roll) → routine → Scan QR check-in → assignment submit → result + transcript print → alert sounds.
  - [ ] **Teacher:** login → attendance mark + QR window → class change → assignment grade → exam marks sheet → notice post.
  - [ ] **Dept admin:** add teacher/student (incl. CSV import) → build routine (manual + Smart Timetable Generator apply) → exam publish → notices → report sheets.
  - [ ] **Super admin:** university create + staff provisioning → plan cap 409 → invoice create → mark-paid (extends expiry) → retention sweep → broadcast.
- [ ] **PWA installable** (manifest + service worker; install prompt on Android/desktop; offline.html served when disconnected).
- [ ] **Notifications:** sound per category + web push subscribed and delivered end-to-end; while-you-were-away digest shows.
- [ ] **Bengali/English complete** for the shell + every new tab (toggle → whole shell translates, `<html lang>` syncs, reload persists).
- [ ] **Help Center + onboarding tour** present for all roles; tour replay works from Help Center.

## 5. Docs

- [x] Admin manual shipped → [docs/admin-manual.md](admin-manual.md).
- [x] Teacher/student guides shipped → [docs/teacher-student-guides.md](teacher-student-guides.md).
- [x] Deployment runbook shipped → [docs/deployment-runbook.md](deployment-runbook.md).
- [x] Beta onboarding pack shipped → [docs/beta-onboarding.md](beta-onboarding.md).
- [ ] **Beta feedback form ready** (10 questions, see [beta-onboarding §6](beta-onboarding.md#6-feedback-form-10-questions)) and support channel staffed.

## 6. Launch day

- [ ] **Vercel production deploy** green from the release tag; env vars verified present (names only: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `AUTH_SECRET`, `CRON_SECRET`).
- [ ] **Custom domain DNS** pointed at Vercel; HTTPS issued; portal URL + university slugs load.
- [ ] **Turso prod DB snapshot taken pre-launch** (snapshot naming: `universityhub-YYYYMMDD-HHMM-pre-launch`).
- [ ] **Monitoring plan running:**
  - dev/ops log watch (`dev.log` locally, Vercel logs in prod — expect **no** `[db] TURSO env vars not set` line);
  - Vercel Cron executions visible for `/api/maintenance/cleanup`;
  - **weekly KPI snapshot** (table below) captured every Friday into the ops log.
- [ ] Rollback ready: last-good deployment identified in Vercel; restore procedure rehearsed (runbook §7).
- [ ] Support channel announced to beta departments with escalation path (beta-onboarding §7).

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
