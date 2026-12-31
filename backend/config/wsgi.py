import os

from django.core.wsgi import get_wsgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
application = get_wsgi_application()

if os.getenv("CLOUD_RUN_APP") == "1":
    from django.conf import settings
    from whitenoise import WhiteNoise

    static_app = WhiteNoise(application, root=str(settings.BASE_DIR / "dist"), index_file=True)

    def application(environ, start_response):
        if environ["PATH_INFO"].split("/")[1] in {
            "terms", "privacy", "licenses", "home", "classes", "students", "assessments",
            "practice", "results", "paper", "homeroom", "timetable", "utilities",
            "settings", "files", "week", "export", "goals",
        }:
            environ = dict(environ, PATH_INFO="/")
        return static_app(environ, start_response)
