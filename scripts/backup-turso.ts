/**
 * UniversityHub — Turso full-database backup (Phase 7, D90-95)
 *
 * Connects to Turso using the qa/env.master credentials (falls back to
 * process.env / .env) and snapshots EVERY application table into ONE JSON
 * file under db/backups/:
 *
 *   { createdAt, url (host only, no token), schema: { Name: "<CREATE TABLE>" },
 *     tables: { Name: { count, rows: [...] } } }
 *
 * Rows are fetched in LIMIT/OFFSET chunks of 500 to stay memory-safe.
 * The snapshot is self-contained: the per-table DDL captured from
 * sqlite_master lets scripts/restore-turso.ts recreate tables in a fresh
 * local file DB (the restore drill) without any other dependency.
 *
 * Usage:  bun scripts/backup-turso.ts
 * Output: db/backups/backup-<UTC timestamp>.json
 */
import { createClient, type Client, type ResultSet } from "@libsql/client";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "fs";
import path from "path";

/* ------------------------------------------------------------------ */
/* Credentials: qa/env.master first, then process.env (.env via bun).  */
/* ------------------------------------------------------------------ */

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
    console.warn("[backup] qa/env.master not found — falling back to process.env");
  }
  return out;
}

const envMaster = loadEnvMaster();
const url = envMaster.TURSO_DATABASE_URL || process.env.TURSO_DATABASE_URL;
const authToken = envMaster.TURSO_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN;

if (!url || !authToken) {
  console.error("[backup] Missing TURSO_DATABASE_URL / TURSO_AUTH_TOKEN (qa/env.master and process.env)");
  process.exit(1);
}

/** Strip the scheme and any query string — never persist the auth token. */
function hostOnly(dbUrl: string): string {
  return dbUrl
    .replace(/^libsql:\/\//, "")
    .replace(/^https?:\/\//, "")
    .replace(/^file:/, "")
    .split("?")[0]
    .replace(/\/+$/, "");
}

/* ------------------------------------------------------------------ */
/* Table inventory — every Prisma model (canonical backup order).      */
/* ------------------------------------------------------------------ */

const TABLES = [
  "University", "Plan", "Department", "User", "Program", "Course", "Room",
  "TimeSlot", "Schedule", "ScheduleChange", "Notice", "Notification",
  "Attendance", "AttendanceSession", "Assignment", "AssignmentSubmission",
  "Result", "AuditLog", "SiteSettings", "AcademicCalendar", "PushSubscription",
  "PlatformSetting", "Exam", "ExamMark", "Invoice",
] as const;

const CHUNK = 500; // rows per SELECT — bounded memory per table

/** libsql Row is array-like — rebuild named objects via rs.columns. */
function rowsToObjects(rs: ResultSet): Record<string, unknown>[] {
  return rs.rows.map((row) =>
    Object.fromEntries(rs.columns.map((col, i) => [col, sanitize(row[i])]))
  );
}

/** JSON cannot carry bigint — normalize the (unlikely) edge values. */
function sanitize(v: unknown): unknown {
  if (typeof v === "bigint") return Number(v);
  if (v instanceof Uint8Array || v instanceof ArrayBuffer) {
    return Buffer.from(v as Uint8Array).toString("base64");
  }
  return v;
}

async function fetchTable(client: Client, table: string) {
  const countRs = await client.execute({ sql: `SELECT COUNT(*) AS n FROM "${table}"`, args: [] });
  const count = Number(countRs.rows[0][0]);

  const rows: Record<string, unknown>[] = [];
  for (let offset = 0; offset < count; offset += CHUNK) {
    const rs = await client.execute({
      sql: `SELECT * FROM "${table}" LIMIT ${CHUNK} OFFSET ${offset}`,
      args: [],
    });
    rows.push(...rowsToObjects(rs));
    if (rs.rows.length < CHUNK) break; // defensive — count should govern
  }
  if (rows.length !== count) {
    console.warn(`[backup] ${table}: fetched ${rows.length} rows but COUNT said ${count}`);
  }
  return { count, rows };
}

/** Capture CREATE TABLE (sqlite_master) so restore can bootstrap a fresh DB. */
async function captureSchema(client: Client): Promise<Record<string, string>> {
  const rs = await client.execute({
    sql: `SELECT name, sql FROM sqlite_master
          WHERE type = 'table' AND sql IS NOT NULL
            AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_prisma_%'`,
    args: [],
  });
  const ddl: Record<string, string> = {};
  for (const row of rs.rows) {
    const name = String(row[0]);
    if ((TABLES as readonly string[]).includes(name)) {
      ddl[name] = String(row[1]);
    }
  }
  return ddl;
}

async function main() {
  const client = createClient({ url, authToken });

  const backupsDir = path.join(process.cwd(), "db", "backups");
  mkdirSync(backupsDir, { recursive: true });

  console.log(`[backup] Snapshotting ${hostOnly(url)} (${TABLES.length} tables, chunk=${CHUNK})\n`);

  const started = Date.now();
  const tables: Record<string, { count: number; rows: Record<string, unknown>[] }> = {};

  console.log("TABLE                 ROWS      FETCHED");
  console.log("--------------------  --------  --------");
  let totalRows = 0;
  for (const t of TABLES) {
    const { count, rows } = await fetchTable(client, t);
    tables[t] = { count, rows };
    totalRows += rows.length;
    console.log(`${t.padEnd(20)}  ${String(count).padStart(8)}  ${String(rows.length).padStart(8)}`);
  }

  const schema = await captureSchema(client);
  const snapshot = {
    createdAt: new Date().toISOString(),
    url: hostOnly(url),
    schema,
    tables,
  };

  const stamp = new Date().toISOString().replace(/[:.]/g, "-"); // filesystem-safe UTC timestamp
  const file = path.join(backupsDir, `backup-${stamp}.json`);
  writeFileSync(file, JSON.stringify(snapshot), { encoding: "utf8" });

  const sizeMb = (statSync(file).size / (1024 * 1024)).toFixed(2);
  console.log("----------------------------------------------------------------------");
  console.log(`Total rows: ${totalRows} across ${Object.keys(tables).length} tables`);
  console.log(`Schema DDL captured for ${Object.keys(schema).length} tables`);
  console.log(`Snapshot: ${file} (${sizeMb} MB) in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  console.log("[backup] Done — live Turso was only READ; nothing was modified.");

  client.close();
}

main().catch((e) => {
  console.error("[backup] FAILED:", e);
  process.exit(1);
});
