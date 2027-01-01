# Lên Lớp

Lên Lớp helps Vietnamese primary school teachers prepare weekly English teaching reports. It matches a timetable to a curriculum and lesson PDFs, then generates a Word document for each grade. The interface and reports are in Vietnamese. The public source release excludes private lesson materials, credentials and internal planning documents.

## Local development

Use Python 3.12, Node.js 24, npm and a running PostgreSQL server. The default configuration uses a local PostgreSQL socket. Set POSTGRES_HOST, POSTGRES_PORT, POSTGRES_USER, POSTGRES_PASSWORD and POSTGRES_DB in your environment for another development database.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
npm ci --prefix frontend
createdb teaching_assistant_dev
.venv/bin/python backend/manage.py migrate
./dev
```

Skip createdb if the database exists. After switching branches or updating the code, `./dev` lists pending migrations. Verify that the connection points to your personal development database and back it up before running `.venv/bin/python backend/manage.py migrate && ./dev`. Migration `0032_class_archives` moves previously removed rosters to the archive and invalidates their old links. Reverting it requires restoring a backup.

Open [the teacher application](http://127.0.0.1:5188/) and [the admin site](http://admin.localhost:5188/) in separate tabs. The local launcher enables host isolation and redirects the old admin URL. See [deployment notes](docs/ADMIN-HOST-VI.md) before releasing the two hosts. Once `./dev` is running, run `./dev --invite` in another terminal to create an invitation for up to 50 registrations within 90 days in that environment. See the [operator guide](docs/ADMIN-VI.md) for single-use codes, account management and two-factor setup. Use `./dev --storybook` to include Storybook. Ctrl+C stops the development processes.

Development uses the Django web process for Word exports so layout changes reload with the application. After a layout change, generate a fresh export. Previously downloaded files keep their original formatting.

## Checks and production build

Run `.venv/bin/python backend/manage.py test plans` with a local role allowed to create test databases. Tests that require private files in `samples/`, `poc/` and `data/hoclieu/` may be skipped. Run `npm run build --prefix frontend` for UI checks, type checking and a Vite production build. With the development servers and Chrome running, use `cd frontend && node check-auth.mjs` to check registration.

Run `cd frontend && node check-word-export.mjs` with Chrome installed to test login, export, history and download through Playwright. This starts an isolated loopback Django server with synthetic week 14 data and SQLite. It verifies that repeated exports work without a separate worker. Set `CALENDAR_SHOTS=1` to retain screenshots and the default, activity and template DOCX files in `frontend/.calendar-review/`. The test checks document order and grouping with and without an activity appendix. Verify physical pagination separately in Word print preview.

Build the Linux image from the repository root with `docker buildx build --platform linux/amd64 --load -f Dockerfile.cloudrun -t teaching-assistant .`. The image serves the frontend and Django on port 8080. Use HTTPS, PostgreSQL with a trusted TLS certificate and a private S3-compatible bucket. Set SECRET_KEY, ALLOWED_HOSTS, POSTGRES_HOST, POSTGRES_PORT, POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD, S3_ENDPOINT, S3_BUCKET, AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY securely at runtime. Run migrations with a schema owner before serving requests.

## User guides

See the [English user guide](docs/USER-GUIDE.md) for step-by-step instructions and screenshots. Vietnamese users can use the [Markdown guide](docs/USER-GUIDE-VI.md) or the [print-ready PDF guide](docs/USER-GUIDE-VI.pdf).

Update both guides and the Vietnamese PDF whenever you add or change a user-facing feature. The [learning workspace roadmap](docs/LEARNING-WORKSPACE-ROADMAP.md) defines the next feature slices. Follow the [guide maintenance policy](docs/USER-GUIDE-MAINTENANCE.md).

Use the [Vietnamese acceptance checklist](docs/ACCEPTANCE-CHECKLIST-VI.md) for a teacher walkthrough.

## License and privacy

The application code is available under the [GNU Affero General Public License v3 or later](LICENSE). See [third-party notices](THIRD-PARTY-NOTICES.md), [Privacy Policy](PRIVACY.md) and [Terms of Use](TERMS.md). Review each report before submission. Keep teacher files and personal data out of public issues and commits.

### School name for Word reports

Set `SCHOOL_NAME` in the Django environment for the single school. If unset, the default report uses the stored school label for older years and uses the default label for new years. The account display name takes precedence over the legacy teacher label and login name.
