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
 // shell extras (sidebar hints, mobile nav, search chrome)
 hintHomeDepts: "Universities & departments",
 hintWorkspace: "Your workspace",
 hintPlansInstitutions: "Plans for institutions",
 hintScanCheckin: "Attendance check-in",
 hintStaffStudents: "Staff & students",
 installableNote: "Installable app · works offline",
 loginPortal: "Login Portal",
 scanShort: "Scan",
 mobileNavAria: "Mobile navigation",
 scanQrAria: "Scan attendance QR",
 clearSearch: "Clear search",
 searchTitle: "Global search",
 searchDesc: "Search students, teachers, courses, notices and classes — scoped to your role.",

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
 tabExams: "Exams",
 tabAi: "AI Assistant",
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
 helpGuidesSubtitle: "Five-minute walkthroughs — pick your role and follow along.",
 helpSearchPlaceholder: "Search questions…",
 helpFaqNoMatch: "No questions match your search.",
 helpSupportEmailLabel: "Email",
 helpSupportPhoneLabel: "Phone",
 helpSupportHours: "Support hours: Sat–Thu, 9:00–17:00 (BST).",
 helpSupportNote: "Department heads can also reach the platform super admin directly from the dashboard.",
 helpLearnMore: "Learn more in the Help Center",

 // role names (help center guide cards)
 roleStudent: "Student",
 roleTeacher: "Teacher",
 roleDeptAdmin: "Department Head",
 roleSuperAdmin: "Super Admin",

 // role quick guides (steps are "|"-separated lists)
 guideStudentIntro: "New here? Seven short steps to your first week.",
 guideTeacherIntro: "From timetable to attendance to results — the daily loop.",
 guideDeptIntro: "Set up your department once, then keep it humming.",
 guideSuperIntro: "Run the whole platform from one console.",
 guideStudentSteps:
 "Open Today & Routine to see today's classes and your full weekly timetable|Start of class: open Scan QR from the menu and scan the code your teacher shows|Read Notices for exam dates, holidays and announcements|Submit work under Assignments before the deadline|Check Results once teachers publish CT, midterm and final marks|Watch Performance for subject-wise trends, and Alerts when attendance nears the 75% line|Download admit cards and papers from Documents",
 guideTeacherSteps:
 "Check My Schedule for today's classes, rooms and live changes|Open Attendance and mark the register for each class|Start a timed QR attendance window when students should self check-in|Cancel or reschedule a class under Class Changes — everyone is notified instantly|Publish Assignments and enter Results from their tabs|Post Notices so your department and students stay informed",
 guideDeptSteps:
 "Get the daily pulse on Overview — headcounts, live QR windows and pinned notices|Add Teachers and Students under their tabs; students sign in with ID number + roll|Set up Programs, Courses and Rooms & Slots before drawing the timetable|Build the weekly routine in Schedule and publish it|Post Notices for exams, events and schedule changes|Track Attendance Rate and the at-risk list in Analytics|Export mark sheets and registers from Report Center",
 guideSuperSteps:
 "Register universities under Universities and open one to set it up|Assign or change plans in Plans & Billing — renewals are flagged there|Review Platform Users across every tenant|Watch Analytics for platform-wide adoption and attendance|Download signed exports from Report Center|Audit sensitive actions in Activity and tune System Control",

 // help center FAQ (Q/A pairs, matched by number)
 faq1Q: "What happens if my attendance falls below 75%?",
 faq1A: "The exam-permission line is 75%. When your rate nears it, an alert appears in your Alerts tab and your department sees you on the auto at-risk list. Late arrivals still count as attended — but go to class.",
 faq2Q: "How do QR attendance sessions work?",
 faq2A: "Your teacher opens a timed QR window during class. Scan the code from the Scan QR menu item and you are marked present instantly — no signature sheet. The window closes itself when the timer ends.",
 faq3Q: "Can I use UniversityHub in Bengali?",
 faq3A: "Yes. Switch the language from the header toggle — menus, tabs and this help center translate to Bengali. The preference is remembered per account on this device.",
 faq4Q: "Do notifications have sounds or push alerts?",
 faq4A: "New notifications appear in the bell with a soft sound while the app is open. UniversityHub also installs as a PWA — allow push notifications when prompted and supported browsers will alert you in the background.",
 faq5Q: "Does UniversityHub work offline?",
 faq5A: "The app installs as a PWA and caches its shell, so it opens without a network. Live data — attendance, notices, results — still needs a connection and syncs once you are back online.",
 faq6Q: "What is the password policy?",
 faq6A: "Passwords must be at least 8 characters. Staff accounts are created by the department office; students sign in with ID number + roll, so keep those private.",
 faq7Q: "Why can't I see my routine or results?",
 faq7A: "Your department publishes the timetable and results. If a tab looks empty, the office has not published data yet — give it a little time or ask the department office.",
 faq8Q: "What do the plans limit?",
 faq8A: "Each plan caps how many departments, teachers and students a university can add, and unlocks features like analytics. The super admin can upgrade anytime from Plans & Billing.",
 faq9Q: "Who can edit my profile?",
 faq9A: "Students' academic records are office-controlled — the department updates them. Teachers and admins can edit their own contact details from My Profile in the account menu.",
 faq10Q: "How do I report a problem not listed here?",
 faq10A: "Email support from the contact card below, or ask your department head — they can reach the platform team directly. Include your name, university and a screenshot if you can.",

 // onboarding tour
 tourWelcome: "Welcome to UniversityHub",
 tourNext: "Next",
 tourBack: "Back",
 tourFinish: "Get started",
 tourSkip: "Skip tour",
 tourDoneTitle: "You're all set",
 tourReplay: "Replay tour",
 tourStepCounter: "Step {n} of {m}",
 tourGoToTab: "Go to this tab",

 // tour steps — student
 tourStudent1T: "Your day at a glance",
 tourStudent1B: "Today & Routine shows today's classes with times and rooms, plus your full weekly timetable. It opens by default every time you sign in.",
 tourStudent2T: "Never miss a notice",
 tourStudent2B: "Notices gather exam dates, holidays and announcements from your department. Filter by category to find what matters.",
 tourStudent3T: "Submit assignments on time",
 tourStudent3B: "Assignments from your courses appear here with deadlines. Open one to read the details and submit before it closes.",
 tourStudent4T: "Track results and performance",
 tourStudent4B: "When teachers publish CT, midterm or final marks they land in Results. Performance turns them into subject-wise trends.",
 tourStudent5T: "Stay alert",
 tourStudent5B: "Alerts warn you when attendance nears the 75% exam line or a class changes. Marking attendance is quick — use Scan QR from the menu during class.",

 // tour steps — teacher
 tourTeacher1T: "Your week, planned",
 tourTeacher1B: "My Schedule lays out your classes by day and slot. Today's card is highlighted, and live changes appear right in the grid.",
 tourTeacher2T: "Take attendance fast",
 tourTeacher2B: "Open Attendance, pick your class and mark the register. You can also start a timed QR window so students scan themselves in — late still counts as attended.",
 tourTeacher3T: "Cancel or move a class",
 tourTeacher3B: "Class Changes lets you cancel, reschedule or swap rooms. Everyone affected gets a notification the moment you save.",
 tourTeacher4T: "Publish work",
 tourTeacher4B: "Post Assignments with deadlines and enter Results per exam type — both reach students the moment you save.",
 tourTeacher5T: "Keep everyone posted",
 tourTeacher5B: "Notices reach your department and students instantly, in both languages. Use them for exams, events and reminders.",

 // tour steps — dept admin
 tourDept1T: "The daily pulse",
 tourDept1B: "Overview bundles live QR windows, pinned notices and headcounts so you can see the department's health at a glance.",
 tourDept2T: "Manage your people",
 tourDept2B: "Add or review Teachers and Students under their tabs. Students sign in with ID number + roll — no passwords to hand out.",
 tourDept3T: "Build the timetable's base",
 tourDept3B: "Programs, Courses and Rooms & Slots feed the Schedule tab. Set them up first, then draw the weekly routine.",
 tourDept4T: "Publish and inform",
 tourDept4B: "Post Notices for exams, events and schedule changes — they reach students and teachers instantly, in both languages.",
 tourDept5T: "Watch the numbers",
 tourDept5B: "Analytics tracks attendance rate, results and an auto at-risk list below the 75% line. Report Center exports everything.",

 // tour steps — super admin
 tourSuper1T: "Your universities",
 tourSuper1B: "Universities lists every tenant. Open one to review its departments, or add a new university from here.",
 tourSuper2T: "Plans and billing",
 tourSuper2B: "Plans & Billing assigns each university its plan, shows renewal dates and flags expiring subscriptions.",
 tourSuper3T: "Platform users",
 tourSuper3B: "Platform Users is the cross-tenant directory — search anyone, review roles, and suspend access if needed.",
 tourSuper4T: "Signals and oversight",
 tourSuper4B: "Analytics shows adoption and attendance across tenants, and Report Center prints signed exports.",
 tourSuper5T: "Audit and control",
 tourSuper5B: "Activity logs every sensitive action, and System Control tunes platform-wide settings. Check both regularly.",

 // inline help hints (InfoHint tooltips)
 hintAtRisk: "Built automatically from the register: students with 3+ marked classes and a rate under the exam-permission line. Late counts as attended.",
 hintQrWindows: "A window stays live while its timer runs — students scanning inside it are marked present. Force-close ends it early.",
 hintResults: "Marks land here as soon as teachers publish — CT, midterm and final are grouped separately.",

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
 // shell extras (sidebar hints, mobile nav, search chrome)
 hintHomeDepts: "বিশ্ববিদ্যালয় ও বিভাগসমূহ",
 hintWorkspace: "আপনার কর্মক্ষেত্র",
 hintPlansInstitutions: "প্রতিষ্ঠানের জন্য প্যাকেজ",
 hintScanCheckin: "উপস্থিতি চেক-ইন",
 hintStaffStudents: "শিক্ষক ও শিক্ষার্থী",
 installableNote: "ইনস্টলযোগ্য অ্যাপ · অফলাইনেও চলে",
 loginPortal: "লগইন পোর্টাল",
 scanShort: "স্ক্যান",
 mobileNavAria: "মোবাইল নেভিগেশন",
 scanQrAria: "উপস্থিতির কিউআর স্ক্যান",
 clearSearch: "খোঁজা মুছুন",
 searchTitle: "গ্লোবাল সার্চ",
 searchDesc: "শিক্ষার্থী, শিক্ষক, কোর্স, নোটিশ ও ক্লাস খুঁজুন — আপনার ভূমিকা অনুযায়ী।",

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
 tabExams: "পরীক্ষা",
 tabAi: "এআই সহকারী",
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
 helpGuidesSubtitle: "পাঁচ মিনিটের হাঁটাহাঁটি গাইড — নিজের ভূমিকা বেছে নিয়ে এগিয়ে যান।",
 helpSearchPlaceholder: "প্রশ্ন খুঁজুন…",
 helpFaqNoMatch: "আপনার খোঁজার সাথে কোনো প্রশ্ন মেলেনি।",
 helpSupportEmailLabel: "ইমেইল",
 helpSupportPhoneLabel: "ফোন",
 helpSupportHours: "সহায়তার সময়: শনি–বৃহস্পতি, সকাল ৯টা–বিকেল ৫টা।",
 helpSupportNote: "বিভাগীয় প্রধানরা ড্যাশবোর্ড থেকে সরাসরি প্ল্যাটফর্ম সুপার অ্যাডমিনের সাথে যোগাযোগ করতে পারেন।",
 helpLearnMore: "সহায়তা কেন্দ্রে আরও জানুন",

 // role names
 roleStudent: "শিক্ষার্থী",
 roleTeacher: "শিক্ষক",
 roleDeptAdmin: "বিভাগীয় প্রধান",
 roleSuperAdmin: "সুপার অ্যাডমিন",

 // role quick guides
 guideStudentIntro: "নতুন? প্রথম সপ্তাহের জন্য সাতটি ছোট ধাপ।",
 guideTeacherIntro: "সময়সূচি থেকে উপস্থিতি, ফলাফল পর্যন্ত — প্রতিদিনের চক্র।",
 guideDeptIntro: "একবার বিভাগ সাজান, তারপর সব মসৃণভাবে চলবে।",
 guideSuperIntro: "একটি কনসোল থেকেই পুরো প্ল্যাটফর্ম চালান।",
 guideStudentSteps:
 "আজকের রুটিনে আজকের ক্লাস ও সম্পূর্ণ সাপ্তাহিক সময়সূচি দেখুন|ক্লাসের শুরুতে মেনু থেকে কিউআর স্ক্যান খুলুন — শিক্ষক কোডটি দেখাবেন|নোটিশে পরীক্ষার তারিখ, ছুটি ও ঘোষণা পড়ুন|অ্যাসাইনমেন্টে সময়সীমার আগে জমা দিন|শিক্ষকরা ফলাফল প্রকাশ করলে ফলাফল ট্যাবে দেখুন|পারফরম্যান্সে বিষয়ভিত্তিক ধারা দেখুন, আর উপস্থিতি ৭৫% লাইনের কাছে গেলে সতর্কতা দেখুন|ডকুমেন্ট থেকে অ্যাডমিট কার্ড ও কাগজপত্র ডাউনলোড করুন",
 guideTeacherSteps:
 "আমার সময়সূচিতে আজকের ক্লাস, রুম ও লাইভ পরিবর্তন দেখুন|উপস্থিতি ট্যাব থেকে প্রতি ক্লাসের খাতা মার্ক করুন|শিক্ষার্থীরা নিজেরাই হাজিরা দিক — সময়বদ্ধ কিউআর উইন্ডো চালু করুন|ক্লাস পরিবর্তন থেকে ক্লাস বাতিল বা স্থানান্তর করুন — সবাই সাথে সাথে জানতে পারবে|অ্যাসাইনমেন্ট প্রকাশ করুন আর ফলাফল ট্যাবে নম্বর দিন|নোটিশ দিয়ে বিভাগ ও শিক্ষার্থীদের সাথে যোগাযোগ রাখুন",
 guideDeptSteps:
 "সারসংক্ষেপে দৈনিক অবস্থা দেখুন — হিসাব, লাইভ কিউআর উইন্ডো ও পিন করা নোটিশ|শিক্ষক ও শিক্ষার্থী ট্যাব থেকে তালিকা বাড়ান; শিক্ষার্থীরা আইডি নম্বর + রোল দিয়ে ঢোকে|সময়সূচি আঁকার আগে প্রোগ্রাম, কোর্স ও রুম ও স্লট ঠিক করুন|সময়সূচিতে সাপ্তাহিক রুটিন তৈরি করে প্রকাশ করুন|নোটিশ দিয়ে পরীক্ষা, ইভেন্ট ও সময়সূচি বদলের খবর দিন|বিশ্লেষণে উপস্থিতির হার ও ঝুঁকিতে থাকা শিক্ষার্থীর তালিকা দেখুন|রিপোর্ট সেন্টার থেকে মার্কশিট ও রেজিস্টার ডাউনলোড করুন",
 guideSuperSteps:
 "বিশ্ববিদ্যালয় ট্যাব থেকে প্রতিষ্ঠান যোগ করে সাজান|প্যাকেজ ও বিলিং থেকে প্রতিটি বিশ্ববিদ্যালয়ের প্যাকেজ নির্ধারণ করুন — নবায়নের সংকেতও এখানে|ব্যবহারকারী ট্যাবে সব প্রতিষ্ঠানের তালিকা দেখুন|বিশ্লেষণে পুরো প্ল্যাটফর্মের ব্যবহার ও উপস্থিতি দেখুন|রিপোর্ট সেন্টার থেকে স্বাক্ষরিত রিপোর্ট নামান|কার্যক্রমে গুরুত্বপূর্ণ কাজের হিস্যা মেলান আর সিস্টেম নিয়ন্ত্রণ ঠিক রাখুন",

 // help center FAQ
 faq1Q: "উপস্থিতি ৭৫%-এর নিচে নামলে কী হয়?",
 faq1A: "পরীক্ষায় বসার ন্যূনতম শর্ত ৭৫% উপস্থিতি। হার কাছাকাছি নামলে সতর্কতা ট্যাবে সতর্কবার্তা আসে এবং বিভাগের ঝুঁকি তালিকায় আপনার নাম চলে আসে। দেরিতে আসাও উপস্থিত হিসেবে গণ্য হয় — তবু ক্লাসে নিয়মিত আসুন।",
 faq2Q: "কিউআর উপস্থিতি কীভাবে কাজ করে?",
 faq2A: "ক্লাসের সময় শিক্ষক একটি সময়বদ্ধ কিউআর উইন্ডো খোলেন। মেনুর কিউআর স্ক্যান থেকে কোডটি স্ক্যান করলেই উপস্থিত হিসেবে নথিভুক্ত হন — খাতায় সইয়ের ঝামেলা নেই। সময় শেষ হলে উইন্ডো নিজে থেকেই বন্ধ হয়।",
 faq3Q: "বাংলায় ব্যবহার করা যাবে?",
 faq3A: "হ্যাঁ। হেডারের ভাষা টগল থেকে বাংলা বেছে নিন — মেনু, ট্যাব ও এই সহায়তা কেন্দ্র বাংলায় দেখাবে। পছন্দটি এই ডিভাইসে আপনার অ্যাকাউন্ট অনুযায়ী মনে রাখা হয়।",
 faq4Q: "বিজ্ঞপ্তিতে কি শব্দ বা পুশ অ্যালার্ট আছে?",
 faq4A: "অ্যাপ খোলা থাকলে ঘণ্টা চিহ্নে নতুন বিজ্ঞপ্তি নরম শব্দের সাথে দেখা যায়। UniversityHub একটি PWA — সমর্থিত ব্রাউজারে অনুমতি দিলে পুশ বিজ্ঞপ্তিও পাওয়া যায়।",
 faq5Q: "ইন্টারনেট ছাড়া কি UniversityHub চলে?",
 faq5A: "অ্যাপটি PWA হিসেবে ইনস্টল করা যায় এবং শেল ক্যাশ করে, তাই নেটওয়ার্ক ছাড়াও খোলে। তবে লাইভ তথ্য — উপস্থিতি, নোটিশ, ফলাফল — সংযোগ চায়; ইন্টারনেট ফিরলে নিজেই সিঙ্ক হয়।",
 faq6Q: "পাসওয়ার্ডের নিয়ম কী?",
 faq6A: "পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হয়। কর্মকর্তাদের অ্যাকাউন্ট বিভাগীয় অফিস তৈরি করে; শিক্ষার্থীরা আইডি নম্বর ও রোল দিয়ে ঢোকে — তাই এগুলো গোপন রাখুন।",
 faq7Q: "রুটিন বা ফলাফল দেখছি না কেন?",
 faq7A: "সময়সূচি ও ফলাফল আপনার বিভাগ প্রকাশ করে। কোনো ট্যাব খালি থাকলে অফিস এখনো তথ্য প্রকাশ করেনি — অপেক্ষা করুন বা বিভাগীয় অফিসে জিজ্ঞেস করুন।",
 faq8Q: "প্যাকেজগুলো কী সীমা ঠিক করে?",
 faq8A: "প্রতিটি প্যাকেজ ঠিক করে একটি বিশ্ববিদ্যালয় সর্বোচ্চ কত বিভাগ, শিক্ষক ও শিক্ষার্থী যোগ করতে পারবে, আর বিশ্লেষণের মতো ফিচার খুলে দেয়। সুপার অ্যাডমিন যেকোনো সময় প্যাকেজ ও বিলিং থেকে আপগ্রেড করতে পারেন।",
 faq9Q: "আমার প্রোফাইল কে সম্পাদনা করতে পারে?",
 faq9A: "শিক্ষার্থীদের একাডেমিক তথ্য অফিস-নিয়ন্ত্রিত — বিভাগ হালনাগাদ করে। শিক্ষক ও অ্যাডমিনরা অ্যাকাউন্ট মেনুর আমার প্রোফাইল থেকে নিজের যোগাযোগ তথ্য বদলাতে পারেন।",
 faq10Q: "এখানে না থাকা সমস্যা জানাব কীভাবে?",
 faq10A: "নিচের কার্ড থেকে ইমেইল করুন, অথবা বিভাগীয় প্রধানকে বলুন — তারা সরাসরি প্ল্যাটফর্ম টিমে পৌঁছাতে পারেন। নাম, বিশ্ববিদ্যালয় ও সম্ভব হলে স্ক্রিনশট দিন।",

 // onboarding tour
 tourWelcome: "UniversityHub-এ স্বাগতম",
 tourNext: "পরবর্তী",
 tourBack: "পূর্ববর্তী",
 tourFinish: "শুরু করুন",
 tourSkip: "ট্যুর বাদ দিন",
 tourDoneTitle: "আপনি প্রস্তুত",
 tourReplay: "ট্যুর আবার দেখুন",
 tourStepCounter: "ধাপ {n} / {m}",
 tourGoToTab: "এই ট্যাবে যান",

 // tour steps — student
 tourStudent1T: "এক নজরে আপনার দিন",
 tourStudent1B: "আজকের রুটিনে আজকের ক্লাস, সময় ও রুম আর পুরো সাপ্তাহিক সময়সূচি এক জায়গায়। লগইন করলেই এটি খোলে।",
 tourStudent2T: "নোটিশ মিস হবে না",
 tourStudent2B: "নোটিশে পরীক্ষার তারিখ, ছুটি ও বিভাগের ঘোষণা জমা থাকে। ক্যাটাগরি দিয়ে ছেঁকে দরকারি টা খুঁজুন।",
 tourStudent3T: "সময়মতো অ্যাসাইনমেন্ট জমা দিন",
 tourStudent3B: "কোর্সের অ্যাসাইনমেন্ট সময়সীমাসহ এখানে দেখা যায়। খুলে বিস্তারিত পড়ুন আর সময়সীমার আগেই জমা দিন।",
 tourStudent4T: "ফলাফল ও পারফরম্যান্স ট্র্যাক করুন",
 tourStudent4B: "শিক্ষকরা সিটি, মিডটার্ম বা ফাইনালের নম্বর প্রকাশ করলে তা ফলাফলে জমা হয়। পারফরম্যান্স সেগুলোকে বিষয়ভিত্তিক ধারায় সাজায়।",
 tourStudent5T: "সতর্ক থাকুন",
 tourStudent5B: "উপস্থিতি ৭৫% লাইনের কাছে গেলে বা ক্লাস বদলালে সতর্কতা জানান দেয়। হাজিরা দিতে ক্লাসের সময় মেনু থেকে কিউআর স্ক্যান খুলুন।",

 // tour steps — teacher
 tourTeacher1T: "আপনার সপ্তাহ, গোছানো",
 tourTeacher1B: "আমার সময়সূচিতে দিন ও স্লট ধরে ক্লাস সাজানো। আজকের কার্ড হাইলাইট করা থাকে, লাইভ পরিবর্তনও গ্রিডেই দেখা যায়।",
 tourTeacher2T: "দ্রুত হাজিরা নিন",
 tourTeacher2B: "উপস্থিতি খুলে ক্লাস বেছে খাতা মার্ক করুন। চাইলে সময়বদ্ধ কিউআর উইন্ডোও চালু করুন — শিক্ষার্থীরা স্ক্যান করেই হাজিরা দেবে।",
 tourTeacher3T: "ক্লাস বাতিল বা সরান",
 tourTeacher3B: "ক্লাস পরিবর্তন থেকে বাতিল, রিশিডিউল বা রুম বদল করুন। সেভ করার মুহূর্তেই সংশ্লিষ্ট সবাই বিজ্ঞপ্তি পায়।",
 tourTeacher4T: "কাজ প্রকাশ করুন",
 tourTeacher4B: "সময়সীমাসহ অ্যাসাইনমেন্ট দিন আর পরীক্ষাভেদে ফলাফল লিখুন — সেভ করলেই শিক্ষার্থীদের কাছে পৌঁছায়।",
 tourTeacher5T: "সবাইকে জানান",
 tourTeacher5B: "নোটিশ দুই ভাষায় সাথে সাথে পৌঁছায় — পরীক্ষা, ইভেন্ট বা মনে করিয়ে দেওয়ার জন্য ব্যবহার করুন।",

 // tour steps — dept admin
 tourDept1T: "দৈনিক নাড়ির ধকধক",
 tourDept1B: "সারসংক্ষেপে লাইভ কিউআর উইন্ডো, পিন করা নোটিশ ও হিসাব এক জায়গায় — বিভাগের অবস্থা এক নজরে।",
 tourDept2T: "মানুষ ব্যবস্থাপনা",
 tourDept2B: "শিক্ষক ও শিক্ষার্থী ট্যাব থেকে যোগ বা হালনাগাদ করুন। শিক্ষার্থীরা আইডি নম্বর + রোল দিয়েই ঢোকে — পাসওয়ার্ড বিলির ঝামেলা নেই।",
 tourDept3T: "সময়সূচির ভিত তৈরি করুন",
 tourDept3B: "প্রোগ্রাম, কোর্স আর রুম ও স্লট সময়সূচি ট্যাবকে ফিড করে। আগে এগুলো সাজান, তারপর সাপ্তাহিক রুটিন আঁকুন।",
 tourDept4T: "ঘোষণা পৌঁছে দিন",
 tourDept4B: "পরীক্ষা, ইভেন্ট বা সময়সূচি বদলের নোটিশ দিন — দুই ভাষাতেই শিক্ষক-শিক্ষার্থীদের কাছে সাথে সাথে পৌঁছায়।",
 tourDept5T: "সংখ্যাগুলো দেখুন",
 tourDept5B: "বিশ্লেষণে উপস্থিতির হার, ফলাফল আর ৭৫% লাইনের নিচে থাকা শিক্ষার্থীদের স্বয়ংক্রিয় তালিকা। রিপোর্ট সেন্টার সব এক্সপোর্ট করে।",

 // tour steps — super admin
 tourSuper1T: "আপনার বিশ্ববিদ্যালয়গুলো",
 tourSuper1B: "বিশ্ববিদ্যালয় ট্যাবে সব প্রতিষ্ঠানের তালিকা। যেকোনো একটি খুলে বিভাগ দেখুন, বা নতুন বিশ্ববিদ্যালয় যোগ করুন।",
 tourSuper2T: "প্যাকেজ ও বিলিং",
 tourSuper2B: "প্রতিটি বিশ্ববিদ্যালয়ের প্যাকেজ, নবায়নের তারিখ আর মেয়াদোত্তীর্ণ সংকেত এখানেই দেখা যায়।",
 tourSuper3T: "প্ল্যাটফর্ম ব্যবহারকারী",
 tourSuper3B: "সব প্রতিষ্ঠানের ডিরেক্টরি — যে কাউকে খুঁজুন, ভূমিকা দেখুন, দরকারে প্রবেশ বন্ধ করুন।",
 tourSuper4T: "সংকেত ও তত্ত্বাবধান",
 tourSuper4B: "বিশ্লেষণে প্রতিষ্ঠানভেদে ব্যবহার ও উপস্থিতি; রিপোর্ট সেন্টার স্বাক্ষরিত এক্সপোর্ট দেয়।",
 tourSuper5T: "নিরীক্ষা ও নিয়ন্ত্রণ",
 tourSuper5B: "কার্যক্রমে প্রতিটি সংবেদনশীল কাজের লগ আছে, আর সিস্টেম নিয়ন্ত্রণে প্ল্যাটফর্ম-ব্যাপী সেটিংস। দুটোই নিয়মিত দেখুন।",

 // inline help hints
 hintAtRisk: "রেজিস্টার থেকে স্বয়ংক্রিয়ভাবে তৈরি: ৩টি বা বেশি মার্ক করা ক্লাস এবং পরীক্ষার শর্তের নিচে হার সহ শিক্ষার্থীরা। দেরিও উপস্থিত হিসেবে গণ্য।",
 hintQrWindows: "টাইমার চলার সময় উইন্ডো লাইভ থাকে — ততক্ষণে স্ক্যান করলেই উপস্থিত হিসেবে নথিভুক্ত। জোর করে বন্ধ করলে আগেই শেষ হয়।",
 hintResults: "শিক্ষক প্রকাশ করার সাথে সাথেই নম্বর এখানে আসে — সিটি, মিডটার্ম ও ফাইনাল আলাদা গ্রুপে থাকে।",

 // language toggle
 language: "ভাষা",
};

export const dict: Record<Lang, Record<TKey, string>> = { en, bn };

/** Translate a key (missing Bengali entries fall back to English). */
export function tr(lang: Lang, key: TKey): string {
 return dict[lang]?.[key] ?? en[key] ?? key;
}
