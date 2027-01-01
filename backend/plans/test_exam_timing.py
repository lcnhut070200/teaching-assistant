import json
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.utils import timezone

from .classroom import credential
from .models import AcademicYear, Assessment, QuestionDraft, StudentRoster


class ExamTimingTests(TestCase):
    url = "/api/years/2026/assessments/?class="

    def setUp(self):
        teacher = get_user_model().objects.create_user("exam-timing")
        self.client.force_login(teacher)
        year = AcademicYear.objects.create(teacher=teacher, start=2026, targets={"4A": 1}, schedule=[])
        roster = StudentRoster.objects.create(year=year, class_code="4A", join_code="private")
        student = roster.students.create(student_code="a", display_name="An")
        self.access = {"token": credential(roster, student), "join": roster.join_code}
        self.guest = Client()
        self.form = dict(action="create", title="Quiz", targetClass="4A", durationMinutes="15",
                         questions=json.dumps([dict(kind="short_text", prompt="Answer")]))

    def publish(self, **data):
        response = self.client.post(self.url, {**self.form, **data}).json()
        response = self.client.post(self.url, dict(id=response["savedId"], action="publish", classCode="4A"))
        self.assertEqual(response.status_code, 200)
        self.access["id"] = response.json()["publishedId"]
        return Assessment.objects.get(pk=self.access["id"])

    def call(self, action):
        return self.guest.post("/api/attempts/", {**self.access, "action": action})

    def test_exam_options(self):
        def save(values, kind="single_choice", prompt="Pick", keys=(0,)):
            return self.client.post(self.url, {**self.form, "questions":json.dumps([
                dict(kind=kind, prompt=prompt, options=[dict(text=v, correct=i in keys) for i,v in enumerate(values)])
            ])}).status_code
        for values in ("ABC", "ABCDE", "ABC ", "AB"):
            self.assertEqual(save(values), 400)
        self.assertEqual(save("ABCD", prompt="  "), 400)
        self.assertEqual(save("ABCD", keys=()), 400)
        self.assertEqual(save("ABCD", keys=(0,1)), 400)
        self.assertEqual(save("ABCD", "multiple_choice"), 400)
        self.assertEqual(save("ABCD", "multiple_choice", keys=(0,1)), 200)
        self.assertEqual(save(["Đúng","Sai"]), 200)

    def test_draft_schedule_and_delete(self):
        result = self.client.post(self.url, self.form).json()
        key = result["savedId"]
        result = self.client.post(self.url, {**self.form, "id": key, "action": "update",
                                            "startAt": "2099-02-01T10:30", "dueAt": "2099-02-01T11:00"})
        self.assertEqual(result.json()["savedId"], key)
        draft = self.client.get(self.url + "&all=1").json()["items"][0]
        self.assertEqual(draft["targetClass"], "4A")
        self.assertEqual(draft["startAt"], "2099-02-01T03:30:00+00:00")
        self.assertEqual(draft["durationMinutes"], 15)
        other = Client()
        other.force_login(get_user_model().objects.create_user("other"))
        self.assertEqual(other.post(self.url, dict(action="delete", id=key)).status_code, 400)
        self.assertTrue(QuestionDraft.objects.filter(pk=key).exists())
        self.assertEqual(self.client.post(self.url, dict(action="delete", id=key)).status_code, 200)
        self.assertFalse(QuestionDraft.objects.filter(pk=key).exists())

    def test_invalid_schedule(self):
        for changes in [dict(durationMinutes="0"), dict(durationMinutes="1441"),
                        dict(durationMinutes="x"), dict(startAt="bad"),
                        dict(startAt="2099-01-01T13:01", dueAt="2099-01-01T13:00")]:
            self.assertEqual(self.client.post(self.url, {**self.form, **changes}).status_code, 400)
        draft = self.client.post(self.url, {**self.form, "dueAt": "2000-01-01T13:00"}).json()
        result = self.client.post(self.url, dict(action="publish", classCode="4A", id=draft["savedId"]))
        self.assertEqual(result.status_code, 400)
        self.assertFalse(Assessment.objects.exists())

    def test_scheduled(self):
        test = self.publish(startAt="2099-01-01T13:00", dueAt="2099-01-01T14:00")
        self.assertEqual(self.call("read").json()["assessments"][0]["status"], "scheduled")
        self.assertEqual(self.call("start").status_code, 400)
        self.assertFalse(test.attempts.exists())

    def test_timer_does_not_reset_on_resume(self):
        test = self.publish()
        first = self.call("start").json()["assessments"][0]["attempt"]
        attempt = test.attempts.get()
        self.assertEqual(first["endsAt"], (attempt.started + timedelta(minutes=15)).isoformat())
        self.assertEqual(self.call("start").json()["assessments"][0]["attempt"]["endsAt"], first["endsAt"])
        test.attempts.update(started=timezone.now() - timedelta(minutes=16))
        for action in ("start", "save", "submit"):
            self.assertEqual(self.call(action).status_code, 400)
        self.assertEqual(self.call("read").json()["assessments"][0]["status"], "expired")

    def test_deadline_caps_duration(self):
        due = timezone.now() + timedelta(minutes=4)
        self.publish(dueAt=due.isoformat())
        self.assertEqual(self.call("start").json()["assessments"][0]["attempt"]["endsAt"], due.isoformat())

    def test_publishing_results_requires_exam_end_and_independent_permissions(self):
        test = self.publish(showScore="1", showAnswers="1", questions=json.dumps([
            dict(kind="single_choice", prompt="Pick", explanation="Key",
                 options=[dict(text="A", correct=True), dict(text="B", correct=False), dict(text="C"), dict(text="D")])
        ]))
        self.assertTrue(test.show_score and test.show_answers)
        self.call("start")
        self.call("submit")

        def check(score, answers):
            row = self.call("read").json()["assessments"][0]
            self.assertEqual("score" in row["attempt"], score)
            self.assertEqual("maxScore" in row["attempt"], score)
            self.assertEqual("explanation" in row["questions"][0], answers)
            self.assertEqual("correct" in row["questions"][0]["options"][0], answers)

        check(False, False)
        test.attempts.update(started=timezone.now() - timedelta(minutes=16))
        check(False, False)
        url = self.url + "4A"
        self.assertEqual(self.client.post(url, dict(action="close", id=test.pk)).status_code, 200)
        check(True, True)
        for score, answers in ((1, 0), (0, 1), (0, 0)):
            response = self.client.post(url, dict(action="release", id=test.pk,
                                                  showScore=score, showAnswers=answers))
            self.assertEqual(response.status_code, 200)
            check(score, answers)

    def test_ungraded_work_stays_private_after_deadline(self):
        test = self.publish(showScore="1", showAnswers="1")
        self.call("start")
        self.call("submit")
        test.due_at = timezone.now() - timedelta(minutes=1)
        test.save()
        row = self.call("read").json()["assessments"][0]
        self.assertNotIn("score", row["attempt"])
        self.assertNotIn("explanation", row["questions"][0])

    def test_early_answers_require_explicit_permission_and_completed_grading(self):
        test = self.publish(showAnswers="1", answersOnGrade="1", showExplanations="0",
                            questions=json.dumps([dict(kind="single_choice", prompt="Pick",
                                explanation="Key", options=[dict(text=x, correct=x=="A") for x in "ABCD"])]))
        self.assertTrue(test.answers_on_grade)
        def question(row):
            return row["questions"][0]
        started = self.call("start").json()["assessments"][0]
        self.assertNotIn("correct", question(started)["options"][0])
        submitted = self.call("submit").json()["assessments"][0]
        self.assertNotIn("score", submitted["attempt"])
        self.assertTrue(question(submitted)["options"][0]["correct"])
        self.assertNotIn("explanation", question(submitted))
        def release(**changes):
            response = self.client.post(self.url+"4A", dict(action="release", id=test.pk, **changes))
            self.assertEqual(response.status_code, 200)
            return question(self.call("read").json()["assessments"][0])
        self.assertEqual(release(showExplanations="1")["explanation"], "Key")
        self.assertNotIn("correct", release(showAnswers="0")["options"][0])
        self.assertNotIn("correct", release(showAnswers="1")["options"][0])

    def test_early_release_waits_for_manual_grading(self):
        self.publish(showAnswers="1", answersOnGrade="1", showExplanations="1")
        self.call("start")
        row = self.call("submit").json()["assessments"][0]
        self.assertEqual(row["attempt"]["status"], "needs_review")
        self.assertNotIn("explanation", row["questions"][0])

    def test_immediate_score_never_releases_key_early(self):
        test = self.publish(showScore="1", scoreOnGrade="1", showAnswers="1",
                            showExplanations="0", questions=json.dumps([
            dict(kind="single_choice", prompt="Pick", explanation="Private solution",
                 options=[dict(text=x, correct=x == "A") for x in "ABCD"])
        ]))
        self.call("start")
        row = self.call("submit").json()["assessments"][0]
        self.assertEqual(row["attempt"]["score"], 0)
        self.assertEqual(row["history"][0]["score"], 0)
        self.assertNotIn("correct", row["questions"][0]["options"][0])
        self.assertNotIn("explanation", row["questions"][0])
        test.due_at = timezone.now() - timedelta(seconds=1)
        test.save()
        question = self.call("read").json()["assessments"][0]["questions"][0]
        self.assertTrue(question["options"][0]["correct"])
        self.assertNotIn("explanation", question)
        response = self.client.post(self.url + "4A", dict(
            action="release", id=test.pk, showScore="0", scoreOnGrade="1",
            showAnswers="1", showExplanations="1"))
        self.assertEqual(response.status_code, 200)
        row = self.call("read").json()["assessments"][0]
        for entry in (row["attempt"], *row["history"]):
            self.assertNotIn("score", entry)
            self.assertNotIn("maxScore", entry)
        self.assertEqual(row["questions"][0]["explanation"], "Private solution")

    def test_retake_reasons_are_opt_in_and_scoped_to_attempt_and_student(self):
        from uuid import uuid4

        test = self.publish(questions=json.dumps([
            dict(kind="single_choice", prompt="Pick",
                 options=[dict(text=x, correct=x == "A") for x in "ABCD"])
        ]))
        self.call("start")
        self.call("submit")
        for number, reason in enumerate(["Private note", "Shared note"], 1):
            grant = dict(action="grant_retake", code="a", requestId=uuid4(),
                         id=test.pk, attemptNo=number, reason=reason)
            if number == 2:
                grant["shareReason"] = "1"
            self.assertEqual(self.client.post(self.url + "4A", grant).status_code, 200)
            item = self.call("read").json()["assessments"][0]
            self.assertEqual(item["attempt"].get("retakeReason"), reason if number == 2 else None)
            self.access["attemptNo"] = number
            started = self.call("start").json()["assessments"][0]
            self.assertEqual(started["attempt"]["attemptNo"], number + 1)
            self.assertEqual(len(started["history"]), number)
            self.access["attemptNo"] = number + 1
            self.assertEqual(self.call("submit").status_code, 200)
        history = self.call("read").json()["assessments"][0]["history"]
        self.assertEqual([r["attemptNo"] for r in history], [3, 2, 1])
        self.assertEqual([r.get("reason") for r in history], ["Shared note", None, None])
        self.assertTrue(all("score" not in r for r in history))
        peer = test.roster.students.create(student_code="b", display_name="Bao")
        for token in ("", credential(test.roster, peer)):
            self.access["token"] = token
            item = self.call("read").json()["assessments"][0]
            self.assertNotIn("history", item)
            self.assertNotIn("attempt", item)
