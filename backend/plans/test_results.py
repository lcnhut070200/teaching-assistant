from io import BytesIO
from openpyxl import load_workbook
from django.test import TestCase, Client
from django.contrib.auth import get_user_model
from django.utils import timezone
from django.core.files.uploadedfile import SimpleUploadedFile
from .models import AcademicYear, StudentRoster


class ResultsTest(TestCase):
    def test_history_and_template(self):
        teacher = get_user_model().objects.create_user("tester")
        self.client.force_login(teacher)
        year = AcademicYear.objects.create(teacher=teacher, start=2026, targets={"4A": 2, "4B": 2}, schedule=[])
        roster = StudentRoster.objects.create(year=year, class_code="4A")
        pupil = roster.students.create(student_code="001", display_name="=Test")
        test = roster.assessment_set.create(title="Quiz", status="published")
        for n in [1, 2]:
            test.attempts.create(student=pupil, status="submitted", submitted=timezone.now(),
                                 score=n, max_score=2, attempt_no=n)
        path = "/api/years/2026/results/?class=4A"
        self.assertEqual(Client().post(path).status_code, 401)
        self.assertEqual(self.client.get(path).status_code, 405)
        self.assertEqual(self.client.post(path.replace("4A", "4B")).json()["rows"], [])
        self.assertEqual(self.client.post(path, {"from": "2100-01-01"}).json()["rows"], [])
        self.assertEqual(self.client.post(path, {"search": "else"}).json()["rows"], [])
        rows = self.client.post(path, {"exam": test.pk}).json()["rows"]
        self.assertEqual([r["attempt"] for r in rows], [2, 1])
        sheet = load_workbook(BytesIO(self.client.post(path, {"xlsx": 1}).content)).active
        self.assertEqual(sheet["C2"].data_type, "s")
        self.assertEqual(sheet["B2"].value, "001")
        prefix = "/api/years/2026/assessments/"
        doc = self.client.get(prefix + "template/").content
        parsed = self.client.post(prefix + "import/", {"file": SimpleUploadedFile("test.docx", doc)})
        self.assertEqual(len(parsed.json()["questions"]), 2)
        self.client.force_login(get_user_model().objects.create_user("other"))
        self.assertEqual(self.client.post(path, {"xlsx": 1}).status_code, 400)
