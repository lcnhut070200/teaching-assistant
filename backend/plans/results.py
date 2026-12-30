"""Teacher-only online results. Keep pupil searches out of URLs."""
from django.http import JsonResponse, HttpResponse
from django.utils import timezone
from django.views.decorators.http import require_GET, require_http_methods
from docx import Document
from openpyxl import Workbook

from .classroom import scope
from .models import Assessment, AssessmentAttempt, Student
from .views import private


@private
@require_GET
def template(request, year, start):
    doc = Document()
    for line in ["Câu 1: Choose the colour.", "A. Blue", "B. Book", "Answer: A",
                 "Câu 2: What is your name?"]:
        doc.add_paragraph(line)
    response = HttpResponse(content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document")
    response["Content-Disposition"] = 'attachment; filename="mau-de-thi.docx"'
    doc.save(response)
    return response


@private
@require_http_methods(["GET", "POST"])
def results(request, year, start):
    code = scope(request, year)["class_code"]
    pupils = Student.objects.filter(roster__year=year, roster__class_code=code, active=True)
    tests = Assessment.objects.filter(roster__year=year, roster__class_code=code,
                                      status__in=["published", "closed"]).order_by("-pk")
    rows = []
    attempts = AssessmentAttempt.objects.filter(
        assessment__in=tests, student__in=pupils, submitted__isnull=False
    ).select_related("student", "assessment").order_by("-submitted", "-pk")
    params = request.POST if request.method == "POST" else request.GET
    search = params.get("search", "").strip().casefold()
    first, last = params.get("from", ""), params.get("to", "")
    for a in attempts:
        stamp = timezone.localtime(a.submitted)
        day = stamp.date().isoformat()
        student = a.student
        if params.get("exam") and str(a.assessment_id) != params["exam"]:
            continue
        if day < first or (last and day > last):
            continue
        if search and search not in (student.display_name + " " + student.student_code).casefold():
            continue
        rows.append(dict(id=a.pk, exam=a.assessment_id, title=a.assessment.title,
                         code=student.student_code, name=student.display_name,
                         date=stamp.strftime("%d/%m/%Y %H:%M"), attempt=a.attempt_no,
                         score=a.score if a.status == "submitted" else None, total=a.max_score))
    if params.get("xlsx"):
        book = Workbook()
        sheet = book.active
        sheet.append(["Lớp", "Mã", "Học sinh", "Bài kiểm tra", "Ngày nộp (VN)", "Lần", "Điểm", "Tối đa"])
        for row in rows:
            sheet.append([code, row["code"], row["name"], row["title"], row["date"],
                          row["attempt"], row["score"] if row["score"] is not None else "Chờ chấm", row["total"]])
            for col in range(1, 5):
                sheet.cell(sheet.max_row, col).data_type = "s"
        response = HttpResponse(content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        response["Content-Disposition"] = 'attachment; filename="ket-qua.xlsx"'
        book.save(response)
        return response
    return JsonResponse({"rows": rows, "exams": list(tests.values("id", "title")), "size": pupils.count()})
