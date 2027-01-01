"""Teaching weeks are numbered independently of the civil calendar."""
from datetime import date, timedelta

from django.utils import timezone

DAY = timedelta(days=1)
WEEK = 7 * DAY


def monday(day):
    return day - day.weekday() * DAY


def teaching_monday(year, week):
    dates = year.calendar.get("dates", [])
    if 1 <= week <= len(dates):
        return date.fromisoformat(dates[week - 1])
    first = year.first_monday or date(year.start, 9, 7)
    return monday(first) + (week - 1) * WEEK


def days_off(year, week, rows):
    first = teaching_monday(year, week)
    breaks = year.calendar.get("breaks", [])

    def off(day):
        return ((week == 1 and year.first_monday and day < year.first_monday)
                or any(b["starts"] <= day.isoformat() <= b["ends"] for b in breaks))

    return [r for r in rows if off(first + r[0] * DAY)]


def reference(start):
    opening = date(start, 9, 5)
    return dict(opening=opening.isoformat(), first=(monday(opening) + WEEK).isoformat(),
                split=18, breaks=[], overrides={})


def build(start, data, year):
    if not isinstance(data, dict):
        raise ValueError("Kiểm tra lịch năm học.")

    def day(value):
        if isinstance(value, str):
            try:
                parsed = date.fromisoformat(value)
                if parsed.isoformat() == value and date(start, 8, 1) <= parsed < date(start+1, 8, 1):
                    return parsed
            except ValueError:
                pass
        raise ValueError("Nhập ngày hợp lệ trong năm học đã chọn.")

    first = day(data.get("first"))
    opening = day(data.get("opening"))
    split = data.get("split")
    if type(split) is not int or not 1 <= split < 35:
        raise ValueError("Học kỳ I cần từ 1 đến 34 tuần để đủ 35 tuần thực học.")
    breaks = data.get("breaks")
    overrides = data.get("overrides")
    if (not isinstance(breaks, list) or len(breaks) > 100 or not isinstance(overrides, dict)
            or not overrides.keys() <= {str(i) for i in range(2, 36)}):
        raise ValueError("Kiểm tra các kỳ nghỉ và tuần điều chỉnh.")
    rest = set()
    periods = []
    for item in breaks:
        if not isinstance(item, dict) or not isinstance(item.get("title"), str):
            raise ValueError("Kiểm tra kỳ nghỉ.")
        title = item["title"].strip()
        low, high = day(item.get("starts")), day(item.get("ends"))
        if not 0 < len(title) <= 150 or not title.isprintable() or low > high:
            raise ValueError("Nhập tên kỳ nghỉ và ngày kết thúc từ ngày bắt đầu trở đi.")
        rest.update(low + n * DAY for n in range((high-low).days+1))
        periods.append(dict(title=title, starts=low.isoformat(), ends=high.isoformat()))
    if first in rest or first.weekday() == 6:
        raise ValueError("Ngày học đầu tiên không thể là Chủ nhật hoặc ngày nghỉ.")
    saved = {}
    if year:
        for n, d in year.weeklydraft_set.filter(archived_empty=False).values_list("week", "monday"):
            saved.setdefault(n, set()).add(d)
    warnings = []
    if first < opening or first.month != 9:
        warnings.append("Ngày học đầu tiên nằm trước khai giảng hoặc ngoài tháng 9. Hãy đối chiếu lịch trường.")
    dates = []
    cursor = monday(first)
    skipped = []
    for n in range(1, 36):
        custom = overrides.get(str(n))
        if str(n) in overrides:
            chosen = day(custom)
            if chosen.weekday() or chosen < cursor:
                raise ValueError(f"Tuần {n} phải bắt đầu vào thứ Hai sau tuần trước.")
            cursor = chosen
        while all(cursor + i * DAY in rest for i in range(6)):
            if custom is not None:
                raise ValueError(f"Tuần {n} trùng kỳ nghỉ cả tuần.")
            skipped.append(cursor.isoformat())
            cursor += WEEK
        if cursor + 5 * DAY >= date(start + 1, 8, 1):
            raise ValueError("Không đủ thời gian cho 35 tuần. Kiểm tra ngày đầu năm và các kỳ nghỉ.")
        if n in saved:
            if saved[n] != {cursor}:
                warnings.append(f"Tuần {n} giữ ngày báo giảng đã lưu. Kiểm tra lại lịch các khối.")
            elif any(cursor+i*DAY in rest for i in range(6)):
                warnings.append(f"Tuần {n} đã lưu. Kiểm tra các tiết nghỉ trong báo giảng.")
        dates.append(cursor)
        cursor += WEEK
    occupied = {}
    for n, d in enumerate(dates, 1):
        for actual in saved.get(n, {d}):
            if actual in occupied:
                raise ValueError(f"Tuần {n} trùng tuần {occupied[actual]} đã có lịch. Điều chỉnh ngày trước khi lưu.")
            occupied[actual] = n
    if dates[split-1]+5*DAY >= date(start+1, 1, 18):
        warnings.append("Học kỳ I kết thúc từ 18/01 trở đi. Kiểm tra lịch trường.")
    if dates[-1]+5*DAY >= date(start+1, 5, 31):
        warnings.append("Năm học kết thúc từ 31/05 trở đi. Kiểm tra lịch trường.")
    return dict(opening=opening.isoformat(), first=first.isoformat(), split=split,
                breaks=periods, overrides=overrides, dates=[d.isoformat() for d in dates],
                skipped=skipped, warnings=warnings,
                saved={str(k): sorted(d.isoformat() for d in v) for k, v in saved.items()})


def current_week(year):
    today = monday(timezone.localdate())
    moved = {}
    for n, d in year.weeklydraft_set.filter(archived_empty=False, week__lte=35).values_list("week", "monday"):
        moved.setdefault(n, set()).add(d)
    effective = ((d, n) for n in range(1, 36) for d in moved.get(n, {teaching_monday(year, n)}))
    return max((pair for pair in effective if pair[0] <= today), default=(None, 1))[1]


def apply(year, plan):
    year.first_monday = date.fromisoformat(plan["first"])
    year.calendar = {k: v for k, v in plan.items() if k not in ("warnings", "saved")}
    year.calendar_revision += 1
    year.save()
    year.calendar_events.filter(from_calendar=True).delete()
    for item in plan["breaks"]:
        year.calendar_events.create(kind="holiday", from_calendar=True, **item)
