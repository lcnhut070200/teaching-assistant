"""Read-only class timeline derived from teacher-owned classroom records."""

from datetime import datetime, time

from django.db.models import Count, F, Max, Q
from django.db.models.functions import TruncDate
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_GET

from .classroom import scope
from .models import Assessment, AssessmentAttempt, ClassAnnouncement, HomeroomAttendance, RetakeGrant, StudentRoster
from .views import private


@private
@require_GET
def activity(request, year, start):
    all_classes = request.GET.get("all") == "1" and "class" not in request.GET
    if all_classes:
        if not year:
            return JsonResponse({"events": []})
        key = dict(year=year, class_code__in=year.targets.keys())
    else:
        key = scope(request, year)
    raw = request.GET.get("limit", "100")
    if not raw.isascii() or not raw.isdigit() or len(raw) > 9 or int(raw) < 1:
        raise ValueError("Số hoạt động phải là số nguyên dương.")
    limit = min(int(raw), 100)
    rosters = StudentRoster.objects.filter(**key)

    zone = timezone.get_default_timezone()
    events = []

    def add(kind, label, stamp, code, **meta):
        events.append({
            **({"classCode": code} if all_classes else {}),
            "type": kind,
            "label": label,
            "occurredAt": timezone.localtime(stamp, zone).isoformat(timespec="microseconds"),
            "meta": meta,
        })

    # Limit each source independently, so an old publication withdrawn today
    # can still be in the most recent events.
    announcements = ClassAnnouncement.objects.filter(roster__in=rosters)
    exams = Assessment.objects.filter(roster__in=rosters, status__in=["published", "closed"])
    for source, field, kind, label in (
        (announcements, "withdrawn_at", "announcement_withdrawn", "Thu hồi thông báo"),
        (announcements, "published_at", "announcement_published", "Đăng thông báo"),
        (exams, "closed", "assessment_closed", "Đóng bài kiểm tra"),
        (exams, "published", "assessment_published", "Mở bài kiểm tra"),
    ):
        rows = source.exclude(**{field: None}).order_by("-" + field, "-pk")
        for stamp, title, code in rows.values_list(field, "title", "roster__class_code")[:limit]:
            add(kind, f"{label} · {title}", stamp, code, title=title)

    grants = RetakeGrant.objects.filter(
        assessment__in=exams, student__roster_id=F("assessment__roster_id")
    ).order_by("-created", "-pk")
    for stamp, title, code in grants.values_list("created", "assessment__title", "assessment__roster__class_code")[:limit]:
        add("retake_granted", f"Cấp lượt làm lại · {title}", stamp, code, title=title)

    daily = (
        AssessmentAttempt.objects.filter(
            assessment__in=exams, student__roster_id=F("assessment__roster_id"), submitted__isnull=False
        )
        .annotate(day=TruncDate("submitted", tzinfo=zone))
        .values("assessment_id", "assessment__title", "assessment__roster__class_code", "day")
        .annotate(last=Max("submitted"), count=Count("pk"))
        .order_by("-last", "-assessment_id")
    )
    for row in daily[:limit]:
        title, count = row["assessment__title"], row["count"]
        add("submissions", f"{count} lượt nộp bài · {title}", row["last"], row["assessment__roster__class_code"], title=title, count=count)

    counts = {
        status: Count("pk", filter=Q(status=status))
        for status, _ in HomeroomAttendance.STATUS
    }
    marks = (
        HomeroomAttendance.objects.filter(
            roster__in=rosters,
            roster__homeroom__enabled=True,
            roster__homeroom__teacher=request.user,
            student__roster_id=F("roster_id"),
            student__active=True,
            status__in=counts,
        )
        .values("date", "roster__class_code")
        .annotate(**counts)
        .order_by("-date")
    )
    for row in marks[:limit]:
        # Attendance only records a calendar day. Never invent a save time.
        stamp = datetime.combine(row.pop("date"), time.min, tzinfo=zone)
        label = "Điểm danh · Có mặt {present} · Vắng {absent} · Muộn {late} · Có phép {excused}"
        add("attendance", label.format(**row), stamp, row.pop("roster__class_code"), **row)

    events.sort(key=lambda event: event["occurredAt"], reverse=True)
    return JsonResponse({"events": events[:limit]})
