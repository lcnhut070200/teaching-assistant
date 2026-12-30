"""Unlimited practice sets with immediate choice grading."""

import json

from django.db import transaction
from django.http import JsonResponse
from django.utils import timezone
from django.utils.dateparse import parse_datetime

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


def publish(request, year, default_class):
    mode = request.POST.get("mode", "practice")
    title = clean(request.POST.get("title", ""), 200)
    instructions = clean(request.POST.get("instructions", ""), 10000)
    if not title or mode not in ("practice", "assessment"):
        raise ValueError("Kiểm tra tên và loại bài.")
    due_at = deadline(request.POST.get("dueAt", ""))
    try:
        codes = json.loads(request.POST.get("classes", json.dumps([default_class])))
    except (ValueError, RecursionError):
        codes = None
    if (
        not isinstance(codes, list)
        or not codes
        or any(not isinstance(code, str) or code not in year.targets for code in codes)
        or len(set(codes)) != len(codes)
    ):
        raise ValueError("Chọn các lớp đã thiết lập trong năm học.")
    data = rows(request, "questions")
    validate(data, True)
    practice_mode = mode == "practice"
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
    for roster in rosters:
        fields = dict(
            roster=roster,
            title=title,
            instructions=instructions,
            due_at=due_at,
            status="published",
        )
        if practice_mode:
            item = PracticeSet.objects.create(**fields)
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
            key = (
                question["prompt"],
                question["kind"],
                question["points"],
                question["explanation"],
                tuple((o["text"], o["correct"]) for o in question["options"]),
            )
            bank.setdefault(key, question)
        result.append(
            {
                "id": item.pk,
                "title": item.title,
                "instructions": item.instructions,
                "status": status,
                "mode": mode,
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
    if not year:
        return error("Chọn năm học đã thiết lập.")
    current = scope(request, year)["class_code"] if "class" in request.GET else ""
    filters = {
        "roster__year": year,
        "roster__class_code__in": year.targets.keys(),
        "status__in": ["published", "closed"],
    }
    sets = PracticeSet.objects.filter(**filters).order_by("-pk")
    tests = Assessment.objects.filter(**filters).order_by("-pk")
    if request.method == "POST":
        action = request.POST.get("action")
        if action == "create":
            publish(request, year, current)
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
        else:
            raise ValueError("Thao tác không hợp lệ.")
    bank = {}
    results = overview(sets, "practice", bank) + overview(tests, "assessment", bank)
    return JsonResponse({"sets": results, "bank": list(bank.values())})
