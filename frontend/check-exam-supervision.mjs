// Run with ./dev on the same disposable local pilot database.
// POSTGRES_DB=ta_pilot_1798604284 node frontend/check-exam-supervision.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { chromium } from "playwright";

const db = "ta_pilot_1798604284";
if (
  process.env.POSTGRES_DB !== db ||
  process.env.PGHOSTADDR ||
  process.env.PGSERVICE
)
  throw new Error("Only the local pilot database is supported.");

const root = resolve(import.meta.dirname, "..");
const origin = "http://127.0.0.1:5188/";
const username = "pilot_" + randomUUID().slice(0, 12);
const password = randomUUID();
function django(script) {
  return execFileSync(
    resolve(root, ".venv/bin/python"),
    [
      "backend/manage.py",
      "shell",
      "-c",
      `
import os
from django.contrib.auth import get_user_model
from django.conf import settings
from django.db import connection, transaction
from plans.models import AcademicYear, StudentRoster
from secrets import token_urlsafe

if not settings.DEBUG or connection.settings_dict["NAME"] != "${db}" or connection.settings_dict["HOST"]:
    raise RuntimeError("Expected a local development database")
with connection.cursor() as cursor:
    cursor.execute("SELECT current_database(), inet_server_addr()")
    if cursor.fetchone() != ("${db}", None):
        raise RuntimeError("Expected the pilot database over a Unix socket")
User = get_user_model()
name = os.environ["PILOT_USERNAME"]
${script}
`,
    ],
    {
      cwd: root,
      env: {
        ...process.env,
        PGHOST: "",
        PILOT_USERNAME: username,
        PILOT_PASSWORD: password,
      },
    },
  );
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
let browser;
try {
  const credentials = django(`
from plans.classroom import credential
with transaction.atomic():
    teacher = User.objects.create_user(username=name)
    year = AcademicYear.objects.create(teacher=teacher, start=2026, first_monday="2026-09-07", schedule=[], targets={"4A": 1})
    roster = StudentRoster.objects.create(year=year, class_code="4A", join_code=token_urlsafe(24))
    student = roster.students.create(student_code="001", display_name="An")
    exam = roster.assessment_set.create(title="Supervised",status="published", require_fullscreen=True, block_tab_switch=True, max_violations=2)
    question = exam.questions.create(position=1, prompt="Choose A",kind="single_choice")
    question.options.create(position=1,text="Alpha",correct=True)
    question.options.create(position=2,text="Beta")
    print(roster.join_code,credential(roster, student))
`)
    .toString()
    .trim()
    .split("\n")
    .at(-1);
  const [join, token] = credentials.split(" ");
  browser = await chromium.launch({ channel: "chrome" });
  const p = await browser.newPage();
  p.setDefaultTimeout(5000);
  await p.goto(origin + "#" + new URLSearchParams({ join, token }));
  await p.getByRole("link", {name:"Làm bài",exact:true}).click();
  await p.evaluate(() =>
    Object.defineProperty(document, "fullscreenEnabled", {
      value: false,
      configurable: true,
    }),
  );
  await button(p, "Bắt đầu làm bài").click();
  await p.getByText(/Trình duyệt không hỗ trợ toàn màn hình/).waitFor();
  await p.evaluate(() => delete document.fullscreenEnabled);
  await button(p, "Bắt đầu làm bài").click();
  await p.getByRole("radio",{name:"Alpha"}).click();
  const saved = p.waitForResponse(origin + "api/attempts/");
  await p.evaluate(() => document.exitFullscreen());
  const first = (await (await saved).json()).assessments[0].attempt;
  assert.equal(first.violations, 1);
  assert.equal(first.answers[0].selected.length, 1);
  await button(p, "Bật lại toàn màn hình").waitFor();
  assert.equal(await p.getByRole("radio",{name:"Alpha"}).count(), 0);
  await p.reload();
  await button(p, "Bật lại toàn màn hình").click();
  await p.getByRole("radio",{name:"Alpha"}).waitFor();
  assert.equal(await p.getByRole("radio",{name:"Alpha"}).getAttribute("aria-checked"), "true");
  const event = p.waitForResponse(origin + "api/attempts/");
  await p.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      value: true,
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const last = (await (await event).json()).assessments[0].attempt;
  assert.equal(last.status, "submitted");
  assert.equal(last.violations, 2);
  await p.getByText(/Bài đã tự nộp/).waitFor();
  console.log("Exam supervision passed");
} finally {
  await browser?.close();
  django("User.objects.filter(username=name).delete()");
}
