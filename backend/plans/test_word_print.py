from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

import pymupdf

from check_word_print import analyze, compare


class PrintTest(TestCase):
    def test_footer_only_page_and_early_signature(self):
        with pymupdf.open() as doc:
            doc.new_page().insert_text((40, 90), "Duyet cua To truong")
            doc.new_page().insert_text((40, 810), "Teaching plan - 2")
            info = analyze(doc)
            self.assertEqual(info["no_body_text"], [2])
            self.assertFalse(info["signature_last"])

    def test_pairing_preserves_extra_pages(self):
        with pymupdf.open() as reference, pymupdf.open() as actual, TemporaryDirectory() as folder:
            reference.new_page().insert_text((40, 90), "Schedule")
            actual.new_page().insert_text((40, 90), "Schedule")
            actual.new_page().insert_text((40, 90), "Duyet cua To truong")
            self.assertTrue(analyze(actual)["signature_last"])
            output = Path(folder) / "proof"
            compare(reference, actual, output)
            self.assertEqual(sorted(p.name for p in output.iterdir()), ["page-001.png", "page-002.png"])
            with self.assertRaises(FileExistsError):
                compare(reference, actual, output)
