import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 830 } });
  page.setDefaultTimeout(8000);
  const schedule = [
    [0, 0, 1, "1A"],
    [2, 0, 1, "1A"],
  ];
  const targets = { "1A": 2 };
  let plan = {
    week: 14,
    saved: false,
    notes: "",
    schedule,
    targets,
    monday: "2026-12-07",
    lessons: [
      [27, 7, 3, 1, 2, 1],
      [28, 7, 3, 3, 4, 2],
    ],
    missing: [],
  };
  const saves = [];
  let offline = false;
  let release;
  const paused = new Promise((resolve) => (release = resolve));
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/session/")
      return route.fulfill({ json: { user: "demo" } });
    if (path.endsWith("/2026/"))
      return route.fulfill({
        json: {
          year: 2026,
          targets,
          schedule,
          files: {},
          filesByGrade: { 1: { ppct: "PPCT.pdf", "unit-7": "Unit 7.pdf" } },
        },
      });
    if (path.endsWith("/overview/")) {
      if (request.method() === "POST") {
        if (offline) return route.abort("internetdisconnected");
        const data = await new Response(request.postDataBuffer(), {
          headers: request.headers(),
        }).formData();
        const notes = JSON.parse(data.get("notesByGrade"))[1];
        saves.push(notes);
        if (saves.length === 1) await paused;
        plan = {
          ...plan,
          notes,
          saved: true,
          monday:
            data.get("reset") === "true" ? "2026-12-07" : data.get("monday"),
        };
      }
      const resetChanges =
        plan.monday === "2026-12-07"
          ? []
          : ["Ngày đầu tuần từ 14/12/2026 về 07/12/2026."];
      return route.fulfill({
        json: { plans: { 1: { ...plan, resetChanges } } },
      });
    }
    return route.fulfill({ json: { items: [] } });
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const tabs = page.getByRole("navigation", { name: "Các bước lập báo giảng" });
  const next = tabs.getByRole("button", { name: "Xuất Word", exact: true });
  const preview = tabs.getByRole("button", { name: "Xem trước", exact: true });
  const notes = page.locator("#notes");
  await page.goto("http://127.0.0.1:5188/?year=2026&week=14&step=week");
  await next.click();
  await button("Xuất theo mẫu mặc định").waitFor();
  assert(await button("Xuất theo mẫu mặc định").isEnabled());
  assert.deepEqual(saves, []);
  assert.deepEqual(await tabs.getByRole("button").allTextContents(), [
    "Xem trước",
    "Xuất Word",
  ]);
  await preview.click();
  await notes.fill("Một");
  await page.getByText("Đang lưu…", { exact: true }).waitFor();
  await notes.fill("Hai");
  release();
  await page.getByText(/Đã lưu lúc/).waitFor();
  assert.deepEqual(saves, ["Một", "Hai"]);
  assert.equal(await notes.inputValue(), "Hai");
  const restore = button("Khôi phục lịch mặc định");
  assert.equal(await restore.count(), 0);
  offline = true;
  await notes.fill("Ba");
  await next.click();
  await button("Thử lưu lại").waitFor();
  assert.equal(await notes.inputValue(), "Ba");
  assert.equal(new URL(page.url()).pathname, "/week");
  offline = false;
  await button("Thử lưu lại").click();
  await page.getByText(/Đã lưu lúc/).waitFor();
  await page.locator("#monday").fill("2026-12-14");
  await next.click();
  await preview.click();
  assert.equal(plan.monday, "2026-12-14");
  await restore.click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByText("Ngày đầu tuần từ 14/12/2026 về 07/12/2026.")
    .waitFor();
  await button("Hủy").click();
  assert.equal(plan.monday, "2026-12-14");
  await restore.click();
  offline = true;
  await button("Khôi phục").click();
  await page.getByRole("alert").waitFor();
  assert.equal(await page.getByText("Đã khôi phục lịch tuần 14").count(), 0);
  offline = false;
  await restore.click();
  await button("Khôi phục").click();
  await page.getByText(/Đã lưu lúc/).waitFor();
  await page.getByText("Đã khôi phục lịch tuần 14").waitFor();
  assert.equal(await restore.count(), 0);
  await page.reload();
  assert.equal(await notes.inputValue(), "Ba");
  assert.equal(await page.locator("#monday").inputValue(), "2026-12-07");
  console.log("Preview, slow save, retry, flush and restore OK");
} finally {
  await browser.close();
}
