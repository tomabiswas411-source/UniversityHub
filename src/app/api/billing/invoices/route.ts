import { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { handle, mutationRateLimit } from "@/lib/api-helpers";
import { db } from "@/lib/db";
import { requireRole, ApiError } from "@/lib/session";
import { logAdminAction, auditActor } from "@/lib/audit";
import { bdEndOfDayUTC } from "@/lib/date-bd";

/**
 * Billing invoices API (Phase 6, D81-82) — platform owner only.
 *
 * GET    /api/billing/invoices?universityId=&status=   list + summary
 * POST   /api/billing/invoices                          create invoice
 * PATCH  /api/billing/invoices { id, action, ... }      mark-paid | void
 *
 * Every action requires the super_admin role — billing decisions (how much
 * a tenant owes, whether their subscription keeps running) are platform
 * concerns and must never be reachable by tenant accounts.
 *
 * Lifecycle: open → paid | void. "Overdue" is DERIVED at read time
 * (open + dueDate < now) so the stored status never drifts from reality.
 */

const INVOICE_INCLUDE = {
  university: { select: { id: true, name: true, slug: true } },
  plan: { select: { id: true, name: true } },
} satisfies Prisma.InvoiceInclude;

type InvoiceWithRelations = Prisma.InvoiceGetPayload<{
  include: typeof INVOICE_INCLUDE;
}>;

const PAY_METHODS = ["bkash", "bank", "card", "cash"] as const;
type PayMethod = (typeof PAY_METHODS)[number];

const VALID_MONTHS = [1, 3, 12] as const;

/** Money is stored as Float — write every amount through this 2-decimal clamp. */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** "YYYY-MM-DD" for a moment in Asia/Dhaka (en-CA formats as ISO). */
function dhakaDateISO(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(d);
}

/** Calendar-month addition: Jan 31 + 1 month rolls to Mar 3 on short months,
 *  and year boundaries are handled by the Date constructor itself. */
function addMonths(d: Date, months: number): Date {
  const out = new Date(d.getTime());
  out.setMonth(out.getMonth() + months);
  return out;
}

function isP2002(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    (err as { code?: string }).code === "P2002"
  );
}

/** Client-facing invoice shape — dates as ISO strings, overdue precomputed. */
interface InvoiceDTO {
  id: string;
  number: string;
  amount: number;
  status: "open" | "paid" | "void";
  overdue: boolean;
  periodStart: string | null;
  periodEnd: string | null;
  issueDate: string;
  dueDate: string | null;
  paidAt: string | null;
  method: string | null;
  note: string | null;
  planId: string | null;
  planName: string | null;
  university: { id: string; name: string; slug: string };
}

function toDTO(inv: InvoiceWithRelations, now: Date): InvoiceDTO {
  const status =
    inv.status === "paid" || inv.status === "void" ? inv.status : "open";
  return {
    id: inv.id,
    number: inv.number,
    amount: inv.amount,
    status,
    // Overdue = still open AND past its due date (derived, never stored).
    overdue:
      status === "open" &&
      inv.dueDate !== null &&
      inv.dueDate.getTime() < now.getTime(),
    periodStart: inv.periodStart ? inv.periodStart.toISOString() : null,
    periodEnd: inv.periodEnd ? inv.periodEnd.toISOString() : null,
    issueDate: inv.issueDate.toISOString(),
    dueDate: inv.dueDate ? inv.dueDate.toISOString() : null,
    paidAt: inv.paidAt ? inv.paidAt.toISOString() : null,
    method: inv.method,
    note: inv.note,
    planId: inv.planId,
    planName: inv.plan?.name ?? null,
    university: {
      id: inv.university.id,
      name: inv.university.name,
      slug: inv.university.slug,
    },
  };
}

/* ------------------------------------------------------------ */
/* GET — list + summary                                          */
/* ------------------------------------------------------------ */

export async function GET(req: NextRequest) {
  return handle(async () => {
    await requireRole("super_admin");
    const { searchParams } = new URL(req.url);
    const universityId = searchParams.get("universityId")?.trim() || undefined;
    const statusParam = searchParams.get("status")?.trim() || "";

    if (
      statusParam &&
      !["open", "paid", "void", "overdue"].includes(statusParam)
    ) {
      throw new ApiError(
        400,
        "status must be one of open, paid, void, overdue"
      );
    }

    const now = new Date();

    // overdue arrives as an open-status DB filter; the dueDate comparison
    // happens in JS after fetch (derived state is kept exact in one place,
    // while the DB filter still narrows the page).
    const where: Prisma.InvoiceWhereInput = {
      ...(universityId ? { universityId } : {}),
      ...(statusParam === "open" ||
      statusParam === "paid" ||
      statusParam === "void"
        ? { status: statusParam }
        : statusParam === "overdue"
          ? { status: "open" }
          : {}),
    };

    const rows = await db.invoice.findMany({
      where,
      orderBy: { issueDate: "desc" },
      take: 200, // hard cap — the summary aggregates cover the full set
      include: INVOICE_INCLUDE,
    });

    const dtos = rows.map((inv) => toDTO(inv, now));
    const invoices = statusParam === "overdue" ? dtos.filter((i) => i.overdue) : dtos;

    /* Summary is scoped to the university filter (when present) but INDEPENDENT
       of the status filter — the top cards must keep showing the whole picture
       while the table is narrowed. Aggregate queries hit the full table, so a
       take-200 page never undercounts the totals. */
    const scope: Prisma.InvoiceWhereInput = universityId
      ? { universityId }
      : {};

    // "Paid this year" uses the Dhaka calendar year — the same convention
    // every other date cutoff in the app follows (no UTC midnight drift).
    const dhakaYear = dhakaDateISO(now).slice(0, 4);
    const yearStartUTC = new Date(`${dhakaYear}-01-01T00:00:00+06:00`);

    const [openAgg, overdueCount, paidAgg, statusGroups] = await Promise.all([
      db.invoice.aggregate({
        _sum: { amount: true },
        where: { ...scope, status: "open" },
      }),
      db.invoice.count({
        where: { ...scope, status: "open", dueDate: { lt: now } },
      }),
      db.invoice.aggregate({
        _sum: { amount: true },
        where: {
          ...scope,
          status: "paid",
          paidAt: { gte: yearStartUTC, lte: now },
        },
      }),
      db.invoice.groupBy({
        by: ["status"],
        _count: { status: true },
        where: scope,
      }),
    ]);

    const countByStatus: Record<string, number> = {
      open: 0,
      paid: 0,
      void: 0,
    };
    for (const g of statusGroups) {
      countByStatus[g.status] = g._count.status;
    }

    return {
      invoices,
      summary: {
        totalOpen: round2(openAgg._sum.amount ?? 0),
        totalOverdue: overdueCount,
        totalPaidThisYear: round2(paidAgg._sum.amount ?? 0),
        countByStatus,
      },
    };
  });
}

/* ------------------------------------------------------------ */
/* POST — create invoice                                         */
/* ------------------------------------------------------------ */

export async function POST(req: NextRequest) {
  return handle(async () => {
    const session = await requireRole("super_admin");
    // Phase 7 D85-87: write-flood guard — 40 mutations / 5 min per client IP.
    mutationRateLimit(req, "billing-invoices", 40);
    const actor = auditActor(session);

    const body = await req.json().catch(() => ({}));
    const { universityId, amount, months: monthsRaw, dueDate, note } =
      body as Record<string, unknown>;

    if (typeof universityId !== "string" || !universityId.trim()) {
      throw new ApiError(400, "universityId is required");
    }

    // Billing period — months defaults to 1; only the plan cadence is legal.
    const months =
      monthsRaw === undefined || monthsRaw === null || monthsRaw === ""
        ? 1
        : Number(monthsRaw);
    if (
      !Number.isInteger(months) ||
      !VALID_MONTHS.includes(months as (typeof VALID_MONTHS)[number])
    ) {
      throw new ApiError(400, "months must be 1, 3 or 12");
    }

    const university = await db.university.findUnique({
      where: { id: universityId },
      include: {
        plan: { select: { id: true, name: true, priceMonthly: true } },
      },
    });
    if (!university) throw new ApiError(404, "University not found");
    // Without a plan there is no price to derive the invoice from — the
    // super admin must assign one first (keeps every invoice priced).
    if (!university.plan) {
      throw new ApiError(400, "Assign a plan to the university first");
    }

    let amountValue: number;
    if (amount === undefined || amount === null || amount === "") {
      amountValue = round2(university.plan.priceMonthly * months);
    } else {
      const n = Number(amount);
      if (!Number.isFinite(n) || n < 0) {
        throw new ApiError(400, "amount must be a non-negative number");
      }
      amountValue = round2(n);
    }

    const now = new Date();
    const periodStart = now;
    const periodEnd = addMonths(now, months);

    // Due date: an explicit date-only input is parsed as the END of that
    // Dhaka day (23:59:59 +06:00) so "due on the 20th" means the whole 20th
    // for Bangladeshi users; default = 14 days out, same end-of-day rule.
    let dueDateValue: Date;
    if (dueDate === undefined || dueDate === null || dueDate === "") {
      dueDateValue = bdEndOfDayUTC(
        dhakaDateISO(new Date(now.getTime() + 14 * 86_400_000))
      );
    } else {
      const parsed = bdEndOfDayUTC(String(dueDate).trim());
      if (Number.isNaN(parsed.getTime())) {
        throw new ApiError(400, "dueDate must be a valid date (YYYY-MM-DD)");
      }
      dueDateValue = parsed;
    }

    const noteValue =
      typeof note === "string" && note.trim() ? note.trim().slice(0, 500) : null;

    /* Invoice number: INV-<year>-<seq>. The sequence is count-based (rows
       carrying the INV-year prefix) + 1, computed INSIDE a transaction so
       two concurrent creates cannot both read the same count; a P2002
       (unique violation on number) retries with an incremented candidate —
       up to 5 attempts — which also self-heals when a manually planted
       number runs ahead of the count. */
    const year = dhakaDateISO(now).slice(0, 4);
    const prefix = `INV-${year}-`;

    let created: InvoiceWithRelations | null = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        created = await db.$transaction(async (tx) => {
          const count = await tx.invoice.count({
            where: { number: { startsWith: prefix } },
          });
          const candidate = count + 1 + attempt;
          const number = `${prefix}${String(candidate).padStart(4, "0")}`;
          return tx.invoice.create({
            data: {
              universityId,
              planId: university.planId,
              number,
              amount: amountValue,
              periodStart,
              periodEnd,
              dueDate: dueDateValue,
              status: "open",
              note: noteValue,
            },
            include: INVOICE_INCLUDE,
          });
        });
        break;
      } catch (err) {
        if (!isP2002(err)) throw err;
        // Number raced with another create — bump the candidate and retry.
      }
    }
    if (!created) {
      throw new ApiError(
        409,
        "Could not allocate an invoice number after 5 attempts — please try again"
      );
    }

    await logAdminAction({
      ...actor,
      universityId,
      action: "create",
      entity: "invoice",
      entityId: created.id,
      entityLabel: created.number,
      detail: `${amountValue} · ${university.name} · ${months} month(s) · due ${dueDateValue.toISOString().slice(0, 10)}`,
    });

    return { invoice: toDTO(created, now) };
  });
}

/* ------------------------------------------------------------ */
/* PATCH — mark-paid | void                                      */
/* ------------------------------------------------------------ */

export async function PATCH(req: NextRequest) {
  return handle(async () => {
    const session = await requireRole("super_admin");
    // Phase 7 D85-87: write-flood guard — 40 mutations / 5 min per client IP.
    mutationRateLimit(req, "billing-invoices", 40);
    const actor = auditActor(session);

    const body = await req.json().catch(() => ({}));
    const { id, action, method, note } = body as Record<string, unknown>;

    if (typeof id !== "string" || !id.trim()) {
      throw new ApiError(400, "id is required");
    }
    if (action !== "mark-paid" && action !== "void") {
      throw new ApiError(400, "action must be 'mark-paid' or 'void'");
    }

    const invoice = await db.invoice.findUnique({
      where: { id },
      include: {
        university: { select: { id: true, name: true, planExpiresAt: true } },
        plan: { select: { id: true, name: true } },
      },
    });
    if (!invoice) throw new ApiError(404, "Invoice not found");

    // Terminal-state guard — a paid invoice must never be re-paid or voided
    // (that would double-extend subscriptions / erase revenue history).
    if (invoice.status !== "open") {
      throw new ApiError(
        409,
        invoice.status === "paid"
          ? "Invoice is already marked paid"
          : "Invoice is already voided"
      );
    }

    /* ---------- void ---------- */
    if (action === "void") {
      const updated = await db.invoice.update({
        where: { id },
        data: { status: "void" },
        include: INVOICE_INCLUDE,
      });
      await logAdminAction({
        ...actor,
        universityId: invoice.universityId,
        action: "update",
        entity: "invoice",
        entityId: id,
        entityLabel: invoice.number,
        detail: `Voided ${invoice.number} (${invoice.university.name})`,
      });
      return {
        invoice: toDTO(updated, new Date()),
        extended: false,
        universityPlanExpiresAt: invoice.university.planExpiresAt
          ? invoice.university.planExpiresAt.toISOString()
          : null,
      };
    }

    /* ---------- mark-paid ---------- */
    let methodValue: PayMethod = "bank";
    if (method !== undefined && method !== null && method !== "") {
      if (
        typeof method !== "string" ||
        !PAY_METHODS.includes(method as PayMethod)
      ) {
        throw new ApiError(
          400,
          "method must be one of bkash, bank, card, cash"
        );
      }
      methodValue = method as PayMethod;
    }
    const paidAt = new Date();
    const noteValue =
      typeof note === "string" && note.trim() ? note.trim().slice(0, 500) : null;

    // Renewal effect: paying an invoice whose period reaches past the
    // university's current expiry EXTENDS the subscription to the period
    // end — mark-paid is the manual renewal path (no gateway in Phase 6).
    const periodEnd = invoice.periodEnd;
    const currentExpiry = invoice.university.planExpiresAt;
    const shouldExtend =
      periodEnd !== null &&
      (currentExpiry === null || currentExpiry.getTime() < periodEnd.getTime());

    const updated = await db.$transaction(async (tx) => {
      const inv = await tx.invoice.update({
        where: { id },
        data: {
          status: "paid",
          paidAt,
          method: methodValue,
          ...(noteValue ? { note: noteValue } : {}),
        },
        include: INVOICE_INCLUDE,
      });
      if (shouldExtend && periodEnd) {
        await tx.university.update({
          where: { id: invoice.universityId },
          data: { planExpiresAt: periodEnd },
        });
      }
      return inv;
    });

    await logAdminAction({
      ...actor,
      universityId: invoice.universityId,
      action: "update",
      entity: "invoice",
      entityId: id,
      entityLabel: invoice.number,
      detail:
        shouldExtend && periodEnd
          ? `Invoice ${invoice.number} marked paid (${methodValue}); subscription extended to ${periodEnd.toISOString().slice(0, 10)}`
          : `Invoice ${invoice.number} marked paid (${methodValue}); subscription unchanged`,
    });

    return {
      invoice: toDTO(updated, paidAt),
      extended: shouldExtend,
      universityPlanExpiresAt:
        shouldExtend && periodEnd
          ? periodEnd.toISOString()
          : currentExpiry
            ? currentExpiry.toISOString()
            : null,
    };
  });
}
