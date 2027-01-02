"""Opt-in inline Word export measurements using the private Week 14 fixtures."""

import csv
import json
import os
import sys
import unittest
from collections import Counter
from tempfile import TemporaryDirectory
from time import perf_counter
from zipfile import ZipFile

from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import TransactionTestCase, override_settings

from .models import Export
from .report import DAYS


@unittest.skipUnless(os.getenv("BENCHMARK_GRADES"), "Local benchmark only")
@override_settings(
    EXPORT_INLINE=True,
    STORAGES={"default": {"BACKEND": "django.core.files.storage.FileSystemStorage"}},
)
class InlineBenchmark(TransactionTestCase):
    base = "/api/years/2026/"

    def upload(self, path, kind, **kwargs):
        with path.open("rb") as stream:
            response = self.client.post(
                self.base + "materials/", dict(kind=kind, file=stream, **kwargs)
            )
        self.assertEqual(response.status_code, 200, response.content)

    def test_inline(self):
        import resource

        count = int(os.environ["BENCHMARK_GRADES"])
        self.assertIn(count, (1, 2, 5))
        grades = [4, 1, 2, 3, 5][:count]
        root = settings.BASE_DIR.parent
        sources = root / "data/hoclieu"
        template = next(
            path for path in (root / "samples").glob("Week 14 - Teaching Plan - *.docx")
            if "Grade" not in path.name
        )
        media = self.enterContext(TemporaryDirectory())
        self.enterContext(override_settings(MEDIA_ROOT=media))
        self.client.force_login(get_user_model().objects.create_user("bench"))
        with (sources / "week-14.csv").open(encoding="utf-8-sig") as stream:
            rows = [
                [DAYS.index(r["weekday"]), int(r["session"] == "Chiều"),
                 int(r["timetable_period"]), r["class"]]
                for r in csv.DictReader(stream) if int(r["grade"]) in grades
            ]
        response = self.client.post(
            self.base,
            dict(name="Teacher", school="School", schedule=json.dumps(rows),
                 targets=json.dumps(Counter(row[3] for row in rows))),
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.upload(template, "template")
        for grade in grades:
            folder = sources / f"grade-{grade}"
            self.upload(folder / "PPCT.pdf", "ppct", grade=grade)
            for unit in [7, 8] if grade <= 2 else [8, 9]:
                self.upload(folder / f"Unit {unit}.pdf", "unit", grade=grade)

        for mode in ("default", "template"):
            jobs = []
            start = perf_counter()
            for grade in grades:
                response = self.client.post(
                    self.base + f"weeks/14/exports/?grade={grade}", {"mode": mode}
                )
                self.assertIn(response.status_code, (200, 201, 202), response.content)
                jobs.append(response.json()["id"])
            elapsed = perf_counter() - start
            combined_start = perf_counter()
            combined = self.client.post(self.base + "weeks/14/archive/", {
                "format": "weekly", "mode": mode, "grades": json.dumps(sorted(grades)),
            })
            self.assertEqual(combined.status_code, 200)
            from io import BytesIO
            from docx import Document
            body = BytesIO(b"".join(combined.streaming_content))
            combined_seconds = perf_counter() - combined_start
            with ZipFile(body) as doc:
                self.assertIsNone(doc.testzip())
            report = Document(body)
            self.assertEqual([p.text for p in report.paragraphs if p.text.startswith("GRADE ")],
                             [f"GRADE {g}" for g in sorted(grades)])
            self.assertIs(report._element.body[-2], report.tables[-1]._tbl)
            peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
            mib = peak / (1024**2 if sys.platform == "darwin" else 1024)
            for job_id in jobs:
                job = Export.objects.get(pk=job_id)
                self.assertTrue(job.result, job.error)
                with ZipFile(job.result.path) as doc:
                    self.assertIsNone(doc.testzip())
                    self.assertIn("word/document.xml", doc.namelist())
            print(f"grades={count} mode={mode} seconds={elapsed:.2f} combined_seconds={combined_seconds:.2f} peak_MiB={mib:.1f}")
