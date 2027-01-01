"""Prepare the first superuser without setting or transmitting a password."""
import secrets
from datetime import timedelta
from hashlib import sha256

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from plans.models import AccountEvent, AdminActivation


class Command(BaseCommand):
    help = "Tạo hoặc cấp lại liên kết cho tài khoản admin chưa kích hoạt."

    @transaction.atomic
    def handle(self, *args, **options):
        users = get_user_model().objects.select_for_update()
        user = users.filter(username__iexact="admin").first()
        if user is None:
            if users.filter(is_superuser=True).exists():
                raise CommandError("Đã có quản trị cấp cao.")
            user = get_user_model().objects.create_superuser("admin", password=None, is_active=False)
        elif not (user.username == "admin" and user.is_superuser and user.is_staff
                  and not user.is_active and not user.has_usable_password()
                  and AdminActivation.objects.filter(user=user).exists()):
            raise CommandError("Không thể cấp liên kết cho tài khoản này.")
        token = secrets.token_urlsafe(32)
        AdminActivation.objects.update_or_create(user=user, defaults={
            "digest": sha256(token.encode()).hexdigest(),
            "expires": timezone.now() + timedelta(hours=24),
        })
        AccountEvent.objects.create(actor=user.pk, action="Cấp liên kết kích hoạt quản trị")
        return token
