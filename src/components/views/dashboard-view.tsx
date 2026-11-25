"use client";

import dynamic from "next/dynamic";
import { motion } from "framer-motion";
import { LogIn, ShieldCheck } from "lucide-react";
import { useAuthStore } from "@/store/auth-store";
import { GRADIENT_BTN, PanelLoader } from "@/components/dashboards/dashboard-shared";
import { OnboardingTour } from "@/components/shared/onboarding-tour";
import { Button } from "@/components/ui/button";

/* Day 45 — each role panel is code-split so a student never downloads
 the dept-admin bundle and vice-versa. Panels are heavy (recharts,
 dialogs); dynamic import cuts the shared dashboard chunk massively. */
const SuperAdminPanel = dynamic(
 () => import("@/components/dashboards/super-admin-panel").then((m) => m.SuperAdminPanel),
 { loading: () => <PanelLoader label="Loading your panel…" /> }
);
const DeptAdminPanel = dynamic(
 () => import("@/components/dashboards/dept-admin-panel").then((m) => m.DeptAdminPanel),
 { loading: () => <PanelLoader label="Loading your panel…" /> }
);
const TeacherPanel = dynamic(
 () => import("@/components/dashboards/teacher-panel").then((m) => m.TeacherPanel),
 { loading: () => <PanelLoader label="Loading your panel…" /> }
);
const StudentPanel = dynamic(
 () => import("@/components/dashboards/student-panel").then((m) => m.StudentPanel),
 { loading: () => <PanelLoader label="Loading your panel…" /> }
);

type NavView = "home" | "department" | "login" | "pricing" | "dashboard" | "scan";

export function DashboardView({
 navigate,
 tab,
 onTabChange,
}: {
 navigate: (v: NavView, params?: Record<string, string>) => void;
 /** Active dashboard section (mirrors the ?tab= URL param). */
 tab?: string;
 /** Panel → URL sync. The sidebar rail (lg+) navigates the same
     param, so rail and in-page pills always agree. */
 onTabChange?: (tab: string) => void;
}) {
 const { user } = useAuthStore();

 if (!user) {
 return (
 <motion.div
 initial={{ opacity: 0, y: 14 }}
 animate={{ opacity: 1, y: 0 }}
 className="mx-auto max-w-md py-16 text-center"
 >
 <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#241C15] shadow-xl shadow-[#241C15]/25 glow-aurora">
 <LogIn className="h-8 w-8 text-[#FFE01B]" />
 </div>
 <h1 className="mb-1 text-xl font-bold">Login required</h1>
 <p className="mb-6 text-sm text-muted-foreground">
 Sign in to access your personalized dashboard — routines, notices,
 assignments and real-time alerts.
 </p>
 <Button
 onClick={() => navigate("login")}
 size="lg"
 className={`${GRADIENT_BTN} h-11 px-8`}
 >
 <ShieldCheck className="mr-2 h-4 w-4" /> Go to Login
 </Button>
 </motion.div>
 );
 }

 return (
 <div className="space-y-5 sm:space-y-6">
 {/* D65-66: first-login guided tour — shown once per user (persisted
     device-locally as uh_tour_done_{userId}) and role-scoped; steps
     deep-link into the panel tabs via the same ?tab= param sync. */}
 <OnboardingTour
 userId={user.id}
 role={user.role}
 onGoToTab={(tab) => onTabChange?.(tab)}
 />
 {/* Role panels — each receives the URL-driven section so the
     sidebar rail and the mobile pill row stay in sync */}
 {user.role === "super_admin" && (
 <SuperAdminPanel tab={tab} onTabChange={onTabChange} />
 )}
 {user.role === "dept_admin" && (
 <DeptAdminPanel tab={tab} onTabChange={onTabChange} />
 )}
 {user.role === "teacher" && (
 <TeacherPanel tab={tab} onTabChange={onTabChange} />
 )}
 {user.role === "student" && (
 <StudentPanel navigate={navigate} tab={tab} onTabChange={onTabChange} />
 )}
 </div>
 );
}
