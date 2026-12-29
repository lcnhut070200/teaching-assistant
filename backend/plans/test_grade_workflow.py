"""Local integration checks against the teacher's PDFs, never committed as fixtures."""

import csv
import json
from collections import Counter
from io import BytesIO

from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from docx import Document

from .management.commands.process_exports import process_one
from .report import DAYS


@override_settings(
    STORAGES={"default": {"BACKEND": "django.core.files.storage.InMemoryStorage"}}
)
class GradeWorkflowTest(TestCase):
    base = "/api/years/2026/"

    def upload(self, path, kind, grade=None):
        with path.open("rb") as stream:
            data = {"kind": kind, "file": stream}
            if grade:
                data["grade"] = grade
            response = self.client.post(self.base + "materials/", data)
            self.assertEqual(
                response.status_code, 200, (path.name, grade, response.content)
            )

    def test_two_weeks_five_grades_one_school_template(self):
        root = settings.BASE_DIR.parent
        sources = root / "data/hoclieu"
        template = next(
            (
                p
                for p in (root / "samples").glob("Week 14 - Teaching Plan - *.docx")
                if "Grade" not in p.name
            ),
            None,
        )
        if not template or not (sources / "week-14.csv").exists():
            self.skipTest("Private local teaching materials unavailable")
        self.client.force_login(get_user_model().objects.create_user("grades"))
        with (sources / "week-14.csv").open(encoding="utf-8-sig") as stream:
            reference = list(csv.DictReader(stream))
        rows = [
            [
                DAYS.index(r["weekday"]),
                int(r["session"] == "Chiều"),
                int(r["timetable_period"]),
                r["class"],
            ]
            for r in reference
        ]
        response = self.client.post(
            self.base,
            dict(
                name="Teacher",
                school="School",
                schedule=json.dumps(rows),
                targets=json.dumps(Counter(row[3] for row in rows)),
            ),
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.upload(template, "template")
        for grade in [4, 1, 2, 3, 5]:
            folder = sources / f"grade-{grade}"
            self.upload(folder / "PPCT.pdf", "ppct", grade)
            for unit in [7, 8] if grade <= 2 else [8, 9]:
                self.upload(folder / f"Unit {unit}.pdf", "unit", grade)
            schedule = sorted(row for row in rows if row[3].startswith(str(grade)))
            for week in [14, 15]:
                with self.subTest(grade=grade, week=week):
                    path = self.base + f"weeks/{week}/"
                    query = f"?grade={grade}"
                    info = self.client.get(path + query).json()
                    self.assertEqual(sorted(info["schedule"]), schedule)
                    self.assertFalse(info["saved"])
                    self.assertEqual(info["missing"], [])
                    lessons = info["lessons"]
                    count = 2 if grade <= 2 else 4
                    self.assertEqual(
                        [x[0] for x in lessons],
                        list(range((week - 1) * count + 1, week * count + 1)),
                    )
                    if week == 14:
                        for r in reference:
                            if int(r["grade"]) == grade:
                                self.assertEqual(
                                    lessons[int(r["english_period_in_week"]) - 1][1:5],
                                    [
                                        int(r["ppct_" + key])
                                        for key in (
                                            "unit",
                                            "lesson",
                                            "activity_start",
                                            "activity_end",
                                        )
                                    ],
                                )
                    saved = self.client.post(
                        path + query,
                        dict(
                            monday="2026-12-07" if week == 14 else "2026-12-14",
                            schedule=json.dumps(schedule),
                            notes=str(grade),
                        ),
                    )
                    self.assertEqual(saved.status_code, 200, saved.content)
                    for mode in ["default", "template"]:
                        with self.subTest(mode=mode):
                            output = self.client.post(
                                path + "exports/" + query, {"mode": mode}
                            )
                            self.assertEqual(output.status_code, 202, output.content)
                            self.assertTrue(process_one())
                            result = self.client.get(output.json()["url"])
                            self.assertTrue(
                                result.streaming, getattr(result, "content", None)
                            )
                            doc = Document(BytesIO(b"".join(result.streaming_content)))
                            self.assertIn(f"KHỐI {grade}", doc.core_properties.title)
                            table = doc.tables[int(mode == "default")]
                            actual = [
                                [c.text.strip() for c in r.cells[:4]]
                                for r in table.rows[1:]
                                if r.cells[3].text.strip()
                            ]
                            self.assertEqual(
                                actual,
                                [
                                    [DAYS[d], ("Sáng", "Chiều")[s], str(p), cls]
                                    for d, s, p, cls in schedule
                                ],
                            )
        for grade in range(1, 6):
            path = self.base + "weeks/14/"
            self.assertEqual(
                self.client.get(path + f"?grade={grade}").json()["notes"], str(grade)
            )
            items = self.client.get(path + f"exports/?grade={grade}").json()["items"]
            self.assertEqual(len(items), 2)
            self.assertTrue(all(item["current"] for item in items))
