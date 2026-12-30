# Learning Workspace Roadmap

This roadmap extends the weekly teaching-report MVP without blocking its acceptance. Existing report, material, export and roster flows remain stable while teachers test them asynchronously.

## Product direction

Teaching Assistant will help a teacher prepare reports, publish practice work, run lightweight tests and understand class progress in one workspace. The first student experience remains link-based and does not require a student account.

## Phase 2A — Practice and assessment foundation

- Reuse the existing teacher, class and student roster ownership model.
- Create an assessment with title, instructions, availability and selected class.
- Support `single_choice`, `multiple_choice` and `short_text` questions.
- Validate question completeness before publishing.
- Let a student open a shared prompt link and use a private student link for an attempt.
- Auto-grade choice questions. Mark short-text answers as pending teacher review.
- Allow one active attempt per student and safe retry after a network failure.
- Store an immutable published version. Editing a draft never changes an active attempt.

## Phase 2B — Teacher review

- Show completion count, average score, question-level accuracy and students needing attention.
- Let a teacher review short-text answers and add a score or comment.
- Export a CSV summary. Keep personal data out of logs and URLs.

## Phase 2C — Learning loop

- Add practice mode with explanations and unlimited attempts.
- Add due dates, retake policy and basic class announcements.
- Link a practice item to a PPCT unit or weekly lesson without making the report flow depend on it.

## Explicit non-goals for the first slice

- No school-wide administration, payment, public ranking or social feed.
- No AI-generated questions or automatic grading of free text.
- No student account registration. Private links are bearer credentials and can be rotated.

## Delivery and acceptance

Each slice ships behind tests and a small teacher-facing journey. The English and Vietnamese user guides, screenshots and printable PDF are updated in the same change. A feature is ready for pilot when cross-class isolation, link rotation, duplicate submission retry, score calculation and mobile accessibility checks pass.
