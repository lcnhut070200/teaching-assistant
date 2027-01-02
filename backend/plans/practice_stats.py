"""Teacher-only progress on one assigned practice set."""
from collections import defaultdict

from django.http import HttpResponse, JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_GET
from openpyxl import Workbook

from .accounts import error
from .models import PracticeAnswer, PracticeSet
from .views import private
from .bonus import best_result, reward
from .notebook import score_text


def workbook(data):
    book = Workbook()
    students = book.active
    students.title = "Tiến bộ"
    questions = book.create_sheet("Câu hỏi")

    def append(sheet, row):
        sheet.append(row)
        for cell in sheet[sheet.max_row]:
            if isinstance(cell.value, str):
                cell.data_type = "s"

    append(students, ["Lớp", "Mã", "Họ tên", "Lượt hoàn thành", "Lần đầu /10",
                      "Gần nhất /10", "Tốt nhất /10", "Tiến bộ", "Lần nộp gần nhất", "Điểm cộng"])
    for row in data["students"]:
        append(students, [data["classCode"], row["code"], row["name"], row["attempts"],
                          row["first"], row["latest"], row["best"], row["change"], row["last"], row["bonus"]])
    append(questions, ["Câu", "Nội dung", "Đúng lần đầu", "Đã trả lời", "Tỉ lệ đúng (%)"])
    for row in data["questions"]:
        append(questions, [row["position"], row["prompt"], row["correct"], row["answered"], row["accuracy"]])
    for sheet in book:
        sheet.freeze_panes = "A2"
        sheet.auto_filter.ref = sheet.dimensions
        for column in sheet.columns:
            width = max(len(str(c.value or "")) for c in column)
            sheet.column_dimensions[column[0].column_letter].width = min(60, width + 5)
    response = HttpResponse(content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    response["Content-Disposition"] = 'attachment; filename="thong-ke-on-tap.xlsx"'
    book.save(response)
    return response


@private
@require_GET
def practice_stats(request, year, start, practice_id):
    item = PracticeSet.objects.filter(
        pk=practice_id, roster__year=year, roster__class_code__in=year.targets,
        status__in=["published", "closed"]
    ).select_related("roster").first() if year and practice_id < 2**63 else None
    if not item:
        return error("Không tìm thấy bộ đề.", 404)
    pupils = item.roster.students.filter(active=True).order_by("student_code")
    attempts = item.attempts.filter(
        student__in=pupils, submitted__isnull=False
    ).order_by("submitted", "pk")
    by_student = defaultdict(list)
    for attempt in attempts:
        by_student[attempt.student_id].append(attempt)
    rows = []
    for pupil in pupils:
        own = by_student[pupil.pk]
        best = best_result(own)
        scores = [round(a.score * 10 / max(a.max_score, 1), 2) for a in own]
        rows.append({
            "code": pupil.student_code, "name": pupil.display_name, "attempts": len(own), "completed": bool(own),
            "first": scores[0] if own else None, "latest": scores[-1] if own else None,
            "best": score_text(best),
            "bonus": reward(best, item.bonus_rules) if own and item.bonus_enabled else None,
            "change": round(scores[-1] - scores[0], 1) if own else None,
            "last": timezone.localtime(own[-1].submitted).strftime("%H:%M %d/%m/%Y") if own else None,
        })
    rows.sort(key=lambda r: r["latest"] if r["attempts"] else 11)
    first_ids = [v[0].pk for v in by_student.values() if v]
    by_question = defaultdict(list)
    for answer in PracticeAnswer.objects.filter(attempt_id__in=first_ids, question__practice=item):
        if answer.selected:
            by_question[answer.question_id].append(answer.awarded)
    questions = []
    for q in item.questions.all():
        marks = by_question[q.pk]
        correct = marks.count(q.points)
        questions.append({
            "position": q.position, "prompt": q.prompt, "correct": correct, "answered": len(marks),
            "accuracy": round(correct * 100 / len(marks)) if marks else None,
        })
    questions.sort(key=lambda q: q["accuracy"] if q["accuracy"] is not None else 101)
    latest = [x["latest"] for x in rows if x["attempts"]]
    data = {
        "open": item.status == "published" and (not item.due_at or item.due_at > timezone.now()),
        "bonusEnabled": item.bonus_enabled, "title": item.title, "classCode": item.roster.class_code, "totalStudents": len(rows),
        "completed": len(latest), "attempts": sum(x["attempts"] for x in rows),
        "average": round(sum(latest) / len(latest), 1) if latest else None,
        "students": rows, "questions": questions,
    }
    return workbook(data) if request.GET.get("download") == "1" else JsonResponse(data)
