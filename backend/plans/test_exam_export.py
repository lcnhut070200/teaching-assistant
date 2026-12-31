from io import BytesIO

import pymupdf
from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from docx import Document
from openpyxl import load_workbook

from .assessments import write_questions
from .models import AcademicYear, Assessment, QuestionDraft, StudentRoster


class ExamExportTest(TestCase):
    def setUp(self):
        self.teacher = get_user_model().objects.create_user("teacher")
        self.client.force_login(self.teacher)
        self.draft = QuestionDraft.objects.create(
            teacher=self.teacher,
            mode="assessment",
            title="Đề kiểm tra",
            instructions="Chọn A & B",
            questions=[
                {
                    "kind": "multiple_choice",
                    "points": 2,
                    "prompt": "Chọn số < 3.",
                    "options": [
                        {"text": "1", "correct": True},
                        {"text": "2", "correct": True},
                        {"text": "3", "correct": False},
                    ],
                    "explanation": "Lời giải riêng",
                },
                {"kind": "short_text", "points": 1, "prompt": "Tại sao?", "options": [], "explanation": ""},
            ],
        )

    def published(self):
        year = AcademicYear.objects.create(
            teacher=self.teacher, start=2026, targets={"4A": 1, "4B": 1}, schedule=[]
        )
        roster = StudentRoster.objects.create(year=year, class_code="4A", join_code="join")
        test = Assessment(roster=roster, title="Đề chính thức", status="published")
        write_questions(test, self.draft.questions)
        return test

    def url(self, exam):
        return f"/api/years/2026/assessments/{exam.pk}/original/"

    def verify_files(self, exam, code):
        for fmt in ("pdf", "docx"):
            for answers in (0, 1):
                with self.subTest(fmt=fmt, answers=answers):
                    response = self.client.get(
                        self.url(exam), {"format": fmt, "answers": answers, "class": code}
                    )
                    self.assertEqual(response.status_code, 200)
                    self.assertIn("no-store", response["Cache-Control"])
                    self.assertIn(f'.{fmt}"', response["Content-Disposition"])
                    if fmt == "pdf":
                        with pymupdf.open(stream=response.content, filetype="pdf") as document:
                            text = "\n".join(page.get_text() for page in document)
                    else:
                        doc = Document(BytesIO(response.content))
                        text = "\n".join(p.text for p in doc.paragraphs)
                    self.assertIn(exam.title, text)
                    self.assertIn("Chọn số < 3.", text)
                    self.assertIn("C. 3", text)
                    self.assertIn("Tại sao?", text)
                    for secret in ("Lời giải riêng", "Câu 1: A, B", "Giáo viên chấm"):
                        self.assertEqual(secret in text, bool(answers))

    def test_draft_without_year(self):
        self.verify_files(self.draft, "")

    def test_class_exam(self):
        self.verify_files(self.published(), "4A")

    def test_access_control(self):
        exam = self.published()
        params = {"format": "pdf", "answers": "1", "class": "4A"}
        self.assertEqual(self.client.get(self.url(exam), {**params, "class": "4B"}).status_code, 404)
        self.assertEqual(self.client.get(self.url(exam).replace("2026", "2027"), params).status_code, 404)
        self.assertEqual(self.client.get(self.url(exam), {**params, "format": "html"}).status_code, 400)
        self.client.force_login(get_user_model().objects.create_user("other"))
        self.assertEqual(self.client.get(self.url(exam), params).status_code, 404)
        self.assertEqual(self.client.get(self.url(self.draft), {"format": "docx"}).status_code, 404)
        self.client.logout()
        self.assertEqual(self.client.get(self.url(exam), params).status_code, 401)

    def test_excel_uses_only_selected_exam(self):
        exam = self.published()
        student = exam.roster.students.create(student_code="01", display_name="An")
        other = Assessment.objects.create(roster=exam.roster, title="Other exam", status="closed")
        for item in (exam, other):
            item.attempts.create(student=student, submitted=timezone.now(), status="submitted")
        response = self.client.post(
            "/api/years/2026/results/?class=4A", {"xlsx": "1", "exam": str(exam.pk)}
        )
        book = load_workbook(BytesIO(response.content))
        self.assertEqual(book.active.max_row, 2)
        self.assertEqual(book.active["D2"].value, exam.title)
