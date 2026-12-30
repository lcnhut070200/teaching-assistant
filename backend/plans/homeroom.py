"""Private class records. Attendance counts use calendar days in Vietnam."""

import csv
import json
from calendar import monthrange
from datetime import date, timedelta

from django.db import transaction
from django.http import HttpResponse, JsonResponse
from django.utils import timezone

from .accounts import error
from .classroom import scope
from .models import (
    AcademicYear,
    AttendanceChange,
    Homeroom,
    HomeroomAttendance,
    HomeroomStudent,
    StudentRoster,
)
from .views import private

STATES = ("present", "absent", "late", "excused")
PROFILE = {"role": 64, "seat": 64, "group": 64, "note": 1000}


def bounds(day, period):
    if period == "month":
        return day.replace(day=1), day.replace(day=monthrange(day.year, day.month)[1])
    if period != "week":
        raise ValueError("Chọn báo cáo theo tuần hoặc tháng.")
    monday = day - timedelta(days=day.weekday())
    return monday, monday + timedelta(days=6)


def clean(value, maximum):
    if not isinstance(value, str) or len(value) > maximum or "\x00" in value:
        raise ValueError(f"Kiểm tra nội dung, tối đa {maximum} ký tự.")
    try:
        value.encode()
    except UnicodeError:
        raise ValueError("Văn bản không hợp lệ.") from None
    return value.strip()


def save(roster, day, students, raw):
    try:
        rows = json.loads(raw)
    except (ValueError, RecursionError):
        rows = None
    if not isinstance(rows, list) or not 1 <= len(rows) <= 500:
        raise ValueError("Kiểm tra danh sách điểm danh.")
    profiles = {p.student_id: p for p in HomeroomStudent.objects.filter(roster=roster)}
    marks = {
        m.student_id: m
        for m in HomeroomAttendance.objects.filter(roster=roster, date=day)
    }
    new_profiles, changed_profiles, new_marks, changed_marks, changes = (
        [],
        [],
        [],
        [],
        [],
    )
    seen = set()
    for row in rows:
        code = row.get("code") if isinstance(row, dict) else None
        if not isinstance(code, str) or code not in students or code in seen:
            raise ValueError("Kiểm tra mã học sinh và các dòng trùng lặp.")
        seen.add(code)
        student = students[code]
        profile = profiles.get(student.pk) or HomeroomStudent(
            roster=roster, student=student, group=student.group
        )
        values = {k: clean(row[k], limit) for k, limit in PROFILE.items() if k in row}
        if any(getattr(profile, k) != v for k, v in values.items()):
            for k, v in values.items():
                setattr(profile, k, v)
            (changed_profiles if profile.pk else new_profiles).append(profile)

        mark = marks.get(student.pk) or HomeroomAttendance(
            roster=roster, student=student, date=day
        )
        status = row.get("status", mark.status)
        if status not in ("", *STATES):
            raise ValueError("Kiểm tra trạng thái điểm danh.")
        note = clean(row.get("attendanceNote", mark.note), 1000)
        if (status, note) != (mark.status, mark.note):
            if mark.pk:
                changes.append(
                    AttendanceChange(
                        mark=mark, previous_status=mark.status, previous_note=mark.note
                    )
                )
                changed_marks.append(mark)
            else:
                new_marks.append(mark)
            mark.status, mark.note = status, note
    HomeroomStudent.objects.bulk_create(new_profiles)
    HomeroomStudent.objects.bulk_update(changed_profiles, list(PROFILE))
    HomeroomAttendance.objects.bulk_create(new_marks)
    HomeroomAttendance.objects.bulk_update(changed_marks, ["status", "note"])
    AttendanceChange.objects.bulk_create(changes)


def populate(data, roster, students):
    profiles = {p.student_id: p for p in HomeroomStudent.objects.filter(roster=roster)}
    by_id = {}
    for student in students.values():
        profile = profiles.get(student.pk) or HomeroomStudent(group=student.group)
        by_id[student.pk] = {
            "code": student.student_code,
            "name": student.display_name,
            **{k: getattr(profile, k) for k in PROFILE},
            "status": "",
            "attendanceNote": "",
            "summary": dict.fromkeys(STATES, 0),
            "history": [],
        }
    marks = (
        HomeroomAttendance.objects.filter(
            roster=roster, student_id__in=by_id, date__range=(data["from"], data["to"])
        )
        .prefetch_related("changes")
        .order_by("-date")
    )
    for mark in marks:
        row = by_id[mark.student_id]
        if mark.status:
            row["summary"][mark.status] += 1
            data["summary"][mark.status] += 1
        if mark.date == data["date"]:
            row["status"], row["attendanceNote"] = mark.status, mark.note
        row["history"].append(
            {
                "date": mark.date,
                "status": mark.status,
                "attendanceNote": mark.note,
                "changes": [
                    {
                        "changed": change.changed,
                        "status": change.previous_status,
                        "attendanceNote": change.previous_note,
                    }
                    for change in sorted(
                        mark.changes.all(), key=lambda c: c.pk, reverse=True
                    )
                ],
            }
        )
    data["students"] = list(by_id.values())


def spreadsheet_text(value):
    return "'" + value if value.lstrip().startswith(("=", "+", "-", "@")) else value


def export(data):
    response = HttpResponse(content_type="text/csv; charset=utf-8")
    response["Content-Disposition"] = (
        f'attachment; filename="homeroom-{data["from"]}-{data["to"]}.csv"'
    )
    response.write("\ufeff")
    writer = csv.writer(response)
    writer.writerow(["student_code", "student_name", "from", "to", *STATES])
    for row in data["students"]:
        writer.writerow(
            [
                spreadsheet_text(row["code"]),
                spreadsheet_text(row["name"]),
                data["from"],
                data["to"],
                *[row["summary"][s] for s in STATES],
            ]
        )
    return response


@private
@transaction.atomic
def homeroom(request, year, start):
    action = request.POST.get("action") if request.method == "POST" else "read"
    if year and action in ("enable", "disable"):
        year = AcademicYear.objects.select_for_update().get(pk=year.pk)
    key = scope(request, year)
    raw = request.GET.get("date", request.POST.get("date", ""))
    try:
        day = date.fromisoformat(raw) if raw else timezone.localdate()
    except ValueError:
        raise ValueError("Ngày không hợp lệ.") from None
    if (raw and day.isoformat() != raw) or not 2000 <= day.year <= 2101:
        raise ValueError("Ngày không hợp lệ.")
    period = request.GET.get("period", "week")
    begin, end = bounds(day, period)
    data = {
        "date": day,
        "period": period,
        "from": begin,
        "to": end,
        "summary": dict.fromkeys(STATES, 0),
        "students": [],
        "enabled": False,
    }
    roster = StudentRoster.objects.select_for_update().filter(**key).first()
    if not roster:
        return error("Hãy nhập danh sách học sinh trước.")
    room = Homeroom.objects.filter(roster=roster).first()
    if room and room.teacher_id != request.user.pk:
        return error("Không có quyền truy cập lớp chủ nhiệm.", 403)
    if action in ("enable", "disable"):
        if action == "enable" and Homeroom.objects.filter(
            roster__year=year, roster__class_code__in=year.targets.keys(),
            teacher=request.user, enabled=True,
        ).exclude(roster=roster).exists():
            return error("Đã có lớp chủ nhiệm. Hãy đổi lớp trong Năm học.", 409)
        if not room and action == "enable":
            room = Homeroom.objects.create(roster=roster, teacher=request.user)
        elif room and room.enabled != (action == "enable"):
            room.enabled = action == "enable"
            room.save(update_fields=["enabled"])
    elif action not in ("save", "read"):
        raise ValueError("Thao tác không hợp lệ.")
    exporting = request.GET.get("format") == "csv"
    if not room or not room.enabled:
        if action == "save" or exporting:
            return error("Hãy bật lớp chủ nhiệm trước.", 409)
        return JsonResponse(data)
    data["enabled"] = True
    students = {s.student_code: s for s in roster.students.filter(active=True)}
    if action == "save":
        if not raw or request.POST.get("date", raw) != raw:
            raise ValueError("Kiểm tra ngày điểm danh.")
        save(roster, day, students, request.POST.get("rows", ""))
    populate(data, roster, students)
    return export(data) if exporting else JsonResponse(data)
