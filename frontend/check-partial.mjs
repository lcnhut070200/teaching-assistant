import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const grades = [1, 3, 4];
const year = {
  year: 2026,
  files: { template: "school.docx" },
  filesByGrade: {},
  targets: {},
  schedule: [],
};
const plans = {};
for (const g of grades) {
  const cls = g + "A";
  const n = g === 1 ? 2 : 4;
  const schedule = Array.from({ length: n }, (_, i) => [g, 0, i + 1, cls]);
  year.targets[cls] = n;
  year.schedule.push(...schedule);
  year.filesByGrade[g] = { ppct: "PPCT.pdf", "unit-8": "Unit 8.pdf" };
  plans[g] = {
    week: 14,
    monday: "2026-12-07",
    saved: true,
    notes: "",
    missing: [],
    targets: { [cls]: n },
    schedule,
    lessons: schedule.map((_, i) => [13 * n + i + 1, 8, 1, 1, 3, 1]),
  };
}

function job(id, ready = true, error = "") {
  return {
    id,
    ready,
    error,
    current: true,
    created: "2026-12-07",
    mode: "template",
    url: "/api/exports/" + id + "/",
  };
}

async function readField(request, field) {
  const body = new Response(request.postDataBuffer(), {
    headers: { "Content-Type": request.headers()["content-type"] },
  });
  return (await body.formData()).get(field);
}

async function check(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: 850 } });
  page.setDefaultTimeout(10000);
  const posts = [],
    archives = [];
  // A superseded file can still match the draft and be available in history.
  const jobs = {
    1: [{ ...job(11), url: "data:text/plain,word-11" }, job(10)],
    3: [job(31, false, "Lỗi thử nghiệm"), job(30)],
    4: [job(41, false), job(40)],
  };
  let submission = null,
    conflict = true;
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    if (pathname === "/api/session/")
      return route.fulfill({ json: { user: "demo" } });
    if (pathname === "/api/years/2026/") return route.fulfill({ json: year });
    if (pathname.endsWith("/overview/"))
      return route.fulfill({ json: { plans } });
    if (pathname.endsWith("/submission/")) {
      assert.equal(searchParams.get("grade"), "1");
      assert.equal(
        await readField(request, "previous"),
        String(submission?.id ?? 0),
      );
      if (conflict) {
        conflict = false;
        return route.fulfill({
          status: 409,
          json: { error: "Trạng thái đã thay đổi." },
        });
      }
      const id = Number(await readField(request, "exportId"));
      submission = id ? { ...job(id), markedAt: "2026-12-07" } : null;
      return route.fulfill({ json: { submission } });
    }
    if (pathname.endsWith("/submissions/"))
      return route.fulfill({
        json: { weeks: { 14: { 1: "changed", 3: "exported", 4: "outdated" } } },
      });
    if (pathname.endsWith("/exports/")) {
      const grade = Number(searchParams.get("grade"));
      if (request.method() === "GET")
        return route.fulfill({
          json: {
            items: jobs[grade],
            submission: grade === 1 ? submission : null,
          },
        });
      const mode = await readField(request, "mode");
      posts.push({ grade, mode });
      const next = job(32, false);
      jobs[grade].unshift(next);
      return route.fulfill({
        status: 202,
        json: { id: next.id, url: next.url },
      });
    }
    if (pathname.endsWith("/archive/")) {
      archives.push(JSON.parse(await readField(request, "ids")));
      return route.fulfill({ contentType: "application/zip", body: "archive" });
    }
    return route.fulfill({ status: 404 });
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const grade = (g) =>
    page.getByRole("region", { name: "Khối " + g, exact: true });
  const link = (g) => grade(g).getByRole("link", { name: /^Tải Word/ });
  const download = async (locator, expected) => {
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      locator.click(),
    ]);
    assert.equal(await readFile(await file.path(), "utf8"), expected);
  };
  await page.goto("http://127.0.0.1:5188/?year=2026&week=14&step=export");
  await grade(3).getByRole("alert").waitFor();
  await grade(4)
    .getByText(/Đang tạo báo giảng/)
    .waitFor();
  assert(await button("Tải các file riêng (ZIP)").isDisabled());
  assert.equal(await link(3).count(), 0);
  assert.equal(await link(4).count(), 0);
  await download(link(1), "word-11");
  await button("Thử lại khối 3").click();
  await grade(3)
    .getByText(/Đang tạo báo giảng/)
    .waitFor();
  await page.getByRole("checkbox", { name: "Chọn khối 4" }).click();
  const zip = button("Tải các file riêng (ZIP)");
  assert(await zip.isDisabled());
  jobs[3][0].ready = true;
  await link(3).waitFor();
  assert.equal(await link(3).getAttribute("href"), "/api/exports/32/");
  assert.equal(await grade(3).getByRole("alert").count(), 0);
  await download(zip, "archive");
  assert.deepEqual(posts, [{ grade: 3, mode: "template" }]);
  assert.deepEqual(archives, [[11, 32]]);
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  const mark = async (name) => {
    await grade(1).getByRole("button", { name, exact: true }).click();
    await button("Xác nhận").click();
  };
  assert.equal(submission, null);
  await mark("Đánh dấu đã nộp");
  await grade(1).getByText("Trạng thái đã thay đổi.").waitFor();
  await mark("Đánh dấu đã nộp");
  await grade(1).getByText("Đã nộp bản #11").waitFor();
  jobs[1].unshift(job(12));
  await page.reload();
  await mark("Đánh dấu nộp lại");
  await grade(1).getByText("Đã nộp bản #12").waitFor();
  submission.current = false;
  jobs[1] = [];
  await page.reload();
  await grade(1)
    .getByText(/Dữ liệu đã thay đổi sau khi nộp/)
    .waitFor();
  assert.equal(
    await grade(1).getByText("Tải bản đã nộp").getAttribute("href"),
    "/api/exports/12/",
  );
  await button("Tổng quan năm học").click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("row")
    .filter({ has: button("Tuần 14") })
    .getByText("Đã thay đổi")
    .waitFor();
  assert.equal(await dialog.getByRole("row").count(), 36);
  assert(
    await dialog.evaluate(
      (el) =>
        el.scrollWidth <= el.clientWidth + 1 && el.clientHeight <= innerHeight,
    ),
  );
  await page.keyboard.press("Escape");
  await mark("Bỏ đánh dấu");
  await grade(1).getByText("Tải bản đã nộp").waitFor({ state: "hidden" });
  assert.equal(submission, null);
  await button("Tổng quan năm học").click();
  await button("Tuần 35").click();
  await page.waitForURL(
    (url) =>
      url.searchParams.get("week") === "35" &&
      url.pathname === "/export",
  );
  await page.close();
  console.log(width, "partial export OK");
}

const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [1280, 375]) await check(browser, width);
} finally {
  await browser.close();
}
