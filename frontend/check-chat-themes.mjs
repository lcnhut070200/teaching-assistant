import { chromium } from "playwright";
import assert from "node:assert/strict";
import axe from "axe-core";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
  });
  page.setDefaultTimeout(5000);
  await page.addInitScript(axe.source);
  await page.route("**/api/**", (route) => {
    const key = new URL(route.request().url()).pathname.split("/").at(-2);
    const collection = { total: 0, opened: 0, drafts: 0, recent: [] };
    return route.fulfill({
      json:
        {
          session: { user: "demo", displayName: "Nguyễn Thị An" },
          2026: {
            year: 2026,
            firstMonday: "2026-09-07",
            targets: { "4A": 0 },
            studentCounts: { "4A": 12 },
            filesByGrade: {},
            files: {},
            draftGrades: {},
          },
          dashboard: {
            exams: collection,
            practice: collection,
            reviews: { pending: 0, total: 0 },
            classes: {},
          },
          activity: { events: [] },
          chat: {
            week: 1,
            tool: "week",
            message:
              "Tuần 1 · 07/09/2026 – 13/09/2026\nThứ hai 07/09 · Sáng 1 · 4A\nThứ ba 08/09 · Sáng 1 · 4A\nThứ tư 09/09 · Sáng 1 · 4A\nThứ năm 10/09 · Sáng 1 · 4A\nChưa ghi nhận sự kiện hoặc hạn bài.",
            summary: {
              first: "2026-09-07",
              last: "2026-09-13",
              slots: Array(4).fill({ off: false }),
            },
          },
        }[key] ?? {},
    });
  });
  await page.goto(
    (process.env.CHAT_TEST_URL || "http://127.0.0.1:5188") +
      "/home?year=2026&week=1",
  );
  await page.getByRole("button", { name: "Mở trợ lý giáo viên" }).click();
  const dialog = page.getByRole("dialog");
  const input = dialog.getByLabel("Câu hỏi nhanh");
  await input.fill("Lịch tuần 1");
  await input.press("Enter");
  await dialog.getByText(/4 tiết dạy/).waitFor();
  await input.fill("Tuần sau");
  for (const mode of ["light", "teal", "gold", "violet", "dark", "system"]) {
    await page.evaluate(async (mode) => {
      const { applyTheme } = await import("/src/styles/themes.ts");
      applyTheme(mode);
    }, mode);
    await page.waitForTimeout(330);
    const bubble = dialog.locator('[data-slot="assistant-message"]');
    const colors = await bubble.evaluate((el) => {
      const style = getComputedStyle(el);
      const probe = document.createElement("span");
      probe.style.cssText =
        "background:var(--color-accent);color:var(--color-accent-foreground)";
      el.append(probe);
      const expected = getComputedStyle(probe);
      const result = [
        style.backgroundColor,
        style.color,
        expected.backgroundColor,
        expected.color,
        style.backgroundImage,
      ];
      probe.remove();
      return result;
    });
    assert.deepEqual(colors.slice(0, 2), colors.slice(2, 4));
    assert.equal(colors[4], "none");
    const violations = await dialog.evaluate(async (el) =>
      (
        await window.axe.run(el, { runOnly: ["color-contrast"] })
      ).violations.map((v) => v.nodes.map((n) => n.target)),
    );
    assert.deepEqual(violations, []);
    console.log(mode, colors.slice(0, 2));
  }
} finally {
  await browser.close();
}
