"""Read structured DOCX teaching materials without converting pages to PDF."""

import re
from bisect import bisect_right
from io import BytesIO
from zipfile import ZipFile

from docx import Document
from docx.oxml.ns import qn
from docx.shared import Pt
from docx.text.paragraph import Paragraph

from .curriculum import curriculum_rows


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


def rows(table):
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
            continued = previous.get(column) is cell._tc and column != 2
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
        detected = grade == (3 if "Attendance:" in cover else 5 if "LESSON PLAN" in cover else 4)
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
            if head[4] or cue not in " ".join(text[head.end():end].lower().replace("’", "'").split()):
                raise ValueError("Kiểm tra thứ tự các bài khối 1.")
        elif int(head[3]) != lesson or int(head[4] or 0) != period:
            raise ValueError("Thứ tự các tiết trong giáo án không phù hợp.")
        first = bisect_right(offsets, head.start()) - 1
        last = bisect_right(offsets, head.end() - 1) - 1
        if first == last or (sections and first <= sections[-1][1]):
            raise ValueError("Các tiết phải được tách thành đoạn hoặc bảng riêng.")
        sections.append((first, last))
    lessons = []
    for i, (_, first) in enumerate(sections):
        last = sections[i + 1][0] if i + 1 < count else len(blocks)
        # A repeated school header may precede the next unit heading.
        for j in range(last - 1, first, -1):
            if not lines[j].strip():
                if blocks[j]._element.xpath(".//a:blip"):
                    break
            elif not re.match(r"^(School:|Week:|Grade:|Class:|Period:|LESSON PLAN$)", lines[j].strip()):
                break
            last = j
        lessons.append(blocks[first:last])
    return unit, heads[0][2].strip(), lessons


def copy_paragraph(source, target):
    """Rebuild content in the destination package, without importing fields or links."""
    for part in source.iter_inner_content():
        for run in getattr(part, "runs", [part]):
            out = target.add_run(run.text)
            out.bold, out.italic, out.underline = run.bold, run.italic, run.underline
            out.font.name, out.font.size = "Times New Roman", Pt(11)
            for picture in run._r.xpath(".//a:blip"):
                rel = picture.get(qn("r:embed"))
                if rel:
                    image = source.part.related_parts[rel]
                    out.add_picture(BytesIO(image.blob), width=Pt(120))
    target.paragraph_format.space_after = Pt(2)


def append_lesson(doc, blocks):
    for block in blocks:
        if isinstance(block, Paragraph):
            copy_paragraph(block, doc.add_paragraph())
            continue
        table = doc.add_table(rows=len(block.rows), cols=len(block.columns))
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
                copy_paragraph(paragraph, dest.add_paragraph() if k else dest.paragraphs[0])
