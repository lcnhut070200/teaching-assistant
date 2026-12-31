from pathlib import Path
from types import SimpleNamespace
from unittest import TestCase, skipUnless

import pymupdf

from .curriculum import CurriculumGradeError, curriculum


DATA = Path(__file__).resolve().parents[2] / "data" / "hoclieu"


def page(grade, *rows):
    table = SimpleNamespace(extract=lambda: rows)
    return SimpleNamespace(
        get_text=lambda: f"KẾ HOẠCH DẠY HỌC TIẾNG ANH {grade}",
        find_tables=lambda: SimpleNamespace(tables=[table]),
    )


class CurriculumTest(TestCase):
    @skipUnless(
        all((DATA / f"grade-{g}" / "PPCT.pdf").exists() for g in range(1, 6)),
        "Local PPCT fixtures are optional.",
    )
    def test_numbered_periods_in_all_five_local_programmes(self):
        for grade in range(1, 6):
            with self.subTest(grade=grade):
                with pymupdf.open(DATA / f"grade-{grade}" / "PPCT.pdf") as source:
                    weeks = curriculum(source, grade)
                rows = [row for week in weeks.values() for row in week]
                count = 68 if grade <= 2 else 140
                self.assertEqual([row[0] for row in rows], list(range(1, count + 1)))
                self.assertEqual(sum(not row[1] for row in rows), 20)
                self.assertTrue(all(len(row) == (6 if row[1] else 7) for row in rows))

    def test_grade_check_uses_heading_instead_of_subject_name(self):
        source = page(
            4,
            ("Tuần 1", "1\n2\n3\n4", "UNIT 1\nUNIT 1\nUNIT 1\nUNIT 1",
             "Lesson 1 – Activity 1 - 3\nLesson 1 – Activity 4 - 6\n"
             "Lesson 2 – Activity 1 - 3\nLesson 2 – Activity 4 - 6"),
        )
        expected = curriculum([source], 4)
        for heading in ("PPCT Môn Toán 4", "KẾ HOẠCH DẠY HỌC\nTIN HỌC 4", "Khối 4", "Tiếng Anh4"):
            with self.subTest(heading=heading):
                source.get_text = lambda title=heading: title
                self.assertEqual(curriculum([source], 4), expected)
        for heading in ("Lớp 5", "PPCT\nTuần 4", "PPCT Toán 3\nLớp 4", "PPCT\n4 tiết/tuần"):
            with self.subTest(heading=heading):
                source.get_text = lambda title=heading: title
                with self.assertRaisesRegex(CurriculumGradeError, "khối 4"):
                    curriculum([source], 4)

    def test_review_and_test_are_individual_periods(self):
        source = [
            page(
                4,
                (
                    "Tuần 18",
                    "69\n70\n71\n72",
                    "REVIEW 2\nEXTENSION\nACTIVITIES",
                    "Activity 3 – 5\nActivity 1 - 3\nKiểm tra Học kì 1\nChữa bài",
                ),
            )
        ]
        rows = curriculum(source, 4)["18"]
        self.assertEqual(
            [row[6] for row in rows],
            [
                "REVIEW 2 · Activity 3 – 5",
                "EXTENSION ACTIVITIES · Activity 1 - 3",
                "Kiểm tra Học kì 1",
                "Chữa bài",
            ],
        )
        self.assertTrue(all(row[1:6] == [0] * 5 for row in rows))

    def test_mixed_week_across_pages_requires_recognized_titles(self):
        first = page(
            3,
            (
                "Tuần 9",
                "33\n34",
                "UNIT 5\nUNIT 5",
                "Lesson 3 – Activity 1 - 3\nLesson 3 – Activity 4 - 6",
            ),
        )
        second = page(
            3, ("", "35\n36", "REVIEW 1\nREVIEW 1", "Activity 1 - 2\nActivity 3 - 5")
        )
        rows = curriculum([first, second], 3)["9"]
        self.assertEqual(rows[0], [33, 5, 3, 1, 3, 5])
        self.assertEqual(rows[2], [35, 0, 0, 0, 0, 0, "REVIEW 1 · Activity 1 - 2"])
        bad = page(3, ("", "35\n36", "UNIT 5\nREVIEW 1", "Lesson ?\nActivity 3 - 5"))
        with self.assertRaises(ValueError):
            curriculum([first, bad], 3)

    def test_early_review_and_self_check_are_distinct(self):
        source = [
            page(
                1,
                ("", "Fun time\n1", ""),
                ("7", "", "1. Find.\n2. Play."),
                ("8", "", "3. Read.\n4. Play."),
                ("", "Review 1", "Phil and Sue"),
                ("15", "", "1. Listen."),
                ("", "", "Self-check"),
                ("16", "", "1. Write."),
            )
        ]
        weeks = curriculum(source, 1)
        self.assertEqual(weeks["4"][0][6], "Fun time 1 · 1. Find. 2. Play.")
        self.assertEqual(weeks["8"][0][6], "Review 1 · Phil and Sue · 1. Listen.")
        self.assertEqual(weeks["8"][1][6], "Review 1 · Self-check · 1. Write.")
