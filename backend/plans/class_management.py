"""Single-class mutations from the directory, serialized with timetable edits."""

import re
from json import dumps
from secrets import token_urlsafe

from django.db import transaction
from django.http import JsonResponse
from django.views.decorators.http import require_POST

from .accounts import error
from .models import AcademicYear, Homeroom, StudentRoster
from .timetable import timetable
from .views import private


def replace_code(plan, old, new):
    """Keep lesson order, periods and holiday marks when correcting a name."""
    plan.targets = {
        (new if code == old else code): total for code, total in plan.targets.items()
    }
    for slot in plan.schedule:
        if slot[3] == old:
            slot[3] = new


def rename(year, roster, old, new):
    drafts = list(year.weeklydraft_set.select_for_update())
    if any(new in draft.targets for draft in drafts):
        raise ValueError("Tên lớp này đã có trong báo giảng đã lưu. Hãy chọn tên khác.")
    if old[0] != new[0] and (year.targets[old] or any(old in d.targets for d in drafts)):
        raise ValueError("Lớp đã có lịch dạy. Hãy giữ nguyên khối khi đổi tên.")
    replace_code(year, old, new)
    for draft in drafts:
        if old not in draft.targets:
            continue
        replace_code(draft, old, new)
        for slot in draft.holidays:
            if slot[3] == old:
                slot[3] = new
        draft.save(update_fields=["targets", "schedule", "holidays"])
    if roster:
        roster.class_code = new
        roster.save(update_fields=["class_code", "updated"])


@private
@require_POST
@transaction.atomic
def manage_class(request, year, start):
    if not year:
        raise ValueError("Chọn năm học trước khi tạo lớp.")
    year = AcademicYear.objects.select_for_update().get(pk=year.pk)
    data = request.POST
    action = data.get("action")
    old, code = data.get("original", ""), data.get("name", "").strip()
    if action not in ("create", "edit", "remove"):
        raise ValueError("Thao tác không hợp lệ.")
    if action != "create" and old not in year.targets:
        return error("Lớp đã thay đổi. Hãy tải lại danh sách.", 409)
    if action == "create" and old:
        raise ValueError("Kiểm tra tên lớp mới.")

    rooms = Homeroom.objects.filter(
        teacher=request.user, roster__year=year, enabled=True
    )
    rosters = StudentRoster.objects.select_for_update().filter(year=year)
    if action == "remove":
        if data.get("confirmed") != old:
            raise ValueError("Xác nhận tên lớp cần xóa.")
        # Removing a class hides its links through the normal class scope check.
        # Keep its roster, previous submissions and weekly drafts for recovery.
        del year.targets[old]
        year.schedule = [row for row in year.schedule if row[3] != old]
        rooms.filter(roster__class_code=old).update(enabled=False)
    else:
        if not re.fullmatch(r"[1-5][\w.-]{1,15}", code):
            raise ValueError("Nhập tên lớp bắt đầu bằng khối 1–5, ví dụ 4C1.")
        if any(c != old and c.casefold() == code.casefold() for c in year.targets):
            return error("Tên lớp đã có trong danh sách.", 409)
        role = data.get("role")
        if role not in ("homeroom", "subject"):
            raise ValueError("Chọn loại lớp.")
        if role == "homeroom" and rooms.exclude(roster__class_code=old).exists():
            return error("Bạn đã chủ nhiệm một lớp trong năm học này.", 409)

        roster = rosters.filter(class_code=old).first() if old else None
        if code != old:
            archived = rosters.exclude(class_code=old).filter(class_code__iexact=code).first()
            if archived:
                if old or archived.class_code != code:
                    return error("Tên lớp này đã có dữ liệu lưu trữ. Hãy chọn tên khác.", 409)
                if data.get("restore") != code:
                    return error(
                        f"Lớp {code} đã được xóa khỏi danh sách. Khôi phục lớp sẽ mở lại "
                        "danh sách học sinh, bài đã giao và liên kết cũ.",
                        409, field="restore",
                    )
                roster = archived
            if old:
                rename(year, roster, old, code)
            else:
                if len(year.targets) >= 60:
                    raise ValueError("Mỗi năm học có tối đa 60 lớp.")
                year.targets[code] = 0
        if not roster:
            roster = StudentRoster.objects.create(
                year=year, class_code=code, join_code=token_urlsafe(24)
            )
        if role == "homeroom":
            room, _ = Homeroom.objects.get_or_create(
                roster=roster, defaults={"teacher": request.user}
            )
            if room.teacher_id != request.user.pk:
                raise ValueError("Không có quyền truy cập lớp chủ nhiệm.")
            if not room.enabled:
                room.enabled = True
                room.save(update_fields=["enabled"])
        else:
            rooms.filter(roster=roster).update(enabled=False)

    if year.targets:
        timetable({"schedule": dumps(year.schedule)}, year.targets, allow_unscheduled=True)
    year.save(update_fields=["targets", "schedule"])
    return JsonResponse({"classCode": old if action == "remove" else code})
