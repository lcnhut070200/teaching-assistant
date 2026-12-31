from io import BytesIO

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase
from openpyxl import Workbook, load_workbook

from .models import AcademicYear, StudentRoster, StudentAnswer


class ClassroomTest(TestCase):
    path = "/api/years/2026/students/?class=4A"
    tasks = "/api/years/2026/assignments/?class=4A"

    def setUp(self):
        for name in ["other", "teacher"]:
            user = get_user_model().objects.create_user(name)
            AcademicYear.objects.create(
                teacher=user, start=2026, targets={"4A": 1, "4B": 1}, schedule=[]
            )
        self.client.force_login(user)

    def preview(self, *rows, mode="merge"):
        book = Workbook()
        book.active.append(["Mã HS", "Họ tên"])
        for row in rows:
            book.active.append(row)
        stream = BytesIO()
        book.save(stream)
        return self.client.post(
            self.path,
            dict(
                action="preview",
                mode=mode,
                file=SimpleUploadedFile("class.xlsx", stream.getvalue()),
            ),
        ).json()

    def confirm(self, data):
        return self.client.post(
            self.path, dict(action="confirm", approved="yes", token=data["token"])
        )

    def test_year_counts_active_students_in_current_classes_only(self):
        url = "/api/years/2026/"
        expected = {"4A": 0, "4B": 0}
        for year in AcademicYear.objects.all():
            for code in ["4B", "4C"]:
                roster = StudentRoster.objects.create(year=year, class_code=code)
                roster.students.create(student_code="old", display_name="Old", active=False)
                if year.teacher.username == "other" or code == "4C":
                    roster.students.create(student_code="extra", display_name="Extra")
        self.assertEqual(self.client.get(url).json()["studentCounts"], expected)
        self.confirm(self.preview(["001", "An"], ["002", "Minh"]))
        self.assertEqual(self.client.get(url).json()["studentCounts"], {"4A": 2, "4B": 0})
        self.confirm(self.preview(["001", "An"], mode="replace"))
        self.assertEqual(self.client.get(url).json()["studentCounts"], {"4A": 1, "4B": 0})

    def test_export_active_roster_only_as_literal_text(self):
        for year in AcademicYear.objects.all():
            for code in ["4A", "4B"]:
                roster = StudentRoster.objects.create(year=year, class_code=code)
                if year.teacher.username == "teacher" and code == "4A":
                    roster.students.create(student_code="001", display_name="Thảo", group="01")
                    roster.students.create(student_code="=1", display_name="=2", group="=3")
                    roster.students.create(student_code="old", display_name="Old", active=False)
                else:
                    roster.students.create(student_code="other", display_name="Other")
        response = self.client.get(self.path + "&xlsx=1")
        self.assertIn("student-roster-2026-4A.xlsx", response["Content-Disposition"])
        self.assertIn("no-store", response["Cache-Control"])
        sheet = load_workbook(BytesIO(response.content)).active
        template = self.client.get(self.path + "&template=1")
        headers = next(load_workbook(BytesIO(template.content)).active.values)
        first, *rows = sheet.values
        self.assertEqual(first, headers)
        self.assertCountEqual(rows, [("001", "Thảo", "01"), ("=1", "=2", "=3")])
        self.assertTrue(all(cell.data_type == "s" for row in sheet for cell in row))

    def test_export_empty_class_is_read_only_and_requires_access(self):
        url = self.path + "&xlsx=1"
        self.assertEqual(Client().get(url).status_code, 401)
        self.assertEqual(self.client.get(url.replace("4A", "4C")).status_code, 400)
        self.assertEqual(self.client.get(url.replace("2026", "2025")).status_code, 400)
        response = self.client.get(url)
        self.assertEqual(load_workbook(BytesIO(response.content)).active.max_row, 1)
        self.assertFalse(StudentRoster.objects.exists())

    def test_import(self):
        for rows in [(["a", "An"], ["A", "Nam"]), (["001", "An"], ["002", "=1+1"])]:
            self.assertFalse(self.preview(*rows)["token"])
        data = self.preview(["001", "Thảo"], ["", "Minh"])
        self.assertFalse(StudentRoster.objects.exists())
        self.assertTrue(data["token"])
        stale = self.preview(["001", "Other"])
        self.assertEqual(
            self.client.post(
                self.path, dict(action="confirm", token=data["token"])
            ).status_code,
            400,
        )
        saved = self.confirm(data).json()
        self.assertEqual(len(saved["students"]), 2)
        self.assertEqual(self.confirm(data).json(), saved)
        self.assertEqual(self.confirm(stale).status_code, 400)
        single = self.confirm(self.preview(["001", "Thảo"], mode="replace")).json()
        self.assertEqual(len(single["students"]), 1)
        restored = self.client.post(
            self.path, dict(action="undo", version=single["version"])
        ).json()
        self.assertEqual(restored["students"], saved["students"])
        self.assertFalse(restored["canUndo"])

    def test_individual_links(self):
        for name in ["An", "Nam"]:
            self.confirm(
                self.client.post(self.path, dict(action="preview", name=name)).json()
            )
        rejected = self.client.post(
            self.tasks, dict(action="create", title="English", prompt="Read")
        )
        self.assertEqual(rejected.status_code, 400)
        roster = StudentRoster.objects.get()
        self.assertFalse(roster.studentassignment_set.exists())
        # Previously assigned written work remains available to its pupils.
        roster.studentassignment_set.create(title="English", prompt="Read")
        data = self.client.get(self.tasks).json()
        self.assertEqual(len(data["credentials"]), 2)
        guest = Client()

        def call(**kwargs):
            return guest.post(
                "/api/work/", dict(join=data["join"], action="read") | kwargs
            )

        self.assertEqual(call().json()["classCode"], "4A")
        self.assertNotIn("answer", call().json()["assignments"][0])
        answer = dict(action="submit", id=data["assignments"][0]["id"], answer="Hello")
        self.assertEqual(call(**answer).status_code, 403)
        first, second = [s["token"] for s in data["credentials"]]
        self.assertEqual(call(token=first, **answer).status_code, 200)
        self.assertEqual(call(token=second).json()["assignments"][0]["answer"], "")
        self.assertEqual(call(token=first).json()["assignments"][0]["answer"], "Hello")
        self.assertEqual(guest.get(self.tasks).status_code, 401)
        guest.force_login(get_user_model().objects.get(username="other"))
        self.assertFalse(guest.get(self.path).json()["students"])
        self.assertEqual(guest.get(self.tasks).status_code, 400)
        self.client.post(self.tasks, dict(action="rotate"))
        self.assertEqual(call(token=first).status_code, 404)
        self.client.post(self.path, dict(action="clear", version=2))
        self.assertFalse(StudentAnswer.objects.exists())
