"""Convert independent DOCX sources to keyed, partial weekly lessons."""

import re
import unicodedata

from docx.text.paragraph import Paragraph

from .supplement_word import clean, fragment
from .word_materials import MATERIAL_MAX_BYTES, open_word, rows


def fold(value):
    text = clean(value).casefold().replace("đ", "d").replace("\u200b", "")
    return "".join(
        c for c in unicodedata.normalize("NFD", text) if not unicodedata.combining(c)
    )


def label(value):
    return " ".join(re.findall(r"[a-z0-9]+", fold(value)))


def number(value, maximum, what):
    if not re.fullmatch(r"[0-9]{1,2}", value) or not 1 <= int(value) <= maximum:
        raise ValueError(f"Kiểm tra {what} (1–{maximum}).")
    return int(value)


def grade_set(value):
    if not value:
        return set()
    text = re.sub(r"\b(?:lop|khoi|grades?)\s*:?\s*", "", fold(value))
    if text in ("tat ca", "all", "toan truong"):
        return set(range(1, 6))
    grades = set()
    for part in re.split(r"[,;/&+]|\b(?:va|and)\b", text):
        span = re.fullmatch(r"\s*([1-5])(?:\s*(?:[-–—]|den|to)\s*([1-5]))?\s*", part)
        if not span or span[1] > (span[2] or span[1]):
            raise ValueError("Kiểm tra khối. Ví dụ 1, 3 hoặc 2–5.")
        grades.update(range(int(span[1]), int(span[2] or span[1]) + 1))
    return grades


def scope(grades, selected, where):
    if not grades and not selected:
        raise ValueError(f"{where} chưa ghi khối. Chọn khối áp dụng rồi phân tích lại.")
    return grades & selected if grades and selected else grades or selected


COLUMNS = {
    "week": ("tuan", "tuan hoc", "tuan day", "tuan thu", "so tuan", "week"),
    "grade": ("lop", "khoi", "khoi lop", "doi tuong", "grade", "grades"),
    "theme": (
        "chu de trong tam",
        "ten bai day",
        "ten bai hoc",
        "ten bai",
        "chu de",
        "noi dung bai day",
        "noi dung day hoc",
        "noi dung",
        "bai hoc",
        "bai day",
        "ten hoat dong",
        "hoat dong",
        "chu diem",
        "topic",
        "lesson",
        "title",
    ),
    "dates": ("ngay day du kien", "ngay day", "thoi gian", "ngay", "thoi diem", "date"),
    "sequence": (
        "thu tu trong tuan",
        "tiet trong tuan",
        "bai trong tuan",
        "thu tu bai",
        "sequence",
    ),
    "count": ("so tiet", "thoi luong tiet", "periods"),
}


def columns(row, overrides):
    names = list(map(label, row))
    mapping = {}
    for field, choices in COLUMNS.items():
        if field in overrides:
            index = overrides[field]
            if index < len(names):
                mapping[field] = index
        else:
            for name in choices:
                if name in names:
                    index = names.index(name)
                    if index not in overrides.values():
                        mapping[field] = index
                        break
    return mapping


def insert(result, week, grade, seq, item, source):
    # Unnumbered rows follow document order within this file, never across files.
    if not seq:
        seq = 1
        while (week, grade, seq) in result:
            old = result[week, grade, seq]
            if old.get("title", old.get("theme")) == item.get(
                "title", item.get("theme")
            ):
                raise ValueError(
                    f"Trùng {source} tuần {week}, khối {grade}. Ghi rõ thứ tự trong tuần."
                )
            seq += 1
    if (week, grade, seq) in result or seq > 60:
        raise ValueError(
            f"Trùng hoặc vượt số bài {source} tuần {week}, khối {grade}, bài {seq}."
        )
    result[week, grade, seq] = item


def curriculum(doc, options):
    selected = grade_set(options.get("ppctGrades"))
    overrides = {
        field: number(options[field + "Column"], 99, "số cột") - 1
        for field in COLUMNS
        if options.get(field + "Column")
    }
    if len(set(overrides.values())) != len(overrides):
        raise ValueError("Mỗi thông tin trong PPCT cần một cột riêng.")
    result = {}
    for i, table in enumerate(doc.tables, 1):
        mapping = {}
        previous = ""
        candidate = {}
        for line, row in enumerate(rows(table, repeat_merged=True), 1):
            if not any(row):
                continue
            if not mapping:
                header = columns(row, overrides)
                if not {"week", "theme"} <= header.keys():
                    continue
                if {"week", "theme"} <= overrides.keys():
                    # With custom columns, wait for a data row. Preserve optional
                    # column labels from the closest header above it.
                    raw_week = label(row[header["week"]])
                    if not re.fullmatch(r"(?:(?:tuan|week)(?: thu)?\s*)?\d+", raw_week):
                        candidate = header
                        continue
                    mapping = candidate or header
                else:
                    mapping = header
                    continue
            fields = {
                k: clean(row[j]) if j < len(row) else "" for k, j in mapping.items()
            }
            if label(fields["week"]) in COLUMNS["week"]:
                continue
            where = f"PPCT bảng {i}, dòng {line}"
            week = re.fullmatch(
                r"(?:(?:tuan|week)(?: thu)?\s*)?(\d{1,2})",
                label(fields["week"] or previous),
            )
            if (
                not week
                or not fields["theme"]
                or len(fields["theme"]) > 300
                or len(fields.get("dates", "")) > 80
            ):
                raise ValueError(
                    f"{where} cần tuần 1–35 và tên bài tối đa 300 ký tự. Kiểm tra cột trong Tùy chỉnh."
                )
            previous = week[1]
            w = number(previous, 35, "tuần")
            grades = scope(grade_set(fields.get("grade")), selected, where)
            count = number(fields.get("count") or "1", 60, "số tiết")
            seq = options.get("ppctSequence") or fields.get("sequence")
            first = number(seq, 60, "thứ tự bài") if seq else None
            for g in grades:
                start = first
                if count > 1 and not start:
                    start = 1 + next(
                        (n for n in range(60, 0, -1) if (w, g, n) in result), 0
                    )
                for offset in range(count):
                    order = start + offset if start else None
                    insert(
                        result,
                        w,
                        g,
                        order,
                        dict(theme=fields["theme"], dates=fields.get("dates", "")),
                        "PPCT",
                    )
    if not result:
        raise ValueError(
            "Không tìm thấy PPCT cho khối đã chọn. Kiểm tra cột Tuần và Tên bài hoặc chỉ định số cột trong Tùy chỉnh."
        )
    return result


HEADER = re.compile(
    r"^(?:ke hoach bai day|ke hoach day hoc|giao an|lesson plan|khbd)\b"
)
WEEK = re.compile(r"(?<!trong )\b(?:tuan|week)(?: thu)?\s*[:#.-]?\s*(\d{1,2})\b")
GRADE = re.compile(
    r"\b(?:khoi(?: lop)?|lop|grades?)\s*[:.-]?\s*([1-5](?:\s*(?:[-–—,/;&+]|den|va|and|to)\s*[1-5])*)(?!\w)"
)
ORDER = re.compile(
    r"\b(?:thu tu(?: trong tuan)?|(?:tiet|bai)(?: trong tuan)?|sequence)\s*[:#.-]?\s*(\d{1,2})\b"
)
TITLE = re.compile(
    r"^(?:chu de|chu diem|ten bai(?: day| hoc)?|bai(?: hoc| day)?|noi dung|topic|title|lesson)(?:\s+\d+)?\s*[:.–—-]\s*(.+)$"
)
SUBJECT = re.compile(r"^(?:mon(?: hoc)?|subject)\s*[:.–—-]\s*(.+)$")


def groups(doc):
    blocks = list(doc.iter_inner_content())
    texts = [fold(b.text) if isinstance(b, Paragraph) else "" for b in blocks]
    starts = [i for i, text in enumerate(texts) if HEADER.match(text)] or [0]
    for start, stop in zip(starts, [*starts[1:], len(blocks)]):
        weeks = [i for i in range(start, stop) if WEEK.match(texts[i])]
        if len(weeks) < 2:
            yield blocks[start:stop]
            continue
        # One subject/grade heading can introduce several weekly sections.
        prefix = [
            block
            for block, text in zip(blocks[start : weeks[0]], texts[start : weeks[0]])
            if HEADER.match(text) or GRADE.match(text) or SUBJECT.match(text)
        ]
        for first, last in zip(weeks, [*weeks[1:], stop]):
            yield prefix + blocks[first:last]


def metadata(blocks):
    lines = [
        (i, clean(line))
        for i, b in enumerate(blocks)
        if isinstance(b, Paragraph)
        for line in b.text.splitlines()
        if clean(line)
    ]
    weeks, grades, orders = set(), set(), set()
    title = name = kind = ""
    last = -1
    for i, line in lines:
        text = fold(line)
        subject = SUBJECT.match(text)
        heading = TITLE.match(text)
        if heading and not title:
            title = line[-len(heading[1]) :]
            last = i
            continue
        if (
            title
            and weeks
            and not (
                GRADE.match(text)
                or subject
                or re.match(
                    r"^(?:thu tu|tiet trong tuan|bai trong tuan|sequence)", text
                )
            )
        ):
            break
        if not (
            HEADER.match(text)
            or subject
            or WEEK.match(text)
            or GRADE.match(text)
            or ORDER.match(text)
        ):
            break
        last = i
        if re.search(r"\b(?:tuan|week)\s*\d+\s*[-–—/,]\s*\d", text):
            raise ValueError(
                "Mỗi giáo án cần một tuần cụ thể. Tách bài hoặc dùng Gán một bài."
            )
        weeks.update(WEEK.findall(text))
        if re.search(
            r"\b(?:lop|khoi|grades?)\s*[:.-]?\s*\d", text
        ) and not GRADE.search(text):
            raise ValueError("Kiểm tra khối ghi trong giáo án (1–5).")
        for match in GRADE.finditer(text):
            grades.update(grade_set(match[1]))
        orders.update(ORDER.findall(text))
        if subject:
            value = line[-len(subject[1]) :]
            pos = WEEK.search(fold(value))
            if pos:
                value = value[: pos.start()].rstrip(" ([-–—")
            parts = re.split(r"\s+[-–—]\s+", value, maxsplit=1)
            name = parts[0]
            if len(parts) > 1:
                kind = re.sub(r"^tiết\s+", "", parts[1], flags=re.I).capitalize()
    if len(weeks) != 1 or len(orders) > 1 or not title or len(title) > 300:
        raise ValueError(
            "Chưa xác định được tuần hoặc tên bài. Ghi Tuần và Tên bài ở đầu mỗi giáo án hoặc chọn Gán một bài."
        )
    if not any(i > last for i, _ in lines) and not any(
        not isinstance(b, Paragraph) and b._element.xpath(".//w:t/text()")
        for b in blocks[last + 1 :]
    ):
        raise ValueError(f"Thiếu nội dung của bài {title}.")
    return (
        name,
        grades,
        number(weeks.pop(), 35, "tuần"),
        next(iter(orders), None),
        title,
        kind,
    )


def lesson_plans(doc, options):
    if doc._element.body.xpath(
        ".//w:drawing | .//w:pict | .//w:object | .//w:altChunk | .//w:hyperlink"
    ):
        raise ValueError(
            "Giáo án bổ sung chỉ hỗ trợ văn bản và bảng. Hãy bỏ ảnh, liên kết và đối tượng nhúng."
        )
    selected = grade_set(options.get("planGrades"))
    result = {}
    suggested = ""
    manual = options.get("single") == "1"
    parts = [list(doc.iter_inner_content())] if manual else groups(doc)
    for blocks in parts:
        if manual:
            title = clean(options.get("title", ""))
            if (
                not title
                or len(title) > 300
                or not doc._element.body.xpath(".//w:t[normalize-space()]")
            ):
                raise ValueError("Nhập tên bài và chọn giáo án có nội dung.")
            grades, week, seq, kind = (
                set(),
                number(options.get("planWeek", ""), 35, "tuần"),
                None,
                "",
            )
        else:
            name, grades, week, seq, title, kind = metadata(blocks)
            if name and suggested and label(name) != label(suggested):
                raise ValueError("Chỉ tải giáo án của một môn trong mỗi lần nhập.")
            suggested = name or suggested
        seq = options.get("planSequence") or seq
        order = number(seq, 60, "thứ tự bài") if seq else None
        applicable = scope(grades, selected, f"Giáo án tuần {week}")
        if applicable:
            item = dict(title=title, kind=kind, body=fragment(blocks))
            for grade in applicable:
                insert(result, week, grade, order, item, "giáo án")
    if not result:
        raise ValueError(
            "Giáo án không có bài thuộc khối đã chọn. Kiểm tra khối hoặc chọn Gán một bài."
        )
    return suggested.capitalize(), result


def parse_upload(request):
    files = request.FILES
    options = request.POST
    if not files or set(files) - {"ppct", "plans"} or len(files.getlist("ppct")) > 1:
        raise ValueError("Chọn ít nhất một tệp PPCT hoặc giáo án Word .docx.")
    uploads = [f for key in files for f in files.getlist(key)]
    if any(
        not f.name.lower().endswith(".docx") or not 0 < f.size <= MATERIAL_MAX_BYTES
        for f in uploads
    ):
        raise ValueError("Chọn tệp Word .docx, tối đa 25 MB mỗi tệp.")
    if sum(f.size for f in uploads) > 30 * 1024**2:
        raise ValueError("Tổng dung lượng vượt 30 MB. Hãy lưu từng tệp vào cùng môn.")
    if options.get("single") == "1" and len(files.getlist("plans")) > 1:
        raise ValueError("Gán một bài chỉ áp dụng cho một tệp giáo án.")
    ppct, plans, name = {}, {}, ""
    expanded = 0
    for f in uploads:
        try:
            doc = open_word(f.read())
            if f is files.get("ppct"):
                ppct = curriculum(doc, options)
            else:
                suggested, found = lesson_plans(doc, options)
                if name and suggested and label(name) != label(suggested):
                    raise ValueError("Chọn các giáo án của cùng một môn.")
                name = name or suggested
                overlap = found.keys() & plans.keys()
                if overlap:
                    w, g, n = min(overlap)
                    raise ValueError(
                        f"Trùng giáo án tuần {w}, khối {g}, bài {n}. Tải từng tệp và chỉ định thứ tự."
                    )
                expanded += sum(len(item["body"].encode()) for item in found.values())
                if expanded > 32 * 1024**2:
                    raise ValueError(
                        "Nội dung sau khi ghép quá lớn. Chọn ít khối hơn hoặc chia nhỏ giáo án."
                    )
                plans.update(found)
        except ValueError as exc:
            raise ValueError(f"{f.name} · {exc}") from None
        except Exception:
            raise ValueError(
                f"Không đọc được {f.name}. Kiểm tra tệp Word và tiêu đề."
            ) from None
    return name, {
        key: {**ppct.get(key, {}), **plans.get(key, {})}
        for key in sorted(ppct.keys() | plans.keys())
    }
