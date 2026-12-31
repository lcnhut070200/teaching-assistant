# Release checks

Run from the repository root with a local PostgreSQL server, a Python virtual environment and Chrome. Keep credentials, uploaded files and database backups outside the release.

## Verify the candidate

1. Check the candidate diff, including new files. Confirm that the tag includes all Django migrations, frontend imports, tests and guide images. For this release, review migrations 0022 through 0027.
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

## Release and recovery

Confirm CI on the exact commit, review the migration plan and verify a recent [recoverable backup](BACKUP-RESTORE.md). Record the serving Cloud Run revision and image digest. Publishing a versioned GitHub release triggers the [deployment workflow](../.github/workflows/release.yml), including migrations before traffic changes.

After rollout, verify the revision label, anonymous session, teacher sign-in, a deep link after refresh, private student access and Word export using synthetic data. Check logs for errors without recording private links. If smoke checks fail, pause rollout and confirm schema compatibility before restoring traffic to the previous revision. Reverting traffic leaves database migrations in place.
