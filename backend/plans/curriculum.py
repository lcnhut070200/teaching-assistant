"""Parse Global Success PPCT tables without inventing missing or ambiguous periods."""

import re


class CurriculumGradeError(ValueError):
    """The document does not identify the selected grade."""


def _check_grade(text, grade):
    # Restrict inference to the heading. Period counts and unit numbers in the
    # body are not evidence of a grade.
    lines = [
        " ".join(line.upper().split())
        for line in text.splitlines()
        if line.strip()
    ][:6]
    grades = set(re.findall(r"\b(?:KHỐI|LỚP|GRADE)\s*:?\s*(\d+)\b", " ".join(lines)))
    # Some source files put the grade directly after the subject, sometimes
    # on the line below the document type.
    for index, line in enumerate(lines):
        title = re.search(
            r"\b(?:KẾ HOẠCH DẠY HỌC|PHÂN PHỐI CHƯƠNG TRÌNH|PPCT)\s*[:–-]?\s*(.*)",
            line,
        )
        if title:
            line = title[1] or (lines[index + 1] if index + 1 < len(lines) else "")
        elif index or grades:
            continue
        match = re.fullmatch(r"([^\d]+?)\s*(\d+)(?:\s*[-–].*)?", line)
        if match and match[1] not in {"TUẦN", "TIẾT", "UNIT", "LESSON"}:
            grades.add(match[2])
    if grades != {str(grade)}:
        raise CurriculumGradeError(f"Kiểm tra lại PPCT. Tiêu đề cần ghi rõ khối {grade}.")


def _rows(source):
    for page in source:
        for table in page.find_tables().tables:
            for row in table.extract():
                yield [str(c or "").replace("\u200b", "").strip() for c in row]


def _special(num, title):
    return [num, 0, 0, 0, 0, 0, title]


def early_curriculum(source):
    """Group the 68 numbered periods before placement of the two reserve periods."""
    return _early_rows(_rows(source))


def _early_rows(rows):
    unit = section = subtitle = active = None
    lessons = {}
    periods = {}
    for row in rows:
        if len(row) < 3:
            continue
        num, name, content = row[:3]
        name = " ".join(name.split())
        if name and not num:
            match = re.fullmatch(r"Unit (\d+)", name, re.I)
            unit = int(match[1]) if match else None
            section = subtitle = active = None
            if re.fullmatch(r"Fun time [1-4]", name, re.I):
                section = name
            elif (
                re.fullmatch(r"Review [1-4]", name, re.I) and content == "Phil and Sue"
            ):
                section, subtitle = name, content
        elif num:
            active = None
            if not num.isdecimal():
                continue
            n = int(num)
            if n in lessons or n in periods:
                raise ValueError("Trùng số tiết trong PPCT.")
            match = re.fullmatch(r"Lesson ([123])", name, re.I)
            if match and unit:
                active = []
                lessons[n] = (unit, int(match[1]), active)
            elif section and not name and content and (section.lower().startswith("fun time") or re.match(r"\d+\.", content)):
                label = " · ".join(
                    s for s in (section, subtitle, " ".join(content.split())) if s
                )
                periods[n] = _special(n, label)
        elif section and subtitle and content == "Self-check":
            subtitle = content
        # The last Unit activity can continue at the top of the next page.
        if active is not None:
            active.extend(map(int, re.findall(r"(?m)^\s*(\d+)\.", content)))
    for num, (unit, lesson, activities) in lessons.items():
        lo, hi = [(1, 2), (3, 5), (6, 8)][lesson - 1]
        if activities == list(range(lo, hi + 1)):
            periods[num] = [num, unit, lesson, lo, hi, lesson]
    weeks = {
        str(n // 2 + 1): [periods[n], periods[n + 1]]
        for n in range(1, 69, 2)
        if n in periods and n + 1 in periods
    }
    if not weeks:
        raise ValueError("Không đọc được các tiết trong PPCT.")
    return weeks


def _period(num, unit, title):
    match = re.fullmatch(
        r"UNIT (\d+) Lesson ([123])\s*[-–]\s*Activity ([14])\s*[-–]\s*([36])",
        unit + " " + title,
    )
    if match:
        u, lesson, first, last = map(int, match.groups())
        if last - first == 2 and 1 <= u <= 20:
            period = (lesson - 1) * 2 + (1 if first == 1 else 2)
            return [num, u, lesson, first, last, period]
    if not unit:
        if re.fullmatch(r"Kiểm tra Học kì [12]|Chữa bài|Làm quen với .+", title):
            return _special(num, title)
    elif unit == "STARTER" and re.fullmatch(r"[ABC]\. .+", title):
        return _special(num, unit + " · " + title)
    elif re.fullmatch(r"REVIEW [1-4]|FUN TIME|EXTENSION ACTIVITIES", unit):
        if re.fullmatch(r"Activity \d+\s*[-–]\s*\d+|Extension activities", title):
            return _special(num, unit + " · " + title)
    return None


def _columns(row):
    nums, units, titles = [[s.strip() for s in c.splitlines() if s.strip()] for c in row[1:4]]
    # The first introductory period and final tests have blank Unit cells.
    if len(titles) >= 4 and titles[0].startswith("Làm quen với "):
        titles = [" ".join(titles[:-3]), *titles[-3:]]
        units.insert(0, "")
    if len(titles) >= 2 and titles[-1] == "Chữa bài":
        units += ["", ""]
    if len(nums) == len(titles) == 1 and not units:
        units = [""]
    return nums, units, titles


def curriculum(source, grade=4):
    return curriculum_rows(source[0].get_text(), _rows(source), grade)


def curriculum_rows(heading, rows, grade):
    if grade not in range(1, 6):
        raise ValueError("Khối phải từ 1 đến 5.")
    _check_grade(heading, grade)
    if grade <= 2:
        return _early_rows(rows)
    weeks = {}
    week = None
    for row in rows:
        if len(row) < 4:
            continue
        match = re.fullmatch(r"Tuần\s+(\d+)", row[0])
        if match:
            week = int(match[1])
            items = []
        elif row[0] or week is None:
            week = None
            continue
        # Grade 4 wraps EXTENSION ACTIVITIES inside one cell.
        row[2] = re.sub(r"EXTENSION\s+ACTIVITIES", "EXTENSION ACTIVITIES", row[2])
        nums, units, titles = _columns(row)
        if not len(nums) == len(units) == len(titles):
            week = None
            continue
        for num, unit, title in zip(nums, units, titles):
            expected = week * 4 - 3 + len(items)
            item = _period(expected, unit, title)
            if num != str(expected) or item is None:
                week = None
                break
            items.append(item)
        if week is not None and len(items) == 4:
            if str(week) in weeks:
                raise ValueError(f"Trùng tuần {week} trong PPCT.")
            weeks[str(week)] = items
            week = None
    if not weeks:
        raise ValueError("Không đọc được các tuần trong PPCT.")
    return weeks
