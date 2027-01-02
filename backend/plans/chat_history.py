"""Teacher-owned, explicitly saved conversations and near-term reminders."""

import json
import re
from datetime import timedelta

from django.db import transaction
from django.db.models import Q
from django.http import JsonResponse
from django.utils import timezone

from .teacher_schedule import describe, occurrences
from .chatbot import UnmappedWeek, resolve_week
from .models import AcademicYear, Assessment, ChatArchive, PracticeSet, Submission
from .views import private, scheduled_targets, extra_week


def saved_details(items, start):
    """Keep only local read-only routes, never download URLs or arbitrary hrefs."""
    result = []
    if not isinstance(items, list):
        return result
    for item in items[:40]:
        if not isinstance(item, dict):
            continue
        label, url = item.get("label"), item.get("url")
        if not isinstance(label, str) or not 0 < len(label) <= 400:
            continue
        if isinstance(url, str) and len(url) <= 600 and re.fullmatch(
            r"/(?:home|help(?:/[a-z]+)?|utilities|students|classes|assessments(?:/\d+|/new)?|week|timetable|settings|files|"
            r"results|homeroom|assistant|export|practice)"
            rf"\?year={start}"
            r"(?:&(?:class=[a-zA-Z0-9%+_.~-]+|week=\d{1,2}|grade=[1-5]|section=(?:roster|assign|schedule)|scheduleDate=\d{4}-\d{2}-\d{2}|open=calendar|open=item-\d+))*"
            r"(?:#student-\d+)?", url
        ):
            result.append({"url": url, "label": label})
    return result


def clean_turn(turn, start):
    if not isinstance(turn, dict) or not isinstance(turn.get("answer"), dict):
        raise ValueError
    question = turn.get("question")
    a = turn["answer"]
    message = a.get("message")
    week = a.get("week")
    if (
        not isinstance(question, str)
        or not 0 < len(question) <= 2000
        or not isinstance(message, str)
        or not 0 < len(message) <= 24000
        or type(week) is not int
        or not 1 <= week <= 35
    ):
        raise ValueError
    # Do not replay download links, form state or action panels supplied by the client.
    answer = dict(message=message, week=week, tool="", code="")
    answer["details"] = saved_details(a.get("details"), start)
    if type(a.get("grade")) is int and 1 <= a["grade"] <= 5:
        answer["grade"] = a["grade"]
    if isinstance(a.get("code"), str) and len(a["code"]) <= 40:
        answer["code"] = a["code"]
    if a.get("intent") in (
        "missing",
        "results",
        "report",
        "schedule",
        "compare",
        "classes",
        "students",
        "exams",
        "exam_calendar",
    ):
        answer["intent"] = a["intent"]
    return dict(question=question, answer=answer)


@private
def archive(request, year, start):
    if not year:
        raise ValueError("Hãy thiết lập năm học để lưu hội thoại.")
    records = ChatArchive.objects.filter(year=year)
    action = request.POST.get("action") if request.method == "POST" else "list"
    if action == "save":
        title = request.POST.get("title", "").strip()
        raw = request.POST.get("turns", "")
        if not 0 < len(title) <= 100 or len(raw.encode()) > 400000 or "\x00" in title:
            raise ValueError("Kiểm tra tiêu đề hoặc rút ngắn cuộc trò chuyện.")
        try:
            turns = json.loads(raw)
            if not isinstance(turns, list) or not 1 <= len(turns) <= 30:
                raise ValueError
            turns = [clean_turn(t, start) for t in turns]
            serial = json.dumps(turns, ensure_ascii=False)
            serial.encode()
            if r"\u0000" in serial:
                raise ValueError
        except (TypeError, ValueError, RecursionError):
            raise ValueError("Nội dung hội thoại không hợp lệ.") from None
        with transaction.atomic():
            AcademicYear.objects.select_for_update().get(pk=year.pk)
            if records.count() >= 50:
                raise ValueError("Đã lưu 50 hội thoại. Hãy xóa một hội thoại cũ trước.")
            records.create(year=year, title=title, turns=turns)
    elif action in ("open", "delete", "rename"):
        pk = request.POST.get("id", "")
        if not re.fullmatch("[1-9][0-9]{0,17}", pk):
            raise ValueError("Mã hội thoại không hợp lệ.")
        row = records.filter(pk=pk).first()
        if not row:
            raise ValueError("Không tìm thấy hội thoại.")
        if action == "open":
            return JsonResponse({"turns": row.turns})
        if action == "rename":
            title = request.POST.get("title", "").strip()
            if not 0 < len(title) <= 100 or "\x00" in title:
                raise ValueError("Nhập tên hội thoại tối đa 100 ký tự.")
            row.title = title
            row.save(update_fields=["title"])
        else:
            row.delete()
    elif action != "list":
        raise ValueError("Kiểm tra thao tác hội thoại.")
    return JsonResponse({"items": list(records.values("id", "title", "created"))})


@private
def upcoming(request, year, start):
    if not year:
        return JsonResponse({"items": []})
    today = timezone.localdate()
    events = (
        year.calendar_events.filter(archived_roster=None).filter(
            confirmed=True, starts__lte=today + timedelta(days=6)
        )
        .filter(Q(ends__gte=today) | Q(ends=None, starts__gte=today))
        .order_by("starts", "pk")
    )
    agenda = [
        (
            e.starts,
            f"{e.starts:%d/%m} · {e.get_kind_display()} · {e.title} {e.class_code}".strip(),
        )
        for e in events[:7]
    ]
    for model, field, label in (
        (Assessment, "start_at", "Mở thi"),
        (Assessment, "due_at", "Hạn thi"),
        (PracticeSet, "due_at", "Hạn ôn tập"),
    ):
        entries = (
            model.objects.filter(
                roster__year=year,
                roster__class_code__in=year.targets.keys(),
                status="published",
                **{
                    field + "__gte": timezone.now(),
                    field + "__date__lte": today + timedelta(days=6),
                },
            )
            .select_related("roster")
            .order_by(field)[:7]
        )
        for entry in entries:
            when = timezone.localtime(getattr(entry, field))
            agenda.append(
                (
                    when.date(),
                    f"{when:%d/%m %H:%M} · {label} · {entry.roster.class_code} · {entry.title}",
                )
            )
    agenda.extend((row["date"], describe(row)) for row in occurrences(year, today, today + timedelta(days=6)))
    items = [label for _, label in sorted(agenda)[:7]]
    if year.first_monday:
        try:
            week = resolve_week(year, "tuan nay", 1)
        except UnmappedWeek:
            week = None
        if week:
            grades = {int(c[0]) for c in scheduled_targets(year)} | extra_week(year, week).keys()
            submitted = Submission.objects.filter(
                draft__year=year, draft__week=week, ended_at=None
            ).values_list("draft__grade", flat=True)
            missing = sorted(grades - set(submitted))
            if missing:
                items.insert(
                    0,
                    f"Tuần {week} · Chưa đánh dấu nộp báo giảng khối "
                    + ", ".join(map(str, missing)),
                )
    return JsonResponse({"items": items})
