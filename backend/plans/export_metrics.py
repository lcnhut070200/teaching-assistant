"""Structured events for Cloud Run. Never include file paths or classroom data."""
import json
import logging
import time
from contextlib import contextmanager

from django.conf import settings

from .report import TemplateError


@contextmanager
def measure_export(scope, mode, grade_count):
    started = time.monotonic()
    outcome = "error"
    try:
        yield
        outcome = "ok"
    except (TemplateError, FileNotFoundError):
        outcome = "input_error"
        raise
    except Exception:
        if settings.DEBUG and not settings.EXPORT_METRICS and not settings.CLOUD_RUN_APP:
            logging.exception("Word export failed")
        raise
    finally:
        if settings.CLOUD_RUN_APP or getattr(settings, "EXPORT_METRICS", False):
            duration = round((time.monotonic() - started) * 1000)
            print(json.dumps({
                "event": "word_export",
                "scope": scope,
                "mode": mode if mode in ("template", "default") else "unknown",
                "grade_count": grade_count,
                "duration_ms": duration,
                "outcome": outcome,
                "severity": "ERROR" if outcome == "error" else "INFO",
            }), flush=True)
