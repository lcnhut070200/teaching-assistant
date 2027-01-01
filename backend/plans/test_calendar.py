"""Calendar choices must not change subsequent PPCT numbers or other grades."""

import json
from io import BytesIO

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.test import TestCase, override_settings
from docx import Document

from .management.commands.process_exports import process_one
from .models import AcademicYear, Export, Material


RESERVE = [0, 0, 0, 0, 0, 0, "Tiết dự phòng"]


def school_template():
    doc = Document()
    for label in ["KẾ HOẠCH DẠY HỌC TUẦN", "NĂM HỌC", "TỪ NGÀY"]:
        doc.add_paragraph(label)
    table = doc.add_table(rows=1, cols=6)
    table.cell(0, 0).text = "Ngày dạy"
    for day in ["Thứ hai", "Thứ ba"]:
        for number in ["1", "2"]:
            for cell, value in zip(table.add_row().cells, [day, "Sáng", number]):
                cell.text = value
    doc.add_paragraph("GRADE 1")
    sign = doc.add_table(rows=3, cols=2)
    sign.cell(1, 0).text = "Duyệt của Tổ trưởng"
    sign.cell(2, 1).text = "Previous teacher"
    stream = BytesIO()
    doc.save(stream)
    return stream.getvalue()


@override_settings(
    STORAGES={"default": {"BACKEND": "django.core.files.storage.InMemoryStorage"}}
)
class CalendarTest(TestCase):
    base = "/api/years/2026/"
    overview = base + "weeks/14/overview/"
    exports = base + "weeks/14/exports/?grade=1"

    def setUp(self):
        self.client.force_login(get_user_model().objects.create_user("calendar"))
        self.first = [[0, 0, 1, "1A"], [1, 0, 1, "1B"]]
        self.second = [[0, 0, 2, "1A"], [1, 0, 2, "1B"]]
        self.fourth = [[2, 0, n, "4A"] for n in range(1, 5)]
        schedule = json.dumps(self.first + self.second + self.fourth)
        self.setup = dict(
            school="School",
            name="Teacher",
            targets=json.dumps({"1A": 2, "1B": 2, "4A": 4}),
            schedule=schedule,
        )
        self.week = dict(schedule=schedule, monday="2026-12-07")
        self.assertEqual(self.client.post(self.base, self.setup).status_code, 200)
        self.year = AcademicYear.objects.get()
        self.ppct = Material.objects.create(
            year=self.year,
            grade=1,
            key="ppct",
            source="one.pdf",
            curriculum={
                str(w): [[2 * w - 1, 7, 1, 1, 2, 1], [2 * w, 8, 2, 3, 5, 2]]
                for w in range(1, 35)
            },
        )
        Material.objects.create(
            year=self.year,
            grade=4,
            key="ppct",
            source="four.pdf",
            curriculum={
                "14": [
                    [53, 8, 2, 4, 6, 4],
                    [54, 8, 3, 1, 3, 5],
                    [55, 0, 0, 0, 0, 0, "Kiểm tra Học kì 1"],
                    [56, 0, 0, 0, 0, 0, "Chữa bài"],
                ]
            },
        )

    def save(self, holidays):
        data = self.week | {"holidays": json.dumps(holidays)}
        result = self.client.post(self.overview, data)
        self.assertEqual(result.status_code, 200, result.content)
        return result.json()["plans"]

    def plans(self, week=14):
        return self.client.get(self.base + f"weeks/{week}/overview/").json()["plans"]

    def test_holiday_only_removes_material_requirement_if_all_classes_miss_it(self):
        before = self.plans()
        following = self.plans(15)
        partial = self.save(self.first[:1] + self.fourth[-1:])
        self.assertEqual(partial["1"]["missing"], [7, 8])
        self.assertEqual(partial["4"]["missing"], [8])
        self.assertEqual(partial["1"]["holidays"], self.first[:1])
        self.assertEqual(partial["4"]["holidays"], self.fourth[-1:])
        self.assertEqual(self.plans(), partial)
        all_first = self.save(self.first)
        self.assertEqual(all_first["1"]["missing"], [8])
        self.assertEqual(all_first["1"]["lessons"], before["1"]["lessons"])
        self.assertFalse(all_first["4"].get("holidays"))
        self.assertEqual(self.plans(15), following)
        self.assertEqual(self.save([])["1"]["missing"], [7, 8])

    def test_invalid_holidays_preserve_previous_calendar(self):
        before = self.save(self.first)
        for bad in [
            {},
            None,
            [True],
            [[0, 0, 1]],
            [[0, 0, 1, "1B"]],
            [[False, 0, 1, "1A"]],
            [self.first[0], self.first[0]],
        ]:
            with self.subTest(holidays=bad):
                data = self.week | {"holidays": json.dumps(bad)}
                self.assertEqual(self.client.post(self.overview, data).status_code, 400)
                self.assertEqual(self.plans(), before)

    def test_reserve_choices_and_saved_week(self):
        self.assertEqual(self.plans(35)["1"]["lessons"], [RESERVE, RESERVE])
        data = self.setup | {"reserves": '{"1":[27,70]}'}
        response = self.client.post(self.base, data)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(self.client.get(self.base).json()["reserves"]["1"], [27, 70])
        plans = self.save([])
        self.assertEqual(plans["1"]["lessons"], [RESERVE, [27, 7, 1, 1, 2, 1]])
        self.assertEqual(plans["1"]["missing"], [7])
        self.assertEqual([r[0] for r in self.plans(15)["1"]["lessons"]], [28, 29])
        self.assertEqual([r[0] for r in self.plans(35)["1"]["lessons"]], [68, 0])
        response = self.client.post(
            self.base, self.setup | {"reserves": '{"1":[69,70]}'}
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.plans()["1"]["lessons"], plans["1"]["lessons"])
        self.assertEqual(self.plans()["1"]["annual"]["lessons"][0][0], 27)
        applied = self.client.post(
            self.overview, self.week | {"annualGrades": "[1]"}
        ).json()["plans"]["1"]
        self.assertNotIn("annual", applied)
        self.assertEqual(applied["lessons"][0][0], 27)
        self.assertEqual([r[0] for r in self.plans(15)["1"]["lessons"]], [29, 30])

    def test_invalid_reserves(self):
        for bad in [
            [],
            {"1": [0, 7]},
            {"1": [7, 71]},
            {"1": [7, 7]},
            {"1": [7]},
            {"1": [True, 2]},
            {"4": [1, 2]},
        ]:
            with self.subTest(reserves=bad):
                data = self.setup | {"reserves": json.dumps(bad)}
                self.assertEqual(self.client.post(self.base, data).status_code, 400)

    def test_missing_fun_time_then_upload_and_export_only_remaining_period(self):
        from django.core.files.uploadedfile import SimpleUploadedFile
        from .test_review_materials import pack_file, special

        self.ppct.curriculum["14"] = [special(27, "Fun time 1 · Read"), special(28, "Fun time 1 · Write")]
        self.ppct.save()
        self.assertEqual(self.save(self.first)["1"]["missingPacks"], ["fun-1"])
        missing = self.client.post(self.exports, {"mode": "default"})
        self.assertEqual(missing.status_code, 400)
        self.assertIn("Fun time 1", missing.json()["error"])
        reply = self.client.post(self.base + "materials/", {
            "kind": "unit", "grade": 1,
            "file": SimpleUploadedFile("Test.docx", pack_file(["FUN TIME 1"] * 2)),
        })
        self.assertEqual(reply.json()["key"], "fun-1")
        self.assertEqual(self.plans()["1"]["missingPacks"], [])
        job = self.client.post(self.exports, {"mode": "default"})
        self.assertEqual(job.status_code, 202)
        self.assertTrue(process_one())
        response = self.client.get(job.json()["url"])
        doc = Document(BytesIO(b"".join(response.streaming_content)))
        text = [p.text for p in doc.paragraphs]
        self.assertEqual(text.count("Period 2"), 1)
        self.assertIn("Content 2", text)
        self.assertNotIn("Content 1", text)
        self.assertTrue(any(p.startswith("Tiết 28 theo PPCT") for p in text))

    def test_word_with_holiday_and_review_in_both_modes(self):
        self.ppct.curriculum["14"][1] = [28, 0, 0, 0, 0, 0, "Review 1 · Self-check"]
        self.ppct.save()
        material = Material(year=self.year, grade=None, key="template")
        material.source.save("school.docx", ContentFile(school_template()))
        self.assertEqual(self.save(self.first)["1"]["missing"], [])
        for mode in ["default", "template"]:
            with self.subTest(mode=mode):
                result = self.client.post(self.exports, {"mode": mode})
                self.assertEqual(result.status_code, 202, result.content)
                self.assertTrue(process_one())
                response = self.client.get(result.json()["url"])
                self.assertTrue(response.streaming, getattr(response, "content", None))
                doc = Document(BytesIO(b"".join(response.streaming_content)))
                table = doc.tables[int(mode == "default")]
                if mode == "template":
                    self.assertEqual(doc.tables[-1].rows[-1].cells[-1].text, "Teacher")
                labels = [" ".join(c.text for c in r.cells[4:]) for r in table.rows[1:]]
                if mode == "default":
                    self.assertEqual(len(labels), 35)
                    labels = [label for label in labels if label.strip()]
                self.assertEqual(len(labels), 4)
                for label in labels[::2]:
                    self.assertIn("Nghỉ", label)
                for label in labels[1::2]:
                    self.assertIn("Self-check", label)
                self.assertNotIn("UNIT 0", " ".join(labels))
                self.assertFalse(
                    any(p.text.startswith("Lesson ") for p in doc.paragraphs)
                )
                self.assertTrue(
                    any(
                        "Duyệt của Tổ trưởng" in c.text
                        for row in doc.tables[-1].rows
                        for c in row.cells
                    )
                )

    def test_partial_holiday_keeps_page_for_remaining_class_only(self):
        path = settings.BASE_DIR.parent / "data/hoclieu/grade-1/Unit 7.pdf"
        if not path.exists():
            self.skipTest("Local Unit 7 PDF unavailable")
        material = Material(year=self.year, grade=1, key="unit-7")
        material.source.save("unit.pdf", ContentFile(path.read_bytes()))
        template = Material(year=self.year, grade=None, key="template")
        template.source.save("school.docx", ContentFile(school_template()))
        self.ppct.curriculum["14"][1] = [28, 0, 0, 0, 0, 0, "Review 1 · Self-check"]
        self.ppct.save()
        self.save(self.first[:1])
        for mode in ["default", "template"]:
            with self.subTest(mode=mode):
                result = self.client.post(self.exports, {"mode": mode})
                self.assertEqual(result.status_code, 202, result.content)
                self.assertTrue(process_one())
                response = self.client.get(result.json()["url"])
                self.assertTrue(response.streaming, getattr(response, "content", None))
                doc = Document(BytesIO(b"".join(response.streaming_content)))
                titles = [
                    p.text
                    for p in doc.paragraphs
                    if p.text.startswith("Tiết 27 theo PPCT")
                ]
                self.assertEqual(len(titles), 1)
                self.assertNotIn("1A", titles[0])
                self.assertIn("1B", titles[0])

    def test_old_default_layout_only_appears_in_history(self):
        for unit in [7, 8]:
            Material.objects.create(year=self.year, grade=1, key=f"unit-{unit}", source=f"{unit}.pdf")
        self.save([])
        job = Export.objects.get(pk=self.client.post(self.exports, {"mode": "default"}).json()["id"])
        job.snapshot.pop("layout")
        job.result.save("old.docx", ContentFile(b"old"))
        item = self.client.get(self.exports).json()["items"][0]
        self.assertTrue(item["ready"])
        self.assertFalse(item["current"])

    def test_old_snapshot_remains_current_until_holiday_change(self):
        for unit in [7, 8]:
            Material.objects.create(
                year=self.year, grade=1, key=f"unit-{unit}", source=f"{unit}.pdf"
            )
        self.save([])
        result = self.client.post(self.exports, {"mode": "default"})
        self.assertEqual(result.status_code, 202, result.content)
        job = Export.objects.get(pk=result.json()["id"])
        for field in ("holidays", "reserves"):
            job.snapshot["data"].pop(field, None)
        job.save(update_fields=["snapshot"])
        self.assertTrue(self.client.get(self.exports).json()["items"][0]["current"])
        self.save(self.first[:1])
        self.assertFalse(self.client.get(self.exports).json()["items"][0]["current"])
