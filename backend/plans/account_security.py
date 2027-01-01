import base64
import secrets
from datetime import timedelta
from hashlib import sha256

from django.contrib.auth import get_user_model, login, update_session_auth_hash
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import transaction
from django.http import JsonResponse
from django.utils import timezone

from .models import AccountEvent, AdminActivation, TeacherRecord, TeacherRecovery
from .operator_auth import key_bytes, start_enrollment, valid_step


def failure(message, status=400):
    return JsonResponse({"error": message}, status=status)


def set_password(user, password):
    try:
        validate_password(password, user)
    except ValidationError as exc:
        return failure(" ".join(exc.messages))
    user.set_password(password)
    user.save(update_fields=["password"])
    TeacherRecord.objects.filter(teacher=user).update(reset_digest="", reset_until=None)


@transaction.atomic
def activate(request):
    token = request.POST.get("token", "")
    activation = AdminActivation.objects.select_for_update().select_related("user").filter(
        digest=sha256(token.encode()).hexdigest(), expires__gt=timezone.now(),
        user__is_active=False, user__is_staff=True, user__is_superuser=True,
        user__username="admin").first()
    if not activation or activation.user.has_usable_password():
        return failure("Liên kết kích hoạt đã hết hạn, đã dùng hoặc không hợp lệ.")
    user = activation.user
    problem = set_password(user, request.POST.get("password", ""))
    if problem:
        return problem
    activation.delete()
    user.is_active = True
    user.save(update_fields=["is_active"])
    AccountEvent.objects.create(actor=user.pk, action="Kích hoạt quản trị")
    login(request, user)
    start_enrollment(request, user)
    return JsonResponse({"user": user.username, "staff": True})


@transaction.atomic
def teacher_security(request, action):
    now = timezone.now()
    users = get_user_model().objects.select_for_update().filter(
        is_active=True, is_staff=False, is_superuser=False)
    recovery = action == "recover"
    invalid = "Tên đăng nhập hoặc mã xác thực không đúng, đã dùng hoặc tạm bị khóa. Sau 5 lần sai, chờ 5 phút."
    if recovery:
        user = users.filter(username=request.POST.get("username", "").strip()).first()
    else:
        user = users.filter(pk=request.user.pk).first() if request.user.is_authenticated else None
        if not user or user.get_session_auth_hash() != request.user.get_session_auth_hash():
            return failure("Hãy đăng nhập lại.", 403)
    key = TeacherRecovery.objects.select_for_update().filter(user=user).first() if user else None
    if recovery and not key:
        return failure(invalid)
    if action == "security":
        return JsonResponse({"enabled": bool(key)})
    if action in ("change", "setup", "disable") and not user.check_password(request.POST.get("current", "")):
        return failure("Mật khẩu hiện tại không đúng.")
    if action in ("setup", "confirm"):
        if key:
            return failure("Đã liên kết ứng dụng xác thực. Hãy tải lại trang.")
        if action == "setup":
            pending = {"user": user.pk, "nonce": secrets.token_hex(24),
                       "expires": now.timestamp() + 600, "tries": 0}
            request.session["teacher_setup"] = pending
            seed = TeacherRecovery(user=user, nonce=pending["nonce"])
            return JsonResponse({"secret": base64.b32encode(key_bytes(seed)).decode()})
        pending = request.session.get("teacher_setup", {})
        if pending.get("user") != user.pk or pending.get("expires", 0) <= now.timestamp():
            return failure("Thiết lập đã hết hạn. Hãy bắt đầu lại.")
        seed = TeacherRecovery(user=user, nonce=pending["nonce"], last_step=0)
        step = valid_step(seed, request.POST.get("code", ""), now)
        if not step:
            pending["tries"] += 1
            if pending["tries"] >= 5:
                request.session.pop("teacher_setup")
                return failure("Đã nhập sai 5 lần. Hãy bắt đầu lại.")
            request.session["teacher_setup"] = pending
            return failure("Mã chưa đúng. Kiểm tra giờ trên điện thoại rồi thử lại.")
        seed.last_step = step
        seed.save()
        request.session.pop("teacher_setup")
        AccountEvent.objects.create(actor=user.pk, action="Bật khôi phục bằng TOTP")
        return JsonResponse({"enabled": True})
    if recovery or action == "disable":
        if not key or key.blocked_until and key.blocked_until > now:
            return failure(invalid)
        step = valid_step(key, request.POST.get("code", ""), now)
        if not step:
            key.failures += 1
            if key.failures >= 5:
                key.blocked_until = now + timedelta(minutes=5)
                key.failures = 0
            key.save()
            return failure(invalid)
        if action == "disable":
            key.delete()
            AccountEvent.objects.create(actor=user.pk, action="Gỡ khôi phục bằng TOTP")
            return JsonResponse({"enabled": False})
        key.last_step, key.failures, key.blocked_until = step, 0, None
        key.save()
    password = request.POST.get("password", "")
    if user.check_password(password):
        return failure("Hãy chọn mật khẩu khác mật khẩu hiện tại.")
    problem = set_password(user, password)
    if problem:
        return problem
    request.session.pop("teacher_setup", None)
    if recovery:
        login(request, user)
    else:
        update_session_auth_hash(request, user)
    AccountEvent.objects.create(actor=user.pk, action="Khôi phục bằng TOTP" if recovery else "Đổi mật khẩu")
    return JsonResponse({"user": user.username, "staff": False})
