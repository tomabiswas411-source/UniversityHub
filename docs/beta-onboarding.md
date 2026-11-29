# UniversityHub — Beta Onboarding Program

**Phase 7, D96–98 · v0.9.0 · 2026-11-29**
Goal: onboard **2–3 real departments**, collect structured feedback, and turn it into the prioritized v1.0 fix batch. Evidence gathered here also feeds the post-beta decision gate on the deferred **library / hostel / transport** module and the **billing gateway** (SSLCommerz/bKash).

Companions: [Admin Manual](admin-manual.md) (the department's reference) · [Teacher & Student Guides](teacher-student-guides.md) (hand these out) · [Deployment Runbook](deployment-runbook.md) (our side).

---

## 1. Outreach email template

### English

> **Subject: Free beta pilot — run your department's routine, attendance and results on UniversityHub**
>
> Dear Head, Department of ______,
>
> We're inviting 2–3 departments to the UniversityHub beta — a multi-tenant university management platform built around the academic loop that matters: **routine → attendance (incl. QR self check-in) → assignments & exams → results**, plus notices, analytics and printable reports.
>
> What you get during the beta (free):
> - Full department setup done **with us on a 30-minute onboarding call**;
> - Teacher and student accounts for your whole department (students log in with ID + roll — no passwords);
> - Smart Timetable Generator, AI assistant (Ask Hub) and AI notice drafting;
> - Direct line to the builders — weekly check-ins, and fixes shipped weekly.
>
> We ask in return: nominate one admin contact, share your rosters (CSV), and fill a 10-question feedback form in week 2.
>
> Are you in? Reply with a preferred onboarding slot (30 minutes) this week.
>
> — The UniversityHub team

### Bangla

> **বিষয়: ফ্রি বেটা পাইলট — আপনার বিভাগের রুটিন, উপস্থিতি ও ফলাফল UniversityHub-এ চালান**
>
> সম্মানিত বিভাগীয় প্রধান,
>
> UniversityHub বেটায় ২–৩টি বিভাগকে আমন্ত্রণ জানাচ্ছি — এটি একটি মাল্টি-টেন্যান্ট ইউনিভার্সিটি ম্যানেজমেন্ট প্ল্যাটফর্ম, যা মূল একাডেমিক চক্রকে কেন্দ্র করে তৈরি: **রুটিন → উপস্থিতি (QR সেলফ চেক-ইন সহ) → অ্যাসাইনমেন্ট ও পরীক্ষা → ফলাফল**, সাথে নোটিশ, বিশ্লেষণ ও প্রিন্টযোগ্য রিপোর্ট।
>
> বেটা চলাকালে আপনি পাচ্ছেন (সম্পূর্ণ ফ্রি):
> - ৩০ মিনিটের অনবোর্ডিং কলে আমরাই পুরো বিভাগ সেটআপ করে দেব;
> - পুরো বিভাগের শিক্ষক ও শিক্ষার্থী অ্যাকাউন্ট (শিক্ষার্থীরা আইডি + রোল দিয়ে ঢোকে — পাসওয়ার্ড লাগে না);
> - স্মার্ট টাইমটেবল জেনারেটর, AI সহায়ক (Ask Hub) ও AI নোটিশ ড্রাফটিং;
> - নির্মাতাদের সঙ্গে সরাসরি যোগাযোগ — সাপ্তাহিক চেক-ইন এবং সাপ্তাহিক ফিক্স।
>
> আমরা বিনিময়ে চাই: একজন অ্যাডমিন প্রতিনিধি মনোনয়ন, রোস্টার (CSV) শেয়ার করা, এবং দ্বিতীয় সপ্তাহে ১০টি প্রশ্নের ফিডব্যাক ফর্ম পূরণ।
>
> রাজি হলে এই সপ্তাহের মধ্যে একটি ৩০ মিনিটের সময় নির্ধারণ করে উত্তর দিন।
>
> — UniversityHub টিম

---

## 2. Onboarding call script (30 minutes)

| Time | Segment | Points |
|---|---|---|
| 0–3 | Welcome & goal | Beta scope, what's free, weekly check-ins, feedback form commitment. |
| 3–8 | Their data | Walk the [data-collection checklist](#3-data-collection-checklist-per-department) live; agree who sends what by when (before the setup session). |
| 8–15 | Platform tour (screen-share, **their** future data if received early) | Login selector → dept dashboard: Overview, Schedule, Teachers/Students, Notices. Show the student phone view + Scan QR — this is the wow moment. |
| 15–22 | The plan | Timetable expectations discussion: slot grid (periods + breaks), lab handling, 6-day week. Confirm who builds the routine first: us via **Smart Timetable Generator**, then their tweaks. |
| 22–27 | Rules of the road | Plan caps (what the 409 means), QR anti-fraud (one device per student per day, geo-fence), exam publish flow is one-way (marks lock after publish), help center + language toggle + tour replay. |
| 27–30 | Commitments | Admin contact named; rosters deadline set; week-1 check-in slot booked; support channel joined. |

**Leave-behind after the call:** [teacher-student-guides.md](teacher-student-guides.md) + the 10-line Bengali student quickstart + admin contact's login (delivered through the secure channel — never in plain email).

---

## 3. Data-collection checklist (per department)

- [ ] **Program list** — names, short names, semester counts (e.g. BSc, 8 semesters).
- [ ] **Teacher roster CSV** — full name, email, designation, phone, office room. Template: Teachers tab → **Import CSV** → download template.
- [ ] **Student roster CSV** — full name, **ID number**, **roll number**, program, semester, section, guardian phone. Template: Students tab → **Import CSV**. ⚠️ ID + roll must be unique per university — they are the login.
- [ ] **Rooms & slots** — room numbers/types (classroom/lab/seminar) and the period grid (start/end times, breaks, lab double-periods).
- [ ] **Timetable expectations** — which semesters run this term, weekly class counts per course (credit hours), teacher availability constraints, any hard room bookings.
- [ ] **Notices & calendar** — current term's exam windows, holidays (for the academic calendar), any notice that must exist on day one.
- [ ] **Admin contact** — one named person with authority to request roster corrections.

---

## 4. The 10-step setup sequence (admin follows, with manual links)

1. **Log in as dept admin** — staff email + password from the secure channel → [Getting started](admin-manual.md#1-getting-started-staff-login).
2. **Take the tour** (plays once; replay anytime from Help Center → Replay tour) → [Language, help & onboarding](admin-manual.md#5-language-help--onboarding).
3. **Define Programs** (semester counts first — they bound promotion) → [Programs](admin-manual.md#39-programs).
4. **Add Courses** per program (codes, credit hours, theory/lab) → [Courses](admin-manual.md#38-courses).
5. **Set up Rooms & Slots** (period grid + breaks + labs) → [Rooms & Slots](admin-manual.md#310-rooms--slots).
6. **Import Teachers** via CSV (dry-run preview, then commit) → [Teachers](admin-manual.md#36-teachers). Blocked by a plan-cap 409? See [Plan caps](admin-manual.md#4-plan-caps--cap-messages).
7. **Import Students** via CSV → [Students](admin-manual.md#37-students).
8. **Build the routine:** try **Smart Timetable Generator** (Generate proposal → review → resolve unplaced → Apply), then hand-edit the remainder → [Schedule](admin-manual.md#34-schedule).
9. **Post the first Notices** (orientation, routine-live announcement; try **AI Draft** once, edit before posting) → [Notices](admin-manual.md#311-notices).
10. **Dry-run the loop with a pilot batch:** one real class takes attendance (manual + one QR window), one assignment is posted and graded, one exam goes create → marks → publish → student sees the result → [Exams](admin-manual.md#313-exams), [Publish results recipe](admin-manual.md#6-common-tasks-recipes).

✅ Exit criteria for "onboarded": all 10 steps done + at least one full class-day running on live data.

---

## 5. Escalation path

1. **L0 — self-serve:** Help Center FAQ (`?view=help`), role quick guide, this doc set. ~80% of questions live here.
2. **L1 — support channel (beta group):** admin posts issue + screenshot; builders respond within one business day; fixes batch into the Friday deploy.
3. **L2 — direct escalation:** data problems (wrong roster import, plan-cap deadlock), suspected bugs, anything blocking classes → message the platform owner directly (named in the onboarding call).
4. **L3 — outage:** portal unreachable / logins failing → platform owner paged; check [runbook §10 Rollback](deployment-runbook.md#10-rollback) and status updates go to the beta channel.
   *Rule: a class-day blocker is an L2 minimum — never let a teacher improvise around a broken core flow.*

---

## 6. Feedback form (10 questions)

Scale questions 1–6: 1 (frustrating) → 5 (excellent). Free text for 7–10.

1. **Overall ease:** How easy was it for you to complete your main tasks this week (as admin/teacher/student)?
2. **Routine & schedule:** How clear and reliable was the routine (incl. class-change badges and notifications)?
3. **Attendance:** How smooth was attendance-taking (manual register and/or QR check-in)? Any cheating concerns?
4. **Results & exams:** How usable was the exam → marks → publish → student-view chain?
5. **Bengali/English & onboarding:** Did the language toggle, Help Center and tour get your staff/students started without external help?
6. **Speed & reliability:** Did pages load fast and notifications arrive on time on your devices? (Note device/browser if anything lagged.)
7. **AI trust:** You used Ask Hub / AI Draft / workload Insights — **when did you trust the AI's answer, and when did you double-check it against the tabs?** (usability + AI-trust)
8. **Missing features:** What task do you still do outside UniversityHub that it should do? (free text)
9. **Deferred module demand:** If we built exactly one more module next — **library / hostel / transport** — which would your department use most, and roughly how? (feeds the post-beta decision gate)
10. **One thing to fix before we scale to more departments:** (free text)

Delivery: week-2 check-in (below). Responses triaged weekly into the prioritized fix batch (Phase 7 D96–98).

---

## 7. Week-1 / week-2 check-in schedule

**Week 1 (30 min, admin + one teacher):**
- Setup completeness vs the 10-step exit criteria; roster corrections in bulk.
- First live attendance day retrospective: QR window behavior, anti-fraud messages, absent sweep fairness.
- Routine sanity: clash 409s, generator unplaced items, change-notice delivery.
- Log issues → L1/L2; schedule the student pilot class for week 2.

**Week 2 (30 min, admin + teacher + 2–3 students):**
- **Feedback form** (§6) filled live — 10 questions, especially AI-trust (7) and deferred-module demand (9).
- Student-side walkthrough: login friction (ID + roll confusion), scan QR success rate, results/transcript, alert sounds.
- Compare against KPI targets ([launch checklist §KPI](launch-checklist.md#kpi-table-from-the-100-day-plan-11)): interactive < 2 s, zero console errors.
- Decide: continue to week 3+ or graduate the department; summarize top-3 asks into the fix batch.

**Every Friday (platform side):** deploy → changelog → KPI snapshot → beta issue triage → reply in the beta channel with what shipped.
