"""Regression tests with generated DOCX files, independent of school fixtures."""
from io import BytesIO

from django.test import SimpleTestCase
from docx import Document

from .calendar_rules import required_packs, week_lessons
from .report import identify, lesson_cells
from .review_materials import ReviewError, review_sections


def pack_file(labels, grade=1):
    doc = Document()
    for n, label in enumerate(labels, 1):
        for text in [f"Grade {grade}", label, f"Period {n}", "I. OBJECTIVES", f"Content {n}"]:
            doc.add_paragraph(text)
    buf = BytesIO()
    doc.save(buf)
    return buf.getvalue()


def starter_file(topics=("Back to school", "Classroom instructions", "Activities we can do")):
    doc = Document()
    doc.add_paragraph("Grade 5")
    for letter, title in zip("ABC", topics):
        doc.add_paragraph("STARTER")
        doc.add_paragraph(f"{letter}. {title}")
        doc.add_paragraph("I. OBJECTIVES")
        doc.add_paragraph(f"Example {letter}")
    buf = BytesIO()
    doc.save(buf)
    return buf.getvalue()


def special(n, title):
    return [n, 0, 0, 0, 0, 0, title]


class ReviewMaterialsTest(SimpleTestCase):
    def test_document_identity_and_periods(self):
        for grade, labels, key in [
            (1, ["FUN TIME 1"] * 2, "fun-1"),
            (2, ["REVIEW 2"] * 3, "review-2"),
            (3, ["REVIEW 3", "REVIEW 3", "FUN TIME"], "review-3"),
            (4, ["REVIEW 4", "REVIEW 4", "EXTENSION ACTIVITIES"], "review-4"),
        ]:
            with self.subTest(grade=grade):
                content = pack_file(labels, grade)
                self.assertEqual(identify("unit", content, grade), (key, {}))
                _, parts, _ = review_sections(Document(BytesIO(content)), grade)
                self.assertEqual(len(parts), len(labels))
                self.assertEqual(parts[-1][-1].text, f"Content {len(labels)}")

    def test_starter_matches_grade_and_ppct_edition(self):
        from .review_materials import starter_matches

        key, metadata = identify("unit", starter_file(), 5)
        self.assertEqual(key, "starter")
        ppct = {"1": [special(1, "Làm quen với sách"), special(2, "STARTER · A. Back to school"),
                      special(3, "STARTER · B. Classroom instructions"),
                      special(4, "STARTER · C. Activities we can do")]}
        self.assertTrue(starter_matches(ppct, metadata))
        lessons = week_lessons(ppct, 1, 5, [])
        self.assertEqual(len(lessons[0]), 7)
        self.assertEqual([row[7] for row in lessons[1:]],
                         [{"key": "starter", "period": i} for i in (1, 2, 3)])
        ppct["1"][2][6] = "STARTER · B. Last summer"
        self.assertFalse(starter_matches(ppct, metadata))
        with self.assertRaises(ReviewError):
            identify("unit", starter_file(), 4)
        with self.assertRaises(ReviewError):
            identify("unit", starter_file(("Back to school",)), 5)

    def test_invalid_packs(self):
        for labels in [
            ["FUN TIME 1"],
            ["REVIEW 1", "REVIEW 2", "REVIEW 1"],
            ["FUN TIME 1", "REVIEW 1"],
            ["REVIEW 1", "FUN TIME", "REVIEW 1"],
        ]:
            with self.subTest(labels=labels), self.assertRaises(ReviewError):
                identify("unit", pack_file(labels), 1)
        with self.assertRaises(ReviewError):
            identify("unit", pack_file(["FUN TIME 1"] * 2), 2)

    def test_reserve_and_holidays_keep_original_period(self):
        ppct = {"1": [special(1, "Fun time 2 · Read"), special(2, "Fun time 2 · Write")],
                "2": [[3, 1, 1, 1, 2, 1], [4, 1, 2, 3, 5, 2]]}
        rows = [[0, 0, 1, "1A"], [0, 0, 2, "1A"], [1, 0, 1, "1B"], [1, 0, 2, "1B"]]
        first = week_lessons(ppct, 1, 1, [1, 70])
        second = week_lessons(ppct, 2, 1, [1, 70])
        self.assertEqual(lesson_cells(first[1]), ("Fun time 2", "Period 1 · Read"))
        self.assertEqual(lesson_cells(second[0]), ("Fun time 2", "Period 2 · Write"))
        self.assertEqual(required_packs(rows, second, rows[:1]), {"fun-2"})
        self.assertFalse(required_packs(rows, second, rows[::2]))
        self.assertEqual(len(ppct["1"][1]), 7)

    def test_mixed_pack_across_weeks(self):
        ppct = {"9": [special(35, "REVIEW 1 · Activity 1 - 2"),
                      special(36, "REVIEW 1 · Activity 3 - 5")],
                "10": [special(37, "FUN TIME · Activity 1 - 3")]}
        row = week_lessons(ppct, 10, 3, [])[0]
        self.assertEqual(row[7], {"key": "review-1", "period": 3})
        self.assertEqual(lesson_cells(row), ("Fun time 1", "Period 3 · Activity 1 - 3"))
