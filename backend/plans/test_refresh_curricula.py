from io import StringIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase

from .models import AcademicYear, Material


class RefreshCurriculaTest(TestCase):
    def setUp(self):
        self.year = AcademicYear.objects.create(
            teacher=get_user_model().objects.create_user("teacher"),
            start=2026,
            schedule=[],
        )
        self.weeks = {
            str(n): [[2 * n - 1, 1, 1, 1, 2, 1], [2 * n, 1, 2, 3, 5, 2]]
            for n in range(1, 35)
        }
        self.weeks["4"] = [
            [7, 0, 0, 0, 0, 0, "Fun time 1 · 1. Find."],
            [8, 0, 0, 0, 0, 0, "Fun time 1 · 2. Play."],
        ]
        self.before = {"1": self.weeks["1"]}
        self.ppct = Material.objects.create(
            year=self.year,
            grade=1,
            key="ppct",
            source="original.pdf",
            curriculum=self.before,
        )
        reader = patch("plans.management.commands.refresh_curricula.read_weeks")
        self.read = reader.start()
        self.addCleanup(reader.stop)
        self.read.return_value = self.weeks

    def refresh(self, *args):
        output = StringIO()
        call_command("refresh_curricula", *args, stdout=output, stderr=output)
        self.ppct.refresh_from_db()
        return output.getvalue()

    def test_dry_run_and_idempotent_apply(self):
        self.refresh()
        self.assertEqual(self.ppct.curriculum, self.before)
        self.refresh("--apply")
        self.assertEqual(self.ppct.curriculum, self.weeks)
        self.assertIn("giữ nguyên 1", self.refresh("--apply"))

    def test_skip_unreadable_incomplete_and_conflicting_sources(self):
        self.read.side_effect = FileNotFoundError()
        self.refresh("--apply")
        self.assertEqual(self.ppct.curriculum, self.before)
        self.read.side_effect = None
        for altered in [
            {"1": self.weeks["1"]},
            self.weeks | {"1": [[1, 3, 1, 1, 2, 1], self.weeks["1"][1]]},
            self.weeks | {"2": self.weeks["3"]},
        ]:
            self.read.return_value = altered
            self.refresh("--apply")
            self.assertEqual(self.ppct.curriculum, self.before)

    def test_concurrent_upload_wins(self):
        def replace(material):
            Material.objects.filter(pk=material.pk).update(source="new.pdf")
            return self.weeks

        self.read.side_effect = replace
        self.refresh("--apply")
        self.assertEqual(self.ppct.source.name, "new.pdf")
        self.assertEqual(self.ppct.curriculum, self.before)
