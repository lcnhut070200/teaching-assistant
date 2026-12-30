import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.route("**/api/session/", (route) =>
    route.fulfill({ json: { user: "pilot@example.test" } }),
  );
  await page.route("**/api/years/2026/", (route) =>
    route.fulfill({
      json: {
        year: 2026,
        firstMonday: "2026-09-07",
        targets: { "4A": 4, "4B": 4 },
        filesByGrade: {},
        files: {},
        draftGrades: {},
      },
    }),
  );
  await page.goto("http://127.0.0.1:5188/?year=2026");
  await page.getByRole("heading", { name: "Trang chủ" }).waitFor();
  assert.equal(await page.getByText("2 lớp").count(), 1);
  await page.getByRole("button", { name: "Tạo bài kiểm tra" }).click();
  assert.match(page.url(), /step=assessments/);
  assert.equal(
    await page.locator("main").evaluate((el) => el.scrollWidth <= innerWidth),
    true,
  );
  console.log("Teacher home quick actions passed");
} finally {
  await browser.close();
}
