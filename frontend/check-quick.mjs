import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    page.setDefaultTimeout(5000);
    await page.goto(
      (process.env.CHAT_TEST_URL || "http://127.0.0.1:5188") +
        "/?year=2026&week=15&step=home" +
        (process.env.GUIDE_CAPTURE ? "&theme=gold" : ""),
    );
    await page.getByLabel("Tên đăng nhập").fill(process.env.ASSISTANT_USER);
    await page
      .locator('input[type="password"]')
      .fill(process.env.ASSISTANT_PASSWORD);
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    await click("Đăng nhập");
    await page.getByRole("button", { name: "Mở trợ lý giáo viên" }).waitFor();
    const before = await page.evaluate(() => performance.timeOrigin);
    const loading = page.locator("[data-page-loading]");
    let release;
    const pending = new Promise((resolve) => {
      release = resolve;
    });
    await page.route(/\/ChatHistory\.tsx(\?|$)/, async (route) => {
      await pending;
      await route.continue();
    });
    await click("Mở trợ lý giáo viên");
    const log = page.getByRole("log", { name: "Hội thoại nhanh" });
    const input = page.getByLabel("Câu hỏi nhanh");
    const dialog = page.getByRole("dialog");
    try {
      await input.waitFor({ timeout: 1500 });
      assert.equal(await loading.isVisible(), false);
    } finally {
      console.log("Opening quick chat", width, {
        workspaceLoading: await loading.isVisible(),
        navigated:
          before !== (await page.evaluate(() => performance.timeOrigin)),
      });
      release();
    }
    await dialog.getByRole("button", { name: "Lịch sử hội thoại" }).waitFor();
    await input.fill("tôi đang quản lý mấy lớp học");
    await input.press("Enter");
    await log.getByText(/đang quản lý 1 lớp trong năm học 2026–2027/).waitFor();
    assert.equal(await log.getByText(/tiết dạy/).count(), 0);
    const classLink = log.getByRole("link", { name: "Lớp 4A", exact: true });
    assert.equal(
      await classLink.getAttribute("href"),
      "/students?year=2026&class=4A&section=roster",
    );
    for (const label of [
      "Lịch tuần này",
      "Lịch tuần sau",
      "Bài chưa nộp",
      "Tạo báo giảng",
    ]) {
      const response = page.waitForResponse(
        (r) =>
          r.url().endsWith("/years/2026/chat/") &&
          r.request().method() === "POST",
      );
      await dialog.getByRole("button", { name: label, exact: true }).click();
      assert.equal((await response).status(), 200);
      await log.getByText(label, { exact: true }).waitFor();
    }
    await log
      .getByRole("region", { name: "Báo giảng trong hội thoại" })
      .waitFor();
    await click("Tùy chọn hội thoại");
    await click("Xóa hội thoại");
    await log.getByText(/Thầy cô cần hỗ trợ/).waitFor();
    await input.fill("Lịch tuần 1");
    await input.press("Enter");
    await log.getByText(/4 tiết dạy/).waitFor();
    await page.keyboard.press("Escape");
    await log.waitFor({ state: "hidden" });
    await click("Mở trợ lý giáo viên");
    await log.getByText(/4 tiết dạy/).waitFor();
    assert.equal(await page.evaluate(() => performance.timeOrigin), before);
    await page.waitForTimeout(350);
    const box = await page.getByRole("dialog").boundingBox();
    assert.ok(
      box.width <= 440 &&
        box.x >= 0 &&
        box.x + box.width <= width &&
        box.y >= 0,
    );
    if (width === 1280 && process.env.GUIDE_CAPTURE)
      await page
        .getByRole("dialog")
        .screenshot({ path: "../docs/user-guide/screenshots/quick-chat.png" });
    await input.fill("báo cáo bài giảng");
    await input.press("Enter");
    await log.getByText("Tài liệu · Tuần 1", { exact: true }).waitFor();
    await input.fill("Còn tuần 8 thì sao?");
    await input.press("Enter");
    await log.getByText("Tài liệu · Tuần 8", { exact: true }).waitFor();
    await input.fill("Lịch tuần 1");
    await input.press("Enter");
    await log
      .getByRole("region", { name: "Báo giảng trong hội thoại" })
      .waitFor({ state: "hidden" });
    if (process.env.CHECK_REPORT) {
      await input.fill("Báo giảng tuần 15 khối 4");
      await input.press("Enter");
      const card = log.getByRole("region", {
        name: "Báo giảng trong hội thoại",
      });
      await card.getByText("Tài liệu · Tuần 15").waitFor();
      await page.waitForTimeout(450);
      assert.ok(
        await log.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      );
      if (width === 1280 && process.env.GUIDE_CAPTURE)
        await page.getByRole("dialog").screenshot({
          path: "../docs/user-guide/screenshots/chat-report.png",
        });
      await card
        .locator("input[type=file]")
        .setInputFiles([
          "../data/hoclieu/grade-4/PPCT.pdf",
          "../data/hoclieu/grade-4/Unit 9.pdf",
        ]);
      await click("Phân tích tài liệu");
      await click("Xác nhận lưu vào thư viện");
      await card.getByRole("button", { name: "Xuất theo mẫu mặc định" }).click();
      const download = page.waitForEvent("download");
      await card
        .getByRole("link", { name: "Tải Word", exact: true })
        .first()
        .click();
      assert.equal(await (await download).failure(), null);
      assert.ok(!page.url().includes("/assistant"));
      await input.fill("Lịch tuần 1");
      await input.press("Enter");
      await card.waitFor({ state: "hidden" });
    }
    await input.fill("Câu hỏi tiếp theo");
    await click("Mở trang Trợ lý");
    await page
      .getByRole("log")
      .getByText(/4 tiết dạy/)
      .last()
      .waitFor();
    assert.equal(
      await page.getByLabel("Câu hỏi cho trợ lý").inputValue(),
      "Câu hỏi tiếp theo",
    );
    assert.equal(new URL(page.url()).searchParams.get("week"), "1");
    await page.close();
    console.log("Quick chat passed", width);
  }
} finally {
  await browser.close();
}
