from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from plans.models import AccountEvent
from plans.operator_auth import provision


class Command(BaseCommand):
    help = "Cấp lại khóa xác thực hai bước cho tài khoản quản trị đã tồn tại."

    def add_arguments(self, parser):
        parser.add_argument("username")

    @transaction.atomic
    def handle(self, username, **options):
        user = get_user_model().objects.select_for_update().filter(
            username=username, is_staff=True, is_active=True).first()
        if not user:
            raise CommandError("Cần tài khoản quản trị đang hoạt động.")
        secret = provision(user)
        AccountEvent.objects.create(actor=user.pk, action="Cấp khóa qua dòng lệnh")
        self.stdout.write(secret)
