import json
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.utils import timezone

from .classroom import credential
from .models import AcademicYear, Assessment, PracticeSet, StudentRoster


class PracticeTest(TestCase):
    url = "/api/years/2026/practice/?class=4A"
    endpoint = "/api/practice-attempts/"

    def setUp(self):
        teacher = get_user_model().objects.create_user("teacher")
        self.year = AcademicYear.objects.create(
            teacher=teacher, start=2026, targets={"4A": 1, "4B": 1}, schedule=[]
        )
        self.client.force_login(teacher)
        self.visitor = Client()
        self.roster = StudentRoster.objects.create(
            year=self.year, class_code="4A", join_code="join"
        )
        self.student = self.roster.students.create(student_code="S1", display_name="An")
        self.other = StudentRoster.objects.create(
            year=self.year, class_code="4B", join_code="other"
        )
        self.other_student = self.other.students.create(
            student_code="S1", display_name="An"
        )
        self.access = {"join": "join", "token": credential(self.roster, self.student)}
        self.question = {
            "prompt": "2+2?",
            "kind": "single_choice",
            "points": 2,
            "explanation": "Two pairs",
            "options": [
                {"text": "3", "correct": False},
                {"text": "4", "correct": True},
            ],
        }

    def create(self, **kwargs):
        return self.client.post(
            self.url,
            {
                "action": "create",
                "title": "Ôn tập",
                "questions": json.dumps([self.question]),
                **kwargs,
            },
        )

    def publish(self):
        self.assertEqual(self.create().status_code, 200)
        self.item = PracticeSet.objects.get()
        self.question_id = self.item.questions.get().pk
        self.good = self.item.questions.get().options.get(correct=True).pk
        self.bad = self.item.questions.get().options.get(correct=False).pk

    def test_assign_uses_bank_content_and_target_class(self):
        self.publish()
        target = self.url.replace("4A", "4B")
        body = dict(action="assign", mode="practice", id=self.item.pk,
                    title="ignored", questions="[]", classes='["4A"]')
        self.assertEqual(self.client.post(self.url, body).status_code, 400)
        self.assertEqual(self.client.post(target, {**body, "id": 99999}).status_code, 404)
        self.assertEqual(self.client.post(target, body).status_code, 200)
        copy = PracticeSet.objects.get(roster=self.other)
        self.assertEqual(copy.title, self.item.title)
        self.assertEqual(copy.questions.get().prompt, self.question["prompt"])

    def test_check_returns_immediate_feedback_without_creating_attempt(self):
        self.publish()
        body = dict(action="check", id=self.item.pk)
        def check(picks, access=None):
            row = {"question": self.question_id, "selected": picks}
            return self.visitor.post(self.endpoint, {
                **(access or self.access), **body, "answers": json.dumps([row]),
            })

        self.assertEqual(check([self.good], {"join": "join"}).status_code, 403)
        self.assertEqual(check([self.good, self.bad]).status_code, 400)
        feedback = check([self.bad]).json()["checked"]
        self.assertFalse(feedback["correct"])
        self.assertEqual(feedback["correctOptions"], [self.good])
        self.assertTrue(check([self.good]).json()["checked"]["correct"])
        self.item.due_at = timezone.now()
        self.item.save()
        self.assertEqual(check([self.good]).status_code, 400)
        self.item.status = "closed"
        self.item.save()
        self.assertEqual(check([self.good]).status_code, 400)
        self.assertEqual(self.item.attempts.count(), 0)

    def submit(self, **kwargs):
        return self.visitor.post(
            self.endpoint,
            {
                **self.access,
                "action": "submit",
                "id": self.item.pk,
                "requestId": "first",
                "answers": json.dumps(
                    [{"question": self.question_id, "selected": [self.good]}]
                ),
                **kwargs,
            },
        )

    def test_year_library(self):
        url = self.url.split("?")[0]
        self.assertEqual(self.visitor.get(url).status_code, 401)
        self.assertEqual(
            self.client.post(url, {"action": "create", "title": "No class"}).status_code,
            400,
        )
        self.create(classes=json.dumps(["4A", "4B"]))
        library = self.client.get(url).json()
        self.assertEqual({s["classCode"] for s in library["sets"]}, {"4A", "4B"})
        self.assertEqual(len(library["bank"]), 1)
        self.client.force_login(get_user_model().objects.create_user("second"))
        self.assertEqual(self.client.get(url).json(), {"sets": [], "bank": []})
        AcademicYear.objects.create(
            teacher=get_user_model().objects.get(username="second"),
            start=2026, targets={"4A": 1}, schedule=[]
        )
        self.assertEqual(self.client.get(url).json(), {"sets": [], "bank": []})

    def test_repeat_and_retry(self):
        self.publish()
        first = self.submit().json()["sets"][0]
        self.assertEqual(first["latest"]["score"], 2)
        self.assertEqual(first["latest"]["answers"][0]["explanation"], "Two pairs")
        self.assertEqual(self.submit().json()["sets"][0]["attempts"], 1)
        again = self.submit(
            requestId="second",
            answers=json.dumps(
                [{"question": self.question_id, "selected": [self.bad]}]
            ),
        ).json()["sets"][0]
        self.assertEqual(again["latest"]["score"], 0)
        self.assertEqual(again["attempts"], 2)
        self.assertEqual(
            list(self.item.attempts.order_by("pk").values_list("score", flat=True)),
            [2, 0],
        )
        status = self.client.get(self.url).json()["sets"][0]
        self.assertEqual((status["attempts"], status["submitted"]), (2, 1))
        self.assertFalse(Assessment.objects.exists())

    def test_invalid_selections_leave_no_attempt(self):
        self.publish()
        for picks in (
            [],
            [self.good, self.good],
            [True],
            [self.bad, self.good],
            ["1"],
            [9999999],
            None,
        ):
            with self.subTest(picks=picks):
                payload = [{"question": self.question_id, "selected": picks}]
                self.assertEqual(
                    self.submit(answers=json.dumps(payload)).status_code, 400
                )
        for value in ("[]", "null", "broken"):
            self.assertEqual(self.submit(answers=value).status_code, 400)
        self.assertFalse(self.item.attempts.exists())

    def test_private_access(self):
        self.publish()
        public = self.visitor.post(self.endpoint, {"join": "join"}).json()["sets"][0]
        self.assertNotIn("questions", public)
        private = self.visitor.post(self.endpoint, self.access).json()["sets"][0]
        self.assertNotIn("latest", private)
        q = private["questions"][0]
        self.assertNotIn("explanation", q)
        self.assertNotIn("correct", q["options"][0])
        self.assertEqual(self.submit(token="").status_code, 403)
        self.assertEqual(
            self.submit(token=credential(self.other, self.other_student)).status_code,
            403,
        )
        self.assertEqual(
            self.submit(
                join="other", token=credential(self.other, self.other_student)
            ).status_code,
            404,
        )
        self.roster.join_code = "rotated"
        self.roster.save()
        self.assertEqual(self.submit().status_code, 404)
        self.assertEqual(self.visitor.get(self.url).status_code, 401)

    def test_expiry_and_close(self):
        self.publish()
        self.item.due_at = timezone.now() - timedelta(seconds=1)
        self.item.save()
        self.assertEqual(self.submit().status_code, 400)
        self.assertEqual(
            self.client.get(self.url).json()["sets"][0]["status"], "expired"
        )
        self.assertEqual(
            self.visitor.post(self.endpoint, self.access).json()["sets"][0]["status"],
            "expired",
        )
        self.assertEqual(
            self.client.post(self.url, {"action": "close", "id": self.item.pk}).json()[
                "sets"
            ][0]["status"],
            "closed",
        )
        self.assertEqual(self.submit().status_code, 400)

    def test_assign_multiple_classes_and_reuse_bank(self):
        result = self.create(classes='["4A","4B"]', dueAt="2099-05-12T10:00").json()
        self.assertCountEqual([s["classCode"] for s in result["sets"]], ["4A", "4B"])
        self.assertEqual(len(result["bank"]), 1)
        self.assertTrue(result["bank"][0]["options"][1]["correct"])
        self.assertEqual(PracticeSet.objects.first().due_at.hour, 3)
        self.item = self.roster.practice_sets.get()
        self.question_id = self.item.questions.get().pk
        self.good = self.item.questions.get().options.get(correct=True).pk
        self.assertEqual(self.submit().status_code, 200)
        totals = {
            s["classCode"]: s["submitted"]
            for s in self.client.get(self.url).json()["sets"]
        }
        self.assertEqual(totals, {"4A": 1, "4B": 0})

    def test_assessments_are_separate_and_expire(self):
        self.question["options"].extend([{"text":"5"}, {"text":"6"}])
        result = self.create(
            mode="assessment", classes='["4A","4B"]', dueAt="2099-01-02T13:00"
        )
        self.assertEqual(result.status_code, 400)
        self.assertFalse(Assessment.objects.exists())
        self.assertFalse(PracticeSet.objects.exists())
        result = self.create(mode="assessment", classes='["4A"]', dueAt="2099-01-02T13:00")
        self.assertEqual(result.status_code, 200)
        test = self.roster.assessment_set.get()
        test.due_at = timezone.now() - timedelta(seconds=1)
        test.save()
        response = self.visitor.post(
            "/api/attempts/", {**self.access, "id": test.pk, "action": "start"}
        )
        self.assertEqual(response.status_code, 400)
        self.assertFalse(test.attempts.exists())

    def test_invalid_input_is_atomic(self):
        for args in (
            {"classes": '["4A","4C"]'},
            {"classes": "[]"},
            {"classes": "null"},
            {"classes": '["4A","4A"]'},
            {"dueAt": "not-a-date"},
            {"dueAt": "2000-01-01T00:00"},
            {"questions": "[]"},
            {"questions": json.dumps([{"kind": "short_text", "prompt": "Why?"}])},
        ):
            self.assertEqual(self.create(**args).status_code, 400)
        self.other_student.active = False
        self.other_student.save()
        self.assertEqual(self.create(classes='["4A","4B"]').status_code, 400)
        self.assertFalse(PracticeSet.objects.exists())

    def test_history_is_private_newest_first_and_retry_safe(self):
        self.publish()
        self.submit()
        self.submit()
        other = self.roster.students.create(student_code="S2", display_name="Binh")
        token = credential(self.roster, other)
        self.submit(token=token, requestId="peer")
        result = self.submit(requestId="second", answers=json.dumps([
            dict(question=self.question_id, selected=[self.bad])
        ])).json()["sets"][0]
        history = result["history"]
        self.assertEqual([(r["attemptNo"], r["score"], r["maxScore"]) for r in history],
                         [(2, 0, 2), (1, 2, 2)])
        self.assertTrue(all(r["submittedAt"] and "answers" not in r for r in history))
        peer = self.visitor.post(self.endpoint, dict(self.access, token=token)).json()["sets"][0]
        self.assertEqual(len(peer["history"]), 1)
        self.assertEqual(peer["history"][0]["score"], 2)
        public = self.visitor.post(self.endpoint, {"join": "join"}).json()["sets"][0]
        self.assertNotIn("history", public)

    def test_bonus_presets_are_private_snapshots(self):
        url = "/api/years/2026/bonus-presets/"
        body = dict(action="save", name="Ôn   tập", bonusRules='[[0,"0,5"],[9,2]]')
        self.assertEqual(self.visitor.get(url).status_code, 401)
        preset = self.client.post(url, body).json()["presets"][0]
        self.assertEqual(self.client.post(url, {**body, "name":"ôn tập"}).status_code, 400)
        self.assertEqual(self.client.get(url.replace("2026","2027")).json()["presets"], [preset])
        self.visitor.force_login(get_user_model().objects.create_user("other_teacher"))
        self.assertEqual(self.visitor.get(url).json()["presets"], [])
        delete = dict(action="delete", id=preset["id"])
        self.assertEqual(self.visitor.post(url, delete).status_code, 404)
        self.assertEqual(self.create(bonus=1,bonusRules=json.dumps(preset["rules"]),
                                     classes='["4A","4B"]').status_code, 200)
        self.assertEqual(self.client.post(url, delete).json()["presets"], [])
        item = PracticeSet.objects.get(roster=self.roster)
        self.assertEqual(item.bonus_rules, [[0,0.5],[9,2]])
        change = dict(action="bonus", id=item.pk, bonus=1, bonusRules="[[5,3]]")
        self.assertEqual(self.client.post(self.url.replace("4A","4B"),change).status_code,404)
        self.assertEqual(self.visitor.post(self.url, change).status_code, 400)
        self.assertEqual(self.client.post(self.url,change).status_code,200)
        item.refresh_from_db()
        self.assertEqual(item.bonus_rules, [[5,3]])
        self.assertEqual(PracticeSet.objects.get(roster=self.other).bonus_rules, preset["rules"])

    def test_invalid_bonus_does_not_publish(self):
        for rules in ["not-json","[]","null","{}","[[1]]","[[true,1]]","[[1,0]]","[[-1,2]]",
                      "[[11,5]]","[[2,1],[2,2]]","[[4,1],[5,1]]","[[2,1.001]]","[[1,NaN]]"]:
            with self.subTest(rules=rules):
                self.assertEqual(self.create(bonus=1,bonusRules=rules).status_code,400)
        self.assertFalse(PracticeSet.objects.exists())

    def test_assign_custom_rules_from_bank(self):
        self.publish()
        body = dict(action="assign", mode="practice", id=self.item.pk, bonus=1, bonusRules="[[0,0.25]]")
        self.assertEqual(self.client.post(self.url.replace("4A","4B"),body).status_code,200)
        self.assertEqual(PracticeSet.objects.get(roster=self.other).bonus_rules, [[0,0.25]])
