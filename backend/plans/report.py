"""Global Success grades 1–5. Render only complete, unambiguous Unit weeks."""

import re
from copy import deepcopy
from datetime import timedelta
from io import BytesIO

import pymupdf as pdf
from docx import Document
from docx.enum.text import WD_TAB_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt
from docx.text.paragraph import Paragraph

from .calendar_rules import assigned_slots
from .curriculum import curriculum, early_curriculum
from .emphasis import Emphasis
from .lesson_layout import lesson_items
from .word_materials import append_lesson, open_word, word_curriculum, word_lessons

WIDTH = 486
DAYS = ["Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"]


class TemplateError(ValueError):
    """The uploaded Word template cannot represent the requested timetable."""


def template_parts(doc):
    def paragraph(prefix):
        (p,) = [p for p in doc.paragraphs if p.text.strip().upper().startswith(prefix)]
        return p

    (table,) = [
        t for t in doc.tables if t.rows and "Ngày dạy" in t.rows[0].cells[0].text
    ]
    (sign,) = [
        t
        for t in doc.tables
        if any("Duyệt của Tổ trưởng" in c.text for r in t.rows[:3] for c in r.cells)
    ]
    return (
        table,
        sign,
        paragraph("KẾ HOẠCH DẠY HỌC TUẦN"),
        paragraph("NĂM HỌC"),
        paragraph("TỪ NGÀY"),
        next(
            p
            for p in doc.paragraphs
            if re.fullmatch(r"grade\s+[1-5]", p.text.strip(), re.I)
        ),
    )


def identify(kind, content, grade=4):
    if content.startswith(b"PK\x03\x04"):
        document = open_word(content)
        if kind == "template":
            template_parts(document)
            return kind, {}
        if kind == "ppct":
            return kind, word_curriculum(document, grade)
        unit, _, _ = word_lessons(document, grade)
        return f"unit-{unit}", {}
    if kind == "template":
        raise ValueError("Mẫu Word cần định dạng DOCX.")
    with pdf.open(stream=content, filetype="pdf") as source:
        if not source.is_pdf or source.needs_pass or not 1 <= len(source) <= 150:
            raise ValueError("Kiểm tra định dạng, mật khẩu và số trang PDF.")
        if kind == "ppct":
            return kind, curriculum(source, grade)
        unit, _, _ = lesson_index(source, grade)
        return f"unit-{unit}", {}


def lesson_index(source, grade):
    """Use objectives, not repeated board presentation headings, as boundaries."""
    pages = [page.get_text() for page in source]
    text = "\n".join(pages)
    heads = list(
        re.finditer(
            r"UNIT\s+(\d+)[.:]\s*([^\n]+?)\s+Lesson\s+([123])"
            r"(?:\s*[-–]\s*Period\s+([1-6]))?\s*(?:\(\d+ minutes\))?\s*I\.\s*OBJECTIVES",
            text,
            re.I,
        )
    )
    units = {int(m[1]) for m in heads}
    starts = [i for i, page in enumerate(source) if page.search_for("I. OBJECTIVES")]
    if len(units) != 1 or len(heads) != len(starts):
        raise ValueError("Mỗi PDF giáo án phải chứa đúng một Unit.")
    # These PDFs have no grade field. Distinguish the Global Success layouts by
    # their period sequence and the teacher information on the cover.
    if len(heads) == 3:
        detected = 1 if all(m[4] is None for m in heads) else 2
    elif len(heads) == 6:
        detected = (
            3 if "Attendance:" in pages[0] else 5 if "LESSON PLAN" in pages[0] else 4
        )
    else:
        raise ValueError("Giáo án thiếu tiết hoặc trùng tiết.")
    if grade != detected:
        raise ValueError(f"Kiểm tra lại giáo án khối {grade}.")
    for period, head in enumerate(heads, 1):
        if grade == 1:
            # Some first grade plans repeat “Lesson 1” in all three headings.
            end = starts[period] if period < len(starts) else len(source)
            section = (
                " ".join(pages[starts[period - 1] : end]).lower().replace("’", "'")
            )
            cue = ("point and say", "listen and chant", "let's talk")[period - 1]
            if cue not in " ".join(section.split()):
                raise ValueError("Kiểm tra thứ tự bài trong giáo án khối 1.")
        elif int(head[4] or 0) != period or int(head[3]) != (
            period if grade == 2 else (period + 1) // 2
        ):
            raise ValueError("Thứ tự các tiết trong giáo án không phù hợp.")
    return units.pop(), heads[0][2].strip(), starts


def split_unit(source, unit, lesson, period):
    # First page of each period is the objectives table, not the School field
    # (which can be left dangling at the end of the preceding page).
    starts = {}
    for i, page in enumerate(source):
        text = page.get_text()
        key = re.search(
            r"Lesson\s+(\d)\s*[-–]\s*Period\s+(\d)\s+I\.\s*OBJECTIVES", text
        )
        if key:
            starts[tuple(map(int, key.groups()))] = i
    if not (len(starts) == 6):
        raise ValueError("Cấu trúc giáo án không phù hợp.")
    start = starts[lesson, period]
    end = min((idx for idx in starts.values() if idx > start), default=len(source))
    heading = " ".join(
        source[i].get_text() for i in range(max(0, start - 1), start + 1)
    )
    title = re.findall(rf"UNIT {unit}:\s*([^\n]+)", heading)[-1].strip()
    sections = {2: [], 4: []}
    pictures = []
    for i in range(start, end):
        page = source[i]
        for t in page.find_tables().tables:
            # A slightly shifted divider sometimes creates a fifth, empty column.
            for raw in t.extract():
                cells = [s.strip() for s in raw if s is not None]
                if not any(cells):
                    continue
                group = sections[2 if t.col_count == 2 else 4]
                if not (len(cells) in (1, 2, 3, 4)):
                    raise ValueError("Cấu trúc giáo án không phù hợp.")
                if not cells[0] and group and len(group[-1]) == len(cells):
                    group[-1] = [
                        (a + "\n" + b).strip() for a, b in zip(group[-1], cells)
                    ]
                else:
                    group.append(cells)
        for image in page.get_image_info():
            box = pdf.Rect(image["bbox"])
            if box.width > 300 and box.height > 200:
                pictures.append(
                    page.get_pixmap(clip=box, matrix=pdf.Matrix(2, 2)).tobytes()
                )
    # The first crossword key continues onto the page that opens Period 5.
    key = []
    if pictures:
        if not (unit == 8 and period in (4, 5)):
            raise ValueError("Cấu trúc giáo án không phù hợp.")
        key_page = source[end if period == 4 else end - 1]
        words = key_page.get_text("words")
        top = next(w[1] for w in words if w[4] == "Across")
        bottom = next(w[1] for w in words if w[4] == "School:")
        for left, right in [(0, 290), (290, 580)]:
            box = pdf.Rect(left, top - 2, right, bottom - 1)
            key.append(key_page.get_text(clip=box, sort=True).strip().splitlines())
        if not (key[0][0].strip() == "Across" and key[1][0].strip() == "Down"):
            raise ValueError("Cấu trúc giáo án không phù hợp.")
    if not (len(sections[2]) == 7 and sections[4][0][0] == "Procedure"):
        raise ValueError("Cấu trúc giáo án không phù hợp.")
    return title, sections, pictures, key, Emphasis(source, (start + 1, end))


def attr(parent, tag, **attrs):
    item = OxmlElement("w:" + tag)
    for k, v in attrs.items():
        item.set(qn("w:" + k), str(v))
    parent.append(item)
    return item


def write(p, text, size=11, bold=False, center=False, after=0):
    fmt = p.paragraph_format
    fmt.space_before = Pt(0)
    fmt.space_after = Pt(after)
    fmt.line_spacing = 1.0
    fmt.widow_control = True
    fmt.keep_with_next = False
    p.alignment = 1 if center else 0
    for part in re.split(r"((?:Step|Option) \d+:|Audio script:)", text):
        run = p.add_run(part)
        run.font.name = "Times New Roman"
        run.font.size = Pt(size)
        run.bold = bold or bool(
            re.fullmatch(r"(?:Step|Option) \d+:|Audio script:", part)
        )
    return p


def grid(doc, widths, border=True, *, compact=False):
    if not (sum(widths) == WIDTH):
        raise ValueError("Cấu trúc giáo án không phù hợp.")
    tab = doc.add_table(rows=0, cols=len(widths))
    tab.autofit = False
    tab.alignment = 1
    for col, width in zip(tab.columns, widths):
        col.width = Pt(width)
    props = tab._tbl.tblPr
    lines = attr(props, "tblBorders")
    for edge in ("top", "bottom", "left", "right", "insideH", "insideV"):
        attr(lines, edge, val="single" if border else "nil", sz=5, color="535353")
    margin = attr(props, "tblCellMar")
    vertical = 18 if compact else 42
    for edge in ("top", "bottom", "left", "right"):
        attr(margin, edge, w=vertical if edge in ("top", "bottom") else 75, type="dxa")
    return tab


def lesson_cells(info):
    _, unit, lesson, first, last, _ = info[:6]
    if unit:
        return f"UNIT {unit}", f"Lesson {lesson} – Activity {first} - {last}"
    title, _, detail = info[6].partition(" · ")
    return title, detail


def cover_slots(slots):
    # Empty periods belong only to the cover and must never consume a lesson.
    by_time = {row[:3]: row[3:] for row in slots}
    for day in DAYS[:6 if any(row[0] == DAYS[5] for row in slots) else 5]:
        for session, count in (("Sáng", 4), ("Chiều", 3)):
            last = max([count] + [int(n) for d, s, n in by_time if (d, s) == (day, session)])
            for number in range(1, last + 1):
                key = day, session, str(number)
                yield (*key, *by_time.get(key, ("", None)))


def front_page(doc, slots, year, title, school_year, dates, grade):
    h = grid(doc, [201, 285], False)
    locality = getattr(year, "locality", "").strip().upper()
    authority = locality if locality.startswith("UBND ") else "UBND " + (locality or "……………………")
    lines = [
        (authority, "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM"),
        (year.school.upper() or "TRƯỜNG ……………………", "Độc lập – Tự do – Hạnh phúc"),
    ]
    for line in lines:
        for cell, text in zip(h.add_row().cells, line):
            write(cell.paragraphs[0], text, 10.5, True, True)
    p = write(doc.add_paragraph(), title + f" – KHỐI {grade}", 15, True, True, 4)
    p.paragraph_format.space_before = Pt(16)
    write(doc.add_paragraph(), school_year, 12, True, True, 3)
    write(doc.add_paragraph(), dates, 12, False, True, 12)
    table = grid(doc, [66, 51, 30, 51, 72, 216], compact=True)
    cells = table.add_row().cells
    cells[1].merge(cells[2])
    labels = ["Ngày dạy", "Tiết dạy TKB", "Lớp", "Tên bài dạy", "Nội dung kiến thức"]
    for c, title in zip([cells[0], cells[1], *cells[3:]], labels):
        attr(c._tc.get_or_add_tcPr(), "shd", fill="EDEDED")
        write(c.paragraphs[0], title, 11, True, True)
    attr(table.rows[0]._tr.get_or_add_trPr(), "tblHeader")
    slots = list(cover_slots(slots))
    for day, session, slot, cls, item in slots:
        row = table.add_row()
        attr(row._tr.get_or_add_trPr(), "cantSplit")
        row.height = Pt(15)
        for cell, s in zip(
            row.cells,
            [
                day,
                session,
                slot,
                cls,
                *(lesson_cells(item) if item else ("", "")),
            ],
        ):
            cell.vertical_alignment = 1
            write(cell.paragraphs[0], s, 10, False, True)
    for column in (1, 0):
        first = 0
        for i in range(1, len(slots) + 1):
            if i == len(slots) or slots[i][: column + 1] != slots[first][: column + 1]:
                if i - first > 1:
                    for j in range(first + 2, i + 1):
                        table.cell(j, column).text = ""
                    cell = table.cell(first + 1, column).merge(table.cell(i, column))
                    for extra in cell.paragraphs[1:]:
                        cell._tc.remove(extra._p)
                    cell.vertical_alignment = 1
                first = i


def signature_block(doc, teacher):
    # Keep all four rows together, using the remaining page space when possible.
    signatures = [
        ("", "Ngày …… tháng …… năm ……"),
        ("Duyệt của Tổ trưởng", "Giáo viên giảng dạy"),
        ("", ""),
        ("", teacher),
    ]
    spacer = write(doc.add_paragraph(), "", 8, after=24)
    spacer.paragraph_format.keep_with_next = True
    sign = grid(doc, [228, 258], False)
    for i, row in enumerate(signatures):
        new = sign.add_row()
        attr(new._tr.get_or_add_trPr(), "cantSplit")
        if i == 2:
            new.height = Pt(85)
        for cell, src in zip(new.cells, row):
            paragraph = write(cell.paragraphs[0], src, 11.5, i in (1, 3), True)
            paragraph.paragraph_format.keep_with_next = i < len(signatures) - 1
            paragraph.runs[0].italic = i == 0


def flow(text):
    # Keep list and dialogue breaks while joining soft PDF line wraps.
    text = re.sub(
        r"\n(?![-–•]|Step |Option |Activity |\d+\.|[a-f]\.|[AB]:|Key:|By the end|Audio script:|https://)",
        " ",
        text,
    )
    return re.sub(r" (?=Audio script:)", "\n", text)


def detail_table(doc, width, rows, fonts):
    table = grid(doc, [108, 378] if width == 2 else [76, 295, 77, 38])
    for i, values in enumerate(rows):
        row = table.add_row()
        cells = list(row.cells)
        if len(values) == 1:
            cells = [cells[0].merge(cells[-1])]
        elif len(values) == 3:
            cells = [cells[0], cells[1].merge(cells[2]), cells[3]]
        if not (len(cells) == len(values)):
            raise ValueError("Cấu trúc giáo án không phù hợp.")
        heading = len(values) == 1 or (i == 0 and width == 4)
        if i == 0 and width == 4:
            attr(row._tr.get_or_add_trPr(), "tblHeader")
        if sum(map(len, values)) < 360:
            attr(row._tr.get_or_add_trPr(), "cantSplit")
        for j, (c, value) in enumerate(zip(cells, values)):
            if heading:
                attr(c._tc.get_or_add_tcPr(), "shd", fill="EEEEEE")
            p = write(
                c.paragraphs[0],
                flow(value),
                10.5 if j == 0 or heading else 11,
                heading or j == 0,
            )
            size = p.runs[0].font.size
            value = re.sub(r" (?=(?:Lucy|Nam): |Pair work|Whole class/)", "\n", p.text)
            p.clear()
            for text, mask in fonts.segments(value):
                run = p.add_run(text)
                run.font.name, run.font.size = "Times New Roman", size
                run.bold = bool(heading or j == 0 or mask & 16)
                run.italic = bool(mask & 2)
            p.paragraph_format.keep_with_next = heading


def mixed_layout(doc, source, starts, period):
    fonts = Emphasis(
        source,
        (
            starts[period - 1] + 1,
            (
                min(len(source), starts[period] + 1)
                if period < len(starts)
                else len(source)
            ),
        ),
    )
    widths = {2: [100, 386], 3: [182, 152, 152], 4: [78, 265, 88, 55]}
    table = None
    for _, values, picture in lesson_items(source, starts, period):
        if picture:
            doc.add_picture(BytesIO(picture), width=Pt(340))
            table = None
            continue
        if len(values) == 1:
            cells = [doc.add_paragraph()]
            table = None
        else:
            if table is None or len(table.columns) != len(values):
                table = grid(doc, widths[len(values)])
            cells = [c.paragraphs[0] for c in table.add_row().cells]
        for p, value in zip(cells, values):
            fmt = p.paragraph_format
            fmt.space_before = Pt(0)
            fmt.space_after = Pt(2)
            fmt.line_spacing = 1.0
            fmt.keep_with_next = bool(value and value.isupper() and len(values) == 1)
            for text, mask in fonts.segments(flow(value)):
                run = p.add_run(text)
                run.font.name = "Times New Roman"
                run.font.size = Pt(11)
                run.bold = bool(mask & 16)
                run.italic = bool(mask & 2)


def lesson_pages(doc, info, slots, sources, grade, page_break=True):
    num, u, l, lo, hi, period = info
    word = None
    if sources[u].startswith(b"PK\x03\x04"):
        unit, title, word = word_lessons(open_word(sources[u]), grade)
        if unit != u:
            raise ValueError("Giáo án không khớp với PPCT.")
    else:
        with pdf.open(stream=sources[u], filetype="pdf") as source:
            if grade == 4:
                title, sections, pictures, key, fonts = split_unit(source, u, l, period)
                activities = [
                    int(n)
                    for row in sections[4]
                    for n in re.findall(r"Activity (\d)\.", row[0])
                ]
                if activities != list(range(lo, hi + 1)):
                    raise ValueError("Cấu trúc giáo án không phù hợp.")
            else:
                unit, title, starts = lesson_index(source, grade)
                if unit != u:
                    raise ValueError("Giáo án không khớp với PPCT.")
    p = write(doc.add_paragraph(), f"UNIT {u}: {title}", 15, True, True, 3)
    p.paragraph_format.page_break_before = page_break
    write(doc.add_paragraph(), f"Lesson {l} – Period {period}", 13, True, True, 3)
    classes = "     •     ".join(
        f"{cls} ({day.lower()}, tiết {slot} {session.lower()})"
        for day, session, slot, cls, x in slots
        if x == info
    )
    write(
        doc.add_paragraph(),
        f"Tiết {num} theo PPCT     •     {classes}",
        10.5,
        False,
        True,
        9,
    )
    if word is not None:
        append_lesson(doc, word[period - 1])
        return
    if grade != 4:
        with pdf.open(stream=sources[u], filetype="pdf") as source:
            mixed_layout(doc, source, starts, period)
        return
    detail_table(doc, 2, sections[2], fonts)
    write(doc.add_paragraph(), "", 6)
    detail_table(doc, 4, sections[4], fonts)
    for picture in pictures:
        p = doc.add_paragraph()
        p.alignment = 1
        p.paragraph_format.keep_with_next = True
        p.paragraph_format.space_before = Pt(10)
        p.add_run().add_picture(BytesIO(picture), width=Pt(364 if period == 4 else 396))
        p = write(doc.add_paragraph(), "Key", 11, True, True, 3)
        p.paragraph_format.keep_with_next = True
        row = grid(doc, [243, 243], False).add_row()
        attr(row._tr.get_or_add_trPr(), "cantSplit")
        for c, column in zip(row.cells, key):
            write(
                c.paragraphs[0],
                "\n".join(s.strip() for s in column if s.strip()),
                11,
                False,
                True,
            )


def replace(p, value):
    """Update even dates and titles split over several Word runs."""
    run = next((r for r in p.runs if r.text.strip()), None)
    if run is None:
        run = p.add_run()
    for r in p.runs:
        r.text = ""
    run.text = value


def ensure_schedule_rows(table, needed):
    """Extend only incomplete weekdays, retaining styled rows and merged labels."""
    sessions = ("Sáng", "Chiều")
    rows = {}
    for row in table.rows[1:]:
        cells = row.cells
        if (
            len(row._tr.tc_lst) != 6
            or len(cells) != 6
            or any(tc.vMerge for tc in row._tr.tc_lst[2:])
        ):
            raise TemplateError(
                "Bảng lịch trong mẫu Word cần 6 cột và chỉ gộp ô ở cột thứ, buổi."
            )
        key = tuple(cell.text.strip() for cell in cells[:3])
        if key in rows:
            raise TemplateError("Bảng lịch trong mẫu Word có dòng trùng giờ.")
        rows[key] = row._tr
    missing = set(needed) - rows.keys()
    if not missing:
        return
    if not rows or any(
        day not in DAYS
        or (session and session not in sessions)
        or (number and (not session or not number.isdecimal()))
        for day, session, number in rows
    ):
        raise TemplateError(
            "Không thể thêm tiết. Kiểm tra các cột thứ, buổi và số tiết trong mẫu Word."
        )
    model = deepcopy(next(iter(rows.values())))
    for day in DAYS:
        additions = [key for key in missing if key[0] == day]
        if not additions:
            continue
        old = {key: tr for key, tr in rows.items() if key[0] == day}
        # A blank Friday row is a placeholder, not a separate period.
        keys = set(old) | set(additions)
        keys.discard((day, "", ""))
        for _, session, _ in additions:
            keys.discard((day, session, ""))
        keys = sorted(keys, key=lambda k: (sessions.index(k[1]), int(k[2] or 0)))
        anchor = next(
            (tr for k, tr in rows.items() if DAYS.index(k[0]) > DAYS.index(day)), None
        )
        for tr in old.values():
            table._tbl.remove(tr)
        for i, key in enumerate(keys):
            tr = old.get(key)
            if tr is None:
                source = old.get((day, key[1], ""))
                if source is None:
                    source = old.get((day, "", ""), model)
                tr = deepcopy(source)
            if anchor is None:
                table._tbl.append(tr)
            else:
                anchor.addprevious(tr)
            # Set merge flags directly: row.cells resolves a continuation to the
            # first cell, so clearing a continuation through it erases the label.
            for col, tc in enumerate(tr.tc_lst[:3]):
                before = i > 0 and keys[i - 1][: col + 1] == key[: col + 1]
                after = i + 1 < len(keys) and keys[i + 1][: col + 1] == key[: col + 1]
                tc.vMerge = "continue" if before else "restart" if after else None
                replace(Paragraph(tc.p_lst[0], table), "" if before else key[col])


def fill_template(
    doc, plan, slots, title, dates, school_year, sources, grade=4, teacher=None
):
    table, sign, heading, year_line, date_line, marker = template_parts(doc)
    if teacher:
        replace(sign.rows[-1].cells[-1].paragraphs[0], teacher)
    replace(marker, f"GRADE {grade}")
    replace(heading, title + f" – KHỐI {grade}")
    replace(year_line, school_year)
    replace(date_line, dates)
    replace(sign.rows[0].cells[-1].paragraphs[0], "Ngày …… tháng …… năm ……")

    ensure_schedule_rows(table, [slot[:3] for slot in slots])

    # Keep every row and merged cell. Discard other grades and sessions.
    by_time = {s[:3]: s[3:] for s in slots}
    for row in table.rows[1:]:
        cells = row.cells
        key = tuple(c.text.strip() for c in cells[:3])
        if key in by_time:
            cls, item = by_time.pop(key)
            values = (cls, *lesson_cells(item))
        else:
            values = ("", "", "")
        for cell, value in zip(cells[3:], values):
            replace(cell.paragraphs[0], value)

    if by_time:
        raise TemplateError(
            "Mẫu Word thiếu dòng cho " + ", ".join("/".join(k) for k in by_time)
        )
    body = doc._element.body
    for node in list(body)[body.index(table._tbl) + 1 : body.index(sign._tbl)]:
        if node is not marker._p:
            body.remove(node)
    if not plan:
        body.remove(marker._p)
    marker.paragraph_format.page_break_before = bool(plan)
    marker.paragraph_format.keep_with_next = True
    body.remove(sign._tbl)
    for index, lesson in enumerate(plan):
        lesson_pages(doc, lesson, slots, sources, grade, page_break=index != 0)
    write(doc.add_paragraph(), "", 5, after=6)
    for row in sign.rows[:-1]:
        for cell in row.cells:
            for p in cell.paragraphs:
                p.paragraph_format.keep_with_next = True
    body.insert(body.index(body.sectPr), sign._tbl)
    return doc


def render(year, draft, sources, template=None):
    grade = int(draft.get("grade", getattr(year, "grade", 4)))
    plan = draft["lessons"]
    slots = [
        (DAYS[day], ["Sáng", "Chiều"][session], str(number), cls, item)
        for (day, session, number, cls), item in assigned_slots(
            draft["schedule"], plan, draft.get("holidays", [])
        )
    ]
    # Special periods appear in the schedule only. Include a Unit lesson once
    # if at least one class still teaches it.
    plan = [item for item in plan if item[1] and any(s[-1] == item for s in slots)]
    week = draft["week"]
    title = f"KẾ HOẠCH DẠY HỌC TUẦN {week}"
    school_year = f"Năm học: {year.start} – {year.start + 1}"
    monday = draft["monday"]
    end = monday + timedelta(days=max(4, draft["schedule"][-1][0]))
    dates = f"Từ ngày {monday:%d/%m/%Y} – {end:%d/%m/%Y}"
    if template:
        doc = fill_template(
            Document(BytesIO(template)),
            plan,
            slots,
            title,
            dates,
            school_year,
            sources,
            grade,
            getattr(year, "name", None),
        )
    else:
        doc = Document()
        section = doc.sections[0]
        section.page_width, section.page_height = Pt(595.3), Pt(841.9)
        section.left_margin, section.right_margin = Pt(61), Pt(48.3)
        section.top_margin = section.bottom_margin = Pt(51)
        section.footer_distance = Pt(24)
        footer = section.footer.paragraphs[0]
        # The built-in Footer style has a center tab that would catch the number.
        footer.style = "Normal"
        footer.paragraph_format.tab_stops.add_tab_stop(Pt(WIDTH), WD_TAB_ALIGNMENT.RIGHT)
        write(footer, f"Báo giảng khối {grade} tuần {week}\t", 9)
        field = attr(footer._p, "fldSimple", instr="PAGE")
        number = footer.add_run("1")
        number.font.name = "Times New Roman"
        number.font.size = Pt(9)
        field.append(number._r)
        front_page(doc, slots, year, title, school_year, dates, grade)
        for item in plan:
            lesson_pages(doc, item, slots, sources, grade)
    if draft.get("activities"):
        heading = doc.add_paragraph()
        heading.paragraph_format.page_break_before = True
        write(heading, f"HOẠT ĐỘNG NGOÀI PPCT · TUẦN {week}", 14, True, True, 12)
        for activity in draft["activities"]:
            write(doc.add_paragraph(), activity, 11, False, False, 6)
    if not template:
        signature_block(doc, year.name)
    doc.core_properties.title = title + f" – KHỐI {grade}"
    output = BytesIO()
    doc.save(output)
    output.seek(0)
    return output
