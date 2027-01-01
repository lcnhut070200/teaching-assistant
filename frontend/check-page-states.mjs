import { build } from "vite";
import { resolve } from "node:path";
import { chromium } from "playwright";
import assert from "node:assert/strict";

const { output } = await build({
  envDir: false,
  build: { write: false },
  logLevel: "error",
});
const browser = await chromium.launch({
  channel: "chrome",
  args: [
    "--disable-background-networking",
    "--disable-sync",
    "--disable-component-update",
    "--no-first-run",
    "--host-resolver-rules=MAP * ~NOTFOUND",
  ],
});
const url = "https://calendar.invalid/home?year=2026&theme=gold";
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 860 },
      serviceWorkers: "block",
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(3500);
    await page.route("**/*", (route) => {
      const u = new URL(route.request().url());
      if (u.origin === "https://calendar.invalid" && u.pathname === "/favicon.svg")
        return route.fulfill({ path: resolve("public/favicon.svg") });
      const f = output.find(
        (o) =>
          o.fileName ===
          (u.pathname.startsWith("/assets/")
            ? u.pathname.slice(1)
            : "index.html"),
      );
      if (u.origin !== "https://calendar.invalid" || !f) return route.abort();
      return route.fulfill({
        body: f.code ?? f.source,
        contentType: f.code
          ? "text/javascript"
          : f.fileName.endsWith(".css")
            ? "text/css"
            : f.fileName.endsWith(".woff2")
              ? "font/woff2"
              : "text/html",
      });
    });

    const capture = async (name) => {
      await page.evaluate(() => document.fonts.ready);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (process.env.CALENDAR_SHOTS)
        await page.screenshot({
          path: ".calendar-review/" + name + "-" + width + ".png",
          animations: "disabled",
        });
    };
    let status = 403;
    let release;
    const wait = new Promise((resolve) => (release = resolve));
    await page.route("**/api/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/session/") {
        await wait;
        if (status === 0) return route.abort();
        return route.fulfill({
          status,
          json: status === 200 ? { user: "demo" } : { error: "error" },
        });
      }
      if (path.endsWith("/2026/"))
        return route.fulfill({
          json: {
            year: 2026,
            firstMonday: "2026-09-07",
            targets: { "4A": 1 },
            schedule: [],
            draftGrades: { 20: [4] },
            files: {},
            filesByGrade: { 4: { ppct: "PPCT.xlsx" } },
          },
        });
      if (path.endsWith("/20/overview/"))
        return route.fulfill({
          json: {
            plans: {
              4: {
                week: 20,
                saved: true,
                monday: "2027-01-18",
                notes: "",
                targets: { "4A": 1 },
                schedule: [[0, 0, 1, "4A"]],
                lessons: [],
                missing: [],
              },
            },
          },
        });
      return route.fulfill({ json: { items: [] } });
    });
    await page.goto(url);
    await page.locator("[data-page-loading]").waitFor();
    await capture("loading");
    release();
    for (const code of [403, 401, 429, 500, 503, 0]) {
      status = code;
      if (code !== 403) await page.reload();
      await page.getByRole("alert").waitFor();
      if (code) await page.getByText(String(code), { exact: true }).waitFor();
      await capture("status-" + code);
    }
    await page.goto(url.replace("/home", "/missing"));
    await page.getByText("Không tìm thấy trang").waitFor();
    await capture("404");
    status = 200;
    await page.goto(url.replace("/home", "/week") + "&week=14");
    await page.getByText("Tuần 14 chưa có lịch dạy").waitFor();
    assert.equal(await page.getByText("Không thể tải dữ liệu").count(), 0);
    await capture("week14");
    await page.getByRole("button", { name: "Mở tuần 20 đã lưu" }).click();
    await page.locator("#notes").waitFor();
    assert.equal(new URL(page.url()).searchParams.get("week"), "20");
    let releaseWeek;
    const paused = new Promise((resolve) => (releaseWeek = resolve));
    let fail = true;
    await page.route("**/students/?*", (r) =>
      r.fulfill({ json: { students: [], version: 1 } }),
    );
    await page.route("**/schedule/?*", async (r) => {
      const monday =
        new URL(r.request().url()).searchParams.get("date") || "2026-09-07";
      if (monday === "2026-09-14") {
        await paused;
        if (fail) {
          fail = false;
          return r.abort();
        }
      }
      return r.fulfill({
        json: {
          today: "2026-09-07",
          monday,
          week: monday === "2026-09-07" ? 1 : 2,
          holidays: [],
          activities: [],
          slots: [
            {
              date: monday,
              session: 0,
              first: 1,
              last: 1,
              code: "4A",
              title: "Unit 1",
            },
          ],
        },
      });
    });
    await page.goto(
      url.replace("/home", "/students") + "&class=4A&section=schedule",
    );
    const next = page.getByRole("button", { name: "Tuần sau", exact: true });
    await next.waitFor();
    await next.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const table = page.locator("table[aria-label='Thời khóa biểu lớp 4A']");
    const before = await table.boundingBox();
    await next.click();
    await page.getByText("Đang tải tuần mới…").waitFor();
    await page.waitForTimeout(400);
    assert.deepEqual(await table.boundingBox(), before);
    assert.ok(await table.evaluate((t) => t.closest("[inert]") !== null));
    assert.ok(await next.isDisabled());
    assert.equal(
      await next.evaluate((el) => getComputedStyle(el).opacity),
      "1",
    );
    await capture("pending-week");
    releaseWeek();
    await page.getByText("Không tải được tuần đã chọn").waitFor();
    await page.getByText("Tuần 1 · 07/09 – 13/09/2026").waitFor();
    await page.getByRole("button", { name: "Thử lại", exact: true }).click();
    await page.getByText("Tuần 2 · 14/09 – 20/09/2026").waitFor();
    assert.ok(await table.evaluate((t) => !t.closest("[inert]")));
    await page.getByRole("button", { name: "Tuần trước", exact: true }).click();
    await page.getByText("Tuần 1 · 07/09 – 13/09/2026").waitFor();
    const targets = { "5Z": 5 };
    const schedule = [1, 2, 3, 4, 5].map((p) => [0, 0, p, "5Z"]);
    await page.route("**/years/2026/", (r) =>
      r.fulfill({
        json: {
          year: 2026,
          firstMonday: "2026-09-07",
          targets,
          schedule,
          files: {},
          filesByGrade: { 5: { ppct: "PPCT.pdf" } },
          draftGrades: {},
        },
      }),
    );
    await page.route("**/weeks/1/overview/", (r) =>
      r.fulfill({
        json: {
          plans: {
            5: {
              week: 1,
              saved: false,
              targets,
              schedule,
              monday: "2026-09-07",
              notes: "",
              missing: [],
              lessons: [],
            },
          },
        },
      }),
    );
    const btn = (name) => page.getByRole("button", { name, exact: true });
    for (const from of ["week", "export", "files"]) {
      await page.goto(url.replace("/home", "/" + from) + "&week=1&grade=5");
      await btn("Điều chỉnh lịch dạy").click();
      await btn("Thêm tiết").waitFor();
      const target = new URL(page.url());
      assert.equal(target.pathname, "/timetable");
      assert.equal(target.searchParams.get("year"), "2026");
      assert.equal(target.searchParams.get("week"), "1");
      await page.goBack();
      await btn("Điều chỉnh lịch dạy").waitFor();
      assert.equal(new URL(page.url()).pathname, "/" + from);
    }
    const steps = page.getByRole("navigation", {
      name: "Các bước lập báo giảng",
    });
    await steps
      .getByRole("button", { name: "Thời khóa biểu", exact: true })
      .click();
    await btn("Thêm hoạt động").click();
    const dialog = page.getByRole("dialog", {
      name: "Thêm hoạt động ngoài PPCT",
    });
    const save = dialog.getByRole("button", { name: "Lưu hoạt động" });
    const title = dialog.locator("#extra-title"),
      until = dialog.locator("#extra-until");
    let posts = 0;
    await page.route("**/schedule/", (r) => {
      posts++;
      return r.fulfill({ json: { id: 1 } });
    });
    await title.fill("   ");
    await save.click();
    await dialog.getByText("Nhập tên hoạt động.").waitFor();
    await title.fill("Tập kèn trống");
    await dialog.locator("#extra-date").fill("2026-09-10");
    await dialog.getByRole("checkbox", { name: "Lặp lại hằng tuần" }).click();
    await save.click();
    await dialog.getByText("Chọn ngày kết thúc lặp hằng tuần.").waitFor();
    await page.waitForFunction(
      () => document.activeElement?.id === "extra-until",
    );
    assert.equal(await until.getAttribute("aria-invalid"), "true");
    assert.ok(await until.evaluate((e) => e.form.noValidate));
    await capture("activity-validation");
    await until.fill("2026-09-09");
    await save.click();
    await dialog
      .getByText("Ngày kết thúc không được trước ngày bắt đầu.")
      .waitFor();
    assert.equal(posts, 0);
    await until.fill("2026-09-17");
    await save.click();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(posts, 1);
    assert.equal(new URL(page.url()).pathname, "/timetable");
    const collection = { total: 0, opened: 0, drafts: 0, recent: [] };
    const fixtures = {
      dashboard: {
        exams: collection,
        practice: collection,
        reviews: { total: 0, pending: 0 },
        classes: {},
      },
      activity: { events: [] },
      assessments: { items: [] },
      practice: { sets: [], bank: [] },
      results: {
        rows: [],
        totalSubmissions: 0,
        average: null,
        highScoreRate: null,
        examCount: 0,
      },
      homeroom: {
        enabled: true,
        students: [],
        summary: {},
        from: "2026-09-07",
        to: "2026-09-13",
      },
      chat: {
        week: 1,
        tool: "week",
        message: "Kiểm tra số tiết.",
        fixes: [{ page: "timetable", reason: "Lịch khối 5 chưa khớp." }],
      },
    };
    for (const [path, json] of Object.entries(fixtures))
      await page.route("**/years/2026/" + path + "/**", (r) =>
        r.fulfill({ json }),
      );
    await page.route("**/years/2026/", (r) =>
      r.fulfill({
        json: {
          year: 2026,
          firstMonday: "2026-09-07",
          targets,
          schedule,
          homeroomClass: "5Z",
          studentCounts: { "5Z": 0 },
          files: {},
          filesByGrade: { 5: { ppct: "PPCT.pdf" } },
          draftGrades: {},
        },
      }),
    );
    await page.goto(url + "&week=1");
    const menu = page.getByRole("navigation", { name: "Điều hướng chính" });
    for (const [label, dest] of Object.entries({
      "Lớp học": "classes",
      "Đề thi": "assessments",
      "Ôn tập": "practice",
      "Kết quả": "results",
      "Chủ nhiệm": "homeroom",
      "Trợ lý": "assistant",
      "Hướng dẫn sử dụng": "help",
      "Trang chủ": "home",
      "Tiện ích": "utilities",
    })) {
      if (width < 768) await btn("Mở menu").click();
      await menu.getByRole("button", { name: label, exact: true }).click();
      await page.waitForURL(
        (u) =>
          u.pathname === "/" + dest && u.searchParams.get("year") === "2026",
      );
      await page.getByRole("heading", { level: 1 }).first().waitFor();
      assert.equal(await page.title(), label + " | Lên Lớp");
      assert.deepEqual(errors, [], dest + " " + errors);
    }
    for (const [name, dest] of [
      ["PPCT và giáo án", "files"],
      ["Thời khóa biểu", "timetable"],
      ["Xem trước báo giảng", "week"],
      ["Mở xuất báo giảng", "export"],
    ]) {
      await page
        .getByRole("region", { name: "Tiện ích" })
        .getByRole("button", { name: new RegExp("^" + name) })
        .click();
      await page.waitForURL((u) => u.pathname === "/" + dest);
      await btn("Về Tiện ích").click();
      await page.waitForURL((u) => u.pathname === "/utilities");
    }
    for (const quick of [true, false]) {
      await page.goto(
        url.replace("/home", quick ? "/utilities" : "/assistant") + "&week=1",
      );
      if (quick) await btn("Mở trợ lý giáo viên").click();
      const input = page.getByLabel(
        quick ? "Câu hỏi nhanh" : "Câu hỏi cho trợ lý",
      );
      await input.fill("Báo giảng tuần 1");
      await input.press("Enter");
      await btn("Sửa thời khóa biểu").click();
      await page.waitForURL(
        (u) =>
          u.pathname === "/timetable" && u.searchParams.get("week") === "1",
      );
    }
    await page.route("**/school-calendar/",route=>route.fulfill({json:{
      dates:Array.from({length:35},(_,i)=>new Date(Date.UTC(2026,8,7+i*7)).toISOString().slice(0,10)),warnings:[],skipped:[],saved:{}
    }}));
    await page.goto(url.replace("/home", "/settings") + "&week=1");
    await page.locator("#firstMonday").fill("2026-09-08");
    if (width < 768) await btn("Mở menu").click();
    await menu.getByRole("button", { name: "Tiện ích", exact: true }).click();
    await btn("Tiếp tục chỉnh sửa").click();
    assert.equal(new URL(page.url()).pathname, "/settings");
    assert.equal(await page.locator("#firstMonday").inputValue(), "2026-09-08");
    if (width < 768) await btn("Mở menu").click();
    await menu.getByRole("button", { name: "Tiện ích", exact: true }).click();
    await btn("Bỏ thay đổi").click();
    await page.waitForURL(u=>u.pathname==="/utilities");
    assert.deepEqual(errors, []);
    await page.close();
    console.log("Page states and report navigation OK", width);
  }
} finally {
  await browser.close();
}
