import json
import time
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from unittest import skipUnless
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import connection, connections
from django.test import Client, TestCase, TransactionTestCase

from .models import AccountEvent, Notice, NoticeDelivery, TeacherRecord, SchoolGroup
from .operator_auth import provision, totp

User = get_user_model()
ADMIN = "/api/admin/"
INBOX = "/api/support/?notices=list"


class NoticeTests(TestCase):
    def setUp(self):
        self.root = User.objects.create_superuser("operator")
        self.teacher = User.objects.create_user("first")
        self.other = User.objects.create_user("second")
        self.reader = Client()
        self.reader.force_login(self.teacher)
        self.login(self.root)

    def login(self, user):
        provision(user)
        self.client.force_login(user)
        otp = totp(user.operatorkey, int(time.time()) // 30)
        self.assertEqual(self.post("verify", otp=otp).status_code, 200)

    def post(self, action, **data):
        return self.client.post(ADMIN, dict(action=action, **data))

    def preview(self, **fields):
        return self.post("preview", **dict({"title": "Thông tin", "body": "Nội dung",
                         "recipients": json.dumps([self.teacher.pk])}, **fields))

    def send(self, data):
        return self.post("send", id=data["id"], preview=data["preview"])

    def test_access(self):
        self.assertEqual(Client().get(INBOX).status_code, 401)
        self.assertEqual(self.client.get(INBOX).status_code, 403)
        self.assertEqual(self.reader.post(ADMIN, {"action": "send"}).status_code, 403)
        self.login(User.objects.create_user("staff", is_staff=True))
        self.assertIsNone(self.client.get(ADMIN).json()["notices"])
        for action in ("preview", "draft", "send", "recall"):
            self.assertEqual(self.post(action).status_code, 403)

    def test_draft_and_stale_preview(self):
        draft = self.post("draft", title="Nháp").json()
        self.assertEqual(self.client.get(ADMIN).json()["notices"]["draft"]["title"], "Nháp")
        self.assertEqual(self.reader.get(INBOX).json()["items"], [])
        self.assertEqual(self.preview().status_code, 409)
        first = self.preview(**draft).json()
        self.assertEqual(self.preview(**draft).status_code, 409)
        second = self.preview(id=first["id"], version=first["version"], title="Sửa").json()
        self.assertEqual(self.send(first).status_code, 409)
        self.assertFalse(NoticeDelivery.objects.exists())
        self.assertEqual(self.send(second).status_code, 200)

    def test_recipient_checks(self):
        for raw in ["null", "[]", "[true]", "{}", "bad", "[-1]"]:
            self.assertEqual(self.preview(recipients=raw).status_code, 400)
        for wrong in [self.root, User.objects.create_user("locked", is_active=False)]:
            self.assertEqual(self.preview(recipients=json.dumps([wrong.pk])).status_code, 409)
        data = self.preview().json()
        self.assertEqual(self.post("send", id=data["id"], preview="invalid").status_code, 409)
        with patch("django.core.signing.time.time", return_value=time.time()+620):
            self.assertEqual(self.send(data).status_code, 409)
        self.teacher.is_active = False
        self.teacher.save()
        self.assertEqual(self.send(data).status_code, 409)
        self.assertFalse(NoticeDelivery.objects.exists())

    def test_group_and_tag_changes_require_review(self):
        for teacher, label in [(self.teacher,"An Bình"), (self.other," an   BÌNH ")]:
            self.assertEqual(self.post("classify", id=teacher.pk, group=label, tags="A,A,B").status_code, 200)
        self.assertEqual(SchoolGroup.objects.count(), 1)
        self.assertEqual(TeacherRecord.objects.get(teacher=self.teacher).tags, ["A", "B"])
        data = self.preview().json()
        self.post("classify", id=self.teacher.pk, group="Phường khác", tags="B")
        self.assertEqual(self.send(data).status_code, 409)
        self.assertFalse(NoticeDelivery.objects.exists())

    def test_only_selected_recipients_and_no_future_members(self):
        people = [self.teacher, self.other]
        for teacher in people:
            self.post("classify", id=teacher.pk, group="Thử nghiệm")
        data = self.preview(recipients=json.dumps([t.pk for t in people])).json()
        late = User.objects.create_user("late")
        self.post("classify", id=late.pk, group="Thử nghiệm")
        self.assertEqual(self.send(data).status_code, 200)
        self.assertCountEqual(NoticeDelivery.objects.values_list("teacher_id", flat=True),
                              [t.pk for t in people])
        self.assertEqual(self.post("draft", id=data["id"], version=data["version"],
                                   title="Thay đổi").status_code, 409)

    def test_send_read_and_recall(self):
        ids = [self.teacher.pk] * 2
        data = self.preview(recipients=json.dumps(ids)).json()
        self.assertEqual(len(data["recipients"]), 1)
        self.assertEqual(self.send(data).status_code, 200)
        self.assertTrue(self.send(data).json()["alreadySent"])
        self.assertEqual(AccountEvent.objects.filter(action="Gửi thông báo").count(), 1)
        self.assertEqual(Notice.objects.get().selection, [])
        delivery = NoticeDelivery.objects.get()
        self.assertEqual(self.reader.get("/api/support/?notices=count").json()["unread"], 1)
        outsider = Client()
        outsider.force_login(self.other)
        self.assertEqual(outsider.get(INBOX).json()["items"], [])
        self.assertEqual(outsider.post(INBOX, {"read": delivery.pk}).status_code, 404)
        self.assertEqual(self.reader.get("/api/support/").json()["entries"], [])
        for _ in range(2):
            items = self.reader.post(INBOX, {"read": delivery.pk}).json()["items"]
            self.assertEqual(items[0]["notice__body"], "Nội dung")
            self.assertIsNotNone(items[0]["read_at"])
        summary = self.client.get(ADMIN).json()["notices"]
        self.assertIsNone(summary["draft"])
        self.assertEqual(summary["history"][0]["reads"], 1)
        self.assertEqual(self.post("recall", id=data["id"]).status_code, 400)
        for _ in range(2):
            self.assertEqual(self.post("recall", id=data["id"], confirm=data["id"]).status_code, 200)
        self.assertEqual(Notice.objects.get().recipient_count, 1)
        self.assertEqual(AccountEvent.objects.filter(action="Thu hồi thông báo").count(), 1)
        self.assertEqual(self.reader.get(INBOX).json()["items"], [])
        self.assertEqual(self.reader.post(INBOX, {"read": delivery.pk}).status_code, 404)


@skipUnless(connection.vendor == "postgresql", "Requires row locking")
class ConcurrentDeliveryTests(TransactionTestCase):
    def test_two_concurrent_confirmations_create_one_delivery(self):
        teacher = User.objects.create_user("fixture")
        admin = User.objects.create_superuser("admin")
        provision(admin)
        self.client.force_login(admin)
        otp = totp(admin.operatorkey, int(time.time()) // 30)
        self.assertEqual(self.client.post(ADMIN, {"action": "verify", "otp": otp}).status_code, 200)
        preview = self.client.post(ADMIN, {"action": "preview", "title": "Một lần",
                                   "body": "Tin thử", "recipients": json.dumps([teacher.pk])}).json()
        barrier = Barrier(2)

        def send(_):
            try:
                browser = Client()
                browser.cookies = self.client.cookies.copy()
                barrier.wait(timeout=10)
                response = browser.post(ADMIN, {"action": "send", "id": preview["id"],
                                                "preview": preview["preview"]})
                return response.status_code, response.json().get("alreadySent", False)
            finally:
                connections.close_all()

        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(sorted(pool.map(send, range(2))), [(200, False), (200, True)])
        self.assertEqual(NoticeDelivery.objects.count(), 1)
        self.assertEqual(AccountEvent.objects.filter(action="Gửi thông báo").count(), 1)
