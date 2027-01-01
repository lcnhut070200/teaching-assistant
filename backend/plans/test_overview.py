import json
from unittest.mock import patch
from io import BytesIO
from zipfile import ZipFile

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.test import TestCase, override_settings

from .models import AcademicYear, Export, Material, Submission, WeeklyDraft


@override_settings(
    STORAGES={"default": {"BACKEND": "django.core.files.storage.InMemoryStorage"}}
)
class OverviewTest(TestCase):
    base = "/api/years/2026/weeks/14/"
    overview = base + "overview/"
    archive = base + "archive/"

    def setUp(self):
        self.teacher = get_user_model().objects.create_user("teacher")
        self.client.force_login(self.teacher)
        self.original = [[0, 0, 1, "1A"], [1, 0, 1, "4A"]]
        self.swapped = [[1, 0, 1, "1A"], [0, 0, 1, "4A"]]
        self.year = AcademicYear.objects.create(
            teacher=self.teacher,
            start=2026,
            school="School",
            name="Teacher",
            schedule=self.original,
            targets={"1A": 1, "4A": 1},
        )
        self.payload = dict(
            monday="2026-12-07",
            schedule=json.dumps(self.swapped),
            notesByGrade=json.dumps({"1": "first", "4": "fourth"}),
        )

    def test_zero_periods_are_explicit_and_week_specific(self):
        partial = dict(self.payload, schedule=json.dumps(self.swapped[1:]))
        for invalid in ("[]", "[true]", "[3]", "null"):
            response = self.client.post(self.overview, dict(partial, noTeachingGrades=invalid))
            self.assertEqual(response.status_code, 400)
        response = self.client.post(self.overview, dict(partial, noTeachingGrades="[1]"))
        self.assertEqual(response.status_code, 200, response.content)
        plans = self.client.get(self.overview).json()["plans"]
        self.assertTrue(plans["1"]["noTeaching"])
        self.assertEqual(plans["1"]["targets"], {"1A": 0})
        self.assertEqual(plans["1"]["annual"]["schedule"], self.original[:1])
        self.assertEqual(plans["4"]["schedule"], self.swapped[1:])
        other = self.client.get(self.overview.replace("/14/", "/15/")).json()["plans"]
        self.assertEqual(other["1"]["schedule"], self.original[:1])
        empty = dict(self.payload, schedule="[]", noTeachingGrades="[4]")
        self.assertEqual(self.client.post(self.overview, empty).status_code, 200)
        for plan in self.client.get(self.overview).json()["plans"].values():
            self.assertTrue(plan["noTeaching"])
            self.assertEqual(plan["schedule"], [])
            self.assertEqual(plan["lessons"], [])
            self.assertEqual(plan["missing"], [])
        restore = dict(self.payload, schedule=json.dumps(self.original), annualGrades="[1,4]")
        self.assertEqual(self.client.post(self.overview, restore).status_code, 200)
        restored = self.client.get(self.overview).json()["plans"]
        self.assertEqual(restored["1"]["notes"], "first")
        self.assertEqual(restored["4"]["schedule"], self.original[1:])

    def test_clear_annual_schedule_preserves_classes_and_saved_week(self):
        self.client.post(self.overview, self.payload)
        url = "/api/years/2026/"
        targets = {"1A": 0, "4A": 0}
        data = dict(targets=json.dumps(targets), schedule="[]")
        self.assertEqual(self.client.post(url, data).status_code, 400)
        data["clearSchedule"] = "1"
        self.assertEqual(self.client.post(url, dict(data, targets='{"1A":0}')).status_code, 400)
        result = self.client.post(url, data)
        self.assertEqual(result.status_code, 200, result.content)
        self.year.refresh_from_db()
        self.assertEqual(self.year.targets, targets)
        self.assertEqual(self.year.schedule, [])
        plans = self.client.get(self.overview).json()["plans"]
        self.assertEqual(plans["1"]["schedule"], self.swapped[:1])

    def test_customized_reasons_only_show_meaningful_changes(self):
        fresh = self.client.get(self.overview).json()["plans"]
        self.assertFalse(fresh["1"]["customized"])
        self.assertEqual(fresh["1"].get("resetChanges", []), [])
        response = self.client.post(
            self.overview,
            self.payload | {"holidays": json.dumps(self.swapped[:1])},
        )
        self.assertEqual(response.status_code, 200)
        plans = response.json()["plans"]
        self.assertTrue(plans["1"]["customized"])
        self.assertEqual(
            plans["1"]["resetChanges"],
            ["Bỏ đánh dấu nghỉ cho 1 tiết.", "Lớp 1A đổi lại khung giờ của 1 tiết."],
        )

        self.assertEqual(
            plans["4"]["resetChanges"], ["Lớp 4A đổi lại khung giờ của 1 tiết."]
        )
        restored = self.client.post(self.overview, {"reset": "true"}).json()["plans"]
        self.assertTrue(all(not p["resetChanges"] for p in restored.values()))

    def test_swap_and_preserve_historical_grades(self):
        Material.objects.create(
            year=self.year,
            grade=1,
            key="ppct",
            curriculum={"14": [[27, 7, 1, 1, 2, 1]]},
        )
        before = self.client.get(self.overview).json()["plans"]
        self.assertEqual(before["1"]["missing"], [7])
        self.assertEqual(before["4"]["missing"], [])
        self.assertFalse(before["1"]["saved"])
        self.assertEqual(before["1"]["schedule"], self.original[:1])
        after = self.client.post(self.overview, self.payload).json()["plans"]
        self.assertTrue(all(p["saved"] for p in after.values()))
        self.assertEqual(after["1"]["schedule"], self.swapped[:1])
        self.assertEqual(after["4"]["schedule"], self.swapped[1:])
        self.assertEqual(after["4"]["blocked"], self.swapped[:1])
        self.assertEqual(self.client.get(self.base + "?grade=1").json(), after["1"])
        self.year.targets = {"4A": 1, "5A": 1}
        self.year.schedule = [[0, 0, 1, "4A"], [2, 0, 1, "5A"]]
        self.year.save()
        updated = self.client.post(
            self.overview,
            dict(
                monday="2026-12-14",
                schedule=json.dumps(self.swapped + [[2, 0, 1, "5A"]]),
                notesByGrade='{"5":"new"}',
            ),
        ).json()["plans"]
        self.assertEqual(set(updated), {"1", "4", "5"})
        self.assertEqual(updated["5"]["notes"], "new")
        self.assertEqual(updated["1"]["notes"], "first")
        self.assertEqual(updated["4"]["notes"], "fourth")
        self.assertTrue(all(p["monday"] == "2026-12-14" for p in updated.values()))

    def test_preview_then_apply_annual_roster_to_one_grade(self):
        self.client.post(self.overview, self.payload)
        self.year.targets = {"1A": 2, "1B": 2, "4A": 2}
        first = [[2, 0, n, c] for n, c in enumerate(["1A", "1B", "1A", "1B"], 1)]
        self.year.schedule = first + [[3, 0, 1, "4A"], [3, 0, 2, "4A"]]
        self.year.save()
        Material.objects.create(
            year=self.year,
            grade=1,
            key="ppct",
            curriculum={"14": [[27, 7, 1, 1, 2, 1], [28, 7, 1, 3, 4, 2]]},
        )
        data = dict(
            monday=self.payload["monday"], schedule=json.dumps(first + self.swapped[1:])
        )
        for value in ["[]", "[true]", "[3]", "[4]", "{}"]:
            response = self.client.post(self.overview, data | {"annualGrades": value})
            self.assertEqual(response.status_code, 400)
        saved = self.client.get(self.overview).json()["plans"]["1"]
        self.assertEqual(saved["targets"], {"1A": 1})
        self.assertEqual(saved["annual"]["missing"], [7])
        plans = self.client.post(self.overview, data | {"annualGrades": "[1]"}).json()[
            "plans"
        ]
        self.assertNotIn("annual", plans["1"])
        self.assertEqual(plans["1"]["targets"], {"1A": 2, "1B": 2})
        self.assertEqual(plans["1"]["notes"], "first")
        self.assertEqual(plans["4"]["targets"], {"4A": 1})
        self.assertEqual(plans["4"]["schedule"], self.swapped[1:])

    def test_invalid_payload_rolls_back_all_grades(self):
        for patch in [
            {"monday": "2026-12-08"},
            {"notesByGrade": "[]"},
            {"notesByGrade": '{"2":"wrong"}'},
            {"notesByGrade": '{"4":5}'},
            {"notesByGrade": json.dumps({"4": "a" * 5001})},
            {"schedule": json.dumps([[1, 0, 1, "1A"], [1, 0, 1, "4A"]])},
            {"schedule": json.dumps(self.original[:1])},
        ]:
            self.assertEqual(
                self.client.post(self.overview, self.payload | patch).status_code, 400
            )
            self.assertFalse(WeeklyDraft.objects.exists())

    def prepare_exports(self):
        self.client.post(self.overview, self.payload)
        for grade in (1, 4):
            self.provide_materials(grade)
        return [self.export(grade) for grade in (4, 1)]

    def export(self, grade, mode="default", ready=True):
        response = self.client.post(
            self.base + f"exports/?grade={grade}", {"mode": mode}
        )
        self.assertEqual(response.status_code, 202, response.content)
        pk = response.json()["id"]
        if ready:
            job = Export.objects.get(pk=pk)
            job.result.save("example.docx", ContentFile(str(pk).encode()))
        return pk

    def post_zip(self, ids):
        return self.client.post(self.archive, {"ids": json.dumps(ids)})

    def assert_zip(self, ids):
        result = self.post_zip(ids)
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result["Content-Type"], "application/zip")
        with ZipFile(BytesIO(b"".join(result.streaming_content))) as archive:
            self.assertEqual(len(set(archive.namelist())), len(ids))
            self.assertEqual(
                [archive.read(n) for n in archive.namelist()],
                [str(pk).encode() for pk in ids],
            )

    def test_combined_word(self):
        from docx import Document
        payload = {"format": "weekly", "mode": "default", "grades": "[1,4]"}
        self.client.post(self.overview, self.payload)
        self.assertEqual(self.client.post(self.archive, payload).status_code, 400)
        for g in [1, 4]:
            self.provide_materials(g)
        Material.objects.filter(key="ppct").update(curriculum={"14": [[1, 0, 0, 0, 0, 0, "Ôn tập"]]})
        self.assertEqual(self.client.post(self.archive, dict(payload, grades="[1]")).status_code, 409)
        response = self.client.post(self.archive, payload)
        self.assertEqual(response.status_code, 200)
        data = BytesIO(b"".join(response.streaming_content))
        self.assertIsNone(ZipFile(data).testzip())
        doc = Document(data)
        self.assertEqual(len(doc.sections), 1)
        self.assertEqual(doc.sections[0].footer.paragraphs[0].text, "Báo giảng tuần 14\t")
        text = " ".join(doc._element.body.xpath(".//w:t/text()"))
        self.assertLess(text.index("4A"), text.index("1A"))
        self.assertEqual(text.count("Ngày dạy"), 1)
        self.assertEqual(text.count("Giáo viên giảng dạy"), 1)
        ids = [self.export(g) for g in (4, 1)]
        self.year.schedule = self.swapped
        self.year.save()
        Material.objects.filter(year=self.year, grade=1, key="ppct").update(source="changed.pdf")
        self.assertEqual(self.client.post(self.archive, {"ids": json.dumps(ids), "format": "docx"}).status_code, 409)
        self.teacher.is_active = False
        self.teacher.save()
        self.assertEqual(self.client.post(self.archive, {"ids": json.dumps(ids), "format": "docx"}).status_code, 401)

    def test_archive_only_own_ready_jobs_from_requested_week(self):
        ids = self.prepare_exports()
        self.assert_zip(ids)
        self.assertEqual(self.client.get(self.archive).status_code, 405)
        for invalid in (
            [],
            True,
            [ids[0]],
            ["1", 2],
            [True, 2],
            [0, 2],
            [ids[0], ids[0]],
            [2**64, 2],
            list(range(1, 7)),
        ):
            self.assertEqual(self.post_zip(invalid).status_code, 400)
        draft = self.year.weeklydraft_set.get(grade=4)
        draft.pk = None
        draft.week = 15
        draft.save()
        other = Export.objects.create(draft=draft, snapshot={"mode": "default"})
        self.assertEqual(self.post_zip(ids + [other.pk]).status_code, 404)
        self.client.force_login(get_user_model().objects.create_user("other"))
        AcademicYear.objects.create(
            teacher=get_user_model().objects.get(username="other"),
            start=2026,
            schedule=self.original,
        )
        self.assertEqual(self.post_zip(ids).status_code, 404)
        self.client.logout()
        self.assertEqual(self.post_zip(ids).status_code, 401)
        self.assertEqual(self.client.get(self.overview).status_code, 401)

    def test_archive_never_falls_back_to_previous_success_during_retry(self):
        old, first = self.prepare_exports()
        Material.objects.create(
            year=self.year, grade=None, key="template", source="school.docx"
        )
        pending = self.export(4, mode="template", ready=False)
        self.assertEqual(self.post_zip([pending, first]).status_code, 400)
        self.assertEqual(self.post_zip([old, first]).status_code, 409)
        Export.objects.filter(pk=pending).update(error="Invalid template")
        self.assertEqual(self.post_zip([pending, first]).status_code, 400)
        self.assertEqual(self.post_zip([old, first]).status_code, 409)
        retry = self.export(4, mode="template")
        self.assertEqual(self.post_zip([old, retry]).status_code, 400)
        self.assertEqual(self.post_zip([old, first]).status_code, 409)
        self.assert_zip([retry, first])
        history = self.client.get(f"/api/exports/{old}/")
        self.assertEqual(b"".join(history.streaming_content), str(old).encode())

    def test_archive_rechecks_draft_and_material_changes(self):
        fourth, first = self.prepare_exports()
        self.year.weeklydraft_set.filter(grade=1).update(notes="Dạy bù tuần sau")
        self.assert_zip([fourth, first])
        self.year.weeklydraft_set.filter(grade=1).update(monday="2026-12-14")
        self.assertEqual(self.post_zip([fourth, first]).status_code, 409)
        first = self.export(1)
        self.assert_zip([fourth, first])
        self.year.material_set.filter(grade=4, key="unit-7").update(source="new.pdf")
        self.assertEqual(self.post_zip([fourth, first]).status_code, 409)
        self.assert_zip([self.export(4), first])

    def provide_materials(self, grade):
        Material.objects.create(
            year=self.year,
            grade=grade,
            key="ppct",
            source=f"ppct-{grade}.pdf",
            curriculum={"14": [[27, 7, 1, 1, 2, 1]]},
        )
        Material.objects.create(
            year=self.year, grade=grade, key="unit-7", source=f"unit-{grade}.pdf"
        )

    def test_preview_and_failed_exports_leave_week_live(self):
        path = self.base + "exports/?grade=1"
        self.assertEqual(self.client.get(path).json(), {"items": []})
        self.assertEqual(self.client.post(path, {"mode": "default"}).status_code, 400)
        self.provide_materials(1)
        self.assertEqual(self.client.post(path, {"mode": "template"}).status_code, 400)
        before = self.client.get(self.overview).json()["plans"]
        self.assertFalse(before["1"]["saved"])
        self.assertFalse(before["1"]["customized"])
        self.year.schedule = self.swapped
        self.year.save()
        self.assertEqual(
            self.client.get(self.overview).json()["plans"]["1"]["schedule"],
            self.swapped[:1],
        )
        self.assertFalse(WeeklyDraft.objects.exists())
        self.assertFalse(Export.objects.exists())

    def test_inline_export_processes_only_new_job(self):
        self.provide_materials(1)
        previous = self.export(1, ready=False)
        with self.settings(EXPORT_INLINE=True):
            job_id = self.export(1, ready=False)
        self.assertIsNone(Export.objects.get(pk=previous).started)
        self.assertIn("Không tìm thấy", Export.objects.get(pk=job_id).error)

    def test_interrupted_inline_export_rolls_back(self):
        self.provide_materials(1)
        with self.settings(EXPORT_INLINE=True), patch(
            "plans.management.commands.process_exports.process_one", side_effect=TimeoutError
        ), self.assertRaises(TimeoutError):
            self.export(1, ready=False)
        self.assertFalse(Export.objects.exists())

    def test_first_export_freezes_preview_without_requiring_other_pdfs(self):
        self.provide_materials(1)
        first = self.export(1)
        self.assertEqual(WeeklyDraft.objects.count(), 2)
        self.assertEqual(Export.objects.count(), 1)
        self.assertTrue(Export.objects.get().snapshot["data"]["saved"])
        self.year.schedule = self.swapped
        self.year.save()
        plans = self.client.get(self.overview).json()["plans"]
        self.assertEqual(plans["1"]["schedule"], self.original[:1])
        self.assertEqual(plans["4"]["schedule"], self.original[1:])
        self.assertTrue(all(p["customized"] and p["saved"] for p in plans.values()))
        self.provide_materials(4)
        fourth = self.export(4)
        self.assert_zip([first, fourth])
        self.assertEqual(WeeklyDraft.objects.count(), 2)

    def test_new_grade_uses_preview_date_from_saved_week(self):
        self.provide_materials(4)
        draft = WeeklyDraft.objects.create(
            year=self.year,
            grade=1,
            week=14,
            monday="2026-12-14",
            targets={"1A": 1},
            schedule=self.original[:1],
            notes="Đã điều chỉnh",
        )
        preview = self.client.get(self.overview).json()["plans"]["4"]
        self.assertEqual(preview["monday"], "2026-12-14")
        self.assertFalse(preview["saved"])
        job = Export.objects.get(pk=self.export(4))
        self.assertEqual(job.snapshot["data"]["monday"], preview["monday"])
        self.assertEqual(job.draft.monday.isoformat(), preview["monday"])
        draft.refresh_from_db()
        self.assertEqual(draft.notes, "Đã điều chỉnh")
        self.assertTrue(
            self.client.get(self.base + "exports/?grade=4").json()["items"][0][
                "current"
            ]
        )

    def test_reset_restores_year_without_removing_notes_or_history(self):
        self.provide_materials(4)
        response = self.client.post(
            self.overview,
            self.payload
            | {"holidays": json.dumps(self.swapped[:1]), "monday": "2026-12-14"},
        )
        self.assertTrue(response.json()["plans"]["4"]["customized"])
        old = self.export(4)
        self.year.reserves = {"1": [1, 70]}
        self.year.save()
        result = self.client.post(
            self.overview,
            {"reset": "true", "notesByGrade": '{"4":"latest"}', "schedule": "[]"},
        )
        self.assertEqual(result.status_code, 200, result.content)
        plans = result.json()["plans"]
        self.assertEqual(plans["1"]["reserves"], [1, 70])
        self.assertEqual(plans["1"]["notes"], "first")
        self.assertEqual(plans["4"]["notes"], "latest")
        self.assertEqual(plans["1"]["schedule"], self.original[:1])
        self.assertEqual(plans["4"]["schedule"], self.original[1:])
        self.assertTrue(
            all(
                p["monday"] == "2026-12-07"
                and not p.get("holidays")
                and not p["customized"]
                for p in plans.values()
            )
        )
        self.assertFalse(
            self.client.get(self.base + "exports/?grade=4").json()["items"][0][
                "current"
            ]
        )
        self.assertEqual(
            b"".join(self.client.get(f"/api/exports/{old}/").streaming_content),
            str(old).encode(),
        )

    def test_reset_conflict_with_removed_grade_keeps_old_week(self):
        before = self.client.post(self.overview, self.payload).json()["plans"]
        self.year.targets = {"4A": 1}
        self.year.schedule = self.original[1:]
        self.year.save()
        for reset in ("true", "invalid"):
            result = self.client.post(self.overview, {"reset": reset})
            self.assertEqual(result.status_code, 400)
        after = self.client.get(self.overview).json()["plans"]
        for grade in before:
            self.assertEqual(after[grade]["schedule"], before[grade]["schedule"])
            self.assertEqual(after[grade]["notes"], before[grade]["notes"])

    def test_submission_mark_replace_undo_and_history(self):
        job = self.prepare_exports()[0]
        path = self.base + "submission/?grade=4"
        marked = self.client.post(path, {"exportId": job, "previous": 0})
        self.assertEqual(marked.status_code, 200)
        self.assertEqual(marked.json()["submission"]["id"], job)
        listed = self.client.get(self.base + "exports/?grade=4").json()
        self.assertEqual(listed["submission"]["id"], job)
        self.assertTrue(listed["submission"]["current"])
        self.assertTrue(any(i.get("markedAt") for i in listed["items"] if i["id"] == job))
        replacement = self.export(4)
        self.client.post(path, {"exportId": replacement, "previous": job})
        self.assertEqual(Submission.objects.filter(draft__grade=4).count(), 2)
        self.assertEqual(self.client.get(path).status_code, 405)
        undone = self.client.post(path, {"exportId": 0, "previous": replacement})
        self.assertIsNone(undone.json()["submission"])
        self.assertIsNone(Submission.objects.filter(draft__grade=4, ended_at=None).first())

    def test_submission_rejects_pending_export(self):
        self.client.post(self.overview, self.payload)
        self.provide_materials(4)
        pending = self.export(4, ready=False)
        response = self.client.post(self.base + "submission/?grade=4", {"exportId": pending, "previous": 0})
        self.assertEqual(response.status_code, 400)

    def test_submission_status_tracks_changes_and_scope(self):
        job, other = self.prepare_exports()
        path = self.base + "submission/?grade=4"
        summary = "/api/years/2026/submissions/"
        def statuses():
            return self.client.get(summary).json()["weeks"]["14"]
        self.assertEqual(statuses(), {"4": "exported", "1": "exported"})
        self.client.post(path, {"exportId": job, "previous": 0})
        self.assertEqual(self.client.post(path, {"exportId": other, "previous": job}).status_code, 400)
        self.assertEqual(statuses()["4"], "submitted")
        self.year.name = "Updated"
        self.year.save()
        self.assertEqual(statuses(), {"4": "changed", "1": "outdated"})
        response = self.client.post(path, {"exportId": job, "previous": job})
        self.assertEqual(response.status_code, 409)
        self.assertEqual(Submission.objects.count(), 1)
        self.client.force_login(get_user_model().objects.create_user("second"))
        self.assertEqual(self.client.get(summary).json(), {"weeks": {}})
        self.assertEqual(self.client.post(path, {"exportId": job, "previous": 0}).status_code, 404)
        self.client.logout()
        self.assertEqual(self.client.get(summary).status_code, 401)

    def test_submission_conflicts_preserve_active_version(self):
        job, _ = self.prepare_exports()
        replacement = self.export(4)
        path = self.base + "submission/?grade=4"
        self.assertEqual(self.client.post(path, {"exportId": job}).status_code, 409)
        self.client.post(path, {"exportId": job, "previous": 0})
        for target in (replacement, 0):
            response = self.client.post(path, {"exportId": target, "previous": 0})
            self.assertEqual(response.status_code, 409)
        self.year.school = "Updated"
        self.year.save()
        response = self.client.post(path, {"exportId": replacement, "previous": job})
        self.assertEqual(response.status_code, 409)
        active = Submission.objects.get()
        self.assertEqual(active.export_id, job)
        self.assertIsNone(active.ended_at)
        response = self.client.post(path, {"exportId": 0, "previous": job})
        self.assertEqual(response.status_code, 200)
