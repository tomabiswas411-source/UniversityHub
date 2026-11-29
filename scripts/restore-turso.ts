/**
 * UniversityHub — snapshot restore (Phase 7, D90-95)
 *
 * Restores a snapshot produced by scripts/backup-turso.ts into a target
 * libsql database. SAFETY RULES:
 *   • Every target table is verified EMPTY before any insert. If a table
 *     already holds rows the restore REFUSES — unless `--force` is given,
 *     in which case the table is truncated first via `DELETE FROM`.
 *   • The live Turso must never be wiped during drills: pass
 *     `--target local` to restore into a scratch local file DB instead.
 *
 * Targets:
 *   --target remote  Turso from qa/env.master (default)
 *   --target local   file:/home/z/my-project/db/restore-drill.db
 *                    (override with RESTORE_TARGET_URL env)
 *
 * Rows are inserted in batches of 100 statements via client.batch(...,"write")
 * using parameterized `INSERT OR REPLACE`. Missing tables are created from
 * the DDL captured inside the snapshot (never dropped).
 *
 * Usage:
 *   bun scripts/restore-turso.ts db/backups/backup-XXX.json --target local
 *   bun scripts/restore-turso.ts db/backups/backup-XXX.json --target remote [--force]
 */
import { createClient, type Client, type InStatement } from "@libsql/client";
import { readFileSync } from "fs";
import path from "path";

/* ------------------------------------------------------------------ */
/* Snapshot types                                                      */
/* ------------------------------------------------------------------ */

interface SnapshotRow {
  [column: string]: unknown;
}
interface Snapshot {
  createdAt: string;
  url: string;
  schema: Record<string, string>;
  tables: Record<string, { count: number; rows: SnapshotRow[] }>;
}

/* ------------------------------------------------------------------ */
/* Argv / target parsing                                               */
/* ------------------------------------------------------------------ */

const argv = process.argv.slice(2);
const flags = new Set(argv.filter((a) => a.startsWith("--")));
const positional = argv.filter((a) => !a.startsWith("--"));
const snapshotPath = positional[0];

if (!snapshotPath) {
  console.error("Usage: bun scripts/restore-turso.ts <snapshot.json> [--target local|remote] [--force]");
  process.exit(1);
}
const targetIdx = argv.indexOf("--target");
const target = targetIdx >= 0 ? (argv[targetIdx + 1] ?? "remote") : "remote";
const force = flags.has("--force");

function loadEnvMaster(): Record<string, string> {
  const file = path.join(process.cwd(), "qa", "env.master");
  const out: Record<string, string> = {};
  try {
    const raw = readFileSync(file, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && !line.trim().startsWith("#")) out[m[1]] = m[2].trim();
    }
  } catch {
    /* fall through to process.env */
  }
  return out;
}

const envMaster = loadEnvMaster();
const remoteUrl = envMaster.TURSO_DATABASE_URL || process.env.TURSO_DATABASE_URL;
const remoteToken = envMaster.TURSO_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN;

const LOCAL_URL = process.env.RESTORE_TARGET_URL || "file:/home/z/my-project/db/restore-drill.db";

if (target === "remote" && (!remoteUrl || !remoteToken)) {
  console.error("[restore] Remote target requested but TURSO credentials missing");
  process.exit(1);
}

const targetUrl = target === "local" ? LOCAL_URL : remoteUrl!;
const targetAuthToken = target === "local" ? undefined : remoteToken!;

function hostOnly(dbUrl: string): string {
  return dbUrl
    .replace(/^libsql:\/\//, "")
    .replace(/^https?:\/\//, "")
    .replace(/^file:/, "file:")
    .split("?")[0];
}

/* ------------------------------------------------------------------ */
/* Restore                                                             */
/* ------------------------------------------------------------------ */

const BATCH = 100; // statements per client.batch — matches the drill spec

/**
 * FK-dependency order (parents first) — libsql enforces FOREIGN KEY
 * constraints, so inserts must create parent rows before children.
 * DELETEs (the --force truncate) run in the REVERSE of this order.
 */
const RESTORE_ORDER = [
  "Plan", "University", "Department", "Program", "User", "Course", "Room",
  "TimeSlot", "Schedule", "ScheduleChange", "Notice", "Notification",
  "Attendance", "AttendanceSession", "Assignment", "AssignmentSubmission",
  "Result", "AuditLog", "SiteSettings", "AcademicCalendar", "PushSubscription",
  "PlatformSetting", "Exam", "ExamMark", "Invoice",
];

function insertStatements(table: string, rows: SnapshotRow[]): InStatement[] {
  // Column set = union of keys across the rows (snapshot rows are Prisma
  // SELECT * shapes, so normally identical; union is just defensive).
  const cols: string[] = [];
  for (const r of rows) {
    for (const k of Object.keys(r)) if (!cols.includes(k)) cols.push(k);
  }
  const colList = cols.map((c) => `"${c}"`).join(", ");
  const placeholders = cols.map(() => "?").join(", ");
  return rows.map((row) => ({
    sql: `INSERT OR REPLACE INTO "${table}" (${colList}) VALUES (${placeholders})`,
    args: cols.map((c) => (row[c] === undefined ? null : row[c]) as string | number | null),
  }));
}

async function main() {
  console.log(`[restore] Snapshot: ${snapshotPath}`);
  console.log(`[restore] Target  : ${hostOnly(targetUrl)} (${target})${force ? " [FORCE]" : ""}`);
  if (target === "remote" && force) {
    console.warn("[restore] WARNING: --force against the REMOTE Turso will DELETE every row in every snapshot table.");
  }
  if (target !== "local" && target !== "remote") {
    console.error(`[restore] Unknown target "${target}" — use local|remote`);
    process.exit(1);
  }

  const snap = JSON.parse(readFileSync(path.resolve(snapshotPath), "utf8")) as Snapshot;
  const tableNames = Object.keys(snap.tables);
  console.log(`[restore] Snapshot created ${snap.createdAt} from ${snap.url} — ${tableNames.length} tables\n`);

  const client: Client = createClient(
    target === "local" ? { url: targetUrl } : { url: targetUrl, authToken: targetAuthToken }
  );

  // 0) Ensure every snapshot table exists (DDL from the snapshot — CREATE only, never DROP).
  for (const t of tableNames) {
    const existsRs = await client.execute({
      sql: `SELECT name FROM sqlite_master WHERE type='table' AND name = ?`,
      args: [t],
    });
    if (existsRs.rows.length === 0) {
      const ddl = snap.schema?.[t];
      if (!ddl) {
        console.error(`[restore] Table "${t}" missing on target and no DDL in snapshot — aborting`);
        process.exit(1);
      }
      await client.execute({ sql: ddl, args: [] });
      console.log(`[restore] created missing table "${t}" from snapshot DDL`);
    }
  }

  // 1) Empty-check (refuse unless --force, then truncate via DELETE).
  const nonEmpty: { table: string; count: number }[] = [];
  for (const t of tableNames) {
    const rs = await client.execute({ sql: `SELECT COUNT(*) FROM "${t}"`, args: [] });
    const c = Number(rs.rows[0][0]);
    if (c > 0) nonEmpty.push({ table: t, count: c });
  }
  if (nonEmpty.length > 0) {
    console.error("[restore] Target tables are NOT empty:");
    for (const { table, count } of nonEmpty) console.error(`   ${table}: ${count} rows`);
    if (!force) {
      console.error("[restore] REFUSING to restore. Re-run with --force to truncate (DELETE) first.");
      process.exit(1);
    }
    console.log("[restore] --force given — truncating via DELETE (children first) ...");
    for (const t of [...RESTORE_ORDER].reverse()) {
      if (!tableNames.includes(t)) continue;
      await client.execute({ sql: `DELETE FROM "${t}"`, args: [] });
      console.log(`[restore]   DELETE FROM ${t} done`);
    }
  } else {
    console.log("[restore] Empty-check passed — all target tables are empty.");
  }

  // 2) Bulk insert in batches of 100 parameterized INSERT OR REPLACE,
  //    parents before children (RESTORE_ORDER) so FK constraints hold.
  const insertStart = Date.now();
  for (const t of RESTORE_ORDER) {
    if (!tableNames.includes(t)) continue;
    const rows = snap.tables[t].rows ?? [];
    let inserted = 0;
    for (let i = 0; i < rows.length; i += BATCH) {
      const stmts = insertStatements(t, rows.slice(i, i + BATCH));
      if (stmts.length > 0) await client.batch(stmts, "write");
      inserted += stmts.length;
    }
    console.log(`[restore] ${t}: inserted ${inserted}/${snap.tables[t].count} rows`);
  }

  // 3) Verify restored counts match the snapshot per table.
  console.log("\nTABLE                 SNAPSHOT  RESTORED  MATCH");
  console.log("--------------------  --------  --------  -----");
  let mismatches = 0;
  for (const t of tableNames) {
    const rs = await client.execute({ sql: `SELECT COUNT(*) FROM "${t}"`, args: [] });
    const restored = Number(rs.rows[0][0]);
    const expected = snap.tables[t].count;
    const ok = restored === expected;
    if (!ok) mismatches++;
    console.log(
      `${t.padEnd(20)}  ${String(expected).padStart(8)}  ${String(restored).padStart(8)}  ${ok ? "OK" : "MISMATCH"}`
    );
  }
  console.log("----------------------------------------------------------------------");
  console.log(
    mismatches === 0
      ? `[restore] VERIFIED: all ${tableNames.length} tables match the snapshot (insert took ${((Date.now() - insertStart) / 1000).toFixed(1)}s).`
      : `[restore] FAILED: ${mismatches} table(s) do not match the snapshot.`
  );

  client.close();
  if (mismatches > 0) process.exit(1);
}

main().catch((e) => {
  console.error("[restore] FAILED:", e);
  process.exit(1);
});
