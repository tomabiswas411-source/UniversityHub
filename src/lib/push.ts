/**
 * Web Push (Phase 4, D49-51) — server-side push fan-out.
 *
 * Design notes:
 * • VAPID keys live in the PlatformSetting table, NOT env vars. The sandbox
 *   has repeatedly wiped .env (env-drift); a DB-backed keypair self-heals —
 *   on first push (or first /api/push request) a keypair is generated once,
 *   persisted, and reused forever. Env overrides still win when present.
 * • `notifyUsers()` is the ONE helper every fan-out site uses: it writes the
 *   Notification rows (same shape as before) and fire-and-forgets the web
 *   push so a slow/broken push provider can never fail the API request.
 * • Push sending is deliberately batched with a small concurrency window and
 *   cleans up 404/410 (expired) subscriptions as it goes.
 */

import { db } from "@/lib/db";
// web-push is CommonJS — Turbopack resolves its named exports statically
// (a default import fails with "Export default doesn't exist").
import { generateVAPIDKeys, sendNotification, setVapidDetails } from "web-push";

let vapidCache: { publicKey: string; privateKey: string } | null = null;
let configured = false;

/** Self-healing VAPID keypair — DB-persisted, env-overridable. */
export async function getVapidKeys(): Promise<{
  publicKey: string;
  privateKey: string;
}> {
  if (vapidCache) return vapidCache;

  const envPub = process.env.VAPID_PUBLIC_KEY;
  const envPriv = process.env.VAPID_PRIVATE_KEY;
  if (envPub && envPriv) {
    vapidCache = { publicKey: envPub, privateKey: envPriv };
    configured = false; // configure lazily below
    await configurePush(vapidCache);
    return vapidCache;
  }

  const row = await db.platformSetting.findUnique({ where: { key: "vapid" } });
  if (row) {
    try {
      const parsed = JSON.parse(row.value) as { publicKey: string; privateKey: string };
      if (parsed.publicKey && parsed.privateKey) {
        vapidCache = parsed;
        await configurePush(vapidCache);
        return vapidCache;
      }
    } catch {
      /* corrupt row — regenerate below */
    }
  }

  const generated = generateVAPIDKeys();
  vapidCache = { publicKey: generated.publicKey, privateKey: generated.privateKey };
  await db.platformSetting.upsert({
    where: { key: "vapid" },
    update: { value: JSON.stringify(vapidCache) },
    create: { key: "vapid", value: JSON.stringify(vapidCache) },
  });
  await configurePush(vapidCache);
  return vapidCache;
}

async function configurePush(keys: { publicKey: string; privateKey: string }) {
  if (configured) return;
  setVapidDetails(
    "mailto:support@universityhub.com",
    keys.publicKey,
    keys.privateKey
  );
  configured = true;
}

export type PushPayload = {
  title: string;
  body: string;
  link?: string;
  /** Optional collapse tag so repeated pushes replace, not stack. */
  tag?: string;
};

/**
 * Send a push to every subscription of the given users (fire-and-forget
 * when awaited=false). Expired subscriptions (404/410) are deleted.
 */
export async function pushToUsers(
  userIds: string[],
  payload: PushPayload,
  opts?: { fireAndForget?: boolean }
): Promise<void> {
  const run = async () => {
    if (!userIds.length) return;
    const subs = await db.pushSubscription.findMany({
      where: { userId: { in: userIds } },
      select: { id: true, endpoint: true, keysP256dh: true, keysAuth: true },
    });
    if (!subs.length) return;
    await getVapidKeys(); // ensure configured before sendGenerated helper use

    const json = JSON.stringify(payload);
    const dead: string[] = [];
    const CONCURRENCY = 8;
    for (let i = 0; i < subs.length; i += CONCURRENCY) {
      const batch = subs.slice(i, i + CONCURRENCY);
      await Promise.all(
        batch.map(async (s) => {
          try {
            await sendNotification(
              { endpoint: s.endpoint, keys: { p256dh: s.keysP256dh, auth: s.keysAuth } },
              json
            );
          } catch (err) {
            const status =
              typeof err === "object" && err !== null && "statusCode" in err
                ? (err as { statusCode?: number }).statusCode
                : undefined;
            if (status === 404 || status === 410) dead.push(s.id);
          }
        })
      );
    }
    if (dead.length) {
      await db.pushSubscription.deleteMany({ where: { id: { in: dead } } });
    }
  };

  if (opts?.fireAndForget) {
    void run().catch((err) =>
      console.error("[push] fan-out failed:", err?.message ?? err)
    );
    return;
  }
  try {
    await run();
  } catch (err) {
    console.error("[push] fan-out failed:", (err as Error)?.message ?? err);
  }
}

/**
 * The single fan-out entry point for the whole platform: writes Notification
 * rows AND fires web push. Rows keep the exact shape every existing call
 * site used (`db.notification.createMany({ data })`), so this is a drop-in.
 */
export async function notifyUsers(
  rows: Array<{
    userId: string;
    title: string;
    body: string;
    type?: string;
    link?: string;
  }>,
  opts?: { fireAndForget?: boolean }
): Promise<void> {
  if (!rows.length) return;
  await db.notification.createMany({
    data: rows.map((r) => ({
      userId: r.userId,
      title: r.title,
      body: r.body,
      type: r.type ?? "general",
      link: r.link ?? "/?view=dashboard",
    })),
  });
  // One push per user (dedupe) — same title/body for every row of a fanout.
  const uniqueUserIds = [...new Set(rows.map((r) => r.userId))];
  const first = rows[0];
  await pushToUsers(
    uniqueUserIds,
    { title: first.title, body: first.body, link: first.link, tag: "universityhub-push" },
    { fireAndForget: opts?.fireAndForget ?? true }
  );
}
