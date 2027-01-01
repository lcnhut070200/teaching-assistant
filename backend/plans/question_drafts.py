"""Teacher-only drafts shared across years. Students only see published copies."""
from .models import QuestionDraft


def library(user, mode):
    return QuestionDraft.objects.filter(teacher=user, mode=mode).order_by("-updated", "-pk")


def locked_draft(user, mode, raw_id):
    if raw_id.isascii() and raw_id.isdigit() and len(raw_id) < 19:
        item = library(user, mode).select_for_update().filter(pk=int(raw_id)).first()
        if item:
            return item
    raise ValueError("Không tìm thấy bản nháp. Hãy tải lại danh sách.")


VISIBILITY = {
    "showScore": "show_score", "showAnswers": "show_answers",
    "scoreOnGrade": "score_on_grade", "showExplanations": "show_explanations",
    "answersOnGrade": "answers_on_grade", "showFeedback": "show_feedback",
}


def set_visibility(request, item):
    for key, field in VISIBILITY.items():
        if key in request.POST:
            if request.POST[key] not in ("0", "1"):
                raise ValueError("Cài đặt công bố kết quả không hợp lệ.")
            setattr(item, field, request.POST[key] == "1")
    if not item.show_answers:
        item.answers_on_grade = False


def set_schedule(request, item):
    from datetime import datetime
    from django.utils import timezone

    set_visibility(request, item)
    for key, field in (("startAt", "start_at"), ("dueAt", "due_at")):
        if key not in request.POST:
            continue
        raw = request.POST[key].strip()
        value = None
        if raw:
            try:
                value = datetime.fromisoformat(raw)
                if timezone.is_naive(value):
                    value = timezone.make_aware(value)
                if "T" not in raw or not 1900 <= value.year <= 9998:
                    raise ValueError
            except (OverflowError, ValueError):
                raise ValueError("Thời gian đề thi không hợp lệ.")
        setattr(item, field, value)
    if "durationMinutes" in request.POST:
        raw = request.POST["durationMinutes"].strip()
        if raw and (not raw.isascii() or not raw.isdigit() or len(raw) > 4 or not 1 <= int(raw) <= 1440):
            raise ValueError("Thời lượng phải từ 1 đến 1440 phút.")
        item.duration_minutes = int(raw) if raw else None
    for key, field in (("requireFullscreen", "require_fullscreen"), ("blockTabSwitch", "block_tab_switch")):
        if key in request.POST:
            if request.POST[key] not in ("0", "1"):
                raise ValueError("Kiểm tra cài đặt giám sát.")
            setattr(item, field, request.POST[key] == "1")
    if "maxViolations" in request.POST:
        raw = request.POST["maxViolations"]
        if raw not in {str(n) for n in range(1, 11)}:
            raise ValueError("Số lần vi phạm phải từ 1 đến 10.")
        item.max_violations = int(raw)
    if item.start_at and item.due_at and item.due_at <= item.start_at:
        raise ValueError("Hạn đóng phải sau thời gian bắt đầu.")


def validate_deadline(item):
    from django.utils import timezone

    if item.due_at and item.due_at <= timezone.now():
        raise ValueError("Hạn đóng đề đã qua. Hãy chọn lại thời gian.")


def save_draft(request, mode, item=None):
    from .assessments import clean, rows, validate

    if mode not in ("assessment", "practice"):
        raise ValueError("Kiểm tra loại đề.")
    title = clean(request.POST.get("title", ""), 200)
    if not title:
        raise ValueError("Nhập tên đề.")
    data = rows(request, "questions")
    validate(data, False, exam=mode == "assessment")
    item = item or QuestionDraft(teacher=request.user)
    item.mode = mode
    item.title = title
    item.instructions = clean(request.POST.get("instructions", ""), 10000)
    item.questions = data
    if mode == "assessment":
        set_schedule(request, item)
        if "targetClass" in request.POST:
            item.target_class = clean(request.POST["targetClass"], 64)
    item.save()
    return item
