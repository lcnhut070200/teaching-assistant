from io import BytesIO
import json

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.utils import timezone
from openpyxl import load_workbook

from .classroom import credential
from .models import AcademicYear, Assessment, Homeroom, OralEntry, StudentRoster


class NotebookTests(TestCase):
    base = "/api/years/2026/"
    day = "2026-09-07"
    url = base + "notebook/?class=4A&date=" + day

    def setUp(self):
        user = get_user_model().objects.create_user("teacher")
        self.client.force_login(user)
        self.year = AcademicYear.objects.create(
            start=2026, teacher=user, schedule=[], targets={"4A": 1, "4B": 1}
        )
        self.roster = StudentRoster.objects.create(year=self.year, class_code="4A", join_code="synthetic")
        self.other = StudentRoster.objects.create(year=self.year, class_code="4B")
        self.other_student = self.other.students.create(student_code="A", display_name="An")
        self.a = self.roster.students.create(student_code="A", display_name="=2+2")
        self.b = self.roster.students.create(student_code="B", display_name="Bình")
        self.item = self.roster.practice_sets.create(
            title="Practice", bonus_enabled=True, status="published"
        )

    def post(self, action, **params):
        return self.client.post(self.url, dict(action=action, roster=self.roster.pk, **params))

    def data(self):
        return self.client.get(self.url).json()

    def test_subject_teacher_draw_reload_skip_and_correct(self):
        self.assertEqual(self.post("draw", round=1, student=self.a.pk).status_code, 200)
        entry = self.data()["pending"]
        self.assertEqual(self.data()["pending"], entry)
        self.assertEqual(self.post("draw", round=1).status_code, 409)
        self.assertEqual(
            self.post("record", id=entry["id"], revision=0, result="ready", score="8,5").status_code, 200
        )
        self.assertEqual(self.data()["students"][0]["history"][0]["score"], 8.5)
        self.assertEqual(self.post("record", id=entry["id"], revision=0, result="skip").status_code, 409)
        self.assertEqual(
            self.post("record", id=entry["id"], revision=1, result="unready").status_code, 200
        )
        self.assertEqual(self.data()["students"][0]["unready"], 1)
        self.assertEqual(self.post("draw", round=1, student=self.a.pk).status_code, 400)
        self.assertEqual(self.post("next", round=1).status_code, 400)
        self.assertEqual(self.post("draw", round=1).status_code, 200)
        pending = self.data()["pending"]
        self.assertEqual(pending["student"], self.b.pk)
        self.assertEqual(
            self.post("record", id=pending["id"], revision=0, result="skip").status_code, 200
        )
        self.assertEqual(self.post("next", round=1).status_code, 200)
        self.assertEqual(self.data()["round"], 2)
        self.assertIsNone(self.client.get(self.url.replace(self.day, "2026-09-08")).json()["pending"])

    def test_no_cross_class_or_teacher(self):
        self.assertEqual(Client().get(self.url).status_code, 401)
        self.assertEqual(self.post("draw", round=1, student=self.other_student.pk).status_code, 400)
        entry = OralEntry.objects.create(student=self.other_student, day=self.day)
        self.assertEqual(self.post("record", id=entry.pk, revision=0, result="ready").status_code, 409)
        self.assertIsNone(self.data()["pending"])
        self.client.force_login(get_user_model().objects.create_user("other"))
        self.assertEqual(self.client.get(self.url + "&xlsx=1").status_code, 400)
        self.assertEqual(self.post("draw", round=1).status_code, 400)
        self.assertEqual(OralEntry.objects.count(), 1)

    def test_different_homeroom_owner(self):
        teacher = get_user_model().objects.create_user("different")
        Homeroom.objects.create(roster=self.roster, teacher=teacher)
        self.assertEqual(self.client.get(self.url).status_code, 403)
        self.assertEqual(self.client.get(self.url + "&xlsx=1").status_code, 403)
        self.assertEqual(self.post("attendance", changes="{}").status_code, 403)

    def test_attendance_corrections_and_filtering(self):
        mark = self.roster.homeroom_attendance.create(
            student=self.a, date=self.day, status="late", note="private"
        )
        changes = json.dumps({self.a.pk: ["late", "excused"], self.b.pk: ["", "present"]})
        self.assertEqual(self.post("attendance", changes=changes).status_code, 200)
        self.assertEqual(self.post("attendance", changes=changes).status_code, 409)
        mark.refresh_from_db()
        self.assertEqual((mark.note, mark.changes.count()), ("private", 1))
        self.assertNotIn("private", str(self.data()))
        self.assertEqual(self.data()["available"], [self.b.pk])
        self.post("draw", round=1)
        self.assertEqual(
            self.post("record", id=self.data()["pending"]["id"], revision=0, result="absent").status_code,
            200,
        )
        self.assertEqual(self.data()["eligible"], 0)
        self.assertEqual(self.post("next", round=1).status_code, 400)
        self.assertEqual(self.data()["students"][1]["attendance"], "present")

    def test_pending_and_school_year_guards(self):
        for day in ("2026-07-31", "2027-08-01"):
            self.assertEqual(self.client.get(self.url.replace(self.day, day)).status_code, 400)
        self.post("draw", round=1, student=self.a.pk)
        changes = json.dumps({self.a.pk: ["", "absent"], self.b.pk: ["", "present"]})
        self.assertEqual(self.post("attendance", changes=changes).status_code, 400)
        self.assertFalse(self.roster.homeroom_attendance.exists())
        entry = self.data()["pending"]["id"]
        self.assertEqual(self.post("record", id=entry, revision=0, result="skip").status_code, 200)
        self.assertEqual(self.post("attendance", changes=changes).status_code, 200)

    def test_invalid_score_date_and_entry(self):
        self.assertEqual(self.client.get(self.url.replace(self.day, "2026-02-31")).status_code, 400)
        self.post("draw", round=1)
        entry = self.data()["pending"]["id"]
        self.assertEqual(
            self.post("record", id=entry, revision=0, result="ready", note="a\x01b").status_code, 400
        )
        for score in ("-1", "10.1", "1.25", "NaN", "12"):
            self.assertEqual(
                self.post("record", id=entry, revision=0, result="ready", score=score).status_code, 400
            )
        self.assertEqual(self.post("record", id=entry, revision=0, result="UNKNOWN").status_code, 400)
        self.assertEqual(
            self.post("record", id=entry, revision=0, result="skip", score=1).status_code, 400
        )
        self.assertIsNotNone(self.data()["pending"])

    def test_rewards_normalized_and_reversible(self):
        def bonus():
            return self.data()["students"][0]["bonus"]

        self.item.attempts.create(student=self.a, score=10, max_score=10)
        self.assertEqual(bonus(), 0)
        for n, d, expected in [(4, 10, 0), (1, 2, 1), (79, 100, 1), (4, 5, 2), (10, 10, 2), (2, 10, 2)]:
            self.item.attempts.create(student=self.a, score=n, max_score=d, submitted=timezone.now())
            self.assertEqual(bonus(), expected)
        self.assertEqual(self.data()["students"][1]["bonus"], 0)
        stats = self.client.get(self.base + f"practice/{self.item.pk}/stats/").json()
        self.assertEqual(next(r for r in stats["students"] if r["code"] == "A")["bonus"], 2)
        item = self.roster.practice_sets.create(title="Second", bonus_enabled=True, status="closed")
        item.attempts.create(student=self.a, score=6, max_score=10, submitted=timezone.now())
        self.assertEqual(bonus(), 3)
        for enabled, expected in [(0, 1), (1, 3), (1, 3)]:
            body = dict(id=self.item.pk, action="bonus", bonus=enabled)
            result = self.client.post(self.base + "practice/", body).json()
            if "impact" in result:
                body["confirmation"] = result["confirmation"]
                result = self.client.post(self.base + "practice/", body).json()
            self.assertIn("sets", result)
            self.assertEqual(bonus(), expected)
        for pupil, expected in [(None, None), (self.a, 2), (self.b, 0)]:
            response = Client().post(
                "/api/practice-attempts/",
                dict(join="synthetic", token=credential(self.roster, pupil) if pupil else ""),
            )
            self.assertEqual(
                next(s for s in response.json()["sets"] if s["id"] == self.item.pk).get("bonus"), expected
            )

    def test_real_submissions_reward_only_improvement(self):
        questions = []
        for i, points in enumerate((5, 3, 2), 1):
            q = self.item.questions.create(position=i, prompt=str(i), points=points, kind="single_choice")
            yes = q.options.create(position=1, text="Yes", correct=True)
            no = q.options.create(position=2, text="No", correct=False)
            questions.append((q, yes, no))
        for key, count, expected in [("one", 1, 1), ("one", 3, 1), ("two", 2, 2), ("three", 0, 2)]:
            answers = [
                {"question": q.pk, "selected": [(yes if i < count else no).pk]}
                for i, (q, yes, no) in enumerate(questions)
            ]
            data = dict(
                join="synthetic",
                token=credential(self.roster, self.a),
                action="submit",
                requestId=key,
                id=self.item.pk,
                answers=json.dumps(answers),
            )
            response = Client().post("/api/practice-attempts/", data)
            self.assertEqual(response.status_code, 200, response.content)
            self.assertEqual(response.json()["sets"][0]["bonus"], expected)
            self.assertEqual(self.data()["students"][0]["bonus"], expected)
        self.assertEqual(self.item.attempts.count(), 3)

    def test_archived_and_inactive(self):
        self.a.active = False
        self.a.save()
        self.assertEqual(self.data()["available"], [self.b.pk])
        self.roster.class_code = None
        self.roster.archived_code = "4A"
        self.roster.archived_at = timezone.now()
        self.roster.save()
        self.assertEqual(self.client.get(self.url).status_code, 404)
        other = StudentRoster.objects.create(year=self.year, class_code="4A")
        other.students.create(student_code="A", display_name="Other")
        self.assertEqual(self.post("draw", round=1).status_code, 409)

    def test_workbook_and_exam_retake(self):
        OralEntry.objects.create(student=self.a, day=self.day, result="ready", note="=1+2")
        exam = Assessment.objects.create(roster=self.roster, title="Test", status="closed")
        for attempt_no in (1, 2):
            exam.attempts.create(
                student=self.a,
                submitted=timezone.now(),
                attempt_no=attempt_no,
                score=attempt_no,
                max_score=2,
                status="submitted",
            )
        self.assertEqual([e["score"] for e in self.data()["students"][0]["exams"]], [2])
        book = load_workbook(BytesIO(self.client.get(self.url + "&xlsx=1").content))
        self.assertEqual(len(book.sheetnames), 5)
        self.assertEqual(book["Tổng hợp"]["C2"].data_type, "s")
        self.assertEqual(book["Trả bài"]["H2"].data_type, "s")
        self.assertEqual(book["Đề thi"]["E2"].value, 2)
        self.assertEqual(book["Điểm danh"]["D2"].value.date().isoformat(), self.day)

    def test_question_bank(self):
        q = self.item.questions.create(prompt="Synthetic question", position=1, kind="single_choice")
        q.options.create(text="Answer", position=1, correct=True)
        path = self.base + "questions/"
        self.assertEqual(self.client.get(path).json()["questions"][0]["correct"], [0])
        self.assertNotIn("Bình", str(self.client.get(path).json()))
        test = Assessment.objects.create(roster=self.other, title="Exam", status="closed")
        test.questions.create(position=1, prompt="Essay", kind="short_text")
        older = AcademicYear.objects.create(
            start=2025, teacher=self.year.teacher, targets={"3B": 1}, schedule=[]
        )
        room = StudentRoster.objects.create(year=older, class_code="3B")
        room.practice_sets.create(title="Previous", status="published").questions.create(
            position=1, prompt="Past", kind="single_choice"
        )
        copy = test.questions.create(position=2, prompt=q.prompt, kind=q.kind)
        copy.options.create(text="Answer", position=1, correct=True)
        result = self.client.get(path).json()["questions"]
        self.assertEqual(len(result), 2)
        self.assertEqual({s["code"] for s in result[0]["sources"]}, {"4A", "4B"})
        past = self.client.get(path.replace("2026", "2025")).json()["questions"]
        self.assertEqual([q["prompt"] for q in past], ["Past"])
        self.assertEqual(Client().get(path).status_code, 401)
        self.client.force_login(get_user_model().objects.create_user("second"))
        self.assertEqual(self.client.get(path).json()["questions"], [])

    def test_custom_rewards_preview_recheck_and_export(self):
        url = self.base + "practice/"
        item = self.client.get(url).json()["sets"][0]
        body = dict(id=self.item.pk, action="bonus", bonus=1, revision=item["bonusRevision"],
                    bonusRules='[[0,"0,5"],[6,1.25],[10,3]]')
        self.item.attempts.create(student=self.a, score=9, max_score=10, submitted=timezone.now())
        self.item.attempts.create(student=self.a, score=10, max_score=10)
        preview = self.client.post(url, body).json()
        self.assertEqual([(x["before"], x["after"]) for x in preview["impact"]], [(2, 1.25)])
        self.item.attempts.create(student=self.b, score=0, max_score=4, submitted=timezone.now())
        body["confirmation"] = preview["confirmation"]
        updated = self.client.post(url, body).json()
        self.assertEqual(len(updated["impact"]), 2)
        self.assertEqual([p["bonus"] for p in self.data()["students"]], [2, 0])
        body["confirmation"] = updated["confirmation"]
        self.assertIn("sets", self.client.post(url, body).json())
        self.assertEqual(self.client.post(url, {**body, "bonus": 0}).status_code, 409)
        self.assertEqual([p["bonus"] for p in self.data()["students"]], [1.25, 0.5])
        self.assertEqual(self.item.attempts.filter(student=self.a, submitted__isnull=False).get().score, 9)
        stats = self.base + f"practice/{self.item.pk}/stats/"
        sheet = load_workbook(BytesIO(self.client.get(stats + "?download=1").content))["Tiến bộ"]
        self.assertEqual({r[1]:r[9] for r in list(sheet.values)[1:]}, {"A":1.25, "B":0.5})
        book = load_workbook(BytesIO(self.client.get(self.url + "&xlsx=1").content))
        self.assertEqual(book["Tổng hợp"]["F2"].value, 1.25)
        self.assertEqual(book["Ôn tập"]["G2"].value, 1.25)
        pupil = Client().post("/api/practice-attempts/", dict(join="synthetic", token=credential(self.roster, self.a)))
        self.assertEqual(pupil.json()["sets"][0]["bonus"], 1.25)
        self.assertEqual(pupil.json()["sets"][0]["bonusRules"][0], [0, 0.5])
        public = Client().post("/api/practice-attempts/", dict(join="synthetic")).json()["sets"][0]
        self.assertNotIn("bonusRules", public)
        self.assertNotIn("bonus", public)

    def test_bonus_precision_and_completion(self):
        self.item.bonus_rules = [[0, 0.1], [6.67, 1.5]]
        self.item.save()
        second = self.roster.practice_sets.create(
            title="Second", status="closed", bonus_enabled=True, bonus_rules=[[0, 0.2]]
        )
        for practice in (self.item, second):
            practice.attempts.create(student=self.a, score=2, max_score=3, submitted=timezone.now())
            practice.attempts.create(student=self.b, score=1, max_score=1)
        self.assertEqual([p["bonus"] for p in self.data()["students"]], [0.3, 0])
        for score in [667, 0, 999]:
            self.item.attempts.create(student=self.a, score=score, max_score=1000, submitted=timezone.now())
            self.assertEqual(self.data()["students"][0]["bonus"], 1.7)
