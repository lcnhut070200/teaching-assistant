import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
  });
  page.setDefaultTimeout(6000);
  page.on("pageerror", (e) => console.error(e));
  const url =
    (process.env.CHAT_TEST_URL || "http://127.0.0.1:5188") +
    "/assistant?year=2026&week=15";
  await page.goto(url);
  await page.getByLabel("Tên đăng nhập").fill(process.env.ASSISTANT_USER);
  await page
    .locator("input[type=password]")
    .fill(process.env.ASSISTANT_PASSWORD);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await click("Đăng nhập");
  await click("Lịch tuần 15");
  await page
    .getByText(/4 tiết dạy/)
    .first()
    .waitFor();
  if (process.env.GUIDE_CAPTURE)
    await page.screenshot({
      path: "../docs/user-guide/screenshots/assistant.png",
    });
  await page.setViewportSize({ width: 390, height: 844 });
  await click("Tạo báo giảng");
  await page
    .locator("input[type=file]")
    .setInputFiles([
      "../data/hoclieu/grade-4/PPCT.pdf",
      "../data/hoclieu/grade-4/Unit 9.pdf",
    ]);
  await click("Phân tích tài liệu");
  await click("Xác nhận lưu vào thư viện");
  await click("Xuất theo mẫu mặc định");
  const download = page.waitForEvent("download");
  await page
    .getByRole("link", { name: "Tải Word", exact: true })
    .first()
    .click();
  const file = await download;
  assert.equal(await file.failure(), null);
  if (process.env.REPORT_OUTPUT) await file.saveAs(process.env.REPORT_OUTPUT);
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await click("Lịch và nhắc việc");
  await page.getByLabel("Tên sự kiện").fill("Thi học kỳ");
  await page.getByLabel("Ngày bắt đầu", { exact: true }).fill("2026-12-15");
  await click("Lưu sự kiện");
  await page
    .getByText(/Thi học kỳ/)
    .first()
    .waitFor();
  await click("Lịch tuần 15");
  await page
    .getByRole("log")
    .getByText(/Thi học kỳ/)
    .waitFor();
  console.log("Assistant smoke check passed");
} finally {
  await browser.close();
}
