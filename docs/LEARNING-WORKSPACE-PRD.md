# Learning Workspace Slice 2A

## User story

A teacher can create a short practice test for one class, share it with students, see who completed it and identify questions that need reteaching. Students can read the test through a class link and submit through an individual link.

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
