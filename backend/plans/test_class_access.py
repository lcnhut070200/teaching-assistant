from django.contrib.auth import get_user_model
from django.test import Client, TestCase

from .models import AcademicYear, StudentRoster


class ClassAccessTest(TestCase):
    path = "/api/years/2026/class-access/?class=4A"
    assignments = "/api/years/2026/assignments/?class=4A"

    def setUp(self):
        self.owner = get_user_model().objects.create_user("teacher")
        self.year = AcademicYear.objects.create(
            teacher=self.owner, start=2026, targets={"4A": 0}, schedule=[]
        )
        self.client.force_login(self.owner)

    def test_personal_link_only_for_exact_active_member(self):
        roster = StudentRoster.objects.create(year=self.year, class_code="4A")
        pupil = roster.students.create(student_code="001", display_name="An")
        body = {"student": "001", "studentId": pupil.pk}
        self.assertEqual(Client().post(self.path, body).status_code, 401)
        self.assertEqual(self.client.post(self.path, body | {"studentId": 0}).status_code, 400)
        personal = self.client.post(self.path, body).json()
        self.assertEqual(personal["token"], self.client.get(self.assignments).json()["credentials"][0]["token"])
        self.assertEqual(self.client.post(self.path).json(), {"join": personal["join"]})
        pupil.active = False
        pupil.save()
        self.assertEqual(self.client.post(self.path, body).status_code, 400)

    def test_empty_class_and_read_only_access(self):
        self.assertEqual(self.client.get(self.path).status_code, 405)
        self.assertFalse(StudentRoster.objects.exists())
        response = self.client.post(self.path)
        self.assertIn("no-store", response["Cache-Control"])
        join = response.json()["join"]
        self.assertTrue(join)
        self.assertEqual(self.client.post(self.path).json(), {"join": join})
        roster = StudentRoster.objects.get()
        self.assertFalse(roster.students.exists())
        self.assertEqual(roster.version, 0)
        guest = Client()
        read = guest.post("/api/work/", {"action": "read", "join": join})
        self.assertEqual(read.json()["classCode"], "4A")
        submit = guest.post("/api/work/", {"action": "submit", "join": join})
        self.assertEqual(submit.status_code, 403)

    def test_reuse_and_rotation_without_private_pupil_data(self):
        roster = StudentRoster.objects.create(year=self.year, class_code="4A")
        roster.students.create(student_code="001", display_name="An")
        shared = self.client.post(self.path).json()
        old = self.client.get(self.assignments).json()
        self.assertTrue(old["join"])
        self.assertEqual(shared, {"join": old["join"]})
        rotated = self.client.post(self.assignments, {"action": "rotate"}).json()
        self.assertNotEqual(old["join"], rotated["join"])
        self.assertEqual(self.client.post(self.path).json(), {"join": rotated["join"]})
        self.assertEqual(Client().post("/api/work/", {"action": "read", **shared}).status_code, 404)

    def test_teacher_year_and_active_class_scope(self):
        self.assertEqual(Client().post(self.path).status_code, 401)
        self.assertEqual(self.client.post(self.path.replace("4A", "3B")).status_code, 400)
        self.assertEqual(self.client.post(self.path.replace("2026", "2025")).status_code, 400)
        self.assertFalse(StudentRoster.objects.exists())
        original = self.client.post(self.path).json()
        self.year.targets = {}
        self.year.save(update_fields=["targets"])
        self.assertEqual(self.client.post(self.path).status_code, 400)
        other = get_user_model().objects.create_user("other")
        self.client.force_login(other)
        self.assertEqual(self.client.post(self.path).status_code, 400)
        AcademicYear.objects.create(teacher=other, start=2026, targets={"4A": 1}, schedule=[])
        self.assertNotEqual(self.client.post(self.path).json(), original)
