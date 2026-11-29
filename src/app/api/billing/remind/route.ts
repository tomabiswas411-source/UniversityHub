import { NextRequest } from "next/server";
import { handle, rateLimit } from "@/lib/api-helpers";
import { db } from "@/lib/db";
import { requireRole, ApiError } from "@/lib/session";
import { logAdminAction, auditActor } from "@/lib/audit";
import { notifyUsers } from "@/lib/push";
import { bdDateTimeText } from "@/lib/date-bd";

/**
 * Billing renewal reminders (Phase 6, D81-82) — platform owner only.
 *
 * POST /api/billing/remind  { universityId? } — absent = every university
 * carrying open invoices.
 *
 * For each target university the ACTIVE dept_admin users receive a
 * Notification row (type "general", title "Subscription renewal due") per
 * open invoice, including the invoice number, amount, due date and
 * university name. Rows ride through notifyUsers() so subscribed admins
 * also get the web push (fire-and-forget — reminder durability depends on
 * the DB write, never on push latency).
 *
 * Rate limit: 6 reminders per 5 minutes per session — the button fans out
 * to every tenant admin on the platform, so a double-click must not turn
 * into a notification storm.
 */

export async function POST(req: NextRequest) {
  return handle(async () => {
    const session = await requireRole("super_admin");
    rateLimit(`billing-remind:${session.userId}`, 6, 5 * 60 * 1000);
    const actor = auditActor(session);

    const body = await req.json().catch(() => ({}));
    const { universityId } = body as { universityId?: unknown };

    const scopeUniversityId =
      typeof universityId === "string" && universityId.trim()
        ? universityId.trim()
        : null;

    if (scopeUniversityId) {
      const exists = await db.university.findUnique({
        where: { id: scopeUniversityId },
        select: { id: true },
      });
      if (!exists) throw new ApiError(404, "University not found");
    }

    // Open invoices only — paid/void never nag.
    const openInvoices = await db.invoice.findMany({
      where: {
        status: "open",
        ...(scopeUniversityId ? { universityId: scopeUniversityId } : {}),
      },
      orderBy: { issueDate: "asc" },
      include: { university: { select: { id: true, name: true, slug: true } } },
    });

    if (openInvoices.length === 0) return { reminded: [] };

    // Group by university — one reminder pass per tenant, one audit row each.
    const byUniversity = new Map<
      string,
      typeof openInvoices
    >();
    for (const inv of openInvoices) {
      const bucket = byUniversity.get(inv.universityId);
      if (bucket) bucket.push(inv);
      else byUniversity.set(inv.universityId, [inv]);
    }

    const reminded: Array<{
      university: { id: string; name: string; slug: string };
      admins: number;
      invoices: number;
    }> = [];

    for (const [uniId, invoices] of byUniversity) {
      const admins = await db.user.findMany({
        where: { universityId: uniId, role: "dept_admin", isActive: true },
        select: { id: true },
      });
      const uni = invoices[0]!.university;

      if (admins.length > 0) {
        const rows = invoices.flatMap((inv) =>
          admins.map((a) => ({
            userId: a.id,
            title: "Subscription renewal due",
            body: `${uni.name}: invoice ${inv.number} for ৳${inv.amount.toLocaleString("en-US")} is due ${
              inv.dueDate ? bdDateTimeText(inv.dueDate) : "soon"
            }. Please arrange payment to keep the subscription active.`,
            type: "general",
            link: "/?view=dashboard",
          }))
        );
        await notifyUsers(rows, { fireAndForget: true });
        await logAdminAction({
          ...actor,
          universityId: uniId,
          action: "broadcast",
          entity: "invoice",
          entityId: null,
          entityLabel:
            invoices.length === 1
              ? invoices[0]!.number
              : `${invoices.length} invoices`,
          detail: `Renewal reminder sent to ${admins.length} admins`,
        });
      }

      reminded.push({
        university: { id: uni.id, name: uni.name, slug: uni.slug },
        admins: admins.length,
        invoices: invoices.length,
      });
    }

    return { reminded };
  });
}
