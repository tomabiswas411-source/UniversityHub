import { createRequire } from "module";
import path from "path";
import { PrismaClient } from "@prisma/client";
import { PrismaLibSQL } from "@prisma/adapter-libsql";

const globalForDb = globalThis as unknown as {
 prisma: PrismaClient | undefined;
};

/**
 * Load the PrismaClient CLASS freshly from disk, bypassing any module
 * cache. Dev-only hard reload for the "prisma generate ran while the dev
 * server was up" case: the running process keeps the pre-generate class
 * in its module cache, so every client it constructs silently misses the
 * new models (db.exam === undefined). Requiring through Node's loader
 * after clearing the cache always reads the freshly generated files.
 * Returns null when this isn't possible (bundled runtime / production) —
 * callers fall back to the statically imported class.
 */
function loadFreshPrismaClient(
 adapter: PrismaLibSQL | undefined
): PrismaClient | null {
 if (process.env.NODE_ENV === "production") return null;
 try {
 const nodeRequire = createRequire(path.join(process.cwd(), "package.json"));
 for (const key of Object.keys(nodeRequire.cache)) {
 if (key.includes(".prisma/client") || key.includes("@prisma/client")) {
 delete nodeRequire.cache[key];
 }
 }
 const mod = nodeRequire("@prisma/client") as {
 PrismaClient?: new (options: { adapter?: PrismaLibSQL }) => PrismaClient;
 };
 if (typeof mod?.PrismaClient !== "function") return null;
 console.warn("[db] loaded freshly generated Prisma client from disk");
 return new mod.PrismaClient(adapter ? { adapter } : {});
 } catch {
 // Bundled runtime without a Node require cache — fall back quietly.
 return null;
 }
}

function createPrismaClient(): PrismaClient {
 const tursoUrl = process.env.TURSO_DATABASE_URL;
 const tursoToken = process.env.TURSO_AUTH_TOKEN;

 // Production path: connect to Turso (LibSQL) cloud database via driver adapter
 if (tursoUrl && tursoToken) {
 const adapter = new PrismaLibSQL({
 url: tursoUrl,
 authToken: tursoToken,
 });
 return loadFreshPrismaClient(adapter) ?? new PrismaClient({ adapter });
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
 return loadFreshPrismaClient(undefined) ?? new PrismaClient();
}

/**
 * Model delegates the CURRENT schema guarantees. `prisma generate` running
 * while a dev server is up used to leave a STALE client in globalThis: the
 * guard below happily returned the old PrismaClient, whose delegates
 * predated the new models (db.exam === undefined → every new route 500s
 * with "Cannot read properties of undefined"). The cache is now validated
 * against the delegate list; a mismatch rebuilds the client from the
 * freshly generated files.
 */
const REQUIRED_MODEL_DELEGATES = ["exam", "examMark"] as const;

function cachedClientIsStale(client: PrismaClient): boolean {
 return REQUIRED_MODEL_DELEGATES.some(
 (m) => (client as unknown as Record<string, unknown>)[m] === undefined
 );
}

export const db: PrismaClient =
 globalForDb.prisma && !cachedClientIsStale(globalForDb.prisma)
 ? globalForDb.prisma
 : (() => {
 if (globalForDb.prisma && cachedClientIsStale(globalForDb.prisma)) {
 console.warn(
 "[db] cached PrismaClient predates the generated schema — rebuilding client"
 );
 }
 const client = createPrismaClient();
 if (process.env.NODE_ENV !== "production") {
 globalForDb.prisma = client;
 }
 return client;
 })();
