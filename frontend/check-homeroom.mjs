// Run with ./dev on the same disposable local pilot database.
// POSTGRES_DB=ta_pilot_1798604284 node frontend/check-homeroom.mjs [--screenshots]
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { writeFileSync, readFileSync } from "node:fs";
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

const note = "Nhắc em mang sách đọc thêm";
const privateNote = "Trao đổi riêng sau giờ học";
const api = origin + "api/years/2026/";
const noNotes = (s) => {
  const text = JSON.stringify(s);
  for (const secret of [note, privateNote])
    assert(!text.includes(secret), "Private note was exposed");
};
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
    await page.goto(origin + "?year=2026&step=homeroom");
    await page.locator("#username").fill(username + suffix);
    await page.locator("#password").fill(password);
    await button(page, "Đăng nhập").click();
    await button(page, "Bật lớp").waitFor();
    return page;
  };
  const teacher = await login();
  const { join, credentials } = await (
    await teacher.request.get(api + "assignments/?class=4A")
  ).json();
  const token = credentials[0].token;
  const setDate = async (date) => {
    const response = teacher.waitForResponse(
      (r) => r.url().includes("/homeroom/") && r.url().includes("date=" + date),
    );
    await teacher.locator("#homeroom-date").fill(date);
    assert.equal((await (await response).json()).date, date);
  };
  const action = async (label) => {
    const [response] = await Promise.all([
      teacher.waitForResponse(
        (r) =>
          r.url().includes("/homeroom/") && r.request().method() === "POST",
      ),
      button(teacher, label).click(),
    ]);
    assert(response.ok(), label + " failed with " + response.status());
    return response.json();
  };
  await setDate("2026-09-30");
  assert.equal((await action("Bật lớp")).enabled, true);
  const field = (name) => teacher.getByLabel(name, { exact: true });
  const section = teacher
    .locator("section")
    .filter({ has: teacher.getByRole("heading", { name: "Lớp chủ nhiệm" }) })
    .last();
  const press = async (idx, label) => button(teacher, label).nth(idx).click();
  const save = () => action("Lưu điểm danh và ghi chú");
  const picker = teacher.getByRole("region", {
    name: "Gọi học sinh ngẫu nhiên",
  });
  const drawButton = button(picker, "Gọi ngẫu nhiên");
  const resetButton = button(picker, "Bắt đầu lại");
  const current = picker.getByRole("status");
  const draw = async () => {
    await drawButton.click();
    const selected = await current.innerText();
    const match = [
      ["An", "001"],
      ["Bình", "002"],
      ["Chi", "003"],
    ].filter(
      ([name, code]) => selected.includes(name) && selected.includes(code),
    );
    assert.equal(
      match.length,
      1,
      "Expected exactly one student with matching code",
    );
    return match[0][1];
  };
  const tab=name=>teacher.getByRole("tab",{name,exact:true}).click();
  await tab("Thu chi");
  await teacher.getByText("Thu chi lớp",{exact:true}).waitFor();
  await tab("Nề nếp");
  await drawButton.waitFor();
  assert(await drawButton.isDisabled(), "No student marked yet");
  await press(0, "Có mặt");
  await press(1, "Vắng");
  await press(2, "Có phép");
  await teacher.locator('[data-slot="collapsible"]').first().getByRole("button").first().click();
  await field("Ghi chú điểm danh An").fill(note);
  await tab("Học sinh");
  await teacher.getByRole("button",{name:/An · 001/}).click();
  await field("Ghi chú riêng An").fill(privateNote);
  await field("Nhóm An").fill("Tổ 1");
  await field("Vai trò An").fill("Lớp trưởng");
  await field("Chỗ ngồi An").fill("Bàn 2");
  await tab("Tổng quan");
  const timeline = teacher.getByRole("region", {
    name: "Nhật ký hoạt động lớp",
  });
  await timeline.getByText("Chưa có hoạt động nào.").waitFor();
  const first = await save();
  await timeline.getByText(/Có mặt 1 · Vắng 1/).waitFor();
  assert.deepEqual(first.summary, {
    present: 1,
    absent: 1,
    late: 0,
    excused: 1,
  });
  const an = first.students[0];
  assert.deepEqual(
    [an.note, an.attendanceNote, an.group, an.role, an.seat],
    [privateNote, note, "Tổ 1", "Lớp trưởng", "Bàn 2"],
  );
  await tab("Nề nếp");
  assert.equal(await draw(), "001");
  assert(
    await drawButton.isDisabled(),
    "Absent and excused students were not eligible",
  );
  await press(1, "Muộn");
  const revised = await save();
  assert.equal(revised.students[1].history[0].changes[0].status, "absent");
  assert.deepEqual(revised.summary, {
    present: 1,
    absent: 0,
    late: 1,
    excused: 1,
  });
  const firstPick = await draw();
  const picked = await capture(teacher, picker);
  noNotes(await picker.innerText());
  const secondPick = await draw();
  assert.deepEqual([firstPick, secondPick].sort(), ["001", "002"]);
  assert(await drawButton.isDisabled());
  await resetButton.click();
  assert(await drawButton.isEnabled());
  assert(["001", "002"].includes(await draw()));
  await setDate("2026-10-01");
  await teacher
    .locator("[aria-pressed=true]")
    .and(button(teacher, "Có mặt"))
    .waitFor({ state: "hidden" });
  assert(await drawButton.isDisabled());
  assert(
    !/001|002/.test(await picker.innerText()),
    "Picker retained another day’s selection",
  );
  for (const i of [0, 1, 2]) await press(i, "Có mặt");
  const weekly = await save();
  assert.deepEqual(weekly.summary, {
    present: 4,
    absent: 0,
    late: 1,
    excused: 1,
  });
  const round = [await draw(), await draw(), await draw()];
  assert.deepEqual(round.sort(), ["001", "002", "003"]);
  assert(await drawButton.isDisabled());
  await resetButton.click();
  assert.equal(weekly.students[0].note, privateNote);
  assert.equal(weekly.students[0].attendanceNote, "");
  assert.equal(weekly.students[0].history.length, 2);
  const select = async (label, name) => {
    await field(label).click();
    await teacher.getByRole("option", { name, exact: true }).click();
  };
  const csv = async (expected) => {
    const [file] = await Promise.all([
      teacher.waitForEvent("download"),
      teacher.getByText("Tải CSV", { exact: true }).click(),
    ]);
    const raw = readFileSync(await file.path(), "utf8");
    assert(
      raw.startsWith(
        "\uFEFFstudent_code,student_name,from,to,present,absent,late,excused",
      ),
    );
    assert(raw.includes(expected));
    noNotes(raw);
    assert(!raw.includes(token) && !raw.includes(join));
  };
  await csv("002,Bình,2026-09-28,2026-10-04,1,0,1,0");
  const profile = teacher.locator("article").first();
  if (!(await profile.getByLabel("Ghi chú điểm danh An").isVisible()))
    await profile.getByText("Ghi chú và lịch sử", { exact: true }).click();
  await profile.getByText("Lịch sử điểm danh", { exact: true }).click();
  await teacher.getByText(note, { exact: false }).first().waitFor();
  const history = await capture(teacher, section);
  await tab("Tổng quan");
  await timeline.getByText(/Có mặt 3 · Vắng 0/).waitFor();
  await timeline.getByText(/Có mặt 1 · Vắng 0 · Muộn 1/).waitFor();
  noNotes(await timeline.innerText());

  await teacher.emulateMedia({ media: "print" });
  const printed = await teacher.locator("body").innerText();
  assert(printed.includes("Điểm danh lớp 4A"));
  noNotes(printed);
  await teacher.emulateMedia({ media: "screen" });

  const monthly = teacher.waitForResponse((r) =>
    r.url().includes("period=month"),
  );
  await select("Khoảng báo cáo", "Theo tháng");
  assert.deepEqual((await (await monthly).json()).summary, {
    present: 3,
    absent: 0,
    late: 0,
    excused: 0,
  });
  await csv("002,Bình,2026-10-01,2026-10-31,1,0,0,0");
  const overview = await capture(teacher, section);
  for (const width of [1400, 768, 375, 320]) {
    await teacher.setViewportSize({ width, height: 900 });
    const toolbar = teacher.locator("#homeroom-period").locator("../..");
    const metrics = await toolbar.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const labels = [...node.querySelectorAll("label")];
      const date = node.querySelector('[data-slot="input-group"]').getBoundingClientRect();
      const period = node.querySelector("#homeroom-period").getBoundingClientRect();
      return {
        linked: labels.length === 2 && labels.every(label => label.control),
        top: labels[0].getBoundingClientRect().top - box.top,
        bottom: box.bottom - node.lastElementChild.getBoundingClientRect().bottom,
        aligned: widthCheck(),
        fits: node.scrollWidth <= node.clientWidth && box.right <= innerWidth,
      };
      function widthCheck() {
        return innerWidth < 640 ? date.bottom < period.top : date.bottom === period.bottom;
      }
    });
    assert(metrics.linked && metrics.aligned && metrics.fits, JSON.stringify(metrics));
    assert(Math.abs(metrics.top - metrics.bottom) <= 1, JSON.stringify(metrics));
    if (process.argv.includes("--screenshots"))
      await toolbar.screenshot({path: "/tmp/homeroom-toolbar-" + width + ".png"});
  }
  await teacher.setViewportSize({width:1400,height:1040});
  const refresh = button(timeline, "Làm mới nhật ký");
  const route = "**/activity/**";
  await teacher.route(route, (r) => r.abort(), { times: 1 });
  await refresh.click();
  await timeline.getByText("Không tải được nhật ký").waitFor();
  django(`
roster = StudentRoster.objects.get(year__teacher__username=name, class_code="4A")
from datetime import datetime, timedelta
from django.utils import timezone
stamp = timezone.make_aware(datetime(2026, 10, 1, 8, 15))
test = roster.assessment_set.create(title="Unit 3 · My school", published=stamp, status="published")
for pupil in roster.students.all():
    test.attempts.create(student=pupil,status="submitted",submitted=stamp+timedelta(minutes=20))
notice=roster.announcements.create(title="Chuẩn bị sách bài tập", body="hidden-body")
roster.announcements.filter(pk=notice.pk).update(published_at=stamp-timedelta(days=1))
`);
  await refresh.click();
  await timeline.getByText(/3 lượt nộp bài/).waitFor();
  await timeline.getByText(/Đăng thông báo/).waitFor();
  assert(!(await timeline.innerText()).includes("hidden-body"));
  const activityShot = await capture(teacher, timeline);
  const feed = timeline.getByRole("list");
  await feed.focus();
  await teacher.keyboard.press("End");
  await teacher.waitForFunction(() => document.activeElement.scrollTop > 0);
  django(
    "StudentRoster.objects.get(year__teacher__username=name, class_code='4A').assessment_set.all().delete()",
  );
  await teacher.setViewportSize({ width: 375, height: 812 });
  await tab("Nề nếp");
  await button(teacher, "Có mặt").first().focus();
  await teacher.keyboard.press("Space");
  assert.equal(
    await button(teacher, "Có mặt").first().getAttribute("aria-pressed"),
    "false",
  );
  await teacher.keyboard.press("Space");
  assert.equal(
    await button(teacher, "Có mặt").first().getAttribute("aria-pressed"),
    "true",
  );
  assert(
    await teacher.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    "Mobile overflow",
  );
  await save();
  if (await button(teacher, "Hủy thay đổi").count())
    await button(teacher, "Hủy thay đổi").click();
  await select("Lớp chủ nhiệm", "Lớp 4B");
  await button(teacher, "Bật lớp").waitFor();
  const blocked=teacher.waitForResponse(r=>r.url().includes("/homeroom/")&&r.request().method()==="POST");
  await button(teacher,"Bật lớp").click();
  assert.equal((await blocked).status(),409);
  assert.equal(await timeline.count(),0);
  assert.equal(await drawButton.count(),0);
  const other = await login("_other");
  const url = api + "homeroom/?class=4A&date=2026-09-30&period=week";
  const unrelated = await (await other.request.get(url)).json();
  assert.equal(unrelated.enabled, false);
  noNotes(unrelated);
  const student = await browser.newPage({
    viewport: { width: 375, height: 812 },
  });
  for (const access of [{ join }, { join, token }]) {
    const loads = ["work", "attempts", "practice-attempts"].map((p) =>
      student.waitForResponse(origin + "api/" + p + "/"),
    );
    await student.goto(origin + "#" + new URLSearchParams(access));
    for (const resp of await Promise.all(loads)) {
      assert(resp.ok());
      noNotes(await resp.json());
    }
    await student.getByText("Hiện chưa có bài tập nào.").waitFor();
    noNotes(await student.locator("main").innerText());
    assert.equal((await student.request.get(url)).status(), 401);
    assert.equal(
      (await student.request.get(api + "activity/?class=4A")).status(),
      401,
    );
    assert.equal(
      (await student.request.get(url + "&format=csv")).status(),
      401,
    );
  }
  if (process.argv.includes("--screenshots")) {
    const folder = resolve(root, "docs/user-guide/screenshots");
    writeFileSync(resolve(folder, "16-homeroom.png"), overview);
    writeFileSync(resolve(folder, "17-attendance.png"), history);
    writeFileSync(resolve(folder, "18-picker.png"), picked);
    writeFileSync(resolve(folder, "23-activity.png"), activityShot);
  }
  console.log(
    "Homeroom activation, random picker, daily attendance correction, history, weekly/monthly CSV, class/teacher isolation and private notes passed",
  );
} finally {
  try {
    await browser?.close();
  } finally {
    django("User.objects.filter(username__in=[name,name+'_other']).delete()");
  }
}
