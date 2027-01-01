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

    def test_ignore_extra_columns_and_reject_wrong_extension(self):
        rows = parse_sheet(self.upload(
            ["Danh sách lớp 1B"],
            [[], ["STT", "Ngày sinh", "", "Giới tính", "HỌ VÀ TÊN HS", "Tổ", "Mã số HS"],
             ["=ROW()", "ignored", "ignored", "ignored", "An", "B", "001"],
             [2, "ignored"]],
        ))
        self.assertEqual(rows, [dict(row=4, code="001", name="An", group="B", issues=[])])
        with self.assertRaises(ValueError):
            parse_sheet(self.upload(["name"], [["An"]], "students.xls"))

    def test_opt_in_student_details(self):
        from datetime import date
        rows = parse_sheet(self.upload(["Họ tên", "Giới tính", "Ngày tháng năm sinh"],
                                      [["An", "Nu", date(2017, 3, 4)], ["Ba", "other", "31/11/2017"]]),
                           details=True)
        self.assertEqual(rows[0]["birthDate"], "2017-03-04")
        self.assertEqual(rows[0]["gender"], "Nữ")
        self.assertTrue(rows[1]["issues"])

    def test_wide_roster_and_header_limit(self):
        headers = ["Ghi chú"] * 35 + ["Ho va ten", "Ma HS"]
        row = [None] * 35 + ["An", "001"]
        rows = parse_sheet(self.upload([], [[]] * 18 + [headers, row]))
        self.assertEqual(rows[0]["row"], 21)
        self.assertEqual(rows[0]["code"], "001")
        with self.assertRaisesMessage(ValueError, "20 dòng"):
            parse_sheet(self.upload([], [[]] * 19 + [headers, row]))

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
                    "row": 3,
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

    def test_examples_are_not_students(self):
        from openpyxl import load_workbook
        data = template().content
        wb = load_workbook(BytesIO(data))
        self.assertEqual(wb.sheetnames, ["Học sinh"])
        self.assertEqual(wb.active["B2"].value, "Nguyễn Văn A")
        self.assertTrue(wb.active["B2"].font.italic)
        wb.active["B2"] = "Nguyễn An"
        stream = BytesIO()
        wb.save(stream)
        imported = parse_sheet(SimpleUploadedFile("filled.xlsx", stream.getvalue()), details=True)
        self.assertEqual(imported[0]["name"], "Nguyễn An")
        with self.assertRaisesMessage(ValueError, "chưa có dòng học sinh"):
            parse_sheet(SimpleUploadedFile("blank.xlsx", data), details=True)

    def test_split_birth_dates_and_marker_column(self):
        from datetime import date
        meta = {}
        rows = parse_sheet(self.upload(["", "HỌ VÀ TÊN HS", "NĂM SINH"],
            [["STT", None, "NAM", "NỮ"], [1, "An", "04/03.2017"],
             [2, "Bình", None, date(2018, 3, 2)], [3, "Chi", "01/01/2018", "01/02/2018"]]),
            meta, details=True)
        self.assertEqual((rows[0]["gender"], rows[0]["birthDate"], rows[0]["row"]), ("Nam", "2017-03-04", 3))
        self.assertEqual((rows[1]["gender"], rows[1]["birthDate"]), ("Nữ", "2018-03-02"))
        self.assertTrue(rows[2]["issues"])
        self.assertEqual(meta["columns"]["birthDate"], "C (Nam), D (Nữ)")
        for blank in (False, True):
            rows = parse_sheet(self.upload(["HỌ & TÊN", "Ngày, tháng, năm, sinh", "Nữ", "SĐT"],
                [["An", "02.01.2017", "x ", "ignored"], ["Bình"], ["Chi", 2018, "?"], ["Dung", None, "Nữ"]]),
                details=True, blank_male=blank)
            self.assertEqual(rows[0]["gender"], "Nữ")
            self.assertEqual(rows[0]["birthDate"], "2017-01-02")
            self.assertEqual(rows[1].get("gender"), "Nam" if blank else None)
            self.assertEqual(len(rows[2]["issues"]), 2)
            self.assertEqual(rows[3]["gender"], "Nữ")
            self.assertNotIn("ignored", str(rows))
        meta = {}
        row = parse_sheet(self.upload(["Họ & tên", "Năm sinh", "Nữ"], [["An", "2017", "x"]]), meta)[0]
        self.assertTrue(meta["skippedDetails"])
        self.assertNotIn("gender", row)
        self.assertNotIn("birthDate", row)

    def test_header_and_row_limits(self):
        for headers, rows in [
            (["name", "Họ tên"], [["An", "An"]]),
            (["name", "Mã HS", "code"], [["An", "1", "2"]]),
            (["Mã HS", "Lớp"], [["001", "1B"]]),
            (["name"], [["An"]] * 501),
        ]:
            with self.assertRaises(ValueError):
                parse_sheet(self.upload(headers, rows))
        self.assertEqual(len(parse_sheet(self.upload(["name"], [["An"]] * 500))), 500)
