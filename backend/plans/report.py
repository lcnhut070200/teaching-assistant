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
from .curriculum import curriculum, early_curriculum as early_curriculum
from .emphasis import Emphasis
from .lesson_layout import lesson_items
from .review_materials import review_sections, starter_matches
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
        pack = review_sections(document, grade)
        if pack:
            key, _, metadata = pack
            return key, metadata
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
        # Grade 1 can include an isolated period label (e.g. Lesson 2 – Period 2).
        # Grade 2 labels every period. For mixed headers require an unambiguous
        # lesson sequence and matching period numbers, in addition to activity cues.
        periods = [int(m[4]) if m[4] else None for m in heads]
        detected = 2 if all(periods) else 1
        if any(periods) and not all(periods):
            for number, (head, label) in enumerate(zip(heads, periods), 1):
                if int(head[3]) != number or label not in (None, number):
                    raise ValueError("Thứ tự các tiết trong giáo án không phù hợp.")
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
                if len(cells) not in (1, 2, 3, 4):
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
    if isinstance(info, dict):
        return info["subject"], info["title"]
    _, unit, lesson, first, last, _ = info[:6]
    if unit:
        return f"UNIT {unit}", f"Lesson {lesson} – Activity {first} - {last}"
    title, _, detail = info[6].partition(" · ")
    if len(info) > 7:
        detail = " · ".join(filter(None, (f"Period {info[7]['period']}", detail)))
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


def front_page(doc, slots, year, title, school_year, dates):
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
    p = write(doc.add_paragraph(), title, 15, True, True, 4)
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
        r"\n(?![-–•]|\* Option |Step |Option |Activity |\d+\.|[a-f]\.|[AB]:|Key:|By the end|Audio script:|https://)",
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


def school_rows(items, grade, omit_board):
    """Restore merged activity headings that the PDF table detector splits off."""
    procedure = False
    activity = False
    for _, values, picture in items:
        width = len(values)
        text = values[0].strip() if values else ""
        if grade == 3 and width == 1 and text.upper() == "BOARD PRESENTATION":
            if omit_board:
                break
            procedure = False
        if picture:
            activity = False
        elif grade == 3:
            if width == 4 and text.casefold() == "procedure":
                procedure = True
            if procedure and width in (1, 3):
                width = 4
            elif width == 1 and text.startswith(("I. OBJECTIVES", "II. RESOURCES")):
                width = 2
        elif width == 3 and text.upper().startswith("TEACHER"):
            activity = True
        elif activity and width == 1:
            if text.startswith(("Game:", "Activity ", "Option ", "Let’s ", "Let's ")):
                width = 3
            else:
                activity = False
        yield width, values, picture


def join_school_rows(rows):
    # PDF page boundaries often split a single logical Word row in two.
    previous = None
    for width, values, picture in rows:
        if previous and not picture and previous[0] == width and width > 1:
            prior = previous[1]
            if (width == 4 and len(values) == len(prior) == 1
                    and values[0].startswith("Activity ")):
                prior[0] += "\n" + values[0]
                continue
            if (len(prior) == len(values) and
                    ((width in (2, 4) and len(values) > 1 and not values[0].strip())
                     or (width == 3 and len(values) == 3
                         and not prior[0].upper().startswith("TEACHER")))):
                prior[:] = [(a + "\n" + b).strip() for a, b in zip(prior, values)]
                continue
        if previous:
            yield previous
        previous = width, list(values), picture
    if previous:
        yield previous


def paragraph_role(text):
    text = text.strip()
    if re.match(r"^[IVX]+\. ", text):
        return text.upper()
    if text.startswith(("-", "–", "•")):
        return "bullet"
    if re.match(r"^[0-9]+\. ", text):
        return "number"
    if re.match(r"^[a-z]\. ", text):
        return "subheading"
    return "body"


def mixed_layout(doc, source, starts, period, grade, school):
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
    styles = school["styles"].get(grade, {}) if school else {}
    items = lesson_items(source, starts, period)
    rows = (school_rows(items, grade, school["omit_board"]) if school else
            ((len(values), values, picture) for _, values, picture in items))
    if school:
        rows = join_school_rows(rows)
    for width, values, picture in rows:
        if picture:
            doc.add_picture(BytesIO(picture), width=Pt(340))
            table = None
            continue
        if width == 1:
            cells = [doc.add_paragraph()]
            table = None
        else:
            if (school and width == 2 and len(values) == 1
                    and values[0].startswith("II. RESOURCES") and school["split_resources"]):
                table = None
            if table is None or len(table.columns) != width:
                table = grid(doc, widths[width])
            row = table.add_row().cells
            if len(values) == 1:
                row = [row[0].merge(row[-1])]
            elif len(values) == 3 and width == 4:
                row = [row[0], row[1].merge(row[2]), row[3]]
            cells = [c.paragraphs[0] for c in row]
        for p, value in zip(cells, values):
            sample = styles.get(paragraph_role(value)) if width == 1 else None
            if sample is not None:
                if sample._p.pPr is not None:
                    p._p.append(deepcopy(sample._p.pPr))
            else:
                fmt = p.paragraph_format
                fmt.space_before = Pt(0)
                fmt.space_after = Pt(2)
                fmt.line_spacing = 1.0
            if value and value.isupper() and len(values) == 1:
                p.paragraph_format.keep_with_next = True
            for text, mask in fonts.segments(flow(value)):
                run = p.add_run(text)
                if sample is not None:
                    model = next((r for r in sample.runs if r.text.strip()), None)
                    if model is not None and model._r.rPr is not None:
                        run._r.append(deepcopy(model._r.rPr))
                else:
                    run.font.name = "Times New Roman"
                if not school:
                    run.font.size = Pt(11)
                elif sample is None and value.strip().upper() == "I. OBJECTIVES":
                    run.font.size = Pt(14)
                run.bold = bool(mask & 16)
                run.italic = bool(mask & 2)


def table_shape(table):
    return tuple(len(row.tc_lst) for row in table.tr_lst)


def match_cell_paragraphs(cell, example):
    """Use real paragraphs for list items so Word does not justify a soft break."""
    samples = example.p_lst
    if not samples:
        return
    for original in list(cell.p_lst):
        paragraph = original
        for run in list(original.r_lst):
            # Renderer runs contain only formatting, text, tabs and line breaks.
            if not run.xpath("./w:br"):
                if paragraph is not original:
                    paragraph.append(run)
                continue
            original.remove(run)
            part = None
            for child in list(run):
                if child.tag == qn("w:rPr"):
                    continue
                if child.tag == qn("w:br"):
                    following = OxmlElement("w:p")
                    paragraph.addnext(following)
                    paragraph = following
                    part = None
                    continue
                if part is None:
                    part = OxmlElement("w:r")
                    if run.rPr is not None:
                        part.append(deepcopy(run.rPr))
                    paragraph.append(part)
                part.append(child)
    for i, paragraph in enumerate(cell.p_lst):
        model = samples[min(i, len(samples) - 1)]
        if paragraph.pPr is not None:
            paragraph.remove(paragraph.pPr)
        if model.pPr is not None:
            paragraph.insert(0, deepcopy(model.pPr))


def apply_school_tables(doc, grade, styles, start):
    # Match logical cells, including merged headings and narrow spacer columns.
    # Never transplant a template row, which would also carry old lesson content.
    used = {}
    for table in doc.tables[start:]:
        target = table._tbl
        shape = table_shape(target)
        candidates = styles["tables"].get((grade, shape))
        if not candidates or target.xpath(".//w:vMerge"):
            continue
        index = used.get(shape, 0)
        model = candidates[index % len(candidates)]
        used[shape] = index + 1
        target.replace(target.tblPr, deepcopy(model.tblPr))
        target.replace(target.tblGrid, deepcopy(model.tblGrid))
        for src, dest in zip(model.tr_lst, target.tr_lst):
            for example, cell in zip(src.tc_lst, dest.tc_lst):
                if example.tcPr is not None:
                    cell.replace(cell.get_or_add_tcPr(), deepcopy(example.tcPr))
                match_cell_paragraphs(cell, example)
                sizes = example.xpath("./w:p/w:r/w:rPr/w:sz/@w:val")
                size = int(sizes[0]) if sizes and sizes[0].isdigit() else None
                for run in cell.xpath("./w:p/w:r[w:t]"):
                    props = run.get_or_add_rPr()
                    if size:
                        props.get_or_add_sz().set(qn("w:val"), str(size))
                    elif props.sz is not None:
                        props.remove(props.sz)


def finish_lesson_tables(doc, start):
    """Format only the current grade's tables, after applying the school model."""
    for table in doc.tables[start:]:
        node = table._tbl
        # An uploaded template need not define Word's Table Grid style. Tables
        # with extra rows or vertical merges cannot use an exact model either.
        # Retain the school's per-cell borders, including intentional gaps.
        if not node.xpath(
            "./w:tblPr/w:tblBorders/*[not(@w:val='nil' or @w:val='none')] | "
            ".//w:tcBorders/*[not(@w:val='nil' or @w:val='none')]"
        ):
            props = node.tblPr
            for old in props.xpath("./w:tblBorders"):
                props.remove(old)
            borders = OxmlElement("w:tblBorders")
            props.insert_element_before(
                borders, "w:shd", "w:tblLayout", "w:tblCellMar", "w:tblLook",
                "w:tblCaption", "w:tblDescription", "w:tblPrChange",
            )
            for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
                attr(borders, edge, val="single", sz=4, space=0, color="000000")

        rows = node.tr_lst
        if len(rows) < 2:
            continue
        first = " ".join(rows[0].xpath(".//w:t/text()")).strip()
        if not re.match(r"^(?:teacher.*activities|procedure\b)", first, re.I):
            continue
        # Repeat column names on continuation pages. Keep the heading and a
        # short merged activity title with the first lines, never the full row.
        if not rows[0].xpath("./w:trPr/w:tblHeader"):
            attr(rows[0].get_or_add_trPr(), "tblHeader")
        headers = [rows[0]]
        if len(rows) > 2 and len(rows[1].tc_lst) == 1:
            caption = "".join(rows[1].xpath(".//w:t/text()")).strip()
            if 0 < len(caption) <= 150:
                headers.append(rows[1])
        for row in headers:
            for paragraph in row.xpath("./w:tc/w:p"):
                Paragraph(paragraph, table).paragraph_format.keep_with_next = True
        prev = node.getprevious()
        if prev is not None and prev.tag == qn("w:p"):
            paragraph = Paragraph(prev, doc)
            if re.fullmatch(r"(?:[a-z]\.\s*)?organi[sz]ation\s*:?", paragraph.text.strip(), re.I):
                paragraph.paragraph_format.keep_with_next = True


def school_styles(doc):
    # Use only formatting, never lesson text or embedded objects from a prior week.
    styles = {}
    tables = {}
    current = None
    grade = None
    for p in doc.iter_inner_content():
        if hasattr(p, "rows"):
            if current is not None and not p._tbl.xpath(".//w:vMerge") and not any(
                "Duyệt của Tổ trưởng" in text for text in p._tbl.xpath(".//w:t/text()")
            ):
                tables.setdefault((grade, table_shape(p._tbl)), []).append(p._tbl)
            continue
        text = p.text.strip()
        match = re.fullmatch(r"grade\s+([1-5])", text, re.I)
        if match:
            grade = int(match[1])
            current = styles.setdefault(grade, {})
        if current is not None:
            for key in ("GRADE", "UNIT", "LESSON"):
                if key in ("UNIT", "LESSON") and text.upper().startswith(key + " "):
                    current.setdefault(key + "_examples", []).append(p)
                if text.upper().startswith(key + " ") and key not in current:
                    current[key] = p
                    if key == "LESSON":
                        sibling = p._p.getnext()
                        if sibling is not None and sibling.tag == qn("w:p") and not sibling.xpath(".//w:t|.//w:drawing|.//w:br"):
                            current["gap"] = Paragraph(sibling, doc)
            if text and not text.upper().startswith(("GRADE ", "UNIT ", "LESSON ")):
                current.setdefault(paragraph_role(text), p)
    body = " ".join(doc._element.body.xpath(".//w:t/text()")).upper()
    resources = any("II. RESOURCES" in " ".join(t.cell(0, 0).text.upper().split())
                    for t in doc.tables if t.rows and len(t.columns) == 2)
    return dict(styles=styles, tables=tables, split_resources=resources,
                omit_board="UNIT" in styles.get(3, {}) and "BOARD PRESENTATION" not in body,
                omit_key="UNIT" in styles.get(4, {}) and "ACROSS" not in body and not doc.inline_shapes)


def styled_heading(doc, sample, text):
    paragraph = doc.add_paragraph()
    if sample._p.pPr is not None:
        paragraph._p.append(deepcopy(sample._p.pPr))
    run = paragraph.add_run()
    original = next((r for r in sample.runs if r.text.strip()), None)
    if original is not None and original._r.rPr is not None:
        run._r.append(deepcopy(original._r.rPr))
    run.text = text
    paragraph.paragraph_format.keep_with_next = True
    return paragraph


def lesson_pages(doc, info, slots, sources, grade, parsed, page_break=True, school=None, index=0):
    pack_lesson = len(info) > 7
    num, u, lesson_number, lo, hi, period = info[:6]
    word = None
    if pack_lesson:
        key, period = info[7]["key"], info[7]["period"]
        if key not in parsed:
            parsed[key] = review_sections(open_word(sources[key]), grade)
        pack = parsed[key]
        if not pack or pack[0] != key or not 1 <= period <= len(pack[1]):
            raise TemplateError("Giáo án Starter, Review hoặc Fun time không khớp PPCT.")
        if key == "starter" and not starter_matches({"week": [info]}, pack[2]):
            raise TemplateError("Tên bài Starter không khớp với PPCT.")
        word = pack[1]
        title = info[6].split(" · ")[0].upper()
        if key == "starter":
            title += " · " + info[6].split(" · ", 1)[1]
    elif sources[u].startswith(b"PK\x03\x04"):
        if u not in parsed:
            parsed[u] = word_lessons(open_word(sources[u]), grade)
        unit, title, word = parsed[u]
        if unit != u:
            raise ValueError("Giáo án không khớp với PPCT.")
    else:
        with pdf.open(stream=sources[u], filetype="pdf") as source:
            if grade == 4:
                title, sections, pictures, key, fonts = split_unit(source, u, lesson_number, period)
                activities = [
                    int(n)
                    for row in sections[4]
                    for n in re.findall(r"Activity (\d)\.", row[0])
                ]
                if activities != list(range(lo, hi + 1)):
                    raise ValueError("Cấu trúc giáo án không phù hợp.")
            else:
                if u not in parsed:
                    parsed[u] = lesson_index(source, grade)
                unit, title, starts = parsed[u]
                if unit != u:
                    raise ValueError("Giáo án không khớp với PPCT.")
    styles = school["styles"].get(grade, {}) if school else {}
    if "UNIT" in styles and "LESSON" in styles:
        def example(key):
            samples = styles[key + "_examples"]
            return samples[index % len(samples)]

        unit_sample = example("UNIT")
        lesson_sample = example("LESSON")
        label = f"Period {period}"
        if not pack_lesson:
            separator = "." if re.match(r"UNIT +[0-9]+\.", unit_sample.text.strip(), re.I) else ":"
            prefix = "Unit" if unit_sample.text.strip().startswith("Unit ") else "UNIT"
            title = f"{prefix} {u}{separator} {title}"
            suffix = (" – " if "–" in lesson_sample.text else " - ") + label
            label = f"Lesson {lesson_number}" + (suffix if "period" in lesson_sample.text.lower() else "")
        p = styled_heading(doc, unit_sample, title)
        styled_heading(doc, lesson_sample, label)
    else:
        heading = title if pack_lesson else f"UNIT {u}: {title}"
        label = f"Period {period}" if pack_lesson else f"Lesson {lesson_number} – Period {period}"
        p = write(doc.add_paragraph(), heading, 15, True, True, 3)
        write(doc.add_paragraph(), label, 13, True, True, 3)
    if pack_lesson:
        p.paragraph_format.keep_with_next = True
        doc.paragraphs[-1].paragraph_format.keep_with_next = True
    p.paragraph_format.page_break_before = page_break
    if "LESSON" not in styles:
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
        blocks = word[period - 1]
        if blocks and isinstance(blocks[0], Paragraph) and re.fullmatch(
            r"\(\d+ minutes\)", blocks[0].text.strip()
        ):
            write(doc.add_paragraph(), blocks[0].text.strip(), 12, False, True)
            blocks = blocks[1:]
    if "gap" in styles:
        gap = doc.add_paragraph()
        if styles["gap"]._p.pPr is not None:
            gap._p.append(deepcopy(styles["gap"]._p.pPr))
    if word is not None:
        if school and grade == 3 and school["omit_board"]:
            for index, block in enumerate(blocks):
                if isinstance(block, Paragraph) and block.text.strip().upper() == "BOARD PRESENTATION":
                    blocks = blocks[:index]
                    break
        if school and grade == 4 and school["omit_key"]:
            for index, block in enumerate(blocks):
                if isinstance(block, Paragraph) and block.text.strip().startswith("Key:"):
                    if any("Across" in getattr(b, "text", "") for b in blocks[index:]):
                        blocks = blocks[:index]
                        while blocks and isinstance(blocks[-1], Paragraph) and not blocks[-1].text.strip():
                            blocks = blocks[:-1]
                        break
        append_lesson(doc, blocks, school=bool(school),
                      model_for=lambda text: styles.get(paragraph_role(text)))
        return
    if grade != 4:
        with pdf.open(stream=sources[u], filetype="pdf") as source:
            mixed_layout(doc, source, starts, period, grade, school)
        return
    detail_table(doc, 2, sections[2], fonts)
    write(doc.add_paragraph(), "", 6)
    detail_table(doc, 4, sections[4], fonts)
    if school and school["omit_key"]:
        return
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
        # Blank cells often contain only a styled non-breaking space.
        run = next((r for r in p.runs if r._r.rPr is not None), None)
    if run is None:
        run = p.add_run()
        mark = p._p.xpath("./w:pPr/w:rPr")
        if mark:
            run._r.append(deepcopy(mark[0]))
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


def prepare_template(doc, slots, title, dates, school_year, teacher):
    table, sign, heading, year_line, date_line, marker = template_parts(doc)
    if teacher:
        replace(sign.rows[-1].cells[-1].paragraphs[0], teacher)
    replace(heading, title)
    replace(year_line, school_year)
    separator = re.search(r"\d{4}(\s*[-–—]\s*)\d{1,2}/", date_line.text)
    if separator:
        dates = dates.replace(" – ", separator[1])
    replace(date_line, dates)
    signing = sign.rows[0].cells[-1].paragraphs[0]
    place = re.match(r"^(.+?,\s*)ngày\b", signing.text, re.I)
    replace(signing, (place[1] + "ngày" if place else "Ngày") + " …… tháng …… năm ……")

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
        body.remove(node)
    body.remove(sign._tbl)
    return marker, sign


def trim_break_spacers(body):
    """Do not let a spacer occupy its own page before a forced heading."""
    for heading in body.xpath('./w:p[w:pPr/w:pageBreakBefore[not(@w:val="0" or @w:val="false" or @w:val="off")]]'):
        prev = heading.getprevious()
        while prev is not None and prev.tag == qn("w:p"):
            # Only remove plain empty paragraphs. Preserve pictures, fields,
            # bookmarks, non-text content and section boundaries.
            if (prev.xpath("./*[not(self::w:pPr or self::w:r)] | ./w:pPr/w:sectPr | "
                           "./w:r/*[not(self::w:rPr or self::w:t or self::w:br or self::w:lastRenderedPageBreak)]")
                    or "".join(prev.xpath("./w:r/w:t/text()")).strip()):
                break
            body.remove(prev)
            prev = heading.getprevious()


def finish_template(doc, sign):
    write(doc.add_paragraph(), "", 5, after=6).paragraph_format.keep_with_next = True
    for row in sign.rows[:-1]:
        for cell in row.cells:
            for p in cell.paragraphs:
                p.paragraph_format.keep_with_next = True
    doc._element.body.insert_element_before(sign._tbl, "w:sectPr")


def chapter(draft):
    plan = draft["lessons"]
    slots = [
        (DAYS[day], ["Sáng", "Chiều"][session], str(number), cls, item)
        for (day, session, number, cls), item in assigned_slots(
            draft["schedule"], plan, draft.get("holidays", [])
        )
    ]
    # Include each lesson once if at least one class still teaches it.
    plan = [item for item in plan if (item[1] or len(item) > 7)
            and any(s[-1] == item for s in slots)]
    return slots, plan


def render(year, draft, sources, template=None):
    grade = int(draft.get("grade", getattr(year, "grade", 4)))
    return render_week(year, [(grade, draft, sources)], template, combined=False)


def render_week(year, reports, template=None, *, combined=True):
    grade, first, _ = reports[0]
    week, monday = first["week"], first["monday"]
    chapters, slots, activities = [], [], []
    supplements = {}
    last_day = 4
    for g, draft, sources in reports:
        if (draft["week"], draft["monday"]) != (week, monday):
            raise TemplateError("Hãy đồng bộ ngày bắt đầu tuần của các khối trong Xem trước.")
        rows, plan = chapter(draft)
        chapters.append((g, rows, plan, sources))
        slots.extend(rows)
        for item in draft.get("extras", []):
            d, session, number, cls = item["slot"]
            last_day = max(last_day,d)
            slots.append((DAYS[d], ["Sáng","Chiều"][session],str(number),cls,item))
            key = (item["subject"], g, item["sourceWeek"], item.get("sequence", 1))
            supplements[key] = draft["supplementBodies"][str(item["lesson"])]
        activities.extend(draft.get("activities", []))
        last_day = max([last_day] + [row[0] for row in draft["schedule"]])
    if len({s[:3] for s in slots}) != len(slots):
        raise TemplateError("Có tiết trùng giờ. Hãy kiểm tra lịch trong Xem trước.")
    suffix = "" if combined else f" – KHỐI {grade}"
    title = f"KẾ HOẠCH DẠY HỌC TUẦN {week}{suffix}"
    school_year = f"Năm học: {year.start} – {year.start + 1}"
    end = monday + timedelta(days=last_day)
    dates = f"Từ ngày {monday:%d/%m/%Y} – {end:%d/%m/%Y}"
    if template:
        doc = Document(BytesIO(template))
        school = school_styles(doc)
        marker, sign = prepare_template(
            doc, slots, title, dates, school_year, getattr(year, "name", None)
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
        label = "Báo giảng" if combined else f"Báo giảng khối {grade}"
        write(footer, f"{label} tuần {week}\t", 9)
        field = attr(footer._p, "fldSimple", instr="PAGE")
        number = footer.add_run("1")
        number.font.name = "Times New Roman"
        number.font.size = Pt(9)
        field.append(number._r)
        front_page(doc, slots, year, title, school_year, dates)
    for g, rows, plan, sources in chapters:
        if not plan:
            continue
        if template:
            style = school["styles"].get(g, {}).get("GRADE", marker)
            heading = styled_heading(doc, style, f"GRADE {g}")
        elif combined:
            heading = write(doc.add_paragraph(), f"GRADE {g}", 15, True, True, 4)
        if template or combined:
            heading.paragraph_format.page_break_before = True
            heading.paragraph_format.keep_with_next = True
        table_start = len(doc.tables)
        # Unit numbers repeat across grades. Never share parsed teaching
        # materials across grades or requests.
        parsed = {}
        for index, item in enumerate(plan):
            lesson_pages(doc, item, rows, sources, g, parsed, index=index,
                         page_break=index != 0 or not (template or combined),
                         school=dict(school, split_resources=index == 0 and school["split_resources"]) if template else None)
        if template:
            apply_school_tables(doc, g, school, table_start)
        finish_lesson_tables(doc, table_start)
    if supplements:
        from .supplement_word import append_supplement
        for key in sorted(supplements):
            append_supplement(doc, supplements[key])
    if activities:
        heading = doc.add_paragraph()
        heading.paragraph_format.page_break_before = True
        write(heading, f"HOẠT ĐỘNG NGOÀI PPCT · TUẦN {week}", 14, True, True, 12)
        for activity in dict.fromkeys(activities):
            write(doc.add_paragraph(), activity, 11, False, False, 6)
    if template:
        finish_template(doc, sign)
    else:
        signature_block(doc, year.name)
    trim_break_spacers(doc._element.body)
    doc.core_properties.title = title
    output = BytesIO()
    doc.save(output)
    output.seek(0)
    return output
