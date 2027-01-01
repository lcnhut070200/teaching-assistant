from io import StringIO

from django.core.management import call_command
from django.test import Client, TestCase

from .models import Invitation


class AccountsTest(TestCase):
    def test_school_profile_is_private_optional_and_validated(self):
        from django.contrib.auth import get_user_model
        path = "/api/session/"
        teacher = get_user_model().objects.create_user("teacher")
        other = get_user_model().objects.create_user("other")
        self.client.force_login(teacher)
        data = dict(action="profile", displayName="An", locality=" Xã A ", school=" Trường B ")
        self.assertEqual(self.client.post(path, data).json()["school"], "Trường B")
        self.assertEqual(self.client.post(path, data | {"locality": "x"*151}).status_code, 400)
        self.assertEqual(self.client.post(path, {"action":"profile","displayName":"Bình"}).json()["locality"], "Xã A")
        self.client.force_login(other)
        self.assertEqual(self.client.get(path).json()["school"], "")
        self.client.force_login(teacher)
        self.assertEqual(self.client.post(path, data | {"school":"", "locality":""}).json()["school"], "")

    def test_invite_and_session(self):
        output = StringIO()
        call_command("invite", uses=1, stdout=output)
        client = Client(enforce_csrf_checks=True)
        path = "/api/session/"
        self.assertIsNone(client.get(path).json()["user"])
        data = dict(
            action="register",
            username="teacher",
            code=output.getvalue().strip(),
            password="Test-only-183592!",
            consent="2027-01-01.2",
        )
        self.assertEqual(client.post(path, data).status_code, 403)

        def post(**changes):
            return client.post(
                path, data | changes, HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value
            )

        self.assertEqual(post(code="invalid").json()["field"], "code")
        self.assertEqual(post(username="bad name").json()["field"], "username")
        self.assertEqual(post(password="123").json()["field"], "password")
        self.assertEqual(post().json()["user"], "teacher")
        invitation = Invitation.objects.get()
        self.assertEqual(invitation.terms_version, "2027-01-01.2")
        self.assertIsNotNone(invitation.terms_accepted_at)
        self.assertEqual(invitation.accepted_by.username, "teacher")
        del data["consent"]
        self.assertIsNone(post(action="logout").json()["user"])
        self.assertEqual(post(username="another", consent="2027-01-01.2").json()["field"], "code")
        self.assertEqual(post(action="login").json()["user"], "teacher")

    def test_registration_requires_consent(self):
        output = StringIO()
        call_command("invite", stdout=output)
        data = dict(action="register", username="teacher", code=output.getvalue().strip(),
                    password="Test-only-183592!")
        for fields in ({}, {"consent": "on"}, {"consent": "2026-01-01"}):
            with self.subTest(fields=fields):
                response = self.client.post("/api/session/", data | fields)
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.json()["field"], "consent")
        invitation = Invitation.objects.get()
        self.assertFalse(invitation.used)
        self.assertIsNone(invitation.terms_accepted_at)
        self.assertIsNone(invitation.terms_version)
        self.assertIsNone(invitation.accepted_by_id)


class PlansTest(TestCase):
    def setUp(self):
        from django.contrib.auth import get_user_model

        self.teacher = get_user_model().objects.create_user("first")
        self.other = get_user_model().objects.create_user("second")
        self.client.force_login(self.teacher)
        self.url = "/api/years/2026/weeks/14/"
        self.base = "/api/years/2026/"
        self.setup = dict(
            school="School",
            name="Teacher",
            schedule='[[0,0,1,"4A"],[1,0,2,"4A"],[2,0,3,"4A"],[3,0,4,"4A"]]',
        )

    def test_private_drafts(self):
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.assertEqual(self.client.post(self.base, self.setup).status_code, 200)
        data = dict(monday="2026-12-07", notes="saved", schedule=self.setup["schedule"])
        self.assertEqual(self.client.post(self.url, data).status_code, 200)
        self.client.force_login(self.other)
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.assertEqual(self.client.post(self.base, self.setup).status_code, 200)
        self.assertEqual(self.client.get(self.url).json()["notes"], "")
        self.client.force_login(self.teacher)
        self.assertEqual(self.client.get(self.url).json()["notes"], "saved")
        self.assertEqual(
            self.client.get(self.url.replace("14", "15")).json()["notes"], ""
        )
        self.client.logout()
        self.assertEqual(self.client.get(self.url).status_code, 401)

    def test_invalid_schedule_and_date(self):
        for value in (
            "[]",
            "null",
            "bad",
            self.setup["schedule"].replace("[1,0,2", "[0,0,1"),
        ):
            self.assertEqual(
                self.client.post(
                    self.base, self.setup | dict(schedule=value)
                ).status_code,
                400,
            )
        self.client.post(self.base, self.setup)
        self.assertEqual(
            self.client.post(
                self.url, self.setup | dict(monday="2026-12-08")
            ).status_code,
            400,
        )

    def test_reject_invalid_files(self):
        self.client.post(self.base, self.setup)
        for kind in ["ppct", "unit", "template"]:
            f = StringIO("invalid")
            f.name = "invalid.docx" if kind == "template" else "invalid.pdf"
            self.assertEqual(
                self.client.post(
                    self.base + "materials/", dict(kind=kind, file=f)
                ).status_code,
                400,
            )

    def test_grade_four_sources(self):
        import csv
        import json
        from io import BytesIO
        from pathlib import Path

        from django.conf import settings
        from django.test import override_settings
        from docx import Document

        from .report import DAYS

        root = settings.BASE_DIR.parent
        data = root / "data/hoclieu/grade-4"
        template = next(
            (
                p
                for p in (root / "samples").glob("Week 14 - Teaching Plan - *.docx")
                if "Grade" not in p.name
            ),
            None,
        )
        if not template or not (data / "PPCT.pdf").exists():
            self.skipTest("Local teacher fixtures unavailable")
        with (root / "poc/grade4-schedule.csv").open(encoding="utf-8-sig") as f:
            rows = [
                [DAYS.index(d), int(s == "Chiều"), int(n), c]
                for d, s, n, c in list(csv.reader(f))[1:]
            ]
        schedule = json.dumps(rows)
        self.client.post(self.base, self.setup | dict(schedule=schedule))

        def upload(kind, path):
            with path.open("rb") as f:
                response = self.client.post(
                    self.base + "materials/", dict(kind=kind, file=f)
                )
            self.assertEqual(response.status_code, 200, response.content)

        with override_settings(
            STORAGES={
                "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"}
            }
        ):
            upload("ppct", data / "PPCT.pdf")
            upload("unit", data / "Unit 9.pdf")
            self.assertEqual(self.client.get(self.url).json()["missing"], [8])
            self.assertEqual(
                self.client.post(
                    self.url + "exports/", {"mode": "default"}
                ).status_code,
                400,
            )
            upload("unit", data / "Unit 8.pdf")
            for mode in ["default", "template"]:
                if mode == "template":
                    upload("template", template)
                for week in [14, 15]:
                    path = self.url.replace("14", str(week))
                    response = self.client.post(
                        path,
                        dict(
                            monday="2026-12-07" if week == 14 else "2026-12-14",
                            schedule=schedule,
                            notes="keep",
                        ),
                    )
                    self.assertEqual(
                        [x[0] for x in response.json()["lessons"]],
                        list(range(week * 4 - 3, week * 4 + 1)),
                    )
                    result = self.client.post(path + "exports/", dict(mode=mode))
                    self.assertEqual(result.status_code, 202, result.content)
                    url = result.json()["url"]
                    call_command("process_exports", "--once")
                    self.client.force_login(self.other)
                    self.assertEqual(self.client.get(url).status_code, 404)
                    self.client.force_login(self.teacher)
                    result = self.client.get(url)
                    self.assertTrue(result.streaming, getattr(result, "content", None))
                    doc = Document(BytesIO(b"".join(result.streaming_content)))
                    self.assertEqual(
                        sum(p.text.startswith("Lesson ") for p in doc.paragraphs), 4
                    )
                    table = doc.tables[int(mode == "default")]
                    self.assertEqual(
                        sum(r.cells[3].text in ("4C1", "4C2") for r in table.rows), 8
                    )
                    self.assertTrue(
                        any(
                            {True, False}
                            <= {run.bold for run in p.runs if run.text.strip()}
                            for table in doc.tables
                            for row in table.rows
                            for cell in row.cells
                            for p in cell.paragraphs
                            if "Step " in p.text
                        )
                    )
                    # The Week 14 school model omits the optional crossword
                    # appendix. The default report keeps both images and keys.
                    expected = 2 if mode == "default" and week == 14 else 0
                    if mode == "template" and week == 14:
                        reference = Document(template)
                        self.assertEqual(len(reference.inline_shapes), 0)
                        self.assertNotIn("ACROSS", " ".join(
                            reference._element.body.xpath(".//w:t/text()")
                        ).upper())
                    self.assertEqual(len(doc.inline_shapes), expected)
                    self.assertEqual(sum(p.text == "Key" for p in doc.paragraphs), expected)
                    self.assertEqual(self.client.get(path).json()["notes"], "keep")

    def test_thirty_slots_and_weekly_roster(self):
        import json

        targets = {
            "1A": 2,
            "2A": 2,
            "3A": 4,
            "4A": 4,
            "4B": 4,
            "5A": 4,
            "5B": 4,
            "1B": 2,
            "3B": 4,
        }
        classes = [cls for cls, n in targets.items() for _ in range(n)]
        rows = [[i % 5, i // 25, i // 5 % 5 + 1, c] for i, c in enumerate(classes)]
        data = self.setup | dict(targets=json.dumps(targets), schedule=json.dumps(rows))
        self.assertEqual(self.client.post(self.base, data).json()["targets"], targets)
        week = dict(monday="2026-12-07", schedule=data["schedule"])
        self.assertEqual(len(self.client.post(self.url, week).json()["schedule"]), 30)
        for slots in (
            rows[:-1],
            rows[2:],
            rows + [[5, 0, 1, "4A"]],
            rows + [[0, 0, 1, "4B"]],
        ):
            self.assertEqual(
                self.client.post(
                    self.url, week | dict(schedule=json.dumps(slots))
                ).status_code,
                400,
            )
        self.assertEqual(self.client.post(self.base, self.setup).status_code, 200)
        self.assertEqual(self.client.get(self.url).json()["targets"], targets)
        self.assertEqual(
            self.client.get(self.url.replace("14", "15")).json()["targets"], {"4A": 4}
        )
        self.assertEqual(self.client.post(self.url, week).status_code, 200)

    def test_export_snapshot_only_includes_grade_four_and_tracks_changes(self):
        import json
        from .models import AcademicYear, Material, Export

        rows = json.loads(self.setup["schedule"]) + [[4, 0, 2, "2A"], [4, 1, 3, "2A"]]
        fields = dict(
            schedule=json.dumps(rows[::-1]), targets=json.dumps({"4A": 4, "2A": 2})
        )
        self.client.post(self.base, self.setup | fields)
        self.assertEqual(self.client.get(self.base).json()["schedule"], rows[::-1])
        year = AcademicYear.objects.get(teacher=self.teacher)
        lessons = [[i, 8, 1, 1, 3, 1] for i in range(4)]
        Material.objects.create(
            year=year, key="ppct", source="example.pdf", curriculum={"14": lessons}
        )
        unit = Material.objects.create(year=year, key="unit-8", source="unit.pdf")
        self.client.post(self.url, fields | dict(monday="2026-12-07"))
        self.assertEqual(self.client.get(self.url).json()["schedule"], rows[::-1])
        endpoint = self.url + "exports/"
        self.assertEqual(
            self.client.post(endpoint, dict(mode="default")).status_code, 202
        )
        frozen = Export.objects.get().snapshot
        self.assertEqual(frozen["data"]["schedule"], rows[:4])
        self.assertTrue(self.client.get(endpoint).json()["items"][0]["current"])
        unit.source = "other.pdf"
        unit.save()
        self.assertFalse(self.client.get(endpoint).json()["items"][0]["current"])
        self.assertEqual(Export.objects.get().snapshot, frozen)

    def test_library_before_setup(self):
        from django.core.files.uploadedfile import SimpleUploadedFile
        from django.test import override_settings
        from unittest.mock import patch
        from .models import AcademicYear

        files = self.base + "materials/"

        def upload():
            return self.client.post(
                files, dict(kind="ppct", file=SimpleUploadedFile("test.pdf", b"test"))
            )

        self.assertEqual(upload().status_code, 400)
        self.assertFalse(AcademicYear.objects.exists())
        with (
            override_settings(
                STORAGES={
                    "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"}
                }
            ),
            patch("plans.views.identify", return_value=("ppct", {})),
        ):
            self.assertEqual(upload().status_code, 200)
        expected = {"ppct": "test.pdf"}
        self.assertEqual(
            self.client.get(self.base).json(),
            {
                "year": None,
                "homeroomClass": "",
                "availableClasses": [],
                "savedYears": [],
                "archivedYears": {}, "yearArchived": False, "calendarRevision": 0,
                "calendar": None, "suggestedWeek": None,
                "studentCounts": {},
                "files": expected,
                "filesByGrade": {"4": expected},
                "draftGrades": {},
                "firstMonday": None,
            },
        )
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.assertEqual(self.client.post(self.url, self.setup).status_code, 404)
        self.assertEqual(
            self.client.post(self.url + "exports/", {"mode": "default"}).status_code,
            404,
        )
        self.assertEqual(self.client.get("/api/years/2027/").json()["files"], {})
        self.client.force_login(self.other)
        self.assertEqual(self.client.get(self.base).json()["files"], {})
        self.client.force_login(self.teacher)
        self.assertEqual(
            self.client.post(self.base, self.setup).json()["files"], expected
        )
        self.assertEqual(self.client.get(self.url).status_code, 200)
        self.assertEqual(AcademicYear.objects.count(), 1)

    def test_grade_schedule_isolation_and_new_conflict(self):
        import json
        from .models import AcademicYear, Material

        four = json.loads(self.setup["schedule"])
        one = [[4, 0, 2, "1A"], [4, 0, 3, "1A"]]
        fields = self.setup | dict(
            schedule=json.dumps(four + one),
            targets=json.dumps({"4A": 4, "1A": 2}),
        )
        self.client.post(self.base, fields)
        path = self.url + "?grade=1"
        info = self.client.get(path).json()
        self.assertEqual(info["schedule"], one)
        self.assertEqual(info["blocked"], four)
        self.assertEqual(info["targets"], {"1A": 2})
        monday = "2026-12-07"
        self.assertEqual(
            self.client.post(
                path,
                dict(monday=monday, schedule=json.dumps([[0, 0, 1, "1A"], one[1]])),
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                path, dict(monday=monday, schedule=json.dumps(four))
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                path, dict(monday=monday, schedule=json.dumps(one), notes="only 1")
            ).status_code,
            200,
        )
        other = self.client.get(self.url + "?grade=4").json()
        self.assertFalse(other["saved"])
        self.assertEqual(other["notes"], "")
        self.assertEqual(self.client.get(self.base).json()["draftGrades"], {"14": [1]})
        year = AcademicYear.objects.get(teacher=self.teacher)
        Material.objects.create(
            year=year,
            key="ppct",
            grade=1,
            source="1.pdf",
            curriculum={"14": [[27, 7, 1, 1, 2, 1], [28, 7, 2, 3, 5, 2]]},
        )
        Material.objects.create(year=year, key="unit-7", grade=4, source="4.pdf")
        endpoint = self.url + "exports/?grade=1"
        self.assertEqual(self.client.get(path).json()["missing"], [7])
        self.assertEqual(
            self.client.post(endpoint, {"mode": "default"}).status_code, 400
        )
        Material.objects.create(year=year, key="unit-7", grade=1, source="one.pdf")
        self.assertEqual(
            self.client.post(endpoint, {"mode": "default"}).status_code, 202
        )
        self.assertEqual(
            self.client.get(self.url + "exports/?grade=4").json()["items"], []
        )
        four[0] = [4, 0, 2, "4A"]
        self.client.post(
            self.base,
            fields | dict(schedule=json.dumps(four + [[0, 0, 1, "1A"], one[1]])),
        )
        self.assertEqual(self.client.get(path).json()["schedule"], one)
        self.assertEqual(
            self.client.post(endpoint, {"mode": "default"}).status_code, 400
        )
        for grade in ("6", "0", "-1", "all", ""):
            self.assertEqual(
                self.client.get(self.url + "?grade=" + grade).status_code, 400
            )

    def test_grade_libraries_share_one_template(self):
        from unittest.mock import patch
        from django.test import override_settings
        from django.core.files.uploadedfile import SimpleUploadedFile
        from .models import Material

        with override_settings(
            STORAGES={
                "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"}
            }
        ):
            for grade in (1, 2):
                for kind, key, ext in (
                    ("unit", "unit-7", "pdf"),
                    ("template", "template", "docx"),
                ):
                    with patch(
                        "plans.views.identify", return_value=(key, {})
                    ) as identify:
                        upload = SimpleUploadedFile(f"{grade}.{ext}", b"data")
                        response = self.client.post(
                            self.base + "materials/",
                            dict(kind=kind, grade=grade, file=upload),
                        )
                        self.assertEqual(response.status_code, 200, response.content)
                        identify.assert_called_once_with(kind, b"data", grade)
        info = self.client.get(self.base).json()
        self.assertEqual(
            info["filesByGrade"], {"1": {"unit-7": "1.pdf"}, "2": {"unit-7": "2.pdf"}}
        )
        self.assertEqual(info["files"], {"template": "2.docx"})
        self.assertEqual(Material.objects.filter(grade__isnull=True).count(), 1)


class TemplateScheduleTest(TestCase):
    def test_inserts_period_before_afternoon_and_appends_saturday(self):
        from docx import Document
        from .report import ensure_schedule_rows

        table = Document().add_table(rows=1, cols=6)
        for values in [
            ("Thứ hai", "Sáng", "1"),
            ("Thứ hai", "Sáng", "3"),
            ("Thứ hai", "Chiều", "1"),
            ("Thứ sáu", "", ""),
        ]:
            for cell, value in zip(table.add_row().cells, values):
                cell.text = value
        table.cell(1, 0).merge(table.cell(3, 0)).text = "Thứ hai"
        table.cell(1, 1).merge(table.cell(2, 1)).text = "Sáng"
        required = [
            ("Thứ hai", "Sáng", "2"),
            ("Thứ sáu", "Sáng", "4"),
            ("Thứ sáu", "Sáng", "5"),
            ("Thứ sáu", "Chiều", "1"),
            ("Thứ bảy", "Chiều", "3"),
        ]
        ensure_schedule_rows(table, required)
        ensure_schedule_rows(table, required)
        result = [tuple(c.text for c in r.cells[:3]) for r in table.rows[1:]]
        self.assertEqual(
            result,
            [
                ("Thứ hai", "Sáng", "1"),
                ("Thứ hai", "Sáng", "2"),
                ("Thứ hai", "Sáng", "3"),
                ("Thứ hai", "Chiều", "1"),
                *required[1:],
            ],
        )
        self.assertIs(table.cell(5, 0)._tc, table.cell(7, 0)._tc)
        self.assertIs(table.cell(5, 1)._tc, table.cell(6, 1)._tc)
        self.assertIsNot(table.cell(5, 1)._tc, table.cell(7, 1)._tc)

    def test_friday_slots_in_week_fifteen_template(self):
        self.check_friday_slots("Week 15 *Grade 4 - Template.docx", "Từ ngày 07/12/2026 – 11/12/2026")

    def test_friday_slots_in_week_fourteen_template(self):
        self.check_friday_slots("Week 14 - Teaching Plan - *.docx", "Từ ngày 07/12/2026- 11/12/2026")

    def check_friday_slots(self, pattern, expected_dates):
        from datetime import date
        from types import SimpleNamespace
        from django.conf import settings
        from docx import Document
        from .report import render, identify, template_parts

        root = settings.BASE_DIR.parent
        template = next((root / "samples").glob(pattern), None)
        data = root / "data/hoclieu/grade-4"
        if not template or not all(
            (data / name).exists() for name in ("PPCT.pdf", "Unit 8.pdf", "Unit 9.pdf")
        ):
            self.skipTest("Local template and lesson fixtures unavailable")
        _, weeks = identify("ppct", (data / "PPCT.pdf").read_bytes())
        draft = dict(
            week=14,
            monday=date(2026, 12, 7),
            lessons=weeks["14"],
            schedule=[
                [3, 0, 3, "4A"],
                [3, 0, 4, "4A"],
                [4, 0, 4, "4A"],
                [4, 0, 5, "4A"],
            ],
        )
        stream = render(
            SimpleNamespace(start=2026),
            draft,
            {n: (data / f"Unit {n}.pdf").read_bytes() for n in (8, 9)},
            template.read_bytes(),
        )
        doc = Document(stream)
        table, sign, heading, _, dates, _ = template_parts(doc)
        self.assertIn("TUẦN 14", heading.text)
        self.assertEqual(dates.text, expected_dates)
        self.assertIn("Duyệt của Tổ trưởng", sign.cell(1, 0).text)
        rows = [r for r in table.rows[1:] if r.cells[3].text.strip()]
        self.assertEqual(len(rows), 4)
        self.assertEqual(
            [[c.text.strip() for c in row.cells[:5]] for row in rows[-2:]],
            [
                ["Thứ sáu", "Sáng", "4", "4A", "UNIT 8"],
                ["Thứ sáu", "Sáng", "5", "4A", "UNIT 9"],
            ],
        )
        for col in (0, 1):
            self.assertIs(rows[-2].cells[col]._tc, rows[-1].cells[col]._tc)


class AcademicYearStartTest(TestCase):
    def setUp(self):
        from django.contrib.auth import get_user_model

        self.teacher = get_user_model().objects.create_user("start-teacher")
        self.client.force_login(self.teacher)
        self.base = "/api/years/2026/"
        self.setup = {
            "school": "School", "name": "Teacher",
            "schedule": '[[0,0,1,"4A"]]', "targets": '{"4A": 1}',
        }

    def test_first_monday_round_trip_and_new_week(self):
        response = self.client.post(self.base, self.setup | {"firstMonday": "2026-08-24"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["firstMonday"], "2026-08-24")
        self.assertEqual(self.client.get(self.base).json()["firstMonday"], "2026-08-24")
        info = self.client.get("/api/years/2026/weeks/2/").json()
        self.assertEqual(info["monday"], "2026-08-31")

    def test_omitted_start_preserves_and_empty_clears(self):
        self.assertIsNone(self.client.get(self.base).json()["firstMonday"])
        self.client.post(self.base, self.setup | {"firstMonday": "2026-08-24"})
        self.client.post(self.base, self.setup)
        self.assertEqual(self.client.get(self.base).json()["firstMonday"], "2026-08-24")
        self.client.post(self.base, self.setup | {"firstMonday": ""})
        self.assertIsNone(self.client.get(self.base).json()["firstMonday"])

        self.assertEqual(self.client.get(self.base + "weeks/1/").json()["monday"], "2026-09-07")

    def test_changed_start_does_not_overwrite_saved_week(self):
        self.client.post(self.base, self.setup)
        overview = self.base + "weeks/2/overview/"
        initial = {"monday": "2026-09-14", "schedule": self.setup["schedule"]}
        self.assertEqual(self.client.post(overview, initial).status_code, 200)
        self.client.post(self.base, self.setup | {"firstMonday": "2026-08-24"})
        saved = self.client.get(overview).json()["plans"]["4"]
        self.assertTrue(saved["customized"])
        self.assertEqual(saved["monday"], "2026-09-14")
        new_week = self.client.get(self.base + "weeks/3/overview/").json()["plans"]["4"]
        self.assertEqual(new_week["monday"], "2026-09-07")
        reset = self.client.post(overview, {"reset": "true"}).json()["plans"]["4"]
        self.assertEqual(reset["monday"], "2026-08-31")
        self.assertFalse(reset["customized"])

    def test_first_monday_validation(self):
        for value in ("2025-08-25", "invalid", "20260824", "2026-W35-1"):
            with self.subTest(value=value):
                self.assertEqual(
                    self.client.post(self.base, self.setup | {"firstMonday": value}).status_code,
                    400,
                )
        response = self.client.post(
            self.base,
            self.setup | {"firstMonday": "2026-08-25"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["firstMonday"], "2026-08-25")

    def test_midweek_start_and_account(self):
        from django.test import override_settings
        body = dict(schedule='[[0,0,1,"4A"],[1,0,1,"4A"],[2,0,1,"4A"]]', targets='{"4A":3}', firstMonday="2026-09-09")
        with override_settings(SCHOOL_NAME="Trường mẫu"):
            self.assertEqual(self.client.post(self.base, body).status_code, 200)
            result = self.client.get(self.base).json()
            self.assertEqual(result["school"], "Trường mẫu")
            self.assertEqual(result["name"], self.teacher.username)
            self.assertEqual(result["firstMonday"], "2026-09-09")
        first = self.client.get(self.base+"weeks/1/overview/").json()["plans"]["4"]
        self.assertEqual(first["monday"], "2026-09-07")
        self.assertEqual([r[0] for r in first["holidays"]], [0, 1])
        second = self.client.get(self.base+"weeks/2/overview/").json()["plans"]["4"]
        self.assertEqual(second["monday"], "2026-09-14")
        self.assertFalse(second.get("holidays"))
        profile = dict(action="profile", displayName="Nguyễn Thị An")
        self.assertEqual(self.client.post("/api/session/", profile).status_code, 200)
        self.assertEqual(self.client.get(self.base).json()["name"], profile["displayName"])
        self.assertEqual(Client().post("/api/session/", profile).status_code, 401)

    def test_saved_years_are_private_and_duplicate_setup_does_not_replace_classes(self):
        from django.contrib.auth import get_user_model
        from .models import AcademicYear
        other = get_user_model().objects.create_user("other-teacher")
        AcademicYear.objects.create(teacher=other, start=2025, schedule=[], targets={"2B": 0})
        AcademicYear.objects.create(teacher=self.teacher, start=2024, schedule=[], targets={})
        body = dict(mode="classes", newYear="1", firstMonday="2026-09-09", targets='{"4A":0}')
        self.assertEqual(self.client.post(self.base, body).json()["savedYears"], [2026])
        self.assertEqual(self.client.get("/api/years/2025/").json()["savedYears"], [2026])
        self.assertEqual(self.client.post(self.base, body | {"targets": '{"1A":0}'}).status_code, 409)
        self.assertEqual(self.client.get(self.base).json()["targets"], {"4A": 0})
