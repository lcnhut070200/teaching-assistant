import time
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from hashlib import sha256
from threading import Barrier
from unittest import skipUnless
from unittest.mock import Mock, patch

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.db import connection, connections
from django.test import Client, TestCase, TransactionTestCase
from django.utils import timezone

from .accounts import TERMS_VERSION
from .models import (AcademicYear, AccountEvent, Invitation, Redemption, Student,
                     StudentRoster, SupportEntry)
from .operator_auth import pending_key, provision, totp

User = get_user_model()
PORTAL = "/api/admin/"
SESSION = "/api/session/"
SUPPORT = "/api/support/"


def registration(code, name):
    return dict(action="register", code=code, username=name,
                consent=TERMS_VERSION, password="Sample-Password-9812!")


class AdminUsernameTests(TestCase):
    def create(self, answer):
        terminal = Mock()
        terminal.isatty.return_value = True
        with (
            patch("getpass.getuser", side_effect=AssertionError("OS login requested")),
            patch("builtins.input", side_effect=[answer, ""]) as prompt,
            patch("getpass.getpass", return_value="Example-Test-43572!"),
        ):
            call_command("createsuperuser", stdin=terminal, verbosity=0)
        return prompt.call_args_list[0].args[0]

    def test_blank_username_uses_admin(self):
        self.assertIn("'admin'", self.create(""))
        self.assertTrue(User.objects.get(username="admin").is_superuser)

    def test_taken_default_requires_another_name(self):
        existing = User.objects.create_user("admin")
        self.assertNotIn("'admin'", self.create("other-admin"))
        existing.refresh_from_db()
        self.assertFalse(existing.is_staff)
        self.assertTrue(User.objects.get(username="other-admin").is_superuser)


class AdministrationTests(TestCase):
    def setUp(self):
        self.teacher = User.objects.create_user("demo")
        self.admin = User.objects.create_user("staff", is_staff=True)
        self.root = User.objects.create_user("root", is_staff=True, is_superuser=True)
        self.teacher_client = Client()
        self.teacher_client.force_login(self.teacher)

    def access(self, user):
        provision(user)
        self.client.force_login(user)
        otp = totp(user.operatorkey, int(time.time()) // 30)
        self.assertEqual(self.client.get(PORTAL).json(), {"verify": True})
        self.assertEqual(self.client.post(PORTAL, {"action": "verify", "otp": otp}).status_code, 200)
        return otp

    def post(self, action, **data):
        return self.client.post(PORTAL, {"action": action, **data})

    def start_setup(self, client):
        self.admin.set_password("setup-only")
        self.admin.save()
        response = client.post(SESSION, dict(action="login", username="staff", password="setup-only"))
        self.assertEqual(response.status_code, 200)
        response = client.get(PORTAL)
        self.assertIn("no-store", response["Cache-Control"])
        self.assertNotIn("accounts", response.json())
        return response.json()["setup"]["secret"]

    def test_local_first_cli_key_can_be_scanned_after_login(self):
        expected = provision(self.admin)
        self.admin.set_password("setup-only")
        self.admin.save()
        local = Client(HTTP_HOST="localhost")
        credentials = dict(action="login", username="staff", password="setup-only")
        with self.settings(DEBUG=True, ALLOWED_HOSTS=["localhost"]):
            local.force_login(self.admin)
            self.assertEqual(local.get(PORTAL).json(), {"verify": True, "loginForSetup": True})
            local.post(SESSION, credentials)
            self.assertEqual(local.get(PORTAL).json()["setup"]["secret"], expected)
            with self.settings(DEBUG=False):
                self.assertEqual(local.get(PORTAL).json(), {"verify": True})
            code = totp(self.admin.operatorkey, int(time.time()) // 30)
            self.assertEqual(local.post(PORTAL, {"action":"enroll", "otp":code}).status_code, 200)
            local.logout()
            local.post(SESSION, credentials)
            self.assertEqual(local.get(PORTAL).json(), {"verify": True})
            provision(self.admin)
            local.post(SESSION, credentials)
            self.assertEqual(local.get(PORTAL).json(), {"verify": True})

    def test_first_enrollment(self):
        secret = self.start_setup(self.client)
        state = self.client.get(PORTAL)
        self.assertEqual(state.json()["setup"]["secret"], secret)
        self.assertFalse(User.objects.filter(pk=self.admin.pk, operatorkey__isnull=False).exists())
        self.assertEqual(self.post("create").status_code, 403)
        self.assertEqual(self.post("verify", otp="123456").status_code, 403)
        self.assertEqual(self.post("enroll", otp="bad").status_code, 400)
        key = pending_key(state.wsgi_request, self.admin)
        code = totp(key, int(time.time()) // 30)
        self.assertEqual(self.post("enroll", otp=code).status_code, 200)
        self.assertNotIn("operator_setup", self.client.session)
        self.assertIn("accounts", self.client.get(PORTAL).json())
        self.assertEqual(self.post("verify", otp=code).status_code, 400)
        self.client.logout()
        self.client.post(SESSION, dict(action="login", username="staff", password="setup-only"))
        self.assertEqual(self.client.get(PORTAL).json(), {"verify": True})
        self.assertEqual(self.post("enroll", otp=code).status_code, 401)
        self.assertEqual(self.admin.operatorkey.nonce, key.nonce)

    def test_pending_setup_expiry_and_limits(self):
        self.start_setup(self.client)
        session = self.client.session
        session["operator_setup"]["until"] = 1
        session.save()
        self.assertEqual(self.client.get(PORTAL).status_code, 403)
        self.assertEqual(self.post("enroll", otp="123456").status_code, 403)
        self.start_setup(self.client)
        for _ in range(4):
            self.assertEqual(self.post("enroll", otp="bad").status_code, 400)
        self.assertEqual(self.post("enroll", otp="bad").status_code, 403)
        self.assertNotIn("operator_setup", self.client.session)
        self.assertFalse(hasattr(self.admin, "operatorkey"))

    def test_pending_cannot_replace_provisioned_key(self):
        self.start_setup(self.client)
        key = pending_key(self.client.get(PORTAL).wsgi_request, self.admin)
        provision(self.admin)
        self.assertEqual(self.post("enroll", otp=totp(key, int(time.time()) // 30)).status_code, 401)
        self.assertNotEqual(self.admin.operatorkey.nonce, key.nonce)
        self.assertEqual(self.client.get(PORTAL).json(), {"verify": True})

    def test_access_factor_replay_and_rotation(self):
        self.assertEqual(self.client.get(PORTAL).status_code, 403)
        self.assertEqual(self.teacher_client.get(PORTAL).status_code, 403)
        self.client.force_login(self.admin)
        self.assertEqual(self.client.get(PORTAL).status_code, 403)
        otp = self.access(self.admin)
        self.assertEqual(self.post("verify", otp=otp).status_code, 400)
        provision(self.admin)
        self.assertEqual(self.post("create").status_code, 401)
        for _ in range(5):
            self.assertEqual(self.post("verify", otp="invalid").status_code, 400)
        self.admin.refresh_from_db()
        self.assertGreater(self.admin.operatorkey.blocked_until, timezone.now())

    def test_staff_scope_and_own_settings(self):
        for user in (self.admin, self.root):
            self.client.force_login(user)
            self.assertEqual(self.post("profile", displayName="Test").status_code, 403)
            self.access(user)
            self.assertTrue(self.client.get(SESSION).json()["staff"])
            for path in ("/api/years/2026/", "/api/years/2026/classes/",
                         "/api/exports/1/", SUPPORT, "/api/work/"):
                self.assertEqual(self.client.get(path).status_code, 403)
                self.assertEqual(self.client.post(path).status_code, 403)
            self.assertEqual(self.client.post(SESSION, {"action":"profile", "school":"X"}).status_code, 403)
            self.assertEqual(self.post("profile", displayName=" ").status_code, 400)
            self.assertEqual(self.post("profile", displayName="An", id=self.teacher.pk).status_code, 200)
            self.assertEqual(self.client.get(SESSION).json()["displayName"], "An")
            self.teacher.refresh_from_db()
            self.assertEqual(self.teacher.first_name, "")
            self.assertIsNone(self.client.post(SESSION, {"action":"logout"}).json()["user"])
        self.assertEqual(self.teacher_client.get("/api/years/2026/").status_code, 200)

    def test_roles(self):
        self.access(self.admin)
        for action in ("delete", "promote", "demote", "reset"):
            self.assertEqual(self.post(action, id=self.teacher.pk, confirm="demo").status_code, 403)
        self.assertEqual(self.post("lock", id=self.root.pk).status_code, 403)
        self.access(self.root)
        self.assertEqual(self.post("delete", id=self.root.pk, confirm="root").status_code, 403)
        self.assertEqual(self.post("promote", id=self.teacher.pk, confirm="demo").status_code, 200)
        self.assertEqual(self.teacher_client.get(PORTAL).status_code, 403)
        self.assertEqual(self.post("demote", id=self.teacher.pk, confirm="demo").status_code, 200)
        self.assertEqual(self.post("delete", id=self.teacher.pk, confirm="wrong").status_code, 400)

    def test_coupons_and_deletion(self):
        self.access(self.admin)
        self.assertEqual(self.post("create", uses=0).status_code, 400)
        code = self.post("create", uses=2, school="Group A").json()["secret"]
        invite = Invitation.objects.get()
        self.assertEqual(self.post("create", code=code).status_code, 400)
        self.assertEqual(self.post("disable", id=invite.pk).status_code, 200)
        client = Client()
        data = registration(code, "teacher1")
        self.assertEqual(client.post(SESSION, data).status_code, 400)
        self.post("enable", id=invite.pk)
        self.assertEqual(client.post(SESSION, data).status_code, 200)
        self.assertEqual(client.post(SESSION, data).status_code, 400)
        self.assertEqual(client.post(SESSION, registration(code, "teacher2")).status_code, 200)
        self.assertEqual(client.post(SESSION, registration(code, "teacher3")).status_code, 400)
        self.assertEqual(Redemption.objects.count(), 2)
        self.assertNotIn(code, self.client.get(PORTAL).content.decode())
        target = User.objects.get(username="teacher2")
        self.assertFalse(target.is_staff)
        self.assertEqual(target.teacherrecord.group, "Group A")
        self.access(self.root)
        self.assertEqual(self.post("delete", id=target.pk, confirm="teacher2").status_code, 200)
        self.assertFalse(User.objects.filter(pk=target.pk).exists())
        self.assertEqual(client.post(SESSION, registration(code, "teacher4")).status_code, 400)
        self.assertEqual(Redemption.objects.filter(teacher=None).count(), 1)

    def test_defaults_and_unlimited(self):
        self.access(self.admin)
        self.post("create")
        code = Invitation.objects.get()
        self.assertEqual(code.max_uses, 50)
        self.assertEqual((code.expires-timezone.now()).days, 89)
        raw = self.post("create", unlimited="yes").json()["secret"]
        unlimited = Invitation.objects.latest("pk")
        self.assertIsNone(unlimited.max_uses)
        unlimited.expires = timezone.now() - timedelta(days=1)
        unlimited.save()
        data = registration(raw, "new")
        self.assertEqual(Client().post(SESSION, data).status_code, 400)
        self.assertEqual(self.post("extend", id=unlimited.pk, days=2).status_code, 200)
        self.assertEqual(Client().post(SESSION, data).status_code, 200)
        unlimited.refresh_from_db()
        self.assertFalse(unlimited.used)

    def test_admin_csrf_required(self):
        client = Client(enforce_csrf_checks=True)
        client.force_login(self.root)
        self.assertEqual(client.post(PORTAL, {"action": "create"}).status_code, 403)

    def test_private_counts_and_support(self):
        self.access(self.admin)
        year = AcademicYear.objects.create(teacher=self.teacher, start=2026, schedule=[])
        roster = StudentRoster.objects.create(year=year, class_code="private-class")
        Student.objects.create(roster=roster, display_name="private-student", student_code="123")
        snapshot = self.client.get(PORTAL)
        self.assertNotIn(b"private-", snapshot.content)
        person = next(a for a in snapshot.json()["accounts"] if a["username"] == "demo")
        self.assertEqual((person["classes"], person["students"]), (1, 1))
        self.post("note", id=self.teacher.pk, message="private-note")
        self.assertEqual(self.teacher_client.post(SUPPORT, {"kind":"note", "message":"abc"}).status_code, 400)
        self.teacher_client.post(SUPPORT, {"kind":"bug", "message":"test"})
        ticket = SupportEntry.objects.get(kind="bug")
        self.post("reply", id=ticket.pk, message="ok")
        self.assertEqual(self.post("reply", id=ticket.pk, message="retry").status_code, 400)
        self.post("classify", id=self.teacher.pk, tags="x, y", group="A")
        another = Client()
        another.force_login(User.objects.create_user("other"))
        for scope, target in (("tag", "x"), ("group", "A")):
            self.assertEqual(self.post("announce", scope=scope, target=target,
                                       message="test", confirm=1).status_code, 400)
        self.assertEqual(another.get(SUPPORT).json()["entries"], [])
        inbox = self.teacher_client.get(SUPPORT).json()["entries"]
        self.assertEqual(len(inbox), 1)
        self.assertEqual(inbox[-1]["reply"], "ok")
        self.assertEqual(self.post("announce", scope="all", message="test", confirm=1).status_code, 400)
        self.assertEqual(self.post("announce", scope="all", message="test", confirm=2).status_code, 400)
        self.assertEqual(another.get(SUPPORT).json()["entries"], [])

    def test_delete_preserves_shared_files_and_other_teacher(self):
        from django.core.files.base import ContentFile
        from .models import Material
        self.access(self.root)
        owner = AcademicYear.objects.create(teacher=self.teacher, start=2026, schedule=[])
        other = AcademicYear.objects.create(teacher=self.admin, start=2026, schedule=[])
        keep = Material.objects.create(year=owner, key="ppct", source=ContentFile(b"keep", name="a"))
        remove = Material.objects.create(year=owner, key="unit", source=ContentFile(b"remove", name="b"))
        Material.objects.create(year=other, key="ppct", source=keep.source.name)
        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(self.post("delete", id=self.teacher.pk, confirm="demo").status_code, 200)
        self.assertTrue(keep.source.storage.exists(keep.source.name))
        self.assertFalse(remove.source.storage.exists(remove.source.name))
        self.assertTrue(AcademicYear.objects.filter(pk=other.pk).exists())
        keep.source.delete(save=False)

    def test_expiry_and_wrong_audience(self):
        self.access(self.root)
        self.assertEqual(self.post("announce", scope="all", message="test", confirm=1,
                                   recipients="9999").status_code, 400)
        self.assertFalse(SupportEntry.objects.exists())
        session = self.client.session
        session["operator_until"] = 1
        session.save()
        self.assertEqual(self.post("create").status_code, 401)
        self.assertFalse(Invitation.objects.exists())

    def test_reset_lock_logout(self):
        self.access(self.root)
        self.post("logout", id=self.teacher.pk)
        self.assertIsNone(self.teacher_client.get(SESSION).json()["user"])
        self.teacher_client.force_login(self.teacher)
        self.post("lock", id=self.teacher.pk)
        self.post("unlock", id=self.teacher.pk)
        self.assertIsNone(self.teacher_client.get(SESSION).json()["user"])
        code = self.post("reset", id=self.teacher.pk, confirm="demo").json()["secret"]
        body = dict(action="reset", username="demo", code=code, password="123")
        self.assertEqual(self.teacher_client.post(SESSION, body).status_code, 400)
        body.update(password="Teacher-Pass-78512!")
        self.assertEqual(self.teacher_client.post(SESSION, body).status_code, 200)
        self.assertEqual(Client().post(SESSION, body).status_code, 400)
        self.assertTrue(AccountEvent.objects.filter(action="Đặt lại mật khẩu").exists())


@skipUnless(connection.vendor == "postgresql", "Row lock test on PostgreSQL")
class RaceTest(TransactionTestCase):
    def test_last_slot(self):
        Invitation.objects.create(digest=sha256(b"fixture").hexdigest(),
                                  expires=timezone.now()+timedelta(days=1), max_uses=2, use_count=1)
        barrier = Barrier(2)

        def compete(name):
            try:
                barrier.wait(timeout=10)
                return Client().post(SESSION, registration("fixture", name)).status_code
            finally:
                connections.close_all()

        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(sorted(pool.map(compete, ["first", "second"])), [200, 400])
        self.assertEqual(Invitation.objects.get().use_count, 2)
        self.assertEqual(User.objects.count(), 1)
