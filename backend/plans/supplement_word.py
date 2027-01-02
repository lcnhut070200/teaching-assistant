"""Read weekly DOCX materials independently of the English Unit sequence."""

from copy import deepcopy
import re
import unicodedata

from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import qn
from docx.text.paragraph import Paragraph
from lxml.etree import tostring


def clean(value):
    return " ".join(unicodedata.normalize("NFC", value).split())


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


def append_supplement(doc, xml):
    """Keep each heading with the content it introduces. Break once per lesson."""
    body = doc._element.body
    for index, node in enumerate(list(parse_xml(xml))):
        if index == 0 and node.tag == qn("w:tbl"):
            lead = doc.add_paragraph()
            lead.paragraph_format.page_break_before = True
            lead.paragraph_format.keep_with_next = True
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
