"""Validate a complete timetable against the class roster for its revision."""

import json
import re
from collections import Counter


def decode(value):
    try:
        return json.loads(value)
    except (ValueError, RecursionError):
        raise ValueError("Lịch học chưa hợp lệ.") from None


def timetable(data, expected=None, *, allow_unscheduled=False):
    rows = decode(data.get("schedule", ""))
    if not isinstance(rows, list) or len(rows) > 60:
        raise ValueError("Lịch học chưa hợp lệ.")
    times = {}
    counts = Counter()
    for row in rows:
        if not (
            isinstance(row, list)
            and len(row) == 4
            and all(type(x) is int for x in row[:3])
            and 0 <= row[0] <= 5
            and row[1] in (0, 1)
            and 1 <= row[2] <= 5
            and isinstance(row[3], str)
            and re.fullmatch(r"[1-5][\w.-]{1,15}", row[3])
        ):
            raise ValueError("Kiểm tra thứ, buổi, tiết và tên lớp khối 1–5.")
        time = tuple(row[:3])
        if time in times:
            session = "chiều" if row[1] else "sáng"
            raise ValueError(
                f"Trùng lịch {times[time]} và {row[3]} vào thứ {row[0] + 2}, {session} tiết {row[2]}."
            )
        times[time] = row[3]
        counts[row[3]] += 1

    # Older clients submitted only four-period Grade 4 schedules.
    targets = expected
    if targets is None:
        targets = (
            decode(data["targets"])
            if "targets" in data
            else {c: 4 for c in counts if c.startswith("4")}
        )
    if not isinstance(targets, dict) or not 1 <= len(targets) <= 60:
        raise ValueError("Cần ít nhất một lớp.")
    if len({c.casefold() for c in targets}) != len(targets):
        raise ValueError("Tên lớp đã có trong lịch.")
    grades = {}
    for cls, total in targets.items():
        if (
            not re.fullmatch(r"[1-5][\w.-]{1,15}", cls)
            or type(total) is not int
            or not 0 <= total <= 60
            or (not total and not allow_unscheduled)
        ):
            raise ValueError("Kiểm tra tên lớp và số tiết mỗi tuần.")
        if total and grades.setdefault(cls[0], total) != total:
            raise ValueError(f"Các lớp khối {cls[0]} phải cùng số tiết.")
    if counts.keys() - targets.keys():
        raise ValueError("Lịch có lớp ngoài danh sách đã thiết lập.")
    for cls, total in targets.items():
        delta = counts[cls] - total
        if delta:
            raise ValueError(
                f"Lớp {cls} {'thừa' if delta > 0 else 'thiếu'} {abs(delta)} tiết."
            )
    # Keep entry order so reducing a quota flags the latest additions.
    return rows, targets
