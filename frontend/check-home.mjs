import { chromium } from "playwright";
import assert from "node:assert/strict";
import axe from "axe-core";
const browser = await chromium.launch({ channel: "chrome" });
const url = "http://127.0.0.1:5188/?year=2026";
try {
  for (const width of [1918, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 1015 } });
    page.setDefaultTimeout(5000);
    await page.addInitScript(axe.source);
    const collection = { total: 0, opened: 0, drafts: 0, recent: [] };
    await page.route("**/api/**", (route) => {
      const path = new URL(route.request().url()).pathname.split("/").at(-2);
      const json = {
        session: { user: "pilot", displayName: "Nguyễn Thị An" },
        2026: {
          year: 2026,
          firstMonday: "2026-09-07",
          targets: { "4A": 0, "5B": 0 },
          studentCounts: { "4A": 12, "5B": 18 },
          filesByGrade: {},
          files: {},
          draftGrades: {},
        },
        schedule: {
          today: "2026-09-07",
          monday: "2026-09-07",
          week: 1,
          holidays: [],
          slots: [
            {
              date: "2026-09-07",
              session: 0,
              first: 1,
              last: 1,
              off: false,
              code: "4A",
              title: "UNIT 9 Lesson 1 – Activity 1 - 3",
              lesson: [1, 9, 1, 1, 3, 0],
            },
          ],
          activities: [
            {
              id: 1,
              revision: 1,
              date: "2026-09-08",
              starts: "2026-09-08",
              until: "2026-09-08",
              classes: [],
              kind: "meeting",
              title: "Họp chuyên môn đầu năm",
              session: 1,
              first: 1,
              last: 1,
              place: "",
              notes: "",
            },
          ],
        },
        dashboard: {
          exams: collection,
          practice: {
            ...collection,
            total: 1,
            drafts: 1,
            recent: [
              {
                title: "Ôn tập giữa kỳ",
                id: 3,
                classCode: "",
                status: "draft",
              },
            ],
          },
          reviews: { total: 0, pending: 0 },
          classes: {
            "4A": { opened: 1, done: 10 },
            "5B": { opened: 2, done: 30 },
          },
        },
        activity: {
          events: ["4A", "5B"].map((classCode) => ({
            classCode,
            occurredAt: "2026-12-30T12:00:00Z",
            label: "Điểm danh",
          })),
        },
        assessments: { items: [], assessments: [], students: [] },
        practice: {
          sets: [
            {
              id: 3,
              status: "draft",
              mode: "practice",
              title: "Ôn tập giữa kỳ",
              classCode: "",
              questions: [],
            },
          ],
          bank: [],
        },
      }[path];
      return route.fulfill({ json: json ?? {} });
    });
    const home = async () => {
      await page.goto(url);
      await page.getByRole("heading", { name: "Trang chủ" }).waitFor();
      await page.getByText("30 học sinh · 0 lớp chủ nhiệm").waitFor();
      await page.getByText("Ôn tập giữa kỳ").first().waitFor();
      await page.evaluate(() => document.fonts.ready);
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    };
    await home();
    const timetable = page.getByRole("table", {
      name: "Thời khóa biểu của tôi",
    });
    await timetable.getByText("U9 · L1", { exact: true }).waitFor();
    assert.equal(await timetable.locator("th[scope=rowgroup]").count(), 2);
    assert.equal(await timetable.locator("th[scope=row]").count(), 10);
    await timetable.getByText("U9 · L1", { exact: true }).click();
    await page
      .getByRole("dialog")
      .getByText(/UNIT 9 Lesson 1 – Activity 1 - 3/)
      .waitFor();
    await page.keyboard.press("Escape");
    if (width < 960)
      await page.getByRole("button", { name: "T3", exact: true }).click();
    await page.getByText("Họp chuyên môn đầu năm").first().waitFor();
    if (width < 960)
      await page.getByRole("button", { name: "T2", exact: true }).click();
    await page
      .getByRole("button", { name: "Thêm hoạt động", exact: true })
      .click();
    await page
      .getByRole("dialog", { name: "Thêm hoạt động ngoài PPCT" })
      .waitFor();
    await page.keyboard.press("Escape");
    const tasks = page.getByRole("group", {
      name: "Tác vụ giảng dạy thường dùng",
    });
    const positions = await tasks.getByRole("button").evaluateAll((buttons) =>
      buttons.map((button) => {
        const card = button.getBoundingClientRect();
        const icon = button.querySelector("svg").getBoundingClientRect();
        const title = button.querySelector("strong").getBoundingClientRect();
        const note = button
          .querySelector("strong + span")
          .getBoundingClientRect();
        return {
          left: Math.round(icon.left - card.left),
          top: Math.round(icon.top - card.top),
          text: Math.round(title.left - card.left),
          aligned:
            Math.abs(icon.top - title.top) < 1 &&
            title.left === note.left &&
            icon.right < title.left &&
            title.bottom < note.top &&
            note.right <= card.right &&
            note.bottom <= card.bottom,
        };
      }),
    );
    assert.equal(positions.length, 5);
    assert(positions.every((p) => p.aligned));
    assert.deepEqual(positions, Array(5).fill(positions[0]));
    await tasks.screenshot({ path: "/tmp/home-tasks-" + width + ".png" });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: "/tmp/teacher-home-" + width + ".png",
      animations: "disabled",
    });
    if (process.argv.includes("--screenshots")) {
      await page.screenshot({
        path: new URL(
          "../docs/user-guide/screenshots/27-home" +
            (width < 768 ? "-mobile" : "") +
            ".png",
          import.meta.url,
        ).pathname,
        animations: "disabled",
        fullPage: true,
      });
    }
    const issues = () =>
      page.evaluate(async () =>
        (
          await axe.run(document.body, {
            runOnly: {
              type: "tag",
              values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
            },
          })
        ).violations.map((x) => [
          x.id,
          x.nodes[0].target,
          x.nodes[0].failureSummary,
        ]),
      );
    assert.deepEqual(await issues(), []);
    const colors = new Set();
    for (const [theme, label] of [
      ["light", "Sáng"],
      ["gold", "Vàng năng động"],
      ["dark", "Tối"],
      ["system", "Theo hệ thống"],
    ]) {
      await page.getByRole("combobox", { name: "Giao diện" }).click();
      await page.getByRole("option", { name: label, exact: true }).click();
      await page
        .locator('html[data-theme-preference="' + theme + '"]')
        .waitFor();
      await page.getByRole("listbox").waitFor({ state: "hidden" });
      await page.waitForTimeout(250);
      const hero = await page
        .getByRole("heading", { name: "Trang chủ" })
        .evaluate(
          (el) =>
            getComputedStyle(el.closest('[data-slot="card"]')).backgroundColor,
        );
      colors.add(hero);
      if (width > 768) {
        const selected = page.locator('nav [aria-current="page"]');
        assert.equal(
          await selected.evaluate(el => getComputedStyle(el).backgroundColor),
          await page.locator("[data-slot=sidebar-header] .bg-primary").first().evaluate(el => getComputedStyle(el).backgroundColor),
        );
      }
      await page.screenshot({
        path: "/tmp/home-" + theme + "-" + width + ".png",
        animations: "disabled",
      });
      assert.deepEqual(await issues(), [], theme);
    }
    assert.equal(colors.size, 3);
    await page.emulateMedia({ colorScheme: "dark" });
    await home();
    await page.locator("html.dark").waitFor();
    assert.deepEqual(await issues(), []);
    await page.emulateMedia({ colorScheme: "light" });
    await home();
    assert.equal(
      await page.getByRole("combobox", { name: "Lớp đang chọn" }).count(),
      0,
    );
    await page.getByText(/Lớp 4A · Điểm danh/).waitFor();
    await page.getByText(/Lớp 5B · Điểm danh/).waitFor();
    await page.getByText(/8 lượt chưa nộp/).waitFor();
    await page.goto(url + "&step=home&class=4A");
    await page.getByRole("button", { name: "Tiếp tục báo giảng" }).click();
    assert.equal(new URL(page.url()).searchParams.has("class"), false);
    await home();
    for (const [name, text] of [
      [/^Tải đề thi lên/, "Tải đề lên"],
      [/^Tạo bài kiểm tra$/, "Tải đề lên"],
      [/^Tải đề ôn tập$/, "Nhập đề ôn tập từ Word hoặc PDF"],
      [/^Tạo lớp$/, "Ngày bắt đầu tuần 1"],
    ]) {
      await page.locator("main").getByRole("button", { name }).first().click();
      await page.getByText(text).first().waitFor();
      await home();
    }
    await page.getByRole("button", { name: /^Ôn tập giữa kỳ/ }).click();
    await page.waitForURL(/practice\/draft\/3\?/);
    assert.equal(
      await page.locator("#practice-title").inputValue(),
      "Ôn tập giữa kỳ",
    );
    await page.close();
    console.log(
      width,
      "dashboard, responsive layout, accessibility and shortcuts passed",
    );
  }
} finally {
  await browser.close();
}
