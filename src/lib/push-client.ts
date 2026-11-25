"use client";

/**
 * Client-side web-push plumbing (Phase 4, D49-51).
 *
 * • `subscribePush()` asks the browser for notification permission, reads
 *   the VAPID public key from /api/push, subscribes via pushManager and
 *   POSTs the subscription to the server (upsert by endpoint).
 * • `unsubscribePush()` unsubscribes locally and DELETEs server-side.
 * • `isPushSubscribed()` reflects current registration state for UI.
 *
 * Everything degrades silently on unsupported browsers (e.g. iOS Safari
 * before 16.4) — the settings UI hides the section instead of erroring.
 */

export function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!pushSupported()) return null;
  try {
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

export async function isPushSubscribed(): Promise<boolean> {
  const reg = await registration();
  if (!reg) return false;
  const sub = await reg.pushManager.getSubscription();
  return !!sub;
}

export async function subscribePush(): Promise<
  { ok: true } | { ok: false; reason: string }
> {
  const reg = await registration();
  if (!reg) return { ok: false, reason: "Push is not supported in this browser" };

  // Permission first — browsers reject subscribe() without it.
  let perm = Notification.permission;
  if (perm === "default") {
    perm = await Notification.requestPermission();
  }
  if (perm !== "granted") {
    return { ok: false, reason: "Notification permission was not granted" };
  }

  try {
    const res = await fetch("/api/push", { cache: "no-store" });
    const json = await res.json();
    const publicKey: string | undefined = json?.data?.publicKey;
    if (!res.ok || !publicKey) {
      return { ok: false, reason: "Could not load push configuration" };
    }

    const existing = await reg.pushManager.getSubscription();
    const sub =
      existing ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        // TS DOM lib: BufferSource = ArrayBufferView<ArrayBuffer> — the
        // generic Uint8Array<ArrayBufferLike> needs the narrowing cast.
        applicationServerKey: urlBase64ToUint8Array(publicKey) as unknown as BufferSource,
      }));

    const raw = sub.toJSON() as {
      endpoint?: string;
      keys?: { p256dh?: string; auth?: string };
    };
    const endpoint = raw.endpoint ?? sub.endpoint;
    const p256dh = raw.keys?.p256dh;
    const auth = raw.keys?.auth;
    if (!endpoint || !p256dh || !auth) {
      return { ok: false, reason: "Browser returned an incomplete subscription" };
    }

    const save = await fetch("/api/push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint, keys: { p256dh, auth } }),
    });
    if (!save.ok) {
      return { ok: false, reason: "Could not save the subscription" };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : "Subscribe failed",
    };
  }
}

export async function unsubscribePush(): Promise<boolean> {
  const reg = await registration();
  if (!reg) return false;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return true;
  try {
    await fetch("/api/push", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: sub.endpoint }),
    });
  } catch {
    /* server cleanup is best-effort — the local unsubscribe still counts */
  }
  return sub.unsubscribe();
}

/** Chromium-family requirement: VAPID key as Uint8Array. */
function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}
