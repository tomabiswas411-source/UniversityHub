"use client";

/**
 * Help Center (Phase 5, D67-68) — rendered as the `?view=help` view.
 *
 * Three blocks:
 *  1. Role-based quick guides — four cards with numbered getting-started
 *     steps written against the app's REAL tabs (grounded in the
 *     DASHBOARD_SECTIONS registry; each card also renders the role's tab
 *     chips as a small "where things live" map).
 *  2. FAQ — state-based collapsible Q&A (no accordion primitive in the
 *     UI kit) with a lightweight client-side keyword filter.
 *  3. Contact-support card — mailto CTA plus a note that department
 *     heads can reach the platform super admin directly.
 *
 * Every visible string goes through the i18n dictionary (EN + BN).
 */

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
 Building2,
 ChevronDown,
 Compass,
 GraduationCap,
 LifeBuoy,
 Mail,
 Phone,
 Search,
 ShieldCheck,
 User,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { tr, type TKey } from "@/lib/i18n";
import { useT, useLangStore } from "@/store/lang-store";
import { useAuthStore } from "@/store/auth-store";
import { DASHBOARD_SECTIONS, GRADIENT_BTN, sectionLabel } from "@/components/dashboards/dashboard-shared";
import type { UserRole } from "@/types";

const SUPPORT_EMAIL = "support@universityhub.com";

type HelpNavigate = (
 v: "home" | "dashboard",
 params?: Record<string, string>
) => void;

/* ---------------- Role quick guides ---------------- */
const GUIDES: {
 role: UserRole;
 icon: LucideIcon;
 roleKey: TKey;
 introKey: TKey;
 stepsKey: TKey;
}[] = [
 {
 role: "student",
 icon: GraduationCap,
 roleKey: "roleStudent",
 introKey: "guideStudentIntro",
 stepsKey: "guideStudentSteps",
 },
 {
 role: "teacher",
 icon: User,
 roleKey: "roleTeacher",
 introKey: "guideTeacherIntro",
 stepsKey: "guideTeacherSteps",
 },
 {
 role: "dept_admin",
 icon: Building2,
 roleKey: "roleDeptAdmin",
 introKey: "guideDeptIntro",
 stepsKey: "guideDeptSteps",
 },
 {
 role: "super_admin",
 icon: ShieldCheck,
 roleKey: "roleSuperAdmin",
 introKey: "guideSuperIntro",
 stepsKey: "guideSuperSteps",
 },
];

/* ---------------- FAQ (Q/A pairs, matched by number) ---------------- */
const FAQ_ITEMS: { q: TKey; a: TKey }[] = [
 { q: "faq1Q", a: "faq1A" },
 { q: "faq2Q", a: "faq2A" },
 { q: "faq3Q", a: "faq3A" },
 { q: "faq4Q", a: "faq4A" },
 { q: "faq5Q", a: "faq5A" },
 { q: "faq6Q", a: "faq6A" },
 { q: "faq7Q", a: "faq7A" },
 { q: "faq8Q", a: "faq8A" },
 { q: "faq9Q", a: "faq9A" },
 { q: "faq10Q", a: "faq10A" },
];

export function HelpCenterView({ navigate }: { navigate: HelpNavigate }) {
 const t = useT();
 const lang = useLangStore((s) => s.lang);
 const user = useAuthStore((s) => s.user);

 const [query, setQuery] = useState("");
 /* First question starts expanded so the pattern is discoverable. */
 const [openFaq, setOpenFaq] = useState<number | null>(0);

 /* Client-side keyword filter across questions and answers. */
 const q = query.trim().toLowerCase();
 const faq = FAQ_ITEMS.map((item, i) => ({
 n: i + 1,
 qText: tr(lang, item.q),
 aText: tr(lang, item.a),
 })).filter(
 (item) =>
 !q || item.qText.toLowerCase().includes(q) || item.aText.toLowerCase().includes(q)
 );

 /* Replay the onboarding tour: clear the per-user dismissal flag, then
     land on the dashboard — the tour re-arms on mount there. */
 const replayTour = () => {
 if (user?.id) {
 try {
 window.localStorage.removeItem(`uh_tour_done_${user.id}`);
 } catch {
 /* storage unavailable — navigation alone is harmless */
 }
 }
 navigate("dashboard");
 };

 return (
 <div className="mx-auto max-w-5xl">
 {/* Header */}
 <div className="mx-auto flex max-w-2xl flex-col items-center gap-2 py-6 text-center sm:py-10">
 <span className="relative">
 <span className="absolute inset-0 rounded-2xl bg-gold/40 blur-lg" aria-hidden />
 <span className="relative flex h-12 w-12 items-center justify-center rounded-2xl bg-[#241C15] shadow-lg shadow-[#241C15]/25">
 <LifeBuoy className="h-6 w-6 text-[#FFE01B]" aria-hidden />
 </span>
 </span>
 <h1 className="font-display text-2xl font-bold sm:text-3xl">{t("helpTitle")}</h1>
 <p className="text-sm text-muted-foreground sm:text-base">{t("helpSubtitle")}</p>
 </div>

 {/* Role-based quick guides */}
 <section aria-labelledby="help-guides-title">
 <h2 id="help-guides-title" className="font-display text-xl font-bold sm:text-2xl">
 {t("helpGuidesTitle")}
 </h2>
 <p className="mt-1 text-sm text-muted-foreground">{t("helpGuidesSubtitle")}</p>
 <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
 {GUIDES.map((guide) => {
 const steps = tr(lang, guide.stepsKey).split("|");
 const tabs = DASHBOARD_SECTIONS[guide.role];
 const Icon = guide.icon;
 return (
 <div
 key={guide.role}
 className="flex flex-col rounded-xl border bg-card p-4 shadow-sm transition-shadow hover:shadow-md sm:p-5"
 >
 <div className="flex items-center gap-3">
 <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold/25">
 <Icon className="h-5 w-5 text-[#8A7000] dark:text-gold" aria-hidden />
 </span>
 <div className="min-w-0">
 <h3 className="text-sm font-bold sm:text-base">{t(guide.roleKey)}</h3>
 <p className="text-xs text-muted-foreground">{t(guide.introKey)}</p>
 </div>
 </div>
 <ol className="mt-3.5 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-muted-foreground marker:font-semibold marker:text-[#2D4F35] dark:marker:text-[#7FB08F]">
 {steps.map((step, i) => (
 <li key={i}>{step}</li>
 ))}
 </ol>
 {/* Where things live — the role's real dashboard tabs */}
 <div className="mt-4 flex flex-wrap gap-1.5 border-t pt-3">
 {tabs.map((tab) => (
 <Badge
 key={tab.value}
 variant="outline"
 className="rounded-md px-1.5 py-0 text-[10px] font-semibold text-muted-foreground"
 >
 {sectionLabel(tab.value, tab.label, lang)}
 </Badge>
 ))}
 </div>
 </div>
 );
 })}
 </div>
 </section>

 {/* FAQ */}
 <section aria-labelledby="help-faq-title" className="mt-8 sm:mt-12">
 <h2 id="help-faq-title" className="font-display text-xl font-bold sm:text-2xl">
 {t("helpFaqTitle")}
 </h2>
 <div className="relative mt-3 max-w-md">
 <Search
 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
 aria-hidden
 />
 <input
 type="search"
 value={query}
 onChange={(e) => setQuery(e.target.value)}
 placeholder={t("helpSearchPlaceholder")}
 aria-label={t("helpSearchPlaceholder")}
 className="h-10 w-full rounded-xl border bg-card pl-9 pr-3 text-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-[#2D4F35]/50 focus-visible:ring-2 focus-visible:ring-[#2D4F35]/20"
 />
 </div>
 <div className="mt-4 space-y-2">
 {faq.length === 0 ? (
 <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
 {t("helpFaqNoMatch")}
 </p>
 ) : (
 faq.map((item, i) => {
 const open = openFaq === i;
 return (
 <div key={item.n} className="overflow-hidden rounded-xl border bg-card">
 <button
 type="button"
 onClick={() => setOpenFaq(open ? null : i)}
 aria-expanded={open}
 aria-controls={`faq-panel-${item.n}`}
 className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#2D4F35]"
 >
 <span className="text-sm font-semibold sm:text-[15px]">{item.qText}</span>
 <ChevronDown
 className={cn(
 "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200",
 open && "rotate-180"
 )}
 aria-hidden
 />
 </button>
 <AnimatePresence initial={false}>
 {open && (
 <motion.div
 id={`faq-panel-${item.n}`}
 role="region"
 initial={{ height: 0, opacity: 0 }}
 animate={{ height: "auto", opacity: 1 }}
 exit={{ height: 0, opacity: 0 }}
 transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
 className="overflow-hidden"
 >
 <p className="border-t px-4 py-3 text-sm leading-relaxed text-muted-foreground">
 {item.aText}
 </p>
 </motion.div>
 )}
 </AnimatePresence>
 </div>
 );
 })
 )}
 </div>
 </section>

 {/* Contact support */}
 <section aria-labelledby="help-support-title" className="mt-8 pb-2 sm:mt-12">
 <div className="overflow-hidden rounded-2xl bg-[#241C15] text-[#EFEDE9] shadow-xl shadow-[#241C15]/20">
 <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
 <div className="min-w-0">
 <h2 id="help-support-title" className="font-display text-lg font-bold sm:text-xl">
 {t("helpSupportTitle")}
 </h2>
 <p className="mt-1 max-w-md text-sm leading-relaxed text-[#EFEDE9]/70">
 {t("helpSupportBody")}
 </p>
 <div className="mt-3 flex flex-col gap-1.5 text-sm">
 <a
 href={`mailto:${SUPPORT_EMAIL}`}
 className="inline-flex items-center gap-2 font-semibold text-[#FFE01B] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFE01B]"
 >
 <Mail className="h-4 w-4" aria-hidden /> {SUPPORT_EMAIL}
 </a>
 <span className="inline-flex items-center gap-2 text-[#EFEDE9]/80">
 <Phone className="h-4 w-4" aria-hidden /> +880 1XXX-XXXXXX
 </span>
 <span className="text-xs text-[#EFEDE9]/60">{t("helpSupportHours")}</span>
 </div>
 </div>
 <div className="flex shrink-0 flex-col gap-2">
 <a
 href={`mailto:${SUPPORT_EMAIL}?subject=UniversityHub%20support%20request`}
 className={cn(
 "inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold",
 GRADIENT_BTN
 )}
 >
 <Mail className="h-4 w-4" aria-hidden /> {t("helpSupportCta")}
 </a>
 {user && (
 <button
 type="button"
 onClick={replayTour}
 className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[#EFEDE9]/25 px-4 text-sm font-semibold text-[#EFEDE9] transition-colors hover:bg-[#EFEDE9]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFE01B]"
 >
 <Compass className="h-4 w-4" aria-hidden /> {t("tourReplay")}
 </button>
 )}
 </div>
 </div>
 <p className="border-t border-[#EFEDE9]/15 px-5 py-3 text-xs leading-relaxed text-[#EFEDE9]/60 sm:px-6">
 {t("helpSupportNote")}
 </p>
 </div>
 </section>
 </div>
 );
}
