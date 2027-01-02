"""These tests never initialize providers or send notifications."""
import json
import unittest

from plan import plan, TITLES


class MonitoringTests(unittest.TestCase):
    def setUp(self):
        config = json.loads(json.dumps(plan()))
        self.assertFalse(config["variable"]["enabled"]["default"])
        self.assertIn("var.project ==", config["variable"]["project"]["validation"][0]["condition"])
        self.resources = config["resource"]

    def test_daily_job(self):
        scheduler = self.resources["google_cloud_scheduler_job"]["daily"]
        self.assertEqual(scheduler["time_zone"], "Asia/Ho_Chi_Minh")
        self.assertEqual(scheduler["schedule"], "0 2 * * *")
        self.assertEqual(scheduler["paused"], "${!var.enabled}")
        bucket = self.resources["google_storage_bucket"]["snapshots"]
        self.assertEqual(bucket["lifecycle_rule"][0]["condition"]["age"], 30)
        self.assertEqual(bucket["public_access_prevention"], "enforced")
        self.assertNotIn("objectAdmin", json.dumps(self.resources))
        self.assertTrue(self.resources["google_cloud_run_v2_job"]["daily"]["template"]["template"]
                        ["containers"][0]["args"][-1].endswith("snapshots.name}"))

    def test_https_probe_requires_anonymous_session(self):
        checks = self.resources["google_monitoring_uptime_check_config"]
        self.assertEqual(set(checks), {"admin", "teacher"})
        for cfg in checks.values():
            self.assertEqual(cfg["count"], "${var.enabled ? 1 : 0}")
            self.assertTrue(cfg["http_check"]["validate_ssl"])
            self.assertEqual(cfg["http_check"]["path"], "/api/session/")
            self.assertIn("null", cfg["content_matchers"][0]["content"])

    def test_recipient_and_rules(self):
        alerts = self.resources["google_monitoring_alert_policy"]
        self.assertEqual(set(alerts), set(TITLES) | {"uptime_admin", "uptime_teacher"})
        channel = self.resources["google_monitoring_notification_channel"]
        self.assertEqual(list(channel), ["operator"])
        self.assertEqual(channel["operator"]["labels"]["email_address"], "${var.owner_gmail}")
        for spec in alerts.values():
            self.assertEqual(spec["enabled"], "${var.enabled}")
            self.assertEqual(spec["notification_channels"],
                             ["${google_monitoring_notification_channel.operator.name}"])
        self.assertIn("duration_ms>=30000", json.dumps(alerts["slow"]))
        query = alerts["stale"]["conditions"][0]["condition_prometheus_query_language"]["query"]
        self.assertIn("26h", query)
        self.assertIn("sum_over_time", query)
        self.assertIn("absent_over_time", query)
        self.assertIn("published=true", self.resources["google_logging_metric"]["verified"]["filter"])
