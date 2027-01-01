"""Teacher-managed rosters and scoped assignment links."""

from collections import Counter
from datetime import date
from hashlib import sha256
from secrets import token_urlsafe
from unicodedata import normalize

from django.core import signing
from django.db import transaction
from django.http import JsonResponse
from django.utils.crypto import constant_time_compare, salted_hmac
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_POST

from .accounts import error
from .models import AcademicYear, StudentRoster, Student, StudentImport, StudentAnswer
from .sheet import ChooseSheet, SheetError, parse_sheet, roster_workbook, student_detail, template
from .views import private

SALT = "classroom.preview.v1"


def scope(request, year):
    code = request.GET.get("class", "")
    if not year or code not in year.targets:
        raise ValueError("Chọn lớp đã thiết lập trong năm học.")
    return dict(year=year, class_code=code)


def student_data(s):
    return dict(code=s.student_code, name=s.display_name, group=s.group,
                gender=s.gender, birthDate=s.birth_date.isoformat() if s.birth_date else "")


def members(roster):
    return (
        {
            s.student_code: student_data(s)
            for s in roster.students.filter(active=True)
        }
        if roster
        else {}
    )


def payload(roster):
    return JsonResponse(
        dict(
            students=[
                dict(id=s.pk, **student_data(s))
                for s in roster.students.filter(active=True)
            ] if roster else [],
            version=roster.version if roster else 0,
            canUndo=bool(roster and roster.studentimport_set.exists()),
        )
    )


def preview(request, key, roster):
    upload = request.FILES.get("file")
    mode = request.POST.get("mode", "merge") if upload else "merge"
    if mode not in ("merge", "replace"):
        raise ValueError("Kiểm tra cách nhập danh sách.")
    metadata = {}
    if upload:
        try:
            rows = parse_sheet(upload, metadata, sheet_name=request.POST.get("sheet"),
                               details=request.POST.get("details") == "1",
                               blank_male=request.POST.get("blankMale") == "1")
        except ChooseSheet as choice:
            # Do not generate a replace preview or a confirmation token yet.
            return JsonResponse({"sheets": choice.names})
    else:
        rows = [dict(
            row=1, issues=[],
            **{k: request.POST.get(k, "") for k in ("name", "code", "group")},
        )]
    current = members(roster)
    for r in rows:
        for field in ("name", "code", "group"):
            r[field] = normalize("NFC", r[field].strip())
        r["code"] = r["code"].upper()
    counts = Counter(r["code"] for r in rows)
    names = Counter(r["name"].casefold() for r in rows)
    inactive = (
        set(roster.students.filter(active=False).values_list("student_code", flat=True))
        if roster
        else set()
    )
    occupied = set(current) | set(counts) | inactive
    generated = (
        f"HS{i:04}"
        for i in range(1, len(occupied) + 502)
        if f"HS{i:04}" not in occupied
    )
    incoming = {}
    for r in rows:
        issues = r["issues"]
        warnings = r["warnings"] = []
        if not r["code"]:
            r["code"] = next(generated)
            warnings.append("Mã tự tạo.")
        code = r["code"]
        if code in inactive:
            issues.append("Mã đã dùng cho học sinh bị loại. Chọn mã mới.")
        if counts[code] > 1:
            issues.append("Trùng mã trong tệp. Kiểm tra lại mã học sinh.")
        if not r["name"] and not issues:
            issues.append("Thiếu họ tên.")
        for field, label, limit in (
            ("name", "Họ tên", 150),
            ("code", "Mã", 64),
            ("group", "Nhóm", 64),
        ):
            if len(r[field]) > limit or not r[field].isprintable():
                issues.append(f"{label} chỉ nhận ký tự hiển thị, tối đa {limit}.")
        old = current.get(code)
        for field in ("gender", "birthDate"):
            # Preserve existing details when a spreadsheet omits or leaves a cell blank.
            previous = old[field] if old else ""
            if upload:
                r[field] = r.get(field) or previous
            else:
                try:
                    r[field] = student_detail(field, request.POST.get(field, previous))
                except SheetError as exc:
                    r[field] = ""
                    issues.append(str(exc))
        if old and upload and "group" not in metadata["columns"]:
            r["group"] = old["group"]
        if old and not upload and request.POST.get("edit") != "1":
            issues.append("Mã đã tồn tại. Chọn sửa học sinh.")
        if old and old["name"] != r["name"]:
            warnings.append("Tên cũ: " + old["name"] + ". Chỉ sửa nếu cùng học sinh.")
        name = r["name"].casefold()
        if names[name] > 1 or any(
            x["name"].casefold() == name and x["code"] != code for x in current.values()
        ):
            warnings.append("Trùng tên. Kiểm tra mã trước khi thêm.")
        item = incoming[code] = {k: r[k] for k in ("code", "name", "group", "birthDate", "gender")}
        r["status"] = (
            "error"
            if issues
            else "unchanged"
            if old == item
            else "changed"
            if old
            else "added"
        )
    if mode == "replace":
        rows.extend(
            dict(**x, row=None, issues=[], warnings=[], status="removed")
            for c, x in current.items()
            if c not in incoming
        )
    elif len(current.keys() | incoming.keys()) > 500:
        raise ValueError("Một lớp tối đa 500 học sinh.")
    token = ""
    if not any(r["issues"] for r in rows):
        token = signing.dumps(
            dict(
                year=key["year"].pk,
                cls=key["class_code"],
                roster_id=roster.pk if roster else None,
                version=roster.version if roster else 0,
                mode=mode,
                items=list(incoming.values()),
                filename=upload.name if upload else "manual",
                counts=dict(Counter(r["status"] for r in rows)),
            ),
            salt=SALT,
            compress=True,
        )
    return JsonResponse(dict(rows=rows, token=token, **metadata))


def discard_previous(roster):
    # Only a spreadsheet replacement schedules permanent deletion. A student
    # removed individually stays archived when subsequent imports are saved.
    previous = roster.studentimport_set.last()
    if previous and previous.mode == "replace":
        roster.students.filter(
            active=False, student_code__in=[r["code"] for r in previous.before_rows]
        ).delete()
    roster.studentimport_set.update(before_rows=[])


def apply_rows(roster, items, replace):
    records = {s.student_code: s for s in roster.students.all()}
    if replace:
        roster.students.update(active=False)
    new, changed = [], []
    for row in items:
        obj = records.get(row["code"])
        if obj is None:
            obj = Student(roster=roster, student_code=row["code"])
            new.append(obj)
        else:
            changed.append(obj)
        obj.display_name, obj.group, obj.active = row["name"], row["group"], True
        obj.gender = row.get("gender", obj.gender)
        if "birthDate" in row:
            obj.birth_date = date.fromisoformat(row["birthDate"]) if row["birthDate"] else None
    Student.objects.bulk_create(new)
    Student.objects.bulk_update(changed, ["display_name", "group", "active", "birth_date", "gender"])
    roster.version += 1
    roster.save()


@private
def students(request, year, start):
    key = scope(request, year)
    roster = StudentRoster.objects.filter(**key).first()
    if request.method == "GET":
        if request.GET.get("xlsx") == "1":
            return roster_workbook(
                members(roster).values(), f"student-roster-{start}-{key['class_code']}.xlsx"
            )
        return template() if request.GET.get("template") == "1" else payload(roster)
    action = request.POST.get("action")
    if action == "preview":
        return preview(request, key, roster)
    with transaction.atomic():
        locked = AcademicYear.objects.select_for_update().get(pk=year.pk)
        scope(request, locked)
        roster = StudentRoster.objects.select_for_update().filter(**key).first()
        if action == "confirm":
            token = request.POST.get("token", "")
            try:
                data = signing.loads(token, salt=SALT, max_age=900)
            except (signing.BadSignature, ValueError):
                raise ValueError(
                    "Bản xem trước hết hạn. Hãy xem lại danh sách."
                ) from None
            if (
                request.POST.get("approved") != "yes"
                or data["year"] != year.pk
                or data["cls"] != key["class_code"]
            ):
                raise ValueError("Xác nhận đúng lớp và quyền sử dụng dữ liệu.")
            digest = sha256(token.encode()).hexdigest()
            if roster and roster.studentimport_set.filter(token=digest).exists():
                return payload(roster)
            if (data.get("roster_id") != (roster.pk if roster else None)
                    or data["version"] != (roster.version if roster else 0)):
                raise ValueError("Danh sách đã đổi. Hãy xem trước lại.")
            if not roster:
                roster = StudentRoster.objects.create(
                    **key, join_code=token_urlsafe(24)
                )
            discard_previous(roster)
            StudentImport.objects.create(
                roster=roster,
                token=digest,
                before_rows=list(members(roster).values()),
                mode=data["mode"],
                filename=data["filename"],
                counts=data["counts"],
            )
            apply_rows(roster, data["items"], data["mode"] == "replace")
        elif roster and str(roster.version) == request.POST.get("version"):
            if action == "remove":
                code = request.POST.get("student_code", "").strip().upper()
                student = roster.students.filter(student_code=code, active=True).first()
                if not student:
                    raise ValueError("Không tìm thấy học sinh đang học trong lớp.")
                if request.POST.get("approved") != "yes":
                    raise ValueError("Xác nhận học sinh cần xóa khỏi lớp.")
                discard_previous(roster)
                before = list(members(roster).values())
                student.active = False
                student.save(update_fields=["active"])
                StudentImport.objects.create(
                    roster=roster,
                    token=token_urlsafe(32),
                    before_rows=before,
                    mode="remove",
                    filename="manual-remove",
                    counts={"removed": 1},
                )
                roster.version += 1
                roster.save(update_fields=["version", "updated"])
            elif action == "clear":
                roster.students.all().delete()
                roster.studentimport_set.all().delete()
                roster.studentassignment_set.all().delete()
                roster.announcements.all().delete()
                roster.join_code = token_urlsafe(24)
                roster.version += 1
                roster.save()
            elif action == "undo" and (previous := roster.studentimport_set.last()):
                active = list(members(roster))
                apply_rows(roster, previous.before_rows, True)
                roster.studentimport_set.all().delete()
                roster.students.filter(active=False, student_code__in=active).delete()
                roster.join_code = token_urlsafe(24)
                roster.save()
            else:
                raise ValueError("Không có lần nhập để hoàn tác.")
        else:
            raise ValueError("Tải lại danh sách trước khi tiếp tục.")
        return payload(roster)


def credential(roster, student):
    return salted_hmac(
        "classroom.access", f"{roster.join_code}:{student.pk}", algorithm="sha256"
    ).hexdigest()


def selected(items, request):
    value = request.POST.get("id", "")
    return (
        items.filter(pk=int(value)).first()
        if value.isascii() and value.isdigit() and len(value) < 19
        else None
    )


def text_field(request, key, limit):
    value = request.POST.get(key, "").strip()
    return value if len(value) <= limit and "\x00" not in value else ""


@private
@transaction.atomic
def assignments(request, year, start):
    roster = (
        StudentRoster.objects.select_for_update().filter(**scope(request, year)).first()
    )
    if not roster:
        raise ValueError("Hãy nhập danh sách trước.")
    items = roster.studentassignment_set.order_by("-pk")
    if request.method == "POST":
        action = request.POST.get("action")
        if action == "create":
            raise ValueError(
                "Bài tập phải được chọn từ Kho đề. Hãy công bố đề thi hoặc đề ôn tập trước."
            )
        elif action == "rotate":
            roster.join_code = token_urlsafe(24)
            roster.save()
        elif action == "delete" and (item := selected(items, request)):
            item.delete()
        else:
            raise ValueError("Kiểm tra bài tập và thao tác.")
    pupils = {s.pk: s for s in roster.students.filter(active=True)}
    return JsonResponse(
        dict(
            join=roster.join_code,
            credentials=[
                dict(code=s.student_code, token=credential(roster, s))
                for s in pupils.values()
            ],
            assignments=[
                dict(
                    id=a.pk,
                    title=a.title,
                    prompt=a.prompt,
                    submissions=[
                        dict(code=pupils[x.student_id].student_code, answer=x.answer)
                        for x in a.answers.all()
                        if x.student_id in pupils
                    ],
                )
                for a in items.prefetch_related("answers")
            ],
        )
    )


def notice_data(item):
    return {
        "id": item.pk,
        "title": item.title,
        "body": item.body,
        "publishedAt": item.published_at.isoformat(),
    }


@never_cache
@require_POST
@transaction.atomic
def work(request):
    join = text_field(request, "join", 64)
    roster = (
        StudentRoster.objects.select_for_update(of=("self",))
        .select_related("year")
        .filter(join_code=join)
        .first()
    )
    if not join or not roster or roster.class_code not in roster.year.targets:
        return error("Liên kết lớp không còn hiệu lực.", 404)
    token = request.POST.get("token", "")
    pupil = None
    if token:
        pupil = next(
            (
                s
                for s in roster.students.filter(active=True)
                if len(token) == 64
                and constant_time_compare(credential(roster, s), token)
            ),
            None,
        )
        if not pupil:
            return error("Liên kết cá nhân không còn hiệu lực.", 403)
    items = roster.studentassignment_set.filter(published=True).order_by("-pk")
    action = request.POST.get("action")
    if action == "submit":
        if not pupil:
            return error("Cần liên kết cá nhân để nộp bài.", 403)
        item = selected(items, request)
        answer = text_field(request, "answer", 10000)
        if not item or not answer:
            return error("Kiểm tra bài tập và nội dung bài làm.")
        StudentAnswer.objects.update_or_create(
            assignment=item, student=pupil, defaults=dict(answer=answer)
        )
    elif action != "read":
        return error("Thao tác không hợp lệ.")
    answers = (
        dict(
            StudentAnswer.objects.filter(
                student=pupil, assignment__roster=roster
            ).values_list("assignment_id", "answer")
        )
        if pupil
        else {}
    )
    return JsonResponse(
        dict(
            classCode=roster.class_code,
            **({"studentName": pupil.display_name} if pupil else {}),
            assignments=[
                dict(
                    id=a.pk,
                    title=a.title,
                    prompt=a.prompt,
                    **({"answer": answers.get(a.pk, "")} if pupil else {}),
                )
                for a in items
            ],
            announcements=[
                notice_data(item)
                for item in roster.announcements.filter(
                    withdrawn_at__isnull=True
                ).order_by("-published_at", "-pk")
            ],
        )
    )
