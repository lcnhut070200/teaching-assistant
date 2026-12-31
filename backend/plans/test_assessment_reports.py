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

    def test_attempt_detail_scope(self):
        url = self.report_url + "?attempt=" + str(self.answer.attempt_id)
        self.assertEqual(self.client.get(url).json()["answers"][0]["response"], "answer")
        self.assertEqual(self.client.get(self.report_url + "?attempt=0").status_code, 404)
        self.client.force_login(self.other)
        self.assertEqual(self.client.get(url).status_code, 404)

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

    def test_retake_reporting_and_historical_review(self):
        from uuid import uuid4

        grant = dict(action="grant_retake", id=self.assessment.pk, code="S1", requestId=uuid4())
        self.assertEqual(self.client.post(self.url, grant).status_code, 400)
        grade = dict(action="review", answer=self.answer.pk, score=2)
        self.assertEqual(self.client.post(self.report_url, grade).status_code, 200)
        self.assertEqual(self.client.post(self.url, grant).status_code, 200)
        access = dict(join="join-4a", token=credential(self.roster, self.student), id=self.assessment.pk)
        guest = Client()
        path = "/api/attempts/"
        self.assertEqual(guest.post(path, dict(access, action="start", attemptNo=1)).status_code, 200)
        self.assertEqual(self.client.post(self.report_url, dict(grade, score=0)).status_code, 409)
        report = self.client.get(self.report_url).json()
        self.assertEqual(report["summary"]["average"], 2)
        self.assertEqual(report["students"][0]["score"], 2)
        self.assertEqual(guest.post(path, dict(access, action="submit", attemptNo=1)).status_code, 409)
        self.assertEqual(guest.post(path, dict(access, action="save")).status_code, 409)
        self.assertEqual(guest.post(path, dict(access, action="submit", attemptNo=2)).status_code, 200)
        report = self.client.get(self.report_url).json()
        self.assertIsNone(report["summary"]["average"])
        answer = report["students"][0]["answers"][0]["id"]
        result = self.client.post(self.report_url, dict(grade, answer=answer, score=1)).json()
        self.assertEqual(result["summary"]["started"], 1)
        self.assertEqual(result["summary"]["completion"], 100)
        self.assertEqual(result["summary"]["average"], 1)
        self.assertEqual(result["summary"]["distribution"], {"1": 1})
        self.assertEqual(result["questions"][0]["answered"], 0)
        csv = self.client.get(self.report_url + "?format=csv").content.decode().splitlines()
        self.assertEqual(csv[1:], ["S1,An,submitted,1,2"])
        self.answer.refresh_from_db()
        self.assertEqual(self.answer.awarded, 2)

    def test_feedback_requires_opt_in_and_closure_even_with_immediate_scores(self):
        access = dict(join=self.roster.join_code, token=credential(self.roster, self.student))
        guest = Client()

        def read():
            return guest.post("/api/attempts/", access).json()["assessments"][0]["history"][0]

        release = dict(action="release", id=self.assessment.pk, showScore="1",
                       scoreOnGrade="1", showFeedback="1")
        self.assertEqual(self.client.post(self.url, release).status_code, 200)
        pending = read()
        self.assertEqual(pending["status"], "needs_review")
        self.assertNotIn("score", pending)
        self.assertNotIn("feedback", pending)
        grade = dict(action="review", answer=self.answer.pk, score=2, comment="Good effort")
        self.assertEqual(self.client.post(self.report_url, grade).status_code, 200)
        graded = read()
        self.assertEqual(graded["score"], 2)
        self.assertNotIn("feedback", graded)
        close = dict(action="close", id=self.assessment.pk)
        self.assertEqual(self.client.post(self.url, close).status_code, 200)
        self.assertEqual(read()["feedback"], [dict(question=self.question.pk, comment="Good effort")])
        self.assertEqual(self.client.post(self.url, dict(release, showFeedback="0")).status_code, 200)
        self.assertNotIn("feedback", read())
