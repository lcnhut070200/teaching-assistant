"""Check the school report as printed by Word. Local PDF files only."""
import argparse
import json
import os
from pathlib import Path
import unicodedata

import pymupdf


def analyze(pdf):
    signatures, empty, sparse = [], [], []
    for number, page in enumerate(pdf, 1):
        box = page.rect
        # Ignore repeated header and footer text (including the page number).
        body = pymupdf.Rect(0, box.height * .07, box.width, box.height * .93)
        text = page.get_text("text", clip=body)
        folded = unicodedata.normalize("NFD", text).encode("ascii", "ignore").decode().lower()
        if "duyet cua to truong" in " ".join(folded.split()):
            signatures.append(number)
        if not text.strip():
            empty.append(number)
        elif len(text.split()) < 12:
            sparse.append(number)
    return {"pages": len(pdf), "no_body_text": empty, "short_body": sparse,
            "signatures": signatures, "signature_last": signatures == [len(pdf)]}


def compare(reference, actual, out):
    out.mkdir(mode=0o700)
    for index in range(max(len(reference), len(actual))):
        # Shared scale preserves physical size differences. Missing pages stay gray.
        pair = [doc[index] if index < len(doc) else None for doc in (reference, actual)]
        width = max(p.rect.width for p in pair if p is not None)
        height = max(p.rect.height for p in pair if p is not None)
        with pymupdf.open() as sheet:
            page = sheet.new_page(width=2 * width + 36, height=height + 40)
            page.draw_rect(page.rect, color=None, fill=(.9, .91, .93))
            for x, name, source in zip((12, width + 24), ("Reference", "Export"), pair):
                page.insert_text((x, 19), f"{name}  /  {index + 1}")
                if source is not None:
                    rect = pymupdf.Rect(x, 28, x + source.rect.width, 28 + source.rect.height)
                    page.draw_rect(rect, color=None, fill=(1, 1, 1))
                    if source.get_contents():
                        page.show_pdf_page(rect, source.parent, index)
            page.get_pixmap(dpi=108).save(out / f"page-{index+1:03d}.png")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path)
    parser.add_argument("export", type=Path)
    parser.add_argument("output", type=Path, help="New, private comparison directory")
    args = parser.parse_args()
    os.umask(0o077)
    if args.reference.samefile(args.export):
        parser.error("Use a separate teacher reference")
    with pymupdf.open(args.reference) as reference, pymupdf.open(args.export) as actual:
        if not (reference.is_pdf and actual.is_pdf):
            parser.error("Print both documents to PDF in Word first")
        result = analyze(actual)
        compare(reference, actual, args.output)
        print(json.dumps({"reference_pages": len(reference), **result}))
        return int(bool(result["no_body_text"]) or not result["signature_last"])


if __name__ == "__main__":
    raise SystemExit(main())
