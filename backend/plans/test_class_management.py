from datetime import date

from django.contrib.auth import get_user_model
from django.test import Client, TestCase

from .classroom import credential
from .models import AcademicYear, Homeroom, StudentRoster, WeeklyDraft


class ClassManagementTest(TestCase):
    url = "/api/years/2026/classes/"

    def setUp(self):
        self.teacher = get_user_model().objects.create_user("teacher")
        self.client.force_login(self.teacher)
        self.year = AcademicYear.objects.create(
            teacher=self.teacher, start=2026, first_monday=date(2026, 9, 7),
            targets={"4A": 1}, schedule=[[0, 0, 1, "4A"]]
        )
        self.roster = StudentRoster.objects.create(
            year=self.year, class_code="4A", join_code="existing"
        )
        self.student = self.roster.students.create(student_code="S1", display_name="An")
        self.room = Homeroom.objects.create(roster=self.roster, teacher=self.teacher)
        self.draft = WeeklyDraft.objects.create(
            year=self.year, week=1, grade=4, monday=self.year.first_monday,
            targets=self.year.targets, schedule=self.year.schedule, holidays=self.year.schedule,
        )

    def post(self, action="create", original="", name="5B", role="subject", **extra):
        return self.client.post(self.url, dict(
            action=action, original=original, name=name, role=role, **extra
        ))

    def test_direct_create_and_role_change(self):
        self.assertEqual(self.post().status_code, 200)
        self.year.refresh_from_db()
        self.assertEqual(self.year.targets, {"4A": 1, "5B": 0})
        self.assertEqual(self.year.schedule, [[0, 0, 1, "4A"]])
        self.assertEqual(self.post(name="5b").status_code, 409)
        self.assertEqual(self.post(name="2A", role="homeroom").status_code, 409)
        self.assertEqual(self.post("edit", "5B", role="homeroom").status_code, 409)
        self.assertEqual(self.post("edit", "4A", "4A").status_code, 200)
        self.assertEqual(self.post("edit", "5B", role="homeroom").status_code, 200)
        self.assertEqual(Homeroom.objects.get(enabled=True).roster.class_code, "5B")

    def test_rename_retains_student_access_and_timetables(self):
        token = credential(self.roster, self.student)
        self.assertEqual(self.post("edit", "4A", "4C", "homeroom").status_code, 200)
        self.roster.refresh_from_db()
        self.assertEqual(self.roster.class_code, "4C")
        self.assertEqual(self.roster.join_code, "existing")
        self.assertEqual(credential(self.roster, self.student), token)
        self.assertEqual(self.roster.students.get(), self.student)
        self.assertTrue(self.roster.homeroom.enabled)
        for plan in self.year, self.draft:
            plan.refresh_from_db()
            self.assertEqual(plan.targets, {"4C": 1})
            self.assertEqual(plan.schedule, [[0, 0, 1, "4C"]])
        self.assertEqual(self.draft.holidays, self.draft.schedule)
        self.assertEqual(self.post("edit", "4A", "4D").status_code, 409)

    def test_removal_and_explicit_restore(self):
        self.assertEqual(self.post("remove", "4A").status_code, 400)
        self.assertEqual(self.post("remove", "4A", confirmed="4A").status_code, 200)
        self.year.refresh_from_db()
        self.room.refresh_from_db()
        self.assertEqual(self.year.targets, {})
        self.assertEqual(self.year.schedule, [])
        self.assertFalse(self.room.enabled)
        self.assertTrue(self.roster.students.filter(pk=self.student.pk).exists())
        self.assertEqual(self.post(name="4A").json()["field"], "restore")
        self.assertEqual(self.post(name="4A", restore="4A").status_code, 200)
        self.assertEqual(StudentRoster.objects.get(class_code="4A"), self.roster)

    def test_failures_do_not_overwrite_other_classes_or_leak_data(self):
        StudentRoster.objects.create(year=self.year, class_code="4D")
        self.assertEqual(self.post(name="invalid!").status_code, 400)
        self.assertEqual(self.post("edit", "4A", "4D").status_code, 409)
        self.assertEqual(self.post("edit", "4A", "5C").status_code, 400)
        self.assertEqual(Client().post(self.url).status_code, 401)
        self.assertEqual(self.client.get(self.url).status_code, 405)
        self.client.force_login(get_user_model().objects.create_user("other"))
        self.assertEqual(self.post().status_code, 400)
        self.year.refresh_from_db()
        self.assertEqual(self.year.targets, {"4A": 1})
        self.assertEqual(self.year.schedule, [[0, 0, 1, "4A"]])

    def test_bulk_changes_require_intent_and_cannot_restore_existing_rosters(self):
        url = "/api/years/2026/"
        body = {"mode": "classes", "targets": '{"4B":0}'}
        self.assertEqual(self.client.post(url, body).status_code, 409)
        self.assertEqual(self.client.post(url, dict(body, removedClasses="[]")).status_code, 409)
        self.year.refresh_from_db()
        self.assertEqual(self.year.targets, {"4A": 1})
        confirmed = dict(body, removedClasses='["4A"]')
        self.assertEqual(self.client.post(url, confirmed).status_code, 200)
        for code in ("4A", "4a"):
            restore = dict(body, targets='{"4B":0, "%s":0}' % code, removedClasses="[]")
            self.assertEqual(self.client.post(url, restore).status_code, 409)
        self.year.refresh_from_db()
        self.assertEqual(self.year.targets, {"4B": 0})
        self.assertEqual(self.roster.students.get(), self.student)
        self.assertEqual(self.post(name="4A", restore="4A").status_code, 200)
