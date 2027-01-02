"""Opt-in local acceptance test for the complete private Word library."""

import json
import re
from collections import Counter
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from docx import Document

from .models import Material
from .report import DAYS
from .test_review_materials import starter_file


@override_settings(STORAGES={"default": {"BACKEND": "django.core.files.storage.InMemoryStorage"}})
class SchoolMaterialsTest(TestCase):
    def assert_lesson_borders(self, document, start):
        for i, table in enumerate(document.tables[start:-1], start):
            self.assertTrue(table._tbl.xpath(
                "./w:tblPr/w:tblBorders/*[@w:val='single'] | .//w:tcBorders/*[@w:val='single']"
            ), f"Missing lesson borders on table {i}")

    def test_year(self):
        root = Path(settings.BASE_DIR).parent
        library = root / "data" / "PPCT-GiaoAn"
        if not library.is_dir():
            self.skipTest("Private DOCX fixtures unavailable")
        template = next((root / "samples").glob("Week 14 - Teaching Plan - *.docx"))
        reference = Document(template)
        schedule = []
        for row in reference.tables[0].rows[1:]:
            day, session, slot, code = [c.text.strip() for c in row.cells[:4]]
            if code:
                schedule.append([DAYS.index(day), int(session == "Chiều"), int(slot), code])
        base = "/api/years/2026/"
        self.client.force_login(get_user_model().objects.create_user("school"))
        response = self.client.post(base, dict(
            schedule=json.dumps(schedule), targets=json.dumps(Counter(row[3] for row in schedule)),
            firstMonday="2026-09-07", name="Giáo viên mẫu", school="Trường mẫu",
        ))
        self.assertEqual(response.status_code, 200, response.content)

        def upload(path, kind, grade):
            with path.open("rb") as stream:
                reply = self.client.post(base + "materials/", {"kind": kind, "grade": grade, "file": stream})
            self.assertEqual(reply.status_code, 200, (grade, path.name, reply.content))
            return reply.json()["key"]

        upload(template, "template", 1)
        for grade in range(1, 6):
            folder = next(library.glob(f"*Anh {grade} -*"))
            if grade in (3, 5):
                upload(next(folder.glob("*HO*.docx")), "ppct", grade)
                self.assertEqual(len(Material.objects.get(grade=grade, key="ppct").curriculum), 35)
            upload(next(library.glob(f"* {grade}.docx")), "ppct", grade)
            # The primary Grade 4 document repeats Lesson 2 at period 15.
            # Exercise it as supplied, then use the complete PL2 for the year.
            if grade == 4:
                primary = Material.objects.get(grade=grade, key="ppct").curriculum
                self.assertEqual(len(primary), 35)
                self.assertEqual(primary["4"][2][5], 3)
                upload(next(folder.glob("*HO*.docx")), "ppct", grade)
            for n in range(1, 17 if grade < 3 else 21):
                path = next(p for p in folder.glob("Unit*.docx") if int(re.search(r"\d+", p.name)[0]) == n)
                self.assertEqual(upload(path, "unit", grade), f"unit-{n}")
            for extra in folder.glob("*.docx"):
                if extra.name.startswith("Unit") or "HO" in extra.name:
                    continue
                with extra.open("rb") as stream:
                    reply = self.client.post(base+"materials/", {"kind":"unit","grade":grade,"file":stream})
                if extra.name.startswith("Starter"):
                    if grade == 5 and extra.read_bytes() == next(folder.glob("Unit 1.docx")).read_bytes():
                        self.assertEqual(reply.status_code, 400, extra.name)
                        self.assertIn("Unit 1", reply.json()["error"])
                        self.assertEqual(Material.objects.get(grade=5, key="unit-1").original, "Unit 1.docx")
                        pending = self.client.get(base + "weeks/1/overview/").json()["plans"]["5"]
                        self.assertEqual(pending["missingPacks"], ["starter"])
                        reply = self.client.post(base + "materials/", {
                            "kind": "unit", "grade": 5,
                            "file": SimpleUploadedFile("Starter-example.docx", starter_file()),
                        })
                    self.assertEqual(reply.status_code, 200, reply.content)
                    self.assertEqual(reply.json()["key"], "starter")
                else:
                    self.assertEqual(reply.status_code, 200, (extra.name, reply.content))
                    kind = "fun" if extra.name.startswith("Fun") else "review"
                    self.assertEqual(reply.json()["key"], f"{kind}-{re.search('[1-4]', extra.name)[0]}")
        config = self.client.get(base).json()
        self.assertEqual(len(config["materialWarnings"]["2"]), 1)
        self.assertEqual(len(config["materialWarnings"]["4"]), 1)
        self.assertIn("Review 3", config["curriculumWarnings"]["3"])
        self.assertEqual(config["curriculumPacks"]["2"]["4"], ["fun-1"])
        self.assertEqual(config["curriculumPacks"]["2"]["9"], ["review-1"])
        for g in ("3", "4", "5"):
            self.assertEqual(config["curriculumPacks"][g]["1"], ["starter"])
        print("8 PPCT + 92 Units + 28 Review/Fun time + 3 Starter (G5 fixture) OK", flush=True)
        covered = Counter()
        reviews = Counter()
        for week in range(1, 36):
            with self.subTest(week=week):
                url = base + f"weeks/{week}/"
                plans = self.client.get(url + "overview/").json()["plans"]
                self.assertEqual(len(plans), 5)
                for grade, plan in plans.items():
                    self.assertFalse(plan["missing"])
                    self.assertFalse(plan["missingPacks"])
                    self.assertEqual(len(plan["lessons"]), 2 if int(grade) < 3 else 4)
                    for row in plan["lessons"]:
                        if len(row) > 7:
                            reviews[grade, row[7]["key"], row[7]["period"]] += 1
                        if row[1]:
                            covered[grade, row[1], row[5]] += 1
                default = self.client.post(url + "archive/", dict(
                    format="weekly", mode="default", grades="[1,2,3,4,5]",
                ))
                self.assertEqual(default.status_code, 200)
                default_bytes = b"".join(default.streaming_content)
                with ZipFile(BytesIO(default_bytes)) as archive:
                    self.assertIsNone(archive.testzip())
                    self.assert_lesson_borders(Document(BytesIO(default_bytes)), 2)
                    xml = archive.read("word/document.xml").decode()
                    self.assertIn("Giáo viên giảng dạy", xml)
                    expected_packs = [r for p in plans.values() for r in p["lessons"] if len(r) > 7]
                    for row in expected_packs:
                        self.assertIn(f"Tiết {row[0]} theo PPCT", xml)
                    self.assertEqual(re.findall(r"<w:t>Period ([123])</w:t>", xml),
                                     [str(row[7]["period"]) for row in expected_packs])
                reply = self.client.post(url + "archive/", dict(
                    format="weekly", mode="template", grades="[1,2,3,4,5]",
                ))
                self.assertEqual(reply.status_code, 200, getattr(reply, "content", None))
                buf = BytesIO(b"".join(reply.streaming_content))
                with ZipFile(buf) as archive:
                    self.assertIsNone(archive.testzip())
                doc = Document(buf)
                self.assert_lesson_borders(doc, 1)
                self.assertEqual(len(doc.sections), 1)
                # A spacer after the timetable creates a blank page in Word.
                first = doc.tables[0]._tbl.getnext()
                if any(p.text.startswith("GRADE ") for p in doc.paragraphs):
                    self.assertTrue("".join(first.xpath(".//w:t/text()")).startswith("GRADE "))
                    self.assertFalse(first.xpath(".//w:br[@w:type='page']"))
                self.assertIn("Duyệt của Tổ trưởng", doc.tables[-1]._tbl.xml)
                self.assertEqual(sum(bool(r.cells[3].text.strip()) for r in doc.tables[0].rows[1:]), len(schedule))
                self.assertEqual(sum(p.text.strip().startswith("Lesson ") for p in doc.paragraphs),
                                 sum(bool(r[1]) for p in plans.values() for r in p["lessons"]))
                self.assertEqual([p.text for p in doc.paragraphs if p.text.startswith("Period ")],
                                 [f"Period {r[7]['period']}" for r in expected_packs])
                if week == 1:
                    titles = [p.text for p in doc.paragraphs if p.text.startswith("STARTER · ")]
                    self.assertEqual(titles, [r[6] for r in expected_packs])
                if week == 14:
                    def values(table):
                        return [[c.text.strip().replace(" –", "–") for c in r.cells] for r in table.rows]
                    actual = values(doc.tables[0])
                    expected = values(reference.tables[0])
                    # The teacher repeated period 53 for both grade 5 classes.
                    # Verify each independently against PPCT period 54.
                    for index, code in [(13, "5C2"), (14, "5C1")]:
                        self.assertEqual(expected[index][3], code)
                        self.assertEqual(actual[index][5], "Lesson 3– Activity 1 - 3")
                        expected[index][5] = actual[index][5]
                    self.assertEqual(actual, expected)
                    self.assertEqual(len(doc.tables), len(reference.tables))
                    for model, result in zip(reference.tables[1:-1], doc.tables[1:-1]):
                        def content(table):
                            return "".join("".join(table._tbl.xpath(".//w:t/text()")).split())
                        self.assertEqual(content(model), content(result))
                        self.assertEqual(model._tbl.xpath("w:tblGrid/w:gridCol/@w:w"),
                                         result._tbl.xpath("w:tblGrid/w:gridCol/@w:w"))
                    def prose(document):
                        return [" ".join(p.text.lower().split()) for p in document.paragraphs if p.text.strip()]
                    self.assertEqual(prose(doc), prose(reference))
                print(f"week {week}: {len(doc.tables)} tables", flush=True)
        self.assertEqual(sum(k == "starter" for _, k, _ in reviews), 9)
        self.assertEqual(sum(k != "starter" for _, k, _ in reviews), 76)
        self.assertEqual(set(reviews.values()), {1})
        self.assertEqual(len(covered), 456)
        self.assertEqual(set(covered.values()), {1})
