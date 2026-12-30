import json

from django.contrib.auth import get_user_model
from django.test import Client, TestCase

from .classroom import credential
from .models import AcademicYear, Assessment, Student, StudentRoster


class AssessmentReportTest(TestCase):
    def setUp(self):
        teacher = get_user_model().objects.create_user("teacher", password="test-password")
        self.other = get_user_model().objects.create_user("other", password="test-password")
        self.year = AcademicYear.objects.create(teacher=teacher, start=2026, targets={"4A": 1}, schedule=[])
        self.roster = StudentRoster.objects.create(year=self.year, class_code="4A", join_code="join-4a")
        self.student = Student.objects.create(roster=self.roster, student_code="S1", display_name="An")
        self.client.force_login(teacher)
        self.url = "/api/years/2026/assessments/?class=4A"

        self.assessment = Assessment.objects.create(roster=self.roster, title="Test")
        self.question = self.assessment.questions.create(position=1, prompt="Write", kind="short_text", points=2)
        self.assessment.status = "published"
        self.assessment.save()
        token = credential(self.roster, self.student)
        Client().post("/api/attempts/", {"join": "join-4a", "token": token, "id": self.assessment.pk, "action": "start"})
        Client().post("/api/attempts/", {"join": "join-4a", "token": token, "id": self.assessment.pk, "action": "submit", "answers":json.dumps([{"question":self.question.pk,"response":"answer"}])})
        self.answer = self.assessment.attempts.get().answers.get()
        self.report_url = f"/api/years/2026/assessments/{self.assessment.pk}/report/"

    def test_report_summary_and_no_tokens(self):
        response = self.client.get(self.report_url)
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["summary"]["started"], 1)
        self.assertNotIn("join-4a", response.content.decode())

    def test_review_is_scoped_and_idempotent(self):
        data = {"action": "review", "answer": self.answer.pk, "score": 2, "comment": "Good"}
        self.assertEqual(self.client.post(self.report_url, data).status_code, 200)
        self.assertEqual(self.client.post(self.report_url, data).status_code, 200)
        self.answer.refresh_from_db()
        self.assertEqual(self.answer.awarded, 2)
        self.assertEqual(self.answer.review, "reviewed")
        self.client.force_login(self.other)
        self.assertEqual(self.client.get(self.report_url).status_code, 404)

    def test_csv_export(self):
        response = self.client.get(self.report_url + "?format=csv")
        self.assertEqual(response.status_code, 200)
        self.assertIn("student_code", response.content.decode())
        self.assertNotIn("join-4a", response.content.decode())
