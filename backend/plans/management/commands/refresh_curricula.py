"""Backfill complete PPCT weeks without changing uploaded files or existing rows."""

from django.core.management.base import BaseCommand

from plans.word_materials import MATERIAL_MAX_BYTES
from plans.models import Material
from plans.report import identify


def read_weeks(material):
    with material.source.open("rb") as stream:
        contents = stream.read(MATERIAL_MAX_BYTES + 1)
    if len(contents) > MATERIAL_MAX_BYTES:
        raise ValueError("PPCT vượt dung lượng cho phép.")
    return identify("ppct", contents, material.grade)[1]


def complete(weeks, grade):
    # Do not guess or insert reserve slots. The teacher chooses those later.
    count, size = (34, 2) if grade <= 2 else (35, 4)
    if set(weeks) != {str(n) for n in range(1, count + 1)}:
        return False
    for week, rows in weeks.items():
        start = (int(week) - 1) * size + 1
        if [row[0] for row in rows] != list(range(start, start + size)):
            return False
    return True


class Command(BaseCommand):
    help = "Kiểm tra các tuần PPCT còn thiếu. Chỉ ghi vào cơ sở dữ liệu khi có --apply."

    def add_arguments(self, parser):
        parser.add_argument(
            "--apply", action="store_true", help="Bổ sung các tuần mới."
        )

    def handle(self, **options):
        apply = options["apply"]
        added = unchanged = skipped = 0
        materials = Material.objects.filter(key="ppct").order_by("pk")
        for material in materials.iterator(chunk_size=50):
            prefix = f"PPCT #{material.pk}, khối {material.grade}"
            try:
                weeks = read_weeks(material)
            except Exception as exc:
                # Unsupported PDFs and missing files should not block other grades.
                self.stderr.write(
                    f"{prefix}: bỏ qua, không đọc được ({type(exc).__name__})."
                )
                skipped += 1
                continue
            old = material.curriculum
            if (
                not complete(weeks, material.grade)
                or not isinstance(old, dict)
                or any(
                    week not in weeks or rows != weeks[week]
                    for week, rows in old.items()
                )
            ):
                self.stderr.write(
                    f"{prefix}: bỏ qua, thiếu tiết hoặc khác dữ liệu đã lưu."
                )
                skipped += 1
                continue
            if weeks == old:
                unchanged += 1
                continue
            # Compare and swap after parsing. Uploads use unique filenames.
            if apply and not Material.objects.filter(
                pk=material.pk,
                key="ppct",
                grade=material.grade,
                source=material.source.name,
                curriculum=old,
            ).update(curriculum=weeks):
                self.stderr.write(f"{prefix}: bỏ qua, tệp hoặc dữ liệu vừa thay đổi.")
                skipped += 1
                continue
            added += 1
            self.stdout.write(f"{prefix}: {len(old)} → {len(weeks)} tuần.")
        action = "Đã cập nhật" if apply else "Chạy thử, chưa ghi. Có thể cập nhật"
        self.stdout.write(
            f"{action} {added} tệp, giữ nguyên {unchanged}, bỏ qua {skipped}."
        )
