"""Read weekly DOCX materials independently of the English Unit sequence."""

from copy import deepcopy
import re
import unicodedata

from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import qn
from docx.text.paragraph import Paragraph
from lxml.etree import tostring

from .word_materials import open_word, rows


def clean(value):
    return " ".join(unicodedata.normalize("NFC", value).split())


def curriculum(doc):
    result = {}
    for table in doc.tables:
        data = iter(rows(table))
        head = [clean(c).lower() for c in next(data, [])]
        if not {"tuần", "khối", "chủ đề trọng tâm"} <= set(head):
            continue
        for row in data:
            fields = dict(zip(head, map(clean, row)))
            if not any(fields.values()):
                continue
            match = re.fullmatch(r"(?:tuần\s*)?(\d{1,2})", fields.get("tuần", ""), re.I)
            grades = re.fullmatch(
                r"([1-5])(?:\s*[-–—]\s*([1-5]))?", fields.get("khối", "")
            )
            theme = fields.get("chủ đề trọng tâm", "")
            dates = fields.get("ngày dạy (dự kiến)", "")
            if (
                not match
                or not 1 <= int(match[1]) <= 35
                or not grades
                or not theme
                or len(theme) > 300
                or len(dates) > 80
            ):
                raise ValueError("Kiểm tra tuần 1–35, chủ đề và khối trong bảng PPCT.")
            first = int(grades[1])
            last = int(grades[2] or first)
            week = int(match[1])
            if first > last:
                raise ValueError(f"Khoảng khối không hợp lệ ở tuần {week}.")
            for grade in range(first, last + 1):
                key = week, grade
                if key in result:
                    raise ValueError(f"PPCT trùng tuần {week}, khối {grade}.")
                result[key] = dict(theme=theme, dates=dates)
    if not result:
        raise ValueError("PPCT cần bảng có các cột Tuần, Chủ đề trọng tâm và Khối.")
    return result


# Only self-contained Word text, formatting and tables are transferable.
# Never import relationships, fields, styles or section / page boundaries.
ALLOWED = {
    qn("w:" + tag)
    for tag in """
p pPr r rPr t br tab rFonts b i u color sz szCs spacing jc ind keepNext keepLines
tbl tblPr tblW tblBorders tblGrid gridCol tblLook tblLayout tr trPr tc tcPr tcW
gridSpan vMerge tcBorders tcMar top bottom left right insideH insideV shd vAlign
""".split()
}


def fragment(blocks):
    root = OxmlElement("w:body")
    for block in blocks:
        node = deepcopy(block._element)
        for child in list(node.iterdescendants()):
            if child.tag not in ALLOWED or (
                child.tag == qn("w:br")
                and child.get(qn("w:type")) in ("page", "column")
            ):
                child.getparent().remove(child)
        root.append(node)
    while (
        len(root)
        and root[-1].tag == qn("w:p")
        and not "".join(root[-1].itertext()).strip()
    ):
        root.remove(root[-1])
    return tostring(root, encoding="unicode")


HEADER = re.compile(r"KẾ HOẠCH BÀI DẠY\s*[-–—]\s*(?:LỚP|KHỐI)\s*([1-5])", re.I)
SUBJECT = re.compile(
    r"MÔN\s*:\s*(.+?)\s+[-–—]\s+(?:TIẾT\s+)?(.+?)\s*\(TUẦN\s*(\d{1,2})\)", re.I
)


def parse_documents(ppct, plans):
    try:
        source, doc = open_word(ppct), open_word(plans)
    except Exception:
        raise ValueError(
            "Không đọc được tài liệu. Chọn hai tệp Word .docx không khóa."
        ) from None
    expected = curriculum(source)
    if doc._element.body.xpath(
        ".//w:drawing | .//w:pict | .//w:object | .//w:altChunk | .//w:hyperlink"
    ):
        raise ValueError(
            "Giáo án bổ sung chỉ hỗ trợ văn bản và bảng. Hãy bỏ ảnh, liên kết và đối tượng nhúng."
        )
    groups = []
    for block in doc.iter_inner_content():
        text = clean(block.text) if isinstance(block, Paragraph) else ""
        match = HEADER.fullmatch(text)
        if match:
            groups.append((int(match[1]), []))
        elif text.upper().startswith("KẾ HOẠCH BÀI DẠY") and groups:
            raise ValueError("Kiểm tra dòng KẾ HOẠCH BÀI DẠY – LỚP 1 đến LỚP 5.")
        if groups:
            groups[-1][1].append(block)
    if not groups:
        raise ValueError(
            "Mỗi giáo án cần bắt đầu bằng KẾ HOẠCH BÀI DẠY – LỚP và số khối."
        )
    found = {}
    name = ""
    for grade, blocks in groups:
        lines = [
            clean(b.text) for b in blocks if isinstance(b, Paragraph) and b.text.strip()
        ]
        match = SUBJECT.fullmatch(lines[1]) if len(lines) > 1 else None
        title = (
            re.fullmatch(r"Chủ đề\s*:\s*(.+)", lines[2], re.I)
            if len(lines) > 2
            else None
        )
        if not match or not title or len(title[1]) > 300:
            raise ValueError(
                f"Khối {grade} cần dòng Môn, hình thức, (Tuần …) và Chủ đề."
            )
        if name and match[1].casefold() != name.casefold():
            raise ValueError("Chỉ tải giáo án của một môn trong mỗi lần nhập.")
        name = match[1]
        week = int(match[3])
        key = week, grade
        if key in found:
            raise ValueError(f"Trùng giáo án tuần {week}, khối {grade}.")
        if key not in expected:
            raise ValueError(
                f"PPCT không có tuần {week}, khối {grade} như trong giáo án."
            )
        if len(lines) < 4 or sum(bool(SUBJECT.fullmatch(t)) for t in lines) != 1:
            raise ValueError(f"Kiểm tra nội dung giáo án tuần {week}, khối {grade}.")
        found[key] = dict(
            **expected[key],
            week=week,
            grade=grade,
            title=title[1],
            kind=match[2].capitalize(),
            body=fragment(blocks),
        )
    missing = sorted(expected.keys() - found.keys())
    if missing:
        detail = ", ".join(f"tuần {w} khối {g}" for w, g in missing[:6])
        raise ValueError(
            f"Thiếu {len(missing)} giáo án, gồm {detail}. Kiểm tra lại hai tệp."
        )
    return name.capitalize(), [found[k] for k in sorted(found)]


def append_supplement(doc, xml):
    """Keep each heading with the content it introduces. Break once per lesson."""
    body = doc._element.body
    for index, node in enumerate(list(parse_xml(xml))):
        body.insert_element_before(node, "w:sectPr")
        if node.tag == qn("w:p"):
            paragraph = Paragraph(node, doc)
            if index == 0:
                paragraph.paragraph_format.page_break_before = True
            if index < 3 or re.match(r"^[IVX]+\.", paragraph.text):
                paragraph.paragraph_format.keep_with_next = True
        elif len(node.tr_lst) > 1:
            node.tr_lst[0].get_or_add_trPr().append(OxmlElement("w:tblHeader"))
            for row in node.tr_lst:
                row.get_or_add_trPr().append(OxmlElement("w:cantSplit"))
