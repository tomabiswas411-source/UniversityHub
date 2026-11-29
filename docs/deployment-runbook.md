# UniversityHub — Deployment Runbook

**Version:** v0.9.0 · 2026-11-29 · owner: platform team
Companions: [Admin Manual](admin-manual.md) · [Launch Checklist](launch-checklist.md)

> Rule of thumb: **every command below was verified against this repo.** All Phase-7 tooling referenced here (middleware backstop + security headers, backup/restore drills, demo-tenant seeder, load tests) shipped and was verified 2026-11-29 — nothing below is aspirational.

---

## 1. Environment variables (names + purpose — never commit or print values)

| Name | Set where | Purpose |
|---|---|---|
| `DATABASE_URL` | local `.env` | Prisma datasource URL for the **local SQLite dev database** (`prisma db push`, local fallback). Never used as the production data store. |
| `TURSO_DATABASE_URL` | local `.env` (dev) + Vercel (prod) | LibSQL/Turso connection URL — the real multi-tenant database the running app uses via the driver adapter. |
| `TURSO_AUTH_TOKEN` | local `.env` (dev) + Vercel (prod) | Auth token for the Turso connection above. |
| `AUTH_SECRET` | local `.env` (dev) + Vercel (prod) | Signing secret for the httpOnly JWT session cookies. |
| `CRON_SECRET` | Vercel only (optional but recommended) | If set, Vercel Cron sends `Authorization: Bearer $CRON_SECRET` to `/api/maintenance/cleanup` — the primary auth for the retention sweep. Without it, only a logged-in super admin can trigger the sweep. |

Local `.env` currently carries exactly four keys: `DATABASE_URL`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `AUTH_SECRET`. There is a protected master copy at `qa/env.master` used by the watchdog (§3) and the `qa/create-*-turso.ts` scripts. **Rotate secrets via the drill, not by editing docs.**

---

## 2. Local dev

```bash
bun install
bun run db:push        # prisma db push → LOCAL SQLite only
bun run dev            # next dev -p 3000, output tee'd to dev.log
```

- `bun run dev` runs `next dev -p 3000 2>&1 | tee dev.log` — **`dev.log` in the project root is the canonical dev log**; review it at the end of every session (the plan's verification standard).
- Other scripts: `bun run build` (prisma generate + next build, standalone output), `bun run start` (runs the standalone server, logs to `server.log`), `bun run lint`, `bun run db:generate`.
- Dev against local SQLite is **for UI work only** — it starts empty; it is never the tenant database.

---

## 3. Local dev & env-drift guard

The sandbox is known to wipe `.env` down to `DATABASE_URL` alone. When that happens, `src/lib/db.ts` logs:

```
[db] TURSO env vars not set — falling back to local SQLite file (dev only).
```

…and the app silently reads/writes an **empty local SQLite** — data divergence while everything "looks fine". (In production the same condition is a hard startup refusal instead: the app will not run without the Turso pair.)

**Symptom checklist:** login works but shows no universities; freshly created data vanishes; the guard line appears at the top of `dev.log`.

**Restore procedure (manual — same steps the automated watchdog runs):**

```bash
# 1. Restore .env from the protected master copy
cp qa/env.master .env

# 2. Kill the dev server running against the wrong DB
pkill -f "next dev"

# 3. Restart detached, logging to dev.log
setsid bash -c 'exec bun run dev 2>&1 | tee dev.log' >/dev/null 2>&1 </dev/null &
sleep 10

# 4. Confirm the guard line is GONE from the fresh dev.log
```

**Automated option:** `qa/env-watchdog.sh` loops every 30 s, restores `.env` from `qa/env.master` when `TURSO_AUTH_TOKEN` disappears, restarts the dev server exactly as above, and logs to `qa/watchdog.log`. Run it in a terminal during long dev sessions on the sandbox.

**Monday habit (from the plan's risk register):** check that `.env` still has all four keys before starting the week.

---

## 4. Turso — schema changes

`bun run db:push` targets the **local SQLite file only**; the running app talks to Turso through the driver adapter. So **every schema change must be applied twice**:

1. **Local:** `bun run db:push` (updates `prisma/schema.prisma` → local SQLite).
2. **Turso:** run/write an idempotent DDL script (`CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`, never `DROP` on live).

**Existing Turso DDL/migration scripts (the pattern to copy):**

| Script | What it creates | Env source |
|---|---|---|
| `scripts/apply-schema-turso.ts` | **Full schema apply — DESTRUCTIVE (drops all tables first, then creates in FK order).** Bootstrap/new-environment only, never on live data. | `process.env.TURSO_*` |
| `scripts/add-attendance-turso.ts` | `Attendance` table (incremental, idempotent) | `process.env.TURSO_*` |
| `scripts/add-geo-attendance-turso.ts` | Geo-fence + anti-fraud columns (`Attendance.deviceId/distanceM`, `AttendanceSession.geoLat/geoLng/geoRadiusM`, unique `(scheduleId, date, deviceId)`) | `process.env.TURSO_*` |
| `scripts/create-attendance-session-turso.ts` | `AttendanceSession` table (QR check-in sessions) | `process.env.TURSO_*` |
| `scripts/sync-indexes.ts` | Idempotent index sync (schema index additions) | `process.env.TURSO_*` |
| `qa/create-auditlog-turso.ts` | `AuditLog` table | reads `qa/env.master` directly |
| `qa/create-submission-turso.ts` | `AssignmentSubmission` table | reads `qa/env.master` directly |
| `qa/create-phase6-turso.ts` | `Exam` / `ExamMark` / `Invoice` tables | reads `qa/env.master` directly |

**Pattern for a new model:** add it to `prisma/schema.prisma` → `bun run db:push` → copy the nearest `qa/create-*-turso.ts`, write the matching `CREATE TABLE IF NOT EXISTS` (+ indexes/FKs) → run it → verify with `qa/phase3-integrity.ts` (FK pragma + orphan anti-joins) still passes.

---

## 5. Vercel deploy

1. **Import the repo** on Vercel; framework preset **Next.js** (auto-detected). The build already produces standalone output (`bun run build` handles the static/server copy).
2. **Set env vars** (Project → Settings → Environment Variables): `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `AUTH_SECRET`, and `CRON_SECRET` for the cron bearer auth. (`DATABASE_URL` stays a local-only concern; production hard-refuses the SQLite fallback by design.)
3. **Cron** — `vercel.json` (verified in repo):
   ```json
   { "crons": [{ "path": "/api/maintenance/cleanup", "schedule": "0 21 * * *" }] }
   ```
   → the **retention sweep runs daily at 21:00 UTC** (03:00 Asia/Dhaka), authorized by `Authorization: Bearer $CRON_SECRET`. A super admin can also trigger it manually from System Control.
4. After the first deploy: smoke the golden paths (login per role, one attendance mark, one notice) and confirm `dev.log`-equivalent (Vercel logs) show **no** `[db] TURSO env vars not set` line — in production that condition refuses to start, so its absence plus a working login is the check.

---

## 6. Backup drill procedure

- **Tooling (shipped D90–92, verified 2026-11-29):** `scripts/backup-turso.ts` snapshots **every** application table (25 tables, chunked LIMIT/OFFSET-500 reads) plus each table's `CREATE` DDL into one self-contained JSON file — **live Turso is only ever READ** (verified: 474 rows / 25 tables in 7.5 s → `db/backups/backup-2026-11-29T01-04-29-039Z.json`, 0.21 MB). Per-table counts are printed on completion; `db/backups/` is gitignored.

  ```bash
  bun scripts/backup-turso.ts   # credentials from qa/env.master, falls back to .env
  ```

- **Cadence:** weekly (Fri, alongside deploy) **+ before every risky change** (DDL on live Turso, plan-cap migrations, bulk imports, deletion sweeps with new rules).
- **Snapshot naming (as produced by the script):** `db/backups/backup-<UTC-timestamp>.json` — e.g. `backup-2026-11-29T01-04-29-039Z.json`. Copy/rename with a label when the snapshot guards a specific change (`pre-ddl`, `pre-import`, `pre-phase7`). Snapshots carry **no credentials** (DB host only) and never contain the auth token.
- **Drill = backup + restore proven**, not backup alone: after each backup, run the restore path (§7) into a scratch local DB and verify per-table counts — the restore script prints a SNAPSHOT vs RESTORED table and exits non-zero on any mismatch.

---

## 7. Restore procedure

- **Shipped (D90–92), drill verified 2026-11-29:**

  ```bash
  bun scripts/restore-turso.ts db/backups/backup-<ts>.json --target local
  ```

  Replays a snapshot into the scratch local SQLite file `db/restore-drill.db` (override with `RESTORE_TARGET_URL`): creates missing tables from the snapshot DDL (never drops), **refuses non-empty targets** unless `--force` (which truncates via `DELETE`, children first), inserts parents-before-children in batches of 100 parameterized `INSERT OR REPLACE`, then verifies per-table counts — verified run: **all 25 tables matched** (474 rows). `--target remote` restores the live Turso with the same guards; `--force` against remote deletes every snapshot-table row first — last resort only; **never** wipe live Turso as a "fix" (the drill target is always the local scratch DB).
- **Live-Turso recovery (beyond the drill):**
  1. Never "fix" a corrupted live DB in place — restore into a fresh Turso database from the snapshot.
  2. If rebuilding from scratch instead: `scripts/apply-schema-turso.ts` (**drops everything**) → `bun scripts/seed.ts` only for a demo environment.
  3. Point `TURSO_DATABASE_URL` at the restored database, redeploy/restart, and verify with `qa/phase3-integrity.ts` (FK pragma ON, zero orphans) + System Control health counts.

---

## 8. Demo-tenant seeding for onboarding

**Existing (destructive — dev/demo environments only):**

```bash
bun scripts/seed.ts
```

- **Wipes ALL data first** (plans, universities, users, everything), then reseeds: the 4 plans (Free/Basic/Standard/Premium with caps), a demo university (**University of Rajshahi**, slug `ru`) with ICE / CSE / MATH departments, programs/courses/rooms/slots/routines, staff accounts (`admin@universityhub.com` super admin; `head.ice@ru.ac.bd`, `head.cse@ru.ac.bd`, `head.math@ru.ac.bd` dept admins), teachers, and students with ID-number + roll logins.
- Demo passwords are constants at the top of `scripts/seed.ts` — they live in source, are demo-only, and must never be reused on a production tenant. Hand them to beta admins only through the secure channel (§ beta onboarding).
- Works against Turso when `TURSO_DATABASE_URL`/`TURSO_AUTH_TOKEN` are set (with its own fallback warning if not).

**Shipped (D92, verified against live Turso 2026-11-29):** `scripts/seed-demo-tenant.ts` — a non-destructive, **idempotent** per-tenant seeder for onboarding a new beta department on the live instance:

```bash
bun scripts/seed-demo-tenant.ts          # no-op when slug "demo" exists → "exists — skipping"
bun scripts/seed-demo-tenant.ts --reset  # FK-safe university-scoped delete of the demo tenant, then re-seed
```

- Seeds University **"Demo University"** (slug `demo`, cheapest active plan or a created "Demo Free" fallback) with department **CSE**, 1 dept_admin + 2 teachers + 12 students (`demo001`–`demo012`, ID = roll), program BSc (8 semesters), courses `DEM-101..104`, 2 rooms, 6 time slots (one break), **10 conflict-free schedules** (teacher/room/batch overlap-checked before every create), 3 notices, attendance for the last 5 weekdays tied to real schedules, SiteSettings and an AuditLog `import` row.
- Demo logins (bcrypt-hashed, demo-only constants): dept_admin `head.demo@demo.edu` / `Demo@2025` (staff login), teachers `teacher1.demo@demo.edu` / `teacher2.demo@demo.edu` (both `Demo@2025`); students via `/api/auth/student-login` `{ universitySlug: "demo", studentIdNumber: "demo001", rollNumber: "demo001" }`.
- The deletes in `--reset` are scoped strictly to the demo university — no other tenant's data is ever touched.

---

## 9. Rate limits + middleware backstop

**Rate limits (shipped, in `src/lib/api-helpers.ts` — in-memory sliding window, default 10 / 5 min, 429 "Too many attempts. Try again in a few minutes."):**

| Surface | Limit |
|---|---|
| Staff login (`/api/auth/login`) | 10 / 5 min per `ip:email` |
| Student login (`/api/auth/student-login`) | 10 / 5 min per `ip+ID`, plus 30 / 5 min per IP global |
| Ask Hub (`/api/ai/ask`) | 12 / 5 min per user |
| AI Draft (`/api/ai/compose`) | 15 / 5 min per user |
| Billing remind (`/api/billing/remind`) | rate-limited per user |

**Middleware backstop (shipped D88–89, verified 2026-11-29):** `middleware.ts` runs on all `/api` routes + pages (matcher excludes only Next internals/static assets) and does two cheap jobs — a cookie-**presence** check on the protected API prefixes (no `uh_session` cookie → 401 in ms, before any route code runs) and 5 security headers on every response (X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Permissions-Policy, X-DNS-Prefetch-Control). jose JWT verification deliberately stays in `requireSession` (why: §13). The per-route `requireSession`/`requireRole` guards remain the authorization layer, verified by `qa/phase3-contract-matrix.ts` (51/51) + `qa/phase7-guard-matrix.ts` (ALL PASS, 14 checks).

---

## 10. Rollback

- **Vercel instant rollback:** Project → Deployments → ⋯ on the last known-good deployment → *Promote to Production* / *Instant Rollback*. Propagation is seconds-to-minutes, no rebuild.
- **When to use:** new deploy breaks a golden path; a schema/DDL mismatch slipped out (code expects a table Turso lacks); a bad config/env change.
- **Caveats:** rollback reverts **code, not data** — if the bad deploy already ran DDL or wrote rows, repair the DB (snapshot + restore, §6–7) rather than trusting code rollback alone. Keep the last-good deployment noted in the Friday ops log.

---

## 11. Known operational limits

| Limit | Detail |
|---|---|
| In-memory rate limits | Counters live per server instance — a multi-instance deployment gets N× the stated limits, and a restart clears buckets. Fine at beta scale; revisit with a shared store before scale-up. |
| 200-invoice page | `GET /api/billing/invoices` is hard-capped at `take: 200` rows per fetch; summary tiles always aggregate the full set. Filter by university/status rather than expecting deep pagination. |
| Local SQLite is dev-only | The Turso-less fallback exists so dev never blocks, but it is empty, ephemeral, and refused outright in production. Any "data disappeared" report in dev → §3 env-drift procedure first. |
| Assignment files ride as data URLs | Submissions are ≤ 2 MB, doc/image/zip only — there is no object store in this deployment. |
| Broadcast & QR cost guards | Broadcasts are batched (no silent 2000-cap); QR windows are single-row sessions with a supersede + absent-sweep design. |

---

## 12. Load test (typical + peak)

```bash
bun scripts/load-test.ts --scenario both    # or --scenario typical | peak
```

- Pure-fetch script, **no new dependencies**. Scenarios: **typical** 10 workers × 20 requests (200 total) and **peak** 50 workers × 40 requests (2000 total), round-robined over `GET /`, `GET /api/portal`, `GET /api/manage/overview`, `GET /api/search?q=ice`.
- The dept-admin session cookie is seeded with **ONE** login (`head.ice@ru.ac.bd`) up front and reused everywhere — login is rate-limited (10/5 min per ip:email) and is deliberately never part of the loop. Cookie-less API calls are edge-gated by the middleware (401 in ms) and would measure the gate, not the app.
- Metrics per endpoint: count / p50 / p95 / max / errors / 429s + overall req/s. p95 > 2000 ms and error rate > 1% are **warnings, never failures**. Long peak runs resume across chunks via the durable per-request state in `qa/peak-samples.jsonl` (the sandbox kills long-lived processes; a re-run skips already-recorded requests).
- Results dump to `qa/phase7-load-results.json` (machine-readable) and `qa/phase7-load-report.md` (human report with findings). Verified runs 2026-11-29: typical 200/200 OK (API p95 7.9–10.5 s on the sandbox dev server — remote-Turso latency dominates); peak 50×40 saturated the dev server (mass 20 s client timeouts) — see the report before drawing conclusions. (Those were the pre-fix first runs; the D93–95 serialization fixes and re-run numbers are in §13.)

---

## 13. Performance findings (D93–95)

The first D93–95 load runs exposed two systemic serialization root causes — both fixed 2026-11-29 (narrative + re-run numbers: `qa/phase7-load-report.md`):

1. **`src/lib/db.ts` per-request client rebuild removed.** The Prisma client was rebuilt on every request (per-request cache-bust), driving ~2 GB OOM and 7.3 s parallel page loads; it is a singleton again. **After every `prisma generate`, restart the dev server** so the running process picks up the regenerated client.
2. **`jose.jwtVerify` removed from the middleware (edge) sandbox.** JWT verification inside the dev-mode middleware serialized the whole server behind one queue; the middleware now does cookie-presence only (§9) and full verification stays in `requireSession`.

Hot reads are served through the TTL cache `src/lib/read-cache.ts` — single-flight refills (stampede guard) + mutation invalidation (manage/admin/timetable writes bust it). Standing rule: **after `prisma generate`, restart the dev server.**
