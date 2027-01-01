"""Weekly curriculum positions are independent of cancelled classes."""

from collections import Counter

from .review_materials import annotate_packs

END_OF_YEAR = [69, 70]


def validate_reserves(values):
    if not isinstance(values, dict) or not values.keys() <= {"1", "2"}:
        raise ValueError("Chỉ khối 1 và 2 có tiết dự phòng.")
    for slots in values.values():
        if (
            not isinstance(slots, list)
            or len(slots) != 2
            or any(type(n) is not int or not 1 <= n <= 70 for n in slots)
            or slots[0] >= slots[1]
        ):
            raise ValueError("Chọn hai tiết dự phòng khác nhau theo thứ tự trong năm.")
    return values


def validate_holidays(values, rows):
    if not isinstance(values, list) or len(values) > len(rows):
        raise ValueError("Kiểm tra các tiết nghỉ.")
    for i, slot in enumerate(values):
        if (
            not isinstance(slot, list)
            or slot not in rows
            or any(type(n) is not int for n in slot[:3])
            or slot in values[:i]
        ):
            raise ValueError("Tiết nghỉ phải có trong lịch và chỉ chọn một lần.")
    return sorted(values)


def week_lessons(ppct, week, grade, reserves):
    if not ppct:
        return []
    if grade > 2 or (reserves == END_OF_YEAR and week < 35):
        return annotate_packs(ppct, grade, ppct.get(str(week), []))
    by_number = {row[0]: row for group in ppct.values() for row in group}
    result = []
    for pos in (2 * week - 1, 2 * week):
        if pos in reserves:
            result.append([0, 0, 0, 0, 0, 0, "Tiết dự phòng"])
        else:
            n = pos - sum(r < pos for r in reserves)
            if n not in by_number:
                return []
            result.append(by_number[n])
    return annotate_packs(ppct, grade, result)


def assigned_slots(rows, lessons, holidays):
    counts = Counter()
    for row in sorted(rows):
        cls = row[3]
        lesson = lessons[counts[cls]]
        counts[cls] += 1
        if list(row) in holidays:
            lesson = [0, 0, 0, 0, 0, 0, "Nghỉ"]
        yield row, lesson


def required_units(rows, lessons, holidays):
    if not lessons:
        return set()
    if not holidays:
        return {item[1] for item in lessons if item[1]}
    return {item[1] for _, item in assigned_slots(rows, lessons, holidays) if item[1]}


def required_packs(rows, lessons, holidays):
    if not lessons:
        return set()
    return {item[7]["key"] for _, item in assigned_slots(rows, lessons, holidays) if len(item) > 7}
