"""Teacher-only online results. Keep pupil searches out of URLs."""
from collections import defaultdict

from django.http import JsonResponse, HttpResponse
from django.utils import timezone
from django.views.decorators.http import require_GET, require_POST
from docx import Document
from openpyxl import Workbook

from django.db.models import F
from .models import Assessment, AssessmentAttempt, Student
from .views import private


@private
@require_GET
def template(request, year, start):
    doc = Document()
    for line in ["Câu 1: Choose the colour.", "A. Blue", "B. Book", "C. Desk", "D. Chair", "Answer: A",
                 "Câu 2: Choose a fruit.", "A. Book", "B. Apple", "C. Desk", "D. Chair", "Answer: B"]:
        doc.add_paragraph(line)
    response = HttpResponse(content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document")
    response["Content-Disposition"] = 'attachment; filename="mau-de-thi.docx"'
    doc.save(response)
    return response


def summarize(rows):
    marks = [10 * r["score"] / r["total"] for r in rows
             if r["score"] is not None and r["total"]]
    return {
        "examCount": len({row["exam"] for row in rows}),
        "submissions": len(rows),
        "graded": len(marks),
        "average": round(sum(marks) / len(marks), 2) if marks else None,
        "best": round(max(marks), 2) if marks else None,
    }


def breakdown(pupils, rows):
    by_class = defaultdict(list)
    by_pupil = defaultdict(list)
    for row in rows:
        by_class[row["classCode"]].append(row)
        by_pupil[row["classCode"], row["code"]].append(row)
    counts = defaultdict(int)
    students = []
    for pupil in pupils:
        code = pupil.roster.class_code
        counts[code] += 1
        own = by_pupil[code, pupil.student_code]
        students.append({
            "classCode": code, "code": pupil.student_code, "name": pupil.display_name,
            "lastSubmission": own[0]["date"] if own else None, **summarize(own),
        })
    classes = []
    for code, size in counts.items():
        subset = by_class[code]
        participants = len({row["code"] for row in subset})
        classes.append({
            "classCode": code, "students": size, "participants": participants,
            "participationRate": 100 * participants / size, **summarize(subset),
        })
    return classes, students


@private
@require_POST
def results(request, year, start):
    if not year:
        raise ValueError("Hãy thiết lập năm học trước.")
    code = request.GET.get("class", "").strip()
    if code and code not in year.targets:
        raise ValueError("Hãy chọn lớp trong năm học.")
    codes = [code] if code else list(year.targets)
    scope = {"roster__year": year, "roster__class_code__in": codes}
    pupils = Student.objects.filter(**scope, active=True)
    tests = Assessment.objects.filter(
        **scope, status__in=["published", "closed"]
    ).order_by("-pk")
    params = request.POST
    search = params.get("search", "").strip().casefold()
    first, last = params.get("from", ""), params.get("to", "")
    exams = list(tests.values("id", "title", classCode=F("roster__class_code")))
    if params.get("exam"):
        tests = tests.filter(pk__in=[e["id"] for e in exams if str(e["id"]) == params["exam"]])
        pupils = pupils.filter(roster_id__in=tests.values("roster_id"))
    # Date filters affect submissions only. Keep matched pupils without submissions.
    pupils = [
        p for p in pupils.select_related("roster").order_by("roster__class_code", "student_code")
        if search in (p.display_name + " " + p.student_code).casefold()
    ]
    rows = []
    attempts = AssessmentAttempt.objects.filter(
        assessment__in=tests, student__in=pupils, submitted__isnull=False,
        student__roster_id=F("assessment__roster_id")
    ).select_related("student__roster", "assessment").order_by("-submitted", "-pk")
    for a in attempts:
        stamp = timezone.localtime(a.submitted)
        day = stamp.date().isoformat()
        student = a.student
        if day < first or (last and day > last):
            continue
        rows.append(dict(id=a.pk, exam=a.assessment_id, title=a.assessment.title,
                         classCode=student.roster.class_code,
                         code=student.student_code, name=student.display_name,
                         date=stamp.strftime("%d/%m/%Y %H:%M"), attempt=a.attempt_no,
                         score=a.score if a.status == "submitted" else None, total=a.max_score))
    if params.get("xlsx"):
        book = Workbook()
        sheet = book.active
        sheet.append(["Lớp", "Mã", "Học sinh", "Bài kiểm tra", "Ngày nộp (VN)", "Lần", "Điểm", "Tối đa"])
        for row in rows:
            sheet.append([row["classCode"], row["code"], row["name"], row["title"], row["date"],
                          row["attempt"], row["score"] if row["score"] is not None else "Chờ chấm", row["total"]])
            for col in range(1, 5):
                sheet.cell(sheet.max_row, col).data_type = "s"
        response = HttpResponse(content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        response["Content-Disposition"] = 'attachment; filename="ket-qua.xlsx"'
        book.save(response)
        return response
    scores = [
        100 * row["score"] / row["total"] for row in rows
        if row["score"] is not None and row["total"]
    ]
    class_stats, pupil_stats = breakdown(pupils, rows)
    return JsonResponse({
        "rows": rows,
        "exams": exams,
        "size": len(pupils),
        "totalSubmissions": len(rows),
        "graded": len(scores),
        "average": sum(scores) / len(scores) if scores else None,
        "highScoreRate": 100 * sum(score >= 80 for score in scores) / len(scores) if scores else None,
        "examCount": len({row["exam"] for row in rows}),
        "participants": len({(row["classCode"], row["code"]) for row in rows}),
        "classStats": class_stats,
        "studentStats": pupil_stats,
    })
