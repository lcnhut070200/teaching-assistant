# Ezthi Teacher Workflow Audit

## Scope and evidence

This audit was performed on 30 December 2026 against `https://ezthi.com` using the authorized pilot teacher account. I inspected the dashboard, navigation, empty states, class pages, creation forms, filters, detail pages, statistics, exports and utility screens. I did not publish a real exam, send a link to students or change production data. The Ezthi `.com` host was used because the `.vn` host was unavailable during the review.

## Design rule for all pages

Use Ezthi as a reference for layout, navigation and interaction behavior. Keep Teaching Assistant’s active theme, shared components and semantic colors across all pages, including the sidebar and dashboard. Compose screens from the project’s shadcn/ui Base Nova components. Use their built-in variants, sizes and interaction states. Limit page-specific styling to layout and content spacing. Do not recreate reference-site controls or override their states for visual similarity.

## Dashboard follow-up

The live dashboard showed one class with no pupils, no exams and an open practice set. Both exam buttons linked to `/teacher/exams/import`. Practice linked to `/teacher/on-tap/import`. The first-exam guide offers a Word sample and describes sharing by link without a class. Below the counters are six teaching shortcuts, recent exams, practice, classes and help.

Teaching Assistant opens the import forms directly and supports private drafts before class setup. Assignment still requires an enrolled pupil. Paper grading opens manual and CSV entry. Weekly reporting occupies the games shortcut. Public guest links, scanning and external support chat remain outside this change.

## Page-by-page behavior

### Teacher dashboard

The dashboard is an operational home page rather than a setup wizard. It shows the selected classes, school year, greeting, primary actions, counts and recent work. Primary actions are upload exam, upload practice, paper grading, create class and create the first test. Summary cards lead to class management, exams, practice and results. It also surfaces homeroom, paper scan, games and lesson-plan utilities.

### Classes

The classes page is the system of record for teaching groups. It separates **Lớp Chủ Nhiệm** and **Lớp Ôn Tập**, supports search, grade and type filters, and shows class cards with grade, school year, student count, join code, join settings, student requests, exam and practice actions. A class detail page manages members, pending requests, invite code, invite link, QR code, approval policy and Excel export. Class creation asks for class name, grade, school year, school-year start date, class type and notes.

#### Directory verification, 31 December 2026

The live Classes directory exposes four totals, search, role filters, a grade selector, per-card edit and delete actions, a copyable join code and student, exam and practice shortcuts. Both the name and student action open the roster. The creation dialog includes role, name, grade, year, first day and notes. Editing exposes name, grade, year, first day and notes. No records were modified during inspection.

Teaching Assistant derives grade from the class code, keeps dates at year level and uses the established homeroom and subject roles. A card shares a read-only link. Student self-enrollment by code, request approval and class notes are not implemented. Class tools include grade materials and timetable shortcuts.

#### Class detail behavior verification, 31 December 2026

Ezthi's detail page is a member-management workspace. It shows roster totals, join code, invite link, QR, code/link rotation, approval policy, pending requests, members and Excel export. Teaching Assistant does not expose self-enrollment or approval because its current MVP uses teacher-issued private pupil links. The local detail page now has a stable class context with **Học sinh** and **Bài tập** tabs. PPCT, timetable and report export are grouped on the global **Tiện ích** page, while **Học sinh** owns roster changes and **Bài tập** owns assignment links. Shared class links and QR are read-only and never include a pupil token. Roster search, manual/Excel import, preview confirmation, per-student edit/remove, undo and active-roster Excel export are available. Empty states explain the next action. A stale or removed class code no longer silently opens the first class.

### Exams

The exam library has counters for total exams, open exams, drafts and closed exams. It provides keyword search, status filter, class filter and sort options. The page supports Word-template download, DOCX/PDF import and manual authoring. Manual authoring includes title, target class, duration, open and close times, result publication, answer publication, guest mode, fullscreen lock, tab-leave warnings and violation limits. Import is a visible two-step flow with upload followed by question and answer review.

### Practice

The practice library has counters for total practice sets, open practice, participant count and completed sessions. A practice card shows open state, question count, participants, attempts, share link, copy link, detail and statistics actions. The detail page supports question authoring, duplication, QR/link sharing, pause, participant statistics, ranking, Excel export, class assignment and progress tracking. Practice explicitly supports repeated attempts and immediate explanations.

#### Practice comparison and implementation note, 31 December 2026

Seven side-by-side captures are stored under `data/practice-comparison/2026-12-31/` for the library, new-set screen, import screen, editor, detail, statistics and student entry. They compare information hierarchy and actions while retaining Teaching Assistant's theme. Manual setup saves a private draft before authoring. The separate Word/PDF upload screen opens the editor after preview. Starting either flow from the library clears the previous draft and files.

Ezthi offers short links, guest entry by name and class, shared assignment management, question and option shuffling, instant feedback and EXP rankings. Teaching Assistant uses a QR code or class link followed by a private pupil link. Publishing creates independent class copies. Published questions are locked and can be copied for revisions. The editor uses inline question fields and the statistics page reports learning progress without EXP rankings.

### Results

The results page provides total submissions, average score, high-score rate and exam count. It supports exam, date, student/class filters, pagination and Excel export by class or across all results. The empty state clearly explains that no submission matches the filters.

### Homeroom dashboard

The homeroom dashboard separates overview, reports and timetable. Within the class workspace it exposes students, class organization, attendance and competition, duty roster, finance, timetable and reports. The dashboard summarizes present, late, excused and absent counts, group competition and the selected reporting period.

### Utilities and paper grading

Utilities contains lesson-plan support, random student games and classroom games. Paper grading is a separate workflow with create test, answer key, capture sheets and export. It documents browser-local storage, synchronization, offline preparation and export recovery.

## Comparison with Teaching Assistant

| Area | Ezthi behavior | Current Teaching Assistant | Gap |
|---|---|---|---|
| Home | Operational dashboard with counters and primary actions | Year totals, activity across classes, quick actions and recent titles | Keep class filters local so weekly reports cover multiple grades |
| Class management | Dedicated class library, roles, join settings and member approvals | Directory, counts, filters, direct edits, read-only links and class shortcuts | Self-enrollment and approvals remain outside the private-link workflow |
| Curriculum and timetable | Class-level operational modules | Separate report journey | Put PPCT and timetable inside a class workspace |
| Exams | Dedicated library with draft/open/closed counters and filters. Drafts can be authored before a class exists | Global library supports private drafts without a school year or class. A class with active students is required only when publishing | Continue class assignment and status refinements |
| Practice | Dedicated library, participants, attempts and statistics. Drafts can be authored before a class exists | Global library supports private drafts without a school year or class. A class with active students is required only when assigning. Multiple classes can be selected for practice. | Ezthi also offers unrestricted guest entry, immediate per-question feedback, question shuffling and additional question types. Teaching Assistant retains private roster links, shows feedback after submission, and currently supports the established choice-question set. |
| Results | Global results dashboard with filters and Excel exports | Year-wide results with class, exam, date and pupil filters | Separate downloads cover a class, the year or all filtered pages |
| Export | Utility-style output actions | Export is a journey step | Move Word export to Utilities as a feature |
| Homeroom | Dedicated dashboard with several subareas | Homeroom tabs now exist for overview, students, discipline and finance placeholder | Add reports, duty roster and real finance only after demand |

## Proposed information architecture

### Main sidebar

1. **Trang chủ**
2. **Lớp học**
3. **Đề thi**
4. **Ôn tập**
5. **Kết quả**
6. **Tiện ích**
7. **Chủ nhiệm** when a homeroom class exists

### Class workspace

Opening **Lớp học** shows class cards. Opening one class shows these areas.

- **Tổng quan** with student count, active assignments, recent activity and readiness
- **Học sinh** with Excel import, manual entry, roster history and private links
- **PPCT** with curriculum files by grade
- **Thời khóa biểu** with weekly period counts and slot assignment
- **Đề thi** filtered to the class
- **Ôn tập** filtered to the class
- **Kết quả** filtered to the class

School year setup creates the school year and class records only. It does not contain PPCT, timetable editing or Word export.

### Separate feature flows

- **PPCT + Thời khóa biểu** form one class-level preparation flow. The output is a validated class timetable ready for weekly reporting.
- **Xuất file báo giảng** is a utility. It selects class, week and output format, validates readiness, then exports Word or the default layout.
- **Đề thi**, **Ôn tập** and **Kết quả** are global libraries with class filters. Their class-specific views are shortcuts into the same records.

## Recommended implementation order

1. Rename the current student-management entry to **Lớp học** and create a class-library landing page.
2. Move school-year setup to a short school-year and class creation flow.
3. Add a class workspace shell with tabs for Học sinh, PPCT and Thời khóa biểu.
4. Build the global exam library with Ezthi-style counters, filters, drafts, open and closed states.
5. Build the global practice library with participant and attempt counters.
6. Add a global results dashboard with date, class, student and exam filters plus Excel export.
7. Move Word export to Tiện ích and keep it available from class and weekly-report shortcuts.
8. Expand homeroom reports and duty tools after teacher pilot evidence. Keep finance disabled until requirements are confirmed.

## Decisions and risks

- The new sidebar should describe stable user goals. Technical setup steps should not appear as permanent navigation items.
- Class-scoped pages and global libraries should link to each other without duplicating records.
- PPCT and timetable must remain independent from student roster creation.
- Ezthi exposes several paid or specialized features. We should match the observed information architecture and behavior where it supports the MVP, while deferring OCR, student accounts and multi-school administration.
- The audit describes observed UI behavior. It does not claim Ezthi's internal implementation or licensing terms.


## Directory comparison on 31 December 2026

Compared the authenticated exams, practice and scores pages at 1920 × 929 with local pilot data. The local workspace retains school-year selection and private pupil links. Exams include a template, expandable answer instructions and four filters. Upcoming exam sorting requires scheduled starts. Practice uses written guidance, per-class statistics and editable copies. Guest attempts and video guides remain unavailable. Only sets without attempts can be deleted. Results offer 10, 20 or 50 rows per page. The class and year downloads ignore the other filters. The filtered download includes every matching page.


### Assignment scope
Exam assignments use one class per test. Practice sets can be assigned to multiple classes in one action. The interface switches from multi-select checkboxes for practice to a single class selector for exams, and the API enforces the same rule.

## Exam workflow parity verification on 31 December 2026

The authenticated Ezthi exam workflow was rechecked with a disposable `TA-QA-3146` draft, an existing published exam, and a submitted attempt. The following actions were exercised against the reference and local app.

- The exam library was checked with status, class, search and sort filters, no-match results, draft actions, published actions, duplicate and delete affordances.
- The authoring flow was checked for the title, target class, schedule, result visibility, question type choices, answer selection, validation messages, save, edit, cancel edit and preview.
- Choice questions now require a prompt and exactly four non-empty options. A single-answer question uses radio controls. Multiple-answer questions use checkboxes. Answer add/remove controls are absent.
- Exam detail was checked for schedule editing, original PDF/Word downloads with and without answers, assignment, result visibility, question preview and draft editing.
- Exam management was checked with an empty class, a submitted attempt and an attempt-detail view. The local page now includes result statistics, a Top 3 section, a ranked table with score, duration and supervision status, and a per-submission detail dialog.
- Side-by-side captures are stored under `data/exam-comparison/2026-12-31/`. The paired files are `01-setup.png`, `02-editor.png`, `03-detail.png`, `04-live.png`, `05-scores.png`, and `06-submission.png`.

The visual comparison keeps the local theme and component library. It mirrors Ezthi's information hierarchy and actions without copying Ezthi branding.

### Practice workflow parity verification on 31 December 2026

The local workflow was exercised through create, import DOCX/PDF, preview, edit, draft save and reload, multi-class publish, private student entry, two attempts, detail, close, reopen, copy, draft deletion and XLSX export. The browser check passed with QR download and responsive detail/statistics captures. A newly started composer clears stale draft state, and blank question rows are excluded from draft payloads so switching between practice and exam drafts does not fail validation.

### Additional action parity

The published-card actions were rechecked against Ezthi after the initial audit. Closing a published exam now opens an explicit confirmation dialog, then removes the submission action. Selecting edit on a published exam explains that the question content is locked and offers a detail view instead. The duplicate-exam action asks for the target class and creates a private draft. The practice duplicate remains a private practice draft. These actions are covered by the local build and assessment workflow checks.

### Student access and answering, 2026-12-31

An anonymous browser opened a two-question practice set on Ezthi. It asked for a name and optional class. Checking the first answer marked the correct option, awarded EXP and enabled the next question. Teaching Assistant uses the roster link for attribution, displays correctness and explanations, and keeps practice scores separate from exam results. It does not award EXP.

The published class exam redirected an anonymous visitor to Ezthi sign-in. The authenticated student attempt was not observed. Teaching Assistant keeps account-free access with a personal link. Local tests covered question navigation, single and multiple selection, timed attempts, autosave, submission, supervision and retakes.
