"""Generate Terraform JSON offline. No credentials, provider calls or writes."""
import json

REGION = "asia-southeast1"
JOB = "lenlop-backup"
SERVICE = 'resource.type="cloud_run_revision" AND resource.labels.service_name="teaching-assistant"'
BATCH = f'resource.type="cloud_run_job" AND resource.labels.job_name="{JOB}"'
SUCCESS = BATCH + ' AND jsonPayload.event="backup_verified" AND jsonPayload.published=true'
RULES = {
    "backup": BATCH + ' AND (severity>=ERROR OR jsonPayload.event="backup_failed")',
    "scheduler": 'resource.type="cloud_scheduler_job" AND resource.labels.job_id="lenlop-daily" AND severity>=ERROR',
    "server": SERVICE + ' AND httpRequest.status>=500',
    "word": SERVICE + ' AND jsonPayload.event="word_export" AND jsonPayload.outcome="error"',
    "slow": SERVICE + ' AND jsonPayload.event="word_export" AND jsonPayload.duration_ms>=30000',
}
TITLES = {
    "backup": "Sao lưu thất bại",
    "scheduler": "Không khởi chạy được lịch sao lưu",
    "server": "Ứng dụng trả về lỗi 5xx",
    "word": "Xuất Word thất bại",
    "slow": "Xuất Word mất ít nhất 30 giây",
    "stale": "Chưa có bản sao lưu được xác minh trong 26 giờ",
}


def policies():
    result = {}
    for name, title in TITLES.items():
        spec = {
            "display_name": "Lên Lớp · " + title, "combiner": "OR",
            "notification_channels": ["${google_monitoring_notification_channel.operator.name}"],
            "alert_strategy": {"auto_close": "3600s"},
        }
        condition = {"display_name": title}
        if name == "stale":
            # A log counter can have explicit zero samples or no series at all.
            metric = 'logging_googleapis_com:user_lenlop_backup_verified{monitored_resource="cloud_run_job"}[26h]'
            condition["condition_prometheus_query_language"] = {
                "query": f"sum(sum_over_time({metric})) < 1 or absent_over_time({metric})",
                "duration": "300s", "evaluation_interval": "300s",
            }
            spec["depends_on"] = ["google_logging_metric.verified"]
        else:
            spec["alert_strategy"]["notification_rate_limit"] = {"period": "1800s"}
            condition["condition_matched_log"] = {"filter": RULES[name]}
        spec["conditions"] = [condition]
        result[name] = spec
    return result


def add_uptime(resources):
    checks = resources["google_monitoring_uptime_check_config"] = {}
    for name, host in (("teacher", "lenlop.dpdns.org"), ("admin", "admin.lenlop.dpdns.org")):
        checks[name] = {
            "display_name": "Lên Lớp · " + host,
            "count": "${var.enabled ? 1 : 0}",
            "monitored_resource": {"type": "uptime_url",
                                   "labels": {"project_id": "${var.project}", "host": host}},
            "http_check": {"path": "/api/session/", "port": 443, "use_ssl": True,
                           "validate_ssl": True, "request_method": "GET"},
            "period": "300s", "timeout": "10s",
            "content_matchers": [{"matcher": "CONTAINS_STRING", "content": '"user": null'}],
        }
        check_id = "${google_monitoring_uptime_check_config." + name + "[0].uptime_check_id}"
        resources["google_monitoring_alert_policy"]["uptime_" + name] = {
            "display_name": "Lên Lớp · HTTPS " + host, "count": "${var.enabled ? 1 : 0}",
            "combiner": "OR",
            "notification_channels": ["${google_monitoring_notification_channel.operator.name}"],
            "conditions": [{"display_name": host, "condition_threshold": {
                "filter": ('resource.type="uptime_url" AND '
                           'metric.type="monitoring.googleapis.com/uptime_check/check_passed" '
                           'AND metric.labels.check_id="' + check_id + '"'),
                "comparison": "COMPARISON_GT", "threshold_value": 1, "duration": "300s",
                "aggregations": [{"alignment_period": "600s", "per_series_aligner": "ALIGN_NEXT_OLDER",
                                  "cross_series_reducer": "REDUCE_COUNT_FALSE"}],
            }}],
        }


def plan():
    worker = "${google_service_account.backup.email}"
    invoker = "${google_service_account.scheduler.email}"
    bucket = "${google_storage_bucket.snapshots.name}"
    secrets = {"PGPASSWORD": "lenlop-backup-db", "CLOUDFLARE_API_TOKEN": "lenlop-backup-r2"}
    variables = {
        "PGHOST": "${var.neon_host}", "PGDATABASE": "${var.db_name}", "PGUSER": "lenlop_backup",
        "PGSSLROOTCERT": "/etc/ssl/certs/ca-certificates.crt", "R2_BUCKET": "ta-baogiang",
        "CLOUDFLARE_ACCOUNT_ID": "${var.cloudflare_account_id}",
    }
    env = [{"name": k, "value": v} for k, v in variables.items()]
    env.extend({"name": k, "value_source": {"secret_key_ref": {"secret": v, "version": "latest"}}}
               for k, v in secrets.items())
    resources = {
        "google_service_account": {
            "backup": {"account_id": JOB},
            "scheduler": {"account_id": "lenlop-scheduler"},
        },
        "google_storage_bucket": {"snapshots": {
            "name": "lenlop-${var.project}-backups", "location": REGION,
            "uniform_bucket_level_access": True, "public_access_prevention": "enforced",
            "force_destroy": False,
            "lifecycle_rule": [{"condition": {"age": 30, "matches_prefix": ["lenlop/"]},
                                "action": {"type": "Delete"}}],
        }},
        "google_storage_bucket_iam_member": {
            role: {"bucket": bucket, "role": "roles/storage." + role, "member": "serviceAccount:" + worker}
            for role in ("objectCreator", "objectViewer")
        },
        "google_secret_manager_secret_iam_member": {
            name: {"secret_id": secret, "role": "roles/secretmanager.secretAccessor",
                   "member": "serviceAccount:" + worker}
            for name, secret in {**secrets, "archive": "lenlop-backup-key"}.items()
        },
        "google_cloud_run_v2_job": {"daily": {
            "name": JOB, "location": REGION,
            "depends_on": ["google_secret_manager_secret_iam_member", "google_storage_bucket_iam_member"],
            "template": {"task_count": 1, "parallelism": 1, "template": {
                "service_account": worker, "timeout": "3600s", "max_retries": 1,
                "volumes": [{"name": "key", "secret": {
                    "secret": "lenlop-backup-key", "items": [{"version": "1", "path": "key"}]}}],
                "containers": [{"image": "${var.backup_image}", "env": env,
                                "args": ["--remote", "--key-file", "/keys/key", "--publish-bucket", bucket],
                                "volume_mounts": [{"name": "key", "mount_path": "/keys"}],
                                "resources": {"limits": {"cpu": "1", "memory": "2Gi"}}}],
            }},
        }},
        "google_cloud_run_v2_job_iam_member": {"invoke": {
            "name": "${google_cloud_run_v2_job.daily.name}", "location": REGION,
            "member": "serviceAccount:" + invoker, "role": "roles/run.invoker",
        }},
        "google_cloud_scheduler_job": {"daily": {
            "name": "lenlop-daily", "region": REGION, "schedule": "0 2 * * *",
            "time_zone": "Asia/Ho_Chi_Minh", "paused": "${!var.enabled}",
            "depends_on": ["google_cloud_run_v2_job_iam_member.invoke"],
            "http_target": {"http_method": "POST",
                            "uri": "https://run.googleapis.com/v2/${google_cloud_run_v2_job.daily.id}:run",
                            "oauth_token": {"service_account_email": invoker}},
        }},
        "google_monitoring_notification_channel": {"operator": {
            "display_name": "Lên Lớp · Vận hành", "type": "email",
            "labels": {"email_address": "${var.owner_gmail}"},
        }},
        "google_logging_metric": {"verified": {"name": "lenlop_backup_verified", "filter": SUCCESS}},
        "google_monitoring_alert_policy": policies(),
    }
    add_uptime(resources)
    for spec in resources["google_monitoring_alert_policy"].values():
        spec["enabled"] = "${var.enabled}"
    inputs = {k: {"type": "string"} for k in ["project", "neon_host", "db_name",
                                             "cloudflare_account_id", "backup_image", "owner_gmail"]}
    inputs["project"]["validation"] = [{
        "condition": '${var.project == "project-5a1e06de-77eb-4bdf-b39"}',
        "error_message": "Select the personal Len Lop project.",
    }]
    inputs["owner_gmail"]["validation"] = [{
        "condition": '${endswith(lower(var.owner_gmail), "@gmail.com")}',
        "error_message": "Use the personal project owner Gmail account.",
    }]
    inputs["enabled"] = {"type": "bool", "default": False}
    return {"terraform": {"required_version": ">= 1.6", "required_providers": {
                "google": {"source": "hashicorp/google", "version": "~> 7.0"}}},
            "provider": {"google": {"project": "${var.project}", "region": REGION}},
            "variable": inputs, "resource": resources}


if __name__ == "__main__":
    print(json.dumps(plan(), indent=2, ensure_ascii=False))
