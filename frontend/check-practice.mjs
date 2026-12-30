// Run with ./dev on the same disposable local pilot database.
// POSTGRES_DB=ta_pilot_1798604284 node frontend/check-practice.mjs [--screenshots]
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

const title = "Unit 3 – My school";
const prompt = "Where can you read books?";
const right = "In the library.";
const wrong = "In the playground.";
const explanation = "A library is a place to read and borrow books.";
function sample(extension) {
  const lines = [
    "1. " + prompt,
    "A. " + right,
    "B. " + wrong,
    "Answer: A",
    "Explanation: " + explanation,
  ];
  const buffer = execFileSync(resolve(root, ".venv/bin/python"), [
    "-c",
    `
import sys, json, pymupdf
from io import BytesIO
from docx import Document
lines = json.loads(sys.argv[1])
if sys.argv[2] == "docx":
    document = Document()
    for line in lines:
        document.add_paragraph(line)
    stream = BytesIO()
    document.save(stream)
    sys.stdout.buffer.write(stream.getvalue())
else:
    with pymupdf.open() as document:
        document.new_page().insert_text((72,72), "\\n".join(lines))
        sys.stdout.buffer.write(document.tobytes())
`,
    JSON.stringify(lines),
    extension,
  ]);
  return {
    name: "Unit 3." + extension,
    mimeType:
      extension === "pdf"
        ? "application/pdf"
        : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer,
  };
}
django(`
with transaction.atomic():
    teacher = User.objects.create_user(username=name, password=os.environ["PILOT_PASSWORD"])
    year = AcademicYear.objects.create(teacher=teacher, start=2026, first_monday="2026-09-07",
        school="Tiểu học Minh Họa", name="Giáo viên mẫu", schedule=[[0, 0, 1, "4A"],[1,0,1,"4B"]], targets={"4A": 1,"4B":1})
    year.targets["4C"]=0
    year.save()
    StudentRoster.objects.create(year=year, class_code="4C", join_code=token_urlsafe(24)).students.create(student_code="001", display_name="An")
    for code in ("4A","4B"):
        roster = StudentRoster.objects.create(year=year, class_code=code, join_code=token_urlsafe(24))
        roster.students.create(student_code="001", display_name="An")
`);
let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const teacher = await browser.newPage({
    viewport: { width: 1150, height: 1024 },
  });
  teacher.setDefaultTimeout(15000);
  await teacher.goto(origin + "?year=2026&step=practice");
  await teacher.locator("#username").fill(username);
  await teacher.locator("#password").fill(password);
  await button(teacher, "Đăng nhập").click();
  await button(teacher,"Tạo đề ôn tập").click();
  const form = teacher
    .locator("form")
    .filter({ has: teacher.locator("#practice-title") });
  await form.locator("#practice-title").waitFor();
  let expected;
  for (const extension of ["docx", "pdf"]) {
    await teacher
      .locator('input[type=file][accept*=".' + extension + '"]')
      .setInputFiles(sample(extension));
    const loaded = teacher.waitForResponse(/assessments\/import\/$/);
    await button(teacher, "Xem trước đề nhập").click();
    const response = await loaded;
    assert(
      response.ok(),
      "File preview failed: " + extension + " " + response.status(),
    );
    const preview = await response.json();
    assert.deepEqual(preview.warnings, []);
    assert.equal(preview.questions.length, 1);
    assert.equal(preview.questions[0].prompt, prompt);
    assert.deepEqual(
      preview.questions[0].options.map((o) => o.correct),
      [true, false],
    );
    if (expected) assert.deepEqual(preview, expected);
    expected = preview;
    await teacher.waitForFunction(
      (value) =>
        Array.from(document.querySelectorAll("textarea")).some(
          (t) => t.value === value,
        ),
      prompt,
    );
  }
  const api = origin + "api/years/2026/";
  const overview = api + "practice/";
  assert.deepEqual(
    (await (await teacher.request.get(overview)).json()).sets,
    [],
  );
  await button(form,"Thêm lựa chọn").click();
  await button(form,"Xóa đáp án 2 câu 1").click();
  assert(await button(form,"Xóa đáp án 1 câu 1").isDisabled());
  await form.getByLabel("Đáp án 2 câu 1",{exact:true}).fill(wrong);
  await button(form,"Thêm câu").click();
  await button(form,"Xóa câu 2").click();
  await form.locator("#practice-title").fill(title);
  await form
    .locator("#practice-instructions")
    .fill("Chọn một đáp án rồi xem lời giải.");
  for (const code of ["4A", "4B"]) {
    const checkbox = form.getByRole("checkbox", { name: "Lớp " + code });
    if (!(await checkbox.isChecked())) await checkbox.click();
  }
  await form.getByRole("checkbox", { name: /Tôi đã kiểm tra/ }).check();
  const authoring = await capture(teacher, form);
  await button(form, "Công bố bộ đề").waitFor({ state: "visible" });
  await teacher.waitForFunction(
    () => !Array.from(document.querySelectorAll('button[type="submit"]')).some((button) => button.textContent?.includes("Công bố bộ đề") && button.disabled),
  );
  const publish = teacher.waitForResponse(
    (r) => r.url() === overview && r.request().method() === "POST",
  );
  await button(form, "Công bố bộ đề").click();
  const created = await publish;
  assert(created.ok(), "Failed to publish " + created.status());
  const { sets, bank } = await created.json();
  assert.equal(sets.length, 2);
  assert.equal(bank.length, 1);
  assert.deepEqual(sets.map((s) => s.classCode).sort(), ["4A", "4B"]);
  const { join, credentials } = await (
    await teacher.request.get(api + "assignments/?class=4A")
  ).json();
  const token = credentials[0].token;
  const student = await browser.newPage({
    viewport: { width: 375, height: 810 },
  });
  student.setDefaultTimeout(15000);
  let leaked = false;
  student.on("request", (r) => {
    if (r.url().includes(token) || r.url().includes(join)) leaked = true;
  });
  await student.goto(origin + "#" + new URLSearchParams({ join }));
  await student.getByText(title, { exact: true }).waitFor();
  assert.equal(await student.getByText(prompt).count(), 0);
  await student.goto(origin + "#" + new URLSearchParams({ join, token }));
  await button(student, wrong).waitFor();
  assert.equal(await student.getByText(explanation).count(), 0);
  for (const [i, choice] of [wrong, right].entries()) {
    if (i) await button(student, "Làm lại").click();
    await button(student, choice).click();
    const result = student.waitForResponse(/practice-attempts\/$/);
    await button(student, "Nộp lượt luyện tập").click();
    const response = await result;
    assert(response.ok(), await response.text());
    const [item] = (await response.json()).sets;
    assert.equal(item.attempts, i + 1);
    assert.equal(item.latest.score, i);
    assert.equal(item.latest.answers[0].explanation, explanation);
    await student.getByText(explanation, { exact: false }).first().waitFor();
  }
  assert(!leaked);
  const feedback = await capture(student, student.locator("main"));
  const refreshed = teacher.waitForResponse((r) => r.url() === overview);
  await button(teacher, "Cập nhật danh sách").click();
  const progress = (await (await refreshed).json()).sets;
  for (const item of progress) {
    assert.equal(item.submitted, item.classCode === "4A" ? 1 : 0);
    assert.equal(item.attempts, item.classCode === "4A" ? 2 : 0);
  }
  await teacher.getByText("Tổng lượt ôn",{exact:true}).locator("..").getByText("2",{exact:true}).waitFor();
  const search = teacher.getByLabel("Tìm đề ôn");
  await search.fill("unknown");
  await teacher.getByText("Không tìm thấy đề phù hợp.").waitFor();
  await search.clear();
  await teacher.getByLabel("Lọc lớp ôn tập").click();
  await teacher.getByRole("option",{name:"Lớp 4A"}).click();
  await teacher.getByText("Tổng số đề ôn",{exact:true}).locator("..").getByText("1",{exact:true}).waitFor();
  await teacher.goto(origin+"?year=2026&step=students&class=4C");
  const tab=name=>teacher.getByRole("tab",{name,exact:true}).click();
  await teacher.getByRole("heading",{name:"Quản lý lớp học"}).waitFor();
  const classes=await capture(teacher,teacher.locator("main"));
  await tab("Bài tập");
  await button(teacher,"Chọn từ Kho đề").click();
  await button(teacher,"Chọn đề").first().click();
  const dialog=teacher.getByRole("dialog");
  await dialog.getByText(/In the library/).waitFor();
  const assignShot=await capture(teacher,dialog);
  await button(dialog,"Giao đề cho lớp 4C").click();
  await teacher.getByText("Đã giao đề",{exact:true}).waitFor();
  const copy=(await (await teacher.request.get(overview)).json()).sets.find(s=>s.classCode==="4C");
  assert.equal(copy.mode,"practice");
  assert.equal(copy.questions[0].options[0].correct,true);
  assert.equal(copy.attempts,0);
  if (process.argv.includes("--screenshots")) {
    writeFileSync(resolve(root,"docs/user-guide/screenshots/36-classes.png"),classes);
    writeFileSync(resolve(root,"docs/user-guide/screenshots/37-assign.png"),assignShot);
    const folder = resolve(root, "docs/user-guide/screenshots");
    writeFileSync(resolve(folder, "14-practice.png"), authoring);
    writeFileSync(resolve(folder, "15-feedback.png"), feedback);
  }
  console.log(
    "DOCX and PDF preview, multi-class publishing, retries, explanations and class totals passed",
  );
} finally {
  try {
    await browser?.close();
  } finally {
    django("User.objects.filter(username=name).delete()");
  }
}
