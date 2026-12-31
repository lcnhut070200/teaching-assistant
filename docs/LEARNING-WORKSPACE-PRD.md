# Learning Workspace Slice 2A

## User story

A teacher can create a short practice test for one class, share it with students, see who completed it and identify questions that need reteaching. Students can read the test through a class link and submit through an individual link.

## Reference-product decisions

Ezthi demonstrates a broad, coherent teacher workspace. Teaching Assistant will incrementally support its relevant patterns: DOCX/PDF import with preview, manual authoring, draft/published/closed states, class assignment, repeatable practice, automatic choice grading, review of written answers, result exports and a small set of classroom utilities. These are product requirements for later slices, not a reason to expand the first database migration without a tested workflow.

We will simplify the experience for primary teachers across subjects. Student access remains link-based, class isolation is mandatory, and every feature must work on low-cost hosting. OCR or paper scanning, student accounts and multi-school administration are deferred from the current product scope. Manual paper entry and CSV import remain the supported paper workflows.

## Homeroom scope

The homeroom workspace is a first-class product area, separate from the weekly teaching report and assessment workspace. A homeroom teacher needs to select one class and review attendance, notes, student progress and class organization by week or month. The first homeroom slice should support attendance states, private teacher notes, class officers/groups, student history and printable/exportable summaries. Sensitive information must be scoped to authorized teachers and must never be exposed through public student assignment links.

## First release rules

- A test has a title, instructions, class, status (`draft`, `published`, `closed`) and immutable published version.
- A question has an order, prompt, type, points and optional explanation.
- Single choice has exactly one correct option. Multiple choice has one or more correct options.
- Short text accepts a response and remains `needs_review` until the teacher scores it.
- Choice scores are all-or-nothing in the first release. A submitted attempt cannot be edited after submission.
- A student may resume one unfinished attempt. Network retries must not create a second attempt.
- The teacher can close a test. Closing prevents new submissions and keeps results readable.

## Privacy and security

A class link reveals only the published title and instructions. The private student token is required to start, resume or submit an attempt. A student can never query another student's answer. Rotate all class links when a link is exposed. Do not put names, answers or tokens in logs or URLs.

## Acceptance scenarios

1. A complete test publishes and appears to the intended class only.
2. An incomplete question blocks publishing with a field-level error.
3. A student submits once, retries the request, and still has one attempt.
4. A second student cannot read the first student's answers.
5. Choice scores are deterministic and visible in the teacher dashboard.
6. Short text is marked for review and cannot be auto-graded.
7. Closing the test blocks a new attempt while preserving prior results.
