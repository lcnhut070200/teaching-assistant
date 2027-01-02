from contextlib import redirect_stdout
from io import StringIO
import json
from unittest.mock import patch

from django.test import SimpleTestCase, override_settings

from .export_metrics import measure_export
from .report import TemplateError
from .views import weekly_download


@override_settings(EXPORT_METRICS=True)
class ExportMetricsTest(SimpleTestCase):
    @patch("plans.export_metrics.time.monotonic", side_effect=[4.0, 5.5])
    def test_combined(self, clock):
        output = StringIO()
        with redirect_stdout(output), patch("plans.views.combined_report", return_value=StringIO()):
            response = weekly_download([{"mode": "template"}] * 5, 2026, 14)
            response.close()
        self.assertEqual(json.loads(output.getvalue()), {
            "event": "word_export", "mode": "template", "scope": "weekly",
            "grade_count": 5, "duration_ms": 1500, "outcome": "ok", "severity": "INFO",
        })

    def test_errors_keep_original_exception_and_no_details(self):
        for cls in (FileNotFoundError, TemplateError, RuntimeError):
            output = StringIO()
            with redirect_stdout(output), self.assertRaises(cls):
                with measure_export("grade", "private path", 1):
                    raise cls("private document")
            self.assertNotIn("private", output.getvalue())
            event = json.loads(output.getvalue())
            self.assertEqual(event["outcome"], "error" if cls is RuntimeError else "input_error")

    @override_settings(EXPORT_METRICS=False, CLOUD_RUN_APP=False)
    def test_local_opt_in(self):
        output = StringIO()
        with redirect_stdout(output), measure_export("grade", "default", 1):
            pass
        self.assertFalse(output.getvalue())
