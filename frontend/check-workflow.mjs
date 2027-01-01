import { chromium } from "playwright";
import axe from "axe-core";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";

const django = (...args) =>
  execFileSync("../.venv/bin/python", ["../backend/manage.py", ...args], {
    encoding: "utf8",
  }).trim();
const code = django("invite","--uses","1");
const user = "qa-" + randomUUID(),
  password = "Test!" + randomUUID().replaceAll("-", "") + "#" + randomUUID();
const browser = await chromium.launch({ channel: "chrome" });
const url = "http://127.0.0.1:5188/?year=2026&week=14";
const multi = Boolean(process.env.MULTI_GRADE);
const grades = multi ? [1, 4] : [4];
const notes4 = multi ? "#notes-4" : "#notes";
let page;
async function guideShot(name) {
  if (!process.env.GUIDE) return;
  await page.mouse.move(1, 1);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: import.meta.dirname + "/../docs/user-guide/screenshots/" + name + ".png",
    fullPage: true, animations: "disabled", caret: "hide",
  });
}
const button = (name) =>
  page.getByRole(
    "button",
    name.startsWith("Thứ ")
      ? { name: new RegExp("^" + name + "(?: |$)") }
      : { name, exact: true },
  );
async function audit() {
  // Audit the settled controls after upload and export buttons become enabled.
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(requestAnimationFrame);
    await Promise.allSettled(document.getAnimations()
      .filter(animation => animation instanceof CSSTransition)
      .map(animation => animation.finished));
  });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  const issues = await page.evaluate(async () =>
    (
      await axe.run(document.body, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
        },
      })
    ).violations.map((v) => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]),
  );
  console.log("axe", issues);
  assert.deepEqual(
    issues.filter(
      ([id, html]) =>
        !(id === "aria-hidden-focus" && html.includes("focus-guard")),
    ),
    [],
  );
}
async function visit(width) {
  page = await browser.newPage({ viewport: { width, height: 860 } });
  page.setDefaultTimeout(9000);
  await page.addInitScript(axe.source);
  await page.goto(url);
  await button("Đăng nhập").waitFor();
  await audit();
}
async function credentials() {
  await page.locator("#username").fill(user);
  await page.locator("#password").fill(password);
}
async function downloadFrom(locator) {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    locator.click(),
  ]);
  assert.equal(await download.failure(), null);
  return download;
}
const wordLinks = () => page.getByRole("link", { name: /^Tải Word/ });
async function checkReports() {
  await wordLinks()
    .nth(grades.length - 1)
    .waitFor({ timeout: 45000 });
  const paths = {};
  for (const link of await wordLinks().all()) {
    const href = await link.getAttribute("href");
    const id = href.match(/exports\/(\d+)\//)?.[1];
    assert(id);
    const file = await downloadFrom(link);
    const name = file.suggestedFilename();
    assert.match(name, /^Tuan-14-Khoi-[14]-default\.docx$/);
    paths[name.replace(".docx", "-" + id + ".docx")] = await file.path();
  }
  let zipPath = "";
  if (multi) {
    const zip = await downloadFrom(button("Tải các file riêng (ZIP)"));
    assert.match(zip.suggestedFilename(), /\.zip$/i);
    zipPath = await zip.path();
  }
  execFileSync("../.venv/bin/python", [
    "-c",
    `
import json, sys
from pathlib import Path
from zipfile import ZipFile
from docx import Document

paths, grades = json.loads(sys.argv[1]), json.loads(sys.argv[2])
assert len(paths) == len(grades)
for grade in grades:
    entry, = [key for key in paths if key.startswith(f"Tuan-14-Khoi-{grade}-default-")]
    doc = Document(paths[entry])
    assert doc.core_properties.title.endswith(f"TUẦN 14 – KHỐI {grade}")
if sys.argv[3]:
    with ZipFile(sys.argv[3]) as archive:
        assert archive.testzip() is None
        assert sorted(archive.namelist()) == sorted(paths)
        for entry, path in paths.items():
            assert archive.read(entry) == Path(path).read_bytes()
`,
    JSON.stringify(paths),
    JSON.stringify(grades),
    zipPath,
  ]);
}
try {
  await visit(1280);
  await button("Đăng ký").click();
  await credentials();
  await page.locator("#confirm").fill(password);
  await page.locator("#code").fill(code);
  await page.getByRole("checkbox", { name: /Tôi đồng ý/ }).check();
  await page.locator("#code").press("Enter");
  const filePanel = page.locator("input[type=file]");
  const library = page.getByRole("navigation", { name: "Loại tài liệu" });
  const openCategory = (name) => library.getByRole("button", { name }).click();
  const assertCategory = async (name) => {
    await page.getByRole("heading", { name, exact: true }).waitFor();
    assert.equal(await filePanel.getAttribute("aria-label"), name);
  };
  const ppct = page.getByText("PPCT.pdf", { exact: true });
  const unit8 = page.getByText("Unit 8.pdf", { exact: true });
  const unit9 = page.getByText("Unit 9.pdf", { exact: true });
  const upload = async (name, saved, grade = 4) => {
    await filePanel.setInputFiles(
      "../data/hoclieu/grade-" + grade + "/" + name + ".pdf",
    );
    await button("Tải lên").click();
    await saved.waitFor();
    await page.getByText("Đã lưu 1 tệp.", { exact: true }).waitFor();
  };
  const toDraft = button("Xem trước báo giảng");
  const selectGrade4 = async () => {
    const tab = page.getByRole("tab", { name: "Khối 4" });
    await tab.click();
  };
  await button("Bắt đầu thiết lập").click();
  if (process.env.FILES_FIRST) {
    await button("Tiện ích").click(); await page.getByRole("region",{name:"Tiện ích"}).getByRole("button",{name:"PPCT và giáo án Mở tài liệu theo khối và mẫu Word chung"}).click();
    await selectGrade4();
    await assertCategory("Phân phối chương trình");
    await upload("PPCT", ppct);
    await page.reload();
    await button("Tiện ích").click(); await page.getByRole("region",{name:"Tiện ích"}).getByRole("button",{name:"PPCT và giáo án Mở tài liệu theo khối và mẫu Word chung"}).click();
    await openCategory(/Phân phối/);
    await selectGrade4();
    await ppct.waitFor();
    await button("Tiện ích").click(); await button("Mở xuất báo giảng").click();
    await page
      .getByRole("heading", { name: "Chưa thiết lập năm học" })
      .waitFor();
    await audit();
    await button("Thiết lập năm học").last().click();
  }
  await page.locator("#firstMonday").fill("2026-09-07");
  await audit();
  await button("Lưu năm học").click();
  await button("Tạo lớp").click();
  await button("Chỉnh sửa danh sách lớp").click();
  for (const name of multi ? ["4C1", "4C2", "1A"] : ["4C1", "4C2"]) {
    await button("Thêm lớp").click();
    await page.locator("#class-name").fill(name);
    assert.equal(await page.locator("#class-quota").count(), 0);
    await button("Áp dụng").click();
  }
  await button("Lưu lớp học").click();
  await button("Lớp 4C1").waitFor();
  await button("Tiện ích").click();
  await page.getByRole("region", {name:"Tiện ích"}).getByRole("button",{name:/^Thời khóa biểu/}).click();
  // Saving the school year suggests the current week. This fixture covers week 14.
  const weekPicker = page.getByRole("combobox", { name: "Tuần học" });
  await weekPicker.click();
  await page.getByRole("option", { name: "Tuần 14", exact: true }).click();
  async function setQuota(name, quota) {
    await button("Sửa lớp " + name).click();
    await page.locator("#class-quota").fill(String(quota));
    await button("Áp dụng").click();
  }
  await setQuota("4C1", 4);
  for (const [name, times] of [
    [
      "4C1",
      [
        "Thứ hai, Sáng, tiết 3",
        "Thứ ba, Sáng, tiết 3",
        "Thứ tư, Sáng, tiết 2",
        "Thứ năm, Sáng, tiết 1",
      ],
    ],
    [
      "4C2",
      [
        "Thứ ba, Chiều, tiết 1",
        "Thứ tư, Sáng, tiết 4",
        "Thứ tư, Chiều, tiết 2",
        "Thứ năm, Chiều, tiết 2",
      ],
    ],
  ]) {
    for (const time of times) {
      await button(time + ", trống").click();
      await button("Áp dụng").click();
      await button(time + ", lớp " + name).waitFor();
    }
  }
  if (multi) {
    await setQuota("1A", 2);
    for (const period of [1, 2]) {
      await button("Thứ hai, Sáng, tiết " + period + ", trống").click();
      await button("Áp dụng").click();
      await button("Thứ hai, Sáng, tiết " + period + ", lớp 1A").waitFor();
    }
  }
  await button("Lưu thời khóa biểu").click(); await button("Xem trước báo giảng").click();
  await page.locator(notes4).waitFor();
  await button("Tiện ích").click(); await page.getByRole("region",{name:"Tiện ích"}).getByRole("button",{name:"PPCT và giáo án Mở tài liệu theo khối và mẫu Word chung"}).click();
  if (multi) {
    // Reproduce a saved one-period draft preceding the new annual roster.
    django(
      "shell",
      "-c",
      `
from plans.models import AcademicYear, WeeklyDraft
year = AcademicYear.objects.get(teacher__username='${user}', start=2026)
year.targets["1B"] = 2
year.schedule.extend([[5,0,1,"1B"],[5,0,2,"1B"]])
year.save()
WeeklyDraft.objects.create(year=year, grade=1, week=14, monday="2026-12-07",
    notes="Khối một", targets={"1A":1}, schedule=[[0,0,1,"1A"]])
`,
    );
    await page.reload();
    await assertCategory("Phân phối chương trình");
  }
  await selectGrade4();
  if (!process.env.FILES_FIRST) {
    await assertCategory("Phân phối chương trình");
    await upload("PPCT", ppct);
    await button("Bổ sung Unit 8, Unit 9").click();
  }
  await assertCategory("Giáo án");
  assert.equal(await ppct.count(), 0);
  await upload("Unit 8", unit8);
  await toDraft.click();
  await page.locator(notes4).fill("Giữ ghi chú");
  if (multi) await page.locator("#notes").fill("Khối một");
  await button("Tiện ích").click(); await page.getByRole("region",{name:"Tiện ích"}).getByRole("button",{name:"PPCT và giáo án Mở tài liệu theo khối và mẫu Word chung"}).click();
  await selectGrade4();
  await assertCategory("Giáo án");
  await openCategory(/Mẫu Word/);
  await assertCategory("Mẫu Word");
  assert.equal(await ppct.count(), 0);
  assert.equal(await unit8.count(), 0);
  await openCategory(/Phân phối/);
  await button("Bổ sung Unit 9").click();
  await assertCategory("Giáo án");
  await unit8.waitFor();
  await upload("Unit 9", unit9);
  await openCategory(/Phân phối/);
  await ppct.waitFor();
  assert.equal(await unit8.count(), 0);
  assert.equal(await unit9.count(), 0);
  await openCategory(/Giáo án/);
  await unit8.waitFor();
  await unit9.waitFor();
  assert.equal(await ppct.count(), 0);
  if (multi) {
    await page.getByRole("tab", { name: "Khối 1" }).click();
    await openCategory(/Phân phối/);
    assert.equal(await ppct.count(), 0);
    await page
      .getByRole("tabpanel")
      .getByText(/Lịch năm học hiện có 1A/)
      .waitFor();
    assert.equal(await page.getByRole("alert").count(), 0);
    await upload("PPCT", ppct, 1);
    await button("Bổ sung Unit 7").click();
    assert.equal(await unit8.count(), 0);
    await upload("Unit 7", page.getByText("Unit 7.pdf", { exact: true }), 1);
    await audit();
  }
  await toDraft.click();
  assert.equal(await page.locator(notes4).inputValue(), "Giữ ghi chú");
  if (multi) {
    assert.equal(await page.locator("#notes").inputValue(), "Khối một");
    const apply = button("Dùng lịch năm cho khối 1");
    await button("Xem thay đổi").click();
    await page.waitForFunction(
      (el) => document.activeElement === el,
      await apply.elementHandle(),
    );
    await apply.click();
    const added = button("Thứ bảy, Sáng, tiết 1, lớp 1B");
    await added.waitFor();
    await button("Hủy thay đổi").click();
    await apply.waitFor();
    assert.equal(await added.count(), 0);
    await apply.click();
    await added.waitFor();
    await page.locator(notes4).fill("Giữ ghi chú");
    assert.match(
      await button("Thứ hai, Sáng, tiết 1, lớp 1A").getAttribute("data-lesson"),
      /Unit 7/,
    );
  }
  assert.match(
    await button("Thứ hai, Sáng, tiết 3, lớp 4C1").getAttribute("data-lesson"),
    /Unit 8/,
  );
  if (multi) {
    await page.getByText("Đã lưu lúc").waitFor();
    assert.equal(await button("Dùng lịch năm cho khối 1").count(), 0);
    assert.equal(await button("Xem thay đổi").count(), 0);
    await button("Thứ bảy, Sáng, tiết 1, lớp 1B").waitFor();
  }
  await guideShot("06-weekly-preview");
  await page.getByRole("navigation", { name:"Các bước lập báo giảng" }).getByRole("button",{name:"Xuất Word",exact:true}).click();
  for (const grade of grades) {
    const checkbox = page.getByRole("checkbox", {
      name: "Chọn khối " + grade,
      exact: true,
    });
    await checkbox.waitFor();
    if (!(await checkbox.isChecked())) await checkbox.click();
  }
  await button("Xuất theo mẫu mặc định").click();
  await checkReports();
  await guideShot("08-export");
  if (multi) {
    await page
      .getByRole("region", { name: "Khối 1", exact: true })
      .getByText("Đánh dấu đã nộp")
      .click();
    await button("Xác nhận").click();
    await page.getByText(/^Đã nộp bản #/).waitFor();
  }
  await page.reload();
  if (multi) {
    await page.getByText(/^Đã nộp bản #/).waitFor();
    assert.equal(await page.getByText("Tải bản đã nộp").count(), 1);
    await button("Tổng quan năm học").click();
    const row = page.getByRole("row").filter({ has: button("Tuần 14") });
    await row.getByText("Đã nộp").waitFor();
    await row.getByText("Đã xuất").waitFor();
    await page.keyboard.press("Escape");
  }
  await wordLinks()
    .nth(grades.length - 1)
    .waitFor();
  await button("Xem trước").click();
  await page.getByRole("combobox", { name: "Tuần học" }).click();
  await page.getByRole("option", { name: "Tuần 15", exact: true }).click();
  await page
    .getByRole("heading", { name: "Xem trước báo giảng tuần 15" })
    .waitFor();
  assert.equal(await page.locator(notes4).inputValue(), "");
  assert.match(
    await button("Thứ hai, Sáng, tiết 3, lớp 4C1").getAttribute("data-lesson"),
    /Unit 9/,
  );
  if (!multi) {
    // Opening an untouched week and going to export must not write a draft.
    const stored = () =>
      django(
        "shell",
        "-c",
        `
from plans.models import WeeklyDraft
print(WeeklyDraft.objects.filter(year__teacher__username='${user}',week=15).count())`,
      )
        .split("\n")
        .at(-1);
    await page.getByRole("navigation", { name:"Các bước lập báo giảng" }).getByRole("button",{name:"Xuất Word",exact:true}).click();
    await button("Xuất theo mẫu mặc định").waitFor();
    assert.equal(stored(), "0");
    await button("Xuất theo mẫu mặc định").click();
    await wordLinks().first().waitFor({ timeout: 45000 });
    assert.equal(stored(), "1");
    assert.match(
      (await downloadFrom(wordLinks().first())).suggestedFilename(),
      /Tuan-15-Khoi-4/,
    );
  }
  await button("Tài khoản giáo viên").click();
  await button("Đăng xuất").click();
  await button("Đăng nhập").waitFor();
  await visit(375);
  await credentials();
  await page.locator("#password").press("Enter");
  await page.locator("#notes").waitFor();
  assert.equal(await page.locator(notes4).inputValue(), "Giữ ghi chú");
  if (multi)
    assert.equal(await page.locator("#notes").inputValue(), "Khối một");
  await audit();
  await button("Xuất Word").click();
  await wordLinks()
    .nth(grades.length - 1)
    .waitFor();
  await downloadFrom(wordLinks().first());
  await audit();
  if (multi) {
    await button("Mở menu").click();
    await button("Tiện ích").click();
    await page.getByRole("region", { name: "Tiện ích" })
      .getByRole("button", { name: /^Thời khóa biểu/ }).click();
    const toggle = button("Thay đổi tuần dự phòng");
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    await page.getByText("Đã bố trí cả hai tiết vào tuần 35").waitFor();
    await toggle.click();
    await page
      .getByRole("combobox", { name: "Tiết dự phòng 1 khối 1" })
      .click();
    await page
      .getByRole("option", { name: "Tuần 14 · tiết 1", exact: true })
      .click();
    await button("Lưu thời khóa biểu").click(); await button("Xem trước báo giảng").click();
    const slot = button("Thứ hai, Sáng, tiết 1, lớp 1A");
    assert.match(await slot.getAttribute("data-lesson"), /Unit 7/);
    const reminder = page.getByText("Tuần này có tiết dự phòng · Khối 1");
    assert.equal(await reminder.count(), 0);
    await button("Dùng lịch năm cho khối 1").click();
    await reminder.waitFor();
    assert.match(await slot.getAttribute("data-lesson"), /Tiết dự phòng/);
    await button("Chọn tiết nghỉ").click();
    const off = page.getByRole("checkbox", { name: /Sáng tiết 2 · 1A/ });
    await off.click();
    await audit();
    await page.getByText("Đã lưu lúc").waitFor();
    await page.reload();
    assert.match(await slot.getAttribute("data-lesson"), /Tiết dự phòng/);
    assert.match(
      await button("Thứ hai, Sáng, tiết 2, lớp 1A").getAttribute("data-lesson"),
      /Nghỉ/,
    );
    assert.equal(await page.locator("#notes").inputValue(), "Khối một");
    await button("Chọn tiết nghỉ").click();
    assert(await off.isChecked());
    await reminder.waitFor();
    await button("Khôi phục lịch mặc định").click();
    await page
      .getByRole("dialog")
      .getByText("Bỏ đánh dấu nghỉ cho 1 tiết.")
      .waitFor();
    await button("Khôi phục").click();
    await page.getByText("Đã khôi phục lịch tuần 14").waitFor();
    assert.equal(await button("Khôi phục lịch mặc định").count(), 0);
    await page.getByText(/Đã lưu lúc/).waitFor();
    await page.reload();
    assert.equal(await page.locator("#notes").inputValue(), "Khối một");
    await button("Chọn tiết nghỉ").click();
    assert(!(await off.isChecked()));
    await reminder.waitFor();
  }
  console.log("OK");
} catch (e) {
  console.log((await page.locator("body").innerText()).slice(-550));
  throw e;
} finally {
  await browser.close();
  django(
    "shell",
    "-c",
    `
from django.contrib.auth import get_user_model
from plans.models import Material, Export, Invitation
from hashlib import sha256
u=get_user_model().objects.filter(username='${user}')
for m in Material.objects.filter(year__teacher__in=u): m.source.delete(save=False)
for e in Export.objects.filter(draft__year__teacher__in=u): e.result.delete(save=False)
u.delete()
issued=Invitation.objects.get(digest=sha256(b'${code}').hexdigest())
issued.redemption_set.all().delete()
issued.delete()`,
  );
}
