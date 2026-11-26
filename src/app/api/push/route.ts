import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getVapidKeys } from "@/lib/push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Web Push subscription management (Phase 4, D49-51).
 * GET    → VAPID public key (for pushManager.subscribe on the client)
 * POST   → subscribe this browser (upsert on endpoint)
 * DELETE → unsubscribe (by endpoint in body)
 */

export async function GET() {
  try {
    const keys = await getVapidKeys();
    return NextResponse.json({ success: true, data: { publicKey: keys.publicKey } });
  } catch (err) {
    console.error("[push] public key failed:", err);
    return NextResponse.json(
      { success: false, error: "Could not load push configuration" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession();
    const body = await req.json().catch(() => null);
    const endpoint = typeof body?.endpoint === "string" ? body.endpoint : "";
    const p256dh = typeof body?.keys?.p256dh === "string" ? body.keys.p256dh : "";
    const auth = typeof body?.keys?.auth === "string" ? body.keys.auth : "";
    if (!endpoint || !p256dh || !auth) {
      return NextResponse.json(
        { success: false, error: "endpoint and keys are required" },
        { status: 400 }
      );
    }
    if (!endpoint.startsWith("https://")) {
      return NextResponse.json(
        { success: false, error: "endpoint must be https" },
        { status: 400 }
      );
    }
    const userAgent = req.headers.get("user-agent")?.slice(0, 250) ?? null;
    await db.pushSubscription.upsert({
      where: { endpoint },
      update: { userId: session.userId, keysP256dh: p256dh, keysAuth: auth, userAgent },
      create: {
        userId: session.userId,
        endpoint,
        keysP256dh: p256dh,
        keysAuth: auth,
        userAgent,
      },
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    const status = (err as { status?: number }).status ?? 500;
    if (status < 500) {
      return NextResponse.json({ success: false, error: (err as Error).message }, { status });
    }
    console.error("[push] subscribe failed:", err);
    return NextResponse.json(
      { success: false, error: "Subscribe failed" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await requireSession();
    const body = await req.json().catch(() => null);
    const endpoint = typeof body?.endpoint === "string" ? body.endpoint : "";
    if (!endpoint) {
      return NextResponse.json(
        { success: false, error: "endpoint is required" },
        { status: 400 }
      );
    }
    await db.pushSubscription.deleteMany({ where: { endpoint } });
    return NextResponse.json({ success: true });
  } catch (err) {
    const status = (err as { status?: number }).status ?? 500;
    if (status < 500) {
      return NextResponse.json({ success: false, error: (err as Error).message }, { status });
    }
    console.error("[push] unsubscribe failed:", err);
    return NextResponse.json(
      { success: false, error: "Unsubscribe failed" },
      { status: 500 }
    );
  }
}
