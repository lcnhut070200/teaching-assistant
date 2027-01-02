import os
from django.core.exceptions import ImproperlyConfigured
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DEBUG = os.getenv("APP_ENV", "development") == "development"
SECRET_KEY = os.getenv("SECRET_KEY", "local-development-only" if DEBUG else "")
ALLOWED_HOSTS = os.environ.get("ALLOWED_HOSTS", "127.0.0.1,localhost").split(",")
ROOT_URLCONF = "config.urls"
# Register the project's createsuperuser command before Django's default.
INSTALLED_APPS = ["plans", "django.contrib.auth", "django.contrib.contenttypes",
                  "django.contrib.sessions", "rest_framework"]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "plans.accounts.operator_scope",
]
DATABASES = {"default": {
    "ENGINE": "django.db.backends.postgresql",
    "NAME": os.getenv("POSTGRES_DB", "teaching_assistant_dev"),
    "HOST": os.getenv("POSTGRES_HOST", ""),
    "PORT": os.getenv("POSTGRES_PORT", ""),
    "USER": os.getenv("POSTGRES_USER", ""),
    "PASSWORD": os.getenv("POSTGRES_PASSWORD", ""),
}}
EXPORT_METRICS = os.getenv("EXPORT_METRICS") == "1"
EXPORT_INLINE = os.getenv("EXPORT_INLINE") == "1"
CLOUD_RUN_APP = os.getenv("CLOUD_RUN_APP") == "1"
ADMIN_PROXY_SECRET = os.environ.get("ADMIN_PROXY_SECRET", "")
LOCAL_ADMIN_HOST = DEBUG and os.getenv("LOCAL_ADMIN_HOST") == "1"
if LOCAL_ADMIN_HOST:
    ALLOWED_HOSTS = [*ALLOWED_HOSTS, "admin.localhost"]
if CLOUD_RUN_APP:
    if len(ADMIN_PROXY_SECRET) < 32 or not ADMIN_PROXY_SECRET.isascii():
        raise ImproperlyConfigured("Configure ADMIN_PROXY_SECRET before serving the admin site.")
    SESSION_COOKIE_NAME = "__Host-sessionid"
    CSRF_COOKIE_NAME = "__Host-csrftoken"
    MIDDLEWARE.insert(2, "config.frontend.FrontendMiddleware")
    WHITENOISE_ROOT = BASE_DIR / "dist"
    WHITENOISE_INDEX_FILE = True
    required = ("SECRET_KEY", "ALLOWED_HOSTS", "POSTGRES_HOST", "POSTGRES_DB",
                "POSTGRES_USER", "POSTGRES_PASSWORD", "S3_BUCKET", "S3_ENDPOINT",
                "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY")
    missing = [name for name in required if not os.getenv(name)]
    if missing:
        raise ImproperlyConfigured("Missing Cloud Run settings: " + ", ".join(missing))
    if DEBUG or not EXPORT_INLINE or not os.environ["S3_ENDPOINT"].startswith("https://"):
        raise ImproperlyConfigured("Cloud Run requires production, inline exports and HTTPS storage.")
    DATABASES["default"]["OPTIONS"] = {"sslmode": "verify-full", "sslrootcert": "/etc/ssl/certs/ca-certificates.crt", "connect_timeout": 10}
    DATABASES["default"]["DISABLE_SERVER_SIDE_CURSORS"] = True

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation." + name}
    for name in ("UserAttributeSimilarityValidator", "MinimumLengthValidator",
                 "CommonPasswordValidator", "NumericPasswordValidator")
]
LANGUAGE_CODE = "vi"
TIME_ZONE = "Asia/Ho_Chi_Minh"
USE_TZ = True
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
MEDIA_ROOT = BASE_DIR / "media"
FILE_UPLOAD_PERMISSIONS = 0o600
DATA_UPLOAD_MAX_NUMBER_FILES = 10  # Bounded batches of supplementary lesson plans
SESSION_COOKIE_SECURE = CSRF_COOKIE_SECURE = not DEBUG
SECURE_SSL_REDIRECT = not DEBUG
SECURE_HSTS_SECONDS = 0
if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    # Each deployment opts in only after verifying its domain and descendants.
    seconds = os.getenv("SECURE_HSTS_SECONDS", "3600")
    if not seconds.isascii() or not seconds.isdecimal() or len(seconds) > 10:
        raise ImproperlyConfigured("SECURE_HSTS_SECONDS must be a non-negative integer.")
    SECURE_HSTS_SECONDS = int(seconds)
    for flag in ("SECURE_HSTS_INCLUDE_SUBDOMAINS", "SECURE_HSTS_PRELOAD"):
        if os.getenv(flag, "0") not in ("0", "1"):
            raise ImproperlyConfigured(f"{flag} must be 0 or 1.")
    SECURE_HSTS_INCLUDE_SUBDOMAINS = os.getenv("SECURE_HSTS_INCLUDE_SUBDOMAINS") == "1"
    SECURE_HSTS_PRELOAD = os.getenv("SECURE_HSTS_PRELOAD") == "1"
    if SECURE_HSTS_PRELOAD and (
        not SECURE_HSTS_INCLUDE_SUBDOMAINS or SECURE_HSTS_SECONDS < 31536000
    ):
        raise ImproperlyConfigured(
            "HSTS preload requires includeSubDomains and max-age of at least one year."
        )
if os.getenv("S3_BUCKET"):
    STORAGES = {"default": {"BACKEND": "storages.backends.s3.S3Storage", "OPTIONS": {
        "bucket_name": os.environ["S3_BUCKET"],
        "endpoint_url": os.environ["S3_ENDPOINT"],
        "region_name": "auto",
        "access_key": os.getenv("AWS_ACCESS_KEY_ID"),
        "secret_key": os.getenv("AWS_SECRET_ACCESS_KEY"),
        "default_acl": None,
        "file_overwrite": False,
    }}}

if DEBUG:
    CSRF_TRUSTED_ORIGINS = [] if LOCAL_ADMIN_HOST else ["http://127.0.0.1:5188", "http://localhost:5188"]
else:
    CSRF_TRUSTED_ORIGINS = [
        origin.strip()
        for origin in os.getenv("CSRF_TRUSTED_ORIGINS", "").split(",")
        if origin.strip()
    ]

SCHOOL_NAME = os.getenv("SCHOOL_NAME", "").strip()
