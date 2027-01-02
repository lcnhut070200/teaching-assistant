from datetime import date
from io import BytesIO

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from docx import Document

from .models import AcademicYear, Export, SupplementPeriod, Material


def fixture(pairs=((19, 1), (19, 2), (20, 1), (20, 2)), title="Sách"):
    ppct, doc = Document(), Document()
    table = ppct.add_table(rows=0, cols=4)
    for row in [
        ["Tuần", "Khối", "Chủ đề trọng tâm", "Ngày dạy (dự kiến)"],
        ["Tuần 19", "1–2", "Gia đình", "13/01"],
        ["20", "1-2", "Mùa xuân", "20/01"],
    ]:
        for cell, value in zip(table.add_row().cells, row):
            cell.text = value
    for w, g in pairs:
        doc.add_paragraph(f"KẾ HOẠCH BÀI DẠY – LỚP {g}")
        doc.add_paragraph(f"MÔN: ĐỌC THƯ VIỆN – TIẾT CÙNG ĐỌC (TUẦN {w})")
        doc.add_paragraph(f"Chủ đề: {title} {w}/{g}")
        doc.add_paragraph("III. TIẾN TRÌNH DẠY HỌC")
        doc.add_table(rows=2, cols=3).cell(0, 0).text = "Hoạt động"
        doc.add_page_break()

    def upload(src):
        stream = BytesIO()
        src.save(stream)
        return SimpleUploadedFile("test.docx", stream.getvalue())

    return dict(ppct=upload(ppct), plans=upload(doc))


@override_settings(
    EXPORT_INLINE=True,
    STORAGES={"default": {"BACKEND": "django.core.files.storage.InMemoryStorage"}},
)
class SupplementTest(TestCase):
    base = "/api/years/2026/"
    path = base + "supplements/"
    week = base + "weeks/19/"

    def setUp(self):
        self.teacher = get_user_model().objects.create_user("teacher")
        self.client.force_login(self.teacher)
        self.year = AcademicYear.objects.create(
            teacher=self.teacher,
            start=2026,
            first_monday=date(2026, 9, 7),
            schedule=[],
            targets={"1A": 0, "1B": 0, "2A": 0},
        )
        self.subject = self.client.post(
            self.path, dict(action="save", **fixture())
        ).json()["id"]

    def place(self, status=200, **kw):
        result = self.client.post(
            self.path,
            dict(
                action="place",
                id=self.subject,
                revision=1,
                first=19,
                last=20,
                code="1A",
                day=2,
                session=0,
                period=1,
            )
            | kw,
        )
        self.assertEqual(result.status_code, status, result.content[:180])
        return result.json()

    def test_preview_and_reject_incomplete_documents(self):
        preview = self.client.post(
            self.path, dict(action="preview", **fixture())
        ).json()
        self.assertEqual(len(preview["lessons"]), 4)
        self.assertNotIn("body", preview["lessons"][0])
        for pairs, label in [
            ([(19, 1)], "Thiếu"),
            ([(19, 1)] * 2, "Trùng"),
            ([(19, 3)], "không có"),
        ]:
            response = self.client.post(
                self.path, dict(action="save", **fixture(pairs))
            )
            self.assertEqual(response.status_code, 400)
            self.assertIn(label, response.json()["error"])
        self.assertEqual(self.year.supplements.count(), 1)

    def test_one_source_many_classes_and_saved_word(self):
        self.place()
        self.place(revision=2, code="1B", period=2)
        self.place(revision=3, code="2A", period=3)
        self.assertEqual(
            self.client.get(self.base).json()["supplementWeeks"],
            {"19": [1, 2], "20": [1, 2]},
        )
        self.assertEqual(
            self.client.get(self.base + "weeks/18/overview/").status_code, 404
        )
        plan = self.client.get(self.week + "overview/").json()["plans"]["1"]
        self.assertEqual(plan["schedule"], [])
        self.assertEqual(len(plan["extras"]), 2)
        self.assertNotIn("supplementBodies", plan)
        self.assertNotIn("noTeaching", plan)
        for grade in (1, 2):
            response = self.client.post(
                self.week + f"exports/?grade={grade}", {"mode": "default"}
            )
            self.assertEqual(response.status_code, 202, response.content)
        jobs = list(Export.objects.order_by("pk"))
        self.assertFalse(any(j.error for j in jobs))
        response = self.client.post(
            self.week + "archive/", {"ids": str([j.pk for j in jobs]), "format": "docx"}
        )
        self.assertEqual(response.status_code, 200)
        doc = Document(BytesIO(b"".join(response.streaming_content)))
        self.assertEqual(len(doc.tables), 5)
        text = doc._element.body.xml
        self.assertEqual(text.count("Chủ đề: Sách 19/1"), 1)
        self.assertEqual(text.count("Chủ đề: Sách 19/2"), 1)
        self.assertNotIn("Sách 20/", text)
        self.assertIn("1B", doc.tables[1]._tbl.xml)
        self.assertNotIn('w:type="page"', text)
        self.assertIn("Duyệt của Tổ trưởng", doc.tables[-1]._tbl.xml)
        self.place(action="save", revision=4, **fixture(title="Mới"))
        self.assertFalse(
            self.client.get(self.week + "exports/?grade=1").json()["items"][0][
                "current"
            ]
        )
        self.assertIn("Sách 19/1", Document(jobs[0].result)._element.body.xml)

    def test_holiday_repeat_move_remove_and_chat(self):
        self.place()
        self.place(400, revision=2, code="1B")
        self.place(409, revision=1, code="1B", period=2)
        self.assertEqual(SupplementPeriod.objects.count(), 2)
        holiday = dict(kind="holiday", title="Nghỉ", starts="2027-01-13")
        self.assertEqual(
            self.client.post(self.base + "calendar/", holiday).status_code, 400
        )
        self.place(revision=2, last=19, week=20, period=3, replace=1)
        self.assertEqual(
            self.client.post(self.base + "calendar/", holiday).status_code, 200
        )
        self.place(400, revision=3, last=19, replace=1)
        self.assertEqual(
            self.client.get(self.base + "schedule/?date=2027-01-13").json()["slots"], []
        )
        self.assertEqual(
            len(
                self.client.get(
                    self.base + "schedule/?date=2027-01-20&class=1A"
                ).json()["slots"]
            ),
            2,
        )
        self.assertFalse(
            self.client.get(self.base + "schedule/?date=2027-01-20&class=1B").json()[
                "slots"
            ]
        )
        answer = self.client.post(
            self.base + "chat/", dict(message="Báo giảng tuần 20 lớp 1A")
        ).json()
        self.assertIn("Sách 19/1", answer["message"])
        self.assertNotIn("Thiếu PPCT", answer["message"])
        self.place(action="remove", revision=3, first=20)
        self.assertEqual(SupplementPeriod.objects.get().lesson.week, 19)

    def test_no_cross_teacher_access(self):
        self.place()
        other = get_user_model().objects.create_user("other")
        AcademicYear.objects.create(
            teacher=other, start=2026, schedule=[], targets={"1A": 0}
        )
        self.client.force_login(other)
        self.place(409, revision=2, action="remove")
        self.assertFalse(self.client.get(self.path).json()["subjects"])
        self.assertEqual(SupplementPeriod.objects.count(), 2)

    def test_main_periods_and_activity_conflict(self):
        self.year.schedule = [[0, 0, 1, "1A"], [1, 0, 1, "1A"]]
        self.year.targets["1A"] = 2
        self.year.save()
        Material.objects.create(
            year=self.year,
            grade=1,
            key="ppct",
            curriculum={"19": [[37, 7, 1, 1, 3, 1], [38, 7, 1, 4, 6, 2]]},
        )
        self.place(400, day=0)
        self.place()
        plan = self.client.get(self.week + "overview/").json()["plans"]["1"]
        self.assertEqual([r[0] for r in plan["lessons"]], [37, 38])
        self.assertEqual(plan["missing"], [7])
        self.assertEqual(
            self.client.post(
                self.week + "exports/?grade=1", dict(mode="default")
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                self.base + "schedule/",
                dict(
                    action="create",
                    kind="club",
                    title="CLB",
                    starts="2027-01-13",
                    first=1,
                    last=1,
                    session=0,
                ),
            ).status_code,
            400,
        )
        self.assertFalse(self.year.activities.exists())
        self.assertEqual(
            self.client.post(
                self.week + "overview/",
                dict(monday="2027-01-11", schedule="[]", noTeachingGrades="[1]"),
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(
                self.week + "exports/?grade=1", dict(mode="default")
            ).status_code,
            202,
        )
        self.assertFalse(Export.objects.get().error)

    def test_multiple_subjects_and_class_archive(self):
        self.place()
        other = self.client.post(
            self.path, dict(action="save", name="STEM", **fixture(title="Khám phá"))
        ).json()["id"]
        self.place(400, id=other)
        self.place(id=other, period=2)
        self.place(400, revision=2, action="delete")
        self.assertEqual(
            len(
                self.client.get(self.week + "overview/").json()["plans"]["1"]["extras"]
            ),
            2,
        )
        path = self.base + "classes/"
        self.assertEqual(
            self.client.post(
                path, dict(action="edit", original="1A", name="2B", role="subject")
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                path, dict(action="remove", original="1A", confirmed="1A")
            ).status_code,
            200,
        )
        self.assertNotIn("supplementWeeks", self.client.get(self.base).json())
        self.assertEqual(
            self.client.post(
                path, dict(action="create", name="1A", role="subject", fresh="1A")
            ).status_code,
            200,
        )
        self.assertNotIn("supplementWeeks", self.client.get(self.base).json())

    def test_moving_week_and_reverse_conflicts(self):
        self.place()
        week = self.week + "overview/"
        self.assertEqual(
            self.client.post(
                week, dict(schedule="[]", monday="2027-01-18")
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                week, dict(schedule="[]", monday="2027-05-10")
            ).status_code,
            200,
        )
        response = self.client.get(self.base + "schedule/?date=2027-05-12")
        self.assertEqual(
            response.json()["slots"][0]["title"], "Đọc thư viện · Sách 19/1"
        )
        self.place(action="remove", revision=2)
        self.place(action="delete", revision=3)
        self.assertFalse(self.year.supplements.exists())
