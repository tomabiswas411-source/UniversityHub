"use client";

/**
 * Onboarding tour (Phase 5, D65-66).
 *
 * A first-login guided tour, shown ONCE per user: the dismissal is
 * persisted in localStorage under `uh_tour_done_{userId}` — the same
 * per-user device-local pattern as `uh_lang_{userId}` in the language
 * store, so two accounts on one device each get their own tour.
 *
 * Steps are role-scoped and name the REAL dashboard tabs from the
 * DASHBOARD_SECTIONS registry; each step can deep-link via the existing
 * `?view=dashboard&tab=…` param (onGoToTab is wired to onTabChange by
 * dashboard-view.tsx). The card is a bottom-anchored, non-blocking
 * dialog — the dashboard stays usable behind it; Escape skips the tour.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, CheckCircle2, ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { tr, type TKey } from "@/lib/i18n";
import { useLangStore } from "@/store/lang-store";
import { dashboardSectionsFor, sectionLabel } from "@/components/dashboards/dashboard-shared";
import type { UserRole } from "@/types";

const TOUR_DONE_PREFIX = "uh_tour_done_";
/** Small pause after mount so the panel paints before the tour rises. */
const SHOW_DELAY_MS = 900;

interface TourStep {
 /** Dashboard tab this step highlights (registry value). */
 tab: string;
 titleKey: TKey;
 bodyKey: TKey;
}

const TOUR_STEPS: Record<UserRole, readonly TourStep[]> = {
 student: [
 { tab: "routine", titleKey: "tourStudent1T", bodyKey: "tourStudent1B" },
 { tab: "notices", titleKey: "tourStudent2T", bodyKey: "tourStudent2B" },
 { tab: "assignments", titleKey: "tourStudent3T", bodyKey: "tourStudent3B" },
 { tab: "results", titleKey: "tourStudent4T", bodyKey: "tourStudent4B" },
 { tab: "alerts", titleKey: "tourStudent5T", bodyKey: "tourStudent5B" },
 ],
 teacher: [
 { tab: "schedule", titleKey: "tourTeacher1T", bodyKey: "tourTeacher1B" },
 { tab: "attendance", titleKey: "tourTeacher2T", bodyKey: "tourTeacher2B" },
 { tab: "changes", titleKey: "tourTeacher3T", bodyKey: "tourTeacher3B" },
 { tab: "assignments", titleKey: "tourTeacher4T", bodyKey: "tourTeacher4B" },
 { tab: "notices", titleKey: "tourTeacher5T", bodyKey: "tourTeacher5B" },
 ],
 dept_admin: [
 { tab: "overview", titleKey: "tourDept1T", bodyKey: "tourDept1B" },
 { tab: "teachers", titleKey: "tourDept2T", bodyKey: "tourDept2B" },
 { tab: "courses", titleKey: "tourDept3T", bodyKey: "tourDept3B" },
 { tab: "notices", titleKey: "tourDept4T", bodyKey: "tourDept4B" },
 { tab: "analytics", titleKey: "tourDept5T", bodyKey: "tourDept5B" },
 ],
 super_admin: [
 { tab: "universities", titleKey: "tourSuper1T", bodyKey: "tourSuper1B" },
 { tab: "plans", titleKey: "tourSuper2T", bodyKey: "tourSuper2B" },
 { tab: "users", titleKey: "tourSuper3T", bodyKey: "tourSuper3B" },
 { tab: "analytics", titleKey: "tourSuper4T", bodyKey: "tourSuper4B" },
 { tab: "activity", titleKey: "tourSuper5T", bodyKey: "tourSuper5B" },
 ],
};

/** True when the user has already completed (or skipped) their tour. */
export function hasSeenTour(userId: string | null | undefined): boolean {
 try {
 return typeof window !== "undefined" && !!userId && window.localStorage.getItem(`${TOUR_DONE_PREFIX}${userId}`) != null;
 } catch {
 return false;
 }
}

export function OnboardingTour({
 userId,
 role,
 onGoToTab,
}: {
 userId: string | null | undefined;
 role: UserRole | null | undefined;
 /** Deep-links a step to its dashboard tab (URL ?tab= sync). */
 onGoToTab?: (tab: string) => void;
}) {
 const lang = useLangStore((s) => s.lang);
 const t = useCallback((k: TKey) => tr(lang, k), [lang]);
 const [open, setOpen] = useState(false);
 const [stepIndex, setStepIndex] = useState(0);
 const cardRef = useRef<HTMLDivElement>(null);

 const steps = role ? (TOUR_STEPS[role] ?? []) : [];
 const step = steps[Math.min(stepIndex, Math.max(steps.length - 1, 0))];
 const isLast = steps.length > 0 && stepIndex >= steps.length - 1;

 /* Show once per user: skip entirely when the dismissal flag exists. */
 useEffect(() => {
 if (!userId || !role) return;
 const key = `${TOUR_DONE_PREFIX}${userId}`;
 let seen: string | null = null;
 try {
 seen = window.localStorage.getItem(key);
 } catch {
 /* storage unavailable — show the tour, fail silently on write */
 }
 if (seen) return;
 const timer = window.setTimeout(() => {
 setStepIndex(0);
 setOpen(true);
 }, SHOW_DELAY_MS);
 return () => window.clearTimeout(timer);
 }, [userId, role]);

 /* Persist dismissal (any exit path) and close. */
 const dismiss = useCallback(() => {
 try {
 if (userId) window.localStorage.setItem(`${TOUR_DONE_PREFIX}${userId}`, String(Date.now()));
 } catch {
 /* ignore */
 }
 setOpen(false);
 }, [userId]);

 /* Focus management + Escape/arrows while open. */
 useEffect(() => {
 if (!open) return;
 const focusTimer = window.setTimeout(() => cardRef.current?.focus(), 60);
 const onKey = (e: KeyboardEvent) => {
 if (e.key === "Escape") dismiss();
 else if (e.key === "ArrowRight" && !isLast) setStepIndex((i) => Math.min(i + 1, steps.length - 1));
 else if (e.key === "ArrowLeft") setStepIndex((i) => Math.max(i - 1, 0));
 };
 window.addEventListener("keydown", onKey);
 return () => {
 window.clearTimeout(focusTimer);
 window.removeEventListener("keydown", onKey);
 };
 }, [open, dismiss, isLast, steps.length]);

 /* Translated tab name for the "Go to this tab" action. */
 const tabName = (() => {
 if (!step || !role) return "";
 const section = dashboardSectionsFor(role).find((s) => s.value === step.tab);
 return section ? sectionLabel(section.value, section.label, lang) : step.tab;
 })();

 /* AnimatePresence stays mounted so the exit animation runs when the
 tour closes — the conditional card lives inside it. */
 return (
 <AnimatePresence>
 {open && step && steps.length > 0 && (
 <motion.div
 key="onboarding-tour"
 initial={{ opacity: 0 }}
 animate={{ opacity: 1 }}
 exit={{ opacity: 0 }}
 transition={{ duration: 0.2 }}
 className="pointer-events-none fixed inset-x-0 bottom-0 z-[80] flex justify-center px-3 pb-4 pt-2 sm:pb-6"
 >
 <motion.div
 ref={cardRef}
 tabIndex={-1}
 role="dialog"
 aria-label={t("tourWelcome")}
 initial={{ y: 48, opacity: 0, scale: 0.98 }}
 animate={{ y: 0, opacity: 1, scale: 1 }}
 exit={{ y: 32, opacity: 0, scale: 0.98 }}
 transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
 className="pointer-events-auto w-full max-w-lg rounded-2xl border bg-card p-4 shadow-2xl shadow-[#241C15]/25 outline-none sm:p-5"
 >
 {/* Header: step counter (or the "all set" badge on the last step) + skip */}
 <div className="mb-2.5 flex items-center justify-between gap-3">
 {isLast ? (
 <span className="inline-flex items-center gap-1.5 rounded-full bg-green/10 px-2.5 py-1 text-xs font-bold text-green">
 <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
 {t("tourDoneTitle")}
 </span>
 ) : (
 <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
 {t("tourStepCounter")
 .replace("{n}", String(stepIndex + 1))
 .replace("{m}", String(steps.length))}
 </span>
 )}
 <button
 type="button"
 onClick={dismiss}
 className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#2D4F35]"
 >
 <X className="h-3.5 w-3.5" aria-hidden />
 {t("tourSkip")}
 </button>
 </div>

 {/* Step content */}
 <div aria-live="polite">
 <h2 className="font-display text-lg font-bold leading-snug text-heading">
 {t(step.titleKey)}
 </h2>
 <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t(step.bodyKey)}</p>
 </div>

 {/* Go to the tab this step is about (real ?tab= navigation) */}
 <button
 type="button"
 onClick={() => onGoToTab?.(step.tab)}
 className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[#2D4F35]/30 bg-green/5 px-3 py-1.5 text-xs font-bold text-green transition-colors hover:bg-green/10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#2D4F35]"
 >
 {t("tourGoToTab")}: {tabName}
 <ArrowRight className="h-3.5 w-3.5" aria-hidden />
 </button>

 {/* Footer: dots + Back/Next */}
 <div className="mt-4 flex items-center justify-between gap-3 border-t pt-3">
 <div className="flex items-center gap-1.5" aria-hidden>
 {steps.map((s, i) => (
 <button
 key={s.tab + String(i)}
 type="button"
 tabIndex={-1}
 onClick={() => setStepIndex(i)}
 className={cn(
 "h-1.5 rounded-full transition-all",
 i === stepIndex ? "w-5 bg-[#2D4F35] dark:bg-[#7FB08F]" : "w-1.5 bg-muted-foreground/35 hover:bg-muted-foreground/60"
 )}
 />
 ))}
 </div>
 <div className="flex items-center gap-2">
 <Button
 variant="outline"
 size="sm"
 className="h-8 rounded-lg"
 onClick={() => setStepIndex((i) => Math.max(i - 1, 0))}
 disabled={stepIndex === 0}
 >
 <ChevronLeft className="h-4 w-4" aria-hidden /> {t("tourBack")}
 </Button>
 {isLast ? (
 <Button size="sm" className="h-8 rounded-lg" onClick={dismiss}>
 {t("tourFinish")} <ChevronRight className="h-4 w-4" aria-hidden />
 </Button>
 ) : (
 <Button
 size="sm"
 className="h-8 rounded-lg"
 onClick={() => setStepIndex((i) => Math.min(i + 1, steps.length - 1))}
 >
 {t("tourNext")} <ChevronRight className="h-4 w-4" aria-hidden />
 </Button>
 )}
 </div>
 </div>
 </motion.div>
 </motion.div>
 )}
 </AnimatePresence>
 );
}
