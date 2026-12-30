import json

from django.contrib.auth import get_user_model
from django.test import TestCase

from .models import AcademicYear, Assessment, StudentRoster


class PaperTest(TestCase):
    def setUp(self):
        teacher = get_user_model().objects.create_user("teacher")
        other = get_user_model().objects.create_user("other")
        year = AcademicYear.objects.create(teacher=teacher, start=2026, targets={"4A": 1}, schedule=[])
        self.roster = StudentRoster.objects.create(year=year, class_code="4A", join_code="join")
        self.student = self.roster.students.create(student_code="S1", display_name="An")
        self.assessment = Assessment.objects.create(roster=self.roster, title="Quiz", status="published")
        self.question = self.assessment.questions.create(position=1, prompt="Q", kind="short_text", points=3)
        self.client.force_login(teacher)
        self.other = other
        self.url = f"/api/years/2026/paper/?class=4A&id={self.assessment.pk}"

    def test_key_result_are_separate_from_online_attempt(self):
        online = self.assessment.attempts.create(student=self.student, status="submitted", score=1, max_score=1)
        self.assertEqual(self.client.post(self.url, {"action": "save_key", "answers": json.dumps([{"question": self.question.pk, "answer": "A"}])}).status_code, 200)
        self.assertEqual(self.client.post(self.url, {"action": "save_result", "code": "S1", "score": "2", "maxScore": "3", "answers": "[]", "comment": "Paper"}).status_code, 200)
        payload = self.client.get(self.url).json()
        self.assertEqual(payload["results"][0]["score"], 2)
        online.refresh_from_db()
        self.assertEqual(online.score, 1)

    def test_scope_validation_and_bounds(self):
        self.assertEqual(self.client.post(self.url, {"action": "save_result", "code": "NO", "score": 1, "maxScore": 1, "answers": "[]"}).status_code, 404)
        self.assertEqual(self.client.post(self.url, {"action": "save_result", "code": "S1", "score": 4, "maxScore": 3, "answers": "[]"}).status_code, 400)
        self.client.force_login(self.other)
        self.assertEqual(self.client.get(self.url).status_code, 400)

    def test_complete_key_and_conflict(self):
        data = {"action": "save_key"}
        row = dict(question=self.question.pk, answer="A")
        for invalid in ([], [row, row], [{}], [dict(row, question=-1)],
                        [dict(row, answer=" ")], [dict(row, answer="\x00")]):
            response = self.client.post(self.url, dict(data, answers=json.dumps(invalid)))
            self.assertEqual(response.status_code, 400)
        data["answers"] = json.dumps([row])
        key = self.client.post(self.url, data).json()["key"]
        self.assertEqual(self.client.post(self.url, data).json()["key"], key)
        data["answers"] = json.dumps([dict(row, answer="B")])
        self.assertEqual(self.client.post(self.url, data).status_code, 409)
        data["version"] = key["updated"]
        self.assertEqual(self.client.post(self.url, data).status_code, 200)

    def test_stale_score_does_not_replace_correction(self):
        data = dict(action="save_result", code="S1", score=1, maxScore=3)
        first = self.client.post(self.url, data).json()["results"][0]
        data.update(score=2, version=first["updated"])
        self.assertEqual(self.client.post(self.url, data).status_code, 200)
        self.assertEqual(self.client.post(self.url, dict(data, score=0)).status_code, 409)
        self.assertEqual(self.client.get(self.url).json()["results"][0]["score"], 2)
