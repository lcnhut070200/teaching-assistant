"""Build one weekly plan from the saved teaching materials for all grades."""
from datetime import date
from types import SimpleNamespace

from django.core.files.storage import default_storage

from .calendar_rules import required_units, required_packs
from .report import render_week


def combined_report(snapshots):
    first = snapshots[0]
    reports = []

    def read(path):
        with default_storage.open(path, "rb") as source:
            return source.read()

    template = read(first["paths"]["template"]) if first["mode"] == "template" else None
    for snapshot in sorted(snapshots, key=lambda item: item["grade"]):
        if snapshot["mode"] != first["mode"]:
            raise ValueError("Hãy dùng cùng một kiểu mẫu Word cho mọi khối.")
        if ("activities" in snapshot["data"]) != ("activities" in first["data"]):
            raise ValueError("Hãy xuất các khối cùng tùy chọn phụ lục hoạt động.")
        draft = dict(snapshot["data"])
        draft["monday"] = date.fromisoformat(draft["monday"])
        units = required_units(draft["schedule"], draft["lessons"], draft.get("holidays", []))
        sources = {u: read(snapshot["paths"][f"unit-{u}"]) for u in units}
        for key in required_packs(draft["schedule"], draft["lessons"], draft.get("holidays", [])):
            sources[key] = read(snapshot["paths"][key])
        reports.append((snapshot["grade"], draft, sources))
    return render_week(SimpleNamespace(**first), reports, template)
