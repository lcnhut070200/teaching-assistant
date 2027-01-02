"""Teacher-owned classroom journal. Practice awards derive from submissions, never increments."""

import json
import re
import secrets
from datetime import date
from decimal import Decimal
from fractions import Fraction
from itertools import groupby

from django.db import transaction
from django.http import HttpResponse, JsonResponse
from django.utils import timezone
from openpyxl import Workbook
from openpyxl.cell import Cell
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE

from .accounts import error
from .classroom import scope, selected
from .homeroom import save as save_attendance
from .models import AssessmentAttempt, Homeroom, OralEntry, PracticeAttempt, StudentRoster
from .views import private


def best_result(attempts):
    return max((Fraction(a.score, a.max_score) for a in attempts if a.max_score), default=None)


def reward(best):
    if best is None:
        return 0
    return 2 if best >= Fraction(4, 5) else int(best >= Fraction(1, 2))


def score_text(value):
    return round(float(value * 10), 2) if value is not None else None


def enrich(roster, students):
    attempts = (
        PracticeAttempt.objects.filter(
            practice__roster=roster,
            practice__status__in=["published", "closed"],
            student_id__in=students,
            submitted__isnull=False,
            max_score__gt=0,
        )
        .select_related("practice")
        .only("student_id", "score", "max_score", "practice__title", "practice__bonus_enabled")
        .order_by("-practice_id", "student_id")
    )
    for (item_id, sid), group in groupby(attempts, lambda a: (a.practice_id, a.student_id)):
        rows = list(group)
        item = rows[0].practice
        best = best_result(rows)
        points = reward(best) if item.bonus_enabled else None
        students[sid]["bonus"] += points or 0
        students[sid]["practice"].append(
            dict(
                id=item_id,
                title=item.title,
                best=score_text(best),
                points=points,
                attempts=len(rows),
            )
        )
    exams = (
        AssessmentAttempt.objects.filter(
            assessment__roster=roster,
            assessment__status__in=["published", "closed"],
            student_id__in=students,
            submitted__isnull=False,
        )
        .select_related("assessment")
        .only("student_id", "score", "max_score", "status", "assessment__title")
        .order_by("-submitted", "-pk")
    )
    seen = set()
    for a in exams:
        pair = (a.student_id, a.assessment_id)
        if pair not in seen:
            seen.add(pair)
            students[a.student_id]["exams"].append(
                dict(
                    id=a.assessment_id,
                    title=a.assessment.title,
                    maximum=a.max_score,
                    score=a.score if a.status == "submitted" else None,
                )
            )


def workbook(data):
    book = Workbook()
    summary = book.active
    summary.title = "Tổng hợp"
    oral = book.create_sheet("Trả bài")
    practice = book.create_sheet("Ôn tập")
    exams = book.create_sheet("Đề thi")
    attendance = book.create_sheet("Điểm danh")

    def append(sheet, values):
        # Build literal cells before append. Looking up max_row on each write scans the entire sheet.
        row = []
        for value in values:
            if isinstance(value, str):
                cell = Cell(sheet, value=ILLEGAL_CHARACTERS_RE.sub("", value))
                cell.data_type = "s"
                row.append(cell)
            else:
                row.append(value)
        sheet.append(row)

    for sheet, fields in (
        (attendance, ["Ngày", "Trạng thái"]),
        (summary, ["Thuộc bài", "Chưa thuộc", "Điểm cộng"]),
        (oral, ["Ngày", "Vòng", "Kết quả", "Điểm /10", "Ghi chú"]),
        (practice, ["Bài ôn", "Số lượt", "Tốt nhất /10", "Điểm cộng"]),
        (exams, ["Bài thi", "Điểm gần nhất", "Tối đa"]),
    ):
        append(sheet, ["Lớp", "Mã học sinh", "Họ và tên", *fields])
    labels = dict(OralEntry._meta.get_field("result").choices)
    for pupil in data["students"]:
        base = [data["classCode"], pupil["code"], pupil["name"]]
        append(
            attendance,
            [
                *base,
                data["day"],
                {"present": "Có mặt", "absent": "Vắng", "late": "Muộn", "excused": "Có phép"}.get(
                    pupil["attendance"], "Chưa ghi"
                ),
            ],
        )
        append(summary, [*base, pupil["ready"], pupil["unready"], pupil["bonus"]])
        for entry in pupil["history"]:
            append(
                oral,
                [
                    *base,
                    entry["day"],
                    entry["round"],
                    labels[entry["result"]],
                    entry["score"],
                    entry["note"],
                ],
            )
        for item in pupil["practice"]:
            append(practice, [*base, item["title"], item["attempts"], item["best"], item["points"]])
        for exam in pupil["exams"]:
            append(
                exams,
                [
                    *base,
                    exam["title"],
                    exam["score"] if exam["score"] is not None else "Chờ chấm",
                    exam["maximum"],
                ],
            )
    for sheet in book:
        sheet.freeze_panes = "D2"
        sheet.auto_filter.ref = sheet.dimensions
        for col in sheet.columns:
            sheet.column_dimensions[col[0].column_letter].width = min(
                55, max(len(str(c.value)) for c in col) + 6
            )
    response = HttpResponse(
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    response["Content-Disposition"] = 'attachment; filename="so-theo-doi.xlsx"'
    book.save(response)
    return response


def record(request, entries):
    entry = selected(entries, request)
    if not entry or str(entry.revision) != request.POST.get("revision"):
        return error("Lượt gọi đã thay đổi. Hãy tải lại sổ.", 409)
    result = request.POST.get("result")
    note = request.POST.get("note", "").strip()
    raw = request.POST.get("score", "").strip().replace(",", ".")
    if result not in ("ready", "unready", "skip", "absent"):
        raise ValueError("Chọn kết quả trả bài.")
    if raw and (
        result in ("absent", "skip") or not re.fullmatch(r"(?:[0-9](?:[.][0-9])?|10(?:[.]0)?)", raw)
    ):
        raise ValueError("Nhập điểm từ 0 đến 10, tối đa một chữ số thập phân.")
    if len(note) > 250 or ILLEGAL_CHARACTERS_RE.search(note):
        raise ValueError("Ghi chú tối đa 250 ký tự.")
    entry.result, entry.note = result, note
    entry.score = Decimal(raw) if raw else None
    entry.revision += 1
    entry.save()


@private
@transaction.atomic
def notebook(request, year, start):
    key = scope(request, year)
    raw = request.GET.get("date", "")
    try:
        day = date.fromisoformat(raw) if raw else timezone.localdate()
    except ValueError:
        raise ValueError("Kiểm tra ngày trả bài.") from None
    if not date(start, 8, 1) <= day <= date(start + 1, 7, 31):
        raise ValueError(f"Chọn ngày trong năm học từ 01/08/{start} đến 31/07/{start + 1}.")
    if raw and raw != day.isoformat():
        raise ValueError("Kiểm tra ngày trả bài.")
    write = request.method == "POST"
    rosters = StudentRoster.objects.select_for_update() if write else StudentRoster.objects
    roster = rosters.filter(**key).first()
    if not roster:
        return error("Hãy thêm học sinh trong lớp trước khi mở sổ.", 404)
    if Homeroom.objects.filter(roster=roster).exclude(teacher=request.user).exists():
        return error("Không có quyền truy cập điểm danh lớp này.", 403)
    pupils = list(roster.students.filter(active=True))
    students = {
        s.pk: dict(
            id=s.pk,
            code=s.student_code,
            name=s.display_name,
            history=[],
            ready=0,
            unready=0,
            practice=[],
            exams=[],
            bonus=0,
        )
        for s in pupils
    }
    entries = OralEntry.objects.filter(student_id__in=students)
    today = entries.filter(day=day)
    marks = dict(roster.homeroom_attendance.filter(date=day).values_list("student_id", "status"))
    for sid, pupil in students.items():
        pupil["attendance"] = marks.get(sid, "")
    absent = {sid for sid, status in marks.items() if status in ("absent", "excused")}
    absent.update(today.filter(result="absent").values_list("student_id", flat=True))
    current = today.order_by("-round_no").values_list("round_no", flat=True).first() or 1
    called = set(today.filter(round_no=current).values_list("student_id", flat=True))
    available = students.keys() - absent - called
    if write:
        action = request.POST.get("action")
        if request.POST.get("roster") != str(roster.pk):
            return error("Danh sách lớp đã thay đổi. Hãy tải lại sổ.", 409)
        if action == "attendance":
            try:
                change = json.loads(request.POST.get("changes", ""))
            except (ValueError, RecursionError):
                change = None
            if not isinstance(change, dict) or not change:
                raise ValueError("Chọn học sinh cần điểm danh.")
            pending_students = set(today.filter(result="pending").values_list("student_id", flat=True))
            rows = []
            for sid, pair in change.items():
                target = (
                    students.get(int(sid)) if sid.isascii() and sid.isdigit() and len(sid) < 19 else None
                )
                if not target or not isinstance(pair, list) or len(pair) != 2:
                    raise ValueError("Kiểm tra danh sách điểm danh.")
                if pair[1] in ("absent", "excused") and target["id"] in pending_students:
                    raise ValueError(
                        "Hãy ghi kết quả hoặc bỏ qua lượt đang gọi trước khi điểm danh vắng."
                    )
                if target["attendance"] != pair[0]:
                    return error("Điểm danh đã thay đổi. Hãy tải lại sổ.", 409)
                rows.append({"code": target["code"], "status": pair[1]})
            # Do not accept profile or private attendance notes from the quick controls.
            save_attendance(roster, day, {p.student_code: p for p in pupils}, json.dumps(rows))
        elif action == "record":
            conflict = record(request, today)
            if conflict:
                return conflict
        elif action in ("draw", "next"):
            if str(current) != request.POST.get("round") or today.filter(result="pending").exists():
                return error("Vòng gọi đã thay đổi. Hãy tải lại và ghi kết quả đang chờ.", 409)
            if action == "next":
                if available or not called:
                    raise ValueError("Hãy hoàn thành vòng hiện tại.")
                current += 1
                available = students.keys() - absent
            if not available:
                raise ValueError("Không còn học sinh đủ điều kiện trong vòng này.")
            chosen = request.POST.get("student", "")
            sid = (
                next((pk for pk in available if str(pk) == chosen), None)
                if chosen
                else secrets.choice(tuple(available))
            )
            if not sid:
                raise ValueError("Học sinh này không còn trong danh sách gọi.")
            OralEntry.objects.create(student_id=sid, day=day, round_no=current)
        else:
            raise ValueError("Kiểm tra thao tác trong sổ.")
        return JsonResponse({"saved": True})
    pending = None
    for entry in entries.order_by("-day", "-pk"):
        row = dict(
            id=entry.pk,
            day=entry.day,
            round=entry.round_no,
            result=entry.result,
            note=entry.note,
            score=float(entry.score) if entry.score is not None else None,
            revision=entry.revision,
            student=entry.student_id,
        )
        student = students[entry.student_id]
        if entry.result == "pending":
            if entry.day == day:
                pending = row
            continue
        student["history"].append(row)
        if entry.result in ("ready", "unready"):
            student[entry.result] += 1
    enrich(roster, students)
    data = dict(
        roster=roster.pk,
        classCode=roster.class_code,
        students=list(students.values()),
        day=day,
        pending=pending,
        round=current,
        available=sorted(available),
        eligible=len(students.keys() - absent),
    )
    return workbook(data) if request.GET.get("xlsx") == "1" else JsonResponse(data)
