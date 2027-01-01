"""Small synthetic PDF tests; no publisher fixtures required on CI."""

from datetime import date
from types import SimpleNamespace
from unittest import TestCase

import pymupdf as pdf
from docx import Document

from .report import curriculum, early_curriculum, identify, render


class LessonLayoutTest(TestCase):
    def test_default_report_footer_has_grade_week_and_right_aligned_page(self):
        draft = dict(
            week=1,
            grade=3,
            monday=date(2026, 9, 7),
            lessons=[[1, 0, 0, 0, 0, 0, "Ôn tập"]],
            schedule=[[0, 0, 1, "3A"]],
        )
        year = SimpleNamespace(start=2026, school="School", name="Teacher")
        doc = Document(render(year, draft, {}))
        footer = doc.sections[0].footer.paragraphs[0]
        self.assertEqual(footer.text, "Báo giảng khối 3 tuần 1\t")
        self.assertEqual(footer.style.name, "Normal")
        self.assertTrue(footer._p.xpath('./w:pPr/w:tabs/w:tab[@w:val="right" and @w:pos="9720"]'))
        self.assertTrue(footer._p.xpath('./w:fldSimple[@w:instr="PAGE"]'))

    def test_cover_preserves_extra_periods_and_blank_sessions(self):
        draft = dict(
            week=1, grade=3, monday=date(2026, 9, 7),
            lessons=[[1, 0, 0, 0, 0, 0, "Ôn tập"]],
            schedule=[[5, 1, 5, "3A"]],
        )
        year = SimpleNamespace(start=2026, school="", name="Teacher")
        doc = Document(render(year, draft, {}))
        header, table = doc.tables[:2]
        self.assertTrue(header.cell(0, 0).text.startswith("UBND …"))
        self.assertTrue(header.cell(1, 0).text.startswith("TRƯỜNG …"))
        self.assertEqual(len(table.rows), 45)
        self.assertEqual([c.text for c in table.rows[-1].cells],
                         ["Thứ bảy", "Chiều", "5", "3A", "Ôn tập", ""])
        self.assertEqual([c.text for c in table.rows[-2].cells[3:]], ["", "", ""])
        self.assertIs(table.cell(1, 0)._tc, table.cell(7, 0)._tc)
        self.assertIsNot(table.cell(4, 1)._tc, table.cell(5, 1)._tc)

    def test_numbered_lessons_continue_across_pages_and_skip_review(self):
        def page(*rows):
            table = SimpleNamespace(extract=lambda: rows)
            return SimpleNamespace(find_tables=lambda: SimpleNamespace(tables=[table]))

        source = [
            page(
                ("", "Unit 7", "In the kitchen"),
                ("27", "Lesson 2", "3. Chant\n4. Listen\n5. Write"),
                ("28", "Lesson 3", "6. Listen\n7. Talk"),
            ),
            page(
                ("", "", "8. Sing"),
                ("", "Review 2", ""),
                ("29", "", "1. Review"),
                ("30", "", "2. Review"),
            ),
        ]
        self.assertEqual(
            early_curriculum(source),
            {"14": [[27, 7, 2, 3, 5, 2], [28, 7, 3, 6, 8, 3]]},
        )

    def test_split_week_requires_consecutive_periods(self):
        def page(label, nums, lesson):
            names = "Lesson %d – Activity 1 - 3\nLesson %d – Activity 4 - 6" % (
                lesson,
                lesson,
            )
            table = SimpleNamespace(
                extract=lambda: [[label, nums, "UNIT 1\nUNIT 1", names]]
            )
            return SimpleNamespace(
                get_text=lambda: "TIẾNG ANH 3",
                find_tables=lambda: SimpleNamespace(tables=[table]),
            )

        first = page("Tuần 1", "1\n2", 1)
        week = curriculum([first, page("", "3\n4", 2)], 3)
        self.assertEqual([row[0] for row in week["1"]], [1, 2, 3, 4])
        with self.assertRaises(ValueError):
            curriculum([first, page("", "4\n5", 2)], 3)

    def test_repeated_lesson_headings_require_activity_evidence(self):
        with pdf.open() as doc:
            for activity in ("Point and say", "Listen and chant", "Let's talk"):
                doc.new_page().insert_text(
                    (80, 90), f"UNIT 7. SAMPLE\nLesson 1\nI. OBJECTIVES\n{activity}"
                )
            content = doc.tobytes()
            self.assertEqual(identify("unit", content, 1), ("unit-7", {}))
            with self.assertRaises(ValueError):
                identify("unit", content, 2)
            doc.delete_page(1)
            doc.new_page().insert_text(
                (80, 90), "UNIT 7. SAMPLE\nLesson 1\nI. OBJECTIVES\nPoint and say"
            )
            with self.assertRaises(ValueError):
                identify("unit", doc.tobytes(), 1)
