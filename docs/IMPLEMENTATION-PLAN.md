# Learning Workspace Implementation Plan

This plan extends the stable teaching-report MVP while teacher acceptance testing continues. Each phase is delivered sequentially. A phase cannot be released until its migration, API, UI, tests, privacy checks, accessibility checks and user-guide updates pass.

## Current status — 30 December 2026

Phases 2A–2F are implemented locally. The [Ezthi behavior audit](EZTHI-BEHAVIOR-AUDIT.md) found strong parity for the MVP journeys and a P0 discoverability gap in the teacher entry experience. The next step is the [teacher pilot](ACCEPTANCE-CHECKLIST-VI.md), followed by the dashboard decision. Production rollout is pending. OCR, student accounts and multi-school administration remain deferred.

Follow the [roadmap](LEARNING-WORKSPACE-ROADMAP.md) and [assessment requirements](LEARNING-WORKSPACE-PRD.md). Record engineering verification and teacher acceptance separately. Continue independent local development while pilot feedback is pending. Keep production on the last accepted release.

## Phase 2A — Assessment foundation

**Status** Implemented locally. The phase is ready for review after the backend suite, frontend build, student-link checks and assessment browser flow pass. Production deployment remains deferred until teacher acceptance.

**Goal** Create a short assessment for one class and let each student submit one private attempt.

**Dependencies** Existing teacher authentication, class ownership, student roster and link-based access.

**Deliverables** Draft, published and closed assessments, single-choice, multiple-choice and short-text questions, field-level validation, immutable published content, resumable attempts, idempotent submission, automatic choice grading and teacher completion overview.

**Walkthrough** Import three synthetic students into class 4A. Create a separate class 4B. Publish two choice questions worth two points each and a one-point written question to 4A. Open the class link and verify it reveals only title and instructions. Resume through a private link, submit one correct answer, one partially correct multiple choice and a written response. Expect two automatic points and pending review. Retry submission, rotate the link, verify the old link fails, then close the assessment and verify new attempts are blocked.

**Verification** Django model and API tests, publish validation tests, cross-class isolation tests, duplicate-submit retry tests, token privacy tests, keyboard/mobile UI tests and an end-to-end teacher-to-student browser flow.

**Acceptance gate** A complete assessment publishes only to its selected class, an incomplete question cannot publish, each student has at most one active/submitted attempt, scores are deterministic and published content cannot change an existing attempt.

## Phase 2B — Review, scoring and reporting

**Status** Implemented locally. Automated review, score aggregation, CSV export and mixed browser flow passed. Production rollout remains pending.

**Goal** Help the teacher identify learning gaps after submission.

**Dependencies** Phase 2A attempt and answer records.

**Deliverables** Completion count, average and distribution, question accuracy, students needing attention, short-text review with score/comment, CSV export.

**Walkthrough** Award the written response one point. Confirm a total of 3/5, completion of 1/3 and a graded average of 3/5. Compare the CSV with the teacher view and check that spreadsheet formulas in student input cannot execute.

**Verification** Aggregation fixtures, permission tests, export content tests, pagination tests, empty-state tests and visual/mobile accessibility checks.

**Acceptance gate** Totals match submitted answers, private answers are visible only to authorized teachers, exports contain no bearer tokens and the report remains usable with zero, partial and complete submissions.

## Phase 2C — Import, practice and assignment management

**Status** Implemented locally. DOCX/PDF preview, multi-class publishing, unlimited practice attempts, explanations, due dates, question bank and browser flow passed. Production rollout remains pending.

**Goal** Make it fast to reuse existing materials and support repeated practice.

**Dependencies** Published assessment lifecycle and roster ownership.

**Deliverables** DOCX/PDF import with preview and correction, manual question editing, reusable question-bank items, practice mode with unlimited attempts and explanations, due dates, multi-class assignment, assignment status and a printable class summary.

**Walkthrough** Import the same sample from DOCX and text PDF, repair a missing answer in preview, assign to 4A and 4B, and complete two practice attempts in 4A. Verify both attempts remain available and 4B has zero completions. Test an unreadable file and confirm no draft is published.

**Verification** Parser fixtures for supported formats, malformed-file tests, preview-to-publish tests, attempt-limit tests, deadline/time-zone tests, class-isolation tests and mobile student-flow tests.

**Acceptance gate** Import never publishes without teacher confirmation, malformed files give actionable errors, practice attempts do not overwrite assessment results and assignment status is correct per class and student.

## Phase 2D — Homeroom workspace

**Status** Implemented locally. Activation, daily attendance, correction history, weekly/monthly CSV, print summary and class/teacher isolation passed. Production rollout remains pending.

**Goal** Give a homeroom teacher a private operational view of one class.

**Dependencies** Student roster, teacher authorization and class ownership. This phase is independent of assessment scoring but reuses student identity records.

**Deliverables** Homeroom class assignment, weekly/monthly dashboard, present/absent/late/excused attendance, private notes, class officers/groups, seating information, student history and attendance/report exports.

**Walkthrough** Enable homeroom for 4A with no active tests. Record attendance on the last day of a month, correct a late arrival, and reconcile weekly and monthly exports. Check that 4B and student links cannot access 4A notes.

**Verification** Authorization and cross-class privacy tests, date and timezone tests, duplicate attendance idempotency, edit history tests, export tests, keyboard/mobile accessibility tests and synthetic end-to-end attendance flow.

**Acceptance gate** Only authorized homeroom teachers can read or edit private data, attendance summaries reconcile with daily records, public student links expose none of the private information and exports are reproducible.

## Phase 2E — Classroom operations

**Random picker** Implemented locally. It uses the current attendance selection and keeps draws in browser memory only. It requires no new endpoint or migration.

**Class announcements** Implemented locally. Teachers can publish and withdraw notices and see both timestamps. Shared and individual links show active notices on page load. Browser checks cover both audiences and isolation between classes and teachers.

**Retake workflows** Implemented locally. A teacher can grant one retake with an optional start deadline after grading. Attempts remain immutable, the grant is consumed atomically and stale writes are rejected by attempt number. Reports and CSV use each student’s latest submission. Parallel grant requests create one grant. Parallel starts resume the same attempt. The local suite ran 98 tests, with 97 passing and one optional benchmark skipped. Browser checks covered two scores, private links, isolation and closure. Teacher acceptance is pending. Back up before migration 0020. Restoring the previous uniqueness constraint after a retake requires restoring the backup or reconciling attempt history first.

**Activity timeline** Implemented locally. It is teacher-only, scoped by class and shows recent notices, assessment lifecycle, submission totals, retake grants and daily attendance totals without private notes or student names. Browser checks cover keyboard scrolling, privacy and refresh.

**Paper workflow** Implemented locally. Paper sheets and manual results are separate from online attempts. Browser checks cover privacy, mobile layout, print content, reload and class isolation. Saved keys and scores use optimistic version checks. Manual entry and validated CSV import are the supported paper workflows.

**CSV import** Implemented locally. UTF-8 CSV files have preview-only validation, atomic confirmation, formula-safe rejection, class isolation, version conflict protection and no partial writes. Browser checks cover invalid rows, duplicates, unknown students, mobile layout, reload, retry after a lost response and online isolation.

**Next steps** Run the teacher pilot and collect observations from the existing student and teacher journeys. Keep manual entry and CSV import as the supported paper workflows.

**Goal** Support recurring classroom coordination without adding school-wide administration.

**Dependencies** Phase 2B reporting and Phase 2D homeroom permissions where applicable.

**Deliverables** Announcements, retake workflows, activity timeline, paper-answer workflow, answer-key entry, printable classroom output, validated CSV score import and lightweight random-student/activity tools.

**Walkthrough** Announce a retake to 4A, reopen one student's attempt as a new record and compare both results. Check the random selector with an empty roster. Import a valid and invalid paper-score CSV, verify the preview blocks invalid rows, then confirm the valid file atomically. Keep manual entry available when an import fails.

**Verification** Notification and visibility tests, retake permission tests, offline/error recovery tests for paper workflows, export tests and reduced-motion/accessibility checks.

**Acceptance gate** Every action has a clear owner and audience, retakes preserve historical results, failed uploads are recoverable and optional tools cannot block the core teaching or assessment flows.

## Phase 2F — Student workspace pilot

**Status** Implemented locally. Teacher acceptance pending. The backend suite ran 110 tests, with 109 passing and one optional benchmark skipped. Browser checks covered private progress, saved drafts, retry after a lost response, pending submissions, retakes and practice feedback. The frontend build and Storybook accessibility checks passed.

**Pilot** Use two synthetic pupils. Save one draft, refresh the teacher view and verify one pupil is working and one has yet to start. Submit the draft, verify one submission, then rotate links and check that old links fail. Record observations without copying private links. Verify the teacher home quick actions on a phone before handoff.

**Goal** Make the account-free student journey understandable, recoverable and safe on mobile while giving teachers useful assignment-status evidence.

**Deliverables** Clear student entry state, assignment progress and completion state, private practice feedback and assessment submission status, deadline and invalid-link guidance, failed-submit recovery, and teacher indicators for incomplete submissions.

**Verification** Browser journeys for first open, resume, submit, retry after a lost response, expired link, rotated link and cross-student isolation. Include keyboard, mobile and empty-state checks. Update both user guides and the Vietnamese PDF.

**Acceptance gate** A student understands the required action, can submit exactly once safely, can recover from a transient failure and can see only their own permitted result or teacher feedback.

## Phase 2G — UX and workflow refinement

**Status** In progress locally. Teacher Home quick actions, assessment import/preview, search/filter/duplicate, student task grouping, autosave, question navigation, retry guidance and a class-scoped results table with Excel export are implemented. Broader Ezthi parity remains out of scope until a workflow is specified and tested.

**Next slice** Run the teacher pilot with the new home and student flows. Record where teachers lose context between class, authoring, links and results. Only then add a results workspace with filters and export requirements.

## Phase 3 — Advanced capabilities

**Goal** Add high-value features only after real teacher demand is demonstrated.

**Candidates** Question-bank filters for tags, grade, unit and difficulty, PPCT/lesson mapping, configurable exam windows, score and answer publication, opt-in fullscreen/tab-leave warnings, richer homeroom reports, attendance integrations and class competition.

**Verification** Each candidate requires a separate problem statement, threat/privacy review, cost review, accessibility review, browser support matrix and pilot acceptance test before implementation.

**Acceptance gate** No candidate enters production without evidence from teacher pilots, a rollback path and confirmation that free or low-cost hosting remains sufficient.

## Delivery rules for every phase

- Work behind tested feature boundaries and keep the existing report workflow stable.
- Use migrations that are reversible and run locally before any deployment.
- Add backend tests, frontend tests and at least one browser journey for each user-visible slice.
- Test authorization, cross-class isolation, duplicate requests, empty states and failure recovery.
- Follow the [guide maintenance policy](USER-GUIDE-MAINTENANCE.md). Use synthetic data, inspect fully rendered screenshots and check page breaks. Update `docs/USER-GUIDE.md`, `docs/USER-GUIDE-VI.md`, relevant screenshots and the printable Vietnamese PDF whenever behavior changes.
- Record the teacher journey and acceptance evidence in the phase pull request. Do not deploy unfinished phases to production.


## Verification record

Use an isolated local database. Run the following checks from the repository root, with the backend virtual environment activated. Start the app with `./dev` in a separate terminal before running browser checks.

```sh
(cd backend && python manage.py makemigrations --check --dry-run && python manage.py migrate && python manage.py test)
(cd frontend && npm run build && npm run check && npm run check-student && npm run check-accessibility)
```

For each phase record the revision, environment, fixture, expected and observed results, failures, fixes, reruns and remaining risks. Attach sanitized evidence for the phase walkthrough. Record the pilot date and teacher feedback separately. A skipped check stays open until verified.
