"""Unlimited practice sets with immediate choice grading."""

import json

from django.db import transaction
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_GET
from django.utils.dateparse import parse_datetime

from . import bonus
from .accounts import error
from .assessments import clean, questions, rows, validate
from .classroom import scope, selected
from .models import (
    Assessment,
    AssessmentOption,
    PracticeOption,
    PracticeSet,
    StudentRoster,
)
from .views import private
from .question_drafts import library, locked_draft, save_draft


def deadline(value):
    if not value:
        return None
    try:
        due = parse_datetime(value)
        if due and timezone.is_naive(due):
            due = timezone.make_aware(due)
        if due and due > timezone.now():
            return due
    except (ValueError, OverflowError):
        pass
    raise ValueError("Chọn hạn nộp hợp lệ trong tương lai.")


def publish(request, year, default_class, source=None):
    mode = request.POST.get("mode", "practice")
    title = source.title if source else clean(request.POST.get("title", ""), 200)
    instructions = source.instructions if source else clean(request.POST.get("instructions", ""), 10000)
    if not title or mode not in ("practice", "assessment"):
        raise ValueError("Kiểm tra tên và loại bài.")
    due_at = deadline(request.POST.get("dueAt", ""))
    try:
        codes = json.loads(request.POST.get("classes", json.dumps([default_class])))
    except (ValueError, RecursionError):
        codes = None
    if source:
        codes = [default_class]
    if (
        not isinstance(codes, list)
        or not codes
        or any(not isinstance(code, str) or code not in year.targets for code in codes)
        or len(set(codes)) != len(codes)
    ):
        raise ValueError("Chọn các lớp đã thiết lập trong năm học.")
    data = questions(source, True) if source else rows(request, "questions")
    validate(data, True, exam=mode == "assessment")
    practice_mode = mode == "practice"
    if not practice_mode and len(codes) != 1:
        raise ValueError("Đề thi chỉ được giao cho một lớp.")
    if practice_mode and any(q["kind"] == "short_text" for q in data):
        raise ValueError("Ôn tập chỉ hỗ trợ câu hỏi trắc nghiệm.")
    rosters = list(
        StudentRoster.objects.select_for_update()
        .filter(year=year, class_code__in=codes)
        .order_by("pk")
    )
    active = {r.class_code for r in rosters if r.students.filter(active=True).exists()}
    missing = set(codes) - active
    if missing:
        raise ValueError(
            "Hãy nhập danh sách học sinh trước cho lớp "
            + ", ".join(sorted(missing))
            + "."
        )
    enabled = practice_mode and request.POST.get("bonus") == "1"
    rules = bonus.parse_rules(request.POST["bonusRules"]) if enabled and "bonusRules" in request.POST else None
    for roster in rosters:
        fields = dict(
            roster=roster,
            title=title,
            instructions=instructions,
            due_at=due_at,
            status="published",
        )
        if practice_mode:
            item = PracticeSet.objects.create(**fields, bonus_enabled=enabled, bonus_rules=rules)
            option_model = PracticeOption
        else:
            item = Assessment.objects.create(**fields, published=timezone.now())
            option_model = AssessmentOption
        for i, row in enumerate(data, 1):
            question = item.questions.create(
                position=i,
                kind=row["kind"],
                prompt=row["prompt"],
                points=row["points"],
                explanation=row["explanation"],
            )
            option_model.objects.bulk_create(
                [
                    option_model(
                        question=question,
                        position=j,
                        text=option["text"],
                        correct=option["correct"],
                    )
                    for j, option in enumerate(row["options"], 1)
                ]
            )


def question_key(question):
    return (question["prompt"], question["kind"], question["points"], question["explanation"],
            tuple((o["text"], o["correct"]) for o in question["options"]))


@private
@require_GET
def bank(request, year, start):
    # Read just the authored content. Omit submissions, student identities and unpublished drafts.
    choices = {}
    if year:
        for model in (PracticeSet, Assessment):
            sources = model.objects.filter(roster__year=year, roster__class_code__in=year.targets,
                                           status__in=["published", "closed"])
            for item in sources.select_related("roster").prefetch_related("questions__options").order_by("-pk"):
                for question in questions(item, True):
                    entry = choices.setdefault(question_key(question), dict(
                        prompt=question["prompt"], points=question["points"], type=question["kind"],
                        explanation=question["explanation"], options=[o["text"] for o in question["options"]],
                        correct=[i for i,o in enumerate(question["options"]) if o["correct"]],
                        sources=[],
                    ))
                    source = {"title": item.title, "code": item.roster.class_code}
                    if source not in entry["sources"]:
                        entry["sources"].append(source)
    return JsonResponse({"questions": list(choices.values())})


def overview(items, mode, bank):
    result = []
    for item in items.select_related("roster").prefetch_related(
        "questions__options", "attempts__student", "roster__students"
    ):
        submitted = [
            a.student_id
            for a in item.attempts.all()
            if a.student.active and a.submitted
        ]
        status = item.status
        if item.due_at and item.due_at <= timezone.now() and status == "published":
            status = "expired"
        contents = questions(item, True)
        for question in contents:
            bank.setdefault(question_key(question), question)
        result.append(
            {
                "id": item.pk,
                "sortTime": item.created.timestamp(),
                "title": item.title,
                "instructions": item.instructions,
                "status": status,
                "mode": mode,
                "bonusEnabled": mode == "practice" and item.bonus_enabled,
                "bonusRules": (item.bonus_rules or bonus.DEFAULT_RULES) if mode == "practice" else None,
                "bonusRevision": bonus.revision(item) if mode == "practice" else None,
                "classCode": item.roster.class_code,
                "dueAt": item.due_at.isoformat() if item.due_at else None,
                "submitted": len(set(submitted)),
                "attempts": len(submitted),
                "total": sum(s.active for s in item.roster.students.all()),
                "questions": contents,
            }
        )
    return result


@private
@transaction.atomic
def practice(request, year, start):
    action = request.POST.get("action")
    draft_id = request.POST.get("draftId")
    saved = None
    if action == "draft":
        item = locked_draft(request.user, "practice", draft_id) if draft_id else None
        saved = save_draft(request, request.POST.get("mode", "practice"), item)
    elif action == "deleteDraft":
        # Drafts are private to the teacher and may be removed before a class exists.
        item = locked_draft(request.user, "practice", draft_id or "")
        item.delete()
    drafts = [dict(d.payload(), sortTime=d.updated.timestamp()) for d in library(request.user, "practice")] if "class" not in request.GET else []
    if not year:
        if request.method == "POST" and action not in ("draft", "deleteDraft"):
            return error("Tạo lớp và thêm học sinh trước khi giao bài.")
        payload = {"sets": drafts, "bank": []}
        if saved:
            payload["draftId"] = saved.pk
        return JsonResponse(payload)
    current = scope(request, year)["class_code"] if "class" in request.GET else ""
    filters = {
        "roster__year": year,
        "roster__class_code__in": year.targets.keys(),
        "status__in": ["published", "closed"],
    }
    sets = PracticeSet.objects.filter(**filters).order_by("-pk")
    tests = Assessment.objects.filter(**filters).order_by("-pk")
    if request.method == "POST" and action not in ("draft", "deleteDraft"):
        if action == "assign":
            mode = request.POST.get("mode")
            if not current or mode not in ("practice", "assessment"):
                raise ValueError("Chọn lớp và loại đề.")
            source = selected(sets if mode == "practice" else tests, request)
            if not source:
                return error("Không tìm thấy đề trong Kho đề.", 404)
            if (source.roster.class_code == current and source.status == "published"
                    and (not source.due_at or source.due_at > timezone.now())):
                raise ValueError("Đề này đang được giao cho lớp.")
            publish(request, year, current, source)
        elif action == "create":
            item = locked_draft(request.user, "practice", draft_id) if draft_id else None
            publish(request, year, current)
            if item:
                item.delete()
                drafts = [d for d in drafts if str(d["id"]) != draft_id]
        elif action == "close":
            mode = request.POST.get("mode", "practice")
            if mode not in ("practice", "assessment"):
                raise ValueError("Chọn loại bài hợp lệ.")
            items = sets if mode == "practice" else tests
            item = selected(items, request)
            if not item:
                return error("Không tìm thấy bộ đề.", 404)
            StudentRoster.objects.select_for_update().get(pk=item.roster_id)
            updates = {"status": "closed"}
            if mode == "assessment":
                updates["closed"] = timezone.now()
            items.filter(pk=item.pk, status="published").update(**updates)
        elif action in ("delete", "reopen", "rename", "bonus"):
            mode = request.POST.get("mode", "practice")
            if mode != "practice":
                raise ValueError("Thao tác này chỉ áp dụng cho đề ôn tập.")
            # Match the roster lock acquired before grading a practice attempt.
            target = selected(sets, request)
            if not target or (current and target.roster.class_code != current):
                return error("Không tìm thấy bộ đề.", 404)
            StudentRoster.objects.select_for_update().get(pk=target.roster_id)
            item = sets.select_for_update(of=("self",)).filter(pk=target.pk).first()
            if not item:
                return error("Không tìm thấy bộ đề.", 404)
            if action == "bonus":
                preview = bonus.change(request, item)
                if preview is not None:
                    return preview
            elif action == "rename":
                title = clean(request.POST.get("title", ""), 200)
                if not title:
                    raise ValueError("Nhập tên bộ đề.")
                item.title = title
                item.instructions = clean(request.POST.get("instructions", item.instructions), 10000)
                item.save(update_fields=["title", "instructions"])
            elif action == "delete":
                if item.attempts.exists():
                    return error("Không thể xóa bộ đề đã có lượt làm. Hãy đóng bộ đề để giữ kết quả.")
                item.delete()
            elif item.status != "closed":
                return error("Chỉ có thể mở lại bộ đề đã đóng.")
            elif item.due_at and item.due_at <= timezone.now():
                return error("Bộ đề đã hết hạn. Hãy tạo bản sao để giao lại.")
            else:
                item.status = "published"
                item.save(update_fields=["status"])
        else:
            raise ValueError("Thao tác không hợp lệ.")
    bank = {}
    results = overview(sets, "practice", bank) + overview(tests, "assessment", bank)
    payload = {"sets": drafts + results, "bank": list(bank.values())}
    if saved:
        payload["draftId"] = saved.pk
    return JsonResponse(payload)
