/**
 * Lightweight Bengali/English i18n (Phase 5, D62-64).
 *
 * No i18n runtime dependency — a typed flat dictionary plus two helpers.
 * English is the source of truth; Bengali covers the app shell (header,
 * sidebar, mobile nav, dashboard tab labels, help center and the
 * onboarding tour) so every screen's navigation reads natively in both
 * languages. Deep feature strings stay English and fall back safely.
 */

export type Lang = "en" | "bn";

export const LANGS: { value: Lang; label: string; short: string }[] = [
 { value: "en", label: "English", short: "EN" },
 { value: "bn", label: "বাংলা", short: "বাং" },
];

const en = {
 // header / shell
 brandTag: "Academic Management Platform",
 navHome: "Home",
 navPricing: "Pricing",
 navDashboard: "Dashboard",
 navHelp: "Help",
 login: "Login",
 logout: "Log out",
 myDashboard: "My Dashboard",
 myProfile: "My Profile",
 accountMenu: "Account menu",
 toggleTheme: "Toggle theme",
 search: "Search",
 searchPlaceholder: "Search students, courses, notices, classes…",
 searchHint: "Type at least 2 characters — results are scoped to your role.",
 searchNoMatch: "No matches",
 searchTry: "Try a name, roll number, course code or notice title.",
 searchLabel: "Universities",
 searchLabelUsers: "Platform users",
 searchLabelStudents: "Students",
 searchLabelTeachers: "Teachers",
 searchLabelCourses: "Courses",
 searchLabelNotices: "Notices",
 searchLabelClasses: "Classes",

 // menu (sidebar / mobile nav)
 menuLabel: "Menu",
 scanQr: "Scan QR",
 loginToStart: "Login",

 // dashboard sections — shared
 tabOverview: "Overview",
 tabAnalytics: "Analytics",
 tabSchedule: "Schedule",
 tabChanges: "Class Changes",
 tabReports: "Report Center",
 tabUniversities: "Universities",
 tabUsers: "Platform Users",
 tabPlans: "Plans & Billing",
 tabActivity: "Activity",
 tabSystem: "System Control",
 tabMySchedule: "My Schedule",
 tabAttendance: "Attendance",
 tabTeachers: "Teachers",
 tabStudents: "Students",
 tabCourses: "Courses",
 tabPrograms: "Programs",
 tabRooms: "Rooms & Slots",
 tabNotices: "Notices",
 tabAssignments: "Assignments",
 tabResults: "Results",
 tabDocuments: "Documents",
 tabInsights: "Insights",
 tabRoutine: "Today & Routine",
 tabPerformance: "Performance",
 tabAlerts: "Alerts",
 tabProfile: "Profile",

 // notifications
 notifications: "Notifications",
 markAllRead: "Mark all read",
 noNotifications: "No notifications yet",
 notifSettings: "Notification settings",

 // help center
 helpTitle: "Help Center",
 helpSubtitle: "Quick guides, answers and a direct line to support.",
 helpSupportTitle: "Contact support",
 helpSupportBody: "Reach the department office or the platform team — we usually reply within one working day.",
 helpSupportCta: "Email support",
 helpFaqTitle: "Frequently asked questions",
 helpGuidesTitle: "Quick guides for your role",

 // onboarding tour
 tourWelcome: "Welcome to UniversityHub",
 tourNext: "Next",
 tourBack: "Back",
 tourFinish: "Get started",
 tourSkip: "Skip tour",
 tourDoneTitle: "You're all set",
 tourReplay: "Replay tour",

 // language toggle
 language: "Language",
} as const;

export type TKey = keyof typeof en;

const bn: Record<TKey, string> = {
 // header / shell
 brandTag: "একাডেমিক ম্যানেজমেন্ট প্ল্যাটফর্ম",
 navHome: "হোম",
 navPricing: "প্যাকেজ",
 navDashboard: "ড্যাশবোর্ড",
 navHelp: "সহায়তা",
 login: "লগইন",
 logout: "লগ আউট",
 myDashboard: "আমার ড্যাশবোর্ড",
 myProfile: "আমার প্রোফাইল",
 accountMenu: "অ্যাকাউন্ট মেনু",
 toggleTheme: "থিম পরিবর্তন",
 search: "খুঁজুন",
 searchPlaceholder: "শিক্ষার্থী, কোর্স, নোটিশ, ক্লাস খুঁজুন…",
 searchHint: "কমপক্ষে ২ অক্ষর লিখুন — ফলাফল আপনার ভূমিকা অনুযায়ী দেখানো হবে।",
 searchNoMatch: "কিছু পাওয়া যায়নি",
 searchTry: "নাম, রোল নম্বর, কোর্স কোড বা নোটিশের শিরোনাম দিয়ে খুঁজুন।",
 searchLabel: "বিশ্ববিদ্যালয়",
 searchLabelUsers: "প্ল্যাটফর্ম ব্যবহারকারী",
 searchLabelStudents: "শিক্ষার্থী",
 searchLabelTeachers: "শিক্ষক",
 searchLabelCourses: "কোর্স",
 searchLabelNotices: "নোটিশ",
 searchLabelClasses: "ক্লাস",

 // menu
 menuLabel: "মেনু",
 scanQr: "কিউআর স্ক্যান",
 loginToStart: "লগইন",

 // dashboard sections
 tabOverview: "সারসংক্ষেপ",
 tabAnalytics: "বিশ্লেষণ",
 tabSchedule: "সময়সূচি",
 tabChanges: "ক্লাস পরিবর্তন",
 tabReports: "রিপোর্ট সেন্টার",
 tabUniversities: "বিশ্ববিদ্যালয়",
 tabUsers: "ব্যবহারকারী",
 tabPlans: "প্যাকেজ ও বিলিং",
 tabActivity: "কার্যক্রম",
 tabSystem: "সিস্টেম নিয়ন্ত্রণ",
 tabMySchedule: "আমার সময়সূচি",
 tabAttendance: "উপস্থিতি",
 tabTeachers: "শিক্ষক",
 tabStudents: "শিক্ষার্থী",
 tabCourses: "কোর্স",
 tabPrograms: "প্রোগ্রাম",
 tabRooms: "রুম ও স্লট",
 tabNotices: "নোটিশ",
 tabAssignments: "অ্যাসাইনমেন্ট",
 tabResults: "ফলাফল",
 tabDocuments: "ডকুমেন্ট",
 tabInsights: "অন্তর্দৃষ্টি",
 tabRoutine: "আজকের রুটিন",
 tabPerformance: "পারফরম্যান্স",
 tabAlerts: "সতর্কতা",
 tabProfile: "প্রোফাইল",

 // notifications
 notifications: "বিজ্ঞপ্তি",
 markAllRead: "সব পড়া হয়েছে",
 noNotifications: "এখনো কোনো বিজ্ঞপ্তি নেই",
 notifSettings: "বিজ্ঞপ্তি সেটিংস",

 // help center
 helpTitle: "সহায়তা কেন্দ্র",
 helpSubtitle: "দ্রুত গাইড, প্রশ্নোত্তর এবং সরাসরি সহায়তা।",
 helpSupportTitle: "সহায়তার জন্য যোগাযোগ",
 helpSupportBody: "ডিপার্টমেন্ট অফিস বা প্ল্যাটফর্ম টিমের সাথে যোগাযোগ করুন — সাধারণত এক কর্মদিবসের মধ্যে উত্তর পাবেন।",
 helpSupportCta: "ইমেইল করুন",
 helpFaqTitle: "সাধারণ প্রশ্নাবলী",
 helpGuidesTitle: "আপনার ভূমিকার দ্রুত গাইড",

 // onboarding tour
 tourWelcome: "UniversityHub-এ স্বাগতম",
 tourNext: "পরবর্তী",
 tourBack: "পূর্ববর্তী",
 tourFinish: "শুরু করুন",
 tourSkip: "ট্যুর বাদ দিন",
 tourDoneTitle: "আপনি প্রস্তুত",
 tourReplay: "ট্যুর আবার দেখুন",

 // language toggle
 language: "ভাষা",
};

export const dict: Record<Lang, Record<TKey, string>> = { en, bn };

/** Translate a key (missing Bengali entries fall back to English). */
export function tr(lang: Lang, key: TKey): string {
 return dict[lang]?.[key] ?? en[key] ?? key;
}
