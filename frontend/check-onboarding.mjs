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
  ["../backend/manage.py", "invite"],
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
  await button("Thiết lập năm học").waitFor();
  await shot("31-welcome");
  await click("Thiết lập năm học");
  await p.locator("#school").fill("Tiểu học Minh Họa");
  await p.locator("#teacher").fill("Giáo viên mẫu");
  await p.locator("#firstMonday").fill("2026-09-07");
  await shot("32-school");
  await click("Tiếp tục thiết lập lớp");
  await click("Thêm lớp");
  await p.locator("#class-name").fill("4A");
  assert.equal(await p.locator("#class-quota").count(),0);
  await p.locator("#class-role").click();
  await p.getByRole("option",{name:"Lớp chủ nhiệm"}).click();
  await click("Áp dụng");
  await click("Thêm lớp");
  await p.locator("#class-name").fill("3B");
  await p.locator("#class-role").click();
  assert(await p.getByRole("option",{name:"Lớp chủ nhiệm"}).isDisabled());
  await p.keyboard.press("Escape");
  await click("Áp dụng");
  await p.evaluate(() => scrollTo(0, 0));
  await shot("33-class");
  await click("Lưu lớp học");
  await button("Đến Trang chủ").waitFor();
  await shot("34-goals");
  const goal = p.url();
  await click("Quản lý lớp và giao bài");
  await p.getByRole("heading", { name: "Quản lý học sinh" }).waitFor();
  await p.goto(goal);
  await click("Chuẩn bị báo giảng");
  await p.getByRole("heading", { name: "Thư viện tài liệu" }).waitFor();
  await click("Tiếp tục xếp lịch");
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
  await p.getByRole("heading",{name:/Xem trước báo giảng/}).waitFor();
  await p.goto(goal);
  await click("Đến Trang chủ");
  await p.getByRole("heading", { name: "Trang chủ" }).waitFor();
  await p.reload();
  await p.getByRole("heading", { name: "Trang chủ" }).waitFor();
  console.log("Both paths and returning teacher passed");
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
i.delete()`,
    ],
    { env: { ...process.env, QA_USER: user, QA_CODE: code } },
  );
}
