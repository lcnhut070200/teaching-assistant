from hashlib import sha256
from secrets import compare_digest

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model, login, logout
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_http_methods

from .operator_auth import start_enrollment
from .account_security import activate, teacher_security
from .models import AccountEvent, Invitation, Redemption, SchoolProfile, TeacherRecord, TeacherRecovery

User = get_user_model()
TERMS_VERSION = "2027-01-01.2"


def error(message, status=400, *, field=None):
    payload = {"error": message}
    if field:
        payload["field"] = field
    return JsonResponse(payload, status=status)


def operator_scope(get_response):
    """Keep staff sessions inside the administration and session APIs."""
    def middleware(request):
        path = request.path_info
        if path.startswith("/api/") and (settings.CLOUD_RUN_APP or settings.LOCAL_ADMIN_HOST):
            if settings.CLOUD_RUN_APP:
                proof = request.META.pop("HTTP_X_LENLOP_ADMIN", "")
                admin = bool(proof) and compare_digest(proof.encode(), settings.ADMIN_PROXY_SECRET.encode())
                if proof and not admin:
                    return error("Yêu cầu không hợp lệ.", 403)
            else:
                admin = request.get_host().split(":")[0] == "admin.localhost"
            request.admin_site = admin
            if (admin and path not in ("/api/admin/", "/api/session/")) or (
                    not admin and path.startswith("/api/admin")):
                return error("Không thể truy cập từ trang này.", 403)
            if request.user.is_authenticated and (
                    request.user.is_staff != admin or bool(request.session.get("admin_site")) != admin):
                # A role change or a cookie copied from the other host cannot grant access.
                return error("Phiên đăng nhập không thuộc trang này.", 403)
        if (path.startswith("/api/") and path not in ("/api/admin/", "/api/session/")
                and request.user.is_staff):
            return error("Tài khoản quản trị chỉ dùng cho trang quản trị.", 403)
        return get_response(request)

    return middleware


@never_cache
@ensure_csrf_cookie
@require_http_methods(["GET", "POST"])
def session(request):
    if request.method == "POST":
        action = request.POST.get("action")
        site = getattr(request, "admin_site", None)
        if site is not None and action != "logout" and site != (action in ("admin-login", "activate")):
            return error("Thao tác không thuộc trang này.", 403)
        name = request.POST.get("username", "").strip()
        password = request.POST.get("password", "")
        if request.user.is_staff and action not in ("login", "logout"):
            return error("Hãy dùng menu tài khoản trong trang quản trị.", 403)
        if action == "activate":
            return activate(request)
        if action in {"security", "change", "setup", "confirm", "disable", "recover"}:
            return teacher_security(request, action)
        if action == "profile":
            if not request.user.is_authenticated:
                return error("Hãy đăng nhập lại.", 401)
            display = request.POST.get("displayName", "").strip()
            if not display or len(display) > 150 or not display.isprintable():
                return error("Nhập họ và tên hợp lệ, tối đa 150 ký tự.")
            fields = {key: request.POST[key].strip() for key in ("locality", "school") if key in request.POST}
            for key, value in fields.items():
                if len(value) > 150 or (value and not value.isprintable()):
                    return error("Nhập thông tin trường hợp lệ, tối đa 150 ký tự mỗi dòng.", field=key)
            with transaction.atomic():
                request.user.first_name = display
                request.user.last_name = ""
                request.user.save(update_fields=["first_name", "last_name"])
                if fields:
                    SchoolProfile.objects.update_or_create(teacher=request.user, defaults=fields)
        elif action == "logout":
            logout(request)
        elif action == "reset":
            with transaction.atomic():
                user = User.objects.select_for_update().filter(
                    username=name, is_active=True, is_staff=False, is_superuser=False).first()
                digest = sha256(request.POST.get("code", "").strip().encode()).hexdigest()
                if not user or not TeacherRecord.objects.filter(
                        teacher=user, reset_digest=digest, reset_until__gt=timezone.now()).exists():
                    return error("Mã đặt lại không hợp lệ hoặc đã hết hạn.")
                try:
                    validate_password(password, user)
                except ValidationError as exc:
                    return error(" ".join(exc.messages), field="password")
                user.set_password(password)
                user.save(update_fields=["password"])
                TeacherRecord.objects.filter(teacher=user).update(reset_digest="", reset_until=None)
                # A verified recovery through support can replace a lost device.
                TeacherRecovery.objects.filter(user=user).delete()
                request.session.pop("teacher_setup", None)
                AccountEvent.objects.create(actor=user.pk, action="Đặt lại mật khẩu")
            login(request, user)
        elif action in ("login", "admin-login"):
            user = authenticate(request, username=name, password=password)
            if (user is None or (action == "admin-login" and not user.is_staff)
                    or (site is False and user.is_staff)):
                return error("Tên đăng nhập hoặc mật khẩu không đúng.", 401)
            login(request, user)
            start_enrollment(request, user)
        elif action == "register":
            if request.POST.get("consent") != TERMS_VERSION:
                return error(
                    "Bạn cần đồng ý với Điều khoản sử dụng và Chính sách bảo mật.",
                    field="consent",
                )
            digest = sha256(request.POST.get("code", "").strip().encode()).hexdigest()
            try:
                with transaction.atomic():
                    invitation = Invitation.objects.select_for_update().filter(digest=digest).first()
                    if (not invitation or invitation.disabled or invitation.used
                            or invitation.expires <= timezone.now()
                            or (invitation.max_uses is not None and invitation.use_count >= invitation.max_uses)):
                        return error("Mã mời không đúng, đã hết lượt, bị tắt hoặc hết hạn.", field="code")
                    user = User(username=name)
                    field = "username"
                    user.full_clean(exclude=["password"])
                    field = "password"
                    validate_password(password, user)
                    user.set_password(password)
                    user.save()
                    accepted = timezone.now()
                    Redemption.objects.create(invitation=invitation, teacher=user,
                                              version=TERMS_VERSION, accepted=accepted)
                    invitation.use_count += 1
                    invitation.used = invitation.use_count == invitation.max_uses
                    if invitation.max_uses == 1:
                        invitation.terms_version = TERMS_VERSION
                        invitation.terms_accepted_at = accepted
                        invitation.accepted_by = user
                    invitation.save()
                    if invitation.school:
                        TeacherRecord.objects.create(teacher=user, group=invitation.school,
                                                     school_group_id=invitation.school_group_id)
            except ValidationError as exc:
                return error(" ".join(exc.messages), field=field)
            except IntegrityError:
                return error("Tên đăng nhập đã được sử dụng.", field="username")
            login(request, user)
        else:
            return error("Thao tác không hợp lệ.")
        if action in ("login", "admin-login", "register", "reset"):
            AccountEvent.objects.create(actor=user.pk, action="Đăng ký" if action == "register" else "Đăng nhập")
    profile = None if request.user.is_staff else getattr(request.user, "schoolprofile", None)
    return JsonResponse({
        "staff": request.user.is_staff,
        "locality": profile.locality if profile else "",
        "school": profile.school if profile else "",
        "user": request.user.get_username() if request.user.is_authenticated else None,
        "displayName": request.user.get_full_name() if request.user.is_authenticated else "",
    })
