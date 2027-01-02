"""Operator-only account management and the teacher's own support inbox."""
import secrets
from collections import Counter
from datetime import timedelta
from hashlib import sha256

from django.contrib.auth import get_user_model
from django.contrib.sessions.models import Session
from django.db import IntegrityError, transaction
from django.db.models import Count
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods

from .accounts import error
from . import notices
from .models import (
    AcademicYear, AccountEvent, Assessment, Export, Invitation, Material,
    SchoolGroup, OperatorKey, TeacherRecovery, PracticeSet, Student, StudentRoster, SupportEntry, TeacherRecord,
)
from .operator_auth import enrollment_info, local_first_setup, pending_key, verified, verify

User = get_user_model()
ACTIONS = {
    "profile": "Cập nhật tên quản trị",
    "create": "Tạo mã mời", "extend": "Gia hạn mã", "disable": "Tắt mã", "enable": "Bật mã",
    "lock": "Khóa tài khoản", "unlock": "Mở khóa", "logout": "Buộc đăng xuất",
    "reset": "Cấp mã đặt lại", "delete": "Xóa tài khoản", "promote": "Cấp quyền quản trị",
    "demote": "Thu hồi quyền quản trị", "classify": "Cập nhật nhóm và nhãn",
    "note": "Ghi chú nội bộ", "reply": "Trả lời phản hồi",
}


def entries(query):
    return list(query.order_by("-pk").values(
        "id", "teacher_id", "kind", "message", "created", "reply", "replied_at"))


@never_cache
@require_http_methods(["GET", "POST"])
def support(request):
    if not request.user.is_authenticated:
        return error("Hãy đăng nhập lại.", 401)
    if "notices" in request.GET:
        return notices.inbox(request)
    if request.method == "POST":
        kind = request.POST.get("kind")
        message = request.POST.get("message", "").strip()
        if kind not in ("bug", "feedback") or not 1 <= len(message) <= 2000:
            return error("Nhập nội dung từ 1 đến 2.000 ký tự.")
        SupportEntry.objects.create(teacher=request.user, author=request.user.pk,
                                    kind=kind, message=message)
    return JsonResponse({"entries": entries(SupportEntry.objects.filter(
        teacher=request.user).exclude(kind="note"))})


def counts(query, path):
    return dict(query.values_list(path).annotate(n=Count("pk")))


def snapshot(operator):
    today = timezone.localdate()
    week = today - timedelta(days=today.weekday())
    start = today.replace(day=1)
    active = StudentRoster.objects.filter(class_code__isnull=False, year__archived=False)
    totals = {
        "classes": counts(active, "year__teacher_id"),
        "students": counts(Student.objects.filter(active=True, roster__class_code__isnull=False, roster__year__archived=False),
                           "roster__year__teacher_id"),
        "exams": counts(Assessment.objects.all(), "roster__year__teacher_id"),
        "practice": counts(PracticeSet.objects.all(), "roster__year__teacher_id"),
        "years": counts(AcademicYear.objects.filter(archived=False, first_monday__isnull=False), "teacher_id"),
    }
    # The year wizard also collects school and teacher names before profile editing.
    latest = {}
    for owner, school_name, display in AcademicYear.objects.filter(archived=False).order_by("-start").values_list(
            "teacher_id", "school", "name"):
        latest.setdefault(owner, (school_name, display))
    accounts = []
    days = Counter()
    for user in User.objects.select_related(
            "schoolprofile", "teacherrecord__school_group", "redemption").order_by("-date_joined"):
        record = getattr(user, "teacherrecord", None)
        school = getattr(user, "schoolprofile", None)
        year_school, year_name = latest.get(user.pk, ("", ""))
        joined = timezone.localdate(user.date_joined)
        if not user.is_staff:
            days[joined] += 1
        accounts.append(dict(
            id=user.pk, username=user.username, name=user.get_full_name() or year_name,
            school=getattr(school, "school", "") or year_school, locality=getattr(school, "locality", ""),
            groupId=record.school_group_id if record else None,
            group=record.school_group.name if record and record.school_group_id else (record.group if record else ""),
            tags=record.tags if record else [],
            invite=getattr(getattr(user, "redemption", None), "invitation_id", None),
            joined=user.date_joined, last=user.last_login, active=user.is_active,
            staff=user.is_staff, root=user.is_superuser,
            **{field: values.get(user.pk, 0) for field, values in totals.items()},
        ))
    codes = []
    for code in Invitation.objects.order_by("-pk"):
        state = ("Đã tắt" if code.disabled else "Hết lượt" if code.used else
                 "Hết hạn" if code.expires <= timezone.now() else "Còn hiệu lực")
        codes.append(dict(id=code.pk, label=code.label, campaign=code.campaign,
                          groupId=code.school_group_id, school=code.school, limit=code.max_uses, used=code.use_count,
                          expires=code.expires, disabled=code.disabled, state=state))
    return dict(
        groups=list(SchoolGroup.objects.order_by("normalized").values("id", "name")),
        notices=notices.summary(operator) if operator.is_superuser else None,
        root=operator.is_superuser, me=operator.pk, accounts=accounts, codes=codes,
        growth=[dict(date=today - timedelta(days=i), count=days[today - timedelta(days=i)])
                for i in reversed(range(14))],
        recent=[sum(n for d, n in days.items() if d >= since) for since in (today, week, start)],
        entries=entries(SupportEntry.objects.all()),
        events=list(AccountEvent.objects.order_by("-pk")[:500].values("actor", "target", "action", "created")),
    )


def value(data, field, limit=150, required=False):
    text = data.get(field, "").strip()
    if len(text) > limit or (required and not text):
        raise ValueError
    return text


def number(data, field, maximum=2147483647, default=""):
    raw = data.get(field, default)
    if not raw.isascii() or not raw.isdigit() or not 1 <= int(raw) <= maximum:
        raise ValueError
    return int(raw)


def revoke(user):
    sessions = Session.objects.filter(expire_date__gt=timezone.now())
    ids = [s.pk for s in sessions.iterator() if s.get_decoded().get("_auth_user_id") == str(user.pk)]
    Session.objects.filter(pk__in=ids).delete()
    TeacherRecord.objects.filter(teacher=user).update(reset_digest="", reset_until=None)


def delete_teacher(user):
    files = []
    for model, field, owner, prefix in (
        (Material, "source", "year__teacher", "sources/"),
        (Export, "result", "draft__year__teacher", "exports/"),
    ):
        names = model.objects.filter(**{owner: user}).values_list(field, flat=True)
        files.extend((model, field, name) for name in set(names)
                     if name.startswith(prefix) and ".." not in name.split("/"))
    user.delete()

    def remove():
        for model, field, name in files:
            if not model.objects.filter(**{field: name}).exists():
                model._meta.get_field(field).storage.delete(name)
    transaction.on_commit(remove, robust=True)


def change(operator, data, action):
    def done(target, **extra):
        AccountEvent.objects.create(actor=operator.pk, action=ACTIONS[action], target=target)
        return JsonResponse({"ok": True, **extra})

    if action in ("draft", "preview", "send", "recall"):
        return notices.manage(operator, data, action)
    if action == "profile":
        name = value(data, "displayName", required=True)
        if not name.isprintable():
            raise ValueError
        operator.first_name, operator.last_name = name, ""
        operator.save(update_fields=["first_name", "last_name"])
        return done(str(operator.pk))
    if action == "create":
        code = value(data, "code", 128) or secrets.token_urlsafe(24)
        if len(code) < 12 or not code.isprintable():
            return error("Mã mời tự đặt cần ít nhất 12 ký tự. Để trống để tạo mã ngẫu nhiên.")
        if Invitation.objects.filter(digest=sha256(code.encode()).hexdigest()).exists():
            return error("Mã mời đã được sử dụng. Hãy chọn mã khác.")
        days = number(data, "days", 3650, "90")
        uses = None if data.get("unlimited") == "yes" else number(data, "uses", 1000000, "50")
        group = notices.school_group(value(data, "school"))
        invitation = Invitation.objects.create(
            digest=sha256(code.encode()).hexdigest(), label=value(data, "label"),
            school_group=group, school=group.name if group else "", campaign=value(data, "campaign"),
            max_uses=uses, expires=timezone.now() + timedelta(days=days))
        return done(f"Mã #{invitation.pk}", secret=code)
    if action in ("disable", "enable", "extend"):
        invitation = Invitation.objects.select_for_update().get(pk=number(data, "id"))
        if action == "extend":
            invitation.expires = max(invitation.expires, timezone.now()) + timedelta(
                days=number(data, "days", 3650))
        else:
            invitation.disabled = action == "disable"
        invitation.save()
        return done(f"Mã #{invitation.pk}")
    if action == "reply":
        ticket = SupportEntry.objects.select_for_update().get(
            pk=number(data, "id"), kind__in=("feedback", "bug"))
        if ticket.replied_at:
            return error("Phản hồi đã được trả lời.")
        ticket.reply = value(data, "message", 2000, True)
        ticket.replied_at = timezone.now()
        ticket.replied_by = operator.pk
        ticket.save()
        return done(f"Phản hồi #{ticket.pk}")
    if action not in ACTIONS:
        raise ValueError
    target = User.objects.select_for_update().get(pk=number(data, "id"))
    ref = f"Tài khoản #{target.pk}"
    if (target.is_superuser or target == operator or target.is_staff != (action == "demote")
            or (action in ("delete", "promote", "demote", "reset") and not operator.is_superuser)):
        return error("Bạn không có quyền thực hiện thao tác này.", 403)
    if action in ("delete", "promote", "demote", "reset") and data.get("confirm") != target.username:
        return error("Nhập đúng tên đăng nhập để xác nhận.")
    if action == "note":
        SupportEntry.objects.create(teacher=target, author=operator.pk, kind="note",
                                    message=value(data, "message", 2000, True))
    elif action == "classify":
        tags = list(dict.fromkeys(t.strip() for t in value(data, "tags", 500).split(",") if t.strip()))
        if any(len(t) > 150 for t in tags):
            raise ValueError
        group = notices.school_group(value(data, "group"))
        TeacherRecord.objects.update_or_create(teacher=target, defaults={
            "school_group": group, "group": group.name if group else "", "tags": tags})
    elif action == "reset":
        if not target.is_active:
            return error("Hãy mở khóa trước.")
        code = secrets.token_urlsafe(24)
        TeacherRecord.objects.update_or_create(teacher=target, defaults={
            "reset_digest": sha256(code.encode()).hexdigest(),
            "reset_until": timezone.now() + timedelta(minutes=15)})
        return done(ref, secret=code)
    else:
        revoke(target)
        if action == "delete":
            delete_teacher(target)
        elif action in ("promote", "demote"):
            if not target.is_active:
                raise ValueError
            OperatorKey.objects.filter(user=target).delete()
            TeacherRecovery.objects.filter(user=target).delete()
            target.is_staff = action == "promote"
            target.save(update_fields=["is_staff"])
        elif action in ("lock", "unlock"):
            target.is_active = action == "unlock"
            target.save(update_fields=["is_active"])
    return done(ref)


@never_cache
@require_http_methods(["GET", "POST"])
@transaction.atomic
def portal(request):
    operator = request.user
    if not operator.is_authenticated or not operator.is_staff or not operator.is_active:
        return error("Chỉ dành cho quản trị viên.", 403)
    action = request.POST.get("action") if request.method == "POST" else None
    if action == "enroll":
        # Serialize the first confirmation even when no key row exists yet.
        operator = User.objects.select_for_update().filter(
            pk=operator.pk, is_staff=True, is_active=True).first()
        if not operator:
            return error("Chỉ dành cho quản trị viên.", 403)
    key = OperatorKey.objects.select_for_update().filter(user=operator).first()
    confirming_local = False
    if key and local_first_setup(request, key):
        pending = pending_key(request, operator)
        if pending and pending.nonce == key.nonce:
            if request.method == "GET":
                return JsonResponse({"verify": True, "setup": enrollment_info(request, key)})
            confirming_local = action == "enroll"
        elif request.method == "GET":
            return JsonResponse({"verify": True, "loginForSetup": True})
    if not key:
        key = pending_key(request, operator)
        if not key:
            return error("Hãy đăng xuất và đăng nhập lại để thiết lập xác thực hai bước.", 403)
        if request.method == "GET":
            return JsonResponse({"verify": True, "setup": enrollment_info(request, key)})
        if action != "enroll":
            return error("Hoàn tất xác thực hai bước trước khi tiếp tục.", 403)
    elif action == "enroll" and not confirming_local:
        return error("Tài khoản đã có khóa xác thực. Hãy dùng mã từ ứng dụng đã liên kết.", 401)
    if action in ("verify", "enroll"):
        ok = verify(request, key)
        success = "Bật xác thực hai bước" if action != "verify" else "Xác thực quản trị"
        AccountEvent.objects.create(actor=operator.pk, action=success if ok else "Sai mã xác thực")
        if not ok:
            if confirming_local and key.blocked_until:
                request.session.pop("operator_setup", None)
                return error("Đã nhập sai 5 lần. Chờ 5 phút rồi đăng nhập lại.", 403)
            if action == "enroll" and not confirming_local:
                if "operator_setup" not in request.session:
                    return error("Đã nhập sai 5 lần. Hãy đăng xuất và đăng nhập lại để quét mã mới.", 403)
                return error("Mã chưa đúng. Kiểm tra giờ trên điện thoại và nhập mã mới nhất.")
            return error("Mã không đúng hoặc đã dùng. Sau 5 lần sai, chờ 5 phút.")
        return JsonResponse({"ok": True})
    if not verified(request, key):
        return JsonResponse({"verify": True}) if request.method == "GET" else error("Xác thực lại.", 401)
    if request.method == "GET":
        return JsonResponse({**snapshot(operator), "expiresIn": max(
            0, request.session["operator_until"] - timezone.now().timestamp())})
    try:
        with transaction.atomic():
            return change(operator, request.POST, request.POST.get("action"))
    except IntegrityError:
        return error("Dữ liệu bị trùng. Hãy chọn mã khác.")
    except (User.DoesNotExist, Invitation.DoesNotExist, SupportEntry.DoesNotExist, ValueError, OverflowError):
        return error("Kiểm tra lại thông tin và thử lại.")
