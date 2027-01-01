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
        self.assertEqual(self.post(name="4A", restore=self.roster.pk, version=1).status_code, 200)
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
        self.assertEqual(self.post(name="4A", restore=self.roster.pk, version=1).status_code, 200)

    def test_archive_preview_and_clean_reuse_are_isolated(self):
        from django.utils import timezone
        from uuid import uuid4

        base = "/api/years/2026/"
        url = self.url + f"archives/{self.roster.pk}/"
        self.assertEqual(self.client.get(url).status_code, 404)
        token = credential(self.roster, self.student)
        exam = self.roster.assessment_set.create(title="Thi", status="published", share_id=uuid4())
        exam.attempts.create(student=self.student, submitted=timezone.now(), score=7, max_score=10)
        exam.paper_results.create(student=self.student, score=8, max_score=10)
        practice = self.roster.practice_sets.create(title="Ôn", status="published")
        practice.attempts.create(student=self.student, submitted=timezone.now(), score=1, max_score=2)
        self.year.calendar_events.create(class_code="4A", title="Cũ", starts=self.year.first_monday)
        self.assertEqual(self.post("remove", "4A", confirmed="4A").status_code, 200)
        item, = self.client.get(base).json()["archives"]
        self.assertEqual((item["id"], item["code"], item["pupils"]), (self.roster.pk, "4A", 1))
        self.assertTrue(item["date"])
        self.assertTrue(item["primary"])
        self.assertEqual(self.client.post(url).status_code, 405)
        self.assertEqual(Client().get(url).status_code, 401)
        other = Client()
        user = get_user_model().objects.create_user("another")
        AcademicYear.objects.create(teacher=user, start=2026, schedule=[], targets={})
        other.force_login(user)
        self.assertEqual(other.get(url).status_code, 404)
        self.assertEqual(self.client.get(url.replace("2026", "2025")).status_code, 404)
        details = self.client.get(url).json()
        self.assertEqual(details["pupils"][0]["display_name"], "An")
        self.assertEqual((details["exams"], details["practice"]), (1, 1))
        self.assertEqual([r["score"] for r in details["results"]], ["7/10", "8/10", "1/2"])
        self.assertNotIn("join", str(details))
        self.assertEqual(details["schedule"], self.year.schedule)
        self.assertEqual(self.post(name="4A", fresh="4A").status_code, 200)
        fresh = StudentRoster.objects.get(year=self.year, class_code="4A")
        self.assertNotEqual(fresh.pk, self.roster.pk)
        self.assertEqual(self.client.get(base + "students/?class=4A").json()["students"], [])
        self.assertEqual(self.client.get(base + "assessments/?all=1").json()["items"], [])
        self.assertEqual(self.client.get(base + "calendar/").json()["events"], [])
        self.assertEqual(self.client.post("/api/shared-exam/", {"shareId": exam.share_id}).status_code, 404)
        self.draft.refresh_from_db()
        self.assertTrue(self.draft.archived_empty)
        self.assertFalse(self.draft.schedule)
        restore = dict(name="4A", restore=item["id"], version=item["version"])
        self.assertEqual(self.post(**restore).status_code, 409)
        self.post("remove", "4A", confirmed="4A")
        self.assertEqual(len(self.client.get(base).json()["archives"]), 2)
        self.assertEqual(self.post(**(restore | {"version": 0})).status_code, 409)
        self.assertEqual(self.post(**restore).status_code, 200)
        self.roster.refresh_from_db()
        self.assertNotEqual(credential(self.roster, self.student), token)
        self.assertNotEqual(self.roster.join_code, "existing")
        self.assertNotEqual(Client().post("/api/work/", dict(join="existing", action="read")).status_code, 200)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertEqual(self.client.get(base).json()["studentCounts"], {"4A": 1})
        self.assertEqual(self.client.get(base + "calendar/").json()["events"][0]["title"], "Cũ")
        self.assertEqual(self.client.get(base + "assessments/?all=1").json()["items"][0]["id"], exam.pk)

    def test_empty_class_archived_without_first_monday(self):
        self.year.first_monday = None
        self.year.targets = {"4A": 1, "4B": 0}
        self.year.save()
        result = self.client.post("/api/years/2026/", {
            "mode": "classes", "targets": "{}", "removedClasses": '["4A","4B"]'
        }).json()
        self.assertEqual(result["year"], 2026)
        self.assertIn(2026, result["savedYears"])
        self.assertEqual({i["code"] for i in result["archives"]}, {"4A", "4B"})
        self.assertEqual(self.post(name="4B").status_code, 409)
        self.assertEqual(self.post(name="4B", fresh="4B").status_code, 200)

    def test_old_import_preview_cannot_write_to_a_new_class_of_same_name(self):
        url = "/api/years/2026/students/?class=4A"
        token = self.client.post(url, dict(action="preview", code="002", name="Bình")).json()["token"]
        self.post("remove", "4A", confirmed="4A")
        self.post(name="4A", fresh="4A")
        self.assertEqual(self.client.post(url, dict(
            action="confirm", token=token, approved="yes"
        )).status_code, 400)
        self.assertEqual(self.client.get(url).json()["students"], [])

    def test_other_year_name_suggestions_are_scoped_and_labelled(self):
        AcademicYear.objects.create(teacher=self.teacher, start=2025, schedule=[], targets={"4A": 0})
        self.assertEqual(self.client.get("/api/years/2026/").json()["classYears"], {"4A": [2025]})
        self.post("remove", "4A", confirmed="4A")
        self.assertEqual(self.client.get("/api/years/2025/").json()["availableClasses"], [])
