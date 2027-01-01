import json
from datetime import date
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase

from .models import AcademicYear, CalendarEvent


class AssistantTests(TestCase):
    path = "/api/years/2026/chat/"

    def setUp(self):
        self.teacher = get_user_model().objects.create_user("teacher")
        self.client.force_login(self.teacher)
        self.year = AcademicYear.objects.create(
            teacher=self.teacher,
            start=2026,
            first_monday=date(2026, 9, 7),
            targets={"4A": 1, "5B": 1},
            schedule=[[0, 0, 1, "4A"], [1, 0, 1, "5B"]],
        )

    def ask(self, text, **data):
        return self.client.post(
            self.path, {"week": 8, "message": text, **data}
        ).json()

    def test_archive_only_owner_and_no_replayed_actions(self):
        path = self.path + "archive/"
        turn = dict(
            question="Tạo báo giảng",
            answer=dict(
                week=8,
                message="Mẫu",
                tool="report",
                links=[{"url": "private"}],
                fixes=[{"page": "fake"}],
            ),
        )
        saved = self.client.post(
            path, {"action": "save", "title": "Mẫu", "turns": json.dumps([turn])}
        ).json()
        pk = saved["items"][0]["id"]
        for raw in ("[]", "null", "[1]", '[{ "answer": {} }]'):
            self.assertEqual(
                self.client.post(
                    path, {"action": "save", "title": "x", "turns": raw}
                ).status_code,
                400,
            )
        self.assertEqual(self.client.get(path).json(), saved)
        restored = self.client.post(path, {"action": "open", "id": pk}).json()["turns"][
            0
        ]
        self.assertNotIn("links", restored["answer"])
        self.assertNotIn("fixes", restored["answer"])
        self.assertEqual(
            self.client.post(
                path, {"action": "rename", "id": pk, "title": "Đổi"}
            ).json()["items"][0]["title"],
            "Đổi",
        )
        other = get_user_model().objects.create_user("second")
        AcademicYear.objects.create(teacher=other, start=2026, schedule=[])
        self.client.force_login(other)
        self.assertEqual(self.client.get(path).json()["items"], [])
        for action in ("open", "delete", "rename"):
            self.assertEqual(
                self.client.post(
                    path, {"action": action, "id": pk, "title": "bad"}
                ).status_code,
                400,
            )
        self.client.force_login(self.teacher)
        self.assertEqual(
            self.client.post(path, {"action": "delete", "id": pk}).json()["items"], []
        )

    @patch("django.utils.timezone.localdate", return_value=date(2026, 9, 7))
    def test_upcoming_and_calendar_draft(self, _):
        for day, confirmed in ((8, True), (10, False), (14, True)):
            self.year.calendar_events.create(
                title=f"Test {day}",
                kind="exam",
                starts=date(2026, 9, day),
                confirmed=confirmed,
            )
        items = self.client.get(self.path + "upcoming/").json()["items"]
        self.assertEqual(len(items), 2)
        self.assertIn("khối 4, 5", items[0])
        self.assertIn("Test 8", items[1])
        data = self.ask("Nhắc tôi họp lớp 4A ngày mai")
        self.assertEqual(data["draft"]["starts"], "2026-09-08")
        self.assertEqual(data["draft"]["code"], "4A")
        self.assertEqual(CalendarEvent.objects.count(), 3)

    @patch("django.utils.timezone.localdate", return_value=date(2026, 9, 7))
    def test_morning_and_afternoon(self, _):
        self.year.schedule.append([1, 1, 3, "4A"])
        self.year.save()
        for time, code in (("Sáng", "5B"), ("Chiều", "4A")):
            data = self.ask(f"Lịch {time} mai")
            self.assertEqual(data["week"], 1)
            self.assertEqual([s["classCode"] for s in data["summary"]["slots"]], [code])

    def test_deadline_in_teacher_year(self):
        from datetime import timedelta

        from django.utils import timezone

        from .models import Assessment, PracticeSet, StudentRoster

        roster = StudentRoster.objects.create(year=self.year, class_code="4A")
        for model in (Assessment, PracticeSet):
            for delta, status in [
                (1, "published"),
                (2, "draft"),
                (8, "published"),
                (-1, "published"),
            ]:
                model.objects.create(
                    roster=roster,
                    title=f"Test {delta}",
                    status=status,
                    due_at=timezone.now() + timedelta(days=delta),
                )
        lines = self.client.get(self.path + "upcoming/").json()["items"]
        self.assertEqual(sum("Test 1" in line for line in lines), 2)
        self.assertFalse(
            any(
                "Test 2" in line or "Test 8" in line or "Test -1" in line
                for line in lines
            )
        )

    def test_managed_classes_include_unscheduled_and_ignore_selected_week(
        self
    ):
        self.year.targets.update({"4C10": 0, "4C2": 0})
        self.year.first_monday = None
        self.year.save()
        other = get_user_model().objects.create_user("other")
        for teacher, start in [(other, 2026), (self.teacher, 2025)]:
            AcademicYear.objects.create(
                teacher=teacher, start=start, targets={"3Z": 1}, schedule=[]
            )
        for message in (
            "tôi đang quản lý mấy lớp học",
            "Toi co bao nhieu lop?",
            "Liệt kê các lớp tôi phụ trách",
        ):
            data = self.ask(message, week=23)
            self.assertEqual(data["tool"], "classes")
            self.assertIn("4 lớp trong năm học 2026–2027", data["message"])
            self.assertTrue(data["message"].endswith("4A, 4C2, 4C10, 5B"))
            self.assertNotIn("summary", data)
            self.assertFalse(data["fixes"])
        data = self.ask("Còn khối 4 thì sao?", previousTool="classes")
        self.assertIn("3 lớp khối 4", data["message"])
        self.assertNotIn("5B", data["message"])
        self.year.targets = {}
        self.year.save()
        self.assertEqual(
            self.ask("Tôi quản lý mấy lớp?")["fixes"][0]["page"], "settings"
        )

    def test_scheduled_classes_count_once(self):
        self.year.schedule.append([1, 1, 1, "4A"])
        self.year.targets.update({"4A": 2, "4C": 0})
        self.year.save()
        data = self.ask("Tuần 2 tôi dạy bao nhiêu lớp?")
        self.assertIn("2 lớp có tiết dạy", data["message"])
        self.assertTrue(data["message"].endswith("4A, 5B"))
        self.assertFalse(data["fixes"])
        self.assertEqual(self.ask("Lịch tuần 2 lớp 4A")["tool"], "week")


class LookupTests(TestCase):
    def setUp(self):
        from .models import Assessment, QuestionDraft, StudentRoster

        self.teacher = get_user_model().objects.create_user("owner")
        other = get_user_model().objects.create_user("peer")
        self.client.force_login(self.teacher)
        for teacher, start, title in (
            (other, 2026, "Private"),
            (self.teacher, 2025, "Previous"),
            (self.teacher, 2026, "Nguyễn Minh Anh"),
        ):
            year = AcademicYear.objects.create(
                teacher=teacher, start=start, first_monday=date(2026, 9, 7),
                targets={"4A": 1, "5B": 0}, schedule=[[0, 0, 1, "4A"]],
            )
            roster = StudentRoster.objects.create(year=year, class_code="4A")
            self.student = roster.students.create(student_code="HS01", display_name=title)
            self.exam = Assessment.objects.create(roster=roster, title=title, status="published")
        self.year = year
        roster.students.create(student_code="HS02", display_name="Inactive", active=False)
        self.draft = QuestionDraft.objects.create(
            teacher=self.teacher, mode="assessment", title="Bản mẫu"
        )
        QuestionDraft.objects.create(teacher=other, mode="assessment", title="Private")

    def ask(self, text, **params):
        res = self.client.post("/api/years/2026/chat/", dict(message=text, week=23, **params))
        self.assertEqual(res.status_code, 200, text)
        data = res.json()
        for forbidden in ("Inactive", "Private", "Previous"):
            self.assertNotIn(forbidden, str(data))
        self.assertTrue(data["details"], text)
        for item in data["details"]:
            self.assertIn("?year=2026", item["url"])
        return data

    def test_students(self):
        for q in ("danh sách học sinh lớp 4A", "tìm học sinh HS01", "Học sinh Nguyễn Minh Anh thuộc lớp nào?", "em Minh Anh học lớp nào?"):
            with self.subTest(q=q):
                data = self.ask(q, previousTool="week")
                self.assertEqual(data["tool"], "students")
                self.assertIn("Nguyễn Minh Anh", data["details"][0]["label"])
                self.assertEqual(data["details"][0]["url"], f"/students?year=2026&class=4A&section=roster#student-{self.student.pk}")
        student = self.client.get("/api/years/2026/students/?class=4A").json()["students"][0]
        self.assertEqual(student["id"], self.student.pk)
        self.assertIn("Không tìm thấy", self.ask("Học sinh Private")["message"])
        self.assertIn("1 học sinh", self.ask("Sĩ số lớp 4A")["message"])
        count = self.ask("Tôi có bao nhiêu học sinh?")
        self.assertIn("1 học sinh", count["message"])
        self.assertIn("5B", count["message"])
        self.assertEqual(count["fixes"][0]["code"], "5B")
        self.assertIn("Chưa có", self.ask("Còn lớp 5B?", previousTool="students")["message"])

    def test_exam_library(self):
        data = self.ask("Các bài thi của tôi")
        self.assertEqual(data["tool"], "exams")
        urls = [l["url"] for l in data["details"]]
        self.assertIn(f"/assessments/{self.exam.pk}?year=2026&class=4A", urls)
        self.assertIn(f"/assessments/{self.draft.pk}?year=2026", urls)
        self.assertIn("1 đề thi", self.ask("Đề thi đang mở lớp 4A")["message"])
        self.assertNotIn("Bản mẫu", str(self.ask("Đề thi lớp 4A")))
        self.assertIn("Bản mẫu", str(self.ask("Đề thi nháp")))
        self.assertIn("1 đề thi", self.ask("Tìm đề thi Bản mẫu")["message"])
        self.assertIn("Không tìm thấy", self.ask('Đề thi "Private"')["message"])
        self.assertEqual(self.ask("Bài thi lớp 5B")["fixes"][0]["page"], "assessments")

    @patch("django.utils.timezone.localdate", return_value=date(2026, 9, 7))
    def test_calendar_and_topic_switch(self, _):
        for text in ("TKB hôm nay", "thời khóa biểu hôm nay", "thoi khoat bieu tuan nay"):
            data = self.ask(text, previousTool="exams")
            self.assertEqual(data["tool"], "week")
            self.assertEqual(data["week"], 1)
            self.assertEqual(data["summary"]["last"], "2026-09-07" if "hôm nay" in text else "2026-09-13")
            self.assertIn("/week?year=2026&week=1&grade=4", str(data["details"]))
            self.assertFalse(data["fixes"])
        for text in ("Thời tiết hôm nay?", "Đây là gì?", "Xin chào", "Bạn làm được gì?"):
            self.assertNotIn("summary", self.ask(text, previousTool="week"))

    def test_class_links_and_scope(self):
        self.assertIn("/students?year=2026&class=4A", str(self.ask("Tôi quản lý mấy lớp?")))
        self.assertIn("/students?year=2026&class=5B", str(self.ask("Thông tin lớp 5B")))
        for text in ("Học sinh lớp 4Z", "Bài thi lớp 4Z", "Đề thi 4A 5B"):
            self.assertEqual(self.ask(text)["details"][0]["url"], "/settings?year=2026")
        self.client.logout()
        self.assertEqual(self.client.post("/api/years/2026/chat/", {"message": "Đề thi"}).status_code, 401)

    @patch("django.utils.timezone.localdate", return_value=date(2026, 9, 7))
    def test_exam_date_and_time_zone(self, _):
        from datetime import datetime, timezone

        self.exam.due_at = datetime(2026, 9, 6, 18, tzinfo=timezone.utc)
        self.exam.save()
        for q in ("Bài thi hôm nay", "Đề thi tuần này lớp 4A", "Lịch tuần 1"):
            result = self.ask(q)
            self.assertIn("07/09", result["message"])
            self.assertIn("01:00", result["message"])
            self.assertIn(f"/assessments/{self.exam.pk}?year=2026&class=4A", str(result["details"]))
        self.assertIn("Không tìm thấy", self.ask("Đề thi ngày mai")["message"])

    def test_links_after_restore(self):
        data = self.ask("Học sinh Nguyễn Minh Anh")
        expected = data["details"].copy()
        for url in ("https://other.invalid", "//other.invalid", "/classes?year=2025", "/api/exports/1/"):
            data["details"].append({"url":url, "label":"Bad"})
        path = "/api/years/2026/chat/archive/"
        turns = [{"question":"Học sinh Nguyễn Minh Anh", "answer":data}]
        saved = self.client.post(path, dict(action="save", title="Tra cứu", turns=json.dumps(turns)))
        opened = self.client.post(path, dict(action="open", id=saved.json()["items"][0]["id"]))
        self.assertEqual(opened.json()["turns"][0]["answer"]["details"], expected)

    def test_read_only_lookup_and_duplicates(self):
        from .models import Homeroom, StudentRoster

        roster = StudentRoster.objects.create(year=self.year, class_code="5B")
        Homeroom.objects.create(teacher=self.teacher, roster=roster)
        roster.students.create(student_code="HS01", display_name="Nguyễn Minh Anh")
        self.assertIn("2 học sinh", self.ask("Tìm học sinh Minh")["message"])
        self.assertIn("2 học sinh", self.ask("Tìm học sinh HS01")["message"])
        self.assertIn("1 học sinh", self.ask("Tìm học sinh Minh lớp 4A")["message"])
        self.assertEqual(self.ask("Tôi chủ nhiệm lớp nào?")["details"][0]["url"], "/homeroom?year=2026&class=5B")
        self.ask("Xóa học sinh lớp 5B")
        self.assertEqual(roster.students.filter(active=True).count(), 1)

    def test_synthetic_chat_files(self):
        from django.core.files.uploadedfile import SimpleUploadedFile
        from django.test import override_settings
        from .test_word_materials import timetable, lesson_plan
        from .report import pdf

        with pdf.open() as doc:
            for n in range(1, 7):
                doc.new_page().insert_text((72, 72), f"UNIT 9. Sample\nLesson {(n+1)//2} - Period {n}\nI. OBJECTIVES")
            source = doc.tobytes()
        for key, file, content in (("ppct", "ppct.docx", timetable()), ("unit-1", "unit.docx", lesson_plan()), ("unit-9", "unit.pdf", source)):
            res = self.client.post("/api/years/2026/chat/inspect/", dict(grade=4, file=SimpleUploadedFile(file,content)))
            self.assertEqual(res.json()["key"], key)
        self.assertFalse(self.year.material_set.exists())
        with override_settings(STORAGES={"default":{"BACKEND":"django.core.files.storage.InMemoryStorage"}}):
            res = self.client.post("/api/years/2026/materials/", dict(kind="unit", grade=4, file=SimpleUploadedFile("unit.pdf",source)))
            self.assertEqual(res.status_code,200)
            for q in ('Tìm "objectives" Unit 9 khối 4', "Ôn tập Unit 9 khối 4"):
                data = self.ask(q)
                self.assertIn("Trang", data["message"])
                self.assertEqual(data["details"][0]["url"], "/files?year=2026&grade=4")

    @patch("django.utils.timezone.localdate", return_value=date(2026, 9, 7))
    def test_exam_calendar_is_not_a_weekly_timetable(self, _):
        for kind, title in (("exam", "Giữa kỳ"), ("meeting", "Họp tổ")):
            self.year.calendar_events.create(kind=kind, title=title, starts=date(2026, 9, 7))
        data = self.ask("Lịch thi tuần này")
        self.assertNotIn("summary", data)
        self.assertIn("Giữa kỳ", data["message"])
        self.assertNotIn("Họp tổ", data["message"])
        self.assertIn("open=calendar", str(data["details"]))
        self.assertIn("Chưa ghi nhận", self.ask("Còn tuần sau?", previousTool="exam_calendar")["message"])

    def test_basic_vocabulary(self):
        for text in ("Lớp học của tôi", "Lớp học thuộc giáo viên", "Danh sách các lớp học"):
            self.assertEqual(self.ask(text)["tool"], "classes")
        for text in ("Học sinh thuộc giáo viên", "Học sinh của tôi", "danh sach hoc sinh lop 4A"):
            self.assertIn("1 học sinh", self.ask(text)["message"])
        for text in ("Tôi đang dạy mấy lớp?", "Thầy cô quản lý những lớp nào?"):
            self.assertIn("2 lớp", self.ask(text)["message"])

    def test_progress_links(self):
        data = self.ask("Ai chưa nộp bài lớp 4A?")
        self.assertIn(f"/assessments/{self.exam.pk}?year=2026&class=4A", str(data["details"]))
        self.assertEqual(data["details"][0]["url"], "/results?year=2026&class=4A")
        self.assertIn("Nguyễn Minh Anh", self.ask("Danh sách học sinh")["message"])

    def test_quoted_names_and_exam_titles(self):
        self.student.display_name = "Trần Diễm"
        self.student.save()
        self.exam.title = "Đề thi 4Z"
        self.exam.save()
        self.assertIn("Trần Diễm", self.ask('Học sinh "Trần Diễm"')["message"])
        self.assertIn("Đề thi 4Z", self.ask('Tìm đề thi "Đề thi 4Z"')["message"])
