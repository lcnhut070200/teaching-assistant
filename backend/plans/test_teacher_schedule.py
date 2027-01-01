from datetime import date
from io import BytesIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import Client, TestCase
from docx import Document

from .models import AcademicYear, CalendarEvent, Material, ScheduleActivity, WeeklyDraft


@patch("django.utils.timezone.localdate", return_value=date(2026, 9, 7))
class ScheduleTest(TestCase):
    base = "/api/years/2026/"
    path = base + "schedule/"

    def setUp(self):
        self.teacher = get_user_model().objects.create_user("teacher")
        self.client.force_login(self.teacher)
        self.year = AcademicYear.objects.create(
            teacher=self.teacher, start=2026, first_monday=date(2026, 9, 7),
            targets={"4A": 1, "4B": 1}, schedule=[[0, 0, 1, "4A"], [1, 0, 2, "4B"]],
        )
        self.payload = dict(action="create", title="Tập kèn trống", kind="arts", place="Sân trường",
                            starts="2026-09-07", until="2026-09-21", session=1, first=2, last=3,
                            classes=["4A"], notes="Ghi chú riêng")

    def add(self, **fields):
        response = self.client.post(self.path, self.payload | fields)
        self.assertEqual(response.status_code, 200, response.content)
        if fields.get("action") == "delete":
            self.assertTrue(response.json()["ok"])
            return
        return response.json()["id"]

    def ask(self, text):
        return self.client.post(self.base+"chat/", {"message":text, "week":1}).json()

    def test_class_filter_and_repeat(self, _):
        pk = self.add()
        self.add(title="Họp tổ", kind="meeting", classes=[], first=4, last=4)
        data = self.client.get(self.path+"?week=25").json()
        self.assertEqual(data["week"], 1)
        self.assertEqual(len(data["slots"]), 2)
        self.assertEqual(len(data["activities"]), 2)
        data = self.client.get(self.path+"?class=4A&date=2026-09-21").json()
        self.assertEqual([x["id"] for x in data["activities"]], [pk])
        self.assertEqual([x["code"] for x in data["slots"]], ["4A"])
        self.assertEqual(self.client.get(self.path+"?class=4B").json()["activities"], [])
        self.assertEqual(self.client.get(self.path+"?date=2026-09-28").json()["activities"], [])
        self.assertEqual(self.client.get(self.path+"?class=5A").status_code, 400)

    def test_conflicts_and_atomic_rollback(self, _):
        self.assertEqual(self.client.post(self.path, self.payload | dict(
            session=0, first=1, starts="2026-08-31"
        )).status_code, 400)
        self.assertFalse(ScheduleActivity.objects.exists())
        self.add()
        self.assertEqual(self.client.post(self.path, self.payload | dict(
            classes=["4B"], starts="2026-09-21", first=3
        )).status_code, 400)
        self.assertEqual(ScheduleActivity.objects.count(), 1)
        changes = dict(targets='{"4A":1,"4B":1}', schedule='[[0,1,2,"4A"],[1,0,2,"4B"]]', monday="2026-09-07")
        for url in [self.base, self.base+"weeks/1/overview/", self.base+"weeks/1/"]:
            result = self.client.post(url, changes)
            self.assertEqual(result.status_code, 400)
            self.assertIn("Trùng lịch", result.json()["error"])
        self.assertFalse(WeeklyDraft.objects.exists())
        self.year.refresh_from_db()
        self.assertEqual(self.year.schedule[0], [0, 0, 1, "4A"])

    def test_edit_delete_and_ownership(self, _):
        pk = self.add()
        change = dict(action="edit", id=pk, revision=1, title="Lao động", classes=["4A", "4B"])
        self.assertEqual(Client().get(self.path).status_code, 401)
        user = get_user_model().objects.create_user("other")
        AcademicYear.objects.create(teacher=user, start=2026, schedule=[], targets={"4A":0})
        client = Client()
        client.force_login(user)
        self.assertEqual(client.get(self.path).json()["activities"], [])
        self.assertEqual(client.post(self.path, change).status_code, 409)
        self.add(**change)
        self.assertEqual(self.client.get(self.path+"?class=4B").json()["activities"][0]["title"], "Lao động")
        self.assertEqual(self.client.post(self.path, change).status_code, 409)
        self.add(action="delete", id=pk, revision=2)
        self.assertFalse(ScheduleActivity.objects.exists())

    def test_preview_uses_saved_week_without_annual_schedule(self, _):
        self.year.schedule = []
        self.year.save()
        WeeklyDraft.objects.create(year=self.year, week=20, grade=4, monday=date(2027, 1, 18),
                                   targets={"4A": 1}, schedule=[[0, 0, 1, "4A"]])
        response = self.client.get(self.base + "weeks/20/overview/")
        self.assertEqual(response.json()["plans"]["4"]["schedule"], [[0, 0, 1, "4A"]])
        self.assertEqual(self.client.get(self.base + "weeks/20/exports/?grade=4").status_code, 200)
        missing = self.client.get(self.base + "weeks/14/overview/")
        self.assertEqual(missing.json()["field"], "schedule")
        self.assertIn("Tuần 14", missing.json()["error"])
        self.assertEqual(self.client.get("/api/years/2027/weeks/14/overview/").json()["field"], "year")

    def test_calendar_order_with_displaced_report(self, _):
        def week(day):
            return self.client.get(self.path, {"date": day}).json()

        self.year.first_monday = date(2026, 9, 9)
        self.year.save()
        WeeklyDraft.objects.create(year=self.year, week=12, grade=4, monday=date(2026, 10, 12),
                                   targets=self.year.targets, schedule=self.year.schedule)
        days = ["2026-10-05", "2026-10-12", "2026-10-18", "2026-10-19"]
        self.assertEqual([week(d)["calendarWeek"] for d in days], [5, 6, 6, 7])
        self.assertEqual(week(days[1])["reviewWeek"], 12)
        self.assertEqual(week("2026-11-23")["calendarWeek"], 12)
        self.assertEqual(week("2026-11-23")["reviewWeek"], 12)
        self.assertIsNone(week("2026-09-06")["calendarWeek"])
        self.assertEqual(week("2026-12-31")["calendarWeek"], 17)
        self.assertEqual(week("2027-01-01")["calendarWeek"], 17)
        self.assertEqual(week("2027-01-04")["calendarWeek"], 18)
        self.assertEqual(week("2027-05-09")["calendarWeek"], 35)
        self.assertIsNone(week("2027-05-10")["calendarWeek"])

    def test_moved_week_and_days_off(self, _):
        WeeklyDraft.objects.create(year=self.year, week=5, grade=4, monday=date(2026,9,7),
                                   targets=self.year.targets, schedule=self.year.schedule,
                                   holidays=[self.year.schedule[0]])
        CalendarEvent.objects.create(year=self.year, kind="holiday", class_code="4A",
                                     starts=date(2026,9,7),title="Nghỉ")
        data = self.client.get(self.path+"?class=4A").json()
        self.assertTrue(data["slots"][0]["off"])
        self.assertEqual(data["week"], 5)
        self.assertEqual(len(data["holidays"]), 1)
        self.assertFalse(self.client.get(self.path+"?class=4B").json()["holidays"])
        self.assertIsNone(self.client.get(self.path+"?date=2026-10-05").json()["week"])

    def test_personal_calendar_without_classes(self, _):
        self.year.targets = {}
        self.year.schedule = []
        self.year.save()
        self.add(title="Họp tổ", kind="meeting", classes=[])
        answer = self.ask("TKB hôm nay")
        self.assertIn("Họp tổ", answer["message"])
        self.assertFalse(answer["fixes"])
        self.assertIn("/home?", str(answer["details"]))
        self.assertEqual(self.client.get(self.path).json()["slots"], [])

    def test_outside_teaching_week(self, _):
        self.add(title="Họp hè", kind="meeting", classes=[], starts="2027-07-05", until="")
        self.assertIn("Họp hè", self.ask("Chiều 05/07/2027 có họp không?")["message"])
        self.assertNotIn("Họp hè", self.ask("Sáng 05/07/2027 có họp không?")["message"])

    def test_filtered_activity_and_free_periods(self, _):
        self.add()
        self.add(title="Bồi dưỡng", kind="training", classes=[], first=4, last=4)
        answer = self.ask("Hôm nay tôi có training không?")["message"]
        self.assertIn("Bồi dưỡng", answer)
        self.assertNotIn("Tập kèn trống", answer)
        self.assertIn("Chưa có hoạt động", self.ask("Thứ sáu tôi có họp không?")["message"])
        CalendarEvent.objects.create(year=self.year, kind="holiday", starts=date(2026, 9, 7),
                                     title="Nghỉ toàn trường")
        answer = self.ask("Hôm nay tôi có tiết trống không?")["message"]
        self.assertIn("Ngày nghỉ", answer)
        self.assertNotIn("Tiết 1,", answer)

    def test_chat_and_reminders(self, _):
        self.add()
        for question in ("Lịch tuần này", "Hôm nay tôi có hoạt động gì?",
                         "Khi nào lớp 4A tập kèn trống?", "Thời khóa biểu lớp 4A tuần này"):
            with self.subTest(question=question):
                answer = self.ask(question)
                self.assertIn("Tập kèn trống", answer["message"])
                self.assertIn("scheduleDate=", str(answer["details"]))
        self.assertIn("Tiết 1, 4, 5", self.ask("Chiều nay tôi có tiết trống không?")["message"])
        self.assertNotIn("Tập kèn trống", self.ask("Lịch lớp 4B tuần này")["message"])
        self.assertIn("Tập kèn trống", str(self.client.get(self.base+"chat/upcoming/").json()))

    def test_archive_isolation(self, _):
        self.add()
        url = self.base + "classes/"
        self.client.post(url, dict(action="remove", original="4A", confirmed="4A"))
        self.client.post(url, dict(action="create", name="4A", role="subject", fresh="4A"))
        self.assertFalse(self.client.get(self.path).json()["activities"])

    def test_word_appendix_is_optional(self, _):
        pk = self.add()
        Material.objects.create(year=self.year, grade=4, key="ppct", source="ppct.xlsx",
                                curriculum={"1":[[1,0,0,0,0,0,"Ôn tập"]]})
        slot = self.client.get(self.path+"?class=4A").json()["slots"][0]
        self.assertEqual(slot["lesson"][6], "Ôn tập")
        self.assertEqual(slot["title"], "Ôn tập")
        url = self.base+"weeks/1/exports/?grade=4"
        for include in [False, True]:
            result = self.client.post(url, dict(mode="default", activities=int(include)))
            self.assertEqual(result.status_code, 202, result.content)
            call_command("process_exports", "--once")
            response = self.client.get(result.json()["url"])
            doc = Document(BytesIO(b"".join(response.streaming_content)))
            text = " ".join(p.text for p in doc.paragraphs)
            self.assertEqual("Tập kèn trống" in text, include)
            self.assertNotIn("Ghi chú riêng", text)
        self.add(action="delete", id=pk, revision=1)
        self.assertEqual([job["current"] for job in self.client.get(url).json()["items"]], [False, True])
        self.assertEqual(WeeklyDraft.objects.get().schedule, self.year.schedule)
