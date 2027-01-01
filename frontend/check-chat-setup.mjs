import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const quick of [true, false]) {
    const page = await browser.newPage({
      viewport: { width: quick ? 390 : 1280, height: 844 },
    });
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const base = process.env.CHAT_TEST_URL || "http://127.0.0.1:5188";
    const button = (name) => page.getByRole("button", { name, exact: true });
    await page.goto(base);
    await page.getByLabel("Tên đăng nhập").fill(process.env.ASSISTANT_USER);
    await page
      .locator("input[type=password]")
      .fill(process.env.ASSISTANT_PASSWORD);
    await button("Đăng nhập").click();
    await button("Mở trợ lý giáo viên").waitFor();
    for (const [year, question, label, path, param] of [
      [2025, "Lịch tuần 1", "Thiết lập năm học", "settings"],
      [2024, "Báo giảng tuần 1", "Thiết lập năm học", "settings"],
      [2023, "Lịch tuần 1", "Sửa thời khóa biểu", "timetable"],
      [
        2026,
        "Ai chưa nộp bài lớp 4A?",
        "Quản lý học sinh · 4A",
        "students",
        ["class", "4A"],
      ],
      [
        2026,
        "Tìm Unit 8 khối 4",
        "Mở thư viện · Khối 4",
        "files",
        ["grade", "4"],
      ],
      [
        2026,
        "Báo giảng tuần 15",
        "Mở thư viện · Khối 4",
        "files",
        ["grade", "4"],
      ],
      [
        2026,
        "So sánh báo giảng tuần 15",
        "Xem lịch sử xuất 15",
        "export",
        ["week", "15"],
      ],
      [
        2026,
        "Lịch tuần 15 ngày 07/09",
        "Kiểm tra lịch tuần 15",
        "week",
        ["week", "15"],
      ],
      [2026, "Lịch lớp 4Z", "Thiết lập năm học", "settings"],
      [
        2022,
        "Kết quả lớp 4A",
        "Mở đề thi · 4A",
        "assessments",
        ["class", "4A"],
      ],
    ]) {
      console.log(quick ? "quick" : "full", question, label);
      await page.goto(
        base +
          "/" +
          (quick ? "home" : "assistant") +
          "?year=" +
          year +
          "&week=1",
      );
      if (quick) await button("Mở trợ lý giáo viên").click();
      if (quick || year !== 2025) {
        const input = page.getByLabel(
          quick ? "Câu hỏi nhanh" : "Câu hỏi cho trợ lý",
        );
        await input.fill(question);
        await input.press("Enter");
        await page
          .getByRole("log")
          .getByText("Cần kiểm tra trên trang chi tiết")
          .waitFor();
      }
      await button(label).first().click();
      await page.waitForURL((u) => u.pathname === "/" + path);
      const params = new URL(page.url()).searchParams;
      assert.equal(params.get("year"), String(year));
      if (param) assert.equal(params.get(param[0]), param[1]);
      await page.getByRole("heading").first().waitFor();
      assert.deepEqual(errors, []);
    }
    await page.close();
  }
} finally {
  await browser.close();
}
