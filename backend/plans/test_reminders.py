from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.utils import timezone

from .classroom import credential
from .models import AcademicYear, StudentRoster


class ReminderTests(TestCase):
    url = "/api/years/2026/reminder/?class=4A"

    def setUp(self):
        teacher = get_user_model().objects.create_user("teacher")
        year = AcademicYear.objects.create(teacher=teacher, start=2026, targets={"4A": 1, "4B": 1}, schedule=[])
        self.roster = StudentRoster.objects.create(year=year, class_code="4A", join_code="class-link")
        self.pupil = self.roster.students.create(student_code="01", display_name="An")
        self.exam = self.roster.assessment_set.create(title="Exam", status="published")
        self.practice = self.roster.practice_sets.create(title="Practice", status="published")
        self.client.force_login(teacher)

    def test_group_contains_no_identity_and_private_only_one_token(self):
        for section, item in (("assessments", self.exam), ("practice", self.practice)):
            data = {"section": section, "id": item.pk}
            group = self.client.post(self.url, data)
            self.assertIn("no-store", group["Cache-Control"])
            self.assertEqual(group.json(), {"join": "class-link", "title": item.title, "dueAt": None})
            data["code"] = "01"
            private = self.client.post(self.url, data).json()
            self.assertEqual(private["name"], "An")
            self.assertEqual(private["token"], credential(self.roster, self.pupil))
            self.assertEqual(self.client.post(self.url.replace("4A", "4B"), data).status_code, 400)
            self.assertEqual(self.client.post(self.url.replace("2026", "2025"), data).status_code, 400)
            self.assertEqual(Client().post(self.url, data).status_code, 401)
            item.attempts.create(student=self.pupil, submitted=timezone.now(), **({"status": "submitted"} if section == "assessments" else {}))
            if section == "assessments":
                item.attempts.create(student=self.pupil, attempt_no=2)
            self.assertEqual(self.client.post(self.url, data).status_code, 400)
            del data["code"]
            self.assertEqual(self.client.post(self.url, data).status_code, 400)

    def test_recheck_access_and_window_at_copy(self):
        data = {"section": "assessments", "id": self.exam.pk, "code": "01"}
        self.pupil.active = False
        self.pupil.save()
        self.assertEqual(self.client.post(self.url, data).status_code, 400)
        del data["code"]
        self.pupil.active = True
        self.pupil.save()
        self.exam.start_at = timezone.now() + timedelta(hours=1)
        self.exam.save()
        self.assertEqual(self.client.post(self.url, data).status_code, 400)
        self.exam.start_at = None
        for section, item in (("assessments", self.exam), ("practice", self.practice)):
            data = {"section": section, "id": item.pk}
            item.due_at = timezone.now() - timedelta(hours=1)
            item.save()
            self.assertEqual(self.client.post(self.url, data).status_code, 400)
            item.due_at = None
            item.status = "closed"
            item.save()
            self.assertEqual(self.client.post(self.url, data).status_code, 400)
        self.assertFalse(self.client.get(f"/api/years/2026/practice/{self.practice.pk}/stats/").json()["open"])
