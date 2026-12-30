"""Extract teacher-editable questions without storing the upload or publishing."""

import re
from io import BytesIO
from unicodedata import normalize
from zipfile import ZipFile

import pymupdf
from defusedxml.ElementTree import iterparse
from django.http import JsonResponse
from django.views.decorators.http import require_POST

from .accounts import error
from .assessments import validate
from .views import private

MAX_BYTES = 5 * 1024 * 1024
MAX_QUESTIONS = 200
MAX_TEXT = 100_000
QUESTION = re.compile(
    r"^(?:(?:câu|question)\s*)?(\d{1,3})[.)\-:]\s*(.+)$", re.IGNORECASE
)
OPTION = re.compile(r"^([A-Ha-h])[.):]\s*(.+)$")
ANSWER = re.compile(
    r"^(?:đáp án(?: đúng)?|answer(?: key)?)\s*[:\-]\s*(.*)$", re.IGNORECASE
)
EXPLANATION = re.compile(r"^(?:giải thích|explanation)\s*[:\-]\s*(.*)$", re.IGNORECASE)


class QuestionImportError(ValueError):
    """An actionable message suitable for display to the teacher."""


def _docx_lines(data):
    # Read only the document body in source order, including table paragraphs.
    # Ignore embedded objects, styles and relationships.
    word = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    with ZipFile(BytesIO(data)) as archive:
        names = archive.namelist()
        if (
            len(names) > 500
            or len(set(names)) != len(names)
            or archive.getinfo("word/document.xml").file_size > 8 * 1024 * 1024
            or any("vbaproject" in name.lower() for name in names)
        ):
            raise QuestionImportError("Tệp Word quá phức tạp hoặc có macro.")
        with archive.open("word/document.xml") as source:
            pieces = []
            for count, (_, node) in enumerate(iterparse(source, forbid_dtd=True)):
                if count > 150000:
                    raise QuestionImportError("Tệp Word quá phức tạp.")
                if node.tag == word + "t":
                    pieces.append(node.text or "")
                elif node.tag == word + "tab":
                    pieces.append(" ")
                elif node.tag in (word + "p", word + "br", word + "cr"):
                    yield "".join(pieces)
                    pieces.clear()
                node.clear()


def _pdf_lines(data):
    if b"%PDF-" not in data[:1024]:
        raise QuestionImportError("Tệp PDF không hợp lệ.")
    with pymupdf.open(stream=data, filetype="pdf") as document:
        if document.needs_pass or len(document) > 100:
            raise QuestionImportError("Chọn PDF tối đa 100 trang, không đặt mật khẩu.")
        for page in document:
            content = page.get_text("text")
            if not content.strip() and page.get_images():
                raise QuestionImportError(
                    "Trang ảnh không có văn bản. Hãy dùng DOCX hoặc PDF có thể chọn chữ."
                )
            yield content


def parse_upload(upload):
    data = upload.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise QuestionImportError("Tệp quá lớn. Dung lượng tối đa là 5 MB.")
    name = (upload.name or "").lower()
    if not name.endswith((".pdf", ".docx")):
        raise QuestionImportError("Chỉ hỗ trợ tệp .docx hoặc .pdf.")
    lines = []
    total = 0
    try:
        for line in (_pdf_lines if name.endswith(".pdf") else _docx_lines)(data):
            total += len(line) + 1
            if total > MAX_TEXT:
                raise QuestionImportError(
                    "Tệp vượt quá 100.000 ký tự. Hãy chia nhỏ đề."
                )
            lines.append(line)
    except QuestionImportError:
        raise
    except Exception as exc:
        # ZIP, XML and MuPDF decoders can raise different errors on broken files.
        raise QuestionImportError(
            "Không đọc được tệp. Hãy lưu lại dưới dạng DOCX hoặc PDF có văn bản."
        ) from exc
    return parse_questions("\n".join(lines))


def parse_questions(text):
    if not isinstance(text, str) or not text.strip():
        raise QuestionImportError("Tệp không có văn bản để nhập.")
    questions, warnings = [], []
    for raw in normalize("NFC", text).splitlines():
        line = " ".join(raw.split())
        if not line:
            continue
        if match := QUESTION.match(line):
            if len(questions) >= MAX_QUESTIONS:
                raise QuestionImportError("Tệp vượt quá 200 câu hỏi.")
            if int(match[1]) != len(questions) + 1:
                warnings.append(f"Kiểm tra lại thứ tự câu {match[1]} trong tệp.")
            questions.append(
                {
                    "kind": "short_text",
                    "prompt": match[2],
                    "points": 1,
                    "explanation": "",
                    "options": [],
                    "_keys": [],
                }
            )
            continue
        if not questions:
            continue
        current = questions[-1]
        if option := OPTION.match(line):
            current["options"].append(
                {"text": option[2], "correct": False, "_letter": option[1].upper()}
            )
        elif answer := ANSWER.match(line):
            current["_keys"].append(answer[1].upper())
        elif explanation := EXPLANATION.match(line):
            current["explanation"] = explanation[1]
        elif current["explanation"]:
            current["explanation"] += " " + line
        elif current["_keys"]:
            warnings.append(f"Câu {len(questions)} có dòng sau đáp án cần kiểm tra.")
        elif current["options"]:
            current["options"][-1]["text"] += " " + line
        else:
            current["prompt"] += " " + line
    if not questions:
        raise QuestionImportError("Không tìm thấy câu hỏi đánh số trong tệp.")
    for index, question in enumerate(questions, 1):
        keys = question.pop("_keys")
        options = question["options"]
        if not options:
            if keys:
                warnings.append(
                    f"Câu {index} không có lựa chọn. Hãy kiểm tra đáp án trong tệp gốc."
                )
            continue
        labels = [opt.pop("_letter") for opt in options]
        key = keys[0] if len(keys) == 1 else ""
        answer = set(re.findall("[A-H]", key))
        if (
            len(labels) < 2
            or len(labels) != len(set(labels))
            or not re.fullmatch(r"[A-H](?:[ ,;/]+[A-H])*", key)
            or not answer.issubset(labels)
        ):
            answer.clear()
            warnings.append(f"Câu {index} chưa có đáp án đúng.")
        for label, option in zip(labels, options, strict=True):
            option["correct"] = label in answer
        question["kind"] = "multiple_choice" if len(answer) > 1 else "single_choice"
    validate(questions, False)
    return {"questions": questions, "warnings": warnings}


@private
@require_POST
def preview(request, year, start):
    if "file" not in request.FILES:
        return error("Chọn tệp DOCX hoặc PDF.", field="file")
    return JsonResponse(parse_upload(request.FILES["file"]))
