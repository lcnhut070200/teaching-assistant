"""Read structured DOCX teaching materials without converting pages to PDF."""

import re
from copy import deepcopy
from bisect import bisect_right
from io import BytesIO
from zipfile import ZipFile

from docx import Document
from docx.oxml.ns import qn
from docx.shared import Pt
from docx.text.paragraph import Paragraph

from .curriculum import curriculum_rows


MATERIAL_MAX_BYTES = 25 * 1024 * 1024


def open_word(content):
    with ZipFile(BytesIO(content)) as archive:
        names = archive.namelist()
        if (
            len(names) > 1500
            or len(names) != len(set(names))
            or sum(f.file_size for f in archive.infolist()) > 80 * 1024 * 1024
            or archive.getinfo("word/document.xml").file_size > 12 * 1024 * 1024
            or any(n.lower().endswith("vbaproject.bin") for n in names)
        ):
            raise ValueError("Tệp Word quá lớn hoặc chứa macro.")
    return Document(BytesIO(content))


def rows(table, *, repeat_merged=False):
    # Word repeats the same cell for each occupied grid slot in a merge.
    previous = {}
    if len(table.columns) > 100 or len(table.rows) * len(table.columns) > 50000:
        raise ValueError("Bảng Word quá lớn.")
    for row in table.rows:
        if any(tc.grid_span > len(table.columns) for tc in row._tr.tc_lst):
            raise ValueError("Ô gộp không hợp lệ.")
        cells = row.cells
        result = [""] * row.grid_cols_before
        for column, cell in enumerate(cells):
            repeated = column and cells[column - 1]._tc is cell._tc
            # A merged Unit label in column 3 applies to each separate period.
            continued = not repeat_merged and previous.get(column) is cell._tc and column != 2
            result.append("" if repeated or continued else cell.text.strip())
        previous = {i: c._tc for i, c in enumerate(cells)}
        yield result


def word_curriculum(document, grade):
    heading = []
    data = []
    for block in document.iter_inner_content():
        if isinstance(block, Paragraph):
            heading.append(block.text)
        else:
            for row in rows(block):
                row = [s.replace("\u200b", "").strip() for s in row]
                heading.extend(row)
                data.append(row)
    # Appendix 2 lists one period per row, with a merged week and no serial column.
    if grade >= 3 and any(len(r) >= 5 and r[2:4] == ["Tên bài học", "Nội dung chi tiết"] for r in data):
        normalized = []
        number = None
        for row in data:
            if len(row) < 5 or row[4] != "1 tiết":
                number = None
                continue
            match = re.fullmatch(r"Tuần\s+(\d+)", row[0])
            if match:
                number = 4 * (int(match[1]) - 1)
            if number is None or (row[0] and not match):
                continue
            number += 1
            unit, title = (" ".join(s.split()) for s in row[2:4])
            if not title:
                title, unit = unit, ""
            normalized.append([row[0], str(number), unit, title])
        data = normalized
    return curriculum_rows("\n".join(heading), data, grade)


def block_text(block):
    if isinstance(block, Paragraph):
        return block.text
    return "\n".join(s for row in rows(block) for s in row if s)


# Delimit by the heading immediately preceding Objectives. Unit headings in
# classroom board examples are part of the lesson, not new lesson boundaries.
HEADER = re.compile(
    r"\bUNIT\s+(\d+)[.:]?\s*([^\n]*?)\s+Lesson\s+([123])"
    r"(?:\s*[-–—]\s*Period\s+([1-6]))?\s*(?:\(\d+ minutes\))?\s*I\.\s*OBJECTIVES",
    re.I,
)


def word_lessons(document, grade):
    blocks = list(document.iter_inner_content())
    lines = [block_text(b) for b in blocks]
    text = "\n".join(lines)
    heads = list(HEADER.finditer(text))
    # One heading can lose its Unit number in a Word text box. Only recover
    # a bare UNIT label when five named headings agree and all periods validate.
    if grade >= 3 and len(heads) == 5 and len({h[1] for h in heads}) == 1:
        gaps = list(re.finditer(r"(?im)^UNIT[ \t]*$(?=\s+Lesson [123]\s*[-–—]\s*Period [1-6]\s+I\. OBJECTIVES)", text))
        if len(gaps) == 1:
            index = text[:gaps[0].start()].count("\n")
            for i, line in enumerate(lines):
                if index <= line.count("\n"):
                    if line.strip().upper() == "UNIT":
                        lines[i] = f"UNIT {heads[0][1]}: {heads[0][2]}"
                        text = "\n".join(lines)
                        heads = list(HEADER.finditer(text))
                    break
                index -= line.count("\n") + 1
    units = {int(h[1]) for h in heads}
    count = 3 if grade <= 2 else 6
    if len(heads) != count or len(units) != 1:
        raise ValueError("Mỗi giáo án phải chứa đúng một Unit đủ các tiết.")
    unit = units.pop()
    if not 1 <= unit <= (16 if grade <= 2 else 20):
        raise ValueError("Số Unit không hợp lệ.")
    cover = text[:heads[0].start()]
    grades = set(re.findall(r"\b(?:grade|khối|lớp)\s*:?\s*(\d+)\b", cover, re.I))
    if grades:
        detected = grades == {str(grade)}
    elif grade >= 3:
        # Attendance occurs in both grades 3 and 4. The early grade 3
        # units also use the grade 5 cover. Prefer explicit grade markers.
        if "LESSON PLAN" in cover:
            # The first six grade 3 units use the same cover as grade 5.
            early_titles = ("HELLO", "OUR NAMES", "OUR FRIENDS", "OUR BODIES", "MY HOBBIES", "OUR SCHOOL")
            early = unit <= len(early_titles) and heads[0][2].strip().upper() == early_titles[unit - 1]
            detected = grade == (3 if early else 5)
        elif re.match(r":?\s*Language\s*:?\s*By the end", text[heads[0].end():], re.I):
            detected = grade == 3
        else:
            detected = grade == 4
    else:
        detected = True
    if not detected:
        raise ValueError(f"Kiểm tra lại giáo án khối {grade}.")

    # Keep paragraph/table ordering and reject headings that would require
    # cutting through a table shared by multiple lessons.
    offsets = []
    start = 0
    for line in lines:
        offsets.append(start)
        start += len(line) + 1
    sections = []
    for period, head in enumerate(heads, 1):
        lesson = period if grade <= 2 else (period + 1) // 2
        if grade == 1:
            end = heads[period].start() if period < count else len(text)
            cue = ("point and say", "listen and chant", "let's talk")[period - 1]
            if int(head[4] or period) != period or cue not in " ".join(text[head.end():end].lower().replace("’", "'").split()):
                raise ValueError("Kiểm tra thứ tự các bài khối 1.")
        elif int(head[3]) != lesson or int(head[4] or 0) != period:
            raise ValueError("Thứ tự các tiết trong giáo án không phù hợp.")
        first = bisect_right(offsets, head.start()) - 1
        last = bisect_right(offsets, head.end() - 1) - 1
        if first == last or (sections and first <= sections[-1][1]):
            raise ValueError("Các tiết phải được tách thành đoạn hoặc bảng riêng.")
        # Preserve an optional teaching duration between the lesson and objectives.
        for j in range(first + 1, last):
            if isinstance(blocks[j], Paragraph) and re.fullmatch(r"\(\d+ minutes\)", lines[j].strip()):
                sections.append((first, last, j))
                break
        else:
            sections.append((first, last, None))
    lessons = []
    for i, (_, first, duration) in enumerate(sections):
        last = sections[i + 1][0] if i + 1 < count else len(blocks)
        # A repeated school header may precede the next unit heading.
        for j in range(last - 1, first, -1):
            if not lines[j].strip():
                if blocks[j]._element.xpath(".//a:blip"):
                    break
            elif not re.match(r"^(School:|Week:|Grade:|Class:|Period:|LESSON PLAN$|\(Based on Official Letter )", lines[j].strip()):
                break
            last = j
        lessons.append(([blocks[duration]] if duration is not None else []) + blocks[first:last])
    return unit, heads[0][2].strip(), lessons


def copy_paragraph(source, target, *, school=False, sample=None):
    """Rebuild content in the destination package, without importing fields or links."""
    if school:
        model = sample if sample is not None else source
        if model._p.pPr is not None:
            # Only copy layout. Never import section breaks, links or numbering IDs.
            props = target._p.get_or_add_pPr()
            for prop in model._p.pPr:
                if prop.tag in {qn("w:" + name) for name in ("keepNext", "keepLines", "spacing", "ind", "jc")}:
                    props.append(deepcopy(prop))
    for part in source.iter_inner_content():
        for run in getattr(part, "runs", [part]):
            out = target.add_run(run.text)
            out.bold, out.italic, out.underline = run.bold, run.italic, run.underline
            if not school:
                out.font.name, out.font.size = "Times New Roman", Pt(11)
            elif sample is not None:
                original = next((r for r in sample.runs if r.text.strip()), None)
                if original is not None:
                    out.font.name, out.font.size = original.font.name, original.font.size
                    if original.bold and sample.text.isupper():
                        out.bold = True
            for picture in run._r.xpath(".//a:blip"):
                rel = picture.get(qn("r:embed"))
                if rel:
                    image = source.part.related_parts[rel]
                    out.add_picture(BytesIO(image.blob), width=Pt(120))
    if not school:
        target.paragraph_format.space_after = Pt(2)


def append_lesson(doc, blocks, *, school=False, model_for=None):
    for block in blocks:
        if isinstance(block, Paragraph):
            model = model_for(block.text) if model_for and block.text.strip() else None
            copy_paragraph(block, doc.add_paragraph(), school=school, sample=model)
            continue
        table = doc.add_table(rows=len(block.rows), cols=len(block.columns))
        # Respect the relative widths of merged source grids, even where
        # the school template has no table of the same shape.
        # Some Word producers serialize grid widths as fractional twips.
        # python-docx expects integer twips even when reading a width.
        widths = []
        for col in block._tbl.tblGrid.gridCol_lst:
            raw = col.get(qn("w:w"), "")
            widths.append(float(raw) if re.fullmatch(r"[0-9]{1,7}(?:[.][0-9]+)?", raw) else 0)
        if widths and min(widths) > 0:
            for col, width in zip(table.columns, widths):
                col.width = Pt(486 * width / sum(widths))
            for row in table.rows:
                for cell, col in zip(row.cells, table.columns):
                    cell.width = col.width
        if "Table Grid" in doc.styles:
            table.style = "Table Grid"
        spans = {}
        # Cache the grid before merging. Repeated Table.cell calls traverse
        # every row for each cell and are costly for longer lesson plans.
        cells = [row.cells for row in table.rows]
        for i, row in enumerate(block.rows):
            for j, cell in enumerate(row.cells, row.grid_cols_before):
                if cell._tc not in spans:
                    spans[cell._tc] = (cell, i, j, i, j)
                else:
                    original, top, left, _, _ = spans[cell._tc]
                    spans[cell._tc] = (original, top, left, i, j)
        for source, i, j, end_i, end_j in spans.values():
            dest = cells[i][j]
            if (i, j) != (end_i, end_j):
                dest = dest.merge(cells[end_i][end_j])
            for k, paragraph in enumerate(source.paragraphs):
                copy_paragraph(paragraph, dest.add_paragraph() if k else dest.paragraphs[0], school=school)
