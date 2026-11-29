/** Phase 6 (D79-82): create Exam / ExamMark / Invoice tables on Turso
 *  directly (db:push targets the local SQLite file; the running app uses
 *  the Turso driver adapter). Idempotent — safe to re-run.
 *  Run: bun qa/create-phase6-turso.ts
 */
import { createClient } from "@libsql/client";
import fs from "node:fs";

const env = fs.readFileSync("/home/z/my-project/qa/env.master", "utf8");
const url = env.match(/TURSO_DATABASE_URL=(.+)/)?.[1]?.trim() ?? "";
const token = env.match(/TURSO_AUTH_TOKEN=(.+)/)?.[1]?.trim() ?? "";

if (!url || !token) {
  console.error("TURSO env vars missing from qa/env.master");
  process.exit(1);
}

const client = createClient({ url, authToken: token });

await client.batch(
  [
    `CREATE TABLE IF NOT EXISTS "Exam" (
  "id" TEXT PRIMARY KEY,
  "departmentId" TEXT NOT NULL,
  "courseId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "examType" TEXT NOT NULL DEFAULT 'final',
  "examDate" TEXT NOT NULL,
  "startTime" TEXT,
  "durationMin" INTEGER,
  "room" TEXT,
  "maxMarks" REAL NOT NULL DEFAULT 100,
  "status" TEXT NOT NULL DEFAULT 'scheduled',
  "createdBy" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "Exam_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Exam_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE
)`,
    `CREATE TABLE IF NOT EXISTS "ExamMark" (
  "id" TEXT PRIMARY KEY,
  "examId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "marks" REAL NOT NULL,
  "maxMarks" REAL NOT NULL DEFAULT 100,
  "grade" TEXT,
  "remarks" TEXT,
  "enteredBy" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "ExamMark_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ExamMark_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
)`,
    `CREATE TABLE IF NOT EXISTS "Invoice" (
  "id" TEXT PRIMARY KEY,
  "universityId" TEXT NOT NULL,
  "planId" TEXT,
  "number" TEXT NOT NULL,
  "amount" REAL NOT NULL,
  "periodStart" DATETIME,
  "periodEnd" DATETIME,
  "issueDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "dueDate" DATETIME,
  "status" TEXT NOT NULL DEFAULT 'open',
  "paidAt" DATETIME,
  "method" TEXT,
  "note" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "Invoice_universityId_fkey" FOREIGN KEY ("universityId") REFERENCES "University"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Invoice_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE SET NULL ON UPDATE CASCADE
)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "Invoice_number_key" ON "Invoice"("number")`,
    `CREATE INDEX IF NOT EXISTS "Invoice_universityId_status_idx" ON "Invoice"("universityId", "status")`,
    `CREATE INDEX IF NOT EXISTS "Invoice_status_dueDate_idx" ON "Invoice"("status", "dueDate")`,
    `CREATE INDEX IF NOT EXISTS "Exam_departmentId_examDate_idx" ON "Exam"("departmentId", "examDate")`,
    `CREATE INDEX IF NOT EXISTS "Exam_courseId_examType_idx" ON "Exam"("courseId", "examType")`,
    `CREATE INDEX IF NOT EXISTS "Exam_status_idx" ON "Exam"("status")`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "ExamMark_examId_studentId_key" ON "ExamMark"("examId", "studentId")`,
    `CREATE INDEX IF NOT EXISTS "ExamMark_studentId_idx" ON "ExamMark"("studentId")`,
  ],
  "write"
);

for (const t of ["Exam", "ExamMark", "Invoice"]) {
  const check = await client.execute(
    "SELECT name FROM sqlite_master WHERE type='table' AND name = ?",
    [t]
  );
  console.log(
    check.rows.length > 0
      ? `OK: ${t} exists on Turso`
      : `MISSING: ${t}`
  );
}
process.exit(0);
