# Ezthi Teacher Workflow Audit

## Scope and evidence

This audit was performed on 30 December 2026 against `https://ezthi.com` using the authorized pilot teacher account. I inspected the dashboard, navigation, empty states, class pages, creation forms, filters, detail pages, statistics, exports and utility screens. I did not publish a real exam, send a link to students or change production data. The Ezthi `.com` host was used because the `.vn` host was unavailable during the review.

## Page-by-page behavior

### Teacher dashboard

The dashboard is an operational home page rather than a setup wizard. It shows the selected classes, school year, greeting, primary actions, counts and recent work. Primary actions are upload exam, upload practice, paper grading, create class and create the first test. Summary cards lead to class management, exams, practice and results. It also surfaces homeroom, paper scan, games and lesson-plan utilities.

### Classes

The classes page is the system of record for teaching groups. It separates **Lớp Chủ Nhiệm** and **Lớp Ôn Tập**, supports search, grade and type filters, and shows class cards with grade, school year, student count, join code, join settings, student requests, exam and practice actions. A class detail page manages members, pending requests, invite code, invite link, QR code, approval policy and Excel export. Class creation asks for class name, grade, school year, school-year start date, class type and notes.

### Exams

The exam library has counters for total exams, open exams, drafts and closed exams. It provides keyword search, status filter, class filter and sort options. The page supports Word-template download, DOCX/PDF import and manual authoring. Manual authoring includes title, target class, duration, open and close times, result publication, answer publication, guest mode, fullscreen lock, tab-leave warnings and violation limits. Import is a visible two-step flow with upload followed by question and answer review.

### Practice

The practice library has counters for total practice sets, open practice, participant count and completed sessions. A practice card shows open state, question count, participants, attempts, share link, copy link, detail and statistics actions. The detail page supports question authoring, duplication, QR/link sharing, pause, participant statistics, ranking, Excel export, class assignment and progress tracking. Practice explicitly supports repeated attempts and immediate explanations.

### Results

The results page provides total submissions, average score, high-score rate and exam count. It supports exam, date, student/class filters, pagination and Excel export by class or across all results. The empty state clearly explains that no submission matches the filters.

### Homeroom dashboard

The homeroom dashboard separates overview, reports and timetable. Within the class workspace it exposes students, class organization, attendance and competition, duty roster, finance, timetable and reports. The dashboard summarizes present, late, excused and absent counts, group competition and the selected reporting period.

### Utilities and paper grading

Utilities contains lesson-plan support, random student games and classroom games. Paper grading is a separate workflow with create test, answer key, capture sheets and export. It documents browser-local storage, synchronization, offline preparation and export recovery.

## Comparison with Teaching Assistant

| Area | Ezthi behavior | Current Teaching Assistant | Gap |
|---|---|---|---|
| Home | Operational dashboard with counters and primary actions | Teacher home with quick actions and readiness | Add global counters and recent item cards |
| Class management | Dedicated class library, roles, join settings and member approvals | Year setup plus class roster and student management | Split class library from school-year setup and add class detail |
| Curriculum and timetable | Class-level operational modules | Separate report journey | Put PPCT and timetable inside a class workspace |
| Exams | Dedicated library with draft/open/closed counters and filters | Assessment authoring exists inside a class | Add global exam library and status management |
| Practice | Dedicated library, participants, attempts and statistics | Practice authoring exists inside a class | Add global practice library and progress counters |
| Results | Global results dashboard with filters and Excel exports | Class-scoped results | Add global result aggregation while retaining class filters |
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
