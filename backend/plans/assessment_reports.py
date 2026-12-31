"""Teacher-only reports and review actions for published assessments."""
import csv
from collections import Counter

from django.db import transaction
from django.http import HttpResponse, JsonResponse



from .accounts import error
from .models import Assessment, AssessmentAnswer
from .views import private


def owned(request, year, assessment_id):
    if not year or assessment_id >= 2**63:
        return None
    return (
        Assessment.objects.select_related("roster", "roster__year")
        .prefetch_related("questions", "questions__options", "attempts__student", "attempts__answers")
        .filter(pk=assessment_id,status__in=["published","closed"],roster__class_code__in=year.targets.keys(), roster__year=year, roster__year__teacher=request.user)
        .first()
    )


def report_data(test):
    # Keep the last submission in the report until its replacement is submitted.
    by_student = {}
    for attempt in sorted(test.attempts.all(), key=lambda a: a.attempt_no):
        if not attempt.student.active or attempt.student.roster_id != test.roster_id:
            continue
        if attempt.submitted or attempt.student_id not in by_student:
            by_student[attempt.student_id] = attempt
    attempts = list(by_student.values())
    submitted = [a for a in attempts if a.status in {"submitted", "needs_review"}]
    students = list(test.roster.students.filter(active=True))
    total_points = sum(q.points for q in test.questions.all())
    rows = []
    for student in students:
        attempt = by_student.get(student.pk)
        visible = attempt and attempt.status in {"submitted", "needs_review"}
        rows.append({
            "code": student.student_code, "name": student.display_name,
            "status": attempt.status if attempt else "not_started",
            "score": attempt.score if visible and attempt.status == "submitted" else None,
            "maxScore": attempt.max_score or total_points if visible else total_points,
            "answers": [
                {"id": answer.pk, "question": answer.question_id, "response": answer.response,
                 "selected": answer.selected, "awarded": answer.awarded, "review": answer.review,
                 "comment": answer.comment}
                for answer in attempt.answers.all()
            ] if visible else [],
        })
    answered, correct = Counter(), Counter()
    for attempt in submitted:
        for answer in attempt.answers.all():
            if answer.selected or answer.response:
                answered[answer.question_id] += 1
            if answer.awarded:
                correct[answer.question_id] += 1
    question_stats = []
    for question in test.questions.all():
        choice = question.kind != "short_text"
        count = correct[question.pk]
        question_stats.append({"id": question.pk, "position": question.position, "prompt": question.prompt,
             "kind": question.kind, "points": question.points,
             "answered": answered[question.pk], "correct": count if choice else None,
             "accuracy": round(count / len(submitted) * 100, 1) if choice and submitted else None})
    scores = [a.score for a in submitted if a.status == "submitted"]
    return {"id": test.pk, "title": test.title, "status": test.status, "class": test.roster.class_code,
            "summary": {"totalStudents": len(students),
                        "started": len(attempts), "submitted": len(submitted),
                        "completion": round(len(submitted) / len(students) * 100, 1) if students else 0,
                        "average": round(sum(scores) / len(scores), 2) if scores else None,
                "maxScore": total_points,
                "distribution": Counter(scores)},
            "questions": question_stats, "students": rows}


@private
@transaction.atomic
def report(request, year, start, assessment_id):
    test = owned(request, year, assessment_id)
    if not test:
        return error("Không tìm thấy bài kiểm tra.", 404)
    if request.method == "GET" and "attempt" in request.GET:
        key = request.GET["attempt"]
        for attempt in test.attempts.all():
            if (str(attempt.pk) == key and attempt.submitted and attempt.student.active
                    and attempt.student.roster_id == test.roster_id):
                return JsonResponse({"answers": [
                    {"question": a.question_id, "response": a.response, "selected": a.selected,
                     "awarded": a.awarded, "review": a.review, "comment": a.comment}
                    for a in attempt.answers.all()
                ]})
        return error("Không tìm thấy bài nộp.", 404)
    if request.method == "POST":
        if request.POST.get("action") != "review":
            return error("Thao tác không hợp lệ.")
        answer_id = request.POST.get("answer")
        if not answer_id or not answer_id.isascii() or not answer_id.isdigit() or len(answer_id)>18:
            return error("Mã câu trả lời không hợp lệ.")
        try:
            answer = AssessmentAnswer.objects.select_for_update().select_related("attempt__assessment").get(
                pk=int(answer_id), attempt__assessment=test,attempt__student__active=True,attempt__student__roster=test.roster, question__assessment=test,question__kind="short_text"
            )
        except (ValueError, TypeError, AssessmentAnswer.DoesNotExist):
            return error("Không tìm thấy câu trả lời.", 404)
        if test.attempts.filter(student_id=answer.attempt.student_id,
                                attempt_no__gt=answer.attempt.attempt_no).exists():
            return error("Không thể sửa điểm của lượt trước.", 409)
        if not answer.attempt.submitted or answer.attempt.status == "in_progress":
            return error("Câu trả lời chưa được học sinh nộp.")
        try:
            score = int(request.POST.get("score", ""))
        except ValueError:
            return error("Nhập điểm hợp lệ.", field="score")
        if not 0 <= score <= answer.question.points:
            return error("Điểm phải nằm trong khoảng cho phép.", field="score")
        answer.awarded = score
        answer.comment = request.POST.get("comment", "").strip()
        if len(answer.comment)>1000 or "\x00" in answer.comment:
            return error("Nhận xét tối đa 1000 ký tự.",field="comment")
        answer.review = "reviewed"
        answer.save(update_fields=["awarded", "review", "comment"])
        attempt = answer.attempt
        attempt.score = sum(item.awarded for item in attempt.answers.all())
        if not attempt.answers.filter(review="needs_review").exists():
            attempt.status = "submitted"
        attempt.save(update_fields=["score", "status"])
    if request.method == "GET" and request.GET.get("format") == "csv":
        data = report_data(test)
        response = HttpResponse(content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = f'attachment; filename="assessment-{test.pk}-results.csv"'
        response.write("\ufeff")
        writer = csv.writer(response)
        writer.writerow(["student_code", "student_name", "status", "score", "max_score"])
        for row in data["students"]:
            values = [row["code"], row["name"], row["status"], row["score"], row["maxScore"]]
            writer.writerow([f"'{value}" if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")) else value for value in values])
        return response
    return JsonResponse(report_data(owned(request, year, assessment_id) if request.method=="POST" else test))
