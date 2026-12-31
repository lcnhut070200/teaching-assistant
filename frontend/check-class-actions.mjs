import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    permissions: ["clipboard-read", "clipboard-write"],
  });
  page.on("pageerror", (e) => console.log(e.stack));
  page.setDefaultTimeout(5000);
  const sets = ["practice", "assessment"].map((mode, i) => ({
    mode,
    id: i + 1,
    title: "Đề " + i,
    classCode: "4A",
    status: "published",
    submitted: 0,
    total: 1,
    questions: [],
  }));
  await page.route("**/api/**", (r) =>
    r.fulfill({
      json:
        {
          "class-access": { join: "demo" },
          session: { user: "demo" },
          2026: { year: 2026, targets: { "4A": 0 } },
          students: { students: [{ name: "An", code: "01" }] },
          announcements: { announcements: [], items: [] },
          assignments: {
            join: "demo",
            credentials: [{ code: "01", token: "private" }],
            assignments: [],
          },
          practice: { sets },
          assessments: {
            items: [
              ...sets.map((s, i) => ({
                ...s,
                questions: 2,
                submissions: 45,
                status: i ? "draft" : "published",
                classCode: i ? "" : "4A",
                targetClass: "4A",
              })),
              {
                ...sets[0],
                id: 3,
                title: "Other",
                classCode: "4B",
                questions: 1,
              },
            ],
          },
        }[new URL(r.request().url()).pathname.split("/").at(-2)] ?? {},
    }),
  );
  await page.goto(
    "http://127.0.0.1:5188/students?year=2026&class=4A&section=assign",
  );
  const shared = page
    .getByRole("tabpanel", { name: "Bài tập" })
    .getByRole("textbox", { name: "Liên kết chung của lớp", exact: true });
  assert.equal(await shared.inputValue(), "http://127.0.0.1:5188/#join=demo");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Sao chép liên kết chung");
  await page.waitForFunction(async () =>
    (await navigator.clipboard.readText()).endsWith("#join=demo"),
  );
  await click("Lấy liên kết riêng cho học sinh");
  await click("Sao chép liên kết riêng cho An 01");
  await page.waitForFunction(async () =>
    (await navigator.clipboard.readText()).endsWith("#join=demo&token=private"),
  );
  await click("Ẩn liên kết riêng");
  assert.equal(await page.getByText(/học sinh đã nộp/).count(), 0);
  await page.screenshot({ path: "/tmp/class-assigned.png", fullPage: true });
  await page.getByRole("tab", { name: "Học sinh" }).click();
  assert.equal(
    await page
      .getByRole("tabpanel", { name: "Học sinh" })
      .getByRole("textbox", { name: "Liên kết chung của lớp", exact: true })
      .inputValue(),
    "http://127.0.0.1:5188/#join=demo",
  );
  await page.getByRole("tab", { name: "Bài tập" }).click();
  console.log("Class sharing passed");
  for (const [i, part] of ["practice/1", "assessments/2"].entries()) {
    await page.getByRole("link", { name: "Đề " + i }).click();
    assert.equal(new URL(page.url()).pathname, "/" + part);
    assert.equal(new URL(page.url()).searchParams.get("class"), "4A");
    await page.goBack();
    await shared.waitFor();
  }
  console.log("Both detail links and Back passed");
  await page.goto(
    "http://127.0.0.1:5188/assessments?year=2026&class=4A&theme=teal",
  );
  await page.getByText("Đề 0", { exact: true }).waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Mở chi tiết" }).count(),
    2,
  );
  assert.equal(
    await page
      .getByText(/Other|lượt nộp|Chưa nộp|Giao bài cho học sinh/)
      .count(),
    0,
  );
  await page.screenshot({ path: "/tmp/class-exams.png", fullPage: true });
  await click("Xóa tất cả bộ lọc");
  await page.getByText("Other", { exact: true }).waitFor();
  console.log("Class cards passed");
} finally {
  await browser.close();
}
