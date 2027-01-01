import { chromium } from "playwright";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(15000);
  const base = process.env.CHAT_TEST_URL;
  assert.equal(new URL(base).hostname, "127.0.0.1");
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  const ask = async (text) => {
    const input = page.getByLabel("Câu hỏi cho trợ lý");
    await input.fill(text);
    await input.press("Enter");
    await page
      .getByRole("log")
      .getByText(text, { exact: true })
      .last()
      .waitFor();
  };
  await page.goto(base + "/assistant?year=2022&week=15");
  await page.getByLabel("Tên đăng nhập").fill(process.env.ASSISTANT_USER);
  await page
    .locator("input[type=password]")
    .fill(process.env.ASSISTANT_PASSWORD);
  await click("Đăng nhập");
  await ask("Thông báo lớp 4A");
  await page.getByLabel("Tiêu đề thông báo").fill("Thông báo mẫu");
  await page.getByLabel("Nội dung thông báo").fill("Bài tập tuần 15");
  await click("Đăng thông báo");
  await click("Thu hồi");
  await page.getByText(/Thu hồi lúc/).waitFor();
  await page.goto(base + "/assistant?year=2021&week=14");
  await ask("Báo giảng tuần 14 khối 4");
  await click("Chọn nhiều khối");
  await click("Xuất theo mẫu đã tải lên");
  const download = page.waitForEvent("download");
  await click("Tải các file riêng (ZIP)");
  const path = await (await download).path();
  assert.equal(
    execFileSync("unzip", ["-Z1", path], { encoding: "utf8" })
      .trim()
      .split("\n").length,
    2,
  );
  execFileSync("unzip", ["-t", path]);
  await click("Đánh dấu đã nộp");
  await click("Xác nhận");
  await click("Bỏ đánh dấu");
  await click("Xác nhận");
  await page.getByText(/Đã nộp bản #/).waitFor({ state: "hidden" });
  await click("Xuất theo mẫu mặc định");
  await page
    .getByRole("button", { name: "Tải các file riêng (ZIP)" })
    .evaluate((el) => el.scrollIntoView());
  await page.waitForFunction(() =>
    [...document.querySelectorAll("button")].some(
      (b) => b.innerText.includes("Tải các file riêng") && !b.disabled,
    ),
  );
  await ask("So sánh báo giảng tuần 14 khối 4");
  await page.getByText(/Bản #\d+ → #/).waitFor();
  await ask("Ôn tập Unit 9 khối 4");
  await page.getByLabel("Nội dung ôn tập").fill("Ôn tập mẫu");
  const review = page.waitForEvent("download");
  await click("Duyệt và tải phiếu");
  assert.equal(await (await review).failure(), null);
  await click("Xóa hội thoại");
  assert.equal(await page.getByText("Ôn tập Unit 9 khối 4").count(), 0);
  assert.deepEqual(errors, []);
  console.log("Passed announcements, ZIP, submission, comparisons and review");
} finally {
  await browser.close();
}
