"""Recognize Global Success Starter, Review and Fun time lesson plans."""

import re

from .word_materials import block_text


class ReviewError(ValueError):
    pass


def topic(text):
    return " ".join(re.findall(r"\w+", text.casefold()))


def starter_matches(ppct, material):
    """A Grade 5 appendix and the main plan use different Starter topics."""
    topics = material.get("topics", [])
    for week in ppct.values():
        for row in week:
            if len(row) > 6 and row[6].upper().startswith("STARTER · "):
                label, _, name = row[6].split(" · ", 1)[1].partition(".")
                if label not in ("A", "B", "C") or len(topics) != 3 or (
                    topic(topics["ABC".index(label)]) != topic(name)
                ):
                    return False
    return True


def starter_sections(blocks, lines, grade):
    starts = [i for i, s in enumerate(lines) if s.upper().startswith("I. OBJECTIVES")]
    if len(starts) != 3 or grade not in (3, 4, 5):
        raise ReviewError("Starter dành cho khối 3–5. Cần đủ ba phần A, B, C có mục I. OBJECTIVES.")
    titles, borders = [], []
    for pos, start in enumerate(starts):
        lower = starts[pos - 1] + 1 if pos else 0
        header = next((i for i in range(start - 1, lower - 1, -1)
                       if re.match(r"^STARTER\b", lines[i], re.I)), None)
        if header is None:
            raise ReviewError("Cần tiêu đề Starter trước mỗi phần A, B, C.")
        caption = " ".join(lines[header:start]).strip()
        match = re.fullmatch(
            r"STARTER\s*[:.\-–—]?\s*(?:([ABC])|(?:Period|Lesson)\s*([123]))"
            r"\s*[.:\-–—]?\s+(.+)", caption, re.I | re.S,
        )
        if not match or (match[1] or match[2]).upper() not in ("ABC"[pos], str(pos + 1)):
            raise ReviewError("Kiểm tra thứ tự Starter A, B, C hoặc Period 1, 2, 3 và tên từng bài.")
        titles.append(" ".join(match[3].split()))
        borders.append(next((i for i in range(header - 1, lower - 1, -1)
                             if re.match(r"^(School:|Week:|Grade:)", lines[i], re.I)), header))
    # Many publisher files leave the Grade field blank.
    grades = set(re.findall(r"(?:TIẾNG ANH|GRADE|KHỐI|LỚP)\s*:?\s*(\d+)\b",
                            "\n".join(lines[:starts[0]]).upper()))
    first_topics = {3: "numbers", 4: "hello again", 5: "back to school"}
    if (grades and grades != {str(grade)}) or (
        not grades and topic(titles[0]) != first_topics[grade]
    ):
        raise ReviewError(f"Kiểm tra khối của giáo án Starter. Đang chọn khối {grade}.")
    sections = []
    for start, end in zip(starts, borders[1:] + [len(lines)]):
        while end > start and not lines[end - 1] and not blocks[end - 1]._element.xpath(".//a:blip"):
            end -= 1
        if not "".join(lines[start:end])[len("I. OBJECTIVES"):].strip():
            raise ReviewError("Thiếu nội dung giáo án Starter sau mục I. OBJECTIVES.")
        sections.append(blocks[start:end])
    return "starter", sections, {"topics": titles}


def review_sections(document, grade):
    """Return the file key, ordered lesson bodies and matching metadata."""
    blocks = list(document.iter_inner_content())
    lines = []
    for block in blocks:
        line = block_text(block).strip()
        if re.match(r"^UNIT\s+\d+", line, re.I):
            return None
        lines.append(line)
        if line.upper().startswith("I. OBJECTIVES"):
            break
    if any(re.match(r"^STARTER\b", s, re.I) for s in lines):
        lines.extend(block_text(b).strip() for b in blocks[len(lines):])
        return starter_sections(blocks, lines, grade)
    if not any(re.match(r"^(REVIEW|FUN TIME)\b", s, re.I) for s in lines):
        return None
    first = len(lines) - 1
    if not lines[first].upper().startswith("I. OBJECTIVES"):
        raise ReviewError("Thiếu mục I. OBJECTIVES của giáo án Review hoặc Fun time.")
    lines.extend(block_text(b).strip() for b in blocks[first + 1:])
    starts = [i for i, s in enumerate(lines) if s.upper().startswith("I. OBJECTIVES")]
    labels, sections, boundaries = [], [], []
    for period, start in enumerate(starts, 1):
        lower = max(0, start - 6)
        header = next((i for i in range(start - 1, lower - 1, -1)
                       if re.match(r"^(REVIEW|FUN TIME|EXTENSION ACTIVITIES)(?:\s+[1-4]|\s*&|$)", lines[i], re.I)), None)
        if header is None:
            raise ReviewError("Kiểm tra tiêu đề Review hoặc Fun time trước mỗi tiết.")
        labels.append(" ".join(lines[header].upper().split()))
        caption = " ".join(lines[header + 1:start])
        numbers = re.findall(r"\b(?:Lesson|Period)\s+(\d+)", caption, re.I)
        if not numbers or any(int(n) != period for n in numbers):
            raise ReviewError("Các tiết Review hoặc Fun time phải đủ và đúng thứ tự từ tiết 1.")
        prefix = next((i for i in range(header - 1, max(-1, header - 10), -1)
                       if re.match(r"^(School:|Week:|Teacher[’']s name:)", lines[i], re.I)), header)
        boundaries.append(prefix)
    fun = labels[0].startswith("FUN TIME")
    match = re.match(r"(?:FUN TIME|REVIEW(?: & FUN TIME)?) ([1-4])\b", labels[0])
    if not match or len(starts) != (2 if fun else 3):
        raise ReviewError("Mỗi tệp cần đủ 2 tiết Fun time hoặc 3 tiết Review của một bài.")
    number = int(match[1])
    if fun:
        valid = all(s.startswith("FUN TIME ") for s in labels)
    elif grade == 3:
        valid = all(s.startswith("REVIEW") for s in labels[:2]) and "FUN TIME" in labels[2]
    else:
        valid = all(s.startswith("REVIEW") or (
            i == 2 and grade >= 4 and s.startswith("EXTENSION ACTIVITIES")
        ) for i, s in enumerate(labels))
    if not valid:
        raise ReviewError(f"Kiểm tra khối {grade} và thứ tự các phần Review, Fun time trong tệp.")
    cover = "\n".join(lines[:first])
    if any("FUN TIME" in s for s in labels) and not fun:
        detected = 3
    elif "Teacher’s name:" in cover and "School:" in cover:
        detected = 1
    elif fun or re.search(r"Lesson\s+1\s*[-–—]\s*Period", cover, re.I):
        detected = 2
    elif "School:" in cover:
        detected = 4
    else:
        detected = 5 if "Week:" in cover else None
    explicit = set(re.findall(r"(?:TIẾNG ANH|GRADE|KHỐI|LỚP)\s*:?\s*(\d+)\b", cover.upper()))
    if (explicit and explicit != {str(grade)}) or (not explicit and detected != grade) or (fun and grade > 2):
        raise ReviewError(f"Kiểm tra lại khối của giáo án. Đang chọn khối {grade}.")
    for i, start in enumerate(starts):
        end = boundaries[i + 1] if i + 1 < len(starts) else len(lines)
        while end > start and not lines[end - 1] and not blocks[end - 1]._element.xpath(".//a:blip"):
            end -= 1
        if end <= start or not "".join(lines[start:end])[len("I. OBJECTIVES"):].strip():
            raise ReviewError("Thiếu nội dung giáo án sau mục I. OBJECTIVES.")
        sections.append(blocks[start:end])

    ids = [int(n) for label in labels for n in re.findall(r"\b[1-4]\b", label)]
    warning = ""
    if any(n != number for n in ids):
        # Two publisher packs have stale subheadings. Require corroborating
        # textbook pages in all three lessons, never trust the filename alone.
        expected = {(2, 3): [54, 55, 56], (4, 2): [74, 75, 76]}.get((grade, number))
        pages = [re.search(r"(?:Pupil|Student)[’']s book:\s*Pages?\s+(\d+)",
                           "\n".join(map(block_text, section)), re.I) for section in sections]
        if not expected or [int(p[1]) if p else None for p in pages] != expected:
            raise ReviewError("Số bài trong các tiêu đề không thống nhất. Kiểm tra tệp trước khi tải lại.")
        warning = (f"Review {number} có tiêu đề phụ khác số bài. Đã đối chiếu trang "
                   f"{expected[0]}–{expected[-1]} trong sách. Hãy kiểm tra lại tệp.")
    return ("fun" if fun else "review") + f"-{number}", sections, {"warning": warning} if warning else {}


def pack_name(key, grade):
    if key == "starter":
        return "Starter"
    kind, number = key.split("-")
    if kind == "fun":
        return f"Fun time {number}"
    return f"Review {number}" + (f" & Fun time {number}" if grade == 3 else "")


def pack_index(ppct, grade):
    """Map annual period numbers to pack keys before reserve weeks and holidays."""
    result = {}
    items = sorted(
        (row for week in ppct.values() for row in week if not row[1] and row[0]),
        key=lambda row: row[0],
    )
    current = None
    for row in items:
        num, title = row[0], row[6]
        starter = re.match(r"^STARTER · ([ABC])\.", title, re.I)
        if grade >= 3 and starter:
            result[num] = ("starter", "ABC".index(starter[1].upper()) + 1)
            continue
        match = re.match(r"^(Review|Fun time) ([1-4])\b", title, re.I)
        if match:
            key = ("review-" if match[1].lower() == "review" else "fun-") + match[2]
            if grade <= 2:
                period = 1 + sum(k == key for k, _ in result.values())
                if "self-check" in title.lower():
                    # The two Self-check periods start at activities 1 and 4.
                    # A legacy label with neither a range nor a predecessor
                    # does not identify a lesson reliably.
                    start = re.search(r"Self-check · ([14])\.", title, re.I)
                    if start:
                        period = 2 if start[1] == "1" else 3
                    elif period == 1:
                        continue
            elif "extension" in title.lower():
                period = 3
            else:
                period = 2 if re.search(r"Activity\s+3\b", title, re.I) else 1
            current = key
        elif grade >= 3 and current and title.upper().startswith(("FUN TIME", "EXTENSION ACTIVITIES")):
            if result.get(num - 1) != (current, 2):
                continue
            key, period = current, 3
        else:
            continue
        if period <= (2 if key.startswith("fun-") else 3):
            result[num] = (key, period)
    return result


def review_sequence_conflict(ppct, grade):
    if grade not in (3, 4):
        return False
    by_number = {row[0]: row for week in ppct.values() for row in week}
    # Some distributed plans repeat Review 2 between Units 15 and 16.
    return (by_number.get(102, [None, None])[1] == 15
            and by_number.get(106, [None, None])[1] == 16
            and all(len(by_number.get(n, [])) > 6 and by_number[n][6].upper().startswith("REVIEW 2 ")
                    for n in (68, 69, 103, 104)))


def annotate_packs(ppct, grade, lessons):
    if not any(not row[1] and row[0] for row in lessons):
        return lessons
    index = pack_index(ppct, grade)
    conflict = review_sequence_conflict(ppct, grade)
    result = []
    for row in lessons:
        if row[0] not in index:
            result.append(row)
            continue
        key, period = index[row[0]]
        if key == "starter":
            result.append([*row[:7], {"key": key, "period": period}])
            continue
        label, _, detail = row[6].partition(" · ")
        if conflict and row[0] in (103, 104, 105):
            key = "review-3"
        number = key.split("-")[1]
        if label.lower().startswith("fun time"):
            label = "Fun time " + number
        elif label.lower().startswith("review"):
            label = "Review " + number
        else:
            label = f"Review {number} · Extension activities"
        title = " · ".join(filter(None, (label, detail)))
        result.append([*row[:6], title, {"key": key, "period": period}])
    return result
