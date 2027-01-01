from datetime import date

from django.contrib.auth import get_user_model
from django.test import TestCase

from .models import AcademicYear, CalendarEvent


class ChatbotTest(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="teacher", password="pass"
        )
        self.client.login(username="teacher", password="pass")
        self.year = AcademicYear.objects.create(
            teacher=self.user,
            start=2026,
            school="",
            name="",
            first_monday=date(2026, 9, 7),
            schedule=[[0, 0, 1, "4A"]],
            targets={"4A": 1},
        )

    def test_week_summary_includes_event_and_schedule(self):
        CalendarEvent.objects.create(
            year=self.year, kind="exam", title="Giữa kỳ", starts=date(2026, 9, 7)
        )
        response = self.client.post("/api/years/2026/chat/", {"message": "Lịch tuần 1"})
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["summary"]["slots"][0]["classCode"], "4A")
        self.assertIn("Giữa kỳ", data["message"])

    def test_calendar_event_is_teacher_scoped(self):
        response = self.client.post(
            "/api/years/2026/calendar/",
            {"title": "Ngày nghỉ", "kind": "holiday", "starts": "2026-09-10"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(CalendarEvent.objects.get().starts, date(2026, 9, 10))

    def ask(self, message):
        return self.client.post("/api/years/2026/chat/", {"message": message})

    def test_natural_report_requests(self):
        from .models import Export, WeeklyDraft

        for message, week, grade in [
            ("báo cáo bài giảng", 8, None),
            ("Làm giúp tôi báo cáo giảng dạy tuần 9 khối 4 nhé!", 9, 4),
            ("Cho mình xem báo cáo về bài giảng lớp 4A", 8, 4),
            ("BAO   CAO bai giang tuan 10", 10, None),
            ("Báo cáo tiết dạy tuần 3", 3, None),
            ("Kiểm tra tiến độ báo cáo bài giảng", 8, None),
        ]:
            with self.subTest(message=message):
                data = self.client.post(
                    "/api/years/2026/chat/", {"message": message, "week": 8}
                ).json()
                self.assertEqual(
                    (data["tool"], data["week"], data["grade"]), ("report", week, grade)
                )
                self.assertIn("files", [item["page"] for item in data["fixes"]])
        self.assertFalse(Export.objects.exists())
        self.assertFalse(WeeklyDraft.objects.exists())

    def test_report_followup_and_topic_change(self):
        def follow(message, **context):
            return self.client.post(
                "/api/years/2026/chat/",
                {
                    "message": message,
                    "week": 8,
                    "previousTool": "report",
                    "previousGrade": "4",
                    **context,
                },
            ).json()

        data = follow("Còn tuần 9 thì sao?", previousCode="4A")
        self.assertEqual(
            (data["tool"], data["week"], data["code"]), ("report", 9, "4A")
        )
        self.assertEqual(follow("Tuần 10 nhé")["grade"], 4)
        self.assertEqual(follow("Còn khối 4?")["tool"], "report")
        self.assertEqual(follow("Lịch tuần 9")["tool"], "week")
        self.assertEqual(
            follow("Báo cáo kết quả lớp 4A")["fixes"][0]["page"], "students"
        )
        self.assertIn("hay xem kết quả", follow("Cho mình báo cáo tuần 8")["message"])
        self.assertEqual(
            follow("Còn tuần 9?", previousCode="4B")["fixes"][0]["page"], "settings"
        )
        self.assertEqual(self.ask("Còn tuần 9?").json()["tool"], "week")

    def test_moved_partial_week_and_holiday(self):
        from .models import WeeklyDraft

        self.year.targets["5B"] = 1
        self.year.schedule.append([1, 1, 2, "5B"])
        self.year.save()
        slot = [2, 1, 1, "4A"]
        WeeklyDraft.objects.create(
            year=self.year,
            week=1,
            grade=4,
            monday=date(2026, 9, 14),
            schedule=[slot],
            targets={"4A": 1},
            holidays=[slot],
        )
        data = self.ask("Lịch tuần 1").json()["summary"]
        self.assertEqual(data["first"], "2026-09-14")
        self.assertEqual([s["classCode"] for s in data["slots"]], ["5B", "4A"])
        self.assertTrue(data["slots"][1]["off"])
        self.assertEqual(len(self.ask("Thu tu tuan 1").json()["summary"]["slots"]), 1)

    def test_event_overlap_and_isolation(self):
        from datetime import timedelta

        other = AcademicYear.objects.create(
            teacher=get_user_model().objects.create_user(username="other"),
            start=2026,
            schedule=[],
        )
        first = date(2026, 9, 7)
        private = other.calendar_events.create(starts=first, title="private")
        self.year.calendar_events.create(
            starts=first - timedelta(days=1), title="expired"
        )
        self.year.calendar_events.create(
            starts=first - timedelta(days=1), ends=first, title="ongoing"
        )
        events = self.ask("Lịch tuần 1").json()["summary"]["events"]
        self.assertEqual(len(events), 1)
        self.assertIn("ongoing", events[0])
        self.assertEqual(
            self.client.post(
                "/api/years/2026/calendar/", {"action": "delete", "id": private.pk}
            ).status_code,
            400,
        )
        self.assertTrue(other.calendar_events.exists())
        self.client.logout()
        self.assertEqual(self.ask("Lịch tuần 1").status_code, 401)

    def test_relative_and_invalid_week(self):
        from unittest.mock import patch

        with patch("plans.chatbot.timezone.localdate", return_value=date(2026, 9, 13)):
            self.assertEqual(self.ask("Ngày mai").json()["week"], 2)
            for message, expected in [("Lịch tuần này", 1), ("Lịch tuần sau", 2)]:
                data = self.client.post(
                    "/api/years/2026/chat/",
                    {"message": message, "week": 8, "previousTool": "report"},
                ).json()
                self.assertEqual((data["week"], data["tool"]), (expected, "week"))
        self.assertEqual(self.ask("Tuần 36").status_code, 400)

    def test_progress_and_vietnam_time(self):
        from datetime import datetime, timezone

        from .models import Assessment, StudentRoster

        roster = StudentRoster.objects.create(year=self.year, class_code="4A")
        roster.students.create(student_code="1", display_name="Học sinh mẫu")
        Assessment.objects.create(
            roster=roster,
            title="Quiz",
            status="published",
            due_at=datetime(2026, 9, 6, 18, tzinfo=timezone.utc),
        )
        self.assertIn("07/09 01:00", self.ask("Lịch tuần 1").json()["message"])
        self.assertIn(
            "Học sinh mẫu", self.ask("Ai chưa nộp bài lớp 4A?").json()["message"]
        )
        self.assertNotIn("Học sinh mẫu", self.ask("Tiến độ").json()["message"])

    def test_inspect_never_saves(self):
        from django.conf import settings

        folder = settings.BASE_DIR.parent / "data/hoclieu/grade-4"
        if not (folder / "Unit 9.pdf").exists() or not (folder / "PPCT.pdf").exists():
            self.skipTest("Local PDFs unavailable")
        for name, key in (("PPCT.pdf", "ppct"), ("Unit 9.pdf", "unit-9")):
            with (folder / name).open("rb") as file:
                data = self.client.post(
                    "/api/years/2026/chat/inspect/", {"grade": 4, "file": file}
                )
                self.assertEqual(data.json()["key"], key)
        self.assertFalse(self.year.material_set.exists())

    def test_no_year_or_first_date_no_invented_timetable(self):
        self.year.first_monday = None
        self.year.save()
        for url in ("/api/years/2026/chat/", "/api/years/2025/chat/"):
            data = self.client.post(url, {"message": "Báo giảng tuần 2"}).json()
            self.assertEqual(data["fixes"][0]["page"], "settings")
            self.assertNotIn("summary", data)

    def test_no_classes_or_schedule(self):
        self.year.schedule = []
        for targets, page in (({}, "settings"), ({"4A": 0}, "timetable")):
            self.year.targets = targets
            self.year.save()
            data = self.ask("Báo giảng tuần 1").json()
            self.assertEqual(data["fixes"][0]["page"], page)
            self.assertEqual(data["summary"]["slots"], [])

    def test_bad_scope_cannot_fall_back_to_everyone(self):
        for text in [
            "Ai chưa nộp bài lớp 4Z?",
            "Điểm 5X",
            "Lịch khối 3 lớp 4A",
            "Kết quả 4A 5B",
        ]:
            with self.subTest(text=text):
                data = self.ask(text).json()
                self.assertEqual(data["fixes"][0]["page"], "settings")
                self.assertNotIn("summary", data)
                self.assertNotIn("results", data["tool"])

    def test_missing_roster_and_missing_assignment(self):
        from .models import StudentRoster

        for text in ("Thông báo lớp 4A", "Ai chưa nộp bài 4A?"):
            data = self.ask(text).json()
            self.assertEqual(data["fixes"][0]["code"], "4A")
            self.assertEqual(data["fixes"][0]["page"], "students")
        roster = StudentRoster.objects.create(year=self.year, class_code="4A")
        roster.students.create(student_code="1", display_name="A")
        self.assertEqual(self.ask("Thông báo lớp 4A").json()["tool"], "notice")
        self.assertEqual(
            self.ask("Tiến độ 4A").json()["fixes"][0]["page"], "assessments"
        )

    def test_material_remediation_and_comparison(self):
        from .models import Material

        self.assertEqual(self.ask("Báo giảng tuần 1").json()["fixes"][0]["category"], 0)
        self.assertEqual(
            self.ask("Tìm Unit 9 khối 4").json()["fixes"][0]["category"], 1
        )
        Material.objects.create(
            year=self.year, grade=4, key="ppct", curriculum={"1": [[1, 9, 1, 1, 3, 1]]}
        )
        data = self.ask("So sánh báo giảng tuần 1 theo mẫu").json()
        self.assertEqual(
            [(f["page"], f.get("category")) for f in data["fixes"]],
            [("files", 1), ("files", 2), ("export", None)],
        )
        self.assertIn("UNIT 9", data["message"])
        self.assertEqual(
            self.ask("Báo giảng tuần 2").json()["fixes"][0]["page"], "timetable"
        )

    def test_saved_quota_mismatch_links_to_timetable(self):
        from .models import Material, WeeklyDraft
        self.year.targets = {"5Z": 5}
        self.year.schedule = [[0, 0, p, "5Z"] for p in range(1, 6)]
        self.year.save()
        WeeklyDraft.objects.create(year=self.year, grade=5, week=1, monday=date(2026,9,7),
                                   schedule=self.year.schedule, targets=self.year.targets)
        Material.objects.create(year=self.year, grade=5, key="ppct",
                                curriculum={"1": [[p, 1, 1, 1, 3, 1] for p in range(1,5)]})
        answer = self.ask("Báo giảng tuần 1 khối 5").json()
        self.assertEqual(answer["fixes"][0]["page"], "timetable")
        self.assertNotIn("settings", [item["page"] for item in answer["fixes"]])

    def test_weekday_and_date(self):
        for text, count in (
            ("Thứ bảy tuần 1", 0),
            ("Chủ nhật tuần 1", 0),
            ("Thứ hai tuần 1", 1),
            ("07/09/2026", 1),
            ("08/09", 0),
        ):
            data = self.ask(text).json()
            self.assertEqual(len(data["summary"]["slots"]), count, text)
        self.assertEqual(self.ask("31/02/2027").status_code, 400)
        self.assertEqual(
            self.ask("Lịch tuần 2 ngày 07/09").json()["fixes"][0]["page"], "week"
        )

    def test_invalid_inputs_and_no_mutations(self):
        for text in ("", " " * 4, "x" * 2001, "Tuần 0", "Tuần 99", "Lịch khối 9"):
            self.assertEqual(self.ask(text).status_code, 400)
        self.assertEqual(self.client.get("/api/years/2026/chat/").status_code, 405)
        self.assertEqual(
            self.client.post(
                "/api/years/2026/chat/", {"message": "Xuất Word", "action": "export"}
            ).status_code,
            400,
        )
        self.assertEqual(self.ask("Xin chào").json()["fixes"], [])
        self.assertEqual(self.ask("Nhắc việc").json()["tool"], "calendar")
        self.assertFalse(self.year.calendar_events.exists())
        self.assertFalse(self.year.weeklydraft_set.exists())

    def test_event_types_and_scope(self):
        path = "/api/years/2026/calendar/"
        base = {
            "title": "Test",
            "starts": "2026-09-08",
            "classCode": "4A",
            "confirmed": "false",
        }
        for bad in (
            {"title": " "},
            {"kind": "bad"},
            {"starts": "2027-09-02"},
            {"ends": "2026-09-01"},
            {"classCode": "5Z"},
            {"action": "delete", "id": "invalid"},
        ):
            self.assertEqual(self.client.post(path, {**base, **bad}).status_code, 400)
        for kind, _ in CalendarEvent.TYPES:
            data = self.client.post(path, {**base, "kind": kind}).json()["events"][0]
            self.assertFalse(data["confirmed"])
            self.assertIn("chờ xác nhận", self.ask("Lịch tuần 1").json()["message"])
            for action in ("confirm", "delete"):
                events = self.client.post(
                    path, {"action": action, "id": data["id"]}
                ).json()["events"]
                if action == "confirm":
                    self.assertTrue(events[0]["confirmed"])
                else:
                    self.assertEqual(events, [])

    def test_invalid_files_and_mismatches(self):
        from django.core.files.uploadedfile import SimpleUploadedFile

        for name, content in (
            ("x.pdf", b""),
            ("x.docx", b"%PDF"),
            ("x.exe", b"test"),
            ("x.pdf", b"corrupt"),
        ):
            response = self.client.post(
                "/api/years/2026/chat/inspect/",
                {"grade": "4", "file": SimpleUploadedFile(name, content)},
            )
            self.assertEqual(response.status_code, 400)
        self.assertFalse(self.year.material_set.exists())

    def test_real_document_search_and_review(self):
        from django.conf import settings
        from django.test import override_settings

        path = settings.BASE_DIR.parent / "data/hoclieu/grade-4/Unit 9.pdf"
        if not path.exists():
            self.skipTest("Local PDFs unavailable")
        with (
            override_settings(
                STORAGES={
                    "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"}
                }
            ),
            path.open("rb") as file,
        ):
            self.assertEqual(
                self.client.post(
                    "/api/years/2026/materials/",
                    {"file": file, "grade": "4", "kind": "unit"},
                ).status_code,
                200,
            )
            for q in ('Tìm "objectives" Unit 9 khối 4', "Ôn tập Unit 9 khối 4"):
                data = self.ask(q).json()
                self.assertIn("Trang", data["message"])
                self.assertEqual(
                    data["tool"], "review" if q.startswith("Ôn") else "files"
                )

    def test_all_periods_off_and_mixed_mondays(self):
        from .models import WeeklyDraft

        WeeklyDraft.objects.create(
            year=self.year,
            week=1,
            grade=4,
            monday=date(2026, 9, 7),
            schedule=self.year.schedule,
            holidays=self.year.schedule,
            targets=self.year.targets,
        )
        data = self.ask("Báo giảng tuần 1").json()
        self.assertTrue(data["summary"]["slots"][0]["off"])
        self.assertIn("nghỉ toàn bộ", data["fixes"][0]["reason"])
        WeeklyDraft.objects.create(
            year=self.year,
            week=1,
            grade=5,
            monday=date(2026, 9, 14),
            schedule=[],
            targets={},
        )
        data = self.ask("Báo giảng tuần 1").json()
        self.assertEqual(data["fixes"][0]["page"], "week")
        self.assertNotEqual(data["tool"], "report")

    def test_progress_ignores_inactive_pupils_and_drafts(self):
        from .models import (
            Assessment,
            PracticeSet,
            StudentAnswer,
            StudentAssignment,
            StudentRoster,
        )

        roster = StudentRoster.objects.create(year=self.year, class_code="4A")
        pupil = roster.students.create(student_code="1", display_name="An")
        roster.students.create(student_code="2", display_name="Hidden", active=False)
        Assessment.objects.create(roster=roster, title="Private")
        PracticeSet.objects.create(roster=roster, title="Review", status="published")
        work = StudentAssignment.objects.create(roster=roster, title="Essay")
        StudentAnswer.objects.create(student=pupil, assignment=work, answer="OK")
        result = self.ask("Ai chưa nộp bài 4A?").json()["message"]
        self.assertIn("Essay · 1/1", result)
        self.assertIn("Review · 0/1", result)
        self.assertNotIn("Hidden", result)
        self.assertNotIn("Private", result)
