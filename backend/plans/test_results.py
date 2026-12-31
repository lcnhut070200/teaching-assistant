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
        for question in parsed.json()["questions"]:
            self.assertEqual(len(question["options"]), 4)
            self.assertEqual(sum(o["correct"] for o in question["options"]), 1)
        self.client.force_login(get_user_model().objects.create_user("other"))
        self.assertEqual(self.client.post(path, {"xlsx": 1}).status_code, 400)

    def test_across_classes_and_filtered_export(self):
        teacher = get_user_model().objects.create_user("owner")
        self.client.force_login(teacher)
        year = AcademicYear.objects.create(teacher=teacher, start=2026, targets={"4A": 0, "4B": 2}, schedule=[])
        other = AcademicYear.objects.create(teacher=get_user_model().objects.create_user("peer"),
                                            start=2026, targets={"4A": 2}, schedule=[])
        for owner, code, score in [(other, "4A", 0), (year, "4C", 0), (year, "4A", 1), (year, "4B", 4)]:
            roster = StudentRoster.objects.create(year=owner, class_code=code)
            pupil = roster.students.create(student_code="001", display_name="Pupil " + code)
            test = roster.assessment_set.create(title="Quiz", status="closed")
            test.attempts.create(student=pupil, status="submitted", submitted=timezone.now(),
                                 score=score, max_score=5)
        test.attempts.create(student=pupil, status="pending", submitted=timezone.now(),
                             max_score=5, attempt_no=2)
        path = "/api/years/2026/results/?all=1"
        data = self.client.post(path).json()
        self.assertEqual(data["totalSubmissions"], 3)
        self.assertEqual(data["participants"], 2)
        self.assertEqual(data["graded"], 2)
        self.assertEqual(data["average"], 50)
        self.assertEqual(data["highScoreRate"], 50)
        self.assertEqual(data["examCount"], 2)
        self.assertEqual(len(data["exams"]), 2)
        self.assertEqual({r["classCode"] for r in data["rows"]}, {"4A", "4B"})
        self.assertEqual(self.client.post(path + "&class=4A").json()["average"], 20)
        self.assertEqual(self.client.post(path + "&class=4C").status_code, 400)
        self.assertEqual(self.client.post(path, {"to": "2000-01-01"}).json()["rows"], [])
        self.assertEqual(self.client.post(path, {"exam": test.pk}).json()["totalSubmissions"], 2)
        sheet = load_workbook(BytesIO(self.client.post(path, {"search": "4b", "xlsx": 1}).content)).active
        self.assertEqual([cell.value for cell in sheet["A"]], ["Lớp", "4B", "4B"])

    def test_breakdown_respects_exam_search_dates_and_missing_pupils(self):
        teacher = get_user_model().objects.create_user("teacher")
        self.client.force_login(teacher)
        year = AcademicYear.objects.create(teacher=teacher, start=2026, targets={"4A": 2, "4B": 2}, schedule=[])
        for code in year.targets:
            roster = StudentRoster.objects.create(year=year, class_code=code)
            pupil = roster.students.create(student_code="001", display_name="An")
            roster.students.create(student_code="002", display_name="Lan")
            roster.students.create(student_code="003", display_name="Inactive", active=False)
            exam = roster.assessment_set.create(title="Quiz", status="closed")
            for n in [1, 2]:
                exam.attempts.create(student=pupil, status="submitted", submitted=timezone.now(),
                                     score=n, max_score=2, attempt_no=n)
        path = "/api/years/2026/results/?all=1"
        data = self.client.post(path, {"exam": exam.pk}).json()
        self.assertEqual(data["size"], 2)
        self.assertEqual(len(data["classStats"]), 1)
        group = data["classStats"][0]
        self.assertEqual(group["classCode"], "4B")
        self.assertEqual(group["participants"], 1)
        self.assertEqual(group["participationRate"], 50)
        self.assertEqual(group["examCount"], 1)
        self.assertEqual(group["submissions"], 2)
        self.assertEqual(group["average"], 7.5)
        first, missing = data["studentStats"]
        self.assertEqual(first["best"], 10)
        self.assertEqual(first["examCount"], 1)
        self.assertEqual(missing["submissions"], 0)
        self.assertIsNone(missing["average"])
        self.assertIsNone(missing["lastSubmission"])
        data = self.client.post(path, {"search": "LAN"}).json()
        self.assertEqual(data["size"], 2)
        self.assertEqual([s["name"] for s in data["studentStats"]], ["Lan", "Lan"])
        data = self.client.post(path, {"from": "2100-01-01"}).json()
        self.assertEqual(data["size"], 4)
        self.assertTrue(all(not s["participants"] for s in data["classStats"]))
        self.assertEqual(self.client.post(path + "&class=4A", {"exam": exam.pk}).json()["studentStats"], [])
