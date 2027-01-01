import { chromium } from "playwright";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import axe from "axe-core";
const browser = await chromium.launch({ channel: "chrome" });
const p = await browser.newPage({
  viewport: { width: Number(process.env.WIDTH || 1180), height: 820 },
});
p.setDefaultTimeout(5500);
const button = (name) => p.getByRole("button", { name, exact: true });
const click = (name) => button(name).click();
const shot = async (file) => {
  await p.mouse.move(1, 1);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(250);
  if (process.env.GUIDE)
    await p.screenshot({
      path: "../docs/user-guide/screenshots/" + file + ".png",
      fullPage: true,
      animations: "disabled",
    });
  const issues = await p.evaluate(async () =>
    (
      await axe.run(document.body, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
        },
      })
    ).violations.map((x) => [x.id, x.nodes[0].target]),
  );
  console.log(file, issues);
  assert.deepEqual(issues, []);
};
const user = "demo" + Date.now();
const password = crypto.randomUUID();
const code = execFileSync(
  "../.venv/bin/python",
  ["../backend/manage.py", "invite", "--uses", "1"],
  { encoding: "utf8" },
).trim();
try {
  await p.addInitScript(axe.source);
  await p.goto(
    "http://127.0.0.1:5188/?year=2026&theme=" + (process.env.THEME || "teal"),
  );
  await click("Đăng ký bằng mã mời");
  for (const [id, v] of Object.entries({
    username: user,
    password,
    confirm: password,
    code,
  }))
    await p.locator("#" + id).fill(v);
  await p.getByRole("checkbox").click();
  await click("Đăng ký");
  await button("Bắt đầu thiết lập").waitFor();
  await shot("31-welcome");
  await click("Tài khoản giáo viên");
  await click("Thông tin tài khoản");
  await p.locator("#displayName").fill("Nguyễn Thị An");
  await click("Lưu thông tin tài khoản");
  await p.getByRole("dialog").waitFor({ state: "hidden" });
  await click("Bắt đầu thiết lập");
  assert.equal(await p.locator("#teacher,#school").count(), 0);
  await p.locator("#firstMonday").fill("2026-09-09");
  await p.getByText("Xem trước 35 tuần",{exact:true}).waitFor();
  await shot("32-school");
  await click("Lưu năm học");
  await click("Tạo lớp");
  await click("Chỉnh sửa danh sách lớp");
  await click("Thêm lớp");
  await p.locator("#class-name").fill("4A");
  assert.equal(await p.locator("#class-quota").count(), 0);
  await p.locator("#class-role").click();
  await p.getByRole("option", { name: "Lớp chủ nhiệm" }).click();
  await click("Áp dụng");
  await click("Thêm lớp");
  await p.locator("#class-name").fill("3B");
  await p.locator("#class-role").click();
  assert(await p.getByRole("option", { name: "Lớp chủ nhiệm" }).isDisabled());
  await p.keyboard.press("Escape");
  await click("Áp dụng");
  await p.evaluate(() => scrollTo(0, 0));
  await shot("33-class");
  await click("Lưu lớp học");
  await button("Lớp 4A").waitFor();
  await shot("34-goals");
  const goal = p.url();
  const card = (code) =>
    p.getByRole("region", { name: "Thẻ lớp " + code, exact: true });
  const dialogClosed = () =>
    p.locator('[data-slot="dialog-content"]').waitFor({ state: "hidden" });
  assert.equal(await p.getByText("Tiếng Anh", { exact: true }).count(), 0);
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  const roles = p.getByRole("group", { name: "Vai trò" });
  await roles.getByRole("button", { name: "Tất cả" }).press("ArrowRight");
  await p.keyboard.press("Space");
  const homeroom = roles.getByRole("button", { name: "Chủ nhiệm" });
  assert.equal(await homeroom.getAttribute("aria-pressed"), "true");
  assert.equal(await card("3B").count(), 0);
  await p.keyboard.press("Space");
  assert.equal(await homeroom.getAttribute("aria-pressed"), "true");
  await roles.getByRole("button", { name: "Bộ môn" }).click();
  assert.equal(await card("4A").count(), 0);
  await p.getByRole("combobox", { name: "Khối", exact: true }).click();
  await p.getByRole("option", { name: "Khối 4" }).click();
  await p.locator('[data-slot="empty"][data-kind="filter"]')
    .getByRole("button", { name: "Xóa bộ lọc" }).click();
  await p.getByLabel("Tìm lớp học").fill("khối 4");
  assert.equal(await card("3B").count(), 0);
  await p.getByLabel("Tìm lớp học").fill("");
  await p.getByLabel("Tìm lớp học").fill("4a");
  await click("Tạo lớp mới");
  await click("Hủy");
  await dialogClosed();
  assert.equal(await p.getByLabel("Tìm lớp học").inputValue(), "4a");
  await click("Tạo lớp mới");
  await p.locator("#class-name").fill("5C");
  await shot("38-create-class");
  await click("Lưu lớp học");
  await dialogClosed();
  await click("Sửa lớp 5C");
  await p.locator("#class-name").fill("5D");
  await click("Lưu lớp học");
  await dialogClosed();
  await p.reload();
  await click("Lưu trữ lớp 5D");
  await click("Hủy");
  await click("Lưu trữ lớp 5D");
  await click("Xác nhận lưu trữ");
  await dialogClosed();
  assert.equal(await card("5D").count(), 0);
  await p.getByRole("tab", {name:/Đã lưu trữ/}).click();
  await click("Xem chi tiết");
  await p.getByText("Bản lưu chưa có học sinh").waitFor();
  await click("Hủy");
  await p.getByRole("tab", {name:/Đang hoạt động/}).click();
  await click("Tạo lớp mới");
  await p.locator("#class-name").fill("5D");
  await click("Lưu lớp học");
  await click("Khôi phục lớp");
  await dialogClosed();
  await click("Lưu trữ lớp 5D");
  await click("Xác nhận lưu trữ");
  await dialogClosed();
  for (const [name, page] of [
    ["Lớp 4A", "students"],
    ["Quản lý học sinh", "students"],
    ["Đề thi", "assessments"],
    ["Ôn tập", "practice"],
  ]) {
    await card("4A").getByRole("button", { name, exact: true }).click();
    await p.waitForURL(
      (url) =>
        url.pathname === "/"+page &&
        url.searchParams.get("class") === "4A",
    );
    const label = page === "students" ? "Học sinh lớp 4A" : name;
    await p.waitForFunction((label) => document.title === label + " | Lên Lớp", label);
    await p.goto(goal);
  }
  await card("4A").getByRole("button",{name:"Quản lý học sinh"}).click();
  await p.getByRole("tab",{name:"Bài tập"}).click();
  const tab=name=>p.getByRole("tab",{name,exact:true});
  await tab("Học sinh").click();
  await p.goBack();
  assert.equal(await tab("Bài tập").getAttribute("aria-selected"),"true");
  await p.goForward();
  await button("Nhập từ Excel").waitFor();
  await shot("class-empty");
  await click("Thêm học sinh");
  await p.locator("#student-name").fill("Nguyễn Thị Bình");
  await p.locator("#student-code").fill("001");
  await click("Xem trước");
  const confirmRoster=async()=>{
    const dialog=p.getByRole("dialog");
    await dialog.getByRole("checkbox").click();
    await click("Xác nhận nhập");
    await dialogClosed();
  };
  await confirmRoster();
  await button("Sửa Nguyễn Thị Bình").waitFor();
  await shot("03-students");
  await click("Thao tác khác");
  await click("Xóa danh sách");
  await p.getByRole("dialog").getByText(/Xóa danh sách lớp 4A/).waitFor();
  await shot("roster-clear");
  await click("Hủy");
  await dialogClosed();
  await button("Sửa Nguyễn Thị Bình").waitFor();
  await p.getByLabel("Tìm học sinh").fill("binh");
  await click("Sửa Nguyễn Thị Bình");
  await p.locator("#student-group").fill("Tổ 1");
  await click("Xem trước");
  await confirmRoster();
  await p.getByText(/001 · Tổ 1/).waitFor();
  await p.getByLabel("Tìm học sinh").fill("unknown");
  await click("Xóa tìm kiếm");
  const download=p.waitForEvent("download");
  await p.getByRole("link",{name:"Tải danh sách Excel"}).click();
  const roster=await download;
  assert.match(roster.suggestedFilename(),/xlsx$/);
  await click("Nhập từ Excel");
  await p.locator('input[accept*="xlsx"]').setInputFiles({name:"4A.xlsx",mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",buffer:await (await import("node:fs/promises")).readFile(await roster.path())});
  await click("Xem trước");
  await p.getByText(/Giữ nguyên 1/).waitFor();
  await shot("10-preview");
  await p.keyboard.press("Escape");
  await dialogClosed();
  await click("Liên kết làm bài của Nguyễn Thị Bình (001)");
  const personal = await p.getByRole("textbox", {name:"Liên kết riêng",exact:true}).inputValue();
  assert(new URLSearchParams(new URL(personal).hash.slice(1)).has("token"));
  assert.equal(await p.getByRole("link",{name:"Mở trang làm bài"}).getAttribute("href"),personal);
  await p.keyboard.press("Escape");
  await dialogClosed();
  await click("Chia sẻ lớp");
  const link=await p.getByLabel("Liên kết lớp trong mã QR").inputValue();
  assert.match(link,/#join=/);
  assert(!link.includes("token"));
  const png=p.waitForEvent("download");
  await click("Mã QR");
  await click("Tải QR");
  assert.match((await png).suggestedFilename(),/png$/);
  await p.keyboard.press("Escape");
  await dialogClosed();
  await click("Xóa Nguyễn Thị Bình (001)");
  await click("Hủy");
  await dialogClosed();
  await click("Xóa Nguyễn Thị Bình (001)");
  await click("Xóa khỏi lớp");
  await dialogClosed();
  await click("Thao tác khác");
  await click("Hoàn tác");
  await click("Xác nhận");
  await button("Sửa Nguyễn Thị Bình").waitFor();
  await p.getByRole("combobox",{name:"Lớp học",exact:true}).click();
  await p.getByRole("option",{name:"Lớp 3B"}).click();
  await p.getByRole("heading",{name:"Quản lý lớp học · Lớp 3B"}).waitFor();
  await p.getByText("0 học sinh",{exact:true}).waitFor();
  await p.goBack();
  await button("Sửa Nguyễn Thị Bình").waitFor();
  await p.goto("http://127.0.0.1:5188/students?year=2026&class=5D");
  await p.getByText("Không tìm thấy lớp trong năm học này").waitFor();
  assert.equal(await button("Thêm học sinh").count(),0);
  await p.goBack();
  await button("Sửa Nguyễn Thị Bình").waitFor();
  await shot("36-classes");
  if (p.viewportSize().width < 768) await click("Mở menu");
  await click("Tiện ích");
  const utilities = p.getByRole("region", {name:"Tiện ích"});
  await utilities.waitFor();
  assert.equal(await utilities.getByRole("combobox").count(),0);
  assert.equal(await utilities.getByRole("button").count(),5);
  await utilities.getByRole("button",{name:/Xuất file báo giảng/}).waitFor();
  await shot("39-utilities");
  await utilities.getByRole("button",{name:/^Thời khóa biểu/}).click();
  await p.getByRole("heading",{name:"Thời khóa biểu",exact:true}).first().waitFor();
  await p.waitForFunction(() => document.title === "Thời khóa biểu | Lên Lớp");
  await p.getByRole("button", {name:"Thêm hoạt động",exact:true}).click();
  const activityDialog = p.getByRole("dialog",{name:"Thêm hoạt động ngoài PPCT"});
  await activityDialog.getByLabel("Tên hoạt động").fill("Tập kèn trống");
  await activityDialog.getByRole("button",{name:"Hủy",exact:true}).click();
  await activityDialog.waitFor({state:"hidden"});
  await p.goBack();
  await p.waitForFunction(() => document.title === "Tiện ích | Lên Lớp");
  await p.getByRole("button", { name: /^PPCT và giáo án/ }).click();
  assert.equal(new URL(p.url()).searchParams.has("class"), false);
  await p.getByRole("tab", {name:/Khối 4/}).click();
  await p.getByRole("heading", { name: "Thư viện tài liệu" }).waitFor();
  const journey = p.getByRole("navigation", { name: "Các bước lập báo giảng" });
  assert.equal(await journey.getByRole("button", { name: "Tiếp tục xếp lịch" }).count(), 0);
  await journey.getByRole("button", { name: "Thời khóa biểu", exact: true }).click();
  await click("Sửa lớp 4A");
  await p.locator("#class-quota").fill("2");
  await click("Áp dụng");
  for (const day of ["hai", "tư"]) {
    if (day === "tư" && Number(process.env.WIDTH || 1180) < 768) {
      await p.getByRole("combobox", { name: "Ngày hiển thị" }).click();
      await p.getByRole("option", { name: "Thứ tư" }).click();
    }
    await click("Thứ " + day + ", Sáng, tiết 1, trống");
    await click("Áp dụng");
  }
  await shot("35-schedule");
  await click("Lưu thời khóa biểu");
  await click("Xem trước báo giảng");
  await p.getByRole("heading", { name: /Xem trước báo giảng/ }).waitFor();
  await p.goto(goal);
  await p.goto(new URL("/?year=2026", goal).href);
  await p.getByRole("heading", { name: "Trang chủ" }).waitFor();
  await p.reload();
  await p.getByRole("heading", { name: "Trang chủ" }).waitFor();
  const switcher = p.locator("header").getByRole("combobox", { name: "Năm học đang chọn", exact: true });
  await switcher.click();
  await p.getByRole("option", { name: "+ Thêm năm học" }).click();
  await p.getByRole("dialog").getByRole("button", {name:/Năm học/}).first().click();
  await p.getByRole("heading",{name:/Thiết lập năm học/}).waitFor();
  const picker = p.locator("header").getByRole("combobox", { name: "Năm học đang chọn", exact: true });
  await picker.click();
  await p.getByRole("option", { name: "Năm học 2026 – 2027" }).click();
  await p.getByRole("heading",{name:/Thiết lập năm học 2026/}).waitFor();
  await button("Lưu năm học").waitFor();
  await shot("year-edit");
  assert.equal(await p.locator("#firstMonday").inputValue(), "2026-09-09");
  await p.goto(new URL("/edit-classes?year=2026",goal).href);
  await button("Sửa lớp 4A").waitFor();
  for (const code of ["3B", "4A"]) {
    await click("Sửa lớp " + code);
    await click("Lưu trữ lớp");
    await click("Xác nhận lưu trữ");
  }
  await click("Lưu lớp học");
  await button("Tạo lớp học").waitFor();
  await p.reload();
  const emptyClasses = p.locator('[data-slot="empty"][data-kind="classes"]');
  await emptyClasses.getByRole("button", { name: "Xem hướng dẫn" }).waitFor();
  assert.equal(await p.getByLabel("Tìm lớp học").count(), 0);
  assert.equal(await p.title(), "Lớp học | Lên Lớp");
  await emptyClasses.getByRole("button", { name: "Tạo lớp học" }).waitFor();
  assert.equal(await button("Tạo lớp học").count(), 1);
  await click("Tạo lớp học");
  await p.locator("#class-name").waitFor();
  await click("Hủy");
  await click("Chỉnh sửa danh sách lớp");
  assert.equal(await p.locator("#firstMonday").count(), 0);
  await button("Thêm lớp").waitFor();
  console.log("Both paths, returning teacher and saved year switching passed");
} catch (e) {
  console.log((await p.locator("body").innerText()).slice(-480));
  throw e;
} finally {
  await browser.close();
  execFileSync(
    "../.venv/bin/python",
    [
      "../backend/manage.py",
      "shell",
      "-c",
      `from plans.models import Invitation
import os,hashlib
i=Invitation.objects.get(digest=hashlib.sha256(os.environ["QA_CODE"].encode()).hexdigest())
u=i.accepted_by
if u:
 assert u.username==os.environ["QA_USER"]
 u.delete()
i.redemption_set.all().delete()
i.delete()`,
    ],
    { env: { ...process.env, QA_USER: user, QA_CODE: code } },
  );
}
