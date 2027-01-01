from datetime import timedelta
from hashlib import sha256
from secrets import token_urlsafe

from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from plans.models import Invitation


class Command(BaseCommand):
    help = "Tạo mã mời, mặc định 50 lượt trong 90 ngày."

    def add_arguments(self, parser):
        parser.add_argument("--uses", type=int, default=50, help="0 cho phép không giới hạn")
        parser.add_argument("--days", type=int, default=90)
        parser.add_argument("--label", default="")

    def handle(self, **options):
        if not (0 <= options["uses"] <= 1000000 and 1 <= options["days"] <= 3650
                and len(options["label"]) <= 150):
            raise CommandError("Kiểm tra số lượt, thời hạn và tên mã.")
        code = token_urlsafe(24)
        Invitation.objects.create(digest=sha256(code.encode()).hexdigest(),
                                  max_uses=options["uses"] or None, label=options["label"],
                                  expires=timezone.now() + timedelta(days=options["days"]))
        self.stdout.write(code)
