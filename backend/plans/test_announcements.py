from uuid import uuid4

from django.contrib.auth import get_user_model
from django.test import Client, TestCase

from .classroom import credential
from .models import AcademicYear, StudentRoster


class AnnouncementTest(TestCase):
    url = "/api/years/2026/announcements/?class=4A"

    def setUp(self):
        for username in ("other", "teacher"):
            user = get_user_model().objects.create_user(username)
            self.year = AcademicYear.objects.create(
                teacher=user, start=2026, targets={"4A": 1, "4B": 1}, schedule=[]
            )
            self.roster = StudentRoster.objects.create(
                year=self.year, class_code="4A", join_code=username
            )
            self.student = self.roster.students.create(
                student_code="S1", display_name="An"
            )
        self.client.force_login(user)
        self.guest = Client()
        self.data = {
            "action": "publish",
            "title": "Ngày hội",
            "body": "Thứ sáu",
            "requestId": str(uuid4()),
        }

    def read(self, **kwargs):
        return self.guest.post(
            "/api/work/", {"join": "teacher", "action": "read", **kwargs}
        )

    def test_idempotent_publish_and_withdraw(self):
        first = self.client.post(self.url, self.data).json()
        self.assertEqual(self.client.post(self.url, self.data).json(), first)
        self.assertEqual(
            self.client.post(self.url, {**self.data, "body": "Changed"}).status_code,
            409,
        )
        self.assertEqual(self.roster.announcements.count(), 1)
        item = first["announcements"][0]
        self.assertIsNone(item.pop("withdrawnAt"))
        self.assertEqual(set(item), {"id", "title", "body", "publishedAt"})
        self.assertEqual(self.read().json()["announcements"], [item])
        token = credential(self.roster, self.student)
        self.assertEqual(self.read(token=token).json()["announcements"], [item])
        withdraw = {"action": "withdraw", "id": item["id"]}
        history = self.client.post(self.url, withdraw).json()
        self.assertTrue(history["announcements"][0]["withdrawnAt"])
        self.assertEqual(self.client.post(self.url, withdraw).json(), history)
        self.assertEqual(self.client.post(self.url, self.data).json(), history)
        self.assertEqual(self.read().json()["announcements"], [])
        self.assertEqual(self.read(token=token).json()["announcements"], [])

    def test_scoped_to_teacher_and_class(self):
        self.assertEqual(self.guest.post(self.url, self.data).status_code, 401)
        item = self.client.post(self.url, self.data).json()["announcements"][0]
        withdraw = {"action": "withdraw", "id": item["id"]}
        StudentRoster.objects.create(
            year=self.year, class_code="4B", join_code="other-class"
        )
        self.assertEqual(
            self.client.post(self.url.replace("4A", "4B"), withdraw).status_code, 404
        )
        self.assertEqual(self.read(join="other-class").json()["announcements"], [])
        self.client.force_login(get_user_model().objects.get(username="other"))
        self.assertEqual(self.client.get(self.url).json()["announcements"], [])
        self.assertEqual(self.client.post(self.url, withdraw).status_code, 404)
        self.assertEqual(len(self.read().json()["announcements"]), 1)

    def test_rotation_clear_and_removed_class(self):
        self.client.post(self.url, self.data)
        self.assertEqual(self.read(token="wrong").status_code, 403)
        self.client.post("/api/years/2026/assignments/?class=4A", {"action": "rotate"})
        self.assertEqual(self.read().status_code, 404)
        self.roster.refresh_from_db()
        join = self.roster.join_code
        self.assertEqual(len(self.read(join=join).json()["announcements"]), 1)
        self.client.post(
            "/api/years/2026/students/?class=4A",
            {"action": "clear", "version": self.roster.version},
        )
        self.assertFalse(self.roster.announcements.exists())
        self.roster.refresh_from_db()
        self.year.targets = {}
        self.year.save()
        self.assertEqual(self.read(join=self.roster.join_code).status_code, 404)
        self.assertEqual(self.client.post(self.url, self.data).status_code, 400)

    def test_invalid_input(self):
        for fields in (
            {"requestId": ""},
            {"requestId": "invalid"},
            {"title": " "},
            {"body": "x" * 5001},
            {"action": "edit"},
        ):
            self.assertEqual(
                self.client.post(self.url, {**self.data, **fields}).status_code, 400
            )
        self.assertFalse(self.roster.announcements.exists())
