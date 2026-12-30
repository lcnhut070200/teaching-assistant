// Run with ./dev on the same disposable local pilot database.
// POSTGRES_DB=ta_pilot_1798604284 node frontend/check-assessments.mjs [--screenshots]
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
`);

let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const teacher = await browser.newPage({
    viewport: { width: 1150, height: 980 },
  });
  teacher.setDefaultTimeout(9000);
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
  await button(teacher, "Soạn đề thủ công").click();
  await form.locator("#assessment-title").fill(title);
  await form.locator("#assessment-instructions").fill("Chọn một đáp án đúng.");
  await form.getByLabel("Nội dung câu 1").fill(prompt);
  await form.getByLabel("Đáp án 1 câu 1",{exact:true}).fill(answer);
  await form.getByLabel("Đáp án 2 câu 1",{exact:true}).fill("In the playground.");
  await form.getByRole("checkbox").first().click();
  const authoring = await capture(teacher, form);
  await button(form, "Lưu bản nháp").click();
  const item = teacher.locator("article").filter({ hasText: title });
  await button(item, "Mở cho học sinh").click();
  await item.getByText(/Đang mở/).waitFor();
  const pending = item.locator("details").filter({ hasText: "Chưa nộp:" });
  await pending
    .getByText("Chưa nộp: 2 · Chưa bắt đầu: 2 · Đang làm: 0")
    .waitFor();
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
  await button(student, "Bắt đầu làm bài").click();
  const choice = student.getByRole("button", { name: /In the library/ });
  await choice.click();
  const saved = student.waitForResponse(origin + "api/attempts/");
  await button(student, "Lưu bài làm").click();
  assert((await saved).ok());
  await teacher.reload();
  await pending
    .getByText("Chưa nộp: 2 · Chưa bắt đầu: 1 · Đang làm: 1")
    .click();
  await pending.getByText("An (001) · Đang làm").waitFor();
  await pending.getByText("Bình (002) · Chưa bắt đầu").waitFor();
  const progress = student.locator('[aria-label="Tiến độ học tập"]');
  await progress.getByText("Đang làm").locator("..").getByText("1").waitFor();
  const missing = await capture(teacher, pending);
  await student.reload();
  await choice.waitFor();
  assert.equal(await choice.getAttribute("aria-pressed"), "true");
  const attempt = await capture(student, student.locator("main"));
  await student.route(
    "**/api/attempts/",
    async (route) => {
      const accepted = await route.fetch();
      assert(accepted.ok());
      await route.abort("failed");
    },
    { times: 1 },
  );
  await button(student, "Nộp bài kiểm tra").click();
  await button(student, "Xác nhận nộp").click();
  await student.getByText("Không thể cập nhật bài").waitFor();
  assert.equal(await choice.getAttribute("aria-pressed"), "true");
  await button(student, "Nộp bài kiểm tra").click();
  await button(student, "Xác nhận nộp").click();
  await student.getByText("Đã nộp bài kiểm tra").waitFor();
  await progress.getByText("Đã nộp").locator("..").getByText("1").waitFor();
  assert(!leaked, "Student credential appeared in a request URL");
  await teacher.reload();
  await item.getByText(/Đã nộp: 1/).waitFor();
  await pending
    .getByText("Chưa nộp: 1 · Chưa bắt đầu: 1 · Đang làm: 0")
    .click();
  await pending.getByText("Bình (002) · Chưa bắt đầu").waitFor();
  assert.equal(await pending.locator("li").count(), 1);
  const result = await teacher.request.get(
    origin + "api/years/2026/assessments/?class=4A",
  );
  const { assessments } = await result.json();
  assert.equal(assessments[0].attempts.length, 1);
  const [submitted] = assessments[0].attempts;
  assert.equal(submitted.status, "submitted");
  assert.equal(submitted.score, submitted.maxScore);
  assert(submitted.score > 0);
  await button(item, "Đóng bài").click();
  await item.getByText(/Đã đóng/).waitFor();

  await teacher.goto(origin + "?year=2026&step=results");
  await teacher.getByText("An (001)", { exact: true }).waitFor();
  const history = await capture(teacher, teacher.locator("main"));
  const download = teacher.waitForEvent("download");
  await teacher.getByRole("button", { name: /Tải Excel/ }).click();
  assert.equal((await download).suggestedFilename(), "ket-qua.xlsx");
  await teacher.getByLabel("Tên hoặc mã học sinh").fill("002");
  await button(teacher, "Áp dụng bộ lọc").click();
  await teacher.getByText(/Chưa có lượt nộp phù hợp/).waitFor();
  await teacher.goto(origin + "?year=2026&step=home");
  await teacher.getByText(/2 học sinh ·/).waitFor();
  await teacher.getByText(/Đóng bài kiểm tra ·/).waitFor();
  const home = await capture(teacher, teacher.locator("main"));
  await teacher.goto(origin + "?year=2026&step=assessments");
  await button(teacher, "Nhập đề Word/PDF").click();
  const templateDownload = teacher.waitForEvent("download");
  await button(teacher, "Tải mẫu").click();
  const template = await templateDownload;
  await teacher
    .locator('input[type="file"]')
    .setInputFiles({
      name: "sample.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: readFileSync(await template.path()),
    });
  await button(teacher, "Xem trước đề nhập").click();
  await teacher.getByLabel("Nội dung câu 2").waitFor();
  assert.equal(
    await teacher.getByLabel("Nội dung câu 1").inputValue(),
    "Choose the colour.",
  );
  django(`
year = AcademicYear.objects.get(teacher__username=name)
year.targets = {"4A": 1, "4B": 0}
year.save()
StudentRoster.objects.create(year=year, class_code="4B", join_code=token_urlsafe(24))
`);
  await teacher.goto(origin + "?year=2026&step=assessments");
  await teacher.getByText("Tổng số đề", {exact:true}).waitFor();
  await button(teacher, "Mở chi tiết").waitFor();
  await teacher.getByLabel("Tìm đề thi").fill("no matches");
  await teacher.getByText("Không có đề phù hợp với bộ lọc.").waitFor();
  await teacher.getByLabel("Tìm đề thi").fill(title);
  await button(teacher, "Mở chi tiết").click();
  await teacher.locator("article").filter({hasText:title}).waitFor();
  await button(teacher, "Quay lại thư viện đề thi").click();
  await button(teacher, "Tạo đề thi").click();
  await button(teacher, "Soạn đề thủ công").click();
  await form.locator("#assessment-title").waitFor();
  if (process.argv.includes("--screenshots")) {
    const folder = resolve(root, "docs/user-guide/screenshots");
    writeFileSync(resolve(folder, "26-missing.png"), missing);
    writeFileSync(resolve(folder, "27-home.png"), home);
    writeFileSync(resolve(folder, "30-results.png"), history);
    writeFileSync(resolve(folder, "28-assessments.png"), authoring);
    writeFileSync(resolve(folder, "12-attempt.png"), attempt);
  }
  console.log(
    "Assessment authoring, publishing, public access, resume, grading and closure passed",
  );
} finally {
  await browser?.close();
  django("User.objects.filter(username=name).delete()");
}
