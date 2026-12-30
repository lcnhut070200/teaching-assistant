import json
from datetime import date
from django.contrib.auth import get_user_model
from django.test import TestCase
from .models import AcademicYear, StudentRoster, Student, Homeroom

class HomeroomTest(TestCase):
    def setUp(self):
        self.teacher=get_user_model().objects.create_user("teacher")
        self.other=get_user_model().objects.create_user("other")
        self.year=AcademicYear.objects.create(teacher=self.teacher,start=2026,targets={"4A":1},schedule=[])
        self.roster=StudentRoster.objects.create(year=self.year,class_code="4A",join_code="join")
        self.student=Student.objects.create(roster=self.roster,student_code="S1",display_name="An")
        self.client.force_login(self.teacher); self.url="/api/years/2026/homeroom/?class=4A&date=2026-09-30&period=week"
    def test_get_private_and_save_idempotent(self):
        self.assertEqual(self.client.get(self.url).json()["enabled"],False)
        self.assertEqual(self.client.post(self.url,{"action":"enable"}).status_code,200)
        data={"action":"save","date":"2026-09-30","rows":json.dumps([{"code":"S1","status":"late","attendanceNote":"bus"}])}
        self.assertEqual(self.client.post(self.url,data).status_code,200)
        self.assertEqual(self.client.post(self.url,data).status_code,200)
        self.assertEqual(self.client.get(self.url).json()["students"][0]["status"],"late")
    def test_ownership_and_csv_no_notes(self):
        self.client.post(self.url,{"action":"enable"}); self.client.post(self.url,{"action":"save","date":"2026-09-30","rows":json.dumps([{"code":"S1","status":"present","note":"private"}])})
        self.client.force_login(self.other); self.assertIn(self.client.get(self.url).status_code,(400,403))
        self.client.force_login(self.teacher); csv=self.client.get(self.url+"&format=csv").content.decode(); self.assertNotIn("private",csv)
