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
        self.place(action="save", revision=4, confirmReplace=1, **fixture(title="Mới"))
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

    def upload(self, rows=None, lines=None, size=None):
        from zipfile import ZipFile

        doc = Document()
        if rows:
            table = doc.add_table(rows=0, cols=len(rows[0]))
            for row in rows:
                for cell, value in zip(table.add_row().cells, row):
                    cell.text = value
        for text in lines or []:
            doc.add_paragraph(text)
        stream = BytesIO()
        doc.save(stream)
        if size:
            # A valid, uncompressed attachment changes only the archive size.
            with ZipFile(stream, "a") as archive:
                path = "payload.bin"
                archive.writestr(
                    path, bytes(size - len(stream.getvalue()) - 76 - 2 * len(path))
                )
            self.assertEqual(len(stream.getvalue()), size)
        return SimpleUploadedFile("data.docx", stream.getvalue())

    def send(self, status=200, **fields):
        r = self.client.post(self.path, dict(action="save", allowPartial=1) | fields)
        self.assertEqual(r.status_code, status, r.content[:300])
        return r.json()

    def test_shared_plans_separate_curricula_then_multiple_periods(self):
        def plans():
            return self.upload(
                lines=[
                    "GIAO AN – Lop 1, 2",
                    "TUAN: 19",
                    "Ten bai: Lá cây",
                    "Tìm hiểu lá cây",
                    "Giáo án - Khối 1",
                    "Tuần thứ 19",
                    "Tên bài học – Hoa",
                    "Thu thập hoa",
                ]
            )

        pk = self.send(name="Tự nhiên", plans=plans())["id"]
        sub = self.year.supplements.get(pk=pk)
        self.place(400, id=pk, last=19)
        self.assertFalse(sub.lessons.exclude(theme="").exists())

        def pp():
            return self.upload(
                rows=[
                    ["Bảng phân phối", ""],
                    [" TEN BAI DAY ", " TUẦN HỌC "],
                    ["Cây", "Tuần 19"],
                    ["Hoa", ""],
                ]
            )

        self.send(400, id=pk, revision=1, ppct=pp())
        preview = self.send(
            id=pk, revision=1, action="preview", ppct=pp(), ppctGrades="1"
        )
        self.assertEqual(
            [(x["title"], x["sequence"], x["replace"]) for x in preview["lessons"]],
            [("Lá cây", 1, []), ("Hoa", 2, [])],
        )
        self.assertFalse(sub.lessons.exclude(theme="").exists())
        self.send(id=pk, revision=1, ppct=pp(), ppctGrades="1")
        self.assertEqual(sub.lessons.get(grade=2).theme, "")
        self.place(400, id=pk, revision=2, last=19, code="2A")
        self.place(id=pk, revision=2, last=19)
        self.place(400, id=pk, revision=3, last=19, sequence=2)
        self.place(id=pk, revision=3, last=19, sequence=2, period=2)
        self.place(id=pk, revision=4, last=19, code="1B", sequence=2, period=3)
        response = self.client.post(
            self.week + "exports/?grade=1", dict(mode="default")
        )
        self.assertEqual(response.status_code, 202)
        job = Export.objects.get()
        self.assertFalse(job.error)
        text = Document(job.result)._element.body.xml
        for content in ["Tìm hiểu lá cây", "Thu thập hoa"]:
            self.assertEqual(text.count(content), 1)
        self.place(id=pk, revision=5, last=19, sequence=2, week=21, replace=1)
        self.place(id=pk, revision=6, last=19, sequence=2, action="remove")
        self.assertEqual(
            list(
                SupplementPeriod.objects.order_by("pk").values_list(
                    "lesson__sequence", "roster__class_code"
                )
            ),
            [(1, "1A"), (2, "1B")],
        )

    def test_scope_manual_and_confirmed_replacement(self):
        def pp():
            return self.upload(
                rows=[
                    ["Phân tổ", "Chương", "Lịch trình", "Số tiết"],
                    ["1–3", "Mới", "19", "2"],
                ]
            )

        changes = dict(
            id=self.subject,
            ppctGrades="1, 3",
            weekColumn=3,
            themeColumn=2,
            gradeColumn=1,
        )
        self.place()
        old = self.year.supplements.get().lessons.get(week=19, grade=1)
        preview = self.send(action="preview", revision=2, **changes, ppct=pp())
        self.assertEqual(
            [x["replace"] for x in preview["lessons"]], [["PPCT"], [], [], []]
        )
        self.send(400, revision=2, **changes, ppct=pp())
        self.send(409, revision=1, confirmReplace=1, **changes, ppct=pp())
        self.send(revision=2, confirmReplace=1, **changes, ppct=pp())
        previous = old.body
        old.refresh_from_db()
        self.assertEqual(
            (old.theme, old.body, old.periods.count()), ("Mới", previous, 1)
        )
        self.assertEqual(old.subject.lessons.get(week=19, grade=2).theme, "Gia đình")
        self.assertEqual(old.subject.lessons.count(), 7)
        opts = dict(
            id=self.subject,
            revision=3,
            planWeek=19,
            planSequence=2,
            single=1,
            title="Đọc sách",
        )
        self.send(400, **opts, plans=self.upload(lines=["Hoạt động"]))
        self.send(
            **opts, planGrades="1", plans=self.upload(rows=[["Hướng dẫn", "Thực hành"]])
        )
        self.assertEqual(
            old.subject.lessons.get(week=19, grade=1, sequence=2).title, "Đọc sách"
        )
        self.assertFalse(old.subject.lessons.get(week=19, grade=3, sequence=2).title)

    def test_shared_curriculum_multiple_plan_files_and_week_ranges(self):
        table = [
            ["Tuần", "Khối lớp", "Nội dung"],
            ["7", "1,3", "Bài chung"],
            ["8", "2", "Bài riêng"],
        ]
        self.send(400, allowPartial=0, ppct=self.upload(rows=table))
        pk = self.send(name="Kĩ năng", allowPartial=0, ppct=self.upload(rows=table))[
            "id"
        ]

        def lesson(g, w):
            return self.upload(
                lines=[f"Tuần {w} – Khối {g}", f"Chủ đề: Khối {g}", "Thực hành"]
            )

        self.send(400, id=pk, revision=1, plans=[lesson(1, 7), lesson(1, 7)])
        self.send(id=pk, revision=1, plans=[lesson(1, 7), lesson(3, 7), lesson(2, 8)])
        self.assertEqual(
            self.year.supplements.get(pk=pk).lessons.exclude(body="").count(), 3
        )
        self.send(400, action="preview", ppct=self.upload(rows=table), ppctGrades="5")
        self.send(400, action="preview", plans=lesson(6, 7), planGrades="1")

    def test_individual_material_size_limit(self):
        size = 25 * 1024**2
        for field, kwargs in (
            ("ppct", dict(rows=[["Week", "Grade", "Title"], ["7", "1", "Nhạc"]])),
            ("plans", dict(lines=["Week 7 - Grade 1", "Title: Nhạc", "Hoạt động"])),
        ):
            self.send(action="preview", **{field: self.upload(size=size, **kwargs)})
            self.assertIn(
                "25 MB",
                self.send(
                    400,
                    action="preview",
                    **{field: self.upload(size=size + 1, **kwargs)},
                )["error"],
            )
        self.assertIn(
            "30 MB",
            self.send(
                400,
                action="preview",
                ppct=self.upload(size=size),
                plans=self.upload(size=6 * 1024**2),
            )["error"],
        )

    def test_explicit_order_reversed_lessons_and_shared_heading(self):
        def plan():
            return self.upload(
                lines=[
                    "Giáo án - Khối 2",
                    "Môn học: Kĩ năng",
                    "Tuần 5",
                    "Thứ tự trong tuần: 2",
                    "Tên bài: Sau",
                    "Thảo luận",
                    "Tuần 5",
                    "Bài trong tuần: 1",
                    "Tên bài: Trước",
                    "Giới thiệu",
                    "Tuần 6",
                    "Thứ tự trong tuần: 1",
                    "Tên bài: Cuối",
                    "Tổng kết",
                ]
            )

        rows = [
            ["Tuần", "Tên bài", "Thứ tự trong tuần"],
            ["5", "Một", "1"],
            ["5", "Hai", "2"],
            ["6", "Ba", "1"],
        ]
        data = self.send(
            action="preview", ppct=self.upload(rows=rows), ppctGrades="2", plans=plan()
        )
        self.assertEqual(
            [(r["title"], r["theme"], r["grade"]) for r in data["lessons"]],
            [("Trước", "Một", 2), ("Sau", "Hai", 2), ("Cuối", "Ba", 2)],
        )
        self.send(
            400,
            action="preview",
            plans=self.upload(
                lines=["Giáo án - Khối 2", "Tuần 5–6", "Tên bài: Học", "Nội dung"]
            ),
        )

    def test_fill_gaps_and_preserve_makeups_during_time_changes(self):
        self.place(last=19, week=21, period=3)
        self.place(revision=2, scope="missing")
        first, second = SupplementPeriod.objects.order_by("lesson__week")
        self.assertEqual(
            (first.week, first.period, second.week, second.period), (21, 3, 20, 1)
        )
        self.place(400, revision=3, scope="missing")
        self.place(400, revision=3, scope="missing", action="remove")
        self.place(revision=3, scope="scheduled", replace=1, period=4)
        self.assertEqual(
            list(
                SupplementPeriod.objects.order_by("lesson__week").values_list(
                    "week", "period"
                )
            ),
            [(21, 4), (20, 4)],
        )
        self.place(revision=4, action="remove", last=19, scope="scheduled")
        self.place(revision=5, scope="scheduled", replace=1, period=5)
        self.assertEqual(SupplementPeriod.objects.get().week, 20)
        self.place(400, revision=6, scope="scheduled", last=19, replace=1)
        self.place(400, revision=6, scope="other")
        self.place(400, revision=6, action="remove", last=19)

    def test_editor_conflicts_and_class_specific_holidays(self):
        self.year.schedule = [[0, 0, 1, "1B"]]
        self.year.save()
        self.year.calendar_events.create(
            kind="holiday",
            class_code="1A",
            title="Nghỉ riêng",
            starts=date(2027, 1, 13),
        )
        self.year.activities.create(
            starts=date(2027, 1, 12),
            until=date(2027, 1, 19),
            session=1,
            first=2,
            last=3,
            kind="arts",
            title="Sinh hoạt",
            notes="riêng tư",
        )
        payload = self.client.get(self.path).json()
        self.assertNotIn("riêng tư", str(payload))
        self.assertIn("1B", payload["blocked"]["19/0/0/1"])
        self.assertEqual(payload["blocked"]["20/1/1/3"], "Sinh hoạt")
        holiday = next(x for x in payload["closed"] if x["code"] == "1A")
        self.assertEqual(
            (holiday["start"], holiday["end"]), ("2027-01-13", "2027-01-13")
        )
        self.place(400, day=0)
        self.place(400, day=1, session=1, period=2)
        self.assertIn("Nghỉ riêng", self.place(400)["error"])
        self.assertFalse(SupplementPeriod.objects.exists())
        self.place(code="1B")

    def test_editor_rejects_ambiguous_weeks_before_save(self):
        self.year.weeklydraft_set.create(
            grade=1, week=19, monday=date(2027, 1, 18), schedule=[], targets={}
        )
        payload = self.client.get(self.path).json()
        self.assertEqual(
            {x.get("week") for x in payload["closed"] if x.get("week")}, {19, 20}
        )
        self.assertIn("tuần 19", self.place(400, last=19)["error"])
        self.assertFalse(SupplementPeriod.objects.exists())
