"""Manual paper-answer entry. Paper results are separate from online attempts."""
import json

from django.db import transaction
from django.http import JsonResponse

from .accounts import error
from .classroom import scope, text_field
from .models import Assessment, PaperAnswerKey, PaperResult, StudentRoster
from .paper_csv import confirm_csv, csv_preview
from .views import private


def parse_answers(request, questions, *, complete=False):
    try:
        value = json.loads(request.POST.get("answers", "[]"))
    except (ValueError, RecursionError):
        raise ValueError("Dữ liệu đáp án không hợp lệ.") from None
    if not isinstance(value, list) or len(value) > 200:
        raise ValueError("Dữ liệu đáp án không hợp lệ.")
    valid = {q.pk for q in questions}
    seen = set()
    for row in value:
        if not isinstance(row, dict) or set(row) != {"question", "answer"}:
            raise ValueError("Kiểm tra câu hỏi và đáp án.")
        question, answer = row["question"], row["answer"]
        if type(question) is not int or question not in valid or question in seen:
            raise ValueError("Mã câu hỏi không hợp lệ.")
        if not isinstance(answer, str) or len(answer) > 2000 or "\x00" in answer:
            raise ValueError("Đáp án không hợp lệ.")
        answer.encode()
        row["answer"] = answer.strip()
        if complete and not row["answer"]:
            raise ValueError("Nhập đủ đáp án cho từng câu.")
        seen.add(question)
    if complete and (not seen or seen != valid):
        raise ValueError("Nhập đủ đáp án cho từng câu.")
    return value


def save_record(request, model, lookup, values):
    # Roster locking serializes initial creation and edits across teacher tabs.
    current = model.objects.filter(**lookup).first()
    if current and all(getattr(current, k) == v for k, v in values.items()):
        return None
    if request.POST.get("version", "") != (current.updated.isoformat() if current else ""):
        return error("Dữ liệu đã thay đổi. Mở lại bài giấy để kiểm tra trước khi lưu.", 409)
    if current:
        for k, v in values.items():
            setattr(current, k, v)
        current.save()
    else:
        model.objects.create(**lookup, **values)


@private
@transaction.atomic
def paper(request, year, start):
    key = scope(request, year)
    roster = StudentRoster.objects.select_for_update().filter(**key).first()
    raw_id = request.GET.get("id", request.POST.get("id", ""))
    if not raw_id.isascii() or not raw_id.isdigit() or len(raw_id) > 18:
        return error("Chọn bài kiểm tra.")
    assessment = Assessment.objects.filter(pk=int(raw_id), roster=roster).first()
    if not assessment or assessment.status not in ("published", "closed"):
        return error("Không tìm thấy bài kiểm tra.", 404)
    if request.method == "POST":
        action = request.POST.get("action")
        questions = list(assessment.questions.all())
        if action == "preview_csv":
            return JsonResponse(csv_preview(request.FILES.get("file"), roster, assessment, questions))
        if action == "confirm_csv":
            conflict = confirm_csv(request, roster, assessment)
        elif action == "save_key":
            answers = parse_answers(request, questions, complete=True)
            conflict = save_record(request, PaperAnswerKey, {"assessment": assessment}, {"answers": answers})
        elif action == "save_result":
            code = text_field(request, "code", 64).upper()
            student = roster.students.filter(student_code=code, active=True).first()
            if not student:
                return error("Không tìm thấy học sinh trong lớp.", 404)
            try:
                score = int(request.POST.get("score", ""))
                maximum = int(request.POST.get("maxScore", ""))
            except ValueError:
                return error("Nhập điểm hợp lệ.")
            total = sum(q.points for q in questions)
            if total < 1 or score < 0 or maximum != total or score > maximum:
                return error("Điểm nằm ngoài giới hạn.")
            answers = parse_answers(request, questions)
            raw_comment = request.POST.get("comment", "")
            if len(raw_comment) > 1000 or "\x00" in raw_comment:
                return error("Nhận xét tối đa 1000 ký tự.")
            comment = raw_comment.strip()
            conflict = save_record(
                request, PaperResult, {"assessment": assessment, "student": student},
                {"score": score, "max_score": maximum, "answers": answers, "comment": comment},
            )
        else:
            return error("Thao tác không hợp lệ.")
        if conflict:
            return conflict
    answer_key = PaperAnswerKey.objects.filter(assessment=assessment).first()
    results = [
        {"code": result.student.student_code, "score": result.score, "maxScore": result.max_score,
         "answers": result.answers, "comment": result.comment, "updated": result.updated.isoformat()}
        for result in PaperResult.objects.filter(assessment=assessment, student__roster=roster, student__active=True).select_related("student")
    ]
    return JsonResponse({"assessment": {"id": assessment.pk, "title": assessment.title},
                         "key": {"answers": answer_key.answers, "updated": answer_key.updated.isoformat()} if answer_key else None,
                         "results": results})
