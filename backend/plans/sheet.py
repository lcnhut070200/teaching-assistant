"""Read a single class roster, without storing the source workbook."""

from datetime import date, datetime
from io import BytesIO
from itertools import chain
from django.utils import timezone
from unicodedata import normalize
from zipfile import ZipFile

from defusedxml.ElementTree import iterparse
from django.http import HttpResponse
from django.utils.http import content_disposition_header
from openpyxl import Workbook, load_workbook
from openpyxl.comments import Comment
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.utils import get_column_letter

MAX_BYTES = 5 * 1024 * 1024
MAX_ROWS = 500
HEADER_ROWS = 20
EXAMPLE = ("001", "Nguyễn Văn A", "Tổ 1", "Nam", "04/03/2017")
GUIDE_SHEET = "Ví dụ và hướng dẫn"
GUIDE_TITLE = "Lên Lớp · Ví dụ minh họa — nhập dữ liệu thật ở trang Học sinh"
HEADERS = {
    "code": (
        "Mã học sinh / Student code",
        "mã hs",
        "mã học sinh",
        "mã",
        "student code",
        "code",
        "mshs",
        "mã số học sinh",
        "mã số hs",
        "mãhs",
        "student id",
    ),
    "name": (
        "Họ và tên / Display name",
        "họ và tên",
        "họ & tên",
        "họ & tên hs",
        "họ & tên học sinh",
        "họ tên",
        "tên học sinh",
        "họ và tên học sinh",
        "họ tên học sinh",
        "display name",
        "name",
        "full name",
        "họ và tên hs",
        "họ tên hs",
        "student name",
    ),
    "group": ("Nhóm / Group", "nhóm", "tổ", "group"),
    "gender": ("Giới tính / Gender", "giới tính", "gender", "sex", "phái"),
    "birthDate": ("Ngày sinh / Date of birth", "ngày sinh", "năm sinh", "ngày tháng năm sinh", "date of birth", "birth date", "dob"),
    "female": ("Nữ",),
    "index": ("STT", "số thứ tự"),
}


def _norm(value):
    text = str(value or "").casefold().replace("_", " ").replace("đ", "d")
    return " ".join(
        "".join(c for c in normalize("NFD", text) if not 768 <= ord(c) <= 879).split()
    )


ALIASES = {_norm(alias): key for key, values in HEADERS.items() for alias in values}


class SheetError(ValueError):
    """Safe, actionable message for the teacher."""


def _check_archive(data):
    # Bound expansion and XML complexity before openpyxl reads shared strings,
    # styles, and worksheets. Worksheet dimension metadata may be inaccurate.
    with ZipFile(BytesIO(data)) as archive:
        infos = archive.infolist()
        if len(infos) > 150 or sum(i.file_size for i in infos) > 8 * 1024 * 1024:
            raise SheetError("Tệp quá phức tạp. Hãy sao chép giá trị sang tệp mẫu.")
        if len(set(archive.namelist())) != len(infos):
            raise SheetError(
                "Tệp Excel có thành phần trùng lặp. Hãy lưu lại dưới dạng .xlsx."
            )
        elements = 0
        for info in infos:
            path = info.filename.lower()
            if "vbaproject" in path or path.startswith(
                ("xl/macrosheets/", "xl/externallinks/")
            ):
                raise SheetError(
                    "Hãy loại bỏ macro và liên kết ngoài rồi lưu dưới dạng .xlsx."
                )
            if not path.endswith((".xml", ".rels")):
                continue
            with archive.open(info) as stream:
                for _, node in iterparse(stream, forbid_dtd=True):
                    elements += 1
                    if elements > 150000:
                        raise SheetError(
                            "Tệp quá phức tạp. Hãy sao chép giá trị sang tệp mẫu."
                        )
                    if "macroenabled" in node.get("ContentType", "").lower():
                        raise SheetError("Không nhận tệp Excel có macro.")
                    if path.startswith("xl/worksheets/"):
                        tag = node.tag.split("}")[-1]
                        if tag == "c" and len(node.get("r", "A1").rstrip("0123456789")) > 3:
                            raise SheetError("Địa chỉ ô Excel không hợp lệ.")
                    node.clear()


def student_detail(key, value):
    if value is None or not str(value).strip():
        return ""
    if key == "gender":
        genders = {"nam": "Nam", "male": "Nam", "m": "Nam", "nu": "Nữ", "female": "Nữ",
                   "f": "Nữ", "khac": "Khác", "other": "Khác"}
        if _norm(value) not in genders:
            raise SheetError("Giới tính cần là Nam, Nữ, Khác hoặc để trống.")
        return genders[_norm(value)]
    if isinstance(value, datetime):
        value = value.date()
    if not isinstance(value, date):
        text = str(value).strip().replace(".", "/")
        if text.isdigit() and len(text) == 4:
            raise SheetError("Chỉ có năm sinh. Bổ sung đủ ngày/tháng/năm hoặc để trống.")
        for pattern in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y"):
            try:
                value = datetime.strptime(text, pattern).date()
                break
            except ValueError:
                continue
        else:
            raise SheetError("Ngày sinh không hợp lệ. Nhập theo dạng ngày/tháng/năm.")
    if value > timezone.localdate():
        raise SheetError("Ngày sinh không được ở tương lai.")
    return value.isoformat()


def _header(rows, details, metadata):
    for line, row in enumerate(rows, 1):
        if line > HEADER_ROWS:
            break
        keys = [ALIASES.get(_norm(str(cell.value or "").replace(",", " ")).strip(" :*")) for cell in row]
        if "name" not in keys:
            continue
        if metadata is not None and not details:
            metadata["skippedDetails"] = any(k in keys for k in ("birthDate", "gender", "female"))
        columns = {}
        for index, key in enumerate(keys):
            if key in (None, "index") or (not details and key in ("birthDate", "gender", "female")):
                continue
            if key in columns:
                raise SheetError(f"Dòng {line} có nhiều cột {HEADERS[key][0]}. Chỉ giữ một cột.")
            columns[key] = index
        if "female" in columns and "gender" in columns:
            raise SheetError("Chỉ giữ một cột Giới tính hoặc Nữ để tránh nhầm lẫn.")
        return line, columns
    raise SheetError(f"Cần cột Họ và tên hoặc display_name trong {HEADER_ROWS} dòng đầu.")


def _read(sheet, metadata, details, blank_male=False):
    sheet.reset_dimensions()
    rows = sheet.iter_rows()
    line, columns = _header(rows, details, metadata)
    birth = columns.get("birthDate")
    split = False
    if birth is not None and "gender" not in columns and "female" not in columns:
        # A merged birth-date heading may span two gender-specific date columns.
        sub = next(rows, ())
        if (len(sub) > birth + 1 and birth + 1 not in columns.values()
                and [_norm(c.value) for c in sub[birth:birth + 2]] == ["nam", "nu"]
                and (columns["name"] >= len(sub) or not sub[columns["name"]].value)):
            split = True
            line += 1
            columns["femaleDate"] = birth + 1
        else:
            rows = chain((sub,), rows)
    if metadata is not None:
        letters = {k: get_column_letter(i + 1) for k, i in columns.items()}
        if split:
            letters["birthDate"] += " (Nam), " + letters.pop("femaleDate") + " (Nữ)"
        if "female" in columns:
            letters["gender"] = letters.pop("female")
            metadata["femaleMarker"] = True
        metadata.update(header=line, columns=letters)
    output = []
    for number, row in enumerate(rows, line + 1):
        if number > 5000:
            raise SheetError("Hãy giữ tối đa 5000 dòng, kể cả các dòng trống.")
        if not any(i < len(row) and row[i].value not in (None, "") for i in columns.values()):
            continue
        # Only the intact template example is skipped. A matching name alone is real data.
        if (len(row) >= len(EXAMPLE) and tuple(c.value for c in row[:5]) == EXAMPLE
                and all(c.font and c.font.italic for c in row[:5])):
            if metadata is not None:
                metadata["skippedExample"] = True
            continue
        if len(output) >= MAX_ROWS:
            raise SheetError(f"Tệp chỉ được chứa tối đa {MAX_ROWS} dòng học sinh.")
        item = {"row": number, "code": "", "name": "", "group": "", "issues": []}
        if split:
            filled = [i for i in (birth, birth + 1)
                      if i < len(row) and row[i].value not in (None, "")]
            if len(filled) > 1:
                item["issues"].append("Có ngày sinh ở cả cột Nam và Nữ. Chỉ điền một cột.")
            elif filled:
                item["gender"] = "Nam" if filled[0] == birth else "Nữ"
        for key, index in columns.items():
            if key == "female" and (index >= len(row) or row[index].value is None
                                    or not str(row[index].value).strip()):
                if blank_male:
                    item["gender"] = "Nam"
                continue
            if key == "femaleDate":
                key = "birthDate"
            if index >= len(row):
                continue
            cell = row[index]
            value = cell.value
            if value is None:
                continue
            label = HEADERS[key][0].split(" / ")[0]
            if cell.data_type in ("f", "e") or str(value).lstrip().startswith("="):
                item["issues"].append(
                    f"{label} có công thức hoặc lỗi. Hãy dán giá trị."
                )
            elif key == "female":
                if _norm(value) in ("x", "nu", "✓", "✔"):
                    item["gender"] = "Nữ"
                else:
                    item["issues"].append("Cột Nữ chỉ nhận X, Nữ, dấu tích hoặc ô trống.")
            elif key in ("gender", "birthDate"):
                try:
                    item[key] = student_detail(key, value)
                except SheetError as exc:
                    item["issues"].append(str(exc))
            else:
                if not isinstance(value, str) and not (
                    key != "name" and type(value) is int and 0 <= value < 10**15
                ):
                    item["issues"].append(f"{label} cần nhập ở dạng văn bản.")
                    continue
                text = normalize("NFC", str(value).strip())
                if len(text) > (150 if key == "name" else 64) or not text.isprintable():
                    item["issues"].append(
                        f"{label} quá dài hoặc có ký tự không hợp lệ."
                    )
                else:
                    item[key] = text
        if not item["name"] and not item["issues"]:
            item["issues"].append("Thiếu họ tên.")
        output.append(item)
    if not output:
        raise SheetError("Trang tính chưa có dòng học sinh. Thay dòng ví dụ bằng học sinh thật hoặc nhập thêm bên dưới.")
    return output


class ChooseSheet(SheetError):
    def __init__(self, names):
        super().__init__("Chọn trang tính cần nhập.")
        self.names = names


def parse_sheet(upload, metadata=None, *, sheet_name=None, details=False, blank_male=False):
    if not upload or not upload.name.lower().endswith(".xlsx"):
        raise ValueError("Chỉ nhận tệp Excel .xlsx. Hãy lưu lại dưới dạng .xlsx.")
    if not 0 < upload.size <= MAX_BYTES:
        raise ValueError("Tệp Excel phải có dữ liệu và không vượt quá 5 MB.")
    data = upload.read(MAX_BYTES + 1)
    if len(data) != upload.size:
        raise ValueError("Tệp Excel chưa tải lên đầy đủ.")
    try:
        _check_archive(data)
        workbook = load_workbook(BytesIO(data), read_only=True, keep_links=False)
        try:
            visible = {sheet.title: sheet for sheet in workbook.worksheets
                       if sheet.sheet_state == "visible"
                       and not (sheet.title == GUIDE_SHEET and sheet["A1"].value == GUIDE_TITLE)}
            if not visible:
                raise SheetError("Tệp không có trang tính hiển thị để nhập.")
            if sheet_name is None:
                if len(visible) > 1:
                    raise ChooseSheet(list(visible))
                sheet_name = next(iter(visible))
            if sheet_name not in visible:
                raise SheetError("Trang tính không có trong tệp. Hãy chọn lại tệp Excel.")
            if metadata is not None:
                metadata["sheet"] = sheet_name
            return _read(visible[sheet_name], metadata, details, blank_male)
        finally:
            workbook.close()
    except SheetError:
        raise
    except Exception:  # noqa: BLE001 - malformed files raise varied parser errors
        raise ValueError(
            "Không đọc được tệp. Hãy lưu dạng .xlsx không có mật khẩu."
        ) from None


def template():
    return roster_workbook((), "student-roster-template.xlsx", example=True)


def add_example(sheet):
    sheet.sheet_properties.tabColor = "166534"
    for cell, tip in zip(sheet[1], (
        "Ví dụ 001. Để trống để tự tạo mã mới. Khi cập nhật, giữ nguyên mã cũ.",
        "Bắt buộc. Ví dụ Nguyễn Văn A.",
        "Không bắt buộc. Ví dụ Tổ 1.",
        "Chọn Nam, Nữ hoặc Khác khi được phép nhập.",
        "Nhập ngày/tháng/năm. Ví dụ 04/03/2017.",
    )):
        cell.comment = Comment(tip, "Lên Lớp")
        cell.comment.width = 260
    sheet.row_dimensions[1].height = 24
    gender = DataValidation(type="list", formula1='"Nam,Nữ,Khác"', allow_blank=True)
    gender.showErrorMessage = True
    gender.error = "Chọn Nam, Nữ, Khác hoặc để trống."
    sheet.add_data_validation(gender)
    gender.add(f"D2:D{MAX_ROWS + 2}")

    sheet.append(EXAMPLE)
    for cell in sheet[2]:
        cell.font = Font(italic=True, color="767676")
        cell.number_format = "@"
        cell.alignment = Alignment(vertical="center")
    sheet.row_dimensions[2].height = 20
    sheet["B2"].comment = Comment(
        "Dòng ví dụ. Thay toàn bộ dữ liệu dòng này hoặc nhập tiếp bên dưới.", "Lên Lớp"
    )


def roster_workbook(rows, filename, *, example=False):
    keys = ("code", "name", "group", "gender", "birthDate")
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Học sinh"
    sheet.freeze_panes = "A2"
    sheet.append([HEADERS[key][0] for key in keys])
    for cell, width in zip(sheet[1], (32, 42, 24, 24, 32)):
        cell.font = Font(bold=True, color="111827" if example else "FFFFFF")
        if not example:
            cell.fill = PatternFill("solid", fgColor="24324A")
        column = sheet.column_dimensions[cell.column_letter]
        column.width = width
        column.number_format = "@"
    for index, row in enumerate(rows, start=2):
        for column, key in enumerate(keys, start=1):
            value = row.get(key, "")
            if key == "birthDate" and value:
                value = date.fromisoformat(value).strftime("%d/%m/%Y")
            cell = sheet.cell(index, column, value)
            # Keep leading zeros and formula-like names as literal text.
            cell.data_type = "s"
    if example:
        add_example(sheet)
    stream = BytesIO()
    workbook.save(stream)
    response = HttpResponse(
        stream.getvalue(),
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    response["Content-Disposition"] = content_disposition_header(True, filename)
    return response
