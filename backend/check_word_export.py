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
settings.LOCAL_ADMIN_HOST = "--split" in sys.argv
settings.ALLOWED_HOSTS = ["127.0.0.1", "admin.localhost"]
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
if "--school-template" not in sys.argv:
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
    if settings.LOCAL_ADMIN_HOST and path.rstrip("/") == "/admin":
        start_response("302 Found", [("Location", "http://admin.localhost:" + environ["SERVER_PORT"] + "/")])
        return [b""]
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
    from plans.models import AccountEvent
    # The admin reset scenario changes the password of the demo teacher.
    get_user_model().objects.create_user("parallel-teacher", password="sample-only")
    parallel = get_user_model().objects.create_user("parallel-admin", password="sample-only", is_staff=True)
    provision(parallel)
    AccountEvent.objects.create(actor=parallel.pk, action="Bật xác thực hai bước")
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
            elif "--ui" in sys.argv and "restoreUnits" in data:
                year.refresh_from_db()
                year.targets.pop("2A")
                year.save()
                year.material_set.filter(grade=2, key="ppct").delete()
                year.material_set.filter(grade=1, key__in=["unit-8", "unit-10"]).delete()
                year.material_set.filter(grade=1, key="ppct").update(curriculum=original_ppct)
                result = {"ok": True}
            elif "--ui" in sys.argv and "missingUnits" in data:
                original_ppct = year.material_set.get(grade=1, key="ppct").curriculum
                year.refresh_from_db()
                year.targets["2A"] = 0
                year.save()
                Material.objects.filter(year=year, grade=1, key="ppct").update(curriculum={
                    "14": [[27, 7, 2, 3, 5, 2], [28, 8, 1, 1, 2, 1]],
                    "15": [[29, 8, 2, 3, 5, 2], [30, 10, 1, 1, 2, 1]],
                    "17": [[33, 0, 0, 0, 0, 0, "Review 2 · Self-check · 1. Listen."],
                           [34, 0, 0, 0, 0, 0, "Review 2 · Self-check · 4. Read."]],
                })
                for number in (8, 10):
                    lesson = Document(BytesIO(content.getvalue()))
                    for paragraph in lesson.paragraphs:
                        if paragraph.text.startswith("UNIT 7:"):
                            paragraph.text = f"UNIT {number}: School"
                    lesson.save(folder / f"Unit {number}.docx")
                ppct = Document()
                ppct.add_paragraph("Khối 2")
                table = ppct.add_table(rows=0, cols=3)
                for values in (("", "Unit 1", "School"), ("1", "Lesson 1", "1. Sing\n2. Read"),
                               ("2", "Lesson 2", "3. Talk\n4. Listen\n5. Write")):
                    for cell, value in zip(table.add_row().cells, values):
                        cell.text = value
                ppct.save(folder / "PPCT.docx")
                result = {"ok": True}
            elif "--ui" in sys.argv and "rosterTemplate" in data:
                from openpyxl import Workbook, load_workbook
                book = load_workbook(folder / "template.xlsx")
                assert len(book.worksheets) == 1 and book.active["B2"].value == "Nguyễn Văn A"
                book.active.append(["HS92", "Bình mẫu", "Tổ 2", "Nam", "21/10/2017"])
                book.save(folder / "filled.xlsx")
                legacy = Workbook()
                legacy.active.append(["HỌ & TÊN", "NĂM SINH", "NỮ", "SĐT"])
                legacy.active.append(["An mẫu", "12/03.2017", "x", "ignored"])
                legacy.active.append(["Chi mẫu", date(2017, 4, 2)])
                legacy.save(folder / "marker.xlsx")
                result = {"ok": True}
            elif "--ui" in sys.argv and "combined" in data:
                settings.EXPORT_INLINE = True
                year.refresh_from_db()
                year.schedule += [[1, 0, 2, "2A"], [2, 0, 2, "2A"]]
                year.targets["2A"] = 2
                year.save()
                Material.objects.create(year=year, grade=2, key="ppct", original="ppct2.docx",
                    source="ppct2.docx", curriculum={"14": [[27, 7, 2, 3, 5, 2], [28, 7, 3, 6, 8, 3]]})
                grade2 = Document()
                grade2.add_paragraph("Grade: 2")
                for n in range(1, 4):
                    grade2.add_paragraph(f"UNIT 7: Sample\nLesson {n} - Period {n}")
                    grade2.add_paragraph("I. OBJECTIVES")
                    grade2.add_paragraph(f"Grade two content {n}")
                content = BytesIO()
                grade2.save(content)
                Material.objects.create(year=year, grade=2, key="unit-7", original="Unit 7.docx",
                    source=ContentFile(content.getvalue(), name="Grade2.docx"))
                result = {"ok": True}
            elif "--ui" in sys.argv and "merged" in data:
                path = folder / Path(data["merged"]).name
                with ZipFile(path) as archive:
                    assert archive.testzip() is None
                doc = Document(path)
                text = " ".join(doc._element.body.xpath(".//w:t/text()"))
                assert all(label in text for label in ("1B", "2A", "Listen and chant", "Grade two content 2"))
                assert text.count("Duyệt của Tổ trưởng") == 1
                assert text.count("Ngày dạy") == 1
                assert "KHỐI " not in text.split("Ngày dạy")[0]
                assert text.index("GRADE 1") < text.index("GRADE 2") < text.index("Duyệt của Tổ trưởng")
                table = next(t for t in doc.tables if t.cell(0, 0).text.strip() == "Ngày dạy")
                assert {"1B", "2A"} <= {row.cells[3].text.strip() for row in table.rows[1:]}
                result = {"sections": len(doc.sections)}
            elif "referenceSchedule" in data or "week14" in data:
                from plans.report import DAYS
                template = Document(next((root / "samples").glob("Week 14 - Teaching Plan - *.docx")))
                def timetable(d):
                    return [[cell.text.strip().replace(" –", "–") for cell in row.cells] for row in d.tables[0].rows]
                reference = timetable(template)
                if "referenceSchedule" in data:
                    result = {"schedule": [[DAYS.index(d), int(s == "Chiều"), int(n), code]
                                            for d, s, n, code, *_ in reference[1:] if code]}
                else:
                    output = Document(folder / "school.docx")
                    assert output.tables[0]._tbl.getnext().xpath(".//w:t/text()") == ["GRADE 1"]
                    actual = timetable(output)
                    assert [r[:5] for r in actual] == [r[:5] for r in reference]
                    assert [(r[3], r[5]) for r, s in zip(actual, reference) if r[5] != s[5]] == [
                        ("5C2", "Lesson 3– Activity 1 - 3"), ("5C1", "Lesson 3– Activity 1 - 3")
                    ]
                    assert len(output.sections) == 1
                    assert "Duyệt của Tổ trưởng" in output.tables[-1]._tbl.xml
                    result = {"week": 14, "rows": len(reference), "tables": len(output.tables)}
            elif "starter" in data:
                output = Document(folder / "starter.docx")
                titles = [p.text for p in output.paragraphs if p.text.startswith("STARTER · ")]
                assert titles == [
                    "STARTER · A. Numbers", "STARTER · B. The Alphabet", "STARTER · C. Fun Time",
                    "STARTER · A. Hello again!", "STARTER · B. Classroom activities",
                    "STARTER · C. Outdoor activities",
                ], titles
                assert [p.text for p in output.paragraphs if p.text.startswith("Period ")] == [
                    "Period 1", "Period 2", "Period 3"
                ] * 2
                assert len(output.tables) >= 14
                assert not year.material_set.filter(grade=5, key__in=("starter", "unit-1")).exists()
                result = {"periods": len(titles)}
            elif "mixedWeek" in data:
                week = data["mixedWeek"]
                assert week in (9, 10)
                output = Document(folder / f"report-{week}.docx")
                grades = {}
                for p in output.paragraphs:
                    if p.text.startswith("GRADE "):
                        current = p.text
                        grades[current] = []
                    if p.text.startswith(("REVIEW ", "FUN TIME ", "Period ")):
                        grades[current].append(p.text)
                for g in (1, 2):
                    assert grades[f"GRADE {g}"] == (["REVIEW 1", "Period 3"] if week == 9 else [])
                for g in (3, 4, 5):
                    expected = (["REVIEW 1", "Period 1", "REVIEW 1", "Period 2"] if week == 9
                                else ["FUN TIME 1" if g == 3 else "REVIEW 1", "Period 3"])
                    assert grades[f"GRADE {g}"] == expected, grades
                assert sum(bool(r.cells[3].text.strip()) for r in output.tables[0].rows[1:]) == 24
                result = {"grades": len(grades)}
            elif "reviewWeek" in data:
                week = data["reviewWeek"]
                assert week in (4, 8)
                output = Document(folder / f"report-{week}.docx")
                if week == 4:
                    activity, = [t for t in output.tables if "Activity 1. Find and circle. Then say."
                                 in "".join(t._tbl.xpath(".//w:t/text()"))]
                    borders = activity._tbl.xpath("./w:tblPr/w:tblBorders/*[@w:val='single']")
                    assert len(borders) == 6
                    assert activity._tbl.xpath("./w:tr[1]/w:trPr/w:tblHeader")
                    assert activity._tbl.getprevious().xpath("./w:pPr/w:keepNext")
                    assert activity.cell(1, 0).grid_span == 3
                title = "Fun time 1" if week == 4 else "Review 1"
                table = output.tables[int(week == 8)]
                slots = [r.cells for r in table.rows[1:] if r.cells[3].text.strip()]
                assert len(slots) == 4
                assert all(c[4].text == title and c[5].text.startswith("Period ") for c in slots)
                assert sum(p.text == title.upper() for p in output.paragraphs) == 4
                periods = [p.text for p in output.paragraphs if p.text.startswith("Period ")]
                assert periods == ["Period 1", "Period 2"] * 2
                assert table._tbl.getnext().xpath(".//w:t/text()") == ["GRADE 1"]
                result = {"periods": len(periods)}
            elif "school" in data:
                path = folder / "school.docx"
                with ZipFile(path) as archive:
                    assert archive.testzip() is None
                doc = Document(path)
                table = doc.tables[0]
                assert sum(bool(row.cells[3].text.strip()) for row in table.rows[1:]) == 16
                for row in table.rows[1:]:
                    for cell in row.cells[3:]:
                        for run in cell.paragraphs[0].runs:
                            if run.text.strip():
                                assert run.font.name == "Calibri" and run.font.size.pt == 11
                paragraphs = [p.text.strip() for p in doc.paragraphs]
                assert [s for s in paragraphs if s.startswith("GRADE ")] == [f"GRADE {g}" for g in range(1, 6)]
                assert paragraphs[paragraphs.index("Lesson 1") + 1] == ""
                assert any("choosing the words that contain that sound." in s for s in paragraphs)
                assert "- Divide the class into four groups and give each group five cards." in paragraphs
                assert "Duyệt của Tổ trưởng" in doc.tables[-1]._tbl.xml
                result = {"grades": 5, "slots": 16, "template": "Week 14", "week": 15}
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
