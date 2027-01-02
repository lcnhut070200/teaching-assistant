"""Teacher-owned supplementary subjects and individually movable teaching periods."""

from collections import defaultdict
from datetime import date, timedelta
from secrets import token_urlsafe

from django.db import transaction
from django.http import JsonResponse

from .accounts import error
from .models import AcademicYear, StudentRoster, SupplementLesson, SupplementPeriod
from .school_calendar import teaching_monday
from .supplement_import import parse_upload
from .supplement_word import clean
from .views import private


def periods(year):
    return SupplementPeriod.objects.filter(
        lesson__subject__year=year,
        roster__year=year,
        roster__class_code__in=year.targets.keys(),
    )


def week_index(year):
    if not hasattr(year, "_extra_index"):
        result = defaultdict(lambda: defaultdict(list))
        for (
            week,
            grade,
            code,
            day,
            session,
            period,
            pk,
            title,
            subject,
            source,
            sequence,
        ) in (
            periods(year)
            .order_by("week", "day", "session", "period")
            .values_list(
                "week",
                "lesson__grade",
                "roster__class_code",
                "day",
                "session",
                "period",
                "lesson_id",
                "lesson__title",
                "lesson__subject__name",
                "lesson__week",
                "lesson__sequence",
            )
        ):
            result[week][grade].append(
                dict(
                    slot=[day, session, period, code],
                    lesson=pk,
                    title=title if sequence == 1 else f"Bài {sequence} · {title}",
                    subject=subject,
                    sourceWeek=source,
                    **({"sequence": sequence} if sequence != 1 else {}),
                )
            )
        year._extra_index = result
    return year._extra_index


def freeze(year, rows):
    bodies = dict(
        SupplementLesson.objects.filter(
            subject__year=year, pk__in={r["lesson"] for r in rows}
        ).values_list("pk", "body")
    )
    return {str(key): value for key, value in bodies.items()}


LESSON_FIELDS = ("grade", "week", "sequence", "title", "kind", "theme", "dates")


def prepare(subject, changes):
    """Overlay only supplied fields. Never replace a scheduled lesson's identity."""
    existing = {}
    if subject:
        for item in subject.lessons.values(*LESSON_FIELDS):
            existing[item["week"], item["grade"], item["sequence"]] = item
    preview = []
    for (week, grade, seq), fields in changes.items():
        old = existing.get((week, grade, seq), {})
        row = dict(
            week=week, grade=grade, sequence=seq, title="", kind="", theme="", dates=""
        )
        row.update(old)
        row.update({key: value for key, value in fields.items() if key != "body"})
        row["replace"] = [
            name
            for field, name in (("title", "giáo án"), ("theme", "PPCT"))
            if field in fields and old.get(field)
        ]
        preview.append(row)
    return preview


def merge(subject, changes):
    # Each batch only updates its own columns, preserving the other document.
    batches = defaultdict(list)
    for (week, grade, sequence), fields in changes.items():
        batches[tuple(fields)].append(
            SupplementLesson(
                subject=subject, week=week, grade=grade, sequence=sequence, **fields
            )
        )
    for fields, rows in batches.items():
        SupplementLesson.objects.bulk_create(
            rows,
            update_conflicts=True,
            unique_fields=["subject", "week", "grade", "sequence"],
            update_fields=list(fields),
            batch_size=100,
        )


def listing(year):
    saved = list(year.supplements.order_by("name").values("id", "name", "revision"))
    by_id = {s["id"]: s for s in saved}
    for item in saved:
        item.update(lessons=[], periods=[])
    for lesson in (
        SupplementLesson.objects.filter(subject__year=year)
        .order_by("week", "grade", "sequence")
        .values("subject_id", *LESSON_FIELDS)
    ):
        by_id[lesson.pop("subject_id")]["lessons"].append(lesson)
    for pk, sub, code, source, sequence, week, day, session, period in (
        periods(year)
        .order_by("week", "day", "session", "period")
        .values_list(
            "pk",
            "lesson__subject_id",
            "roster__class_code",
            "lesson__week",
            "lesson__sequence",
            "week",
            "day",
            "session",
            "period",
        )
    ):
        by_id[sub]["periods"].append(
            dict(
                id=pk,
                code=code,
                source=source,
                sequence=sequence,
                week=week,
                day=day,
                session=session,
                period=period,
            )
        )
    starts, blocked, closed = availability(year)
    archived = set(
        SupplementPeriod.objects.filter(
            lesson__subject__year=year,
            roster__year=year,
            roster__class_code=None,
        ).values_list("lesson__subject_id", flat=True)
    )
    for item in saved:
        item["archivedSchedule"] = item["id"] in archived
    return JsonResponse(
        dict(
            subjects=saved,
            starts=starts,
            blocked=blocked,
            closed=closed,
            classes=sorted(year.targets),
            year=year.start,
            configured=bool(year.first_monday),
        )
    )


def number(data, key, low=1, high=35):
    value = data.get(key, "")
    if (
        not value.isascii()
        or not value.isdigit()
        or len(value) > 18
        or not low <= int(value) <= high
    ):
        raise ValueError("Kiểm tra lớp, khoảng tuần và tiết dạy.")
    return int(value)


def place(year, subject, data):
    if not year.first_monday:
        raise ValueError("Hãy thiết lập ngày bắt đầu trong Năm học trước khi xếp lịch.")
    code = data.get("code")
    if code not in year.targets:
        raise ValueError("Chọn lớp đang hoạt động trong năm học.")
    first, last = number(data, "first"), number(data, "last")
    if first > last:
        raise ValueError("Tuần kết thúc phải từ tuần bắt đầu trở đi.")
    sequence = number(data, "sequence", high=60) if data.get("sequence") else 1
    lessons = {
        lesson.week: lesson
        for lesson in subject.lessons.filter(
            grade=int(code[0]), week__range=(first, last), sequence=sequence
        )
        .exclude(theme="")
        .exclude(title="")
        .exclude(body="")
        .only("week")
    }
    if not lessons:
        raise ValueError(
            f"Chưa đủ PPCT và giáo án cho lớp {code} trong khoảng tuần này."
        )
    roster, _ = StudentRoster.objects.get_or_create(
        year=year, class_code=code, defaults={"join_code": token_urlsafe(24)}
    )
    existing = {
        p.lesson_id: p
        for p in periods(year).filter(roster=roster, lesson__in=lessons.values())
    }
    scope = data.get("scope", "all")
    if scope not in ("all", "scheduled", "missing"):
        raise ValueError("Chọn xếp tiết còn thiếu hoặc chỉnh lịch đã xếp.")
    if scope != "all":
        lessons = {
            w: lesson
            for w, lesson in lessons.items()
            if (lesson.pk in existing) == (scope == "scheduled")
        }
    if not lessons:
        raise ValueError(
            "Không có tiết phù hợp. Chọn lại khoảng tuần hoặc tải lại lịch."
        )
    if data["action"] == "remove":
        if not existing or scope == "missing":
            raise ValueError("Chưa có lịch để bỏ trong khoảng tuần này.")
        SupplementPeriod.objects.filter(
            pk__in=[p.pk for p in existing.values()]
        ).delete()
        return
    day, session, period = (
        number(data, "day", 0, 5),
        number(data, "session", 0, 1),
        number(data, "period", 1, 5),
    )
    if first != last and data.get("week"):
        raise ValueError("Chỉ dời một bài mỗi lần.")
    for source, lesson in lessons.items():
        item = existing.get(lesson.pk)
        # A change of time must not move make-up lessons back to their original week.
        week = (
            number(data, "week")
            if data.get("week")
            else (item.week if item else source)
        )
        if item and data.get("replace") != "1":
            raise ValueError(
                f"Lớp {code} đã xếp bài tuần {source}. Chọn đổi lịch để thay thế."
            )
        if not item:
            item = SupplementPeriod(lesson=lesson, roster=roster)
        item.week, item.day, item.session, item.period = week, day, session, period
        item.save()


def week_dates(year):
    """Apply the same calendar overrides in the editor and at save time."""
    starts = defaultdict(set)
    for w, d in year.weeklydraft_set.filter(archived_empty=False).values_list(
        "week", "monday"
    ):
        starts[w].add(d)
    occupied = defaultdict(set)
    for n in range(1, 36):
        if not starts[n]:
            starts[n].add(teaching_monday(year, n))
        for monday in starts[n]:
            occupied[monday].add(n)
    return {w: min(days) for w, days in starts.items() if 1 <= w <= 35}, {
        w
        for w, days in starts.items()
        if len(days) != 1 or len(occupied[min(days)]) != 1
    }


def closures(year, starts, ambiguous):
    closed = []
    for w, monday in starts.items():
        if w in ambiguous:
            closed.append(
                dict(
                    start=monday,
                    end=monday + timedelta(days=5),
                    code="",
                    reason=f"Ngày bắt đầu tuần {w} chưa thống nhất. Kiểm tra Xem trước báo giảng.",
                    week=w,
                )
            )
    for item in year.calendar.get("breaks", []):
        closed.append(
            dict(
                start=date.fromisoformat(item["starts"]),
                end=date.fromisoformat(item["ends"]),
                code="",
                reason="Kỳ nghỉ trong năm học",
            )
        )
    for a, b, code, title in year.calendar_events.filter(
        kind="holiday", confirmed=True, archived_roster=None
    ).values_list("starts", "ends", "class_code", "title"):
        closed.append(
            dict(start=a, end=b or a, code=code, reason="Ngày nghỉ · " + title)
        )
    if year.first_monday:
        closed.append(
            dict(
                start=date.min,
                end=year.first_monday - timedelta(days=1),
                code="",
                reason="Chưa bắt đầu năm học",
            )
        )
    closed.append(
        dict(
            start=date(year.start + 1, 8, 1),
            end=date.max,
            code="",
            reason="Đã hết năm học",
        )
    )
    return closed


def availability(year):
    """List teacher-wide conflicts, without sending notes or student data."""
    from .teacher_schedule import occurrences, teaching_weeks

    starts, ambiguous = week_dates(year)
    closed = closures(year, starts, ambiguous)
    blocked = {}
    if year.first_monday:
        for monday, entries in teaching_weeks(year).items():
            for week, group in entries:
                if week in ambiguous:
                    continue
                for grade in {int(c[0]) for c in year.targets}:
                    for d, s, p, c in group.get(grade, year).schedule:
                        if c in year.targets and int(c[0]) == grade:
                            blocked[f"{week}/{d}/{s}/{p}"] = "Tiết dạy lớp " + c
        weeks = {day: w for w, day in starts.items() if w not in ambiguous}
        for row in occurrences(
            year, date(year.start, 8, 1), date(year.start + 1, 7, 31)
        ):
            day = row["date"]
            d = day.weekday()
            week = weeks.get(day - timedelta(days=d))
            if week:
                for p in range(row["first"], row["last"] + 1):
                    blocked[f"{week}/{d}/{row['session']}/{p}"] = row["title"]
    return starts, blocked, closed


def calendar_rows(year):
    index = week_index(year)
    if not index:
        return []
    if not year.first_monday:
        raise ValueError("Cần giữ ngày bắt đầu năm học khi đã xếp môn bổ sung.")
    starts, ambiguous = week_dates(year)
    closed = closures(year, starts, ambiguous)
    result = []
    for week, grades in index.items():
        for group in grades.values():
            for r in group:
                d, s, p, c = r["slot"]
                day = starts[week] + timedelta(days=d)
                for rule in closed:
                    if (
                        rule.get("week", week) == week
                        and rule["start"] <= day <= rule["end"]
                        and rule["code"] in ("", c, c[0])
                    ):
                        raise ValueError(
                            f"Tuần {week}, lớp {c}, ngày {day:%d/%m/%Y} · {rule['reason']}. Hãy chọn ngày khác hoặc dạy bù."
                        )
                result.append(
                    dict(
                        date=day,
                        session=s,
                        first=p,
                        last=p,
                        title=r["subject"],
                        supplement=True,
                        classes=[c],
                        place="",
                    )
                )
    return result


@private
@transaction.atomic
def subjects(request, year, start):
    if not year:
        raise ValueError("Tạo năm học trước khi thêm môn dạy bổ sung.")
    if request.method == "GET":
        return listing(year)
    data = request.POST
    action = data.get("action")
    if action in ("preview", "save"):
        suggested, changes = parse_upload(request)
    year = AcademicYear.objects.select_for_update().get(pk=year.pk)
    if year.archived:
        raise ValueError("Hãy khôi phục năm học trước khi sửa.")
    subject = None
    if data.get("id"):
        subject = year.supplements.filter(pk=number(data, "id", high=10**18)).first()
        if not subject or str(subject.revision) != data.get("revision"):
            return error("Dữ liệu môn học đã thay đổi. Hãy tải lại trang.", 409)
        if action != "preview":
            subject.revision += 1
    if action in ("preview", "save"):
        lessons = prepare(subject, changes)
        if action == "preview":
            return JsonResponse(
                dict(
                    name=subject.name if subject else suggested,
                    lessons=lessons,
                    revision=subject.revision if subject else None,
                )
            )
        if any(row["replace"] for row in lessons) and data.get("confirmReplace") != "1":
            raise ValueError(
                "Hãy kiểm tra và xác nhận thay tài liệu trùng trước khi lưu."
            )
        if len(request.FILES) == 2 and data.get("allowPartial") != "1":
            for lesson in sorted(lessons, key=lambda item: bool(item["theme"])):
                w, g = lesson["week"], lesson["grade"]
                if not lesson["theme"]:
                    raise ValueError(
                        f"PPCT không có tuần {w}, khối {g}. Có thể lưu riêng giáo án."
                    )
                if not lesson["title"]:
                    raise ValueError(
                        f"Thiếu giáo án tuần {w}, khối {g}. Có thể lưu riêng PPCT."
                    )
        name = clean(data.get("name", "")) or (subject.name if subject else suggested)
        if not name or not name.isprintable() or len(name) > 100:
            raise ValueError("Tên môn cần từ 1 đến 100 ký tự.")
        if (
            year.supplements.filter(name__iexact=name)
            .exclude(pk=subject.pk if subject else None)
            .exists()
        ):
            raise ValueError("Môn này đã có. Chọn cập nhật tài liệu trong môn đã lưu.")
        if subject:
            subject.name = name
        else:
            subject = year.supplements.create(name=name)
        merge(subject, changes)
    elif subject and action in ("place", "remove"):
        place(year, subject, data)
        from .teacher_schedule import validate_calendar

        validate_calendar(year)
    elif subject and action == "delete":
        if SupplementPeriod.objects.filter(lesson__subject=subject).exists():
            raise ValueError(
                "Hãy bỏ lịch dạy trước khi xóa môn. Có thể giữ môn và chỉ bỏ lịch các tuần sau."
            )
        subject.delete()
        return JsonResponse({"ok": True})
    else:
        raise ValueError("Chọn môn và thao tác hợp lệ.")
    subject.save()
    return JsonResponse({"id": subject.pk})
