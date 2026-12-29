from datetime import timedelta
from hashlib import sha256
from secrets import token_urlsafe

from django.core.management.base import BaseCommand
from django.utils import timezone

from plans.models import Invitation


class Command(BaseCommand):
    help = "Tạo mã đăng ký một lần, có hiệu lực 48 giờ."

    def handle(self, **options):
        code = token_urlsafe(24)
        Invitation.objects.create(digest=sha256(code.encode()).hexdigest(),
                                  expires=timezone.now() + timedelta(hours=48))
        self.stdout.write(code)
