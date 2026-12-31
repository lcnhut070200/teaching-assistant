from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone

from .models import AcademicYear, PracticeSet, QuestionDraft, StudentRoster


class PracticeLifecycleTest(TestCase):
    url = "/api/years/2026/practice/"

    def setUp(self):
        self.teacher = get_user_model().objects.create_user("life-teacher")
        self.client.force_login(self.teacher)

    def make_set(self):
        year = AcademicYear.objects.create(
            teacher=self.teacher, start=2026, targets={"4A": 1, "4B": 1}, schedule=[]
        )
        roster = StudentRoster.objects.create(year=year, class_code="4A", join_code="life")
        return PracticeSet.objects.create(roster=roster, title="Review", status="published")

    def change(self, item, action, **extra):
        return self.client.post(self.url, {"action": action, "id": item.pk, **extra})

    def test_delete_private_draft_without_year(self):
        draft = QuestionDraft.objects.create(teacher=self.teacher, mode="practice", title="Private")
        other = get_user_model().objects.create_user("another")
        data = {"action": "deleteDraft", "draftId": draft.pk}
        self.client.force_login(other)
        self.assertEqual(self.client.post(self.url, data).status_code, 400)
        self.client.force_login(self.teacher)
        self.assertEqual(self.client.post(self.url, {"action": "deleteDraft"}).status_code, 400)
        self.assertEqual(self.client.post(self.url, data).json()["sets"], [])
        self.assertFalse(QuestionDraft.objects.exists())

    def test_close_rename_and_reopen_with_history(self):
        item = self.make_set()
        student = item.roster.students.create(student_code="S1", display_name="One")
        item.attempts.create(student=student, submitted=timezone.now())
        self.assertEqual(self.change(item, "delete").status_code, 400)
        self.assertEqual(self.change(item, "close").status_code, 200)
        self.assertEqual(self.change(item, "delete").status_code, 400)
        self.assertEqual(self.change(item, "rename", title=" ").status_code, 400)
        result = self.change(item, "rename", title="  New  ", instructions="Help")
        self.assertEqual(result.status_code, 200)
        self.assertEqual(self.change(item, "reopen").status_code, 200)
        item.refresh_from_db()
        self.assertEqual((item.title, item.instructions, item.status), ("New", "Help", "published"))
        self.assertEqual(item.attempts.count(), 1)

    def test_expired_and_empty(self):
        item = self.make_set()
        self.assertEqual(self.change(item, "reopen").status_code, 400)
        item.status = "closed"
        item.due_at = timezone.now() - timedelta(minutes=1)
        item.save()
        self.assertEqual(self.change(item, "reopen").status_code, 400)
        self.assertEqual(self.change(item, "delete").json()["sets"], [])
        self.assertFalse(PracticeSet.objects.exists())

    def test_other_teacher_and_year_cannot_modify_practice_sets(self):
        item = self.make_set()
        other = get_user_model().objects.create_user("another")
        AcademicYear.objects.create(teacher=other, start=2026, targets={"4A": 1}, schedule=[])
        AcademicYear.objects.create(teacher=self.teacher, start=2027, targets={"4A": 1}, schedule=[])
        for url in [self.url + "?class=4B", "/api/years/2027/practice/"]:
            response = self.client.post(url, {"action": "delete", "id": item.pk})
            self.assertEqual(response.status_code, 404)
        self.client.force_login(other)
        for action in ["rename", "delete", "reopen"]:
            self.assertEqual(self.change(item, action, title="Other").status_code, 404)
        self.assertTrue(PracticeSet.objects.filter(pk=item.pk, title="Review").exists())
