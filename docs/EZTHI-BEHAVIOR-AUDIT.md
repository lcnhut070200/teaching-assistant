# Ezthi Behavior Audit

Audit date: 30 December 2026. Ezthi was reviewed through the teacher dashboard using a test account. No real student data or private links were copied into this document.

## Observed Ezthi journeys

Routes inspected after signing in were `/teacher/dashboard`, `/teacher/exams/import`, `/teacher/on-tap/import`, `/teacher/classes?create=1`, `/teacher/scores`, `/teacher/paper-scan`, `/teacher/homeroom-dashboard`, `/teacher/exams`, `/teacher/on-tap` and `/teacher/utilities`. The live site redirected the supplied `ezthi.vn` address to `ezthi.com`. Direct DNS resolution for `ezthi.vn` was unavailable in this environment.

1. The teacher lands on a dashboard with quick actions for importing an exam, importing practice, creating a class, viewing results and paper grading.
2. The teacher navigates by product area. The visible areas are classes, exams, practice, results, paper grading and utilities.
3. The teacher can import a Word/PDF exam, review the parsed content, assign it to classes and copy student links.
4. The teacher sees class counts, open and draft counts, recent work and empty-state calls to action.
5. Student access is link-first. The product emphasizes phone use, QR/Zalo sharing and an immediate action after opening a link.
6. Results and paper grading are separate destinations. Homeroom is a separate operational workflow.
7. Empty states include a count, an explanation and a direct action. The dashboard also exposes recent work and operational summaries before the teacher enters a detailed screen.

## Parity matrix

| Behavior | Teaching Assistant | Finding |
|---|---|---|
| Teacher authentication | Registration and login | Equivalent for the current MVP |
| Dashboard quick actions | Workspace step navigation | Functional coverage exists, but the first action is less discoverable |
| Classes and roster | Class setup and Excel/manual roster import | Equivalent, with stronger preview and recovery |
| Word/PDF question import | Assessment and practice preview/import | Equivalent for supported formats |
| Publish and assign by class | Assessment and practice assignment | Equivalent, including class isolation |
| Shared and private student links | Link-based student workspace | Equivalent, with explicit private-link guidance |
| Resume, save and retry | Implemented and browser-tested | Equivalent, including idempotent retry |
| Teacher progress view | Submitted and missing-student breakdown | Equivalent for assessment submissions |
| Practice feedback | Score and explanations | Equivalent for choice practice |
| Paper grading | Printable sheets, manual entry and CSV import | Deliberately different. OCR/OMR is deferred |
| Homeroom | Attendance, notes, groups, roles, seating and reports | Equivalent local workflow |
| Games and competition | Not implemented | Deferred by product scope |
| Multi-school administration | Not implemented | Explicitly deferred |
| Student accounts | Not implemented | Explicitly deferred. Private links remain the model |

## Behavior gaps to address before production

### P0 — Make the first teacher action obvious

The current workspace is organized around setup and workflow steps. Ezthi exposes a dashboard with the next useful actions immediately. Add a compact teacher home state that shows the active year, classes requiring attention, incomplete assignments and direct actions for creating or continuing work. This must preserve direct URLs to each existing step.

### P1 — Improve cross-area continuity

After creating an assessment or practice set, return the teacher to its result or assignment context with a visible next action. Preserve the selected class and year when moving between authoring, links and results. Avoid relying on a tab alone to communicate context.

### P1 — Make student entry task-oriented

The student page now shows class, private-link guidance, progress counts, status badges and retry guidance. Keep the first visible action specific to the assignment. Test shared-link reading, private-link submission and expired-link recovery on a phone before production.

### P2 — Keep deliberate scope differences visible

Do not add OCR, student accounts, multi-school administration or games as parity work. Manual paper entry and CSV import are the supported paper workflows for this release.

## Verification decision

The current feature set matches the high-value Ezthi teacher and student behaviors required for the MVP. It does not match every Ezthi feature by design. Phase 2A–2F are locally implemented and require teacher acceptance. Production handoff should wait for the P0 dashboard decision and the teacher pilot checklist.
