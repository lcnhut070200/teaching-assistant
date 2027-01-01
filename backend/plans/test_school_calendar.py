from datetime import date
import json
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase

from .models import AcademicYear, Export, Material, WeeklyDraft
from .school_calendar import build, reference


class SchoolCalendarTests(TestCase):
    base = "/api/years/2026/"

    def setUp(self):
        self.teacher = get_user_model().objects.create_user("calendar")
        self.client.force_login(self.teacher)
        self.plan = reference(2026)
        self.plan["breaks"] = [
            dict(title="Tết", starts="2027-02-01", ends="2027-02-14"),
            dict(title="Nghỉ lẻ", starts="2027-02-16", ends="2027-02-16"),
        ]

    def change(self, action="save", revision=0, **extra):
        return self.client.post(self.base+"school-calendar/", {
            "action": action, "plan": json.dumps(self.plan), "revision": revision, **extra})

    def test_preview_and_save_without_classes(self):
        result = self.change("preview").json()
        self.assertFalse(AcademicYear.objects.exists())
        self.assertEqual(result["dates"][20:23], ["2027-01-25", "2027-02-15", "2027-02-22"])
        self.assertEqual(result["skipped"], ["2027-02-01", "2027-02-08"])
        self.assertEqual(self.change(preview=json.dumps(result)).status_code, 200)
        self.assertEqual(self.change().status_code, 409)
        config = self.client.get(self.base).json()
        self.assertEqual(config["targets"], {})
        self.assertEqual(config["savedYears"], [2026])
        self.assertEqual(config["firstMonday"], "2026-09-07")
        from .administration import snapshot
        self.assertEqual(snapshot(self.teacher)["accounts"][0]["years"], 1)
        self.assertEqual(self.change("archive", 1).status_code, 200)
        self.assertEqual(snapshot(self.teacher)["accounts"][0]["years"], 0)
        config = self.client.get(self.base).json()
        self.assertEqual(config["savedYears"], [])
        self.assertEqual(config["archivedYears"], {"2026": 2})
        self.assertEqual(self.client.post(self.base, {"mode":"classes","targets":"{}"}).status_code, 409)
        self.client.force_login(get_user_model().objects.create_user("other"))
        self.assertEqual(self.client.get(self.base).json()["archivedYears"], {})
        self.assertNotEqual(self.change("restore", 2).status_code, 200)
        self.client.force_login(self.teacher)
        self.assertEqual(self.change("restore", 2).status_code, 200)
        self.assertEqual(self.client.get(self.base).json()["calendar"]["dates"], result["dates"])

    def test_breaks_and_curriculum_are_consistent(self):
        self.assertEqual(self.change().status_code, 200)
        year = AcademicYear.objects.get()
        year.schedule = [[0, 0, 1, "4A"], [1, 0, 1, "4A"]]
        year.targets = {"4A": 2}
        year.save()
        Material.objects.create(year=year, grade=4, key="ppct", curriculum={
            "22": [[43, 8, 1, 1, 3, 1], [44, 8, 1, 4, 6, 1]]})
        def schedule(day):
            return self.client.get(self.base+"schedule/", {"class":"4A","date":day}).json()
        self.assertEqual(schedule("2027-02-02")["slots"], [])
        self.assertIsNone(schedule("2027-02-02")["calendarWeek"])
        after = schedule("2027-02-16")
        self.assertEqual(after["week"], 22)
        self.assertEqual([r["off"] for r in after["slots"]], [False, True])
        week = self.client.get(self.base+"weeks/22/overview/").json()["plans"]["4"]
        self.assertEqual(week["monday"], "2027-02-15")
        self.assertEqual(week["lessons"][0][0], 43)
        self.assertEqual(week["holidays"], [[1, 0, 1, "4A"]])
        from .views import snapshot, state
        report = snapshot(year, state(year, 22), "default")["data"]
        for key in ("monday", "lessons", "holidays"):
            self.assertEqual(json.loads(json.dumps(report[key])), week[key])
        with patch("django.utils.timezone.localdate", return_value=date(2027,2,15)):
            self.assertEqual(self.client.get(self.base).json()["suggestedWeek"], 22)
            self.assertEqual(self.client.post(self.base+"chat/", {"message":"TKB hôm nay"}).json()["week"], 22)
            self.assertIn("Tuần 22", str(self.client.get(self.base+"chat/upcoming/").json()))
        with patch("django.utils.timezone.localdate", return_value=date(2027,2,2)):
            self.assertIn("Tết", self.client.post(self.base+"chat/", {"message":"TKB hôm nay"}).json()["message"])
            self.assertNotIn("Chưa đánh dấu", str(self.client.get(self.base+"chat/upcoming/").json()))
        self.assertEqual(self.client.post(self.base+"calendar/", {
            "action":"delete","id":year.calendar_events.first().pk}).status_code, 400)

    def test_saved_report_and_legacy_dates(self):
        year = AcademicYear.objects.create(teacher=self.teacher, start=2026,
            first_monday=date(2026,9,7), schedule=[[0,0,1,"4A"]], targets={"4A":1})
        draft = WeeklyDraft.objects.create(year=year, week=22, grade=4, schedule=year.schedule,
            monday=date(2027,2,1), notes="saved", targets=year.targets)
        job = Export.objects.create(draft=draft, snapshot={"monday":"2027-02-01"})
        plan = self.change().json()
        self.assertTrue(plan["warnings"])
        self.assertEqual(plan["saved"]["22"], ["2027-02-01"])
        draft.refresh_from_db()
        job.refresh_from_db()
        self.assertEqual(draft.notes, "saved")
        self.assertEqual(draft.monday, date(2027,2,1))
        self.assertEqual(job.snapshot, {"monday":"2027-02-01"})
        self.assertEqual(self.client.get(self.base+"weeks/22/overview/").json()["plans"]["4"]["monday"], "2027-02-01")

    def test_partial_break_requires_explicit_reset_of_saved_report(self):
        year = AcademicYear.objects.create(teacher=self.teacher, start=2026, first_monday=date(2026,9,7),
                                           schedule=[[1,0,1,"4A"]], targets={"4A":1})
        WeeklyDraft.objects.create(year=year, week=22, grade=4, schedule=year.schedule,
            monday=date(2027,2,15), notes="keep", targets=year.targets)
        self.assertEqual(self.change().status_code, 200)
        url = self.base+"weeks/22/overview/"
        previous = self.client.get(url).json()["plans"]["4"]
        self.assertNotIn("holidays", previous)
        self.assertIn("Đánh dấu nghỉ", previous["resetChanges"][0])
        current = self.client.post(url, {"reset":"true", "notesByGrade":'{"4":"keep"}'}).json()["plans"]["4"]
        self.assertEqual(current["holidays"], year.schedule)
        self.assertEqual(current["notes"], "keep")
        self.assertEqual(current["resetChanges"], [])

    def test_manual_move_and_validation(self):
        self.plan["overrides"] = {"3":"2026-09-28"}
        self.assertEqual(self.change("preview").json()["dates"][3], "2026-10-05")
        for key, value in [
            ("overrides", {"3":"2026-09-14"}), ("split",35), ("split",0),
            ("first","2027-03-01"), ("opening","2028-09-05"), ("first","2026-09-06"),
            ("breaks",[dict(title="X",starts="2026-09-05",ends="2026-09-01")]),
        ]:
            with self.subTest(key=key):
                self.assertEqual(self.change(plan=json.dumps({**self.plan,key:value})).status_code,400)
        self.assertFalse(AcademicYear.objects.exists())

    def test_leap_and_cross_year(self):
        data = reference(2027)
        data["breaks"] = [dict(title="Năm mới", starts="2027-12-27",ends="2028-01-02"),
                          dict(title="Lẻ",starts="2028-02-29",ends="2028-02-29")]
        result = build(2027, data, None)
        self.assertEqual(result["skipped"], ["2027-12-27"])
        self.assertIn("2028-02-28", result["dates"])
        self.assertEqual(len(set(result["dates"])), 35)
