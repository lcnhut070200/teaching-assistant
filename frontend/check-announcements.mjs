// Run with ./dev on the same disposable local pilot database.
// POSTGRES_DB=ta_pilot_1798604284 node frontend/check-announcements.mjs [--screenshots]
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

const api = origin + "api/years/2026/";
django(`
with transaction.atomic():
    for suffix in ("", "_other"):
        teacher = User.objects.create_user(username=name+suffix, password=os.environ["PILOT_PASSWORD"])
        year = AcademicYear.objects.create(teacher=teacher, start=2026, first_monday="2026-09-07",
            school="Tiểu học Minh Họa", name="Giáo viên mẫu", schedule=[[0,0,1,"4A"],[1,0,1,"4B"]], targets={"4A":1,"4B":1})
        for code in ("4A","4B"):
            roster = StudentRoster.objects.create(year=year, class_code=code, join_code=token_urlsafe(24))
            for idx, student in enumerate(["An", "Bình", "Chi"], 1):
                roster.students.create(student_code=f"{idx:03}", display_name=student)
`);
let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const login = async (suffix = "") => {
    const page = await browser.newPage({
      viewport: { width: 1400, height: 1040 },
    });
    page.setDefaultTimeout(12000);
    await page.goto(origin + "?year=2026&step=students");
    await page.locator("#username").fill(username + suffix);
    await page.locator("#password").fill(password);
    await button(page, "Đăng nhập").click();
    await page.getByRole("tab",{name:"Thông báo"}).click();
    await region(page).getByLabel("Tiêu đề thông báo").waitFor();
    return page;
  };
  const region = (page) =>
    page.getByRole("region", { name: "Thông báo lớp", exact: true });
  const title = "Chuẩn bị cho tiết Tiếng Anh thứ Sáu";
  const body =
    "Các em mang theo sách bài tập và bút màu để làm thẻ từ vựng theo nhóm.";
  const teacher = await login();
  const panel = region(teacher);
  const links = async (code) =>
    (await teacher.request.get(api + "assignments/?class=" + code)).json();
  const { join, credentials } = await links("4A");
  const token = credentials[0].token;
  const other = await links("4B");
  const action = async (label) => {
    const [response] = await Promise.all([
      teacher.waitForResponse(
        (r) =>
          r.url().includes("/announcements/") &&
          r.request().method() === "POST",
      ),
      button(panel, label).click(),
    ]);
    assert(response.ok());
    const { announcements } = await response.json();
    assert.equal(announcements.length, 1);
    assert.equal(announcements[0].title, title);
    assert.equal(announcements[0].body, body);
    return announcements[0];
  };
  await panel.getByLabel("Tiêu đề thông báo").fill(title);
  await panel.getByLabel("Nội dung thông báo").fill(body);
  assert.equal((await action("Đăng thông báo")).withdrawnAt, null);
  await button(panel, "Thu hồi").waitFor();
  const overview = await capture(teacher, panel);
  const path = api + "announcements/?class=4A";
  const unrelated = await login("_other");
  assert.deepEqual(
    (await (await unrelated.request.get(path)).json()).announcements,
    [],
  );
  const read = async (access, visible) => {
    const page = await browser.newPage({
      viewport: { width: 375, height: 812 },
    });
    try {
      const work = page.waitForResponse(origin + "api/work/");
      await page.goto(origin + "#" + new URLSearchParams(access));
      const { announcements } = await (await work).json();
      await page.getByText("Hiện chưa có bài tập nào.").waitFor();
      assert.equal((await page.request.get(path)).status(), 401);
      if (!visible) {
        assert.deepEqual(announcements, []);
        assert.equal(await region(page).count(), 0);
        assert(!(await page.locator("main").innerText()).includes(title));
        return;
      }
      assert.equal(announcements.length, 1);
      assert.equal(announcements[0].body, body);
      await region(page).getByText(title, { exact: true }).waitFor();
      await region(page).getByText(body, { exact: true }).waitFor();
      assert.equal(await button(page, "Thu hồi").count(), 0);
      return await capture(page, region(page));
    } finally {
      await page.close();
    }
  };
  const notice = await read({ join }, true);
  await read({ join, token }, true);
  await read({ join: other.join }, false);
  await read({ join: other.join, token: other.credentials[0].token }, false);
  assert((await action("Thu hồi")).withdrawnAt);
  await button(panel, "Thu hồi").waitFor({ state: "hidden" });
  await teacher.reload();
  await panel.getByText(title, { exact: true }).waitFor();
  assert.equal(await button(panel, "Thu hồi").count(), 0);
  await read({ join }, false);
  await read({ join, token }, false);
  if (process.argv.includes("--screenshots")) {
    const folder = resolve(root, "docs/user-guide/screenshots");
    writeFileSync(resolve(folder, "19-announcements.png"), overview);
    writeFileSync(resolve(folder, "20-notice.png"), notice);
  }
  console.log(
    "Class announcements, shared and individual links, teacher and class isolation, withdrawal and history passed",
  );
} finally {
  try {
    await browser?.close();
  } finally {
    django("User.objects.filter(username__in=[name,name+'_other']).delete()");
  }
}
