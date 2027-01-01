# User Guide Maintenance Policy

The user guide is part of the product. Every new or updated user-facing feature must update the guide in the same change.

## Required files

- `docs/USER-GUIDE.md` is the public English guide.
- `docs/USER-GUIDE-VI.md` is the Vietnamese Markdown guide for teachers.
- `docs/USER-GUIDE-VI.pdf` is the printable Vietnamese guide.
- `docs/user-guide/screenshots/` contains screenshots referenced by the guides.

## Change procedure

1. Identify each changed user journey, button label, validation rule, permission rule, error message and download result.
2. Update the relevant English and Vietnamese steps, notes and troubleshooting entries.
3. Capture a new screenshot whenever the layout, visible control, status message or workflow changes. Wait until the relevant controls and data are visible. Inspect the image for loading placeholders or clipped content. Use sample data only. Never include real credentials, invitation codes or student records.
4. Rebuild the Vietnamese PDF from the Markdown source and verify page breaks, legibility, image loading and page count.
5. Open every changed link and check that the documented label matches the application exactly.
6. Add a short note to the pull request describing the guide and screenshot updates.

## When no guide change is needed

For refactors, dependency upgrades, deployment-only changes or internal fixes with no user-visible behavior change, state `User guide unchanged` in the pull request and explain why.

## Review acceptance

A user-facing pull request is incomplete when the guide, screenshots or printable PDF omit the changed workflow. Reviewers should test the documented steps from a clean account or a safe fixture before approving.

Before publication, follow the [release checks](RELEASE-CHECKS.md) and verify that the guide screenshots match the tested build.

## Refresh all screenshots

The PDF generator embeds existing PNGs. The application uses Section for collapsible headings and Disclosure for smaller details. Capture the open and closed states when a section changes. For synthetic screenshots and responsive checks, run `node check-ui-sections.mjs` from `frontend/`. See [UI review](ui-review/README.md) for the groups and their coverage. Run the browser fixtures first against the disposable pilot database served on port 5188. The reporting fixture needs the local grade 4 teaching materials. Run from the repository root.

```sh
(
  set -e
  export POSTGRES_DB=ta_pilot_1798604284
  (cd frontend && GUIDE=1 node check-onboarding.mjs && GUIDE=1 node check-workflow.mjs)
  GUIDE=1 node frontend/check-page-layout.mjs
  for task in auth homeroom retakes assessments practice student-entry student-sections reminders assessment-reports
  do
    node "frontend/check-$task.mjs" --screenshots
  done
  node frontend/generate-user-guide-pdf.mjs
)
```

Review the edited year and roster confirmation images as well as the empty and first-use states. When a guide changes after a release, attach the revised PDF to that release.
