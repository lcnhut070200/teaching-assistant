"""Keep class identity separate from the reusable name in the annual plan."""

from django.db.models import Count, Q
from django.http import JsonResponse
from django.utils import timezone

from .models import (
    AssessmentAttempt, Homeroom, PaperResult, PracticeAttempt, StudentAnswer, StudentRoster,
)


def archive_class(year, code):
    roster, _ = StudentRoster.objects.select_for_update().get_or_create(year=year, class_code=code)
    rooms = Homeroom.objects.filter(roster=roster, enabled=True)
    previous = roster.archived_schedule.copy()
    history = previous.pop("previous", [])
    if previous:
        history.append(previous)
    snapshot = {
        "homeroom": rooms.exists(),
        "annual": [slot for slot in year.schedule if slot[3] == code],
        "weeks": {},
        "previous": history,
    }
    rooms.update(enabled=False)
    # Drafts are shared by a grade. Keep their IDs, exports and submissions.
    for draft in year.weeklydraft_set.select_for_update():
        if code not in draft.targets:
            continue
        snapshot["weeks"][str(draft.pk)] = {
            "week": draft.week, "monday": draft.monday.isoformat(),
            "target": draft.targets.pop(code),
            "schedule": [r for r in draft.schedule if r[3] == code],
            "holidays": [r for r in draft.holidays if r[3] == code],
        }
        draft.schedule = [r for r in draft.schedule if r[3] != code]
        draft.holidays = [r for r in draft.holidays if r[3] != code]
        draft.archived_empty = not draft.targets
        draft.save(update_fields=["targets", "schedule", "holidays", "archived_empty"])
    year.calendar_events.filter(class_code=code, archived_roster=None).update(archived_roster=roster)
    roster.archived_schedule = snapshot
    roster.archived_at = timezone.now()
    roster.archived_code = code
    roster.class_code = None
    roster.join_code = None
    roster.assessment_set.filter(share_id__isnull=False).update(share_id=None)
    roster.version += 1
    roster.save()


def archive_list(year):
    rosters = StudentRoster.objects.filter(year=year, class_code=None).annotate(
        pupils=Count("students", filter=Q(students__active=True)),
    ).order_by("-archived_at", "-pk")
    return [
        dict(id=r.pk, code=r.archived_code, date=r.archived_at, pupils=r.pupils,
             primary=r.archived_schedule.get("homeroom", False), version=r.version)
        for r in rosters
    ]


def preview(roster):
    pupils = list(roster.students.filter(active=True).values("student_code", "display_name", "group"))
    results = []
    sources = (
        ("Thi", AssessmentAttempt.objects.filter(submitted__isnull=False), "assessment"),
        ("Bài giấy", PaperResult.objects.all(), "assessment"),
        ("Ôn tập", PracticeAttempt.objects.filter(submitted__isnull=False), "practice"),
        ("Bài tập", StudentAnswer.objects.all(), "assignment"),
    )
    for kind, entries, field in sources:
        entries = entries.filter(student__roster=roster, **{field + "__roster": roster})
        fields = ["student__student_code", "student__display_name", field + "__title"]
        if field != "assignment":
            fields += ["score", "max_score"]
        for code, name, title, *score in entries.order_by("-pk").values_list(*fields):
            results.append(dict(kind=kind, student=code, name=name, title=title,
                                score="/".join(map(str, score)) if score else "Đã nộp"))
    return JsonResponse(dict(
        pupils=pupils, results=results,
        exams=roster.assessment_set.exclude(status="draft").count(),
        practice=roster.practice_sets.exclude(status="draft").count(),
        schedule=roster.archived_schedule.get("annual", []),
    ))
