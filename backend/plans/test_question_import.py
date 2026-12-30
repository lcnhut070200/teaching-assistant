from io import BytesIO
from zipfile import ZipFile

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, SimpleTestCase, TestCase
from docx import Document

from .question_import import QuestionImportError, parse_upload


class QuestionImportTest(SimpleTestCase):
    def docx(self, text):
        document = Document()
        for line in text.splitlines():
            document.add_paragraph(line)
        stream = BytesIO()
        document.save(stream)
        return SimpleUploadedFile("questions.docx", stream.getvalue())

    def test_docx_extracts_choice_answer_and_explanation(self):
        result = parse_upload(
            self.docx("""Câu 1: What is red?
A. A colour
B. A fruit
Đáp án: A
Giải thích: Red is a colour.
Câu 2: Write one word.
""")
        )
        self.assertEqual(len(result["questions"]), 2)
        self.assertEqual(result["questions"][0]["options"][0]["correct"], True)
        self.assertEqual(result["questions"][0]["explanation"], "Red is a colour.")
        self.assertEqual(result["questions"][1]["kind"], "short_text")

    def test_multiple_choice_and_missing_key_warning(self):
        result = parse_upload(
            self.docx("1. Pick\nA) One\nB) Two\nAnswer: A, B\n2. No key\nA. Yes\nB. No")
        )
        self.assertEqual(result["questions"][0]["kind"], "multiple_choice")
        self.assertIn("Câu 2 chưa có đáp án đúng.", result["warnings"])

    def test_rejects_unsupported_and_empty(self):
        with self.assertRaises(QuestionImportError):
            parse_upload(SimpleUploadedFile("questions.txt", b"1. Hello"))
        with self.assertRaises(QuestionImportError):
            parse_upload(self.docx("School notice only"))

    def test_pdf_matches_docx(self):
        import pymupdf

        source = "Question 1: Choose a word\nA. School\nB. Tree\nAnswer: b"
        with pymupdf.open() as document:
            document.new_page().insert_text((72, 72), source)
            upload = SimpleUploadedFile("questions.pdf", document.tobytes())
        actual = parse_upload(upload)
        self.assertEqual(actual, parse_upload(self.docx(source)))
        self.assertTrue(actual["questions"][0]["options"][1]["correct"])

    def test_never_silently_infers_invalid_keys(self):
        for key in ("A,D", "A or B", "Answer", ""):
            result = parse_upload(self.docx(f"1. Pick\nA. Yes\nB. No\nAnswer: {key}"))
            self.assertTrue(result["warnings"])
            self.assertFalse(
                any(x["correct"] for x in result["questions"][0]["options"])
            )

    def test_rejects_broken_and_oversize_uploads(self):
        from .question_import import MAX_BYTES

        for filename, data in [
            ("bad.pdf", b"foo"),
            ("bad.docx", b"bar"),
            ("large.docx", b"x" * (MAX_BYTES + 1)),
        ]:
            with self.assertRaises(QuestionImportError):
                parse_upload(SimpleUploadedFile(filename, data))

    def test_rejects_macro_archive_and_missing_document_xml(self):
        stream = BytesIO()
        with ZipFile(stream, "w") as archive:
            archive.writestr("word/vbaProject.bin", b"macro")
            archive.writestr("word/document.xml", b"<document/>")
        with self.assertRaises(QuestionImportError):
            parse_upload(SimpleUploadedFile("macro.docx", stream.getvalue()))
        stream = BytesIO()
        with ZipFile(stream, "w") as archive:
            archive.writestr("word/styles.xml", b"ok")
        with self.assertRaises(QuestionImportError):
            parse_upload(SimpleUploadedFile("missing.docx", stream.getvalue()))

    def test_rejects_over_200_questions(self):
        with self.assertRaises(QuestionImportError):
            parse_upload(self.docx("\n".join(f"{i}. Hello" for i in range(1, 202))))


class QuestionImportViewTest(TestCase):
    def test_preview_requires_login_and_does_not_write(self):
        document = Document()
        document.add_paragraph("1. Pick\nA. Yes\nB. No\nAnswer: A")
        stream = BytesIO()
        document.save(stream)
        url = "/api/years/2026/assessments/import/"
        response = Client().post(
            url, {"file": SimpleUploadedFile("q.docx", stream.getvalue())}
        )
        self.assertEqual(response.status_code, 401)
        user = get_user_model().objects.create_user(
            "import-teacher", password="password"
        )
        client = Client()
        client.force_login(user)
        response = client.post(
            url, {"file": SimpleUploadedFile("q.docx", stream.getvalue())}
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["questions"][0]["options"][0]["correct"], True)
