from unittest.mock import patch

from django.contrib.auth.management.commands.createsuperuser import Command as DjangoCommand


class Command(DjangoCommand):
    def handle(self, *args, **options):
        # Django reads the OS login even with --username. Keep its normal
        # uniqueness check, validation and password prompts, using a fixed hint.
        with patch("django.contrib.auth.management.get_system_username", return_value="admin"):
            return super().handle(*args, **options)
