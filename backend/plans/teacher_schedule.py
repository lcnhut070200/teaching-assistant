"""Calendar dates join teaching periods and optional activities, never PPCT positions."""
from datetime import date, timedelta
from secrets import token_urlsafe

from django.db import transaction
from django.http import JsonResponse
from django.utils import timezone

from .accounts import error
from .calendar_rules import assigned_slots
from .models import AcademicYear, ScheduleActivity, StudentRoster
from .report import lesson_cells
from .school_calendar import teaching_monday
from .views import opening_break, private, state, week_materials

DAY = timedelta(days=1)
WEEK = 7 * DAY


def monday(day):
    return day - day.weekday() * DAY


def teaching_weeks(year):
    by_week = {}
    for draft in year.weeklydraft_set.filter(archived_empty=False):
        by_week.setdefault(draft.week, {})[draft.grade] = draft
    calendar = {}
    for week in range(1, 36):
        group = by_week.get(week, {})
        if group:
            for first in {d.monday for d in group.values()}:
                calendar.setdefault(first, []).append((week, group))
        elif year.first_monday:
            first = teaching_monday(year, week)
            calendar.setdefault(first, []).append((week, {}))
    for first, entries in calendar.items():
        saved = [entry for entry in entries if entry[1]]
        calendar[first] = saved or entries
    return calendar


def occurrences(year, first, last, *, code="", grade=None):
    rows = []
    items = year.activities.filter(starts__lte=last, until__gte=first).prefetch_related("rosters")
    for item in items:
        members = list(item.rosters.all())
        classes = sorted(r.class_code for r in members if r.class_code in year.targets)
        if members and not classes or code and code not in classes:
            continue
        if grade and classes and not any(c.startswith(str(grade)) for c in classes):
            continue
        day = item.starts + max(0, (first - item.starts).days + 6) // 7 * WEEK
        while day <= min(last, item.until):
            rows.append(dict(
                id=item.pk, revision=item.revision, date=day, title=item.title,
                kind=item.kind, label=item.get_kind_display(), classes=classes,
                starts=item.starts, until=item.until, session=item.session,
                first=item.first, last=item.last, place=item.place, notes=item.notes,
            ))
            day += WEEK
    return sorted(rows, key=lambda x: (x["date"], x["session"], x["first"], x["id"]))


def describe(row):
    period = str(row["first"])
    if row["last"] != row["first"]:
        period += "–" + str(row["last"])
    parts = [row["date"].strftime("%d/%m/%Y"), ("Sáng" if not row["session"] else "Chiều")
             + " tiết " + period, row["title"], ", ".join(row["classes"]), row["place"]]
    return " · ".join(filter(None, parts))


def validate_calendar(year):
    """Called inside the year lock after edits from either calendar."""
    rows = occurrences(year, date(year.start, 8, 1), date(year.start + 1, 7, 31))
    from .supplements import calendar_rows
    rows.extend(calendar_rows(year))
    if not rows:
        return
    weeks = teaching_weeks(year)
    taken = {}
    for row in rows:
        day = row["date"]
        for period in range(row["first"], row["last"] + 1):
            key = day, row["session"], period
            other = taken.get(key)
            for week, group in weeks.get(monday(day), []):
                if len({d.monday for d in group.values()}) > 1:
                    raise ValueError("Hãy đồng bộ ngày bắt đầu tuần giữa các khối trước.")
                for grade in {int(c[0]) for c in year.targets}:
                    draft = group.get(grade)
                    schedule = draft.schedule if draft else year.schedule
                    off = draft.holidays if draft else opening_break(year, week, schedule)
                    for slot in schedule:
                        if (slot[:3] == [day.weekday(), row["session"], period]
                                and slot[3].startswith(str(grade)) and slot[3] in year.targets
                                and (slot not in off or row.get("supplement"))):
                            other = "lớp " + slot[3]
            if other:
                raise ValueError(f"Trùng lịch {other} với {describe(row)}. Hãy chọn tiết khác.")
            taken[key] = row["title"]


def parse_day(value):
    try:
        return date.fromisoformat(value)
    except (TypeError, ValueError):
        raise ValueError("Kiểm tra ngày hoạt động.") from None


def change(year, data):
    action = data.get("action")
    if action == "create":
        item = ScheduleActivity(year=year)
    elif action in ("edit", "delete"):
        item = year.activities.select_for_update().filter(pk=number(data, "id")).first()
        if not item or item.revision != number(data, "revision"):
            return error("Hoạt động đã thay đổi. Hãy tải lại lịch.", 409)
        if action == "delete":
            item.delete()
            return JsonResponse({"ok": True})
        item.revision += 1
    else:
        raise ValueError("Chọn thao tác hợp lệ.")
    item.starts = parse_day(data.get("starts"))
    item.until = parse_day(data.get("until") or data.get("starts"))
    if not date(year.start, 8, 1) <= item.starts <= item.until < date(year.start + 1, 8, 1):
        raise ValueError("Ngày bắt đầu và kết thúc phải đúng thứ tự, trong năm học từ tháng 8 đến tháng 7.")
    item.session, item.first, item.last = [number(data, k) for k in ("session", "first", "last")]
    if item.session not in (0, 1) or not 1 <= item.first <= item.last <= 5:
        raise ValueError("Chọn buổi và khoảng tiết từ 1 đến 5.")
    item.kind = data.get("kind")
    if item.kind not in dict(ScheduleActivity.KINDS):
        raise ValueError("Chọn loại hoạt động.")
    for field in ("title", "place", "notes"):
        text = data.get(field, "").strip()
        if ((field == "title" and not text) or (text and not text.isprintable())
                or len(text) > item._meta.get_field(field).max_length):
            raise ValueError("Nhập tên hoạt động và kiểm tra độ dài, ký tự của các trường.")
        setattr(item, field, text)
    classes = set(data.getlist("classes"))
    if not classes <= year.targets.keys():
        raise ValueError("Chỉ chọn lớp đang hoạt động trong năm học này.")
    item.save()
    rosters = [StudentRoster.objects.get_or_create(year=year, class_code=c, defaults={"join_code": token_urlsafe(24)})[0] for c in sorted(classes)]
    if action == "edit":
        rosters.extend(item.rosters.filter(class_code=None))
    item.rosters.set(rosters)
    validate_calendar(year)
    return JsonResponse({"id": item.pk})


def number(data, key):
    raw = data.get(key, "")
    if not raw.isascii() or not raw.isdigit() or len(raw) > 18:
        raise ValueError("Kiểm tra thông tin hoạt động.")
    return int(raw)


@private
@transaction.atomic
def schedule(request, year, start):
    if not year:
        raise ValueError("Hãy thiết lập năm học trước.")
    if request.method == "POST":
        year = AcademicYear.objects.select_for_update().get(pk=year.pk)
        return change(year, request.POST)
    code = request.GET.get("class", "")
    if code and code not in year.targets:
        raise ValueError("Lớp chưa được thiết lập trong năm học này.")
    today = timezone.localdate()
    low, high = date(start, 8, 1), date(start + 1, 7, 31)
    selected = parse_day(request.GET["date"]) if request.GET.get("date") else today
    if not low <= selected <= high:
        if request.GET.get("date"):
            raise ValueError("Chọn ngày trong năm học.")
        selected = year.first_monday or low
    first = monday(selected)
    last = first + 6 * DAY
    # Navigation follows calendar Mondays even if a report moved to a different week.
    calendar_week = None
    if year.first_monday:
        number = next((n for n in range(1, 36) if teaching_monday(year, n) == first), 0)
        if 1 <= number <= 35:
            calendar_week = number
    calendar = teaching_weeks(year)
    weeks = calendar.get(first, [])
    week = None
    slots = []
    warning = ""
    if len(weeks) > 1 or any(d.monday != first for _, group in weeks for d in group.values()):
        warning = "Lịch tuần chưa thống nhất. Kiểm tra ngày bắt đầu tuần trong Báo giảng."
    elif weeks:
        week, group = weeks[0]
        library = week_materials(year)
        for grade in sorted({int(c[0]) for c in year.targets if not code or code == c}):
            plan = state(year, week, grade, drafts=group, materials_by_grade=library)
            off = plan.get("holidays", [])
            rows = plan["schedule"]
            pairs = assigned_slots(rows, plan["lessons"], off) if plan["lessons"] else (
                (slot, None) for slot in rows
            )
            for item in plan.get("extras", []):
                d, session, period, cls = item["slot"]
                if not code or cls == code:
                    slots.append(dict(date=first+d*DAY,session=session,first=period,last=period,
                                      code=cls,off=False,lesson=None,subject=item["subject"],
                                      title=item["subject"]+" · "+item["title"]))
            for slot, lesson in pairs:
                d, session, period, cls = slot
                if cls not in year.targets or code and cls != code:
                    continue
                slots.append(dict(date=first + d * DAY, session=session, first=period, last=period,
                                  code=cls, off=slot in off, lesson=lesson,
                                  title=" ".join(lesson_cells(lesson)).strip() if lesson else "Tiết dạy"))
        if calendar_week and week != calendar_week:
            warning = f"Báo giảng tuần {week} đã được lưu vào tuần {calendar_week} của năm học. Lịch bên dưới theo bản đã lưu."
    elif calendar_week:
        warning = f"Báo giảng tuần {calendar_week} đã chuyển sang ngày khác."
    elif not year.first_monday:
        warning = "Cần thiết lập ngày bắt đầu tuần 1 để tính lịch dạy."
    holidays = list(year.calendar_events.filter(
        kind="holiday", archived_roster=None, confirmed=True, starts__lte=last,
    ).values("title", "starts", "ends", "class_code"))
    return JsonResponse(dict(
        monday=first, today=today, week=week, slots=slots, warning=warning,
        calendarWeek=calendar_week, firstDay=year.first_monday,
        reviewWeek=(weeks[0][0] if weeks else calendar_week) if warning else None,
        activities=occurrences(year, first, last, code=code),
        holidays=[h for h in holidays if (h["ends"] or h["starts"]) >= first
                  and (not code or h["class_code"] in ("", code, code[0]))],
    ))
