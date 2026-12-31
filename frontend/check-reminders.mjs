// Run with ./dev on the same disposable local pilot database.
// POSTGRES_DB=ta_pilot_1798604284 node frontend/check-reminders.mjs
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
  const [exam, practice] = django(`
from datetime import timedelta
from django.utils import timezone
with transaction.atomic():
    teacher = User.objects.create_user(username=name,password=os.environ["PILOT_PASSWORD"])
    year = AcademicYear.objects.create(teacher=teacher,start=2026,first_monday="2026-09-07",schedule=[],targets={"4A": 1})
    roster = StudentRoster.objects.create(year=year,class_code="4A",join_code=token_urlsafe(24))
    an = roster.students.create(student_code="001",display_name="An")
    binh = roster.students.create(student_code="002",display_name="Bình")
    chi = roster.students.create(student_code="003",display_name="Chi")
    due = timezone.now() + timedelta(days=1)
    exam = roster.assessment_set.create(title="Kiểm tra tuần 4",status="published",due_at=due)
    practice = roster.practice_sets.create(title="Ôn tập tuần 4",status="published",due_at=due)
    for item in (exam, practice):
        q = item.questions.create(position=1,prompt="Choose A",kind="single_choice")
        for i, answer in enumerate("ABCD"):
            q.options.create(position=i+1,text=answer,correct=i==0)
    exam.attempts.create(student=binh)
    exam.attempts.create(student=chi,submitted=timezone.now(),status="submitted")
    exam.attempts.create(student=chi,attempt_no=2)
    print(exam.pk,practice.pk)
`)
    .toString()
    .trim()
    .split("\n")
    .at(-1)
    .split(" ");
  browser = await chromium.launch({ channel: "chrome" });
  const teacher = await browser.newPage();
  teacher.setDefaultTimeout(5000);
  await teacher.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text) => {
          window.copied = text;
        },
      },
    }),
  );
  await teacher.goto(origin + "?year=2026&step=assessments&class=4A");
  await teacher.locator("#username").fill(username);
  await teacher.locator("#password").fill(password);
  await button(teacher, "Đăng nhập").click();
  await button(teacher, "Soạn đề thủ công").waitFor();
  for (const [path, id, key] of [
    ["assessments/" + exam + "/manage", exam, "focus"],
    ["practice/" + practice + "/stats", practice, "practice"],
  ]) {
    await teacher.goto(origin + path + "?year=2026&class=4A");
    const card = teacher.locator('[aria-label="Nhắc học sinh chưa nộp"]');
    await card.getByRole("button",{name:"Chọn học sinh để nhắc riêng"}).click();
    if (key === "focus") {
      assert(!(await card.innerText()).includes("Chi (003)"));
      await button(card, "Đang làm").click();
      assert.equal(await card.locator("li").count(), 1);
      await button(card, "Chưa bắt đầu").click();
      assert.equal(await card.locator("li").count(), 1);
      await button(card, "Chưa nộp").click();
      if (process.argv.includes("--screenshots"))
        await card.screenshot({
          path: resolve(root, "docs/user-guide/screenshots/reminders.png"),
        });
    }
    for (const personal of [false, true]) {
      await button(
        card,
        personal ? "Sao chép nhắc riêng cho An 001" : "Sao chép nhắc cả lớp",
      ).click();
      await card.getByRole("status").waitFor();
      const text = await teacher.evaluate(() => window.copied);
      const hash = new URLSearchParams(text.split("#")[1]);
      assert.equal(hash.has("token"), personal);
      assert.equal(hash.get(key), id);
      assert(text.includes("4A") && text.includes("giờ Việt Nam"));
    }
    await teacher.setViewportSize({ width: 375, height: 810 });
    assert(
      await teacher.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  console.log("Reminders passed");
} finally {
  await browser?.close();
  django("User.objects.filter(username=name).delete()");
}
