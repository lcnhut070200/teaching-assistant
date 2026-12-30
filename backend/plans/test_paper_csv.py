from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase

from .models import AcademicYear, Assessment, StudentRoster

HEADER = "student_code,score,max_score,comment"


class PaperCsvTest(TestCase):
    def setUp(self):
        teacher = get_user_model().objects.create_user("teacher")
        self.client.force_login(teacher)
        year = AcademicYear.objects.create(
            teacher=teacher, start=2026, targets={"4A": 1, "4B": 1}, schedule=[]
        )
        self.roster = StudentRoster.objects.create(year=year, class_code="4A")
        self.an = self.roster.students.create(student_code="001", display_name="An")
        self.binh = self.roster.students.create(student_code="002", display_name="Bình")
        self.exam = Assessment.objects.create(roster=self.roster, title="Quiz", status="closed")
        self.q = self.exam.questions.create(position=1, kind="short_text", points=3)
        self.url = f"/api/years/2026/paper/?class=4A&id={self.exam.pk}"

    def preview(self, content, name="grades.csv"):
        upload = SimpleUploadedFile(name, content.encode() if isinstance(content, str) else content)
        return self.client.post(self.url, {"action": "preview_csv", "file": upload})

    def confirm(self, token, url=None, approved="yes"):
        return self.client.post(url or self.url, {
            "action": "confirm_csv", "token": token, "approved": approved,
        })

    def test_bom_partial_roster_and_idempotency(self):
        online = self.exam.attempts.create(student=self.an, score=1, max_score=3)
        data = self.preview(f'\ufeff{HEADER},answer_{self.q.pk}\r\n001,3,3,"Giỏi, tốt",A').json()
        self.assertTrue(data["ready"])
        self.assertFalse(data["rows"][0]["existing"])
        self.assertFalse(self.exam.paper_results.exists())
        first = self.confirm(data["token"]).json()["results"]
        self.assertEqual(self.confirm(data["token"]).json()["results"], first)
        self.assertEqual(first[0]["comment"], "Giỏi, tốt")
        self.assertEqual(first[0]["answers"], [{"question": self.q.pk, "answer": "A"}])
        edited = self.preview(HEADER + "\n001,0,3,").json()
        self.assertTrue(edited["rows"][0]["existing"])
        saved = self.confirm(edited["token"]).json()["results"]
        self.assertEqual(saved[0]["answers"], first[0]["answers"])
        self.assertEqual(saved[0]["score"], 0)
        self.assertEqual(len(saved), 1)
        online.refresh_from_db()
        self.assertEqual(online.score, 1)

    def test_invalid_rows_and_recovery(self):
        self.roster.students.create(student_code="003", display_name="Chi", active=False)
        for row in ("001,2,3,duplicate", "999,1,3,unknown", "003,1,3,inactive",
                    "002,1,3, =1+1", "002,1.5,3,", "002,4,3,", "002,1,4,"):
            with self.subTest(row=row):
                data = self.preview(HEADER + "\n001,2,3,ok\n" + row).json()
                self.assertFalse(data["ready"])
                self.assertTrue(data["rows"][1]["errors"])
                self.assertFalse(data["token"])
        for invalid in (b"\xff", HEADER, HEADER + ",score\n001,2,3,,2",
                        HEADER + '\n001,1,3,"bad', HEADER + "\n001,1,3,extra,column",
                        HEADER + "\n001,1,3", HEADER + "\n001,1,3,\n" * 501,
                        "x" * (2 * 1024 * 1024 + 1)):
            self.assertEqual(self.preview(invalid).status_code, 400)
        self.assertEqual(self.preview(HEADER + "\n001,2,3,", "x.xls").status_code, 400)
        self.assertFalse(self.exam.paper_results.exists())
        self.assertTrue(self.preview(HEADER + "\n001,2,3,ok").json()["ready"])

    def test_stale_second_row_aborts_entire_batch(self):
        token = self.preview(HEADER + "\n001,1,3,\n002,2,3,").json()["token"]
        self.exam.paper_results.create(student=self.binh, score=3, max_score=3)
        self.assertEqual(self.confirm(token).status_code, 409)
        self.assertEqual(self.exam.paper_results.get().score, 3)
        self.roster.version += 1
        self.roster.save()
        self.assertEqual(self.confirm(token).status_code, 409)

    def test_scope_expiry_and_approval(self):
        token = self.preview(HEADER + "\n001,1,3,").json()["token"]
        self.assertEqual(self.confirm(token, approved="no").status_code, 400)
        self.assertEqual(self.confirm(token + "x").status_code, 400)
        with patch("django.core.signing.time.time", return_value=9999999999):
            self.assertEqual(self.confirm(token).status_code, 400)
        other = Assessment.objects.create(roster=self.roster, title="Other", status="published")
        url = self.url.split("&id=")[0] + f"&id={other.pk}"
        self.assertEqual(self.confirm(token, url).status_code, 400)
        self.client.logout()
        self.assertEqual(self.confirm(token).status_code, 401)
        self.assertFalse(self.exam.paper_results.exists())
