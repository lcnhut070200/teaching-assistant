"""Read a single class roster, without storing the source workbook."""

from io import BytesIO
from unicodedata import normalize
from zipfile import ZipFile

from defusedxml.ElementTree import iterparse
from django.http import HttpResponse
from django.utils.http import content_disposition_header
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font, PatternFill

MAX_BYTES = 5 * 1024 * 1024
MAX_ROWS = 500
HEADERS = {
    "code": (
        "Mã học sinh / Student code",
        "mã hs",
        "mã học sinh",
        "mã",
        "student code",
        "code",
        "mshs",
    ),
    "name": (
        "Họ và tên / Display name",
        "họ và tên",
        "họ tên",
        "tên học sinh",
        "họ và tên học sinh",
        "họ tên học sinh",
        "display name",
        "name",
        "full name",
    ),
    "group": ("Nhóm / Group", "nhóm", "tổ", "group"),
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
                    if elements > 50000:
                        raise SheetError(
                            "Tệp quá phức tạp. Hãy sao chép giá trị sang tệp mẫu."
                        )
                    if "macroenabled" in node.get("ContentType", "").lower():
                        raise SheetError("Không nhận tệp Excel có macro.")
                    if path.startswith("xl/worksheets/"):
                        tag = node.tag.split("}")[-1]
                        if tag == "row" and int(node.get("r", 0)) > MAX_ROWS + 1:
                            raise SheetError(
                                f"Tệp chỉ được chứa tối đa {MAX_ROWS} dòng học sinh."
                            )
                        if tag == "c" and node.get("r", "A1").rstrip(
                            "0123456789"
                        ) not in tuple("ABCD"):
                            raise SheetError(
                                "Chỉ giữ các cột STT, mã học sinh, họ tên và nhóm."
                            )
                    node.clear()


def _read(sheet):
    sheet.reset_dimensions()
    rows = sheet.iter_rows(max_col=4)
    columns = []
    for cell in next(rows, ()):
        header = _norm(cell.value)
        key = ALIASES.get(header)
        if header and not key:
            raise SheetError(
                "Cột không hỗ trợ. Loại bỏ dữ liệu cá nhân khác, chỉ giữ STT, mã học sinh, họ tên và nhóm."
            )
        if key and key in columns:
            raise SheetError("Tiêu đề bị lặp. Chỉ dùng một cột cho mỗi trường.")
        columns.append(key)
    if "name" not in columns:
        raise SheetError("Dòng đầu tiên cần có cột Họ và tên hoặc display_name.")
    output = []
    for number, row in enumerate(rows, 2):
        if number > MAX_ROWS + 1:
            raise SheetError(f"Tệp chỉ được chứa tối đa {MAX_ROWS} dòng học sinh.")
        if all(cell.value in (None, "") for cell in row):
            continue
        item = {"row": number, "code": "", "name": "", "group": "", "issues": []}
        for key, cell in zip(columns, row):
            value = cell.value
            if value is None:
                continue
            if not key:
                raise SheetError(f"Dòng {number} có dữ liệu trong cột chưa đặt tên.")
            label = HEADERS[key][0].split(" / ")[0]
            if cell.data_type in ("f", "e") or str(value).lstrip().startswith("="):
                item["issues"].append(
                    f"{label} có công thức hoặc lỗi. Hãy dán giá trị."
                )
            elif key != "index":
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
        raise SheetError("Trang tính chưa có dòng học sinh.")
    return output


def parse_sheet(upload):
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
            if len(workbook.sheetnames) != 1 or len(workbook.worksheets) != 1:
                raise SheetError("Tệp chỉ được chứa một trang tính cho lớp đã chọn.")
            return _read(workbook.worksheets[0])
        finally:
            workbook.close()
    except SheetError:
        raise
    except Exception:  # noqa: BLE001 - malformed files raise varied parser errors
        raise ValueError(
            "Không đọc được tệp. Hãy lưu dạng .xlsx không có mật khẩu."
        ) from None


def template():
    return roster_workbook((), "student-roster-template.xlsx")


def roster_workbook(rows, filename):
    keys = ("code", "name", "group")
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Học sinh"
    sheet.freeze_panes = "A2"
    sheet.append([HEADERS[key][0] for key in keys])
    for cell, width in zip(sheet[1], (32, 42, 24)):
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="24324A")
        column = sheet.column_dimensions[cell.column_letter]
        column.width = width
        column.number_format = "@"
    for index, row in enumerate(rows, start=2):
        for column, key in enumerate(keys, start=1):
            cell = sheet.cell(index, column, row[key])
            # Keep leading zeros and formula-like names as literal text.
            cell.data_type = "s"
    stream = BytesIO()
    workbook.save(stream)
    response = HttpResponse(
        stream.getvalue(),
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    response["Content-Disposition"] = content_disposition_header(True, filename)
    return response
