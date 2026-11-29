"use client";

/**
 * BillingCard — platform billing desk (Phase 6, D81-82).
 *
 * Self-contained super-admin card: invoices list + renewal reminders +
 * manual mark-paid. All mutations ride the platform billing API
 * (/api/billing/invoices, /api/billing/remind); the university picker
 * reuses the SAME /api/admin/overview endpoint the System Manager panel
 * uses, so plan labels always match what the admin sees there.
 *
 * COST GUARD: one GET per filter change (take 200 + aggregate summary),
 * one POST/PATCH per action, one GET for universities on mount.
 *
 * Gateway note: online payment collection (SSLCommerz/bKash gateway) is a
 * Phase 7 decision gate — until then mark-paid records offline payments.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  Ban,
  Banknote,
  BellRing,
  Download,
  Loader2,
  Plus,
  ReceiptText,
  RefreshCw,
  Wallet,
} from "lucide-react";

import { toast } from "@/hooks/use-toast";
import { apiGet, apiPatch, apiPost } from "@/lib/api-client";
import { bdDateOnlyText, bdDateTimeText, bdTodayISO } from "@/lib/date-bd";
import { downloadCsv } from "@/lib/csv";
import { cn } from "@/lib/utils";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  EmptyState,
  SectionCard,
  StatCard,
} from "@/components/dashboards/dashboard-shared";

/* ---------------- types ---------------- */

interface InvoiceRow {
  id: string;
  number: string;
  amount: number;
  status: "open" | "paid" | "void";
  /** derived server-side: open AND dueDate < now */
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

interface BillingSummary {
  totalOpen: number;
  totalOverdue: number;
  totalPaidThisYear: number;
  countByStatus: Record<string, number>;
}

/** Subset of /api/admin/overview universities the picker needs. */
interface UniOption {
  id: string;
  name: string;
  shortName: string | null;
  slug: string;
  planName: string | null;
}

interface RemindResult {
  reminded: Array<{
    university: { id: string; name: string; slug: string };
    admins: number;
    invoices: number;
  }>;
}

/* ---------------- helpers ---------------- */

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : "Something went wrong";
}

function fmtMoney(v: number): string {
  return `৳${v.toLocaleString("en-US")}`;
}

/** ISO string → "20 Nov 2025" (Dhaka calendar, same as CSV exports). */
function fmtDay(iso: string | null | undefined): string {
  if (!iso) return "—";
  return bdDateOnlyText(iso) || "—";
}

/** Status chip: paid=emerald, void=muted, open=outline, overdue=amber. */
function StatusBadge({ invoice }: { invoice: InvoiceRow }) {
  if (invoice.status === "paid") {
    return (
      <span className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
        Paid{invoice.method ? ` · ${invoice.method}` : ""}
      </span>
    );
  }
  if (invoice.status === "void") {
    return (
      <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
        Void
      </span>
    );
  }
  if (invoice.overdue) {
    return (
      <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
        Overdue
      </span>
    );
  }
  return (
    <Badge variant="outline" className="text-[11px] font-semibold">
      Open
    </Badge>
  );
}

/* ============================================================
   BillingCard — default export, no props (self-contained).
   ============================================================ */

export default function BillingCard() {
  /* data */
  const [universities, setUniversities] = useState<UniOption[] | null>(null);
  const [invoices, setInvoices] = useState<InvoiceRow[] | null>(null);
  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [loading, setLoading] = useState(true);
  /* Load failure — kept separate from "no invoices match" so a broken
     request never renders the misleading empty state below. */
  const [loadError, setLoadError] = useState<string | null>(null);
  const [uniFilter, setUniFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const reqSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = ++reqSeq.current;
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (uniFilter !== "all") qs.set("universityId", uniFilter);
      if (statusFilter !== "all") qs.set("status", statusFilter);
      const d = await apiGet<{
        invoices: InvoiceRow[];
        summary: BillingSummary;
      }>(`/api/billing/invoices?${qs.toString()}`);
      if (seq !== reqSeq.current) return;
      setInvoices(d.invoices);
      setSummary(d.summary);
      setLoadError(null);
    } catch (err) {
      if (seq !== reqSeq.current) return;
      // invoices stays null — the render shows a retryable error card
      // instead of the misleading "No invoices yet".
      setLoadError(errMsg(err));
    } finally {
      if (seq === reqSeq.current) setLoading(false);
    }
  }, [uniFilter, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  /* University picker — same endpoint the System Manager panel uses. */
  useEffect(() => {
    let cancelled = false;
    apiGet<{ universities: UniOption[] }>("/api/admin/overview")
      .then((d) => {
        if (!cancelled) setUniversities(d.universities);
      })
      .catch(() => {
        // Picker stays empty; the New-invoice dialog surfaces a hint and
        // the submit guard toasts if a university can't be selected.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /* ---------- mark-paid dialog ---------- */
  const [paidTarget, setPaidTarget] = useState<InvoiceRow | null>(null);
  const [paidMethod, setPaidMethod] = useState("bank");
  const [paidNote, setPaidNote] = useState("");
  const [paying, setPaying] = useState(false);

  const submitMarkPaid = useCallback(async () => {
    if (!paidTarget) return;
    setPaying(true);
    try {
      const res = await apiPatch<{
        invoice: InvoiceRow;
        extended: boolean;
        universityPlanExpiresAt: string | null;
      }>("/api/billing/invoices", {
        id: paidTarget.id,
        action: "mark-paid",
        method: paidMethod,
        ...(paidNote.trim() ? { note: paidNote.trim() } : {}),
      });
      toast({
        title: `${res.invoice.number} marked paid`,
        description:
          res.extended && res.universityPlanExpiresAt
            ? `${res.invoice.university.name}: subscription extended to ${fmtDay(res.universityPlanExpiresAt)}.`
            : `${res.invoice.university.name} · paid via ${res.invoice.method ?? "bank"}.`,
      });
      setPaidTarget(null);
      setPaidNote("");
      void load();
    } catch (err) {
      toast({
        title: "Could not mark paid",
        description: errMsg(err),
        variant: "destructive",
      });
    } finally {
      setPaying(false);
    }
  }, [paidTarget, paidMethod, paidNote, load]);

  /* ---------- void ---------- */
  const [voidTarget, setVoidTarget] = useState<InvoiceRow | null>(null);
  const [voiding, setVoiding] = useState(false);

  const submitVoid = useCallback(async () => {
    if (!voidTarget) return;
    setVoiding(true);
    try {
      await apiPatch("/api/billing/invoices", {
        id: voidTarget.id,
        action: "void",
      });
      toast({ title: "Invoice voided", description: voidTarget.number });
      setVoidTarget(null);
      void load();
    } catch (err) {
      toast({
        title: "Could not void invoice",
        description: errMsg(err),
        variant: "destructive",
      });
    } finally {
      setVoiding(false);
    }
  }, [voidTarget, load]);

  /* ---------- remind (renewal notification to dept admins) ---------- */
  const [remindBusy, setRemindBusy] = useState<string | null>(null);

  const remindUniversity = useCallback(async (invoice: InvoiceRow) => {
    setRemindBusy(invoice.university.id);
    try {
      const res = await apiPost<RemindResult>("/api/billing/remind", {
        universityId: invoice.university.id,
      });
      const first = res.reminded[0];
      if (!first) {
        toast({
          title: "Nothing to remind",
          description: `${invoice.university.name} has no open invoices.`,
        });
      } else if (first.admins === 0) {
        toast({
          title: "No department admins to notify",
          description: `${first.university.name} has no active dept_admin accounts.`,
          variant: "destructive",
        });
      } else {
        toast({
          title: `${first.admins} admin${first.admins === 1 ? "" : "s"} notified`,
          description: `${first.university.name} · ${first.invoices} open invoice${first.invoices === 1 ? "" : "s"}`,
        });
      }
    } catch (err) {
      toast({
        title: "Reminder failed",
        description: errMsg(err),
        variant: "destructive",
      });
    } finally {
      setRemindBusy(null);
    }
  }, []);

  /* ---------- new invoice dialog ---------- */
  const [newOpen, setNewOpen] = useState(false);
  const [newForm, setNewForm] = useState({
    universityId: "",
    months: "1",
    dueDate: "",
    note: "",
  });
  const [creating, setCreating] = useState(false);

  const submitCreate = useCallback(async () => {
    if (!newForm.universityId) {
      toast({
        title: "Select a university first",
        variant: "destructive",
      });
      return;
    }
    setCreating(true);
    try {
      const res = await apiPost<{ invoice: InvoiceRow }>(
        "/api/billing/invoices",
        {
          universityId: newForm.universityId,
          months: Number(newForm.months),
          ...(newForm.dueDate ? { dueDate: newForm.dueDate } : {}),
          ...(newForm.note.trim() ? { note: newForm.note.trim() } : {}),
        }
      );
      toast({
        title: `Invoice ${res.invoice.number} created`,
        description: `${res.invoice.university.name} · ${fmtMoney(res.invoice.amount)}`,
      });
      // Instant feedback: prepend the fresh row, then let the authoritative
      // refetch bring the summary back in sync.
      setInvoices((prev) => (prev ? [res.invoice, ...prev] : [res.invoice]));
      setNewOpen(false);
      setNewForm({ universityId: "", months: "1", dueDate: "", note: "" });
      void load();
    } catch (err) {
      toast({
        title: "Could not create invoice",
        description: errMsg(err),
        variant: "destructive",
      });
    } finally {
      setCreating(false);
    }
  }, [newForm, load]);

  /* ---------- CSV export (current filtered rows) ---------- */
  const exportCsv = useCallback(() => {
    if (!invoices || invoices.length === 0) {
      toast({
        title: "Nothing to export",
        description: "No invoices match the current filters.",
      });
      return;
    }
    const rows: (string | number)[][] = [
      [
        "Number",
        "University",
        "Plan",
        "Amount",
        "Status",
        "Issue date",
        "Due date",
        "Paid at",
        "Method",
      ],
      ...invoices.map(
        (i): (string | number)[] => [
          i.number,
          i.university.name,
          i.planName ?? "",
          i.amount,
          i.status === "open" && i.overdue ? "overdue" : i.status,
          bdDateOnlyText(i.issueDate),
          i.dueDate ? bdDateOnlyText(i.dueDate) : "",
          i.paidAt ? bdDateTimeText(i.paidAt) : "",
          i.method ?? "",
        ]
      ),
    ];
    downloadCsv(`universityhub-invoices-${bdTodayISO()}.csv`, rows);
    toast({
      title: "Export started",
      description: `${invoices.length} invoice${invoices.length === 1 ? "" : "s"} downloaded as CSV.`,
    });
  }, [invoices]);

  const countFor = (status: string): number =>
    summary ? (summary.countByStatus[status] ?? 0) : 0;

  /* ---------------- render ---------------- */

  return (
    <SectionCard
      title="Billing & Invoices"
      icon={Wallet}
      action={
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-8"
            onClick={exportCsv}
            aria-label="Export invoices as CSV"
          >
            <Download className="mr-1 h-3.5 w-3.5" />
            Export CSV
          </Button>
          <Button
            size="sm"
            className="h-8 bg-[#2D4F35] text-white hover:bg-[#3A6B47]"
            onClick={() => setNewOpen(true)}
          >
            <Plus className="mr-1 h-3.5 w-3.5" />
            New invoice
          </Button>
        </div>
      }
    >
      {/* summary cards */}
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {summary ? (
          <>
            <StatCard
              icon={Wallet}
              label="Open amount"
              value={fmtMoney(summary.totalOpen)}
              sub={`${countFor("open")} open invoice${countFor("open") === 1 ? "" : "s"}`}
              tone="amber"
            />
            <StatCard
              icon={AlertTriangle}
              label="Overdue"
              value={summary.totalOverdue}
              sub="open invoices past due date"
              tone="rose"
            />
            <StatCard
              icon={BadgeCheck}
              label="Paid this year"
              value={fmtMoney(summary.totalPaidThisYear)}
              sub={`${countFor("paid")} paid invoice${countFor("paid") === 1 ? "" : "s"}`}
              tone="emerald"
            />
          </>
        ) : (
          <>
            <Skeleton className="h-[104px] rounded-xl" />
            <Skeleton className="h-[104px] rounded-xl" />
            <Skeleton className="h-[104px] rounded-xl" />
          </>
        )}
      </div>

      {/* filter row */}
      <div className="mb-4 grid grid-cols-2 gap-2">
        <Select value={uniFilter} onValueChange={setUniFilter}>
          <SelectTrigger aria-label="Filter by university" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All universities</SelectItem>
            {(universities ?? []).map((u) => (
              <SelectItem key={u.id} value={u.id}>
                {u.shortName || u.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger aria-label="Filter by status" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="open">Open</SelectItem>
            <SelectItem value="overdue">Overdue</SelectItem>
            <SelectItem value="paid">Paid</SelectItem>
            <SelectItem value="void">Void</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* invoice table */}
      {loading && !invoices ? (
        <div className="space-y-2" aria-live="polite" aria-busy="true">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      ) : loadError && !invoices ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-rose-200 bg-rose-50/60 p-8 text-center dark:border-rose-900/60 dark:bg-rose-950/20">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-100 dark:bg-rose-950/50">
            <AlertTriangle className="h-5 w-5 text-rose-600 dark:text-rose-300" />
          </div>
          <p className="text-sm font-bold text-rose-800 dark:text-rose-200">
            Couldn&apos;t load invoices
          </p>
          <p className="max-w-sm text-xs text-rose-700/90 dark:text-rose-300/80">
            {loadError}
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-1"
            onClick={() => void load()}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </div>
      ) : !invoices || invoices.length === 0 ? (
        <EmptyState
          icon={ReceiptText}
          title="No invoices yet — create one for a university"
          hint="The amount defaults to the assigned plan's monthly price × billing months."
        />
      ) : (
        <div className="max-h-96 overflow-y-auto rounded-xl border [scrollbar-width:thin]">
          <table className="w-full min-w-[900px] border-collapse text-sm">
            <thead className="sticky top-0 z-10">
              <tr className="bg-muted/95 text-left text-[10px] font-bold uppercase tracking-wide text-muted-foreground backdrop-blur">
                <th className="px-3 py-2.5">Invoice</th>
                <th className="px-3 py-2.5">University</th>
                <th className="px-3 py-2.5 text-right">Amount</th>
                <th className="px-3 py-2.5">Period</th>
                <th className="px-3 py-2.5">Due</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => (
                <tr
                  key={inv.id}
                  className="border-t transition-colors hover:bg-muted/30"
                >
                  <td className="px-3 py-2.5">
                    <p className="font-mono text-xs font-semibold">
                      {inv.number}
                    </p>
                    {inv.note && (
                      <p
                        className="max-w-[180px] truncate text-[11px] text-muted-foreground"
                        title={inv.note}
                      >
                        {inv.note}
                      </p>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <p className="max-w-[180px] truncate font-medium">
                      {inv.university.name}
                    </p>
                    {inv.planName && (
                      <Badge
                        variant="outline"
                        className="mt-0.5 text-[10px] font-semibold"
                      >
                        {inv.planName}
                      </Badge>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                    {fmtMoney(inv.amount)}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-muted-foreground">
                    {fmtDay(inv.periodStart)} → {fmtDay(inv.periodEnd)}
                  </td>
                  <td
                    className={cn(
                      "px-3 py-2.5 text-xs",
                      inv.overdue &&
                        "font-bold text-rose-600 dark:text-rose-400"
                    )}
                  >
                    {fmtDay(inv.dueDate)}
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusBadge invoice={inv} />
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {inv.status === "open" ? (
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 px-2 text-xs"
                          onClick={() => {
                            setPaidTarget(inv);
                            setPaidMethod("bank");
                            setPaidNote("");
                          }}
                        >
                          <Banknote className="mr-1 h-3.5 w-3.5" />
                          Mark paid
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 px-2 text-xs text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/30"
                          aria-label={`Void invoice ${inv.number}`}
                          onClick={() => setVoidTarget(inv)}
                        >
                          <Ban className="mr-1 h-3.5 w-3.5" />
                          Void
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 px-2 text-xs"
                          disabled={remindBusy === inv.university.id}
                          aria-label={`Send renewal reminder to ${inv.university.name}`}
                          onClick={() => void remindUniversity(inv)}
                        >
                          {remindBusy === inv.university.id ? (
                            <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <BellRing className="mr-1 h-3.5 w-3.5" />
                          )}
                          Remind
                        </Button>
                      </div>
                    ) : (
                      <p className="text-[11px] text-muted-foreground">
                        {inv.status === "paid" && inv.paidAt
                          ? `${bdDateTimeText(inv.paidAt)}${inv.method ? ` · ${inv.method}` : ""}`
                          : "Voided"}
                      </p>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* payment-gateway decision note */}
      <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
        Gateway integration (SSLCommerz/bKash) deferred to Phase 7 decision
        gate — manual mark-paid covers offline payments.
      </p>

      {/* ---------- mark-paid dialog ---------- */}
      <Dialog
        open={paidTarget !== null}
        onOpenChange={(o) => {
          if (!o) setPaidTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Mark {paidTarget?.number ?? "invoice"} as paid
            </DialogTitle>
            <DialogDescription>
              {paidTarget
                ? `${paidTarget.university.name} · ${fmtMoney(paidTarget.amount)}${paidTarget.overdue ? " — this invoice is overdue." : ""}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-1">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">
                Payment method
              </Label>
              <Select value={paidMethod} onValueChange={setPaidMethod}>
                <SelectTrigger aria-label="Payment method" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="bkash">bKash</SelectItem>
                  <SelectItem value="bank">Bank transfer</SelectItem>
                  <SelectItem value="card">Card</SelectItem>
                  <SelectItem value="cash">Cash</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">
                Note (optional)
              </Label>
              <Input
                value={paidNote}
                onChange={(e) => setPaidNote(e.target.value)}
                placeholder="Transaction ID, remarks…"
                maxLength={500}
              />
            </div>
            {paidTarget?.periodEnd && (
              <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                Renewal effect: if the subscription expires before{" "}
                <span className="font-semibold">
                  {fmtDay(paidTarget.periodEnd)}
                </span>
                , marking paid extends it to that date.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={paying}
              onClick={() => setPaidTarget(null)}
            >
              Cancel
            </Button>
            <Button
              className="bg-[#2D4F35] text-white hover:bg-[#3A6B47]"
              disabled={paying}
              onClick={() => void submitMarkPaid()}
            >
              {paying ? (
                <Loader2 className="mr-1 h-4 w-4 animate-spin" />
              ) : (
                <Banknote className="mr-1 h-4 w-4" />
              )}
              Confirm payment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ---------- void confirmation ---------- */}
      <AlertDialog
        open={voidTarget !== null}
        onOpenChange={(o) => {
          if (!o) setVoidTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Void invoice {voidTarget?.number ?? ""}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              The invoice stays on the record but will no longer be
              collectable, and no reminder will be sent for it. This cannot
              be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={voiding}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-rose-600 text-white hover:bg-rose-700"
              disabled={voiding}
              onClick={(e) => {
                // Keep the dialog mounted while the async void runs — a
                // closed dialog on failure would lose the retry affordance.
                e.preventDefault();
                void submitVoid();
              }}
            >
              {voiding ? (
                <Loader2 className="mr-1 h-4 w-4 animate-spin" />
              ) : (
                <Ban className="mr-1 h-4 w-4" />
              )}
              Void invoice
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ---------- new invoice dialog ---------- */}
      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New invoice</DialogTitle>
            <DialogDescription>
              Bills a university for its subscription period. Amount defaults
              to the assigned plan&apos;s monthly price × months.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-1">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">
                University<span className="text-rose-500"> *</span>
              </Label>
              <Select
                value={newForm.universityId || "pick"}
                onValueChange={(v) =>
                  setNewForm((f) => ({ ...f, universityId: v }))
                }
              >
                <SelectTrigger aria-label="University" className="w-full">
                  <SelectValue placeholder="Select university" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pick" disabled>
                    Select a university…
                  </SelectItem>
                  {(universities ?? []).map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.shortName || u.name}
                      {u.planName ? ` · ${u.planName}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {universities === null && (
                <p className="text-[11px] text-muted-foreground">
                  Loading universities…
                </p>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Billing period
                </Label>
                <Select
                  value={newForm.months}
                  onValueChange={(v) =>
                    setNewForm((f) => ({ ...f, months: v }))
                  }
                >
                  <SelectTrigger aria-label="Billing period" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">Monthly</SelectItem>
                    <SelectItem value="3">Quarterly · 3 months</SelectItem>
                    <SelectItem value="12">Yearly · 12 months</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Due date (optional)
                </Label>
                <Input
                  type="date"
                  aria-label="Due date"
                  value={newForm.dueDate}
                  onChange={(e) =>
                    setNewForm((f) => ({ ...f, dueDate: e.target.value }))
                  }
                />
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Leave the due date blank to use the default — 14 days from
              today (end of day, Asia/Dhaka).
            </p>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">
                Note (optional)
              </Label>
              <Input
                value={newForm.note}
                onChange={(e) =>
                  setNewForm((f) => ({ ...f, note: e.target.value }))
                }
                placeholder="e.g. Q1 2026 subscription"
                maxLength={500}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={creating}
              onClick={() => setNewOpen(false)}
            >
              Cancel
            </Button>
            <Button
              className="bg-[#2D4F35] text-white hover:bg-[#3A6B47]"
              disabled={creating || !newForm.universityId}
              onClick={() => void submitCreate()}
            >
              {creating ? (
                <Loader2 className="mr-1 h-4 w-4 animate-spin" />
              ) : (
                <Plus className="mr-1 h-4 w-4" />
              )}
              Create invoice
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SectionCard>
  );
}
