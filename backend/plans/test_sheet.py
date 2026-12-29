from io import BytesIO

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase
from openpyxl import Workbook

from .sheet import parse_sheet, template


class SheetTest(SimpleTestCase):
    def upload(self, headers, rows, name="students.xlsx"):
        wb = Workbook()
        ws = wb.active
        ws.append(headers)
        for row in rows:
            ws.append(row)
        out = BytesIO()
        wb.save(out)
        return SimpleUploadedFile(
            name,
            out.getvalue(),
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )

    def test_vietnamese_headers_and_leading_zero(self):
        rows = parse_sheet(
            self.upload(["Mã HS", "Họ và tên", "Nhóm"], [["001", " Nguyễn An ", "A"]])
        )
        self.assertEqual(rows[0]["code"], "001")
        self.assertEqual(rows[0]["name"], "Nguyễn An")

    def test_code_optional_and_blank_name_is_error(self):
        rows = parse_sheet(self.upload(["display_name", "group"], [["An"], ["", "A"]]))
        self.assertEqual(rows[0]["code"], "")
        self.assertIn("Thiếu họ tên.", rows[1]["issues"])

    def test_formula_is_rejected_per_row(self):
        rows = parse_sheet(self.upload(["name"], [['=HYPERLINK("x")']]))
        self.assertTrue(rows[0]["issues"])

    def test_reject_personal_column_and_wrong_extension(self):
        with self.assertRaisesMessage(ValueError, "dữ liệu cá nhân"):
            parse_sheet(self.upload(["name", "Ngày sinh"], [["An", "1/1/2015"]]))
        with self.assertRaises(ValueError):
            parse_sheet(self.upload(["name"], [["An"]], "students.xls"))

    def test_template_is_valid_xlsx(self):
        response = template()
        self.assertEqual(response.status_code, 200)
        self.assertIn("student-roster-template.xlsx", response["Content-Disposition"])

    def test_template_roundtrip(self):
        from openpyxl import load_workbook

        wb = load_workbook(BytesIO(template().content))
        wb.active.append(["007", "Nguyễn An", "1"])
        stream = BytesIO()
        wb.save(stream)
        actual = parse_sheet(SimpleUploadedFile("mẫu.xlsx", stream.getvalue()))
        self.assertEqual(
            actual,
            [
                {
                    "row": 2,
                    "code": "007",
                    "name": "Nguyễn An",
                    "group": "1",
                    "issues": [],
                }
            ],
        )

    def test_original_row_number_and_padded_headers(self):
        data = self.upload(
            ["  student_code  ", " display_name ", None],
            [[None, None], ["002", "An"]],
        )
        self.assertEqual(
            parse_sheet(data)[0],
            {
                "code": "002",
                "name": "An",
                "group": "",
                "row": 3,
                "issues": [],
            },
        )

    def test_malformed_xml_and_macro(self):
        from zipfile import ZipFile

        for name, content in [
            ("bad.xml", b"<root>"),
            ("bad.xml", b"<!DOCTYPE root><root/>"),
            ("xl/vbaProject.bin", b"invalid"),
        ]:
            with self.subTest(name=name):
                stream = BytesIO(self.upload(["name"], [["An"]]).read())
                with ZipFile(stream, "a") as zf:
                    zf.writestr(name, content)
                with self.assertRaises(ValueError):
                    parse_sheet(SimpleUploadedFile("book.xlsx", stream.getvalue()))

    def test_header_and_row_limits(self):
        for headers, rows in [
            (["name", "Họ tên"], [["An", "An"]]),
            (["name", ""], [["An", "hidden"]]),
            (["name"], [["An"]] * 501),
        ]:
            with self.assertRaises(ValueError):
                parse_sheet(self.upload(headers, rows))
        self.assertEqual(len(parse_sheet(self.upload(["name"], [["An"]] * 500))), 500)
