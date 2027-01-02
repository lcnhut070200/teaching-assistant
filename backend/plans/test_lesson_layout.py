"""Small synthetic PDF tests; no publisher fixtures required on CI."""

from datetime import date
from types import SimpleNamespace
from unittest import TestCase

import pymupdf as pdf
from docx import Document

from .report import curriculum, early_curriculum, identify, render


class LessonLayoutTest(TestCase):
    def test_justified_pdf_fragments_are_not_word_paragraphs(self):
        from .lesson_layout import page_items
        with pdf.open() as source:
            page = source.new_page()
            page.insert_text((70, 110), "- Read the")
            for x, word in [(360, "aloud."), (70, "words"), (210, "out")]:
                page.insert_text((x, 124), word)
            page.insert_text((70, 138), "- Next.")
            self.assertEqual([v for _, v, _ in page_items(page, 0, 200)],
                             [["- Read the words out aloud."], ["- Next."]])

    def test_blank_template_cell_and_justified_lists(self):
        from docx.shared import Pt
        from .report import match_cell_paragraphs, replace
        template, output = Document().add_table(rows=1, cols=2).rows[0].cells
        sample = template.paragraphs[0]
        run = sample.add_run("\u00a0")
        run.font.name, run.font.size = "Calibri", Pt(11)
        replace(sample, "1C1")
        self.assertEqual(sample.runs[0].font.name, "Calibri")
        self.assertEqual(sample.runs[0].font.size.pt, 11)
        sample.alignment = 3
        output.paragraphs[0].add_run("First\nSecond").italic = True
        output.paragraphs[0].add_run(" item")
        match_cell_paragraphs(output._tc, template._tc)
        self.assertEqual([p.text for p in output.paragraphs], ["First", "Second item"])
        self.assertEqual(output.paragraphs[1].alignment, 3)
        self.assertTrue(output.paragraphs[1].runs[0].italic)

    def test_no_empty_page_between_full_timetable_and_grade(self):
        from .report import trim_break_spacers
        doc = Document()
        timetable = doc.add_table(rows=33, cols=6)
        doc.add_paragraph()
        doc.add_paragraph("  ")
        grade = doc.add_paragraph("GRADE 1")
        grade.paragraph_format.page_break_before = True
        marker = doc.add_paragraph().add_run()
        from docx.oxml import OxmlElement
        marker._r.append(OxmlElement("w:drawing"))
        doc.add_paragraph()
        lesson = doc.add_paragraph("UNIT 8")
        lesson.paragraph_format.page_break_before = True
        trim_break_spacers(doc._element.body)
        self.assertIs(grade._p.getprevious(), timetable._tbl)
        self.assertIs(lesson._p.getprevious(), marker._r.getparent())
        self.assertTrue(grade.paragraph_format.page_break_before)

    def test_merged_activity_keeps_borders_when_school_has_no_matching_grid(self):
        from io import BytesIO
        from .report import apply_school_tables, finish_lesson_tables, school_styles
        from .word_materials import append_lesson

        source = Document()
        source.add_paragraph("d. Organisation")
        table = source.add_table(rows=4, cols=3)
        for cell, text in zip(table.rows[0].cells, ("TEACHER’S ACTIVITIES", "PUPILS’ ACTIVITIES", "CONTENT")):
            cell.text = text
        table.cell(1, 0).merge(table.cell(1, 2)).text = "Activity 1. Find and circle. Then say."
        table.cell(2, 0).merge(table.cell(3, 0)).text = "Step 1"

        doc = Document()
        doc.styles["Table Grid"].delete()
        doc.add_paragraph("GRADE 1")
        doc.add_table(rows=2, cols=3)
        model = school_styles(doc)
        append_lesson(doc, source.iter_inner_content(), school=True)
        apply_school_tables(doc, 1, model, 1)
        finish_lesson_tables(doc, 1)
        finish_lesson_tables(doc, 1)
        stream = BytesIO()
        doc.save(stream)
        result = Document(stream)
        self.assertFalse(result.tables[0]._tbl.xpath("./w:tblPr/w:tblBorders"))
        activity = result.tables[1]
        self.assertEqual(len(activity._tbl.xpath("./w:tblPr/w:tblBorders/*[@w:val='single']")), 6)
        self.assertEqual(len(activity._tbl.xpath("./w:tr[1]/w:trPr/w:tblHeader")), 1)
        self.assertEqual(activity.cell(1, 0).grid_span, 3)
        self.assertIs(activity.cell(2, 0)._tc, activity.cell(3, 0)._tc)
        self.assertTrue(result.paragraphs[-1].paragraph_format.keep_with_next)
        self.assertTrue(activity.cell(1, 0).paragraphs[0].paragraph_format.keep_with_next)
        self.assertFalse(activity.cell(2, 0).paragraphs[0].paragraph_format.keep_with_next)

    def test_merged_activity_heading_and_continuation(self):
        from .report import join_school_rows, school_rows
        values = [["TEACHER’S ACTIVITIES", "PUPILS’ ACTIVITIES", "CONTENT"],
                  ["Game: Test"], ["First", "Part", "One"], ["Second", "Part", "Two"],
                  ["e. Assessment"]]
        actual = list(join_school_rows(school_rows([(0, v, None) for v in values], 2, False)))
        self.assertEqual([width for width, _, _ in actual], [3, 3, 3, 1])
        self.assertEqual(actual[2][1][0], "First\nSecond")

    def test_school_template_preserves_cells_without_copying_old_lessons(self):
        from .report import school_styles, apply_school_tables, grid
        source = Document()
        source.add_paragraph("GRADE 4")
        table = source.add_table(rows=1, cols=3)
        table.cell(0, 0).merge(table.cell(0, 1)).text = "Old lesson"
        dest = Document()
        grid(dest, [100, 386]).add_row().cells[0].text = "New lesson"
        apply_school_tables(dest, 4, school_styles(source), 0)
        self.assertEqual(len(dest.tables[0].columns), 3)
        self.assertEqual(dest.tables[0].cell(0, 0).grid_span, 2)
        self.assertEqual(dest.tables[0].cell(0, 0).text, "New lesson")
        self.assertNotIn("Old lesson", dest._element.body.xml)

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

    def test_two_periods_parse_source_once_per_export(self):
        from unittest.mock import patch
        from .report import word_lessons
        from io import BytesIO

        draft = dict(week=1, grade=1, monday=date(2026, 9, 7),
                     lessons=[[1, 7, 1, 1, 2, 1], [2, 7, 2, 3, 5, 2]],
                     schedule=[[0, 0, 1, "1A"], [1, 0, 2, "1A"]])
        year = SimpleNamespace(start=2026, school="School", name="Teacher")
        with patch("plans.report.word_lessons", wraps=word_lessons) as parse:
            for count, title in enumerate(("School", "Classroom"), 1):
                unit = Document()
                unit.add_paragraph("Grade: 1")
                for number, cue in enumerate(("Point and say", "Listen and chant", "Let's talk"), 1):
                    for line in (f"UNIT 7: {title}", f"Lesson {number}", "I. OBJECTIVES", cue):
                        unit.add_paragraph(line)
                buf = BytesIO()
                unit.save(buf)
                doc = Document(render(year, draft, {7: buf.getvalue()}))
                self.assertEqual(parse.call_count, count)
                text = [p.text for p in doc.paragraphs]
                self.assertEqual(text.count("UNIT 7: " + title), 2)
                self.assertIn("Point and say", text)
                self.assertIn("Listen and chant", text)

    def test_grade_one_optional_period_in_pdf(self):
        def plan(labels, lessons=(1, 2, 3), second="Listen and chant"):
            with pdf.open() as doc:
                for number, label, cue in zip(lessons, labels, ("Point and say", second, "Let's talk")):
                    suffix = f" - Period {label}" if label else ""
                    doc.new_page().insert_text(
                        (80, 90), f"UNIT 9: SAMPLE\nLesson {number}{suffix}\nI. OBJECTIVES\n{cue}"
                    )
                return doc.tobytes()

        mixed = plan((None, 2, None))
        self.assertEqual(identify("unit", mixed, 1), ("unit-9", {}))
        with self.assertRaises(ValueError):
            identify("unit", mixed, 2)
        full = plan((1, 2, 3))
        self.assertEqual(identify("unit", full, 2), ("unit-9", {}))
        for invalid in (full, plan((None, 3, None)), plan((None, 2, None), (1, 1, 3)),
                        plan((None, 2, None), second="Point and say")):
            with self.assertRaises(ValueError):
                identify("unit", invalid, 1)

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
