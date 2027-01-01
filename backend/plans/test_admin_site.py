from datetime import timedelta
from io import StringIO
import time

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import Client, TestCase, override_settings
from django.utils import timezone

from .operator_auth import provision, totp

PROOF = "fixture-only" * 4
SESSION = "/api/session/"
PORTAL = "/api/admin/"


@override_settings(CLOUD_RUN_APP=True, ADMIN_PROXY_SECRET=PROOF,
                   SESSION_COOKIE_NAME="__Host-sessionid", CSRF_COOKIE_NAME="__Host-csrftoken",
                   SESSION_COOKIE_SECURE=True, CSRF_COOKIE_SECURE=True)
class AdminSiteTests(TestCase):
    def setUp(self):
        self.admin = Client(HTTP_X_LENLOP_ADMIN=PROOF)
        self.password = "Synthetic-test-293"
        self.teacher = get_user_model().objects.create_user("teacher", password=self.password)
        self.staff = get_user_model().objects.create_user("staff", password=self.password, is_staff=True)
        provision(self.staff)

    def login(self, client, user, action):
        return client.post(SESSION, {"username": user.username, "password": self.password,
                                     "action": action}, secure=True)

    def test_hosts_and_roles(self):
        for headers in ({}, {"HTTP_X_LENLOP_ADMIN": "bad"}, {"HTTP_X_FORWARDED_HOST": "admin.lenlop.dpdns.org"}):
            self.assertEqual(self.client.get(PORTAL, **headers).status_code, 403)
        self.assertEqual(self.admin.get("/api/years/").status_code, 403)
        self.assertEqual(self.login(self.client, self.staff, "login").status_code, 401)
        self.assertEqual(self.login(self.client, self.staff, "admin-login").status_code, 403)
        self.assertEqual(self.login(self.admin, self.teacher, "admin-login").status_code, 401)
        for action in ("profile", "login", "register", "reset", "recover", "setup", "security"):
            self.assertEqual(self.admin.post(SESSION, {"action": action}).status_code, 403)
        self.assertEqual(self.login(self.client, self.teacher, "login").status_code, 200)
        self.admin.cookies = self.client.cookies.copy()
        self.assertEqual(self.admin.get(SESSION).status_code, 403)

    def test_factor_session_and_cookie_scope(self):
        response = self.login(self.admin, self.staff, "admin-login")
        self.assertEqual(response.status_code, 200)
        for name in ("__Host-csrftoken", "__Host-sessionid"):
            cookie = response.cookies[name]
            self.assertEqual(cookie["domain"], "")
            self.assertEqual(cookie["path"], "/")
            self.assertTrue(cookie["secure"])
        self.assertTrue(response.cookies["__Host-sessionid"]["httponly"])
        self.assertEqual(self.admin.get(PORTAL).json(), {"verify": True})
        code = totp(self.staff.operatorkey, int(time.time()) // 30)
        self.assertTrue(self.admin.post(PORTAL, {"action": "verify", "otp": code}).json()["ok"])
        self.assertLessEqual(self.admin.session.get_expiry_date(), timezone.now()+timedelta(minutes=30))
        self.assertIn("accounts", self.admin.get(PORTAL).json())
        self.client.cookies = self.admin.cookies.copy()
        self.assertEqual(self.client.get(SESSION).status_code, 403)
        self.assertEqual(self.client.get(PORTAL).status_code, 403)
        self.assertEqual(self.admin.post(SESSION, {"action": "logout"}).status_code, 200)
        self.assertEqual(self.admin.get(PORTAL).status_code, 403)

    def test_activation_only_from_admin(self):
        token = call_command("activate_admin", stdout=StringIO())
        data = {"action": "activate", "password": self.password, "token": token}
        self.assertEqual(self.client.post(SESSION, data).status_code, 403)
        self.assertEqual(self.admin.post(SESSION, data).status_code, 200)
        self.assertTrue(self.admin.get(PORTAL).json()["verify"])
