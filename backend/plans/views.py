import re
from datetime import date, timedelta
from functools import wraps
from json import dumps, loads
from shutil import copyfileobj
from tempfile import SpooledTemporaryFile
from uuid import uuid4
from secrets import token_urlsafe
from zipfile import ZipFile

from django.conf import settings as django_settings
from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Count, Max, Q
from django.http import FileResponse, JsonResponse
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods

from .accounts import error
from . import school_calendar as calendar
from .calendar_rules import (
    END_OF_YEAR,
    required_units,
    required_packs,
    validate_holidays,
    validate_reserves,
    week_lessons,
)
from .class_archives import archive_class, archive_list
from .curriculum import CurriculumGradeError
from .word_materials import MATERIAL_MAX_BYTES
from .models import AcademicYear, Export, Homeroom, Material, StudentRoster, Submission, WeeklyDraft
from .report import identify
from .review_materials import ReviewError, review_sequence_conflict, pack_name, starter_matches
from .combined_report import combined_report
from .export_metrics import measure_export
from .timetable import timetable


def private(view):
    @never_cache
    @require_http_methods(["GET", "POST"])
    @wraps(view)
    def wrapped(request, start, **kwargs):
        if not request.user.is_authenticated:
            return error("Vui lòng đăng nhập lại.", 401)
        if not 2000 <= start <= 2100 or not 1 <= kwargs.get("week", 1) <= 52:
            return error("Kiểm tra năm học và tuần.")
        year = AcademicYear.objects.filter(teacher=request.user, start=start).first()
        if year and year.archived and view.__name__ not in ("settings", "year_calendar"):
            return error("Năm học đã lưu trữ. Hãy khôi phục trong Năm học → Quản lý.", 409)
        if "week" in kwargs:
            week = kwargs["week"]
            if not year or not (year.targets or year.first_monday or year.schedule):
                return error("Chưa thiết lập năm học. Hãy chọn ngày bắt đầu tuần 1 và tạo lớp.", 404, field="year")
            if not year.schedule and not extra_week(year, week) and not year.weeklydraft_set.filter(
                week=week, archived_empty=False
            ).exists():
                return error(
                    f"Tuần {week} chưa có lịch riêng và năm học chưa có lịch dạy chung. "
                    "Hãy xếp và lưu các tiết dạy trong Thời khóa biểu.",
                    404, field="schedule",
                )
        try:
            return view(request, year, start=start, **kwargs)
        except ValueError as exc:
            return error(str(exc))

    return wrapped


def report_labels(year, *, use_profile=True):
    profile = getattr(year.teacher, "schoolprofile", None) if use_profile else None
    return {
        **({"locality": profile.locality} if profile and profile.locality else {}),
        "school": (profile and profile.school) or django_settings.SCHOOL_NAME or year.school,
        "name": year.teacher.get_full_name().strip() or year.name or year.teacher.get_username(),
    }


@private
@transaction.atomic
def year_calendar(request, year, start):
    if request.method != "POST":
        return error("Chọn thao tác.", 405)
    action = request.POST.get("action")
    if action not in ("preview", "save", "archive", "restore"):
        raise ValueError("Chọn thao tác.")
    if action != "preview":
        # Serialize even the first save, before a year row exists.
        get_user_model().objects.select_for_update().get(pk=request.user.pk)
        year = AcademicYear.objects.select_for_update().filter(teacher=request.user, start=start).first()
        if request.POST.get("revision") != str(year.calendar_revision if year else 0):
            return error("Lịch đã thay đổi. Hãy tải lại trang.", 409)
    if action in ("archive", "restore"):
        if not year or not (year.first_monday or year.targets or year.schedule or year.archived or year.studentroster_set.exists()):
            raise ValueError("Năm học chưa thiết lập.")
        if year.archived == (action == "archive"):
            return error("Trạng thái năm học đã thay đổi. Hãy tải lại trang.", 409)
        year.archived = action == "archive"
        year.calendar_revision += 1
        year.save(update_fields=["archived", "calendar_revision"])
        return JsonResponse({"ok": True})
    if year and year.archived:
        raise ValueError("Hãy khôi phục năm học trước khi sửa.")
    plan = calendar.build(start, read_json(request.POST.get("plan", ""), "Kiểm tra lịch năm học."), year)
    if action == "save":
        if request.POST.get("preview") and read_json(request.POST["preview"], "Xem lại lịch.") != plan:
            return error("Báo giảng đã thay đổi. Hãy xem lại lịch trước khi lưu.", 409)
        if not year:
            year = AcademicYear(teacher=request.user, start=start, schedule=[])
        calendar.apply(year, plan)
        from .teacher_schedule import validate_calendar
        validate_calendar(year)
    return JsonResponse(plan)


@private
@transaction.atomic
def settings(request, year, start):
    if request.method == "POST":
        # Preserve legacy report labels without requiring them on new years.
        fields = {key: request.POST[key].strip() for key in ("school", "name")
                  if request.POST.get(key, "").strip()}
        if any(len(v) > 150 or (v and not v.isprintable()) for v in fields.values()):
            return error("Kiểm tra thông tin trường và giáo viên.")
        if "reserves" in request.POST:
            fields["reserves"] = validate_reserves(
                read_json(request.POST["reserves"], "Kiểm tra tiết dự phòng.")
            )
        class_mode = request.POST.get("mode") == "classes"
        current = AcademicYear.objects.select_for_update().filter(teacher=request.user, start=start).first()
        if current and current.archived:
            return error("Hãy khôi phục năm học trước khi sửa.", 409)
        if class_mode:
            # Only names are edited here. Keep any existing timetable for retained classes.
            names = read_json(request.POST.get("targets", ""), "Kiểm tra danh sách lớp.")
            if not isinstance(names, dict):
                return error("Kiểm tra danh sách lớp.")
            if request.POST.get("newYear") == "1" and current and (current.targets or current.first_monday):
                return error("Năm học đã được thiết lập. Hãy tải lại để xem danh sách lớp.", 409)
            prior = current.targets if current else {}
            added = names.keys() - prior.keys()
            removed = prior.keys() - names.keys()
            if "removedClasses" in request.POST:
                confirmed = read_json(request.POST["removedClasses"], "Kiểm tra các lớp cần lưu trữ.")
                if not isinstance(confirmed, list) or not all(isinstance(c, str) for c in confirmed):
                    return error("Kiểm tra các lớp cần lưu trữ.")
                if set(confirmed) != removed:
                    return error("Danh sách lớp đã thay đổi. Hãy tải lại trước khi lưu.", 409)
            elif removed and added:
                # Older bulk editors represented a rename as a deletion and an addition.
                return error("Để đổi tên, chọn biểu tượng bút chì trên thẻ lớp.", 409)
            targets = {code: prior.get(code, 0) for code in names}
            rows = [r for r in (current.schedule if current else []) if r[3] in names]
            if targets:
                timetable({"schedule": dumps(rows)}, targets, allow_unscheduled=True)
            fields.pop("reserves", None)
            homeroom_class = request.POST.get("homeroomClass", "").strip()
            if homeroom_class and homeroom_class not in targets:
                return error("Chọn lớp chủ nhiệm trong danh sách lớp.")
        else:
            rows, targets = timetable(request.POST, allow_unscheduled=True)
            if not rows and not (
                request.POST.get("clearSchedule") == "1" and current
                and current.schedule and targets.keys() == current.targets.keys()
            ):
                return error("Xếp lịch cho ít nhất một lớp trước khi lưu thời khóa biểu.")
        if "firstMonday" in request.POST:
            raw_first = request.POST["firstMonday"]
            first = parse_start_date(raw_first, start) if raw_first else None
            if first and first.isoformat() != raw_first:
                return error("Nhập ngày đầu năm học theo định dạng YYYY-MM-DD.")
            if current and current.calendar and current.first_monday != first:
                return error("Hãy thay đổi ngày trong Thiết lập năm học.", 409)
            fields["first_monday"] = first
        if current:
            added = {c.casefold() for c in targets.keys() - current.targets.keys()}
            if added:
                for code, previous in StudentRoster.objects.filter(year=current).values_list(
                    "class_code", "archived_code"
                ):
                    if (code or previous).casefold() in added:
                        return error(
                            f"Lớp {code or previous} đã có dữ liệu. Vào Lớp học để chọn "
                            "Khôi phục lớp hoặc Tạo lớp mới.", 409,
                        )
            for code in current.targets.keys() - targets.keys():
                # Legacy timetable-only clients can change quotas without ever
                # creating a roster. Preserve their historical weekly reports.
                if class_mode or StudentRoster.objects.filter(year=current, class_code=code).exists():
                    archive_class(current, code)
        year, _ = AcademicYear.objects.update_or_create(
            teacher=request.user,
            start=start,
            defaults=dict(**fields, schedule=rows, targets=targets),
        )
        # update_or_create holds the year lock until the homeroom choice is saved.
        rooms = Homeroom.objects.filter(roster__year=year, teacher=request.user, enabled=True)
        if class_mode and "homeroomClass" in request.POST:
            rooms.exclude(roster__class_code=homeroom_class).update(enabled=False)
            if homeroom_class:
                roster, _ = StudentRoster.objects.get_or_create(
                    year=year, class_code=homeroom_class,
                    defaults={"join_code": token_urlsafe(24)},
                )
                room, _ = Homeroom.objects.get_or_create(
                    roster=roster, defaults={"teacher": request.user},
                )
                if room.teacher_id != request.user.pk:
                    raise ValueError("Không có quyền truy cập lớp chủ nhiệm.")
                if not room.enabled:
                    room.enabled = True
                    room.save(update_fields=["enabled"])
        else:
            rooms.exclude(roster__class_code__in=targets.keys()).update(enabled=False)
        from .teacher_schedule import validate_calendar
        validate_calendar(year)
    sources = {}
    other_years = AcademicYear.objects.filter(teacher=request.user, archived=False).exclude(start=start)
    for source, classes in other_years.order_by("-start").values_list("start", "targets"):
        for name in classes:
            sources.setdefault(name, []).append(source)
    result = {
        "year": None,
        "archivedYears": dict(AcademicYear.objects.filter(teacher=request.user, archived=True)
                              .values_list("start", "calendar_revision")),
        "yearArchived": bool(year and year.archived),
        "calendarRevision": year.calendar_revision if year else 0,
        "calendar": year.calendar if year and year.calendar else None,
        "suggestedWeek": calendar.current_week(year) if year and year.first_monday and not year.archived else None,
        "savedYears": list(AcademicYear.objects.filter(teacher=request.user, archived=False)
                           .filter(~Q(targets={}, first_monday=None) | Q(studentroster__archived_code__gt=""))
                           .distinct().order_by("-start")
                           .values_list("start", flat=True)),
        "homeroomClass": "",
        "studentCounts": {},
        "availableClasses": sorted(sources),
        **({"classYears": sources} if sources else {}),
        "files": {},
        "filesByGrade": {},
        "draftGrades": {},
        "firstMonday": (year.first_monday.isoformat() if year and year.first_monday else None),
    }
    if year and not year.archived:
        from .supplements import week_index
        if extras := week_index(year):
            result["supplementWeeks"] = {w:sorted(group) for w,group in extras.items()}
        materials = list(year.material_set.values_list("grade", "key", "original", "curriculum"))
        curricula = {g: data for g, k, _, data in materials if k == "ppct"}
        for grade, key, name, curriculum in materials:
            if key == "starter" and not starter_matches(curricula.get(grade, {}), curriculum):
                result.setdefault("curriculumWarnings", {})[str(grade)] = (
                    "Giáo án Starter đã lưu không khớp PPCT mới. Tải lại Starter đúng các bài A, B, C."
                )
                continue
            if grade and key == "ppct" and curriculum:
                # The library can be populated before any class or schedule exists.
                reserves = year.reserves.get(str(grade), END_OF_YEAR)
                weeks = {}
                packs = {}
                if review_sequence_conflict(curriculum, grade):
                    result.setdefault("curriculumWarnings", {})[str(grade)] = (
                        "PPCT lặp Review 2 sau Unit 15. Tiết 103–105 được ghép theo Review 3. "
                        "Hãy đối chiếu với Phụ lục 2 trước khi nộp."
                    )
                for number in range(1, 36):
                    lessons = week_lessons(curriculum, number, grade, reserves)
                    if lessons:
                        weeks[number] = sorted({lesson[1] for lesson in lessons if lesson[1]})
                        needed = sorted({r[7]["key"] for r in lessons if len(r) > 7})
                        if needed:
                            packs[number] = needed
                if packs:
                    result.setdefault("curriculumPacks", {})[str(grade)] = packs
                result.setdefault("curriculumUnits", {})[str(grade)] = weeks
            elif grade and curriculum.get("warning"):
                result.setdefault("materialWarnings", {}).setdefault(str(grade), {})[key] = curriculum["warning"]
            if grade is not None:
                result["filesByGrade"].setdefault(str(grade), {})[key] = name
            if grade in (4, None):
                result["files"][key] = name  # Older clients read Grade 4 here.
        if year.reserves:
            result["reserves"] = year.reserves
        archives = archive_list(year)
        if archives:
            result["archives"] = archives
        if year.targets or year.schedule or year.first_monday or archives:
            result["homeroomClass"] = Homeroom.objects.filter(
                roster__year=year, roster__class_code__in=year.targets.keys(),
                teacher=request.user, enabled=True,
            ).order_by("pk").values_list("roster__class_code", flat=True).first() or ""
            active_counts = StudentRoster.objects.filter(
                year=year, class_code__in=year.targets.keys()
            ).annotate(total=Count("students", filter=Q(students__active=True)))
            result["studentCounts"] = dict.fromkeys(year.targets, 0)
            result["studentCounts"].update(active_counts.values_list("class_code", "total"))
            result.update(
                year=start,
                **report_labels(year),
                schedule=year.schedule,
                targets=year.targets,
            )
            for week, grade in year.weeklydraft_set.filter(archived_empty=False).filter(grade__in={int(c[0]) for c in year.targets}).order_by("grade").values_list(
                "week", "grade"
            ):
                result["draftGrades"].setdefault(str(week), []).append(grade)
    return JsonResponse(result)


def parse_grade(value):
    if value not in ("1", "2", "3", "4", "5"):
        raise ValueError("Chọn khối từ 1 đến 5.")
    return int(value)


def grade_slots(slots, grade):
    return [row for row in slots if row[3].startswith(str(grade))]


def week_drafts(year, week):
    return {d.grade: d for d in year.weeklydraft_set.filter(week=week).filter(archived_empty=False)}


def extra_week(year, week):
    from .supplements import week_index
    return week_index(year).get(week, {})


def scheduled_targets(source):
    return {cls: n for cls, n in source.targets.items() if n}


def grade_targets(source, grade):
    return {cls: n for cls, n in scheduled_targets(source).items() if cls.startswith(str(grade))}


def annual_monday(start, week, first_monday=None):
    """Keep timetable weekdays aligned even when school starts midweek."""
    first = first_monday or date(start, 9, 7)
    return first + timedelta(days=(week - 1) * 7 - first.weekday())


def opening_break(year, week, rows):
    return calendar.days_off(year, week, rows)


def week_schedule(year, grade, drafts):
    draft = drafts.get(grade)
    source = draft or year
    targets = grade_targets(source, grade)
    if draft and not draft.schedule and draft.targets and not any(draft.targets.values()):
        targets = draft.targets
    blocked = [
        row
        for g in range(1, 6)
        if g != grade
        for row in grade_slots(drafts.get(g, year).schedule, g)
    ]
    return draft, targets, grade_slots(source.schedule, grade), blocked


def week_materials(year):
    library = {}
    for grade, key, curriculum in year.material_set.exclude(grade=None).values_list(
        "grade", "key", "curriculum"
    ):
        library.setdefault(grade, {})[key] = curriculum
    for files in library.values():
        if "starter" in files and not starter_matches(files.get("ppct", {}), files["starter"]):
            del files["starter"]
    return library


def state(year, week, grade=4, legacy=False, *, drafts=None, materials_by_grade=None):
    if drafts is None:
        drafts = week_drafts(year, week)
    if materials_by_grade is None:
        materials_by_grade = week_materials(year)
    draft, targets, rows, blocked = week_schedule(year, grade, drafts)
    library = materials_by_grade.get(grade, {})
    reserves = (
        (draft.reserves or END_OF_YEAR)
        if draft
        else year.reserves.get(str(grade), END_OF_YEAR)
    )
    holidays = draft.holidays if draft else []
    lessons = week_lessons(library.get("ppct", {}), week, grade, reserves)
    if not any(targets.values()) or any(n != len(lessons) for n in targets.values()):
        lessons = []
    if legacy:
        # Clients without a grade selector edit the original whole-week form.
        source = draft or year
        targets, rows, blocked = scheduled_targets(source), source.schedule, []
    # Suggest skipping periods before school opens. Preserve explicit teacher edits.
    if not draft:
        holidays = opening_break(year, week, rows)
    units = sorted(required_units(grade_slots(rows, grade), lessons, holidays))
    packs = required_packs(grade_slots(rows, grade), lessons, holidays)
    missing_packs = sorted(packs - library.keys())
    warnings = [library[k]["warning"] for k in sorted(packs & library.keys()) if library[k].get("warning")]
    if any(103 <= r[0] <= 105 for r in lessons) and review_sequence_conflict(library.get("ppct", {}), grade):
        warnings.append("PPCT lặp Review 2 sau Unit 15. Đang dùng Review 3 cho tiết 103–105 theo thứ tự bài. Kiểm tra lại với Phụ lục 2.")
    base_date = calendar.teaching_monday(year, week)
    # Months with a school break may use a different Monday. Follow the same
    # first saved grade as the preview for newly added grades on legacy weeks.
    monday = drafts[min(drafts)].monday if drafts else base_date
    customized = bool(
        draft
        and (
            draft.monday != base_date
            or holidays
            or grade_targets(year, grade) != targets
            or sorted(grade_slots(year.schedule, grade))
            != sorted(grade_slots(rows, grade))
            or reserves != year.reserves.get(str(grade), END_OF_YEAR)
        )
    )
    extras = extra_week(year, week).get(grade, [])
    return dict(
        week=week,
        **({"extras": extras} if extras else {}),
        **({"noTeaching": True} if (targets or draft) and not any(targets.values()) and not extras else {}),
        saved=bool(draft),
        customized=customized,
        **({"holidays": holidays} if holidays else {}),
        **({"reserves": reserves} if grade <= 2 else {}),
        targets=targets,
        monday=draft.monday if draft else monday,
        schedule=rows,
        blocked=blocked,
        notes=draft.notes if draft else "",
        lessons=lessons,
        missing=[u for u in units if f"unit-{u}" not in library],
        missingPacks=missing_packs,
        **({"materialWarnings": warnings} if warnings else {}),
    )


def check_conflicts(rows, blocked):
    occupied = {tuple(row[:3]): row[3] for row in blocked}
    for day, session, period, cls in rows:
        other = occupied.get((day, session, period))
        if other:
            label = "chiều" if session else "sáng"
            raise ValueError(
                f"Trùng lịch với {other} vào thứ {day + 2}, {label} tiết {period}."
            )


def parse_start_date(value, start):
    try:
        monday = date.fromisoformat(value)
    except ValueError:
        raise ValueError("Chọn ngày đầu tuần.") from None
    if not date(start, 8, 1) <= monday < date(start + 1, 8, 1):
        raise ValueError("Ngày bắt đầu phải nằm trong năm học.")
    return monday


def parse_monday(value, start):
    try:
        monday = date.fromisoformat(value)
    except ValueError:
        raise ValueError("Chọn ngày đầu tuần.") from None
    earliest = annual_monday(start, 1, date(start, 8, 1))
    if monday.weekday() or not earliest <= monday < date(start + 1, 8, 1):
        raise ValueError("Ngày đầu tuần phải là thứ hai trong năm học.")
    return monday


def validate_notes(value):
    if not isinstance(value, str) or len(value) > 5000 or "\x00" in value:
        raise ValueError("Ghi chú tối đa 5000 ký tự.")
    return value


def read_json(value, message):
    try:
        return loads(value)
    except (ValueError, RecursionError):
        raise ValueError(message) from None


def reset_changes(plan, annual):
    """Explain the same changes as reset=true, excluding notes and untouched slots."""
    changes = []
    if plan["monday"] != annual["monday"]:
        changes.append(
            f"Ngày đầu tuần từ {plan['monday']:%d/%m/%Y} về {annual['monday']:%d/%m/%Y}."
        )
    before = {tuple(r) for r in plan.get("holidays", [])}
    after = {tuple(r) for r in annual.get("holidays", [])}
    if before - after:
        changes.append(f"Bỏ đánh dấu nghỉ cho {len(before - after)} tiết.")
    if after - before:
        changes.append(f"Đánh dấu nghỉ theo lịch năm cho {len(after - before)} tiết.")
    # A removed grade keeps its old schedule and reserve positions.
    if not annual["targets"]:
        return changes

    def times(source, cls):
        return {tuple(row[:3]) for row in source["schedule"] if row[3] == cls}

    for cls in sorted(plan["targets"].keys() | annual["targets"].keys()):
        old, new = times(plan, cls), times(annual, cls)
        moved = min(len(old - new), len(new - old))
        if moved:
            changes.append(f"Lớp {cls} đổi lại khung giờ của {moved} tiết.")
        if len(new) > len(old):
            changes.append(f"Lớp {cls} thêm lại {len(new) - len(old)} tiết.")
        elif len(new) < len(old):
            changes.append(f"Lớp {cls} bỏ {len(old) - len(new)} tiết ngoài lịch năm.")
    if plan.get("reserves") != annual.get("reserves"):
        positions = ", ".join(
            f"tuần {(n + 1) // 2} tiết {n % 2 or 2}" for n in annual["reserves"]
        )
        changes.append(f"Đặt lại tiết dự phòng vào {positions}.")
    return changes


@private
@transaction.atomic
def overview(request, year, start, week):
    if request.method == "POST":
        year = AcademicYear.objects.select_for_update().get(pk=year.pk)
    drafts = week_drafts(year, week)
    active = {int(cls[0]) for cls in scheduled_targets(year)}
    grades = sorted(active | drafts.keys() | extra_week(year, week).keys())
    if request.method == "POST":
        data = request.POST
        if data.get("reset", "false") not in ("true", "false"):
            raise ValueError("Kiểm tra yêu cầu khôi phục lịch.")
        if data.get("reset") == "true":
            # Restore on the server even if the client holds incomplete edits.
            # Keep grades removed from the annual roster and their report history.
            rows = list(year.schedule)
            for grade in drafts.keys() - active:
                rows.extend(grade_slots(drafts[grade].schedule, grade))
            data = {
                "monday": calendar.teaching_monday(year, week).isoformat(),
                "annualGrades": dumps(sorted(active & drafts.keys())),
                "schedule": dumps(rows),
                "holidays": dumps(opening_break(year, week, rows)),
                "notesByGrade": data.get("notesByGrade", "{}"),
            }
        monday = parse_monday(data.get("monday", ""), start)
        notes = read_json(data.get("notesByGrade", "{}"), "Kiểm tra ghi chú từng khối.")
        if not isinstance(notes, dict) or not notes.keys() <= {str(g) for g in grades}:
            raise ValueError("Kiểm tra ghi chú từng khối.")
        # Validate the whole schedule once. This allows two grades to exchange
        # times while still detecting collisions and respecting saved quotas.
        quotas = {grade: week_schedule(year, grade, drafts)[1] for grade in grades}
        refresh = read_json(
            data.get("annualGrades", "[]"), "Kiểm tra khối cần cập nhật."
        )
        if not isinstance(refresh, list) or any(
            type(g) is not int or g not in drafts for g in refresh
        ):
            raise ValueError("Kiểm tra khối cần cập nhật.")
        for grade in refresh:
            quotas[grade] = grade_targets(year, grade)
            if not quotas[grade]:
                raise ValueError("Khối này không còn trong lịch năm học.")
        # A zero teaching week retains class membership and prior export history.
        skipped = read_json(data.get("noTeachingGrades", "[]"), "Kiểm tra khối không dạy.")
        if not isinstance(skipped, list) or any(
            type(g) is not int or g not in quotas or g in refresh for g in skipped
        ):
            raise ValueError("Kiểm tra khối không dạy.")
        for grade in skipped:
            quotas[grade] = dict.fromkeys(quotas[grade], 0)
        expected = {cls: n for group in quotas.values() for cls, n in group.items()}
        if not expected and extra_week(year,week) and data.get("schedule") == "[]":
            rows = []
        else:
            rows, _ = timetable(data, expected, allow_unscheduled=True)
        holidays = (
            validate_holidays(read_json(data["holidays"], "Kiểm tra tiết nghỉ."), rows)
            if "holidays" in data
            else opening_break(year, week, rows) if not drafts else [
                slot
                for d in drafts.values()
                if d.monday == monday
                for slot in d.holidays
                if slot in rows
            ]
        )
        for grade in grades:
            original = drafts[grade].notes if grade in drafts else ""
            text = validate_notes(notes.get(str(grade), original))
            drafts[grade], _ = WeeklyDraft.objects.update_or_create(
                year=year,
                week=week,
                grade=grade,
                defaults=dict(
                    archived_empty=False,
                    schedule=grade_slots(rows, grade),
                    holidays=grade_slots(holidays, grade),
                    reserves=(
                        year.reserves.get(str(grade), [])
                        if grade in refresh or grade not in drafts
                        else drafts[grade].reserves
                    ),
                    targets=quotas[grade],
                    notes=text,
                    monday=monday,
                ),
            )
        from .teacher_schedule import validate_calendar
        validate_calendar(year)
    library = week_materials(year)
    plans = {
        grade: state(year, week, grade, drafts=drafts, materials_by_grade=library)
        for grade in grades
    }
    # Show materials for the new roster before the teacher revises a saved week.
    for grade in drafts:
        annual = state(year, week, grade, drafts={}, materials_by_grade=library)
        plan = plans[grade]
        plan["resetChanges"] = reset_changes(plan, annual)
        if annual["targets"] == plan["targets"] and annual.get("reserves") != plan.get(
            "reserves"
        ):
            # Changing only the PPCT mapping must preserve this week's edited timetable.
            annual["schedule"] = plan["schedule"]
            units = required_units(
                annual["schedule"], annual["lessons"], plan.get("holidays", [])
            )
            annual["missingPacks"] = sorted(required_packs(
                annual["schedule"], annual["lessons"], plan.get("holidays", [])
            ) - library.get(grade, {}).keys())
            annual["missing"] = sorted(
                u for u in units if f"unit-{u}" not in library.get(grade, {})
            )
        if annual["targets"] and (
            annual["targets"] != plan["targets"]
            or (
                annual.get("reserves") != plan.get("reserves")
                and annual["lessons"] != plan["lessons"]
            )
        ):
            plans[grade]["annual"] = {
                key: annual[key]
                for key in ("targets", "schedule", "lessons", "missing", "reserves", "holidays", "missingPacks", "materialWarnings")
                if key in annual
            }
    return JsonResponse({"plans": plans})


@private
@transaction.atomic
def weekly(request, year, start, week):
    grade = parse_grade(request.GET.get("grade", "4"))
    legacy = "grade" not in request.GET
    if request.method == "POST":
        monday = parse_monday(request.POST.get("monday", ""), start)
        notes = validate_notes(request.POST.get("notes", ""))
        # Serialize edits across grades so concurrent requests cannot reserve the same hour.
        year = AcademicYear.objects.select_for_update().get(pk=year.pk)
        previous, expected, _, blocked = week_schedule(
            year, grade, week_drafts(year, week)
        )
        if legacy:
            expected = scheduled_targets(previous or year)
        rows, targets = timetable(request.POST, expected)
        check_conflicts(grade_slots(rows, grade), blocked)
        WeeklyDraft.objects.update_or_create(
            year=year,
            week=week,
            grade=grade,
            defaults=dict(
                archived_empty=False,
                schedule=rows,
                targets=targets,
                notes=notes,
                monday=monday,
                reserves=previous.reserves
                if previous
                else year.reserves.get(str(grade), []),
                holidays=[r for r in previous.holidays if r in rows]
                if previous and previous.monday == monday
                else opening_break(year, week, rows) if not previous else [],
            ),
        )
        from .teacher_schedule import validate_calendar
        validate_calendar(year)
    plan = state(year, week, grade, legacy)
    if plan["saved"] and not legacy:
        plan["resetChanges"] = reset_changes(plan, state(year, week, grade, drafts={}))
    return JsonResponse(plan)


@private
def materials(request, year, start):
    grade = parse_grade(request.POST.get("grade", "4"))
    kind = request.POST.get("kind")
    upload = request.FILES.get("file")
    allowed = (".docx",) if kind == "template" else (".pdf", ".docx")
    if (
        kind not in ("template", "ppct", "unit")
        or not upload
        or not upload.name.lower().endswith(allowed)
        or not 0 < upload.size <= MATERIAL_MAX_BYTES
    ):
        return error("Kiểm tra loại tệp và dung lượng tối đa 25 MB.")
    ext = ".docx" if upload.name.lower().endswith(".docx") else ".pdf"
    content = upload.read()
    is_word = content.startswith(b"PK\x03\x04")
    if kind != "template" and (ext == ".docx") != is_word:
        return error("Nội dung tệp không khớp với định dạng đã chọn.")
    starter_file = kind == "unit" and re.search(r"(?<![a-z0-9])starter(?![a-z])", upload.name, re.I)
    if kind == "unit" and not is_word and (starter_file or re.match(r"^(review|fun[ _-]*time)\b", upload.name, re.I)):
        return error("Hãy tải giáo án Starter, Review hoặc Fun time dưới dạng Word (.docx).")
    try:
        key, curriculum = identify(kind, content, grade)
    except (CurriculumGradeError, ReviewError) as exc:
        return error(str(exc))
    except Exception:
        if starter_file:
            return error("Không đọc được giáo án Starter. Kiểm tra tiêu đề Starter, ba phần A, B, C và I. OBJECTIVES.")
        return error(
            "Không đọc được mẫu Word. Kiểm tra bảng lịch và vùng giáo án."
            if kind == "template"
            else f"Không đọc được tài liệu khối {grade}. Kiểm tra tệp Word/PDF và cấu trúc Unit, Lesson, Activity."
        )
    if starter_file and key != "starter":
        actual = key.replace("unit-", "Unit ") if key.startswith("unit-") else pack_name(key, grade)
        return error(f"Tệp Starter chứa {actual}. Hãy chọn đúng giáo án Starter đủ ba phần A, B, C.")
    if key == "starter" and year:
        ppct = year.material_set.filter(grade=grade, key="ppct").values_list("curriculum", flat=True).first()
        if ppct and not starter_matches(ppct, curriculum):
            return error("Tên bài Starter A, B, C không khớp với PPCT. Kiểm tra khối và phiên bản sách.")
    # A validated upload may start the library before the timetable exists.
    if not year:
        year, _ = AcademicYear.objects.get_or_create(
            teacher=request.user,
            start=start,
            defaults={"school": "", "name": "", "schedule": []},
        )
    upload.seek(0)
    original = upload.name
    upload.name = uuid4().hex + ext
    Material.objects.update_or_create(
        year=year,
        grade=None if kind == "template" else grade,
        key=key,
        defaults=dict(original=original, source=upload, curriculum=curriculum),
    )
    return JsonResponse({"key": key, "original": original})


def snapshot(year, data, mode, grade=4, *, paths=None, activities=False):
    if paths is None:
        sources = year.material_set.filter(Q(grade=grade) | Q(grade__isnull=True))
        paths = dict(sources.values_list("key", "source"))
    schedule = sorted(grade_slots(data["schedule"], grade))
    units = required_units(schedule, data["lessons"], data.get("holidays", []))
    keys = {"ppct", *(f"unit-{unit}" for unit in units)}
    keys.update(required_packs(schedule, data["lessons"], data.get("holidays", [])))
    if mode == "template":
        keys.add("template")
    selected = dict(
        data,
        # Lesson numbering and the report end date follow calendar order.
        schedule=schedule,
        targets={c: n for c, n in data["targets"].items() if c.startswith(str(grade))},
        monday=data["monday"].isoformat(),
    )
    if selected.get("extras"):
        from .supplements import freeze
        selected["supplementBodies"] = freeze(year,selected["extras"])
    if activities:
        from .teacher_schedule import describe, occurrences
        first = data["monday"]
        selected["activities"] = [
            describe(row) for row in occurrences(year, first, first + timedelta(days=6), grade=grade)
        ]
    selected.pop("blocked", None)
    selected.pop(
        "customized", None
    )  # Relative to the current roster, not Word content.
    selected.pop("notes", None)  # Personal make-up reminders are never printed.
    selected.pop("reserves", None)  # The resolved lessons determine the report.
    return dict(
        grade=grade,
        data=selected,
        mode=mode,
        layout="full-week-school-header-v7" if mode == "default" else "school-lessons-v6",
        paths={k: paths[k] for k in keys if k in paths},
        start=year.start,
        **report_labels(year, use_profile=mode == "default"),
    )


def is_current(saved, current):
    if "grade" not in saved:
        # Legacy snapshots captured all grade quotas alongside only Grade 4 slots.
        data = saved["data"]
        targets = {c: n for c, n in data["targets"].items() if c.startswith("4")}
        saved = dict(saved, grade=4, data=dict(data, targets=targets))
    if "notes" in saved["data"]:
        data = dict(saved["data"])
        data.pop("notes")
        saved = dict(saved, data=data)
    return saved == current


def export_history(year, week, grade, data):
    current = {}
    jobs = Export.objects.annotate(marked_at=Max("submission__marked_at")).filter(
        draft__year=year, draft__week=week, draft__grade=grade
    ).order_by("-pk")[:20]
    for job in jobs:
        key = job.snapshot["mode"], "activities" in job.snapshot["data"]
        if key not in current:
            current[key] = snapshot(year, data, key[0], grade, activities=key[1])
        yield job, is_current(job.snapshot, current[key])


def submission_payload(submission, current=False):
    if not submission:
        return None
    job = submission.export
    return {
        "id": job.pk,
        "url": f"/api/exports/{job.pk}/",
        "markedAt": submission.marked_at.isoformat(),
        "current": current,
        "mode": job.snapshot.get("mode", "default"),
    }


@private
@require_http_methods(["POST"])
@transaction.atomic
def submission(request, year, start, week):
    grade = parse_grade(request.GET.get("grade", "4"))
    year = AcademicYear.objects.select_for_update().get(pk=year.pk)
    drafts = week_drafts(year, week)
    draft = drafts.get(grade)
    if not draft:
        return error("Chưa có lịch tuần để đánh dấu.", 404)
    export_id = request.POST.get("exportId", "")
    try:
        export_id = int(export_id)
    except ValueError:
        return error("Chọn bản Word hợp lệ.")
    if not 0 <= export_id < 2**63:
        return error("Chọn bản Word hợp lệ.")
    previous_raw = request.POST.get("previous", "")
    try:
        previous = int(previous_raw)
    except ValueError:
        return error("Thiếu phiên bản hiện tại.", 409)
    active = Submission.objects.filter(draft=draft, ended_at=None)
    active_id = active.values_list("export_id", flat=True).first() or 0
    if previous != active_id:
        return error("Trạng thái đã thay đổi. Hãy tải lại trước khi tiếp tục.", 409)
    if export_id == 0:
        active.update(ended_at=timezone.now())
        return JsonResponse({"submission": None})
    job = Export.objects.filter(pk=export_id, draft=draft, result__gt="", error="").first()
    if not job:
        return error("Chỉ có thể đánh dấu tệp Word đã hoàn tất.")
    data = state(year, week, grade, drafts=drafts)
    if not is_current(job.snapshot, snapshot(year, data, job.snapshot["mode"], grade, activities="activities" in job.snapshot["data"])):
        return error("Bản xuất đã cũ. Hãy xuất lại trước khi đánh dấu.", 409)
    active.exclude(export=job).update(ended_at=timezone.now())
    marked, _ = active.get_or_create(draft=draft, export=job, ended_at=None)
    return JsonResponse({"submission": submission_payload(marked, True)})


@private
@require_http_methods(["GET"])
def submissions(request, year, start):
    if not year:
        return JsonResponse({"weeks": {}})
    result = {}
    drafts = {}
    for draft in year.weeklydraft_set.all():
        drafts.setdefault(draft.week, {})[draft.grade] = draft
    library = week_materials(year)
    paths = {}
    for grade, key, source in year.material_set.values_list("grade", "key", "source"):
        paths.setdefault(grade, {})[key] = source
    active = dict(Submission.objects.filter(
        draft__year=year, ended_at=None
    ).values_list("draft_id", "export_id"))
    current = {}
    jobs = Export.objects.filter(draft__year=year, result__gt="", error="").values_list(
        "draft__week", "draft__grade", "draft_id", "pk", "snapshot"
    )
    for week, grade, draft_id, job_id, saved in jobs.iterator():
        if draft_id in active and job_id != active[draft_id]:
            continue
        grades = result.setdefault(str(week), {})
        if grades.get(str(grade)) == "exported":
            continue
        mode = saved["mode"]
        key = (draft_id, mode, "activities" in saved["data"])
        if key not in current:
            data = state(year, week, grade, drafts=drafts[week], materials_by_grade=library)
            current[key] = snapshot(year, data, mode, grade, activities=key[2],
                                    paths=paths.get(None, {}) | paths.get(grade, {}))
        matches = is_current(saved, current[key])
        if draft_id in active:
            grades[str(grade)] = "submitted" if matches else "changed"
        else:
            grades[str(grade)] = "exported" if matches else "outdated"
    return JsonResponse({"weeks": result})


@private
@transaction.atomic
def exports(request, year, start, week):
    grade = parse_grade(request.GET.get("grade", "4"))
    if request.method == "POST":
        # Serialize the first simultaneous exports with autosave and year edits.
        year = AcademicYear.objects.select_for_update().get(pk=year.pk)
    drafts = week_drafts(year, week)
    if request.method == "GET" and grade not in drafts:
        return JsonResponse({"items": []})
    data = state(year, week, grade, drafts=drafts)
    if request.method == "GET":
        sub_info = None
        draft = drafts.get(grade)
        if draft:
            active = (
                Submission.objects.filter(draft=draft, ended_at=None)
                .select_related("export")
                .first()
            )
            if active:
                active_current = bool(
                    active.export.result
                    and is_current(
                        active.export.snapshot,
                        snapshot(
                            year,
                            data,
                            active.export.snapshot.get("mode", "default"),
                            grade, activities="activities" in active.export.snapshot["data"],
                        ),
                    )
                )
                sub_info = submission_payload(active, active_current)
        items = []
        for item, current in export_history(year, week, grade, data):
            entry = {
                "id": item.pk,
                "url": f"/api/exports/{item.pk}/",
                "created": item.created,
                "mode": item.snapshot["mode"],
                "activities": "activities" in item.snapshot["data"],
                "error": item.error,
                "ready": bool(item.result),
                "current": current,
            }
            if item.marked_at:
                entry["markedAt"] = item.marked_at.isoformat()
            items.append(entry)
        return JsonResponse(
            {
                "submission": sub_info,
                "items": items,
            }
        )
    mode = request.POST.get("mode")
    if mode not in ("default", "template"):
        return error("Kiểm tra loại mẫu Word.")
    if data["missingPacks"]:
        return error("Bổ sung giáo án " + ", ".join(pack_name(k, grade) for k in data["missingPacks"]) + " trong PPCT và giáo án.")
    if (not data["lessons"] and (data["schedule"] or not data.get("extras"))) or data["missing"]:
        return error("Kiểm tra lịch và bổ sung đủ tài liệu trước khi xuất.")
    check_conflicts(data["schedule"], data["blocked"])
    frozen = snapshot(year, dict(data, saved=True), mode, grade,
                      activities=request.POST.get("activities") == "1")
    if mode == "template" and "template" not in frozen["paths"]:
        return error("Chưa có mẫu Word.")
    if grade not in drafts:
        # A new week freezes one coherent timetable, even if some grades have
        # no PDFs yet. A legacy partial week only needs the requested grade.
        grades = {grade} if drafts else {int(cls[0]) for cls in scheduled_targets(year)} | {grade}
        for g in sorted(grades):
            drafts[g], _ = WeeklyDraft.objects.update_or_create(
                year=year,
                week=week,
                grade=g,
                defaults=dict(
                    archived_empty=False,
                    schedule=grade_slots(year.schedule, g),
                    holidays=opening_break(year, week, grade_slots(year.schedule, g)),
                    targets=grade_targets(year, g),
                    monday=data["monday"],
                    reserves=year.reserves.get(str(g), []),
                ),
            )
    job = Export.objects.create(draft=drafts[grade], snapshot=frozen)
    # Render before commit in development so a worker from an older ./dev
    # session cannot claim the job with a stale version of the Word layout.
    if django_settings.DEBUG or django_settings.EXPORT_INLINE:
        from .management.commands.process_exports import process_one

        # Keep the new job and its outcome atomic if the request is interrupted.
        if not process_one(job.pk):
            raise RuntimeError("Unable to claim the new export")
    return JsonResponse({"id": job.pk, "url": f"/api/exports/{job.pk}/"}, status=202)


def weekly_download(snapshots, start, week):
    try:
        with measure_export("weekly", snapshots[0]["mode"], len(snapshots)):
            result = combined_report(snapshots)
    except FileNotFoundError:
        return error("Không tìm thấy tài liệu. Hãy kiểm tra lại trong Tài liệu.", 404)
    return FileResponse(result, as_attachment=True, filename=f"Bao-giang-{start}-Tuan-{week}.docx")


@private
@require_http_methods(["POST"])
def archive(request, year, start, week):
    if request.POST.get("format") == "weekly":
        mode = request.POST.get("mode")
        if mode not in ("default", "template"):
            return error("Kiểm tra loại mẫu Word.")
        drafts = week_drafts(year, week)
        grades = sorted({g for g in {int(c[0]) for c in scheduled_targets(year)} | drafts.keys()
                         if g not in drafts or any(drafts[g].targets.values())} | extra_week(year,week).keys())
        if not grades or read_json(request.POST.get("grades", ""), "Kiểm tra các khối.") != grades:
            return error("Danh sách khối đã thay đổi. Hãy tải lại trang.", 409)
        library = week_materials(year)
        reports = []
        for grade in grades:
            data = state(year, week, grade, drafts=drafts, materials_by_grade=library)
            if (not data["lessons"] and (data["schedule"] or not data.get("extras"))) or data["missing"] or data["missingPacks"]:
                return error(f"Khối {grade} cần đủ lịch, PPCT và giáo án trước khi tải cả tuần.")
            check_conflicts(data["schedule"], data["blocked"])
            frozen = snapshot(year, data, mode, grade, activities=request.POST.get("activities") == "1")
            if mode == "template" and "template" not in frozen["paths"]:
                return error("Chưa có mẫu Word.")
            reports.append(frozen)
        return weekly_download(reports, start, week)

    ids = read_json(request.POST.get("ids", ""), "Chọn các bản xuất cần tải.")
    if (
        not isinstance(ids, list)
        or not 2 <= len(ids) <= 5
        or any(type(i) is not int or not 1 <= i < 2**63 for i in ids)
        or len(set(ids)) != len(ids)
    ):
        return error("Chọn từ 2 đến 5 khối, mỗi khối một bản xuất.")
    jobs = (
        Export.objects.filter(draft__year=year, draft__week=week)
        .select_related("draft")
        .in_bulk(ids)
    )
    if len(jobs) != len(ids):
        return error("Không tìm thấy bản xuất.", 404)
    if len({job.draft.grade for job in jobs.values()}) != len(ids):
        return error("Chỉ chọn một bản xuất cho mỗi khối.")
    if any(job.error or not job.result for job in jobs.values()):
        return error("Chỉ tải được các bản xuất đã hoàn tất.")
    drafts = week_drafts(year, week)
    library = week_materials(year)
    for job in jobs.values():
        grade = job.draft.grade
        data = state(year, week, grade, drafts=drafts, materials_by_grade=library)
        check_conflicts(data["schedule"], data["blocked"])
        # Match the first current job shown in the panel, even if it failed
        # or is still pending. Older successes stay available individually.
        history = export_history(year, week, grade, data)
        latest = next((item.pk for item, current in history if current), None)
        if latest != job.pk:
            return error(
                f"Bản xuất khối {grade} đã thay đổi. Hãy kiểm tra lại trước khi tải.",
                409,
            )
    if request.POST.get("format") == "docx":
        return weekly_download([job.snapshot for job in jobs.values()], start, week)
    # DOCX is already compressed. Spill large archives to disk and stream each
    # source directly to its ZIP entry without buffering every report in memory.
    stream = SpooledTemporaryFile(max_size=8 * 1024 * 1024)
    try:
        with ZipFile(stream, "w") as output:
            for pk in ids:
                job = jobs[pk]
                filename = f"Tuan-{week}-Khoi-{job.draft.grade}-{job.snapshot['mode']}-{pk}.docx"
                with (
                    job.result.open("rb") as source,
                    output.open(filename, "w") as destination,
                ):
                    copyfileobj(source, destination)
        stream.seek(0)
        return FileResponse(
            stream, as_attachment=True, filename=f"Bao-giang-{start}-Tuan-{week}.zip"
        )
    except FileNotFoundError:
        stream.close()
        return error("Không tìm thấy tệp Word. Hãy xuất lại.", 404)
    except Exception:
        stream.close()
        raise


@never_cache
@require_http_methods(["GET"])
def download(request, pk):
    if not request.user.is_authenticated:
        return error("Vui lòng đăng nhập lại.", 401)
    job = (
        Export.objects.filter(pk=pk, draft__year__teacher=request.user)
        .select_related("draft")
        .first()
    )
    if not job:
        return error("Không tìm thấy bản xuất.", 404)
    if job.error:
        return error(job.error)
    if not job.result:
        return JsonResponse({"pending": True}, status=202)
    return FileResponse(
        job.result.open("rb"),
        as_attachment=True,
        filename=f"Tuan-{job.draft.week}-Khoi-{job.draft.grade}-{job.snapshot['mode']}.docx",
    )
