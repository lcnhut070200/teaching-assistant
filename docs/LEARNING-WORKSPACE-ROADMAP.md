# Learning Workspace Roadmap

This roadmap extends the weekly teaching-report MVP without blocking its acceptance. Existing report, material, export and roster flows remain stable while teachers test them asynchronously.

## Product direction

Teaching Assistant will help a teacher prepare reports, publish practice work, run lightweight tests and understand class progress in one workspace. The first student experience remains link-based and does not require a student account.

## Canonical first-use flow

The first-use experience is organized around independent outcomes. A teacher creates the school year, creates class codes and manages student rosters first. This is enough to assign work and review submissions. Curriculum files and weekly periods belong to the separate report branch. The report branch starts with grade materials, then asks for PPCT-based weekly periods, timetable placement, weekly preview and Word export. Missing report data must not block class or student management.

## Current position

Phases 2A–2G are implemented. The [acceptance checklist](ACCEPTANCE-CHECKLIST-VI.md) distinguishes local verification from teacher sign-off and [release checks](RELEASE-CHECKS.md). See the [live reference review](EZTHI-BEHAVIOR-AUDIT.md) for observed differences. Production rollout is pending acceptance.

**Deferred scope** OCR or scan-assisted marking, student account registration and multi-school administration are explicitly deferred. They are not part of the current MVP or the next implementation phases and should not receive engineering work until the roadmap is deliberately reprioritized.

## Product scope decision

Ezthi is a useful reference for the learning workspace. We will cover most of its teacher-facing capabilities over time, while keeping the first release focused on Vietnamese primary classes across subjects. The product will reuse our existing class, roster and link-based student model rather than copying Ezthi's branding or implementation.

The feature set is grouped by teaching value and dependency. A feature is only promoted when it has a clear user journey, privacy rules and an affordable implementation path.

## Phase 2A — Practice and assessment foundation

**Status** Complete locally. Pilot acceptance pending.

- Reuse the existing teacher, class and student roster ownership model.
- Create an assessment with title, instructions, availability and selected class.
- Support `single_choice`, `multiple_choice` and `short_text` questions.
- Validate question completeness before publishing.
- Let a student open a shared prompt link and use a private student link for an attempt.
- Auto-grade choice questions. Mark short-text answers as pending teacher review.
- Allow one active attempt per student and safe retry after a network failure.
- Store an immutable published version. Editing a draft never changes an active attempt.

## Phase 2B — Teacher review

**Status** Complete locally. Pilot acceptance pending.

- Show completion count, average score, question-level accuracy and students needing attention.
- Let a teacher review short-text answers and add a score or comment.
- Export a CSV summary. Keep personal data out of logs and URLs.

## Phase 2C — Assignment and practice management

**Status** Complete locally. Pilot acceptance pending.

- Import a question set from DOCX/PDF and provide a review screen before publishing.
- Create questions manually with reusable question-bank items.
- Support practice mode, unlimited attempts, explanations and a teacher-selected deadline.
- Assign an assessment or practice set to one or more classes and show assignment status.
- Provide completion, score distribution, question accuracy and students-needing-help views.
- Export class results as CSV and a teacher-friendly printable report.

## Phase 2D — Homeroom workspace

**Status** Complete locally. Pilot acceptance pending.

Homeroom is a separate workflow from teaching a subject, assigning practice or running tests. A homeroom teacher needs a class-level operational view that remains useful even when no assessment is active.

- Mark a class as a homeroom class and assign its homeroom teacher.
- Show a weekly and monthly homeroom dashboard for attendance, notes and follow-up tasks.
- Record attendance with present, absent, late and excused states, plus a short note.
- Maintain class groups, class officers and seating information without exposing it to other classes.
- Show a student profile with attendance history, teacher notes and assignment progress.
- Export a class attendance summary and a printable homeroom report.
- Keep all sensitive notes private to authorized teachers and out of student links.

## Phase 2E — Classroom operations

**Status** Complete locally. Pilot acceptance pending. CSV paper-score import is the latest completed increment.

- Add announcements, retake rules and a simple activity timeline.
- Add a paper-answer workflow with answer-key entry, manual entry and validated CSV import.
- Add lightweight class tools such as random student selection and in-class activity prompts.

## Phase 2F — Student workspace pilot

**Status** Implemented locally. Teacher acceptance pending. Students see class, progress, draft and submission states. Teachers can expand the list of missing submissions. Practice explanations remain private. Assessment score publication, answer visibility, attempt history, teacher feedback and configurable result release are implemented locally. Teacher acceptance is pending.

- Make the student entry page explain the current assignment, class and required action clearly.
- Show assignment progress and completion state without exposing private classmates' data.
- Improve answer review, retry and teacher feedback states on small screens.
- Show teachers incomplete submissions and expired assessments. Verify old links stop working after rotation.
- Keep student access account-free for the current product scope.

**Acceptance gate** A student can open an assignment, understand what to do, submit safely, recover from a failed request and see only their own result or the feedback explicitly published by the teacher.

## Phase 2G — Teacher and student workflows

Implemented locally. Teacher Home preserves class context. Assessment authoring supports manual entry, Word/PDF preview and copying. Results include filtered Excel export. Students have grouped tasks, question navigation and automatic draft saves. Verify these journeys with a teacher before release.

## Phase 3 — Optional advanced capabilities

- Add a question bank with tags, grade, unit and difficulty filters.
- Add PPCT/lesson mapping to practice and assessment items.
- Add richer question-bank workflows and longitudinal reporting after pilot feedback. Exam windows and result publication are implemented in the current learning workspace.
- Evaluate fullscreen and tab-leave warnings as opt-in classroom controls. They are never a security guarantee.
- Add richer class competition features only after teacher demand is confirmed.

## Explicit non-goals for the first slice

- No OCR, student accounts, multi-school administration, payment, public ranking or social feed.
- No AI-generated questions or automatic grading of free text.
- No student account registration. Private links are bearer credentials and can be rotated.

## Delivery and acceptance

Each slice ships behind tests and a small teacher-facing journey. The English and Vietnamese user guides, screenshots and printable PDF are updated in the same change. A feature is ready for pilot when cross-class isolation, link rotation, duplicate submission retry, score calculation and mobile accessibility checks pass.


## Information architecture refactor

See [the implementation plan](INFORMATION-ARCHITECTURE-IMPLEMENTATION-PLAN.md) for the Ezthi-aligned sidebar, class workspace, exam/practice libraries, results dashboard and utilities flow.

## Phase 2H — Teacher assistant (implemented locally)

- Ask for a deterministic weekly timetable, holiday, exam and report summary.
- Store teacher-owned calendar events for exams and days off.
- Analyse PPCT and lesson files from the assistant screen using the existing document parser.
- Create an export job through the existing Word report pipeline after the teacher reviews readiness.
- Keep an adapter seam for an optional language model. The local implementation does not send files or pupil data to an external model.

The floating chat and full assistant share an inline report form for uploads, Word and ZIP downloads. The selected chat week is independent of the page behind the floating chat.

![Inline report in quick chat](user-guide/screenshots/chat-report.png)
