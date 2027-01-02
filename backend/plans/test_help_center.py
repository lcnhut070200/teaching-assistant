from urllib.parse import urlsplit

from django.contrib.auth import get_user_model
from django.test import TestCase

from .help_center import GUIDES
from .models import AcademicYear


class HelpCenterTests(TestCase):
    base = "/api/years/2026/"

    def setUp(self):
        self.teacher = get_user_model().objects.create_user("guide-demo")
        self.client.force_login(self.teacher)

    def ask(self, q):
        response = self.client.post(self.base + "chat/", {"message": q, "week": 9})
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def test_catalog_and_illustrations(self):
        items = self.client.get(self.base + "help/").json()["items"]
        self.assertEqual(len(items), len(GUIDES))
        self.assertNotIn("paper", GUIDES)
        for item in items:
            with self.subTest(topic=item["id"]):
                self.assertGreaterEqual(len(item["steps"]), 3)
                self.assertIn("year=2026", item["target"]["url"])
                result = self.client.get(item["image"])
                self.assertEqual(result.status_code, 200)
                self.assertEqual(result["Content-Type"], "image/png")
                self.assertTrue(b"".join(result.streaming_content).startswith(b"\x89PNG"))
        self.assertEqual(self.client.get(self.base + "help/unknown/image/").status_code, 404)
        self.assertEqual(self.client.post(self.base + "help/").status_code, 405)
        self.client.logout()
        for path in ("help/", "help/settings/image/"):
            self.assertEqual(self.client.get(self.base + path).status_code, 401)

    def test_help_without_setup(self):
        for question, topic in (
            ("Làm sao để tạo đề thi?", "assessments"),
            ("Tạo bài kiểm tra như thế nào?", "assessments"),
            ("cach lap thoi khoa bieu", "timetable"),
            ("Hướng dẫn nhập học sinh từ Excel", "students"),
            ("Tôi muốn biết cách xuất báo giảng", "export"),
            ("Cách tải PPCT", "files"),
            ("Hướng dẫn tạo lớp học", "classes"),
            ("Cách khôi phục lớp đã lưu trữ", "classes"),
            ("Cách giao bài cho học sinh?", "assign"),
            ("Cách xem kết quả thi?", "results"),
            ("Hướng dẫn sử dụng chatbot", "assistant"),
            ("Cách tạo bộ đề ôn tập", "practice"),
            ("Cách cộng điểm khi giao bài ôn tập", "notebook"),
            ("Gọi học sinh trả bài như thế nào?", "notebook"),
            ("Cách điểm danh lớp chủ nhiệm", "homeroom"),
            ("Cách thiết lập năm học", "settings"),
            ("Lỗi thường gặp", "issues"),
        ):
            with self.subTest(question=question):
                answer = self.ask(question)
                self.assertEqual(answer["tool"], "help")
                self.assertNotIn("summary", answer)
                self.assertIn(GUIDES[topic]["steps"][0], answer["message"])
                self.assertEqual(answer["details"][0]["url"], f"/help/{topic}?year=2026")
                self.assertEqual(len(answer["details"]), 2)
        self.assertEqual(self.ask("Hướng dẫn sử dụng")["details"][0]["url"], "/help?year=2026")
        self.assertFalse(AcademicYear.objects.exists())

    def test_context_and_missing_setup(self):
        self.assertEqual(self.ask("TKB hôm nay")["details"][-1]["url"], "/help/settings?year=2026")
        self.assertIn("/settings?", self.ask("Cách thêm học sinh")["details"][1]["url"])
        AcademicYear.objects.create(teacher=self.teacher, start=2026, targets={"4A": 0}, schedule=[])
        self.assertIn("class=4A", self.ask("Cách thêm học sinh lớp 4A")["details"][1]["url"])
        target = self.ask("Hướng dẫn mở sổ theo dõi")["details"][1]["url"]
        self.assertIn("class=4A", target)
        self.assertIn("section=notebook", target)
        self.assertIn("week=9", self.ask("Cách xuất báo giảng")["details"][1]["url"])
        self.assertEqual(urlsplit(self.ask("Cách tạo đề thi")["details"][1]["url"]).path, "/assessments/new")
        for text, topic in (("Đề thi lớp 4A", "assessments"), ("Sĩ số lớp 4A", "students")):
            data = self.ask(text)
            self.assertNotEqual(data["tool"], "help")
            self.assertIn(f"/help/{topic}?year=2026", str(data["details"]))
