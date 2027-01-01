"""Per-operator TOTP derived from an installation secret and a rotatable random nonce."""
import base64
import hmac
import secrets
import time
from datetime import timedelta

from django.conf import settings
from django.utils import timezone

from .models import AccountEvent, OperatorKey, TeacherRecovery


def key_bytes(key):
    purpose = "teacher-recovery" if isinstance(key, TeacherRecovery) else "operator"
    context = f"lenlop/{purpose}/{key.user_id}/{key.nonce}".encode()
    return hmac.digest(settings.SECRET_KEY.encode(), context, "sha256")[:20]


def provision(user):
    key, _ = OperatorKey.objects.update_or_create(
        user=user, defaults=dict(nonce=secrets.token_hex(24), last_step=0,
                                 failures=0, blocked_until=None))
    return base64.b32encode(key_bytes(key)).decode()


ENROLLMENT_SECONDS = 600


def local_first_setup(request, key):
    # A CLI-provisioned key may predate browser setup. Never offer recovery
    # keys, remote databases, or an already enrolled account through this path.
    host = settings.DATABASES["default"].get("HOST") or ""
    return (
        settings.DEBUG and not settings.CLOUD_RUN_APP
        and request.META.get("REMOTE_ADDR") in {"127.0.0.1", "::1"}
        and request.get_host().split(":")[0] in {"localhost", "127.0.0.1", "admin.localhost"}
        and (host in {"", "localhost", "127.0.0.1", "::1"} or host.startswith("/"))
        and not key.last_step and not (key.blocked_until and key.blocked_until > timezone.now())
        and not AccountEvent.objects.filter(
            actor=key.user_id, action__in=["Xác thực quản trị", "Bật xác thực hai bước"]
        ).exists()
    )


def start_enrollment(request, user):
    request.session.pop("operator_setup", None)
    if not user.is_staff:
        return
    if getattr(request, "admin_site", False):
        request.session["admin_site"] = True
        request.session.set_expiry(1800)
    key = OperatorKey.objects.filter(user=user).first()
    if key and not local_first_setup(request, key):
        return
    request.session["operator_setup"] = {
        "user": user.pk, "nonce": key.nonce if key else secrets.token_hex(24),
        "until": time.time() + ENROLLMENT_SECONDS, "failures": 0,
    }


def pending_key(request, operator):
    setup = request.session.get("operator_setup")
    if not setup or setup["user"] != operator.pk or setup["until"] <= time.time():
        return None
    return OperatorKey(user=operator, nonce=setup["nonce"])


def enrollment_info(request, key):
    return {
        "username": key.user.username,
        "secret": base64.b32encode(key_bytes(key)).decode(),
        "seconds": max(0, request.session["operator_setup"]["until"] - time.time()),
    }


def totp(key, step):
    digest = hmac.digest(key_bytes(key), step.to_bytes(8, "big"), "sha1")
    offset = digest[-1] & 15
    number = int.from_bytes(digest[offset:offset + 4], "big") & 0x7fffffff
    return f"{number % 1000000:06d}"


def valid_step(key, value, now):
    step = int(now.timestamp()) // 30
    for candidate in (step, step - 1, step + 1):
        if candidate > key.last_step and hmac.compare_digest(value.strip().encode(), totp(key, candidate).encode()):
            return candidate
    return None


def verified(request, key):
    return (request.session.get("operator_nonce") == key.nonce
            and request.session.get("operator_until", 0) > time.time())


def verify(request, key):
    now = timezone.now()
    if key.blocked_until and key.blocked_until > now:
        return False
    candidate = valid_step(key, request.POST.get("otp", ""), now)
    if candidate is not None:
        key.last_step = candidate
        key.failures = 0
        key.blocked_until = None
        key.save()
        request.session.pop("operator_setup", None)
        request.session.cycle_key()
        request.session["operator_nonce"] = key.nonce
        request.session["operator_until"] = now.timestamp() + 1800
        if request.session.get("admin_site"):
            request.session.set_expiry(now + timedelta(minutes=30))
        return True
    if key.pk is None:
        setup = request.session["operator_setup"]
        request.session["operator_setup"] = {**setup, "failures": setup["failures"] + 1}
        if setup["failures"] >= 4:
            del request.session["operator_setup"]
        return False
    key.failures += 1
    if key.failures >= 5:
        key.blocked_until = now + timedelta(minutes=5)
        key.failures = 0
    key.save()
    return False
