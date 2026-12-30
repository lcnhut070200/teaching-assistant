"""Read-only class timeline derived from teacher-owned classroom records."""

from datetime import datetime, time

from django.db.models import Count, Max, Q
from django.db.models.functions import TruncDate
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_GET

from .classroom import scope
from .models import AssessmentAttempt, HomeroomAttendance, RetakeGrant, StudentRoster
from .views import private


@private
@require_GET
def activity(request, year, start):
    key = scope(request, year)
    raw = request.GET.get("limit", "100")
    if not raw.isascii() or not raw.isdigit() or len(raw) > 9 or int(raw) < 1:
        raise ValueError("Số hoạt động phải là số nguyên dương.")
    limit = min(int(raw), 100)
    roster = StudentRoster.objects.filter(**key).first()
    if not roster:
        return JsonResponse({"events": []})

    zone = timezone.get_default_timezone()
    events = []

    def add(kind, label, stamp, **meta):
        events.append({
            "type": kind,
            "label": label,
            "occurredAt": timezone.localtime(stamp, zone).isoformat(timespec="microseconds"),
            "meta": meta,
        })

    # Limit each source independently, so an old publication withdrawn today
    # can still be in the most recent events.
    exams = roster.assessment_set.filter(status__in=["published", "closed"])
    for source, field, kind, label in (
        (roster.announcements, "withdrawn_at", "announcement_withdrawn", "Thu hồi thông báo"),
        (roster.announcements, "published_at", "announcement_published", "Đăng thông báo"),
        (exams, "closed", "assessment_closed", "Đóng bài kiểm tra"),
        (exams, "published", "assessment_published", "Mở bài kiểm tra"),
    ):
        rows = source.exclude(**{field: None}).order_by("-" + field, "-pk")
        for stamp, title in rows.values_list(field, "title")[:limit]:
            add(kind, f"{label} · {title}", stamp, title=title)

    grants = RetakeGrant.objects.filter(
        assessment__in=exams, student__roster=roster
    ).order_by("-created", "-pk")
    for stamp, title in grants.values_list("created", "assessment__title")[:limit]:
        add("retake_granted", f"Cấp lượt làm lại · {title}", stamp, title=title)

    daily = (
        AssessmentAttempt.objects.filter(
            assessment__in=exams, student__roster=roster, submitted__isnull=False
        )
        .annotate(day=TruncDate("submitted", tzinfo=zone))
        .values("assessment_id", "assessment__title", "day")
        .annotate(last=Max("submitted"), count=Count("pk"))
        .order_by("-last", "-assessment_id")
    )
    for row in daily[:limit]:
        title, count = row["assessment__title"], row["count"]
        add("submissions", f"{count} lượt nộp bài · {title}", row["last"], title=title, count=count)

    counts = {
        status: Count("pk", filter=Q(status=status))
        for status, _ in HomeroomAttendance.STATUS
    }
    marks = (
        roster.homeroom_attendance.filter(
            roster__homeroom__enabled=True,
            roster__homeroom__teacher=request.user,
            student__roster=roster,
            student__active=True,
            status__in=counts,
        )
        .values("date")
        .annotate(**counts)
        .order_by("-date")
    )
    for row in marks[:limit]:
        # Attendance only records a calendar day. Never invent a save time.
        stamp = datetime.combine(row.pop("date"), time.min, tzinfo=zone)
        label = "Điểm danh · Có mặt {present} · Vắng {absent} · Muộn {late} · Có phép {excused}"
        add("attendance", label.format(**row), stamp, **row)

    events.sort(key=lambda event: event["occurredAt"], reverse=True)
    return JsonResponse({"events": events[:limit]})
