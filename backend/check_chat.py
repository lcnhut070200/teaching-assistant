"""Run the four Chrome journeys with disposable local PostgreSQL and media."""

import getpass
import os
import secrets
import subprocess
import tempfile
from pathlib import Path
from threading import Thread
from uuid import uuid4

import django
from django.conf import settings
from django.core.management import call_command
from django.core.servers.basehttp import (
    ThreadedWSGIServer,
    WSGIRequestHandler,
    get_internal_wsgi_application,
)
from django.test import Client

ROOT = Path(__file__).resolve().parent.parent
FRONTEND = ROOT / "frontend"


def seed(password):
    from django.contrib.auth import get_user_model
    from plans.models import AcademicYear, StudentRoster

    teacher = get_user_model().objects.create_user(
        username="assistant_demo", password=password
    )
    AcademicYear.objects.create(
        teacher=teacher,
        start=2026,
        first_monday="2026-09-07",
        targets={"4A": 4},
        schedule=[[d, 0, 1, "4A"] for d in range(4)],
    )
    for y in (2022, 2023, 2024):
        year = AcademicYear.objects.create(
            teacher=teacher,
            start=y,
            first_monday=None if y == 2024 else f"{y}-09-05",
            targets={"4A": 0},
            schedule=[],
        )
        if y == 2022:
            StudentRoster.objects.create(year=year, class_code="4A").students.create(
                student_code="1", display_name="Test"
            )
    client = Client(HTTP_HOST="127.0.0.1")
    client.force_login(teacher)
    AcademicYear.objects.create(
        teacher=teacher,
        start=2021,
        first_monday="2021-09-06",
        targets={"4A": 4, "5A": 4},
        schedule=[[d, s, 1, f"{g}A"] for s, g in enumerate([4, 5]) for d in range(4)],
    )

    def upload(grade, kind, path):
        with path.open("rb") as file:
            response = client.post(
                "/api/years/2021/materials/",
                {"grade": grade, "kind": kind, "file": file},
            )
            if response.status_code != 200:
                raise RuntimeError(response.content)

    for grade in [4, 5]:
        folder = ROOT / "data/hoclieu" / f"grade-{grade}"
        for name in ["PPCT", "Unit 8", "Unit 9"]:
            upload(
                grade, "ppct" if name == "PPCT" else "unit", folder / (name + ".pdf")
            )
    upload(
        4,
        "template",
        next(
            p
            for p in (ROOT / "samples").glob("Week 14 - Teaching Plan - *.docx")
            if "Grade" not in p.name
        ),
    )


def run(temp, db):
    os.environ.update(
        DJANGO_SETTINGS_MODULE="config.settings",
        APP_ENV="development",
        CLOUD_RUN_APP="0",
        POSTGRES_DB=db,
        POSTGRES_HOST="/tmp",
        POSTGRES_PORT="5432",
        POSTGRES_USER="",
        POSTGRES_PASSWORD="",
        EXPORT_INLINE="1",
        ALLOWED_HOSTS="127.0.0.1",
    )
    settings.MEDIA_ROOT = temp
    django.setup()
    call_command("migrate", verbosity=0)
    password = secrets.token_urlsafe()
    seed(password)
    with ThreadedWSGIServer(("127.0.0.1", 0), WSGIRequestHandler) as server:
        server.set_app(get_internal_wsgi_application())
        Thread(target=server.serve_forever, daemon=True).start()
        script = """import {createServer} from 'vite';
        const app=await createServer({server:{host:'127.0.0.1',port:5197,proxy:{'/api':process.env.TEST_BACKEND}}});
        await app.listen();console.log('CHAT_URL='+app.resolvedUrls.local[0]);"""
        env = {**os.environ, "TEST_BACKEND": f"http://127.0.0.1:{server.server_port}"}
        with subprocess.Popen(
            ["node", "--input-type=module", "-e", script],
            env=env,
            cwd=FRONTEND,
            text=True,
            stdout=subprocess.PIPE,
        ) as vite:
            try:
                url = next(
                    line.strip()[9:].rstrip("/")
                    for line in vite.stdout
                    if line.startswith("CHAT_URL=")
                )
                settings.CSRF_TRUSTED_ORIGINS = [url]
                env.update(
                    CHAT_TEST_URL=url,
                    ASSISTANT_USER="assistant_demo",
                    ASSISTANT_PASSWORD=password,
                    CHECK_REPORT="1",
                    GUIDE_CAPTURE="",
                )
                for test in [
                    "check-chat-themes",
                    "check-chat-setup",
                    "check-chat-history",
                    "check-quick",
                    "check-assistant",
                    "check-chat-tools",
                ]:
                    subprocess.run(
                        ["node", test + ".mjs"], env=env, cwd=FRONTEND, check=True
                    )
            finally:
                vite.terminate()
                server.shutdown()


if __name__ == "__main__":
    db = "ta_chat_" + uuid4().hex
    args = ["-h", "/tmp", "-p", "5432", "-U", getpass.getuser(), db]
    with tempfile.TemporaryDirectory() as temp:
        subprocess.run(["createdb", *args], check=True)
        try:
            run(temp, db)
        finally:
            subprocess.run(["dropdb", "--force", *args], check=True)
