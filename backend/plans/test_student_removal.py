from django.contrib.auth import get_user_model
from django.test import Client, TestCase

from .classroom import credential
from .models import AcademicYear, StudentAnswer


class StudentRemovalTests(TestCase):
    path = "/api/years/2026/students/?class=4A"

    def setUp(self):
        teacher = get_user_model().objects.create_user("teacher")
        self.client.force_login(teacher)
        year = AcademicYear.objects.create(
            teacher=teacher, start=2026, targets={"4A": 1, "4B": 1}, schedule=[]
        )
        roster = self.roster = year.studentroster_set.create(
            class_code="4A", join_code="sample", version=1
        )
        self.a = roster.students.create(student_code="01", display_name="An")
        self.b = roster.students.create(student_code="02", display_name="An")
        task = roster.studentassignment_set.create(title="Demo", prompt="Read")
        self.answer = task.answers.create(student=self.a, answer="Read")
        self.request = dict(action="remove", student_code="01", approved="yes", version=1)

    def test_remove_and_undo(self):
        response = self.client.post(self.path, self.request).json()
        self.assertEqual([s["code"] for s in response["students"]], ["02"])
        self.assertTrue(response["canUndo"])
        for student, expected in [(self.a, 403), (self.b, 200)]:
            result = Client().post(
                "/api/work/",
                dict(join="sample", token=credential(self.roster, student), action="read"),
            )
            self.assertEqual(result.status_code, expected)
        restored = self.client.post(
            self.path, dict(action="undo", version=response["version"])
        ).json()
        self.assertEqual(len(restored["students"]), 2)
        self.a.refresh_from_db()
        self.assertTrue(self.a.active)
        self.assertEqual(self.answer.student_id, StudentAnswer.objects.get().student_id)

    def test_requires_correct_class_approval_version_and_existing_student(self):
        for changes in [dict(approved=""), dict(version=0), dict(student_code="03")]:
            self.assertEqual(self.client.post(self.path, self.request | changes).status_code, 400)
        self.assertEqual(self.client.post(self.path[:-1]+"B", self.request).status_code, 400)
        self.client.force_login(get_user_model().objects.create_user("other"))
        self.assertEqual(self.client.post(self.path, self.request).status_code, 400)
        self.assertEqual(self.roster.students.filter(active=True).count(), 2)
        self.assertFalse(self.roster.studentimport_set.exists())

    def test_history_survives_another_import_and_undo(self):
        self.client.post(self.path, self.request)
        self.assertEqual(self.client.post(self.path, self.request).status_code, 400)
        preview = self.client.post(self.path, dict(action="preview", name="Mai")).json()
        data = self.client.post(
            self.path, dict(action="confirm", token=preview["token"], approved="yes")
        ).json()
        self.client.post(self.path, dict(action="undo", version=data["version"]))
        self.a.refresh_from_db()
        self.assertFalse(self.a.active)
        self.assertTrue(StudentAnswer.objects.filter(pk=self.answer.pk).exists())
