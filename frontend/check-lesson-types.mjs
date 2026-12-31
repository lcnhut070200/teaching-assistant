import assert from "node:assert/strict";
import { chromium } from "playwright";
import axe from "axe-core";
import {
  targets,
  schedule,
  plans,
  holidays,
  filesByGrade,
} from "./src/components/scheduleExample.ts";

const overview = Object.fromEntries(
  Object.entries(plans).map(([grade, plan]) => [
    grade,
    {
      ...plan,
      saved: true,
      week: 18,
      monday: "2027-01-04",
      notes: "",
      schedule: schedule.filter((r) => r[3].startsWith(grade)),
      holidays: holidays.filter((r) => r[3].startsWith(grade)),
      targets: Object.fromEntries(
        Object.entries(targets).filter(([cls]) => cls.startsWith(grade)),
      ),
    },
  ]),
);
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const [width, theme] of [
    [1280, "light"],
    [375, "dark"],
  ]) {
    const touch = width < 768;
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      hasTouch: touch,
    });
    page.setDefaultTimeout(5000);
    await page.addInitScript(axe.source);
    await page.route("**/api/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      const json =
        path === "/api/session/"
          ? { user: "demo" }
          : path === "/api/years/2026/"
            ? { year: 2026, files: {}, filesByGrade, targets, schedule }
            : path.endsWith("/overview/")
              ? { plans: overview }
              : { items: [] };
      return route.fulfill({ json });
    });
    await page.goto(
      "http://127.0.0.1:5188/?year=2026&week=18&step=week&theme=" + theme,
    );
    const table = page.getByRole("table", { name: "Thời khóa biểu" });
    const legend = page.getByRole("list", { name: "Loại tiết trong tuần" });
    await legend.getByText("Hoạt động · 2").waitFor();
    await table.getByText("Thiếu PPCT").first().waitFor();
    await table.getByText("Thiếu giáo án").waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert.equal(
      await page.evaluate(() => document.documentElement.dataset.theme),
      theme,
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    const buttons = table.getByRole("button");
    const heights = await buttons.evaluateAll((elements) =>
      elements.map((button) => button.offsetHeight),
    );
    assert.equal(new Set(heights).size, 1);
    assert(heights[0] >= 44);
    const kinds = await table
      .locator("[data-lesson-kind]")
      .evaluateAll((elements) => elements.map((e) => e.dataset.lessonKind));
    assert.deepEqual(
      new Set(kinds),
      new Set([
        "regular",
        "review",
        "exam",
        "activity",
        "correction",
        "holiday",
        "reserve",
        "issue",
        "unknown",
      ]),
    );
    const holiday = table.locator('[data-lesson-kind="holiday"]');
    assert.equal(
      await holiday
        .locator("span")
        .first()
        .evaluate((el) => getComputedStyle(el).textDecorationLine),
      "line-through",
    );
    assert.equal(
      await table
        .locator('[data-lesson-kind="reserve"]')
        .evaluate((el) => getComputedStyle(el).borderLeftStyle),
      "dashed",
    );
    const issues = await table.evaluate(async (el) =>
      (
        await axe.run(el, {
          runOnly: {
            type: "tag",
            values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
          },
        })
      ).violations.map((v) => [v.id, v.nodes[0].html]),
    );
    assert.deepEqual(issues, []);
    const activity = table.getByRole("button", {
      name: "Thứ hai, Sáng, tiết 2, lớp 4C1",
    });
    if (touch) await activity.tap();
    else {
      const tooltip = page
        .getByRole("tooltip")
        .filter({ hasText: /EXTENSION ACTIVITIES/ });
      await activity.hover();
      await tooltip.waitFor();
      await page.keyboard.press("Escape");
      await tooltip.waitFor({ state: "hidden" });
      await page.mouse.move(0, 0);
      await activity.focus();
      await tooltip.waitFor();
      await activity.press("Enter");
    }
    await page
      .getByRole("dialog")
      .getByText(/EXTENSION ACTIVITIES/)
      .waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("combobox", { name: "Lọc theo lớp" }).click();
    await page.getByRole("option", { name: "4C1", exact: true }).click();
    await legend.getByText("Hoạt động · 1").waitFor();
    assert.equal(await legend.getByRole("listitem").count(), 4);
    console.log(
      width,
      theme,
      "lesson styles, keyboard, contrast and filtering OK",
    );
    await page.close();
  }
} finally {
  await browser.close();
}
