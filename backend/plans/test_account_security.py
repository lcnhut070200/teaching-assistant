from datetime import timedelta
from hashlib import sha256
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase, Client
from django.utils import timezone

from .models import AdminActivation, TeacherRecovery, TeacherRecord
from .operator_auth import totp


class AccountSecurityTests(TestCase):
    password = "Synthetic-9523-example"

    def setUp(self):
        self.user = get_user_model().objects.create_user("example", password=self.password)

    def post(self, action, **kwargs):
        return self.client.post("/api/session/", {"action": action, **kwargs})

    def issue(self):
        return call_command("activate_admin", stdout=StringIO())

    def test_activation(self):
        first = self.issue()
        token = self.issue()
        self.assertEqual(self.post("activate", token=first, password=self.password).status_code, 400)
        self.assertEqual(self.post("activate", token=token, password="x").status_code, 400)
        self.assertFalse(AdminActivation.objects.get().user.is_active)
        self.assertTrue(self.post("activate", token=token, password=self.password).json()["staff"])
        self.assertIn("operator_setup", self.client.session)
        self.client.logout()
        self.assertEqual(self.post("activate", token=token, password=self.password).status_code, 400)
        with self.assertRaises(CommandError):
            self.issue()
        self.assertTrue(self.post("admin-login", username="admin", password=self.password).json()["staff"])

    def test_expiry_and_teacher_exclusion(self):
        token = self.issue()
        AdminActivation.objects.update(expires=timezone.now())
        self.assertEqual(self.post("activate", token=token, password=self.password).status_code, 400)
        self.assertGreaterEqual(self.post("admin-login", username="example", password=self.password).status_code, 400)
        self.assertNotIn("_auth_user_id", self.client.session)
        self.assertEqual(self.post("security").status_code, 403)

    def test_password_change(self):
        other = Client()
        other.force_login(self.user)
        self.client.force_login(self.user)
        self.assertEqual(self.post("change", current="x", password=self.password+"a").status_code, 400)
        self.assertEqual(self.post("change", current=self.password, password=self.password+"a").status_code, 200)
        self.assertEqual(self.post("security").status_code, 200)
        self.assertIsNone(other.get("/api/session/").json()["user"])

    def link(self):
        self.client.force_login(self.user)
        self.assertIn("secret", self.post("setup", current=self.password).json())
        key = TeacherRecovery(user=self.user, nonce=self.client.session["teacher_setup"]["nonce"])
        step = int(timezone.now().timestamp()) // 30
        code = totp(key, step-1)
        self.assertTrue(self.post("confirm", code=code).json()["enabled"])
        return code, totp(key, step)

    def test_recover(self):
        old, new = self.link()
        self.client.logout()
        def recover(code):
            return self.post("recover", username="example", code=code, password=self.password+"a")
        self.assertEqual(recover(old).status_code, 400)
        self.assertEqual(recover(new).status_code, 200)
        self.assertTrue(self.post("security").json()["enabled"])
        self.assertEqual(recover(new).status_code, 400)

    def test_lockout_and_fallback(self):
        _, code = self.link()
        TeacherRecord.objects.create(teacher=self.user, reset_digest=sha256(b"backup").hexdigest(),
                                     reset_until=timezone.now()+timedelta(minutes=15))
        self.client.logout()
        for value in ["bad"]*5 + [code]:
            self.assertEqual(self.post("recover", username="example", code=value,
                                       password=self.password+"b").status_code, 400)
        self.assertEqual(self.post("reset", username="example", code="backup",
                                   password=self.password+"b").status_code, 200)
        self.assertFalse(self.post("security").json()["enabled"])

    def test_disable(self):
        _, code = self.link()
        self.assertEqual(self.post("disable", current="bad", code=code).status_code, 400)
        self.assertFalse(self.post("disable", current=self.password, code=code).json()["enabled"])
