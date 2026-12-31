import json

from django.contrib.auth import get_user_model
from django.test import TestCase

from .models import AcademicYear, Assessment, PracticeSet, StudentRoster


class QuestionDraftTest(TestCase):
    question = {
        "prompt": "2 + 2 = ?",
        "kind": "single_choice",
        "points": 1,
        "explanation": "Two pairs",
        "options": [
            {"text": "3", "correct": False},
            {"text": "4", "correct": True}, {"text":"5"}, {"text":"6"},
        ],
    }

    def setUp(self):
        self.teacher = get_user_model().objects.create_user("draft-teacher")
        self.other = get_user_model().objects.create_user("other-teacher")
        self.client.force_login(self.teacher)
        self.exam_url = "/api/years/2026/assessments/?class="
        self.practice_url = "/api/years/2026/practice/"

    def form(self, mode="assessment", **extra):
        return {
            "action": "create" if mode == "assessment" else "draft",
            "mode": mode,
            "title": "Bài kiểm tra thử",
            "instructions": "Đọc kỹ câu hỏi.",
            "questions": json.dumps([self.question]),
            **extra,
        }

    def test_exam_link_survives_publication_without_exposing_answers(self):
        from django.test import Client

        guest = Client()
        url = "/api/shared-exam/"
        draft = self.client.post(self.exam_url, self.form()).json()["savedId"]
        action = {"action": "share", "id": draft}
        link = self.client.post(self.exam_url, action).json()
        self.assertEqual(self.client.post(self.exam_url, action).json(), link)
        self.assertEqual(guest.post(url, link).status_code, 404)
        self.assertEqual(guest.post(url, {"shareId": "invalid"}).status_code, 400)
        self.client.force_login(self.other)
        self.assertEqual(self.client.post(self.exam_url, action).status_code, 400)
        self.client.force_login(self.teacher)
        year = AcademicYear.objects.create(teacher=self.teacher, start=2026, targets={"4A": 1}, schedule=[])
        roster = StudentRoster.objects.create(year=year, class_code="4A", join_code="private")
        roster.students.create(student_code="S1", display_name="An")
        published = self.client.post(self.exam_url, {"action": "publish", "id": draft, "classCode": "4A"}).json()
        action["id"] = published["publishedId"]
        self.assertEqual(self.client.post(self.exam_url + "4A", action).json(), link)
        data = guest.post(url, link).json()
        self.assertEqual(set(data), {"id", "title", "status", "startAt", "dueAt", "durationMinutes"})
        self.assertEqual(data["id"], action["id"])
        self.assertEqual(data["status"], "published")
        self.client.force_login(self.other)
        self.assertEqual(self.client.post(self.exam_url + "4A", action).status_code, 404)

    def test_drafts_are_private_and_need_no_year(self):
        response = self.client.post(self.exam_url, self.form())
        self.assertEqual(response.status_code, 200)
        response = self.client.post(self.practice_url, self.form("practice"))
        self.assertEqual(response.status_code, 200)
        self.assertFalse(AcademicYear.objects.exists())
        self.assertEqual(self.client.get(self.exam_url).json()["assessments"][0]["classCode"], "")
        self.assertEqual(len(self.client.get(self.practice_url).json()["sets"]), 1)
        self.client.force_login(self.other)
        self.assertEqual(self.client.get(self.exam_url).json()["assessments"], [])
        self.assertEqual(self.client.get(self.practice_url).json()["sets"], [])

    def test_publishing_requires_active_student_then_consumes_draft(self):
        draft = self.client.post(self.exam_url, self.form()).json()["assessments"][0]
        year = AcademicYear.objects.create(
            teacher=self.teacher, start=2026, targets={"4A": 1}, schedule=[]
        )
        roster = StudentRoster.objects.create(year=year, class_code="4A", join_code="join")
        publish_url = "/api/years/2026/assessments/?class="
        response = self.client.post(
            publish_url,
            {"action": "publish", "id": draft["id"], "classCode": "4A"},
        )
        self.assertEqual(response.status_code, 400)
        roster.students.create(student_code="S1", display_name="An")
        response = self.client.post(
            publish_url,
            {"action": "publish", "id": draft["id"], "classCode": "4A"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(Assessment.objects.count(), 1)
        self.assertEqual(response.json()["publishedClass"], "4A")

    def test_practice_draft_publishes_after_class_setup(self):
        draft = self.client.post(self.practice_url, self.form("practice")).json()["draftId"]
        year = AcademicYear.objects.create(
            teacher=self.teacher, start=2026, targets={"4A": 1}, schedule=[]
        )
        roster = StudentRoster.objects.create(year=year, class_code="4A", join_code="join")
        roster.students.create(student_code="S1", display_name="An")
        response = self.client.post(
            "/api/years/2026/practice/?class=4A",
            {
                "action": "create",
                "draftId": draft,
                "classes": json.dumps(["4A"]),
                "mode": "practice",
                "title": "Bài kiểm tra thử",
                "instructions": "Đọc kỹ câu hỏi.",
                "questions": json.dumps([self.question]),
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(PracticeSet.objects.count(), 1)
        sets = self.client.get(self.practice_url).json()["sets"]
        self.assertEqual(len(sets), 1)
        self.assertEqual(sets[0]["status"], "published")

    def test_dashboard_and_removing_last_class(self):
        url = "/api/years/2026/"
        dashboard = url + "dashboard/"
        self.client.post(self.exam_url, self.form())
        self.client.post(self.practice_url, self.form("practice"))
        before = self.client.get(dashboard).json()
        self.assertEqual(before["exams"]["drafts"], 1)
        self.assertEqual(before["practice"]["total"], 1)
        self.assertNotIn("questions", before["exams"]["recent"][0])
        year = AcademicYear.objects.create(
            teacher=self.teacher, start=2026, targets={"4A": 1}, schedule=[[0, 0, 1, "4A"]]
        )
        roster = StudentRoster.objects.create(year=year, class_code="4A", join_code="demo")
        pupil = roster.students.create(student_code="1", display_name="An")
        test = Assessment.objects.create(roster=roster, title="Test", status="published")
        from django.utils import timezone
        test.attempts.create(student=pupil, submitted=timezone.now(), status="needs_review")
        data = self.client.get(dashboard).json()
        self.assertEqual(data["classes"]["4A"], {"opened": 1, "done": 1})
        self.assertEqual(data["reviews"], {"total": 1, "pending": 1})
        body = dict(mode="classes", targets="{}", firstMonday="2026-09-09")
        self.assertEqual(self.client.post(url, body).status_code, 200)
        saved = self.client.get(url).json()
        self.assertEqual((saved["year"], saved["targets"], saved["schedule"]), (2026, {}, []))
        self.assertEqual(saved["savedYears"], [2026])
        self.assertEqual(self.client.get(dashboard).json(), before)
        self.assertEqual(self.client.post(url, dict(body, newYear="1")).status_code, 409)
        self.assertEqual(roster.students.count(), 1)
        self.client.force_login(self.other)
        self.assertEqual(self.client.get(dashboard).json()["exams"]["total"], 0)
