// Run with ./dev on the same disposable local pilot database.
// POSTGRES_DB=ta_pilot_1798604284 node frontend/check-assessment-reports.mjs [--screenshots]
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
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
  execFileSync(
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
async function capture(page, locator) {
  await page.evaluate(() => document.fonts.ready);
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  return locator.screenshot({ animations: "disabled", caret: "hide" });
}

django(`
with transaction.atomic():
    teacher = User.objects.create_user(username=name, password=os.environ["PILOT_PASSWORD"])
    year = AcademicYear.objects.create(teacher=teacher, start=2026, first_monday="2026-09-07",
        school="Tiểu học Minh Họa", name="Giáo viên mẫu", schedule=[[0, 0, 1, "4A"]], targets={"4A": 1})
    roster = StudentRoster.objects.create(year=year, class_code="4A", join_code=token_urlsafe(24))
    roster.students.create(student_code="001", display_name="An")
    roster.students.create(student_code="002", display_name="Bình")
    roster.students.create(student_code="003", display_name="Chi")
`);

let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const teacher = await browser.newPage({
    viewport: { width: 1150, height: 980 },
  });
  teacher.setDefaultTimeout(20000);
  await teacher.goto(origin + "?year=2026&step=assessments");
  await teacher.locator("#username").fill(username);
  await teacher.locator("#password").fill(password);
  await button(teacher, "Đăng nhập").click();

  const title = "Unit 3 – My school";
  const prompt = "Where do you read books?";
  const answer = "In the library.";
  const form = teacher
    .locator("form")
    .filter({ has: teacher.locator("#assessment-title") });
  await button(teacher,"Soạn đề thủ công").click();
  await form.locator("#assessment-title").fill(title);
  await button(form,"Tạo đề thi và chuyển sang soạn câu hỏi").click();
  await form
    .locator("#assessment-instructions")
    .fill("Đọc kỹ yêu cầu từng câu.");
  await form.getByLabel("Nội dung câu 1").fill(prompt);
  await form.getByLabel("Đáp án 1 câu 1",{exact:true}).fill(answer);
  await form.getByLabel("Đáp án 2 câu 1",{exact:true}).fill("In the playground.");
  await form.getByLabel("Đáp án 3 câu 1",{exact:true}).fill("In the garden.");
  await form.getByLabel("Đáp án 4 câu 1",{exact:true}).fill("At home.");
  await form.getByRole("radio",{name:"Đáp án 1 đúng"}).click();
  await form.locator("#points-0").fill("2");
  await button(form, "Thêm câu hỏi").click();
  await form.getByLabel("Loại câu 2").getByText("Nhiều đáp án").click();
  await form.getByLabel("Nội dung câu 2").fill("Which are school supplies?");
  await form.getByLabel("Đáp án 1 câu 2",{exact:true}).fill("Pencil");
  await form.getByLabel("Đáp án 2 câu 2",{exact:true}).fill("Eraser");
  await form.getByLabel("Đáp án 3 câu 2",{exact:true}).fill("Tree");
  await form.getByLabel("Đáp án 4 câu 2",{exact:true}).fill("Car");
  await form.getByRole("checkbox",{name:/Đáp án .* đúng/}).nth(0).click();
  await form.getByRole("checkbox",{name:/Đáp án .* đúng/}).nth(1).click();
  await form.locator("#points-1").fill("2");
  await button(form, "Thêm câu hỏi").click();
  await form.getByLabel("Loại câu 3").getByText("Tự luận").click();
  await form
    .getByLabel("Nội dung câu 3")
    .fill("What is your favourite subject?");
  await button(form, "Cập nhật bản nháp").click();
  const item = teacher.locator("article").filter({ hasText: title });
  await button(item, "Mở cho học sinh").click();
  await button(item, "Mở đề cho lớp 4A").click();
  await item.getByText(/Đang mở/).waitFor();
  const response = await teacher.request.get(
    origin + "api/years/2026/assignments/?class=4A",
  );
  assert(response.ok());
  const { join, credentials } = await response.json();
  const { token } = credentials.find((c) => c.code === "001");
  const student = await browser.newPage({
    viewport: { width: 375, height: 810 },
  });
  student.setDefaultTimeout(20000);

  await student.goto(origin + "#" + new URLSearchParams({ join, token }));
  await student.getByRole("link",{name:"Làm bài",exact:true}).click();
  await button(student, "Bắt đầu làm bài").click();
  await student.getByRole("radio", { name: answer, exact: true }).click();
  await student.getByRole("checkbox", { name: "Pencil", exact: true }).click();
  const written = "My favourite subject is English.";
  await student.getByRole("textbox", { name: "Câu 3" }).fill(written);
  await button(student, "Nộp bài kiểm tra").click();
  await button(student, "Xác nhận nộp").click();
  await student.getByText("Đang chờ giáo viên chấm bài.").waitFor();

  await teacher.reload();
  const load = teacher.waitForResponse(/assessments\/\d+\/report\/$/);
  await button(item, "Báo cáo").click();
  const report = await (await load).json();
  assert.equal(report.summary.submitted, 1);
  assert.equal(report.summary.totalStudents, 3);
  assert.equal(report.summary.completion, 33.3);
  assert.equal(report.summary.average, null);
  assert.deepEqual(
    report.questions.map((q) => q.accuracy),
    [100, 0, null],
  );
  assert.equal(report.students[0].status, "needs_review");
  const view = item.getByRole("region", { name: "Báo cáo bài kiểm tra" });
  await view.getByText(written, { exact: true }).waitFor();
  await view.getByRole("spinbutton", { name: /Điểm/ }).fill("1");
  const comment = "Đúng cấu trúc câu và từ vựng.";
  await view.getByRole("textbox", { name: /Nhận xét/ }).fill(comment);
  const screenshot = await capture(teacher, view);
  const result = teacher.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().endsWith("/report/"),
  );
  await button(view, "Lưu điểm").click();
  const reviewed = await result;
  assert(reviewed.ok());
  assert(await reviewed.request().headerValue("x-csrftoken"));
  const graded = await reviewed.json();
  assert.equal(graded.summary.average, 3);
  assert.equal(graded.students[0].status, "submitted");
  assert.equal(graded.students[0].score, 3);
  assert.equal(graded.students[0].maxScore, 5);
  assert.equal(
    graded.students[0].answers.find((a) => a.response === written).comment,
    comment,
  );
  const [file] = await Promise.all([
    teacher.waitForEvent("download"),
    button(view, "Tải CSV").click(),
  ]);
  assert(file.suggestedFilename().endsWith(".csv"));
  const csv = readFileSync(await file.path(), "utf8");
  assert(csv.startsWith("\uFEFF"));
  assert.deepEqual(csv.slice(1).trim().split(/\r?\n/), [
    "student_code,student_name,status,score,max_score",
    "001,An,submitted,3,5",
    "002,Bình,not_started,,5",
    "003,Chi,not_started,,5",
  ]);
  assert(!csv.includes(join) && !csv.includes(token));
  if (process.argv.includes("--screenshots")) {
    writeFileSync(
      resolve(root, "docs/user-guide/screenshots/13-report.png"),
      screenshot,
    );
  }
  console.log(
    "Mixed assessment, automatic and manual grading, CSRF and CSV download passed",
  );
} finally {
  try {
    await browser?.close();
  } finally {
    django("User.objects.filter(username=name).delete()");
  }
}
