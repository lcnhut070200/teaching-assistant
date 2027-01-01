"""Read the mixed paragraph/table layouts used in Global Success 1, 2, 3 and 5."""

import re

import pymupdf as pdf


def _lines(page, top, bottom):
    for block in page.get_text("dict", flags=0)["blocks"]:
        for line in block.get("lines", []):
            x0, y0, x1, y1 = line["bbox"]
            text = "".join(span["text"] for span in line["spans"]).strip()
            y = (y0 + y1) / 2
            if top <= y < bottom and text:
                yield (y, (x0 + x1) / 2, text)


def _rows(page):
    # Some headers consist of three visible cells and six narrow spacing
    # columns. Do not reproduce those empty gutters as extra Word cells.
    for table in page.find_tables().tables:
        for row in table.rows:
            boxes = [box for box in row.cells if box and box[2] - box[0] > 18]
            if 2 <= len(boxes) <= 4:
                yield row.bbox, boxes, [[] for _ in boxes]


def page_items(page, top, bottom):
    """Assign each PDF line exactly once, even on pages with partial tables."""
    rows = list(_rows(page))
    items = []
    prose = []
    for y, x, text in _lines(page, top, bottom):
        if text in {"School:", "Grade:", "Week:", "Period:"} or re.fullmatch(
            r"_+", text
        ):
            continue
        for bbox, boxes, columns in rows:
            if bbox[1] <= y < bbox[3] and bbox[0] <= x <= bbox[2]:
                nearest = min(
                    range(len(boxes)),
                    key=lambda i: max(boxes[i][0] - x, x - boxes[i][2], 0),
                )
                columns[nearest].append(text)
                break
        else:
            prose.append((y, x, text))
    # Justified PDF text may be reported as a separate line for every word.
    # Join by baseline only after assigning table cells, never across columns.
    line = []
    for y, x, text in sorted(prose):
        if line and y - baseline > 2:
            items.append((baseline, [" ".join(t for _, t in sorted(line))], None))
            line = []
        if not line:
            baseline = y
        line.append((x, text))
    if line:
        items.append((baseline, [" ".join(t for _, t in sorted(line))], None))
    for bbox, boxes, columns in rows:
        if any(columns):
            items.append((bbox[1], ["\n".join(c) for c in columns], None))
    for image in page.get_image_info():
        box = pdf.Rect(image["bbox"])
        if (
            top <= box.y0 < bottom
            and box.y1 < page.rect.height - 40
            and box.y0 < page.rect.height - 88
            and box.width >= 30
            and box.height >= 20
        ):
            picture = page.get_pixmap(clip=box, matrix=pdf.Matrix(2, 2)).tobytes()
            items.append((box.y0, [], picture))
    ordered = []
    for item in sorted(items, key=lambda item: item[0]):
        y, values, picture = item
        # A wrapped bullet is one Word paragraph. Keep headings, lists, tables
        # and pictures as boundaries even if the preceding text lacks a period.
        if ordered and not picture and len(values) == 1 and len(ordered[-1][1]) == 1:
            prev_y, prev, _ = ordered[-1]
            if (0 < y - prev_y <= 20 and prev[0].startswith(("-", "–", "•"))
                    and re.match(r"^[a-z]", values[0])
                    and not re.match(r"^[a-z][.)] ", values[0])
                    and not prev[0].endswith((".", ":", "!", "?"))):
                ordered[-1] = (y, [prev[0] + " " + values[0]], None)
                continue
        ordered.append(item)
    return ordered


def lesson_items(source, starts, period):
    first = starts[period - 1]
    last = starts[period] if period < len(starts) else len(source)
    for i in range(first, min(last + 1, len(source))):
        page = source[i]
        top = page.search_for("I. OBJECTIVES")[0].y0 if i == first else 74
        bottom = page.rect.height
        if i == last:
            # A board presentation can share a page with the next lesson.
            starts_here = page.search_for("School:") + page.search_for("Week:")
            if not starts_here:
                break
            bottom = min(r.y0 for r in starts_here)
        elif i == last - 1:
            # The next lesson's School/Week entry sometimes dangles here.
            labels = page.search_for("School:") + page.search_for("Week:")
            bottom = min(
                [r.y0 for r in labels if r.y0 > top and r.y0 > page.rect.height * 0.65]
                or [bottom]
            )
        yield from page_items(page, top, bottom)
