from hashlib import sha256

from django.contrib.auth import authenticate, get_user_model, login, logout
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_http_methods

from .models import Invitation, SchoolProfile

User = get_user_model()
TERMS_VERSION = "2026-12-30"


def error(message, status=400, *, field=None):
    payload = {"error": message}
    if field:
        payload["field"] = field
    return JsonResponse(payload, status=status)


@never_cache
@ensure_csrf_cookie
@require_http_methods(["GET", "POST"])
def session(request):
    if request.method == "POST":
        action = request.POST.get("action")
        name = request.POST.get("username", "").strip()
        password = request.POST.get("password", "")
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
        elif action == "login":
            user = authenticate(request, username=name, password=password)
            if user is None:
                return error("Tên đăng nhập hoặc mật khẩu không đúng.", 401)
            login(request, user)
        elif action == "register":
            if request.POST.get("consent") != TERMS_VERSION:
                return error(
                    "Bạn cần đồng ý với Điều khoản sử dụng và Chính sách bảo mật.",
                    field="consent",
                )
            digest = sha256(request.POST.get("code", "").strip().encode()).hexdigest()
            try:
                with transaction.atomic():
                    claimed = Invitation.objects.filter(
                        digest=digest, used=False, expires__gt=timezone.now()
                    ).update(used=True)
                    if not claimed:
                        return error("Mã mời không đúng, đã dùng hoặc đã hết hạn.", field="code")
                    user = User(username=name)
                    field = "username"
                    user.full_clean(exclude=["password"])
                    field = "password"
                    validate_password(password, user)
                    user.set_password(password)
                    user.save()
                    Invitation.objects.filter(digest=digest).update(
                        terms_version=TERMS_VERSION,
                        terms_accepted_at=timezone.now(),
                        accepted_by=user,
                    )
            except ValidationError as exc:
                return error(" ".join(exc.messages), field=field)
            except IntegrityError:
                return error("Tên đăng nhập đã được sử dụng.", field="username")
            login(request, user)
        else:
            return error("Thao tác không hợp lệ.")
    profile = getattr(request.user, "schoolprofile", None)
    return JsonResponse({
        "locality": profile.locality if profile else "",
        "school": profile.school if profile else "",
        "user": request.user.get_username() if request.user.is_authenticated else None,
        "displayName": request.user.get_full_name() if request.user.is_authenticated else "",
    })
