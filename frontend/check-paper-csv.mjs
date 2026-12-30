// Run with ./dev on the same disposable local pilot database.
// POSTGRES_DB=ta_pilot_1798604284 node frontend/check-paper-csv.mjs [--screenshots]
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
  await teacher.goto(origin + "?year=2026&step=assessments&class=4A");
  await teacher.locator("#username").fill(username);
  await teacher.locator("#password").fill(password);
  await button(teacher, "Đăng nhập").click();
  const region = teacher.getByRole("region", { name: "Bài giấy", exact: true });
  await button(teacher, "Mở nhập bài giấy").click();
  const key = region.getByLabel("Đáp án câu 1");
  await key.waitFor();
  const api = origin + "api/years/2026/";
  const online = async () =>
    (await (await teacher.request.get(api + "assessments/?class=4A")).json())
      .assessments[0];
  const initial = await online();
  const endpoint = api + "paper/?class=4A&id=" + initial.id;
  const csv = region.getByRole("region", { name: "Nhập điểm từ CSV" });
  const upload = csv.getByLabel("Tệp điểm CSV");
  const preview = button(csv, "Xem trước CSV");
  const confirm = button(csv, "Xác nhận nhập điểm");
  const header = "\ufeffstudent_code,score,max_score,comment\r\n";
  const file = async (rows) => {
    await upload.setInputFiles({
      name: "diem-lop-4A.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(header + rows.join("\r\n") + "\r\n"),
    });
  };
  const paper = async () => (await teacher.request.get(endpoint)).json();
  const send = async (control) => {
    const [response] = await Promise.all([
      teacher.waitForResponse(
        (r) => r.url().includes("/paper/") && r.request().method() === "POST",
      ),
      control.click(),
    ]);
    assert(response.ok(), await response.text());
    return response.json();
  };
  await file([
    "001,4,5,Tốt",
    "001,2,5,Trùng",
    "999,3,5,Sai lớp",
    "002,6,5,=1+1",
  ]);
  const bad = await send(preview);
  assert(!bad.ready && !bad.token);
  for (const row of bad.rows.slice(1)) assert(row.errors.length);
  assert.deepEqual((await paper()).results, []);
  if (await confirm.count()) assert(await confirm.isDisabled());
  await button(csv, "Hủy xem trước").click();
  await file(["001,4,5,=1+1"]);
  const formula = await send(preview);
  assert(!formula.ready && !formula.token && formula.rows[0].errors.length);
  await button(csv, "Hủy xem trước").click();
  await file(['001,4,5,"Tốt, cần ôn thêm từ vựng"', "002,5,5,Hoàn thành tốt"]);
  await teacher.route(endpoint, (route) => route.abort(), { times: 1 });
  await preview.click();
  await csv.getByText("Không thể nhập CSV").waitFor();
  assert.deepEqual((await paper()).results, []);
  const good = await send(preview);
  assert(good.ready && good.token);
  assert.deepEqual((await paper()).results, []);
  await confirm.waitFor();
  assert(await confirm.isDisabled());
  await csv.getByRole("checkbox").click();
  assert(await confirm.isEnabled());
  const screenshot = await capture(teacher, csv);
  await teacher.setViewportSize({ width: 375, height: 812 });
  assert(
    await teacher.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    "Mobile overflow",
  );
  await teacher.route(
    "**/api/years/2026/paper/**",
    async (route) => {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ error: "Máy chủ tạm thời không khả dụng." }),
      });
    },
    { times: 1 },
  );
  await confirm.click();
  await csv.getByText("Không thể nhập CSV").waitFor();
  await csv.getByRole("checkbox").click();
  assert.deepEqual((await paper()).results, []);
  // The database commits, but the response never reaches the teacher.
  await teacher.route(
    endpoint,
    async (route) => {
      const response = await route.fetch();
      assert(response.ok());
      await route.abort();
    },
    { times: 1 },
  );
  await confirm.click();
  await csv.getByText("Không thể nhập CSV").waitFor();
  assert(await confirm.isDisabled());
  const committed = (await paper()).results;
  assert.equal(committed.length, 2);
  await csv.getByRole("checkbox").click();
  const result = await send(confirm);
  assert.deepEqual(result.results, committed);
  assert.equal(result.results.length, 2);
  await teacher.getByText("Đã nhập điểm từ CSV.").waitFor();
  const records = (await paper()).results;
  assert.equal(
    records.find((r) => r.code === "001").comment,
    "Tốt, cần ôn thêm từ vựng",
  );
  assert.equal(records.find((r) => r.code === "002").score, 5);
  assert.deepEqual((await online()).attempts, initial.attempts);
  await teacher.reload();
  await button(teacher, "Mở nhập bài giấy").click();
  await region.getByLabel("Điểm bài giấy An").waitFor();
  assert.equal(await region.getByLabel("Điểm bài giấy An").inputValue(), "4");
  if (process.argv.includes("--screenshots"))
    writeFileSync(
      resolve(root, "docs/user-guide/screenshots/25-paper-csv.png"),
      screenshot,
    );
  console.log(
    "Paper CSV validation, preview, confirmation, online isolation, mobile layout and reload passed",
  );
} finally {
  try {
    await browser?.close();
  } finally {
    django("User.objects.filter(username=name).delete()");
  }
}
