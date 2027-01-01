import { chromium } from "playwright";
import assert from "node:assert/strict";
import axe from "axe-core";

// Five grades, with two weekly periods in grades 1–2 and four in 3–5.
// Each day contains two ordered lists (morning and afternoon).
const schedule = [
  [
    [null, "5C1", "4C1", "5C2"],
    ["3C1", "2C1", "1C1"],
  ],
  [
    ["2C1", "3C1", "4C1", "1C1"],
    ["4C2", "5C2", "5C1"],
  ],
  [
    ["3C1", "4C1", "5C1", "4C2"],
    ["5C2", "4C2"],
  ],
  [
    ["4C1", "3C1", "5C1"],
    ["5C2", "4C2"],
  ],
  [
    ["1C2", "3C2", "3C2"],
    ["3C2", "3C2", "1C2"],
  ],
].flatMap((sessions, day) =>
  sessions.flatMap((periods, session) =>
    periods.flatMap((cls, i) => (cls ? [[day, session, i + 1, cls]] : [])),
  ),
);
const targets = Object.fromEntries(
  schedule.map(([, , , cls]) => [cls, Number(cls[0]) <= 2 ? 2 : 4]),
);
const grades = [1, 2, 3, 4, 5];
const filesByGrade = Object.fromEntries(
  grades.map((g) => [g, { ppct: "PPCT.pdf", "unit-8": "Unit 8.pdf" }]),
);
const year = {
  filesByGrade: {
    ...filesByGrade,
    5: { ...filesByGrade[5], "unit-9": "Unit 9.pdf" },
  },
  year: 2026,
  name: "Giáo viên mẫu",
  school: "Trường mẫu",
  targets,
  schedule,
  files: { ppct: "PPCT.pdf", "unit-8": "Unit 8.pdf" },
};
const initial = {
  week: 14,
  saved: true,
  monday: "2026-12-07",
  notesByGrade: Object.fromEntries(grades.map((g) => [g, "Ghi chú khối " + g])),
  targets,
  schedule,
  lessons: [
    [53, 8, 2, 4, 6, 4],
    [54, 8, 3, 1, 3, 5],
    [55, 8, 3, 4, 6, 6],
    [56, 9, 1, 1, 3, 1],
  ],
};
function overview(draft) {
  const plans = {};
  for (const grade of grades) {
    const rows = draft.schedule.filter((row) =>
      row[3].startsWith(String(grade)),
    );
    const count = grade <= 2 ? 2 : 4;
    plans[grade] = {
      week: draft.week,
      saved: draft.saved,
      monday: draft.monday,
      notes: draft.notesByGrade[grade],
      schedule: rows,
      targets: Object.fromEntries(
        rows.map((row) => [row[3], draft.targets[row[3]]]),
      ),
      lessons:
        grade === 4
          ? draft.lessons
          : Array.from({ length: count }, (_, i) => [
              13 * count + i + 1,
              grade === 5 ? 9 : 8,
              1,
              1,
              3,
              i + 1,
            ]),
      missing: grade === 4 ? [9] : [],
      blocked: draft.schedule.filter((row) => !rows.includes(row)),
    };
  }
  return { plans };
}
const url = "http://127.0.0.1:5188/?year=2026&week=14";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [1280, 375]) {
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    page.setDefaultTimeout(5000);
    await page.addInitScript(axe.source);
    let draft = initial;
    let writes = 0;
    let configured = true;
    await page.route("**/api/session/", (route) =>
      route.fulfill({ json: { user: "demo" } }),
    );
    await page.route("**/api/years/2026/chat/upcoming/", (route) =>
      route.fulfill({ json: { items: [] } }),
    );
    await page.route("**/api/years/2026/", (route) =>
      route.fulfill({
        json: configured ? year : { year: null, filesByGrade: {}, files: {} },
      }),
    );
    await page.route("**/api/years/2026/weeks/14/exports/**", (route) =>
      route.fulfill({ json: { items: [] } }),
    );
    await page.route("**/api/years/2026/weeks/14/overview/", async (route) => {
      const request = route.request();
      if (request.method() === "POST") {
        writes++;
        const form = await new Response(request.postDataBuffer(), {
          headers: request.headers(),
        }).formData();
        draft = {
          ...draft,
          schedule: JSON.parse(form.get("schedule")),
          notesByGrade: JSON.parse(form.get("notesByGrade")),
          monday: form.get("monday"),
        };
      }
      await route.fulfill({ json: overview(draft) });
    });
    const button = (name) =>
      page.getByRole(
        "button",
        name.startsWith("Thứ ")
          ? { name: new RegExp("^" + name + "(?: |$)") }
          : { name, exact: true },
      );
    async function select(name, value) {
      await page.getByRole("combobox", { name, exact: true }).click();
      await page.getByRole("option", { name: value, exact: true }).click();
    }
    const noOverflow = async () =>
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        "Horizontal overflow at " + width,
      );
    const original = button("Thứ hai, Sáng, tiết 3, lớp 4C1");
    const moved = button("Thứ hai, Sáng, tiết 1, lớp 4C1");
    await page.goto(url);
    await original.waitFor();
    const journey = page.getByRole("navigation", {
      name: "Các bước lập báo giảng",
    });
    const step = (n) =>
      journey.getByRole("button", { name:["","Năm học","PPCT và giáo án","Thời khóa biểu","Xem trước","Xuất Word"][n],exact:true });
    assert.equal(await step(4).getAttribute("aria-current"), "page");
    await page
      .getByRole("status")
      .filter({ hasText: /4\/5 khối đủ tài liệu/ })
      .waitFor();
    await page.evaluate(() => document.fonts.ready);
    await noOverflow();
    const violations = await page.evaluate(async () =>
      (
        await axe.run(document.body, {
          runOnly: {
            type: "tag",
            values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
          },
        })
      ).violations.map((v) => [v.id, v.nodes[0].html]),
    );
    assert.deepEqual(violations, []);
    if (width >= 768) {
      await page.getByRole("table", { name: "Thời khóa biểu" }).waitFor();
      assert.equal(
        await page.getByRole("button", { name: /, lớp [1-5]/ }).count(),
        30,
      );
    } else {
      await select("Ngày hiển thị", "Thứ ba");
      await button("Thứ ba, Chiều, tiết 1, lớp 4C2").waitFor();
      await select("Ngày hiển thị", "Thứ hai");
    }
    assert.match(await original.getAttribute("data-lesson"), /Unit 8/);
    const fifth = button("Thứ hai, Sáng, tiết 2, lớp 5C1");
    assert.match(await fifth.getAttribute("data-lesson"), /Unit 9/);
    assert.equal(await fifth.getByText("Thiếu giáo án").count(), 0);
    if (width < 768) await select("Ngày hiển thị", "Thứ năm");
    await button("Thứ năm, Sáng, tiết 1, lớp 4C1")
      .getByText("Thiếu giáo án")
      .waitFor();
    if (width < 768) await select("Ngày hiển thị", "Thứ hai");
    for (const grade of grades) {
      const note = page.locator(grade === 1 ? "#notes" : "#notes-" + grade);
      assert.equal(await note.inputValue(), initial.notesByGrade[grade]);
    }
    await select("Lọc theo khối", "Khối 4");
    await original.waitFor();
    await button("Thứ hai, Sáng, tiết 2, lớp 5C1").waitFor({ state: "hidden" });
    await select("Lọc theo khối", "Tất cả khối");
    // Adding an early period must flag that period, preserving the existing PPCT.
    const extraList = page.getByRole("region", {
      name: "Tiết thừa trong tuần",
    });
    const originalLesson = await original.getAttribute("data-lesson");
    await button("Thứ hai, Sáng, tiết 1, trống").click();
    await select("Lớp", "4C1");
    await button("Áp dụng").click();
    await moved.getByText("Tiết thừa").waitFor();
    assert.equal(await moved.getAttribute("data-lesson"), null);
    assert.equal(await original.getAttribute("data-lesson"), originalLesson);
    await noOverflow();
    assert.equal(writes, 0);
    await select("Lọc theo khối", "Khối 5");
    if (width < 768) await select("Ngày hiển thị", "Thứ ba");
    await extraList
      .getByRole("button", { name: "4C1 · Thứ hai · Sáng · Tiết 1" })
      .click();
    await button("Xóa tiết").click();
    await extraList.waitFor({ state: "hidden" });
    await select("Lọc theo khối", "Tất cả khối");
    if (width < 768) await select("Ngày hiển thị", "Thứ hai");
    await button("Thứ hai, Sáng, tiết 1, trống").waitFor();
    await original.press("Enter");
    await page.getByRole("dialog").waitFor();
    await noOverflow();
    await select("Tiết", "Tiết 2");
    await page.getByRole("dialog").getByRole("alert").waitFor();
    assert(await button("Áp dụng").isDisabled());
    await select("Tiết", "Tiết 1");
    await button("Áp dụng").click();
    await moved.waitFor();
    const recovery = page.getByRole("region", { name: "Khôi phục tiết thiếu" });
    assert.equal(await recovery.count(), 0);
    await button("Hủy thay đổi").click();
    await original.waitFor();
    await original.click();
    await button("Xóa tiết").click();
    await button("Thứ hai, Sáng, tiết 3, trống").waitFor();
    await page
      .getByText(/4C1.*thiếu/i)
      .first()
      .waitFor();
    assert.equal(writes, 0);
    await button("Thứ hai, Sáng, tiết 3, trống")
      .getByText("Thiếu 4C1")
      .waitFor();
    await noOverflow();
    if (width < 768) await select("Ngày hiển thị", "Thứ ba");
    await select("Lọc theo khối", "Khối 5");
    await button("Khôi phục 4C1 · Thứ hai · Sáng · Tiết 3").click();
    await original.waitFor();
    assert.equal(await recovery.count(), 0);
    assert.equal(await original.getAttribute("data-lesson"), originalLesson);
    // A saved time now assigned to another class can only be recovered elsewhere.
    await original.click();
    await select("Lớp", "5C1");
    await button("Áp dụng").click();
    await recovery
      .getByRole("button", { name: /Chọn giờ khác cho 4C1/ })
      .click();
    await page.getByRole("dialog").getByRole("alert").waitFor();
    assert(await button("Áp dụng").isDisabled());
    await select("Tiết", "Tiết 1");
    await button("Áp dụng").click();
    await moved.waitFor();
    await button("Thứ hai, Sáng, tiết 3, lớp 5C1").waitFor();
    assert.equal(await recovery.count(), 0);
    assert.equal(writes, 0);
    await button("Hủy thay đổi").click();
    await original.click();
    await select("Tiết", "Tiết 1");
    await button("Áp dụng").click();
    await moved.waitFor();
    const monday = page.locator("#monday");
    await monday.fill("2026-12-08");
    await page.waitForFunction(() => document.activeElement.id === "monday");
    assert.equal(writes, 0);
    await monday.fill("2026-12-14");
    await page.locator("#notes-4").fill("Bổ sung ghi chú khối 4");
    await page.locator("#date-error").waitFor({ state: "hidden" });
    const saved = page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        r.url().endsWith("/weeks/14/overview/"),
    );
    await saved;
    assert.equal(writes, 1);
    assert.deepEqual(draft.notesByGrade, {
      ...initial.notesByGrade,
      4: "Bổ sung ghi chú khối 4",
    });
    assert.equal(draft.monday, "2026-12-14");
    const expected = schedule.map((row) =>
      row[0] === 0 && row[1] === 0 && row[2] === 3 ? [0, 0, 1, "4C1"] : row,
    );
    assert.deepEqual([...draft.schedule].sort(), expected.sort());
    await page.reload();
    await moved.waitFor();
    assert.equal(
      await page.locator("#notes-4").inputValue(),
      "Bổ sung ghi chú khối 4",
    );
    assert.equal(
      await page.locator("#notes").inputValue(),
      initial.notesByGrade[1],
    );
    await noOverflow();
    await moved.click();
    await button("Xóa tiết").click();
    await button("Khôi phục 4C1 · Thứ hai · Sáng · Tiết 1").click();
    await moved.waitFor();
    // A saved grade and a newly assigned grade can share an old time.
    // Both must be editable, and a combined save must reject the conflict.
    draft = {
      ...draft,
      schedule: draft.schedule.map((row) =>
        row[0] === 0 && row[1] === 0 && row[2] === 2 ? [0, 0, 1, "5C1"] : row,
      ),
    };
    await page.reload();
    const clashes = page.getByRole("region", { name: "Tiết trùng giờ" });
    await clashes.waitFor();
    assert.equal(await clashes.getByRole("button").count(), 2);
    assert.equal(writes, 1);
    await clashes.getByRole("button", { name: /5C1/ }).click();
    assert(await button("Áp dụng").isDisabled());
    await select("Tiết", "Tiết 2");
    await button("Áp dụng").click();
    await clashes.waitFor({ state: "hidden" });
    await moved.waitFor();
    await fifth.waitFor();
    const resolved = page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        r.url().endsWith("/weeks/14/overview/"),
    );
    await resolved;
    assert.equal(writes, 2);
    assert.deepEqual([...draft.schedule].sort(), expected.sort());
    await sidebar("Lớp học"); await button("Chỉnh sửa danh sách lớp").click();
    await button("Thêm lớp").click();
    await page.locator("#class-name").fill("4C3");
    await button("Áp dụng").click();
    await button("Sửa lớp 4C3").waitFor();
    assert.equal(await recovery.count(), 0);
    assert.equal(await page.getByText("Thiếu 4C3", { exact: true }).count(), 0);
    await button("Hủy thay đổi").click();
    await sidebar("Tiện ích");await button("PPCT và giáo án Mở tài liệu theo khối và mẫu Word chung").click();await step(3).click();
    await button("Sửa lớp 4C1").click();
    await page.locator("#class-quota").fill("3");
    await button("Áp dụng").click();
    await button("Sửa lớp 4C2").getByText("4/3").waitFor();
    await button("Sửa lớp 3C1").getByText("4/4").waitFor();
    assert.equal(await extraList.getByRole("button").count(), 2);
    await extraList
      .getByRole("button", { name: "4C1 · Thứ năm · Sáng · Tiết 1" })
      .waitFor();
    await extraList
      .getByRole("button", { name: "4C2 · Thứ năm · Chiều · Tiết 2" })
      .waitFor();
    await button("Hủy thay đổi").click();
    await button("Sửa lớp 4C2").getByText("4/4").waitFor();
    await sidebar("Lớp học"); await button("Chỉnh sửa danh sách lớp").click();
    await button("Thêm lớp").waitFor();
    await page.route("**/school-calendar/",route=>route.fulfill({json:{
      dates:Array.from({length:35},(_,i)=>new Date(Date.UTC(2026,8,7+i*7)).toISOString().slice(0,10)),warnings:[],skipped:[],saved:{}
    }}));
    configured = false;
    await page.reload();
    const next = button("Thiết lập năm học");
    await next.waitFor();
    assert.equal(await step(1).count(), 0);
    async function sidebar(name) {
      if (width < 768) await button("Mở menu").click();
      await page
        .getByRole("navigation", { name: "Điều hướng chính" })
        .getByRole("button", { name, exact: true })
        .click();
      if (width < 768) await button("Mở menu").waitFor();
    }
    async function emptySchedule(n) {
      await page
        .getByRole("heading", { name: "Chưa thiết lập năm học" })
        .waitFor();
      assert.equal(await step(n).getAttribute("aria-current"), "page");
      await button("Thiết lập năm học").first().waitFor();
      for (const action of ["Lưu nháp", "Xuất theo mẫu mặc định", "Xuất theo mẫu đã tải lên"])
        assert.equal(await button(action).count(), 0);
      await noOverflow();
    }
    await next.click();
    const school = page.locator("#firstMonday");
    assert.equal(await school.inputValue(), "2026-09-07");
    await school.fill("");
    assert(await button("Lưu năm học").isDisabled());
    await school.fill("2026-09-07");
    const library = page.getByRole("heading", { name: "Thư viện tài liệu" });
    await sidebar("Tiện ích");await button("PPCT và giáo án Mở tài liệu theo khối và mẫu Word chung").click();
    await library.waitFor();
    for (const n of [2,3]) assert(await step(n).isEnabled());
    await step(3).click();
    await emptySchedule(3);
    await sidebar("Tiện ích");await button("PPCT và giáo án Mở tài liệu theo khối và mẫu Word chung").click();
    await library.waitFor();
    await sidebar("Tiện ích");await button("Xem trước báo giảng").click();
    await emptySchedule(4);
    await sidebar("Lớp học");await button("Thiết lập năm học").click();
    await school.waitFor();
    assert.equal(await school.inputValue(), "2026-09-07");
    await sidebar("Tiện ích");await button("PPCT và giáo án Mở tài liệu theo khối và mẫu Word chung").click();
    await sidebar("Tiện ích");await button("Mở xuất báo giảng").click();
    await emptySchedule(5);
    await button("Thiết lập năm học").last().click();
    await school.waitFor();
    assert.equal(await school.inputValue(), "2026-09-07");
    assert.equal(await button("Thêm lớp").count(),0);
    await page.close();
    console.log(width, "weekly timetable OK");
  }
} finally {
  await browser.close();
}
