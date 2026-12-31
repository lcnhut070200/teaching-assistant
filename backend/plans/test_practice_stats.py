from io import BytesIO

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from openpyxl import load_workbook

from .models import AcademicYear, StudentRoster


class PracticeStatsTest(TestCase):
    def setUp(self):
        user = get_user_model().objects.create_user("stats")
        year = AcademicYear.objects.create(teacher=user, start=2026, targets={"4A": 1}, schedule=[])
        roster = StudentRoster.objects.create(year=year, class_code="4A", join_code="demo")
        self.pupil = roster.students.create(display_name="=2+2", student_code="S1")
        roster.students.create(display_name="Bình", student_code="S2")
        self.item = roster.practice_sets.create(status="published", title="Test")
        self.question = self.item.questions.create(position=1, points=2, kind="single_choice", prompt="Test?")
        self.url = f"/api/years/2026/practice/{self.item.pk}/stats/"
        self.client.force_login(user)

    def test_latest_score_and_first_answer(self):
        for score in [0, 2, 0, 2]:
            attempt = self.item.attempts.create(student=self.pupil, submitted=timezone.now(), score=score, max_score=2)
            attempt.answers.create(question=self.question, selected=[1], awarded=score)
        data = self.client.get(self.url).json()
        self.assertEqual((data["totalStudents"], data["completed"], data["attempts"]), (2, 1, 4))
        self.assertEqual(data["average"], 10)
        self.assertEqual(data["students"][0]["change"], 10)
        self.assertEqual(data["questions"][0]["accuracy"], 0)
        self.assertEqual(data["questions"][0]["answered"], 1)
        book = load_workbook(BytesIO(self.client.get(self.url + "?download=1").content))
        self.assertEqual(book.active["C2"].data_type, "s")
        self.assertEqual(book.active.max_row, 3)
        self.assertEqual(len(book.sheetnames), 2)

    def test_empty_private_and_draft(self):
        self.assertIsNone(self.client.get(self.url).json()["average"])
        self.item.status = "draft"
        self.item.save()
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.item.status = "closed"
        self.item.save()
        self.client.force_login(get_user_model().objects.create_user("other"))
        self.assertEqual(self.client.get(self.url + "?download=1").status_code, 404)
