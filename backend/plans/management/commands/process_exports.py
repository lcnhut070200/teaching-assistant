import time
from datetime import date, timedelta
from types import SimpleNamespace
from uuid import uuid4

from django.core.files.base import File
from django.core.files.storage import default_storage
from django.core.management.base import BaseCommand
from django.db import transaction, close_old_connections
from django.db.models import Q
from django.utils import timezone

from plans.export_metrics import measure_export
from plans.models import Export
from plans.calendar_rules import required_units, required_packs
from plans.report import TemplateError, render


def process_one(job_id=None):
    now = timezone.now()
    with transaction.atomic():
        jobs = (
            Export.objects.select_for_update(skip_locked=True)
            .filter(
                Q(started=None) | Q(started__lt=now - timedelta(minutes=15)),
                result="",
                error="",
            )
        )
        if job_id is not None:
            jobs = jobs.filter(pk=job_id)
        job = jobs.order_by("id").first()
        if not job:
            return False
        job.started = now
        job.save(update_fields=["started"])
    snapshot = job.snapshot
    data = snapshot["data"]

    def read(key):
        with default_storage.open(snapshot["paths"][key], "rb") as f:
            return f.read()

    try:
        with measure_export("grade", snapshot["mode"], 1):
            data["monday"] = date.fromisoformat(data["monday"])
            units = required_units(
                data["schedule"], data["lessons"], data.get("holidays", [])
            )
            sources = {u: read(f"unit-{u}") for u in units}
            for key in required_packs(data["schedule"], data["lessons"], data.get("holidays", [])):
                sources[key] = read(key)
            template = read("template") if snapshot["mode"] == "template" else None
            stream = render(SimpleNamespace(**snapshot), data, sources, template)
            job.result.save(uuid4().hex + ".docx", File(stream), save=False)
    except TemplateError as exc:
        job.error = str(exc)
    except FileNotFoundError:
        job.error = "Không tìm thấy tệp nguồn. Mở Tài liệu và tải lại tệp đã dùng."
    except Exception:
        job.error = "Xuất thất bại. Kiểm tra giáo án, lịch dạy và mẫu Word."
    Export.objects.filter(pk=job.pk, started=now).update(
        result=job.result.name, error=job.error
    )
    return True


class Command(BaseCommand):
    help = "Xử lý hàng đợi xuất Word."

    def add_arguments(self, parser):
        parser.add_argument("--once", action="store_true")

    def handle(self, **options):
        while True:
            if not options["once"]:
                close_old_connections()
            worked = process_one()
            if options["once"]:
                return
            if not worked:
                time.sleep(2)
