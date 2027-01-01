"""Loopback-only Django server for frontend/check-word-export.mjs."""
import json
import os
import sys
from datetime import date
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

root = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root / "backend"))
if sys.flags.no_site:
    sys.path.append(str(root / ".venv" / "lib" / f"python{sys.version_info.major}.{sys.version_info.minor}" / "site-packages"))
os.environ["DJANGO_SETTINGS_MODULE"] = "config.settings"
import django
from django.conf import settings

folder = Path.cwd().resolve()
assert folder.parent == root / "frontend" and folder.name.startswith(".word-e2e-")
settings.ALLOWED_HOSTS = ["127.0.0.1"]
settings.DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": folder / "test.sqlite3"}}
settings.MEDIA_ROOT = folder / "media"
settings.STORAGES = {"default": {"BACKEND": "django.core.files.storage.FileSystemStorage"}}
settings.EXPORT_INLINE = False
django.setup()

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.core.management import call_command
from django.core.wsgi import get_wsgi_application
from wsgiref.simple_server import make_server, WSGIRequestHandler, WSGIServer
from threading import Thread

from docx import Document
from plans.models import AcademicYear, Export, Material, ScheduleActivity
from plans.report import identify

assert settings.DEBUG and not settings.EXPORT_INLINE

call_command("migrate", verbosity=0)
teacher = get_user_model().objects.create_user("demo", password="sample-only", first_name="Nguyễn An")
year = AcademicYear.objects.create(
    teacher=teacher, start=2026, first_monday=date(2026, 9, 7), school="Trường Tiểu học",
    targets={"1B": 2}, schedule=[[0, 0, 2, "1B"], [3, 0, 2, "1B"]],
)
Material.objects.create(year=year, grade=1, key="ppct", original="ppct.docx", source="ppct.docx",
                        curriculum={"14": [[27, 7, 2, 3, 5, 2], [28, 7, 3, 6, 8, 3]]})
unit = Document()
unit.add_paragraph("Grade: 1")
for n, cue in enumerate(["Point and say", "Listen and chant", "Let's talk"], 1):
    unit.add_paragraph("UNIT 7: School")
    unit.add_paragraph(f"Lesson {n}")
    unit.add_paragraph("I. OBJECTIVES")
    unit.add_paragraph(cue)
    for i in range(12):
        unit.add_paragraph(f"Step {i+1}: Practice with a partner.")
content = BytesIO()
unit.save(content)
assert identify("unit", content.getvalue(), 1)[0] == "unit-7"
Material.objects.create(year=year, grade=1, key="unit-7", original="Unit 7.docx",
                        source=ContentFile(content.getvalue(), name="Unit 7.docx"))
ScheduleActivity.objects.create(year=year, title="Tập kèn trống", kind="arts", session=1, first=1, last=2,
                                starts=date(2026, 12, 7), until=date(2026, 12, 7))


template = Document()
template.add_paragraph("UBND XÃ AN BÌNH")
template.add_paragraph("TRƯỜNG TIỂU HỌC AN BÌNH")
for label in ["KẾ HOẠCH DẠY HỌC TUẦN", "NĂM HỌC", "TỪ NGÀY"]:
    template.add_paragraph(label)
table = template.add_table(rows=1, cols=6)
table.cell(0, 0).text = "Ngày dạy"
for day in ("Thứ hai", "Thứ năm"):
    for cell, value in zip(table.add_row().cells, [day, "Sáng", "2"]):
        cell.text = value
template.add_paragraph("GRADE 1")
template.add_table(rows=3, cols=2).cell(1, 0).text = "Duyệt của Tổ trưởng"
sample = BytesIO()
template.save(sample)
Material.objects.create(year=year, grade=None, key="template", original="template.docx",
                        source=ContentFile(sample.getvalue(), name="template.docx"))


def check_file(path, appendix):
    with ZipFile(path) as archive:
        assert archive.testzip() is None
    doc = Document(path)
    job = Export.objects.latest("id")
    assert path.read_bytes() == job.result.read()
    if job.snapshot["mode"] == "template":
        assert doc.paragraphs[0].text == "UBND XÃ AN BÌNH"
        assert doc.paragraphs[1].text == "TRƯỜNG TIỂU HỌC AN BÌNH"
        assert len(doc.tables[0].rows) == 3
        assert "PHONG HIỆP" not in doc._element.body.xml
        return {"template": "header and rows preserved"}
    header, timetable = doc.tables[:2]
    assert header.cell(0, 0).text == "UBND XÃ PHONG HIỆP"
    assert header.cell(1, 0).text == "TRƯỜNG TIỂU HỌC PHONG HIỆP"
    assert len(timetable.rows) == 36
    for index, row in enumerate(timetable.rows[1:]):
        day, period = divmod(index, 7)
        values = [cell.text for cell in row.cells]
        assert values[0] == ["Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu"][day]
        assert values[1:3] == (["Sáng", str(period+1)] if period < 4 else ["Chiều", str(period-3)])
        if day in (0, 3) and period == 1:
            assert values[3:5] == ["1B", "UNIT 7"]
        else:
            assert values[3:] == ["", "", ""]
    footer = doc.sections[0].footer.paragraphs[0]
    assert footer.text == "Báo giảng khối 1 tuần 14\t"
    assert footer._p.xpath('./w:pPr/w:tabs/w:tab[@w:val="right" and @w:pos="9720"]')
    assert footer._p.xpath('./w:fldSimple[@w:instr="PAGE"]')
    body = doc._element.body
    sign = doc.tables[-1]
    assert body[-2] is sign._tbl and sign.cell(3, 1).text == "Nguyễn An"
    assert sign.cell(0, 1).text == "Ngày …… tháng …… năm ……"
    assert len(body.xpath('.//w:t[text()="Duyệt của Tổ trưởng"]')) == 1
    assert all(row._tr.xpath("./w:trPr/w:cantSplit") for row in sign.rows)
    assert all(c.paragraphs[0].paragraph_format.keep_with_next for row in sign.rows[:-1] for c in row.cells)
    pages = [[]]
    for block in doc.iter_inner_content():
        if hasattr(block, "paragraph_format"):
            if block.paragraph_format.page_break_before:
                pages.append([])
            pages[-1].append(block.text)
        else:
            pages[-1].extend(cell.text for row in block.rows for cell in row.cells)
    assert "Lesson 2 – Activity 3 - 5" in pages[0] and "Lesson 3 – Activity 6 - 8" in pages[0]
    assert "Lesson 2 – Period 2" in pages[1] and "Lesson 3 – Period 3" in pages[2]
    assert len(pages) == (4 if appendix else 3)
    assert any("Tập kèn trống" in text for text in pages[-1]) == appendix
    assert "Giáo viên giảng dạy" in pages[-1] and "Giáo viên giảng dạy" not in pages[0]
    return {"sections": len(pages), "signature": "last", "appendix": appendix}



class BrowserTestServer(WSGIServer):
    # Four parallel browser contexts each open several connections for JS chunks.
    request_queue_size = 64


class Quiet(WSGIRequestHandler):
    def log_message(self, *args):
        pass


application = get_wsgi_application()


def serve(environ, start_response):
    path = environ["PATH_INFO"]
    if path.startswith("/api/"):
        return application(environ, start_response)
    static = folder / "dist"
    file = (static / (path.lstrip("/") if path.startswith("/assets/") or path == "/favicon.svg" else "index.html")).resolve()
    if not file.is_relative_to(static) or not file.is_file():
        start_response("404 Not Found", [])
        return [b""]
    start_response("200 OK", [("Content-Type", {".html":"text/html", ".js":"text/javascript", ".css":"text/css", ".woff2":"font/woff2", ".svg":"image/svg+xml"}.get(file.suffix,"application/octet-stream"))])
    return [file.read_bytes()]


session = {}
if "--ui" in sys.argv:
    from check_ui_data import seed_tasks
    session = seed_tasks(year)
    from plans.operator_auth import provision, totp
    get_user_model().objects.create_user("security-test", password="sample-only")
    for username in ("operator", "supervisor"):
        member = get_user_model().objects.create_user(
            username, password="sample-only", is_staff=True, is_superuser=username == "supervisor")
        if username == "supervisor":
            provision(member)

with make_server("127.0.0.1", 0, serve, server_class=BrowserTestServer, handler_class=Quiet) as server:
    Thread(target=server.serve_forever, daemon=True).start()
    print(json.dumps({**session, "origin": f"http://127.0.0.1:{server.server_port}"}), flush=True)
    try:
        for line in sys.stdin:
            data = json.loads(line)
            if "--ui" in sys.argv and "invite" in data:
                from io import StringIO
                output = StringIO()
                call_command("invite", uses=1, stdout=output)
                result = {"invite": output.getvalue().strip()}
            elif "--ui" in sys.argv and "activate" in data:
                from hashlib import sha256
                from django.utils import timezone
                from datetime import timedelta
                from plans.models import AdminActivation
                import secrets
                token = secrets.token_urlsafe(32)
                pending = get_user_model().objects.create_superuser("admin", password=None, is_active=False)
                AdminActivation.objects.create(user=pending, digest=sha256(token.encode()).hexdigest(),
                                               expires=timezone.now()+timedelta(minutes=5))
                result = {"activation": token}
            elif "--ui" in sys.argv and "otp" in data:
                import time
                key = get_user_model().objects.get(username=data["otp"]).operatorkey
                result = {"otp": totp(key, max(key.last_step + 1, int(time.time()) // 30))}
            elif "check" in data:
                result = check_file(folder / Path(data["check"]).name, data["appendix"])
            elif "legacy" in data:
                job = Export.objects.latest("id")
                job.snapshot["layout"] = "signature-last-v1"
                job.save(update_fields=["snapshot"])
                result = {"legacy": job.id}
            else:
                job = Export.objects.get(pk=data["created"])
                result = {"ready": bool(job.result), "error": job.error}
            print(json.dumps(result), flush=True)
    finally:
        server.shutdown()
