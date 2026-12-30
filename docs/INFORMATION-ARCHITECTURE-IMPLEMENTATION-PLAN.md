# Information Architecture Implementation Plan

## Goal

Align the teacher workspace with the verified Ezthi model while preserving existing report, roster and student-link data.

## Phase 1 — Navigation and class workspace

- Sidebar contains Trang chủ, Lớp học, Đề thi, Ôn tập, Kết quả, Tiện ích and Chủ nhiệm.
- Lớp học is the landing page for class cards and class selection.
- A class workspace links to Học sinh, PPCT, Thời khóa biểu, Đề thi, Ôn tập and Kết quả.
- Existing `step=students`, `step=files`, `step=timetable` and `step=settings` links remain supported as compatibility aliases.
- Acceptance requires class switching, mobile layout, direct URL entry and no data loss.

## Phase 2 — PPCT and timetable

- PPCT and timetable are one class-level preparation flow.
- Class creation stores only school-year, class code and class role.
- PPCT upload remains grade-scoped. Timetable validates period counts against PPCT and enables weekly reporting.
- Word export is removed from setup and exposed under Tiện ích.

## Phase 3 — Exam library

- Add Ezthi-style counters for total, open, draft and closed exams.
- Add search, status filter, class filter, sorting, empty states and class shortcuts.
- Keep authoring and import validation in the existing editor.

## Phase 4 — Practice library

- Add counters for total practice sets, open practice, participants and completed sessions.
- Add search, class/status filters, repeat-attempt progress, detail and assignment actions.
- Keep practice attempts and explanations unchanged.

## Phase 5 — Results dashboard

- Add global totals, average score, high-score rate and submission count.
- Add filters for exam, date, student and class, pagination and Excel export.
- Retain class-scoped access as a filter, not a separate implementation.

## Phase 6 — Utilities and homeroom

- Move weekly Word export behind Tiện ích and keep contextual shortcuts from class and report pages.
- Keep homeroom subareas separated. Add reports, duty roster and finance only after requirements are confirmed.

## Verification gate

Every phase requires frontend build, UI component checks, backend tests, an end-to-end browser journey, keyboard/mobile checks, authorization checks, empty states, error recovery and updated English/Vietnamese guides plus the Vietnamese PDF. Production remains unchanged until teacher acceptance.

## Implementation verification record

- Frontend production build and shared UI checks pass.
- Django `plans` suite passes 117 tests with one intentional skip.
- Onboarding, schedule, workflow, assessment and practice browser checks pass on desktop and mobile fixtures. Multi-grade workflow also passes.
- English and Vietnamese guides, screenshots and the Vietnamese PDF were refreshed for the class library, global assessment libraries and utility export flow.
- Final teacher acceptance remains a manual check against real school materials. No production deployment was made in this phase.
