// Run with ./dev on the same disposable local pilot database.
// POSTGRES_DB=ta_pilot_1798604284 node frontend/check-paper.mjs [--screenshots]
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
from django.utils import timezone
with transaction.atomic():
    teacher = User.objects.create_user(username=name, password=os.environ["PILOT_PASSWORD"])
    year = AcademicYear.objects.create(teacher=teacher, start=2026, first_monday="2026-09-07",
        school="Tiểu học Minh Họa", name="Giáo viên mẫu", schedule=[[0, 0, 1, "4A"],[1,0,1,"4B"]], targets={"4A": 1, "4B":1})
    StudentRoster.objects.create(year=year,class_code="4B",join_code=token_urlsafe(24))
    roster = StudentRoster.objects.create(year=year, class_code="4A", join_code=token_urlsafe(24))
    student=roster.students.create(student_code="001", display_name="An")
    roster.students.create(student_code="002", display_name="Bình")
    test=roster.assessment_set.create(title="Unit 3 – My school",status="published",published=timezone.now())
    question=test.questions.create(position=1,kind="single_choice",prompt="Where do you read books?",points=2)
    question.options.create(position=1,text="In the library.",correct=True)
    question.options.create(position=2,text="On the playground.")
    test.questions.create(position=2,kind="short_text",prompt="Name one school subject.",points=3)
    test.attempts.create(student=student,score=3,max_score=5,status="submitted",submitted=timezone.now())
`);

let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const teacher = await browser.newPage({
    viewport: { width: 1360, height: 1100 },
  });
  teacher.setDefaultTimeout(10000);
  await teacher.goto(origin + "?year=2026&step=home");
  await teacher.locator("#username").fill(username);
  await teacher.locator("#password").fill(password);
  await button(teacher, "Đăng nhập").click();
  const region = teacher.getByRole("region", { name: "Bài giấy", exact: true });
  await button(teacher.locator("main"), "Chấm bài giấy").first().click();
  await button(teacher, "Nhập bài giấy").click();
  const key = region.getByLabel("Đáp án câu 1");
  await key.waitFor();
  const api = origin + "api/years/2026/";
  const online = async () =>
    (await (await teacher.request.get(api + "assessments/?class=4A")).json())
      .assessments[0];
  const initial = await online();
  const endpoint = api + "paper/?class=4A&id=" + initial.id;
  const comment = "Cần luyện thêm từ vựng.";
  const rubric = "English, Maths hoặc tên môn học phù hợp.";
  const write = async (control) => {
    const [saved] = await Promise.all([
      teacher.waitForResponse(
        (r) => r.url().includes("/paper/") && r.request().method() === "POST",
      ),
      control.click(),
    ]);
    assert(saved.ok(), await saved.text());
    return saved.json();
  };
  assert(await button(region, "In đáp án").isDisabled());
  await key.fill("A");
  await region.getByLabel("Đáp án câu 2").fill(rubric);
  const saved = await write(button(region, "Lưu đáp án"));
  assert.equal(saved.key.answers[1].answer, rubric);
  await teacher.evaluate(() => {
    window.print = () => {
      const paper = document.querySelector("#paper-print");
      window.lastPrint = paper.innerText;
      window.copy = paper.cloneNode(true);
    };
  });
  const print = async (label) => {
    await teacher.evaluate(() => {
      window.lastPrint = null;
    });
    await button(region, label).click();
    await teacher.evaluate(() => document.body.append(window.copy));
    await teacher.emulateMedia({ media: "print" });
    const printed = await teacher.locator("body").innerText();
    assert(!printed.includes(comment) && !printed.includes("Bình"));
    if (process.env.PAPER_PDF_DIR)
      await teacher.pdf({
        format: "A4",
        margin: { top: "15mm", bottom: "15mm", left: "15mm", right: "15mm" },
        path: resolve(process.env.PAPER_PDF_DIR, label + ".pdf"),
      });
    await teacher.evaluate(() => window.copy.remove());
    await teacher.emulateMedia({ media: "screen" });
    return printed;
  };
  const score = region.getByLabel("Điểm bài giấy An");
  const second = region.getByLabel("Điểm bài giấy Bình");
  const row = region.getByRole("group", { name: "An (001)", exact: true });
  const save = button(row, "Lưu điểm bài giấy");
  await score.fill("4");
  await region.getByLabel("Nhận xét bài giấy An").fill(comment);
  await second.fill("2");
  const result = await write(save);
  assert.equal(result.results.length, 1);
  assert.equal(result.results[0].score, 4);
  assert.equal(result.results[0].comment, comment);
  assert.equal(await second.inputValue(), "2");
  await button(
    region.getByRole("group", { name: "Bình (002)" }),
    "Hủy thay đổi",
  ).click();
  const sheet = await print("In phiếu trả lời");
  assert(
    sheet.includes("PHIẾU TRẢ LỜI") &&
      sheet.includes("Where do you read books?"),
  );
  assert(
    !sheet.includes("Đáp án:") &&
      !sheet.includes(rubric) &&
      !sheet.includes(comment) &&
      !sheet.includes("Bình") &&
      !sheet.includes("An (001)"),
  );
  const solution = await print("In đáp án");
  assert(solution.includes(rubric) && !solution.includes(comment));
  assert.deepEqual((await online()).attempts, initial.attempts);
  assert.equal(
    (await teacher.request.get(endpoint.replace("4A", "4B"))).status(),
    404,
  );
  const guest = await browser.newPage();
  assert.equal((await guest.request.get(endpoint)).status(), 401);
  await teacher.reload();
  await button(teacher, "Nhập bài giấy").click();
  await teacher.waitForFunction(
    () =>
      document.querySelector('[aria-label="Điểm bài giấy An"]')?.value === "4",
  );
  assert.equal(await key.inputValue(), "A");
  const screenshot = await capture(teacher, region);
  await score.fill("5");
  await save.click();
  await row.getByText("Dữ liệu đã lưu sẽ được thay thế").waitFor();
  const correction = await write(save);
  assert.equal(correction.results[0].score, 5);
  await teacher.setViewportSize({ width: 375, height: 812 });
  assert(
    await teacher.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    "Mobile overflow",
  );
  if (process.argv.includes("--screenshots"))
    writeFileSync(
      resolve(root, "docs/user-guide/screenshots/24-paper-results.png"),
      screenshot,
    );
  console.log(
    "Paper key, sheet privacy, manual scores, online isolation and reload passed",
  );
} finally {
  try {
    await browser?.close();
  } finally {
    django("User.objects.filter(username=name).delete()");
  }
}
