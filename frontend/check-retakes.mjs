// Run with ./dev on the same disposable local pilot database.
// POSTGRES_DB=ta_pilot_1798604284 node frontend/check-retakes.mjs [--screenshots]
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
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
        school="Tiểu học Minh Họa", name="Giáo viên mẫu", schedule=[[0, 0, 1, "4A"]], targets={"4A": 1, "4B":1})
    second = StudentRoster.objects.create(year=year, class_code="4B", join_code=token_urlsafe(24))
    second.students.create(student_code="001", display_name="Chi")
    roster = StudentRoster.objects.create(year=year, class_code="4A", join_code=token_urlsafe(24))
    roster.students.create(student_code="001", display_name="An")
    roster.students.create(student_code="002", display_name="Bình")
`);

let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const teacher = await browser.newPage({
    viewport: { width: 1150, height: 980 },
  });
  teacher.setDefaultTimeout(9000);
  await teacher.goto(origin + "?year=2026&step=assessments&class=4A");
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
  await form.getByRole("checkbox",{name:/xem điểm/}).click();
  await form.getByRole("checkbox",{name:/Hiện điểm ngay/}).click();
  await button(form,"Tạo đề thi và chuyển sang soạn câu hỏi").click();
  await form.locator("#assessment-instructions").fill("Chọn một đáp án đúng.");
  await form.getByLabel("Nội dung câu 1").fill(prompt);
  await form.getByLabel("Đáp án 1 câu 1",{exact:true}).fill(answer);
  await form.getByLabel("Đáp án 2 câu 1",{exact:true}).fill("In the playground.");
  await form.getByLabel("Đáp án 3 câu 1",{exact:true}).fill("In the garden.");
  await form.getByLabel("Đáp án 4 câu 1",{exact:true}).fill("At home.");
  await form.getByRole("radio",{name:"Đáp án 1 đúng"}).click();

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
  student.setDefaultTimeout(9000);
  let leaked = false;
  student.on("request", (request) => {
    if (request.url().includes(token) || request.url().includes(join))
      leaked = true;
  });
  await student.goto(origin + "#join=" + join);
  await student.getByText(title).waitFor();
  assert.equal(await student.getByText(prompt).count(), 0);
  assert.equal(await button(student, "Bắt đầu làm bài").count(), 0);
  await student.goto(origin + "#" + new URLSearchParams({ join, token }));
  await student.getByRole("link",{name:"Làm bài",exact:true}).click();
  await button(student, "Bắt đầu làm bài").click();
  const choice = student.getByRole("radio", { name: /In the library/ });
  const wrong = student.getByRole("radio",{name:"In the playground."});
  await wrong.click();
  const saved = student.waitForResponse(origin + "api/attempts/");
  await button(student, "Lưu bài làm").click();
  assert((await saved).ok());
  await student.reload();
  await choice.waitFor();
  assert.equal(await wrong.getAttribute("aria-checked"), "true");

  await button(student, "Nộp bài kiểm tra").click();
  await button(student, "Xác nhận nộp").click();
  await student.getByText("Đã nộp bài kiểm tra").waitFor();
  assert(!leaked, "Student credential appeared in a request URL");
  await teacher.reload();
  await item.getByText(/Đã nộp/).waitFor();
  const attemptRow = item;
  await item.getByRole("button",{name:"Tùy chọn làm lại"}).click();
  await item.locator('[name="reason"]').fill("Ôn lại từ vựng");
  await item.getByRole("checkbox",{name:/Chia sẻ lý do/}).click();
  await button(attemptRow, "Cho làm lại").click();
  await teacher.getByText("Đã cho phép học sinh làm lại bài.").waitFor();
  const afterGrant = await teacher.request.get(
    origin + "api/years/2026/assessments/?class=4A",
  );
  assert((await afterGrant.json()).assessments[0].attempts[0].attemptNo === 1);
  const other = await browser.newPage();
  const otherClass = await (
    await teacher.request.get(origin + "api/years/2026/assignments/?class=4B")
  ).json();
  for (const [access, expected] of [
    [{ join }, true],
    [{ join, token: credentials.find((c) => c.code === "002").token }, true],
    [{ join: otherClass.join, token: otherClass.credentials[0].token }, false],
  ]) {
    const req = other.waitForResponse(origin + "api/attempts/");
    await other.goto(origin + "#" + new URLSearchParams(access));
    const { assessments } = await (await req).json();
    assert.equal(assessments.length, Number(expected));
    assert(!assessments[0]?.attempt);
    assert.equal(await button(other, "Làm lại bài kiểm tra").count(), 0);
  }
  await student.reload();
  await button(student, "Làm lại bài kiểm tra").waitFor();
  const retryShot = await capture(student, student.locator("main"));
  await button(student, "Làm lại bài kiểm tra").click();
  await wrong.waitFor();
  assert.equal(await wrong.getAttribute("aria-checked"), "false");
  await choice.click();
  await button(student, "Nộp bài kiểm tra").click();
  await button(student, "Xác nhận nộp").click();
  await student.getByText("Đã nộp bài kiểm tra").waitFor();
  assert.equal(await button(student, "Làm lại bài kiểm tra").count(), 0);
  await teacher.reload();
  await item.getByText(/Lần 2/).waitFor();
  assert.match(await item.innerText(), /Lần 1.*0\/1/);
  assert.match(await item.innerText(), /Lần 2.*1\/1/);
  const history = student.getByRole("region",{name:"Lịch sử làm bài"});
  await history.getByText(/Tăng 1 điểm/).waitFor();
  await history.getByText(/Ôn lại từ vựng/).waitFor();
  await button(student,"Cập nhật kết quả").click();
  await history.getByText(/Tăng 1 điểm/).waitFor();
  const historyShot = await capture(student,history);
  const panel = item.getByRole("region",{name:"Tiến độ nộp bài"});
  const toggle=panel.getByRole("button",{name:/Bài đã nộp/});
  assert.match(await toggle.innerText(),/1 học sinh · 2 lượt/);
  const dim=teacher.viewportSize();
  await teacher.setViewportSize({width:375,height:812});
  await toggle.press("Space");
  assert.equal(await toggle.getAttribute("aria-expanded"),"false");
  await toggle.press("Enter");
  assert.equal(await toggle.getAttribute("aria-expanded"),"true");
  const retry=panel.getByRole("button",{name:/Tùy chọn làm lại/});
  await retry.click();
  await panel.locator('[name="reason"]').fill("Học lại bài");
  await retry.click();
  await retry.click();
  assert.equal(await panel.locator('[name="reason"]').inputValue(),"Học lại bài");
  await capture(teacher,panel);
  await retry.click();
  await teacher.setViewportSize(dim);
  const teacherShot = await capture(teacher, panel);
  const result = await teacher.request.get(
    origin + "api/years/2026/assessments/?class=4A",
  );
  const { assessments } = await result.json();
  assert.equal(assessments[0].attempts.length, 2);
  const first = assessments[0].attempts.find((a) => a.attemptNo === 1);
  assert.equal(first.score, 0);
  assert.equal(first.status, "submitted");
  const submitted = assessments[0].attempts.find((a) => a.attemptNo === 2);
  assert.equal(submitted.status, "submitted");
  assert.equal(submitted.score, submitted.maxScore);
  assert(submitted.score > 0);
  await button(item, "Đóng đề").click();
  await button(teacher, "Đóng đề").click();
  await item.getByText(/Đã đóng/).waitFor();

  if (process.argv.includes("--screenshots")) {
    const folder = resolve(root, "docs/user-guide/screenshots");
    writeFileSync(resolve(folder, "21-retake.png"), teacherShot);
    writeFileSync(resolve(folder, "student-history.png"), historyShot);
    writeFileSync(resolve(folder, "22-retry.png"), retryShot);
  }
  console.log(
    "Retake grant, immutable prior attempt and second submission passed",
  );
} finally {
  await browser?.close();
  django("User.objects.filter(username=name).delete()");
}
