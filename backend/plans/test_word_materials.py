from io import BytesIO
from zipfile import ZipFile

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import TestCase, override_settings
from docx import Document

from .models import Material
from .report import identify


def save(doc):
    stream = BytesIO()
    doc.save(stream)
    return stream.getvalue()


def timetable():
    doc = Document()
    doc.add_paragraph("PHÂN PHỐI CHƯƠNG TRÌNH KHỐI 4")
    table = doc.add_table(rows=4, cols=4)
    table.cell(0, 0).merge(table.cell(3, 0)).text = "Tuần 1"
    table.cell(0, 2).merge(table.cell(3, 2)).text = "UNIT 1"
    for i, row in enumerate(table.rows):
        row.cells[1].text = str(i + 1)
        activities = "4 - 6" if i % 2 else "1 - 3"
        row.cells[3].text = f"Lesson {i // 2 + 1} – Activity {activities}"
    return save(doc)


def lesson_plan(grade=4, count=6):
    doc = Document()
    doc.add_paragraph(f"Grade: {grade}")
    for n in range(1, count + 1):
        doc.add_paragraph("UNIT 1: My school")
        lesson = n if grade <= 2 else (n + 1) // 2
        doc.add_paragraph(f"Lesson {lesson} – Period {n}")
        table = doc.add_table(rows=2, cols=2)
        table.cell(0, 0).merge(table.cell(0, 1)).text = "I. OBJECTIVES"
        table.cell(1, 0).text = "Practice"
        table.cell(1, 1).text = f"Example {n}"
        paragraph = doc.add_paragraph("Instruction ")
        paragraph.add_run(str(n)).bold = True
    return save(doc)


@override_settings(STORAGES={"default": {"BACKEND": "django.core.files.storage.InMemoryStorage"}})
class WordMaterialsTest(TestCase):
    base = "/api/years/2026/"

    def setUp(self):
        self.client.force_login(get_user_model().objects.create_user("teacher"))

    def upload(self, kind, content, name="Input.DOCX"):
        return self.client.post(self.base + "materials/", {
            "kind": kind, "grade": 4, "file": SimpleUploadedFile(name, content)
        })

    def test_grade_three_without_attendance_and_grade_four_with_it(self):
        doc = Document(BytesIO(lesson_plan()))
        doc.paragraphs[0].text = "School: "
        for table in doc.tables:
            table.cell(1, 0).text = "Language"
            table.cell(1, 1).text = "By the end of the lesson"
        self.assertEqual(identify("unit", save(doc), 3)[0], "unit-1")
        with self.assertRaises(ValueError):
            identify("unit", save(doc), 4)
        doc.paragraphs[0].text = "School: Attendance:"
        for table in doc.tables:
            table.cell(1, 0).text = "By the end of the lesson"
        self.assertEqual(identify("unit", save(doc), 4)[0], "unit-1")

    def test_missing_unit_number_requires_consistent_complete_periods(self):
        doc = Document(BytesIO(lesson_plan(5)))
        doc.paragraphs[4].text = "UNIT "
        self.assertEqual(identify("unit", save(doc), 5)[0], "unit-1")
        doc.paragraphs[7].text = "UNIT 2: Another"
        with self.assertRaises(ValueError):
            identify("unit", save(doc), 5)

    def test_starter_rechecks_topics_when_ppct_changes(self):
        from .test_review_materials import starter_file

        def upload(kind, name, data):
            return self.client.post(self.base + "materials/", {
                "kind": kind, "grade": 5, "file": SimpleUploadedFile(name, data),
            })

        starter = starter_file()
        self.assertEqual(upload("unit", "Starter.docx", starter).json()["key"], "starter")
        ppct = Document()
        ppct.add_paragraph("Khối 5")
        table = ppct.add_table(rows=4, cols=4)
        for i, title in enumerate(["Làm quen với sách", "A. Back to school",
                                   "B. Last summer", "C. Classroom instructions"]):
            row = table.rows[i].cells
            row[0].text = "" if i else "Tuần 1"
            row[1].text = str(i + 1)
            row[2].text = "STARTER" if i else ""
            row[3].text = title
        self.assertEqual(upload("ppct", "PPCT.docx", save(ppct)).status_code, 200)
        config = self.client.get(self.base).json()
        self.assertIn("Starter", config["curriculumWarnings"]["5"])
        self.assertNotIn("starter", config["filesByGrade"]["5"])
        self.assertEqual(upload("unit", "Starter.docx", starter).status_code, 400)
        matching = starter_file(("Back to school", "Last summer", "Classroom instructions"))
        self.assertEqual(upload("unit", "TA5_Starter.docx", matching).status_code, 200)
        self.assertIn("starter", self.client.get(self.base).json()["filesByGrade"]["5"])

    def test_special_file_cannot_replace_a_unit(self):
        self.assertEqual(self.upload("unit", lesson_plan(), "Starter.docx").status_code, 400)
        self.assertFalse(Material.objects.exists())

    def test_curriculum_units_before_scheduling(self):
        self.assertEqual(self.upload("ppct", timetable()).status_code, 200)
        data = self.client.get(self.base).json()
        self.assertEqual(data["curriculumUnits"], {"4": {"1": [1]}})
        self.assertIsNone(data["year"])
        self.assertEqual(self.client.get("/api/years/2027/").json().get("curriculumUnits"), None)
        self.assertEqual(self.upload("unit", lesson_plan()).status_code, 200)
        data = self.client.get(self.base).json()
        self.assertIn("unit-1", data["filesByGrade"]["4"])
        self.assertEqual(data["curriculumUnits"]["4"]["1"], [1])

    def test_upload_preview_and_export_selected_periods(self):
        schedule = '[[0,0,1,"4A"],[1,0,2,"4A"],[2,0,3,"4A"],[3,0,4,"4A"]]'
        response = self.client.post(self.base, dict(schedule=schedule, school="School", name="Teacher"))
        self.assertEqual(response.status_code, 200, response.content)
        for kind, key, blob in (("ppct", "ppct", timetable()), ("unit", "unit-1", lesson_plan())):
            response = self.upload(kind, blob)
            self.assertEqual(response.status_code, 200, response.content)
            self.assertEqual(response.json()["key"], key)
            self.assertTrue(Material.objects.get(key=key).source.name.endswith(".docx"))
        week = self.base + "weeks/1/"
        self.assertEqual(self.client.get(week).json()["missing"], [])
        response = self.client.post(week, dict(monday="2026-09-07", schedule=schedule))
        self.assertEqual([row[5] for row in response.json()["lessons"]], [1, 2, 3, 4])
        result = self.client.post(week + "exports/", dict(mode="default"))
        self.assertEqual(result.status_code, 202, result.content)
        call_command("process_exports", "--once")
        download = self.client.get(result.json()["url"])
        report = Document(BytesIO(b"".join(download.streaming_content)))
        examples = [t.cell(1, 1).text for t in report.tables if t.cell(0, 0).text == "I. OBJECTIVES"]
        self.assertEqual(examples, ["Example 1", "Example 2", "Example 3", "Example 4"])
        instructions = [p for p in report.paragraphs if p.text.startswith("Instruction")]
        self.assertEqual(len(instructions), 4)
        self.assertTrue(all(p.runs[-1].bold and not p.runs[0].bold for p in instructions))
        self.assert_last_signature(report)

    def assert_last_signature(self, doc):
        sign = doc.tables[-1]
        self.assertIs(doc._element.body[-2], sign._tbl)
        self.assertEqual(sign.cell(0, 1).text, "Ngày …… tháng …… năm ……")
        self.assertEqual(sign.cell(1, 0).text, "Duyệt của Tổ trưởng")
        self.assertEqual(sign.cell(1, 1).text, "Giáo viên giảng dạy")
        self.assertEqual(len(doc._element.body.xpath('.//w:t[text()="Giáo viên giảng dạy"]')), 1)
        for i, row in enumerate(sign.rows):
            self.assertTrue(row._tr.xpath("./w:trPr/w:cantSplit"))
            for cell in row.cells:
                self.assertEqual(cell.paragraphs[0].paragraph_format.keep_with_next, i < 3)

    def test_default_signature_follows_activity_appendix(self):
        from datetime import date
        from types import SimpleNamespace
        from .report import render

        year = SimpleNamespace(start=2026, school="Trường Tiểu học", name="Nguyễn An")
        draft = dict(week=1, monday=date(2026,9,7), schedule=[[0,0,1,"4A"]],
                     lessons=[[1,1,1,1,3,1]], activities=["Tập kèn trống"])
        report = Document(render(year, draft, {1: lesson_plan()}))
        self.assert_last_signature(report)
        self.assertEqual(report.tables[-1].cell(3, 1).text, year.name)
        self.assertEqual(report.paragraphs[-2].text, "Tập kèn trống")
        self.assertIn("Từ ngày 07/09/2026 – 11/09/2026", [p.text for p in report.paragraphs])

    def test_invalid_uploads_leave_stored_material_unchanged(self):
        valid = lesson_plan()
        self.assertEqual(self.upload("unit", valid).status_code, 200)
        original = Material.objects.get().source.name
        macro = BytesIO(valid)
        with ZipFile(macro, "a") as archive:
            archive.writestr("word/vbaProject.bin", b"example")
        for blob, name in (
            (valid, "renamed.pdf"), (valid, "old.doc"), (b"broken", "bad.docx"),
            (lesson_plan(5), "grade5.docx"), (lesson_plan(count=3), "incomplete.docx"),
            (macro.getvalue(), "macro.docx"),
        ):
            with self.subTest(name=name):
                self.assertEqual(self.upload("unit", blob, name).status_code, 400)
                self.assertEqual(Material.objects.get().source.name, original)

    def test_early_grade_docx(self):
        doc = Document()
        doc.add_paragraph("Khối 2")
        table = doc.add_table(rows=0, cols=3)
        for values in (("", "Unit 1", "School"), ("1", "Lesson 1", "1. Sing\n2. Read"),
                       ("2", "Lesson 2", "3. Talk\n4. Listen\n5. Write")):
            for cell, value in zip(table.add_row().cells, values):
                cell.text = value
        self.assertEqual(identify("ppct", save(doc), 2)[1]["1"][1], [2, 1, 2, 3, 5, 2])
        self.assertEqual(identify("unit", lesson_plan(2, 3), 2)[0], "unit-1")
