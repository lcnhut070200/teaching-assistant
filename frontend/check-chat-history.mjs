import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const root = process.env.CHAT_TEST_URL;
  for (const quick of [true, false]) {
    const page = await browser.newPage({
      viewport: { width: quick ? 375 : 1280, height: 844 },
    });
    page.setDefaultTimeout(7500);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => d.accept());
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).first().click();
    const url = root + (quick ? "/home" : "/assistant") + "?year=2026&week=8";
    await page.goto(url);
    await page.getByLabel("Tên đăng nhập").fill(process.env.ASSISTANT_USER);
    await page
      .locator('input[type="password"]')
      .fill(process.env.ASSISTANT_PASSWORD);
    await click("Đăng nhập");
    if (quick) await click("Mở trợ lý giáo viên");
    const input = page.getByLabel(
      quick ? "Câu hỏi nhanh" : "Câu hỏi cho trợ lý",
    );
    const ask = async (text) => {
      await input.fill(text);
      await input.press("Enter");
    };
    await input.waitFor();
    if (!quick) {
      assert.equal(await page.title(), "Trợ lý | Sổ dạy học");
      const header = page.locator('[data-slot="page-header"]');
      const main = page.locator('main > div[tabindex="-1"]');
      const width = await main.evaluate((el) => {
        const css = getComputedStyle(el);
        return el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
      });
      assert.ok(Math.abs((await header.boundingBox()).width - width) < 2);
    }
    await ask("Báo giảng tuần 8 khối 4");
    await page.getByText("Tài liệu · Tuần 8", { exact: true }).waitFor();
    await click("Lịch sử hội thoại");
    const name = page.getByLabel("Tên hội thoại", { exact: true });
    await name.fill("Bản thử");
    await click("Lưu bản sao");
    await click("Đổi tên Bản thử");
    await name.fill("Lịch tháng này");
    await click("Đổi tên");
    await page
      .getByRole("button", { name: "Xóa bản lưu Lịch tháng này" })
      .waitFor();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.reload();
    if (quick) await click("Mở trợ lý giáo viên");
    await click("Lịch sử hội thoại");
    await page.getByRole("button", { name: /^Lịch tháng này/ }).click();
    await page.getByText("Báo giảng tuần 8 khối 4", { exact: true }).waitFor();
    await ask("Còn tuần 9 thì sao?");
    await page.getByText("Tài liệu · Tuần 9", { exact: true }).waitFor();
    await click("Lịch sử hội thoại");
    await click("Xóa bản lưu Lịch tháng này");
    await page.getByText("Chưa có hội thoại đã lưu.").waitFor();
    await page.keyboard.press("Escape");
    if (!quick) {
      await ask("Nhắc tôi họp lớp 4A ngày 12/10/2026");
      await page.getByLabel("Tên sự kiện").waitFor();
      assert.match(
        await page.getByLabel("Tên sự kiện").inputValue(),
        /họp lớp 4A/,
      );
    }
    await ask("Làm sao để tạo đề thi?");
    const link = page.getByRole("link", {
      name: "Xem hướng dẫn có hình minh họa",
    });
    await link.waitFor();
    assert.equal(
      await link.getAttribute("href"),
      "/help/assessments?year=2026",
    );
    if (quick) await page.keyboard.press("Escape");
    await click("Hướng dẫn trang này");
    const panel = page.getByRole("dialog", { name: "Hướng dẫn sử dụng" });
    await panel.getByRole("link", { name: "Xem bài đầy đủ" }).waitFor();
    await page.keyboard.press("Escape");
    await panel.waitFor({ state: "hidden" });
    await page.goto(root + "/help?year=2026");
    await page.getByLabel("Tìm hướng dẫn").fill("thoi khoa bieu");
    await page
      .getByRole("button", { name: "Xếp thời khóa biểu", exact: true })
      .click();
    assert.equal(new URL(page.url()).pathname, "/help/timetable");
    const article = page.getByRole("article");
    await article.getByRole("link", { name: "Xếp lịch dạy" }).waitFor();
    await article.getByRole("img").evaluate((image) => image.decode());
    await click("Tài khoản giáo viên");
    await page.getByRole("button", { name: "Đăng xuất" }).waitFor();
    await page.keyboard.press("Escape");
    assert.deepEqual(errors, []);
    console.log("History passed", quick ? "quick" : "full");
    await page.close();
  }
} finally {
  await browser.close();
}
