import { PrismaClient } from "@prisma/client";
import { PrismaLibSQL } from "@prisma/adapter-libsql";

const globalForDb = globalThis as unknown as {
 prisma: PrismaClient | undefined;
};

function createPrismaClient(): PrismaClient {
 const tursoUrl = process.env.TURSO_DATABASE_URL;
 const tursoToken = process.env.TURSO_AUTH_TOKEN;

 // Production path: connect to Turso (LibSQL) cloud database via driver adapter
 if (tursoUrl && tursoToken) {
 const adapter = new PrismaLibSQL({
 url: tursoUrl,
 authToken: tursoToken,
 });
 return new PrismaClient({ adapter });
 }

 // Fallback: local SQLite file (development). In production the FS is
 // ephemeral — writes would silently vanish per invocation, so refuse to
 // boot on a misconfigured deployment instead of serving a fake DB.
 if (process.env.NODE_ENV === "production") {
 throw new Error(
 "[db] TURSO_DATABASE_URL / TURSO_AUTH_TOKEN are not configured — refusing to fall back to ephemeral local SQLite in production"
 );
 }
 console.warn(
 "[db] TURSO env vars not set — falling back to local SQLite file (dev only)."
 );
 return new PrismaClient();
}

/**
 * Model delegates the CURRENT schema guarantees. `prisma generate` running
 * while a dev server is up used to leave a STALE client in globalThis: the
 * cached PrismaClient kept delegates that predated the new models
 * (db.exam === undefined → every new route 500s). The cache is probed
 * against the delegate list.
 *
 * D93-95 load-test findings drove the current design:
 * 1. A client built from a require-cache-busted "fresh" class SERIALIZED
 *    queries (~175 ms each, one-at-a-time) while the statically imported
 *    client runs truly parallel (10 queries ≈ 95 ms). The rebuild-on-probe
 *    mechanism was therefore removed entirely.
 * 2. A dev-mode middleware sandbox running jose.jwtVerify serialized the
 *    whole server (see src/middleware.ts).
 *
 * So: the probe below only WARNS — it never rebuilds. After
 * `prisma generate`, restart the dev server (documented in
 * docs/deployment-runbook.md) to pick up the new client.
 */
const REQUIRED_MODEL_DELEGATES = ["exam", "examMark"] as const;

function warnIfClientStale(client: PrismaClient): void {
 const missing = REQUIRED_MODEL_DELEGATES.filter(
 (m) => (client as unknown as Record<string, unknown>)[m] === undefined
 );
 if (missing.length > 0) {
 console.warn(
 `[db] cached PrismaClient predates the generated schema (missing: ${missing.join(", ")}) — restart the dev server to pick up the new client`
 );
 }
}

export const db: PrismaClient = (() => {
 if (globalForDb.prisma) {
 warnIfClientStale(globalForDb.prisma);
 return globalForDb.prisma;
 }
 const client = createPrismaClient();
 if (process.env.NODE_ENV !== "production") {
 globalForDb.prisma = client;
 }
 return client;
})();
