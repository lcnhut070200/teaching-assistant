"""Per-assignment bonus snapshots and teacher-owned reusable scales."""

import json
import re
from fractions import Fraction
from itertools import groupby

from django.contrib.auth import get_user_model
from django.db import transaction
from django.http import JsonResponse
from django.utils.crypto import salted_hmac

from .accounts import error
from .classroom import selected
from .models import BonusPreset
from .views import private

DEFAULT_RULES = [[5, 1], [8, 2]]


def best_result(attempts):
    return max(
        (Fraction(a.score, a.max_score) for a in attempts if a.max_score), default=None
    )


def reward(best, rules):
    if best is not None:
        for threshold, amount in reversed(rules or DEFAULT_RULES):
            if best * 10 >= Fraction(str(threshold)):
                return amount
    return 0


def parse_rules(raw):
    try:
        rows = json.loads(raw)
    except (ValueError, RecursionError):
        rows = None
    if not isinstance(rows, list) or not 1 <= len(rows) <= 100:
        raise ValueError("Nhập từ 1 đến 100 mức điểm cộng.")
    rules = []
    for index, row in enumerate(rows, 1):
        if (
            not isinstance(row, list)
            or len(row) != 2
            or any(
                type(n) not in (int, float, str)
                or not re.fullmatch(r"[0-9]{1,4}([.,][0-9]{1,2})?", str(n))
                for n in row
            )
        ):
            raise ValueError(
                f"Mức {index} cần hai số hợp lệ, tối đa hai chữ số thập phân."
            )
        score, amount = (float(str(n).replace(",", ".")) for n in row)
        if score > 10 or amount <= 0:
            raise ValueError(
                f"Mức {index} cần điểm từ 0 đến 10 và điểm cộng lớn hơn 0."
            )
        if rules and (score <= rules[-1][0] or amount <= rules[-1][1]):
            raise ValueError(f"Mức {index} cần cả hai giá trị lớn hơn mức trước.")
        rules.append([score, amount])
    return rules


def snapshot(item):
    return [item.bonus_enabled, item.bonus_rules or DEFAULT_RULES]


def revision(item):
    return salted_hmac("practice.rules", str((item.pk, snapshot(item)))).hexdigest()


def change(request, item):
    """Called inside the same roster lock used by student submissions."""
    form = request.POST
    if form.get("bonus") not in ("0", "1"):
        raise ValueError("Kiểm tra cài đặt điểm cộng.")
    if form.get("revision", revision(item)) != revision(item):
        return error(
            "Thang điểm đã thay đổi. Hãy tải lại trang trước khi chỉnh tiếp.", 409
        )
    enabled = form["bonus"] == "1"
    rules = (
        parse_rules(form["bonusRules"])
        if enabled and "bonusRules" in form
        else item.bonus_rules
    )
    if snapshot(item) == [enabled, rules or DEFAULT_RULES]:
        return None
    attempts = (
        item.attempts.filter(
            submitted__isnull=False,
            max_score__gt=0,
            student__active=True,
            student__roster_id=item.roster_id,
        )
        .select_related("student")
        .order_by("student_id", "pk")
    )
    changes = []
    for sid, group in groupby(attempts, lambda a: a.student_id):
        rows = list(group)
        best = best_result(rows)
        student = rows[0].student
        changes.append(
            dict(
                id=sid,
                code=student.student_code,
                name=student.display_name,
                before=reward(best, item.bonus_rules) if item.bonus_enabled else 0,
                after=reward(best, rules) if enabled else 0,
            )
        )
    if changes:
        token = salted_hmac(
            "practice.impact", str((revision(item), enabled, rules, changes))
        ).hexdigest()
        if form.get("confirmation") != token:
            return JsonResponse({"impact": changes, "confirmation": token})
    item.bonus_enabled = enabled
    item.bonus_rules = rules
    item.save(update_fields=["bonus_enabled", "bonus_rules"])
    return None


@private
@transaction.atomic
def presets(request, year, start):
    items = BonusPreset.objects.filter(teacher=request.user).order_by("name")
    if request.method == "POST":
        get_user_model().objects.select_for_update().get(pk=request.user.pk)
        action = request.POST.get("action")
        if action == "save":
            name = " ".join(request.POST.get("name", "").split())
            if not name or len(name) > 60 or "\x00" in name:
                raise ValueError("Đặt tên thang điểm từ 1 đến 60 ký tự.")
            if any(
                n.casefold() == name.casefold()
                for n in items.values_list("name", flat=True)
            ):
                raise ValueError("Tên này đã có. Hãy đặt tên khác cho thang điểm.")
            BonusPreset.objects.create(
                teacher=request.user,
                name=name,
                rules=parse_rules(request.POST.get("bonusRules", "")),
            )
        elif action == "delete":
            item = selected(items, request)
            if not item:
                return error("Không tìm thấy thang điểm. Hãy tải lại trang.", 404)
            item.delete()
        else:
            raise ValueError("Chọn lưu hoặc xóa thang điểm.")
    return JsonResponse({"presets": list(items.values("id", "name", "rules"))})
