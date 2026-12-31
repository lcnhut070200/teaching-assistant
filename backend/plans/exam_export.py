"""Build teacher downloads from saved questions, never from student submissions."""

from html import escape
from io import BytesIO
import re

import pymupdf
from django.http import HttpResponse
from django.views.decorators.http import require_GET
from docx import Document
from docx.shared import Cm, Pt

from .accounts import error
from .assessments import questions
from .models import Assessment
from .question_drafts import library
from .views import private


def blocks(exam, rows, answers):
    yield "title", exam.title
    if answers:
        yield "heading", "Bản giáo viên · Có đáp án"
    else:
        yield "text", "Họ và tên: ....................................................................    Lớp: ................"
    if exam.instructions:
        yield "text", exam.instructions
    for i, row in enumerate(rows, 1):
        yield "question", f"Câu {i} ({row['points']} điểm). {row['prompt']}"
        for n, option in enumerate(row["options"]):
            yield "option", f"{chr(65 + n)}. {option['text']}"
        if row["kind"] == "short_text":
            yield "text", "........................................................................................................................"
    if answers and rows:
        yield "heading", "Đáp án và lời giải"
        for i, row in enumerate(rows, 1):
            key = ", ".join(
                chr(65 + n) for n, option in enumerate(row["options"]) if option["correct"]
            )
            if row["kind"] == "short_text":
                key = "Giáo viên chấm"
            yield "text", f"Câu {i}: {key or 'Chưa chọn đáp án'}"
            if row.get("explanation"):
                yield "option", row["explanation"]


def word(parts):
    document = Document()
    section = document.sections[0]
    section.page_height, section.page_width = Cm(29.7), Cm(21)
    section.left_margin = section.right_margin = Cm(2)
    section.top_margin = section.bottom_margin = Cm(2)
    document.styles["Normal"].font.size = Pt(12)
    for kind, text in parts:
        paragraph = document.add_paragraph()
        fmt = paragraph.paragraph_format
        fmt.space_after = Pt(4)
        if kind == "option":
            fmt.left_indent = Cm(0.6)
        if kind in ("heading", "title", "question"):
            fmt.space_before = Pt(10)
            fmt.keep_with_next = True
            if kind != "question":
                paragraph.alignment = 1
        run = paragraph.add_run(text)
        run.bold = kind in ("heading", "title", "question")
        if kind == "title":
            run.font.size = Pt(18)
    out = BytesIO()
    document.save(out)
    return out.getvalue()


def pdf(parts):
    # Only text from the teacher enters the document. Never parse it as markup.
    paragraphs = []
    for kind, text in parts:
        # Keep long identifiers within the printable width.
        text = re.sub(r"(\S{28})(?=\S)", r"\1" + "\u200b", text)
        paragraphs.append(f'<p class="{kind}">{escape(text).replace(chr(10), "<br>")}</p>')
    story = pymupdf.Story(
        html="".join(paragraphs),
        user_css="""
            body {font-family:sans-serif;font-size:12pt;line-height:1.4}
            p {margin:0 0 4pt}
            .question,.heading,.title {font-weight:bold;margin-top:10pt}
            .title,.heading {text-align:center;font-size:16pt}
            .option {margin-left:16pt}
        """,
    )
    out = BytesIO()
    writer = pymupdf.DocumentWriter(out)
    page = pymupdf.paper_rect("a4")
    more = True
    while more:
        device = writer.begin_page(page)
        more, _ = story.place(page + (48, 45, -48, -45))
        story.draw(device)
        writer.end_page()
    writer.close()
    return out.getvalue()


@private
@require_GET
def original(request, year, start, assessment_id):
    kind = request.GET.get("format")
    key = request.GET.get("answers", "0")
    code = request.GET.get("class", "")
    if kind not in ("docx", "pdf") or key not in ("0", "1"):
        return error("Kiểm tra định dạng đề thi.")
    if code:
        if not year or code not in year.targets:
            return error("Không tìm thấy đề thi.", 404)
        exam = Assessment.objects.filter(
            roster__year=year, roster__class_code=code, pk=assessment_id
        ).prefetch_related("questions__options").first()
    else:
        exam = library(request.user, "assessment").filter(pk=assessment_id).first()
    if not exam:
        return error("Không tìm thấy đề thi.", 404)
    rows = questions(exam, teacher=True) if code else exam.questions
    parts = blocks(exam, rows, key == "1")
    if kind == "pdf":
        response = HttpResponse(pdf(parts), content_type="application/pdf")
    else:
        response = HttpResponse(
            word(parts),
            content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        )
    suffix = "-co-dap-an" if key == "1" else ""
    response["Content-Disposition"] = f'attachment; filename="de-thi-{assessment_id}{suffix}.{kind}"'
    return response
