"use client";

/**
 * AppSidebar — desktop (lg+) app-style navigation rail.
 *
 * Mobile keeps the bottom tab bar (MobileNav); from `lg` up the menu
 * lives on the side like a real app shell — brand on top, role-aware
 * nav in the middle, account card pinned to the bottom.
 *
 * ROLE-VISIBILITY (least-privilege UI): every item goes through the
 * same canSeePricing / role checks the header and footer use, so
 * students never see Pricing and visitors never see Dashboard.
 */

import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  GraduationCap,
  Home,
  LayoutDashboard,
  LogIn,
  LogOut,
  ScanLine,
  Tag,
} from "lucide-react";
import { useAuthStore } from "@/store/auth-store";
import { canSeePricing } from "@/lib/role-access";
import { ROLE_LABELS } from "@/lib/role-labels";
import { dashboardSectionsFor, sectionLabel } from "@/components/dashboards/dashboard-shared";
import { useLangStore, useT } from "@/store/lang-store";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import type { AppView } from "@/app/page";

interface AppSidebarProps {
  view: AppView;
  navigate: (v: AppView, params?: Record<string, string>) => void;
  /** Active dashboard section (from the ?tab= URL param). */
  tab?: string;
}

export function AppSidebar({ view, navigate, tab }: AppSidebarProps) {
  const router = useRouter();
  const { user, logout } = useAuthStore();
  /* D62-64: sidebar labels follow the Bengali/English preference. */
  const t = useT();
  const lang = useLangStore((s) => s.lang);

  /* APP-CHROME RULE: the rail belongs to the dashboard only. Public
     views (home / department / pricing / login) keep the clean
     header-nav layout — the menu never floats over the marketing
     pages. The bottom tab bar still covers mobile on every view. */
  if (view !== "dashboard") return null;

  const isStudent = user?.role === "student";

  /* Role-aware dashboard sections — the rail IS the dashboard's
     navigation now: the in-page tab strip is gone on lg+. */
  const sections = user ? dashboardSectionsFor(user.role) : [];
  const activeSection = sections.some((s) => s.value === tab)
    ? tab
    : sections[0]?.value;
  /* Explicit "URL has a ?tab= param" flag. activeSection always falls
     back to sections[0], so it can never be null and the old guard
     suppressed the Dashboard rail item forever — highlight Dashboard
     whenever NO tab is picked, the matching section when one is. */
  const hasTab = !!tab;

  const items: {
    view: AppView;
    label: string;
    icon: typeof Home;
    hint?: string;
  }[] = [
    { view: "home", label: t("navHome"), icon: Home, hint: t("hintHomeDepts") },
    ...(isStudent
      ? [{ view: "scan" as AppView, label: t("scanQr"), icon: ScanLine, hint: t("hintScanCheckin") }]
      : []),
    ...(canSeePricing(user)
      ? [{ view: "pricing" as AppView, label: t("navPricing"), icon: Tag, hint: t("hintPlansInstitutions") }]
      : []),
    user
      ? { view: "dashboard" as AppView, label: t("navDashboard"), icon: LayoutDashboard, hint: t("hintWorkspace") }
      : { view: "login" as AppView, label: t("login"), icon: LogIn, hint: t("hintStaffStudents") },
  ];

  const initials =
    user?.fullName
      ?.split(" ")
      .filter((p) => !p.includes("."))
      .slice(0, 2)
      .map((p) => p[0])
      .join("")
      .toUpperCase() || "U";

  return (
    <motion.aside
      initial={{ x: -24, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{ duration: 0.35, ease: "easeOut" }}
      className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-white/5 bg-gradient-to-b from-[#241C15] via-[#1E1812] to-[#191410] lg:flex"
      aria-label="Main navigation"
    >
      {/* soft glow accents — same premium language as the panel heroes */}
      <div aria-hidden className="pointer-events-none absolute -left-10 top-24 h-44 w-44 rounded-full bg-gold/10 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -right-14 bottom-32 h-52 w-52 rounded-full bg-[#2D4F35]/30 blur-3xl" />

      {/* brand */}
      <button
        type="button"
        onClick={() => navigate("home")}
        className="group relative flex items-center gap-3 px-5 pb-5 pt-6 text-left"
        aria-label="UniversityHub home"
      >
        <div className="relative">
          <div className="absolute inset-0 rounded-2xl bg-gold/40 blur-md transition-colors group-hover:bg-gold/60" />
          <div className="relative flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0F0C08] shadow-lg">
            <GraduationCap className="h-6 w-6 text-[#FFE01B]" strokeWidth={2.2} />
          </div>
        </div>
        <div className="min-w-0">
          <p className="font-display text-lg font-bold leading-tight text-[#EFEDE9]">
            UniversityHub<span className="text-gold">.</span>
          </p>
          <p className="text-[10px] leading-tight text-white/45">
            {t("brandTag")}
          </p>
        </div>
      </button>

      <div className="mx-5 h-px bg-white/10" aria-hidden />

      {/* nav */}
      <nav className="relative flex-1 space-y-1 overflow-y-auto px-3 py-4 [scrollbar-width:thin]">
        <p className="px-2 pb-1.5 pt-1 text-[10px] font-bold uppercase tracking-[0.18em] text-white/35">
          {t("menuLabel")}
        </p>
        {items.map((item) => {
          const Icon = item.icon;
          const active =
            view === item.view &&
            // Dashboard item lights up when no section tab is picked
            // (?tab= absent); with a tab, that section highlights instead.
            (item.view !== "dashboard" || !hasTab);
          return (
            <button
              key={item.view}
              type="button"
              onClick={() => navigate(item.view)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-all",
                active
                  ? "bg-white/10 text-white shadow-sm"
                  : "text-white/60 hover:bg-white/5 hover:text-white/90"
              )}
            >
              {/* active indicator */}
              <span
                aria-hidden
                className={cn(
                  "absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-gold transition-all",
                  active ? "opacity-100" : "opacity-0"
                )}
              />
              <span
                className={cn(
                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors",
                  active
                    ? "bg-gradient-to-br from-[#2D4F35] to-[#4A7C58] text-white shadow-md shadow-[#2D4F35]/30"
                    : "bg-white/5 text-white/60 group-hover:bg-white/10 group-hover:text-white/80"
                )}
              >
                <Icon className="h-4.5 w-4.5" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{item.label}</span>
                {item.hint && (
                  <span className="block truncate text-[10px] text-white/40">{item.hint}</span>
                )}
              </span>
            </button>
          );
        })}

        {/* ---- Dashboard sections (role-aware) ---- */}
        {sections.length > 0 && (
          <div className="pt-3">
            <div className="mx-2 mb-2 h-px bg-white/10" aria-hidden />
            <p className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-white/35">
              {t("navDashboard")}
            </p>
            <div className="space-y-0.5">
              {sections.map((s) => {
                const Icon = s.icon;
                const active = s.value === activeSection;
                return (
                  <button
                    key={s.value}
                    type="button"
                    onClick={() => navigate("dashboard", { tab: s.value })}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-all",
                      active
                        ? "bg-white/10 text-white"
                        : "text-white/55 hover:bg-white/5 hover:text-white/90"
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "absolute left-0 top-1/2 h-4.5 w-1 -translate-y-1/2 rounded-r-full bg-gold transition-all",
                        active ? "opacity-100" : "opacity-0"
                      )}
                    />
                    <span
                      className={cn(
                        "flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors",
                        active
                          ? "bg-gradient-to-br from-[#2D4F35] to-[#4A7C58] text-white shadow-sm"
                          : "bg-white/5 text-white/55 group-hover:bg-white/10 group-hover:text-white/80"
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <span className="truncate text-[13px] font-semibold">
                      {sectionLabel(s.value, s.label, lang)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </nav>

      {/* account */}
      <div className="relative border-t border-white/10 p-3">
        {user ? (
          <div className="flex items-center gap-2.5 rounded-xl bg-white/5 p-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#2D4F35] to-[#4A7C58] text-xs font-bold text-white shadow-md">
              {initials}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-bold text-white/90">
                {user.fullName}
              </span>
              <span className="block truncate text-[10px] text-white/45">
                {ROLE_LABELS[user.role]}
                {user.departmentName ? ` · ${user.departmentName}` : ""}
              </span>
            </span>
            <button
              type="button"
              aria-label={t("logout")}
              title={t("logout")}
              onClick={() => {
                void (async () => {
                  try {
                    await logout();
                  } catch {
                    /* The store clears the local user regardless — the
                       server session may linger, so say so instead of
                       failing silently. */
                    toast({
                      title: "Sign-out failed",
                      description:
                        "Sign-out failed on the server — you are signed out here.",
                      variant: "destructive",
                    });
                  } finally {
                    navigate("home");
                  }
                })();
              }}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/50 transition-colors hover:bg-rose-500/15 hover:text-rose-300"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => navigate("login")}
            className="btn-shine flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-br from-[#2D4F35] to-[#4A7C58] px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-[#2D4F35]/30 transition-transform hover:scale-[1.02]"
          >
            <LogIn className="h-4 w-4" />
            {t("loginPortal")}
          </button>
        )}
        <p className="pt-2 text-center text-[9px] text-white/25">
          {t("installableNote")}
        </p>
      </div>
    </motion.aside>
  );
}
