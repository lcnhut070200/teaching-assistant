import axe from "axe-core";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const url = "http://127.0.0.1:5188/?year=2026&week=22&step=week";
const schedule = [
  [0, 0, 1, "4A"],
  [1, 0, 2, "4A"],
  [5, 0, 1, "4A"],
  [5, 1, 2, "4A"],
];
const targets = { "4A": 4 };

async function check(browser, width, timezoneId) {
  const page = await browser.newPage({
    viewport: { width, height: 820 },
    timezoneId,
  });
  page.setDefaultTimeout(8000);
  let monday = "2027-02-01";
  const saves = [];
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/session/")
      return route.fulfill({ json: { user: "demo" } });
    if (path === "/api/years/2026/")
      return route.fulfill({
        json: { year: 2026, files: {}, filesByGrade: {}, schedule, targets },
      });
    if (path.endsWith("/overview/")) {
      if (request.method() === "POST") {
        const form = await new Response(request.postDataBuffer(), {
          headers: { "content-type": request.headers()["content-type"] },
        }).formData();
        saves.push({
          schedule: JSON.parse(form.get("schedule")),
          holidays: JSON.parse(form.get("holidays")),
        });
      }
      return route.fulfill({
        json: {
          plans: {
            4: {
              saved: true,
              week: 22,
              monday,
              schedule,
              targets,
              holidays: saves.at(-1)?.holidays ?? [],
              notes: "",
              lessons: [],
              missing: [],
            },
          },
        },
      });
    }
    return route.fulfill({ json: { items: [] } });
  });
  const panel = page.getByRole("region", { name: "Ngày nghỉ trong tuần" });
  const open = panel.getByRole("button", { name: "Chọn tiết nghỉ" });
  const checkbox = (name) => panel.getByRole("checkbox", { name, exact: true });
  const tet = checkbox("06/02 · Sáng tiết 1 · 4A");
  const manual = checkbox("02/02 · Sáng tiết 2 · 4A");
  await page.addInitScript(axe.source);
  await page.goto(url);
  await panel.getByRole("status").getByText("06/02 · Mùng 1 Tết").waitFor();
  assert.match(await panel.innerText(), /Sáng tiết 1 · 4A, Chiều tiết 2 · 4A/);
  await open.click();
  assert.equal(await panel.getByRole("checkbox").count(), schedule.length);
  assert.equal(await panel.getByRole("checkbox", { checked: true }).count(), 0);
  await tet.click();
  await manual.click();
  assert.deepEqual(saves, []);
  const issues = await panel.evaluate(async (element) =>
    (
      await axe.run(element, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
        },
      })
    ).violations.map((v) => [v.id, v.nodes[0].html]),
  );
  assert.deepEqual(issues, []);
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.getByText("Đã lưu lúc", { exact: false }).waitFor();
  assert.equal(saves.length, 1);
  assert.deepEqual(saves[0].schedule, schedule);
  assert.deepEqual(saves[0].holidays.sort(), [schedule[1], schedule[2]]);
  await page.reload();
  await panel.getByText("Đã chọn 2 tiết nghỉ").waitFor();
  await open.click();
  assert(await tet.isChecked());
  assert(await manual.isChecked());
  await tet.click();
  await manual.click();
  await page.getByText("Đã lưu lúc", { exact: false }).waitFor();
  assert.deepEqual(saves[1], { schedule, holidays: [] });

  for (const [date, label] of [
    ["2027-02-08", "08/02 · Tết Nguyên đán"],
    ["2026-08-31", "01/09 · Quốc khánh"],
    ["2026-11-23", "24/11 · Ngày Văn hóa Việt Nam"],
  ]) {
    monday = date;
    await page.reload();
    await panel.getByRole("status").getByText(label).waitFor();
  }
  monday = "2026-12-28";
  await page.reload();
  await open.waitFor();
  // Friday is New Year's Day, but no lessons are scheduled on Friday.
  assert.equal(await panel.getByText("Tiết trùng ngày lễ").count(), 0);
  monday = "2027-04-26";
  await page.reload();
  await panel
    .getByRole("status")
    .getByText("01/05 · Ngày Quốc tế Lao động")
    .waitFor();
  await page.close();
  console.log(width, "holiday suggestions and manual adjustments OK");
}

const browser = await chromium.launch({ channel: "chrome" });
try {
  await check(browser, 1280, "Asia/Ho_Chi_Minh");
  await check(browser, 375, "America/Los_Angeles");
} finally {
  await browser.close();
}
