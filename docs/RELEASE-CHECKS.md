# Release checks

Write all GitHub release titles and release notes in English. Keep the in-app Vietnamese teacher guide up to date.

## One worktree per release

Before starting development for each new release, verify the tag or commit currently deployed to production. Check `git worktree list` and the existing branches. Create a fresh worktree and branch inside the project from the verified production revision. Replace both placeholders below.

```sh
version=vX.Y.Z
base=VERIFIED_PRODUCTION_COMMIT
git worktree add -b "release/$version" ".worktrees/$version" "$base"
git -C ".worktrees/$version" status --short --branch
```

If the project has a local, untracked AGENTS.md, carry it into the new worktree as local instructions. Run development, tests and release steps in that worktree. Record the branch, tested commit, tag and deployed revision together. After production verification, check for uncommitted work before cleanup. Never force-remove a worktree or reuse it for a different version.

Run from the repository root with a local PostgreSQL server, a Python virtual environment and Chrome. Keep credentials, uploaded files and database backups outside the release.

## Upgrade from v1.9.0

Use the [English release notes](RELEASE-1.10.0.md) for GitHub. Review the [class journal checks](ACCEPTANCE-1.10.0-VI.md). Back up the database and rehearse migrations 0042 through 0045 on an isolated copy. Apply all four migrations before switching application traffic. Existing practice sets default to bonuses off.

Run `node frontend/check-supplement-schedule.mjs` with Node 24 or later. Verify that two supplementary lessons for the same subject, grade and week can be scheduled independently and both appear in the weekly report. Exercise the journal, attendance and personal link on synthetic data. Run `cd frontend && node check-ui-sections.mjs notebook bank` in a fresh fixture.

For rollback to v1.9.0, revert the application and leave the database schema in place. Reversing 0045 deletes custom scales and private presets. Reversing 0044 restores the one-lesson constraint and can fail when multiple lessons share a subject, grade and week. Reversing 0043 deletes supplementary lessons and schedules. Reversing 0042 deletes oral records and bonus settings. Daily infrastructure changes remain deferred.

## Upgrade from v1.8.3

Read the [notification checks](RELEASE-1.9.0-VI.md). Back up the database and rehearse migration 0041 on an isolated copy. Verify ambiguous groups before bulk selection. Deploy the Worker route for `/notifications` alongside the application and test direct navigation on the admin host. Use synthetic recipients only. Reverting the app can leave the additive schema in place. Reversing 0041 drops notice history, drafts and delivery records.

## Upgrade from v1.8.2

Read the [v1.8.3 test report](RELEASE-1.8.3-VI.md). Run the [offline backup tests](OPERATIONS-1.8.3-VI.md) with local PostgreSQL tools and compare the school template and export printed by Word. Validate the backup image and infrastructure separately. An application release does not activate the daily schedule or email alerts.

## Upgrade from v1.8.1

Review the [v1.8.2 verification report](RELEASE-1.8.2-VI.md) and [admin host rollout](ADMIN-HOST-VI.md). Check the shared admin proxy secret, rate limit binding and both hostnames before publishing. The release workflow only deploys Cloud Run. Rehearse 0039 → 0040 with existing student records and verify writes from the previous version.

## Upgrade from v1.7.1

Follow the [administration and school calendar checklist](RELEASE-1.8.0-VI.md). Rehearse 0036 → 0037 → 0038, suspend registrations across all entry points during rollout and keep the previous revision away from multi-use codes. Migration 0037 has an irreversible data step. Verify the operator login with a second factor before enabling teacher registrations.

## Verify the candidate

1. Check the candidate diff, including new files. Confirm that the tag includes all Django migrations, frontend imports, tests and guide images. Review migrations through 0036 and rehearse the upgrade on a disposable PostgreSQL copy. Before 0032, verify a restorable backup. This migration archives rosters missing from the active class list and revokes their links. Its data changes have no automatic reverse operation. Apply 0034 for timetable activities, 0035 for school profiles and 0036 for answer visibility. Verify that the old revision can still create exams and drafts before switching traffic. Both new answer visibility columns must default to false at the database level. Verify class filtering, weekly conflicts, mobile day selection, print preview and Word exports with and without the activity appendix.
2. Run the following checks. The image test uses placeholder services and checks route handling, static assets, the anonymous session and production settings. It does not verify live database or object storage access.

```sh
.venv/bin/python backend/manage.py makemigrations --check --dry-run
.venv/bin/python backend/manage.py test plans
npm run build --prefix frontend
npm run build-storybook --prefix frontend
DOCKER_DEFAULT_PLATFORM=linux/amd64 ./deploy/check-cloud-run
git diff --check
```

3. With the app on port 5188, run the browser checks listed in the [CI workflow](../.github/workflows/checks.yml) from frontend. Use a disposable local pilot database for integration scripts. The server and test process must use the same database. Run the onboarding and report workflows from frontend so they can locate the virtual environment. Test both MULTI_GRADE=1 and FILES_FIRST=1 separately.
4. Run Storybook on port 6006 and check stories, themes and accessibility. Review reported Base UI focus guards and test keyboard navigation. See the [teacher checklist](ACCEPTANCE-CHECKLIST-VI.md) and [guide policy](USER-GUIDE-MAINTENANCE.md).

## HTTPS and HSTS

Cloud Run serves the frontend through Django security middleware. The image check verifies HTTPS redirects and response headers on the root page, a deep link, JavaScript and the session API. It also checks two alternative HSTS policies inside isolated processes.

Set these variables separately on each deployment. Development keeps HTTP enabled and HSTS disabled. Staging and production default to one hour for the exact host.

| Variable | Default outside development | Meaning |
|---|---|---|
| `SECURE_HSTS_SECONDS` | `3600` | Lifetime in seconds. Zero omits the header. Previously cached policies can persist until expiry. |
| `SECURE_HSTS_INCLUDE_SUBDOMAINS` | `0` | Use `1` only after confirming HTTPS support for every descendant of the served hostname. |
| `SECURE_HSTS_PRELOAD` | `0` | Use `1` only with subdomains enabled and at least 31536000 seconds. The header alone does not register a domain. |

Django reports W005 and W021 under the default policy. Review domain ownership before widening the policy. The `.app` top-level domain already enforces HTTPS through browser preload. After release, check the public HTTPS responses for both `/assistant` and `/api/session/` and verify that each returns a single matching Strict-Transport-Security header.

## Release and recovery

Confirm CI on the exact commit, review the migration plan and verify a recent [recoverable backup](BACKUP-RESTORE.md). Record the serving Cloud Run revision and image digest. Publishing a versioned GitHub release triggers the [deployment workflow](../.github/workflows/release.yml), including migrations before traffic changes.

After rollout, verify the revision label, anonymous session, teacher sign-in, a deep link after refresh, private student access and Word export using synthetic data. Check logs for errors without recording private links. If smoke checks fail, pause rollout and confirm schema compatibility before restoring traffic to the previous revision. Reverting traffic leaves database migrations in place.
