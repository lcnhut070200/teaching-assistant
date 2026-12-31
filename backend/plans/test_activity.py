from datetime import date, datetime, timedelta, timezone
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.test import TestCase

from .models import AcademicYear, ClassAnnouncement, Homeroom, StudentRoster


class ActivityTest(TestCase):
    def setUp(self):
        self.teacher = get_user_model().objects.create_user("teacher")
        self.other = get_user_model().objects.create_user("other")
        self.year = AcademicYear.objects.create(
            teacher=self.teacher, start=2026, targets={"4A": 1, "4B": 1}, schedule=[]
        )
        self.roster = StudentRoster.objects.create(
            year=self.year, class_code="4A", join_code="private-link"
        )
        self.student = self.roster.students.create(student_code="private-id", display_name="private-name")
        self.client.force_login(self.teacher)
        self.url = "/api/years/2026/activity/?class=4A"

    def test_year_activity_across_active_classes(self):
        url = "/api/years/2026/activity/?all=1&limit=3"
        self.roster.announcements.create(title="First", body="private")
        for code in ("4B", "3C"):
            roster = StudentRoster.objects.create(year=self.year, class_code=code, join_code=code)
            roster.announcements.create(title="Next", body="private")
        events = self.client.get(url).json()["events"]
        self.assertEqual([event["classCode"] for event in events], ["4B", "4A"])
        self.assertNotIn("private", str(events))
        self.client.force_login(self.other)
        self.assertEqual(self.client.get(url).json()["events"], [])

    def test_empty_and_auth(self):
        self.assertEqual(self.client.get(self.url).json(), {"events": []})
        self.assertEqual(self.client.post(self.url).status_code, 405)
        self.roster.announcements.create(title="Only 4A", body="private")
        self.assertEqual(self.client.get(self.url.replace("4A", "4B")).json()["events"], [])
        self.client.logout()
        self.assertEqual(self.client.get(self.url).status_code, 401)
        self.client.force_login(self.other)
        self.assertEqual(self.client.get(self.url).status_code, 400)
        year = AcademicYear.objects.create(
            teacher=self.other, start=2026, targets={"4A": 1}, schedule=[]
        )
        StudentRoster.objects.create(year=year, class_code="4A")
        self.assertEqual(self.client.get(self.url).json()["events"], [])

    def test_events_privacy_order_and_limit(self):
        room = Homeroom.objects.create(roster=self.roster, teacher=self.teacher)
        self.roster.homeroom_attendance.create(
            student=self.student, date=date(2026, 9, 7), status="present", note="private note"
        )
        self.roster.announcements.create(
            title="Bring books", body="private body", withdrawn_at=datetime(2027, 1, 1, tzinfo=timezone.utc)
        )
        stamp = datetime(2026, 9, 7, 16, 59, tzinfo=timezone.utc)
        exam = self.roster.assessment_set.create(
            title="Quiz", status="closed", published=stamp, closed=stamp + timedelta(days=1)
        )
        for number, delay in enumerate((0, 1, 2), 1):
            exam.attempts.create(
                student=self.student, status="submitted", attempt_no=number,
                submitted=stamp + timedelta(minutes=delay), max_score=1, score=1,
            )
        exam.retake_grants.create(student=self.student, request_id=uuid4(), reason="private reason")
        response = self.client.get(self.url)
        self.assertNotIn(b"private", response.content)
        self.assertIn("no-store", response["Cache-Control"])
        events = response.json()["events"]
        self.assertEqual(events, sorted(events, key=lambda e: e["occurredAt"], reverse=True))
        self.assertEqual(self.client.get(self.url + "&limit=3").json()["events"], events[:3])
        self.assertCountEqual(
            [e["type"] for e in events],
            ["announcement_published", "announcement_withdrawn", "attendance", "retake_granted",
             "assessment_published", "assessment_closed", "submissions", "submissions"],
        )
        self.assertEqual([e["meta"]["count"] for e in events if e["type"] == "submissions"], [2, 1])
        attendance = next(e for e in events if e["type"] == "attendance")
        self.assertEqual(attendance["meta"], dict(present=1, absent=0, late=0, excused=0))
        self.assertEqual(datetime.fromisoformat(attendance["occurredAt"]).isoformat(), "2026-09-07T00:00:00+07:00")
        room.enabled = False
        room.save()
        self.assertNotIn("attendance", [e["type"] for e in self.client.get(self.url).json()["events"]])

    def test_invalid_limit_and_cap(self):
        for raw in ("0", "-1", "3.5", "x"):
            self.assertEqual(self.client.get(self.url + "&limit=" + raw).status_code, 400)
        ClassAnnouncement.objects.bulk_create([
            ClassAnnouncement(roster=self.roster, title=str(i), body="test", request_id=str(uuid4()))
            for i in range(101)
        ])
        self.assertEqual(len(self.client.get(self.url + "&limit=1000").json()["events"]), 100)
