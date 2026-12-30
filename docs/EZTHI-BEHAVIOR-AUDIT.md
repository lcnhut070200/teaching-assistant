# Ezthi behavior audit

## Evidence from 30 December 2026

We signed in to [Ezthi](https://ezthi.com/teacher/dashboard) with a test teacher account. The .vn domain did not resolve here. We used .com directly. No redirect was verified. We inspected controls and empty states without publishing, submitting, scanning or exporting on Ezthi. Student behavior on Ezthi remains unverified.

| Teacher route under /teacher/ | Observed on Ezthi | Teaching Assistant 2G |
|---|---|---|
| dashboard | Recent work, totals, actions and an introductory checklist | Year and week, selected class activity, missing submissions, grading and shortcuts |
| exams, exams/import | Manual or file authoring, Word sample, review step, sorting and filters | Manual and preview flows, 5 MB text documents, editable drafts and duplication |
| on-tap, on-tap/import | Practice links, participation totals, document preview steps | Class assignments and repeat practice via private links |
| classes?create=1 | Class types, join codes and links to class tasks | Timetable classes and teacher-managed rosters with private student links |
| scores | Date, class and pupil filters, Excel actions | Per-class online attempt history with filters and Excel. No global workbook |
| homeroom-dashboard | Weekly and monthly attendance, groups, duties and finance links | Attendance, roles and notes. No finance or duty module |
| utilities | Selection games | Attendance-aware random selection |

Class-free tests and specialized math/chemistry import are visible on Ezthi and are outside this English pilot. OCR, student accounts and multi-school administration remain deferred.

## Repeat before each workflow change

Open the corresponding live route. Record the date, action, visible response, empty or error states and untested transitions. Use only authorized test data. Verify the local workflow on desktop and phone. Separate product claims from completed actions. Record pilot feedback in the [acceptance checklist](ACCEPTANCE-CHECKLIST-VI.md).
