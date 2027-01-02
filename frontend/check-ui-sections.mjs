import { createHmac } from "node:crypto";
import { build } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createInterface } from "node:readline";
import { join, resolve } from "node:path";

function otp(secret, delta = 0) {
  const bits = Array.from(secret, (c) =>
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0"),
  ).join("");
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + delta));
  const digest = createHmac("sha1", key).update(counter).digest();
  const code = (digest.readUInt32BE(digest[19] & 15) & 0x7fffffff) % 1000000;
  return String(code).padStart(6, "0");
}
const folder = mkdtempSync(resolve(".word-e2e-"));
const env = { HOME: folder, TMPDIR: folder, PATH: process.env.PATH };
const backend = spawn(
  resolve("../.venv/bin/python"),
  [
    "-I",
    "-B",
    "-S",
    resolve("../backend/check_word_export.py"),
    "--ui",
    "--split",
  ],
  { cwd: folder, env, stdio: ["pipe", "pipe", "inherit"] },
);
const responses = createInterface({ input: backend.stdout })[
  Symbol.asyncIterator
]();
let browser;
try {
  await build({
    envDir: false,
    build: { outDir: join(folder, "dist") },
    logLevel: "error",
  });
  const { origin, token, shareId } = JSON.parse((await responses.next()).value);
  const adminOrigin = origin.replace("127.0.0.1", "admin.localhost");
  browser = await chromium.launch({
    channel: "chrome",
    env,
    downloadsPath: folder,
    args: [
      "--disable-background-networking",
      "--disable-sync",
      "--disable-component-update",
      "--host-resolver-rules=MAP admin.localhost 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
    ],
  });
  // Touch runs use a fresh synthetic exam for each device width.
  const touchWidth = Number(process.env.UI_TOUCH_WIDTH || 0);
  assert([0, 375, 768].includes(touchWidth));
  const context = await browser.newContext({
    hasTouch: !!touchWidth,
    isMobile: !!touchWidth,
    deviceScaleFactor: touchWidth ? 2 : 1,
    viewport: { width: touchWidth || 1440, height: 900 },
    acceptDownloads: true,
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("response", (response) => {
    if (
      response.status() >= 400 &&
      response.url().startsWith(origin + "/api/years/")
    )
      errors.push(response.status() + " " + new URL(response.url()).pathname);
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (route) =>
    [origin, adminOrigin].includes(new URL(route.request().url()).origin)
      ? route.continue()
      : route.abort(),
  );
  try {
    const btn = (name) => page.getByRole("button", { name, exact: true });

    await page.addInitScript((theme) => {
      if (theme) localStorage.setItem("teaching.theme", theme);
      Object.defineProperty(navigator, "share", { value: async () => {} });
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: async (text) => (window.copied = text) },
      });
    }, process.env.UI_THEME || "");
    const visit = (path) =>
      page.goto(
        origin +
          path +
          "?year=2026&week=14" +
          (path === "/classes" ? "" : "&class=1B"),
      );
    await visit("/students");
    await page.getByLabel("Tên đăng nhập").fill("demo");
    await page.locator("input[type=password]").fill("sample-only");
    await btn("Đăng nhập").click();

    await btn("Chia sẻ lớp").waitFor();
    const out = resolve(".calendar-review/audit");
    mkdirSync(out, { recursive: true });
    const main = page.locator("main").first();
    async function audit(name) {
      await page.waitForTimeout(300);
      await page.evaluate(() => document.fonts.ready);
      const dialog = page.getByRole("dialog").last();
      const scope = (await dialog.isVisible()) ? dialog : main;
      const sections = scope.locator(
        "[data-section] > h2 > button:visible, [data-section] > h3 > button:visible",
      );
      assert((await main.innerText()).trim(), name);
      assert.match(await page.title(), / \| Lên Lớp$/, name);
      assert(
        await page
          .locator('img[src="/favicon.svg"]:visible')
          .evaluateAll((images) =>
            images.every((img) => img.complete && img.naturalWidth > 0),
          ),
        name,
      );
      console.log(
        name,
        await page.title(),
        (
          await main
            .locator(
              "h1:visible,h2:visible,h3:visible,[data-slot=card-title]:visible,[role=tab]:visible",
            )
            .allTextContents()
        )
          .slice(0, 16)
          .join("|")
          .slice(0, 260),
      );
      for (const width of [1366, 768, 375, 320]) {
        await page.setViewportSize({ width, height: 850 });
        await page.waitForTimeout(80);
        for (const tabBar of await page.locator(".page-tabs:visible").all()) {
          const measures = await tabBar.evaluate((el) =>
            Array.from(el.children, (button) => {
              const rect = button.getBoundingClientRect();
              return [
                Math.round(rect.height),
                Math.round(rect.width),
                button.scrollWidth - button.clientWidth,
              ];
            }),
          );
          assert(
            measures.every(
              ([h, w, overflow]) =>
                h === 44 && Math.abs(w - measures[0][1]) <= 1 && overflow <= 1,
            ),
            JSON.stringify({ name, width, measures }),
          );
        }
        if (
          (await dialog.isVisible()) &&
          (await dialog.getAttribute("data-mobile-full")) !== null &&
          width < 768
        ) {
          await page.waitForTimeout(240);
          assert.deepEqual(
            await dialog.boundingBox(),
            { x: 0, y: 0, width, height: 850 },
            name,
          );
        }
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        );
        assert(overflow <= 1, `${name} ${width}px overflow ${overflow}`);
        if ([375, 1366].includes(width) || name.startsWith("student"))
          await page.screenshot({
            path: join(out, name + "-" + width + ".png"),
            animations: "disabled",
            fullPage: ![
              "quick-chat",
              "notice-unread",
              "notice-read",
              "notice-preview",
              "create-class",
              "profile",
              "activity",
              "annual",
              "confirm-archive",
              "archived-preview",
              "student-confirm",
            ].includes(name),
          });
      }
      const labels = await sections.allTextContents();
      for (let i = 0; i < labels.length; i++) {
        const toggle = sections.nth(i);
        assert(await toggle.isVisible(), name + " " + labels[i]);
        await toggle.evaluate((b) => b.scrollIntoView({ block: "center" }));
        const expanded = await toggle.getAttribute("aria-expanded");
        await toggle.click({ timeout: 8500 });
        assert.notEqual(await toggle.getAttribute("aria-expanded"), expanded);
        assert.equal(
          expanded === "true",
          await toggle.evaluate(
            (b) =>
              document.getElementById(b.getAttribute("aria-controls"))
                .offsetHeight === 0,
          ),
        );
        if (i === 0 && ["assessments-1", "practice-1"].includes(name))
          await page.screenshot({
            path: join(out, name + "-collapsed.png"),
            fullPage: true,
            animations: "disabled",
          });
        await toggle.click({ timeout: 8500 });
        assert.equal(await toggle.getAttribute("aria-expanded"), expanded);
      }
      await page.setViewportSize({ width: 1366, height: 850 });
      assert.deepEqual(errors, []);
    }
    async function open(path, name = path.slice(1).replaceAll("/", "-")) {
      await visit(path);
      await main
        .locator("h1, h2, [data-slot=card-title]")
        .first()
        .waitFor({ timeout: 3500 })
        .catch(() => {});
      await audit(name);
    }
    async function checkClose(name) {
      const close = btn(name).first();
      await close.waitFor();
      assert(
        await close.evaluate(
          (b) =>
            b.classList.contains("text-destructive") &&
            Array.from(b.parentElement.querySelectorAll("button"))
              .filter((el) => el.offsetHeight)
              .at(-1) === b,
        ),
      );
      await close.click();
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      await dialog.getByRole("button", { name: "Hủy", exact: true }).click();
      await dialog.waitFor({ state: "hidden" });
      await close.waitFor();
    }
    const groups = {
      details: async () => {
        await visit("/classes");
        const archive = btn("Lưu trữ lớp 1B");
        await archive.waitFor();
        assert(
          await archive.evaluate((el) =>
            el.classList.contains("text-destructive"),
          ),
        );
        assert.equal(
          await page.getByLabel("Liên kết lớp 1B", { exact: true }).count(),
          0,
        );
        await page.setViewportSize({ width: 375, height: 812 });
        assert.equal(await btn("Liên kết riêng của học sinh").count(), 0);
        const before = page.url();
        await btn("Chia sẻ").first().click();
        const dialog = page.getByRole("dialog", { name: "Chia sẻ lớp 1B" });
        await dialog.waitFor();
        const shared = await dialog
          .getByLabel("Liên kết lớp trong mã QR")
          .inputValue();
        assert.equal(shared, origin + "/#join=sample-only");
        await btn("Sao chép liên kết").click();
        await page.waitForFunction((url) => window.copied === url, shared);
        await btn("Lấy liên kết riêng cho học sinh · Lớp 1B").click();
        const input = dialog.getByLabel("Tìm học sinh");
        await input.fill("Không có");
        await dialog.getByText("Không tìm thấy học sinh.").waitFor();
        await input.fill("01");
        const copy = btn("Sao chép liên kết riêng cho An (01)");
        await copy.click();
        await page.waitForFunction(
          (url) => window.copied === url,
          shared + "&token=" + token,
        );
        assert.equal(
          await dialog.getByLabel("Liên kết lớp trong mã QR").inputValue(),
          shared,
        );
        await page.waitForTimeout(250);
        await page.screenshot({ path: join(out, "class-share-mobile.png") });
        await btn("Mã QR").click();
        const download = page.waitForEvent("download");
        await btn("Tải QR").click();
        assert.equal(
          (await download).suggestedFilename(),
          "lien-ket-lop-1B.png",
        );
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
        assert.equal(page.url(), before);
        await page.setViewportSize({ width: 1366, height: 850 });
        await btn("Chia sẻ").first().click();
        await btn("Lấy liên kết riêng cho học sinh · Lớp 1B").click();
        await copy.waitFor();
        assert.equal(await input.inputValue(), "");
        await page.waitForTimeout(350);
        await page.screenshot({ path: join(out, "class-share.png") });
        await page.keyboard.press("Escape");
        await btn("Quản lý học sinh").first().click();
        await main
          .getByRole("heading", { name: "Quản lý lớp học · Lớp 1B" })
          .waitFor();
        for (const [path, title] of [
          ["assessments", "Đề thi · Basic communication"],
          ["practice", "Ôn tập · Practice English"],
        ]) {
          await visit("/" + path);
          await btn("Chia sẻ").waitFor();
          assert.equal(
            await main.getByText(/Chấm bài giấy|Nhập bài giấy/).count(),
            0,
          );
          assert.equal(await btn("Chấm bài giấy").count(), 0);
          assert.equal(await btn("Đổi tên").count(), 0);
          assert.deepEqual(
            await btn("Chia sẻ").evaluate((b) =>
              Array.from(b.parentElement.querySelectorAll("button")).map(
                (el) => el.innerText,
              ),
            ),
            ["Chia sẻ", "Soạn bản sao", "Đóng đề"],
          );
          await btn("Chia sẻ").click();
          await page.getByRole("dialog").waitFor();
          await page.keyboard.press("Escape");
          if (path === "assessments") {
            await btn("Soạn bản sao").click();
            await btn("Nhân bản thành đề thi").waitFor();
            await page.waitForTimeout(240);
            for (const option of [
              "Nhân bản thành đề thi",
              "Nhân bản thành đề ôn tập",
            ]) {
              const metrics = await btn(option).evaluate((b) => {
                const style = getComputedStyle(b.parentElement);
                return {
                  align: getComputedStyle(b).justifyContent,
                  width: b.offsetWidth,
                  expected:
                    b.parentElement.clientWidth -
                    parseFloat(style.paddingLeft) -
                    parseFloat(style.paddingRight),
                };
              });
              assert(
                ["flex-start", "start", "flow-start"].includes(metrics.align) &&
                  Math.abs(metrics.width - metrics.expected) <= 1,
                JSON.stringify(metrics),
              );
            }
            await page.screenshot({ path: join(out, "copy-menu.png") });
            await page.keyboard.press("Escape");
          }
          await main
            .getByRole("button", { name: /^Mở chi tiết ·/ })
            .first()
            .click();
          await main
            .getByRole("heading", { name: title, exact: true })
            .waitFor();
          assert((await page.title()).includes(title));
          const header = main.locator('[data-slot="detail-header"]');
          assert(
            await header.evaluate(
              (h) =>
                Math.abs(
                  h.children[0].getBoundingClientRect().top -
                    h.children[1].getBoundingClientRect().top,
                ) < 1,
            ),
          );
          await main
            .getByRole("heading", { name: /Câu 1:/ })
            .first()
            .waitFor();
        }
        assert.deepEqual(errors, []);
        console.log("Class links, library actions, detail headings OK");
      },
      calendar: async () => {
        for (const [path, name] of [
          ["/home", "home"],
          ["/students", "class-week"],
          ["/timetable", "timetable"],
        ]) {
          await visit(path);
          if (path === "/students")
            await page.getByRole("tab", { name: "Thời khóa biểu" }).click();
          const bar = main.locator('[data-slot="timetable-toolbar"]');
          await bar.waitFor();
          assert(
            await btn("Mở trợ lý giáo viên").evaluate(
              (b) => getComputedStyle(b).position !== "fixed",
            ),
          );
          await audit(name);
          for (const width of [1366, 1024, 768, 375, 320]) {
            await page.setViewportSize({ width, height: 850 });
            await page.waitForTimeout(150);
            const rects = await bar
              .locator("button:visible")
              .evaluateAll((items) =>
                items.map((b) => {
                  const { x, y, right, height } = b.getBoundingClientRect();
                  return { x, y, right, height };
                }),
              );
            assert.equal(rects.length, path === "/timetable" ? 3 : 6);
            assert(
              rects.every(
                (r) => r.x >= 0 && r.right <= width && r.height === 40,
              ),
              JSON.stringify({ width, name, rects }),
            );
            if (width >= 1024) {
              const bounds = await bar.boundingBox();
              assert(Math.abs(rects[0].x - bounds.x) < 1);
              assert(
                Math.abs(rects.at(-1).right - bounds.x - bounds.width) < 1,
              );
            }
            if (width >= 1024)
              assert(
                rects.every((r) => Math.abs(r.y - rects[0].y) < 1),
                JSON.stringify({ width, name, rects }),
              );
            await bar.screenshot({
              path: join(out, name + "-bar-" + width + ".png"),
            });
          }
          await page.setViewportSize({ width: 1366, height: 850 });
          if (path === "/timetable") {
            const pick = bar.getByRole("combobox", { name: "Tuần học" });
            assert.equal(
              await page.getByRole("combobox", { name: "Tuần học" }).count(),
              1,
            );
            await pick.click();
            await page
              .getByRole("option", { name: "Tuần 15", exact: true })
              .click();
            await pick.getByText("Tuần 15", { exact: true }).waitFor();
            await visit("/week");
            await bar.getByRole("combobox", { name: "Tuần học" }).waitFor();
            await bar.getByRole("button", { name: "Thêm hoạt động" }).waitFor();
            await audit("preview-calendar");
            for (const route of ["/files", "/timetable"]) {
              await visit(route);
              await btn("Xem trước báo giảng").waitFor();
              assert.equal(await btn("Xem trước báo giảng").count(), 1);
              assert(
                await btn("Mở trợ lý giáo viên").evaluate(
                  (b) => getComputedStyle(b).position !== "fixed",
                ),
              );
            }
          } else {
            const range = bar.locator("strong");
            const initial = await range.innerText();
            await btn("Tuần sau").click();
            await range
              .getByText(initial, { exact: true })
              .waitFor({ state: "hidden" });
            await btn("Tuần trước").click();
            await range.getByText(initial, { exact: true }).waitFor();
          }
          console.log(name, "timetable toolbar OK");
        }
        assert.deepEqual(errors, []);
      },
      years: async () => {
        const picker = page.getByRole("combobox", {
          name: "Năm học đang chọn",
        });
        const add = "+ Thêm năm học";
        const actions = [add];
        const choices = async () => {
          await picker.click();
          const options = page.getByRole("option");
          await options.first().waitFor();
          await page.getByRole("option", { selected: true }).waitFor();
          await page.locator('[role="option"]:focus').waitFor();
          const labels = await options.allTextContents();
          await page.keyboard.press("Escape");
          await options.first().waitFor({ state: "hidden" });
          return labels;
        };
        for (const savedYears of [[], [2026], [2027, 2026, 2024]]) {
          const url = origin + "/api/years/2026/";
          await page.route(url, async (route) => {
            const response = await route.fetch();
            const data = await response.json();
            await route.fulfill({
              response,
              json: savedYears.length
                ? { ...data, savedYears }
                : {
                    year: null,
                    savedYears,
                    files: {},
                    filesByGrade: {},
                    draftGrades: {},
                    availableClasses: [],
                  },
            });
          });
          for (const path of ["/home", "/classes", "/settings"]) {
            await visit(path);
            assert.deepEqual(
              await choices(),
              [
                ...(savedYears.length ? savedYears : [2026]).map(
                  (y) => "Năm học " + y + " – " + (y + 1),
                ),
                ...actions,
              ],
              path,
            );
          }
          console.log("Consistent year menu", savedYears);
          await page.unroute(url);
        }
        await visit("/home");
        await picker.click();
        await page.getByRole("option", { name: add }).click();
        const dialog = page.getByRole("dialog");
        await dialog.waitFor();
        assert.equal(
          await dialog.getByRole("button", { name: /2026 – 2027/ }).count(),
          0,
        );
        const input = dialog.getByLabel("Năm bắt đầu");
        const submit = btn("Tiếp tục thiết lập");
        for (const value of ["1999", "2101", "20ab", "2026"]) {
          await input.fill(value);
          assert(await submit.isDisabled());
        }
        await input.fill("2035");
        await dialog
          .getByText("Năm học 2035 – 2036", { exact: true })
          .waitFor();
        await audit("year-create");
        const next = dialog.getByRole("button", { name: /Năm học/ }).first();
        const label = (await next.innerText()).slice(
          0,
          "Năm học 2026 – 2027".length,
        );
        await next.click();
        await page
          .getByRole("heading", { name: /Thiết lập năm học/ })
          .waitFor();
        const current = await choices();
        assert.equal(current.length, 3);
        assert(current.includes(label));
        await picker.click();
        await page.getByRole("option", { name: "Năm học 2026 – 2027" }).click();
        await page.getByRole("listbox").waitFor({ state: "hidden" });
        await btn("Lưu năm học").waitFor();
        assert.deepEqual(await choices(), ["Năm học 2026 – 2027", ...actions]);
        await picker.click();
        await page.getByRole("option", { name: add }).click();
        await input.fill("2035");
        await submit.click();
        await page.locator("#firstMonday").fill("2035-09-10");
        await btn("Thêm kỳ nghỉ").click();
        await page.locator("#break0").fill("Nghỉ Tết");
        await page.locator("#start0").fill("2036-01-28");
        await page.locator("#end0").fill("2036-02-10");
        await btn("Xem trước 35 tuần").click();
        await page
          .getByText(/Nghỉ cả tuần/)
          .first()
          .waitFor();
        await audit("school-year");
        await btn("Xem trước 35 tuần").click();
        await btn("Điều chỉnh tuần học").click();
        await page.locator("#moveWeek").fill("24");
        await page.locator("#moveDay").fill("2036-03-10");
        await page.getByText(/Tuần 24 · 10/).waitFor();
        await page
          .getByText(/Nghỉ cả tuần/)
          .first()
          .waitFor({ state: "attached" });
        await btn("Điều chỉnh tuần học").click();
        await page.screenshot({
          path: join(out, "guide-setup.png"),
          fullPage: true,
          animations: "disabled",
        });
        await btn("Lưu năm học").click();
        await main.locator(".home-welcome").waitFor();
        await page.reload();
        await main.locator(".home-welcome").waitFor();
        await page
          .getByText("Hoàn tất thiết lập", { exact: true })
          .first()
          .waitFor();
        await page.screenshot({
          path: join(out, "guide-start.png"),
          animations: "disabled",
        });
        await page.setViewportSize({ width: 1366, height: 850 });
        const school = page
          .getByRole("navigation", { name: "Điều hướng chính" })
          .getByRole("button", { name: "Năm học", exact: true });
        await school.click();
        await page
          .getByRole("tab", { name: "Thiết lập", selected: true })
          .waitFor();
        await page.getByRole("tab", { name: "Quản lý" }).click();
        assert.equal(await school.getAttribute("aria-current"), "page");
        await page.getByRole("heading", { name: "Quản lý năm học" }).waitFor();
        await audit("year-list");
        await btn("Lưu trữ").first().click();
        await btn("Xác nhận").click();
        await btn("Khôi phục").click();
        await btn("Xác nhận").click();
        await page.getByText("Đã khôi phục năm học.").waitFor();
        await visit("/home");
        await picker.click();
        await page.getByRole("option", { name: "Năm học 2035 – 2036" }).click();
        await btn("Tạo lớp").click();
        await btn("Chỉnh sửa danh sách lớp").click();
        await btn("Thêm lớp").click();
        await page.locator("#class-name").fill("4A");
        await btn("Áp dụng").click();
        await page.screenshot({
          path: join(out, "guide-classes.png"),
          animations: "disabled",
        });
        await btn("Lưu lớp học").click();
        await btn("Lớp 4A").waitFor();
        await page.reload();
        assert.deepEqual(await choices(), [
          "Năm học 2035 – 2036",
          "Năm học 2026 – 2027",
          ...actions,
        ]);
        console.log("Custom year saved and reloaded");
        assert.deepEqual(errors, []);
      },
      sidebar: async () => {
        const configUrl = origin + "/api/years/2026/";
        await page.route(configUrl, async (route) => {
          const response = await route.fetch();
          const data = await response.json();
          await route.fulfill({
            response,
            json: { ...data, savedYears: [2025, 2026, 2027, 2028] },
          });
        });
        await visit("/home");
        await main.locator(".home-welcome").waitFor();
        const year = page.getByRole("combobox", { name: "Năm học đang chọn" });
        const bar = page.locator('[data-slot="sidebar-container"]');
        const nav = page.getByRole("navigation", { name: "Điều hướng chính" });
        const classes = nav.getByRole("button", { name: "Lớp học" });
        for (const width of [320, 375, 768, 1024, 1366]) {
          await page.setViewportSize({ width, height: 850 });
          await page.waitForTimeout(350);
          const box = await year.boundingBox();
          await page.screenshot({
            path: join(out, "navbar-" + width + ".png"),
          });
          assert(box && box.y < 60 && box.x + box.width <= width);
          if (width >= 768) assert(box.x + box.width / 2 > width / 2);
          await year.click();
          const options = page.getByRole("option");
          await options.first().waitFor();
          assert.equal(await options.count(), 5);
          await page.waitForTimeout(180);
          assert(
            await options.evaluateAll(
              (items) =>
                items.length > 0 &&
                items.every((item) => {
                  const rect = item.getBoundingClientRect();
                  const label = item.firstElementChild;
                  return (
                    rect.left >= 0 &&
                    rect.right <= innerWidth &&
                    label.scrollWidth <= label.clientWidth + 1 &&
                    label.getBoundingClientRect().right <= rect.right - 24
                  );
                }),
            ),
            "School year options clipped at " + width,
          );
          await page.screenshot({
            path: join(out, "year-dropdown-" + width + ".png"),
          });
          await page.keyboard.press("Escape");
          await options.first().waitFor({ state: "hidden" });
          assert(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
          );
        }
        assert.equal((await bar.boundingBox()).width, 240);
        await page.screenshot({ path: join(out, "sidebar-expanded.png") });
        const toggle = bar.locator('[data-slot="sidebar-footer"] button');
        const checkFooter = async () => {
          const rect = await toggle.boundingBox();
          assert(
            rect &&
              rect.height === 44 &&
              Math.abs(rect.y + rect.height - page.viewportSize().height + 8) <=
                1,
          );
          assert.equal(
            await page
              .locator('header [data-slot="sidebar-trigger"]:visible')
              .count(),
            0,
          );
        };
        await checkFooter();
        await btn("Thu gọn menu").click();
        await page.waitForTimeout(350);
        assert.equal((await bar.boundingBox()).width, 64);
        assert(await classes.locator("span").isHidden());
        assert(
          await nav
            .getByRole("button")
            .evaluateAll((els) =>
              els.every(
                (el) => el.offsetWidth === 44 && el.offsetHeight === 44,
              ),
            ),
        );
        await page.screenshot({ path: join(out, "sidebar-collapsed.png") });
        await checkFooter();
        await nav.getByRole("button", { name: "Năm học", exact: true }).hover();
        await page
          .getByRole("tooltip")
          .filter({ hasText: "Năm học" })
          .waitFor();
        await classes.hover();
        await page
          .getByRole("tooltip")
          .filter({ hasText: "Lớp học" })
          .waitFor();
        await classes.click();
        await page.getByRole("button", { name: "Tìm và lọc lớp" }).waitFor();
        assert.equal(await classes.getAttribute("aria-current"), "page");
        assert.equal((await bar.boundingBox()).width, 64);
        await page.setViewportSize({ width: 1024, height: 320 });
        await nav.getByRole("button").last().scrollIntoViewIfNeeded();
        assert((await nav.getByRole("button").last().boundingBox()).y < 320);
        await checkFooter();
        await btn("Mở menu").click();
        await classes.locator("span").waitFor();
        await page.unroute(configUrl);
        await page.setViewportSize({ width: 375, height: 812 });
        await btn("Mở menu").click();
        await nav.getByRole("button", { name: "Năm học", exact: true }).click();
        const first = page.locator("#firstMonday");
        await first.fill("2026-09-11");
        const management = page.getByRole("tab", { name: "Quản lý" });
        await management.click();
        await btn("Tiếp tục chỉnh sửa").click();
        assert.equal(await first.inputValue(), "2026-09-11");
        await management.click();
        await btn("Bỏ thay đổi").click();
        await page
          .getByRole("tab", { name: "Quản lý", selected: true })
          .waitFor();
        await page.getByRole("tab", { name: "Thiết lập" }).click();
        await first.waitFor();
        assert.notEqual(await first.inputValue(), "2026-09-11");
        await page.setViewportSize({ width: 1440, height: 900 });
        assert.deepEqual(errors, []);
      },
      mobile: async () => {
        await visit("/home");
        const links = main.locator('[data-slot="home-links"]');
        await links.first().waitFor();
        await page.waitForTimeout(400);
        assert((await links.count()) >= 6);
        const ask = btn("Hỏi trợ lý");
        const primary = await page
          .locator('nav [aria-current="page"]')
          .evaluate((el) => getComputedStyle(el).backgroundColor);
        await ask.hover();
        await page.waitForTimeout(250);
        assert(
          await ask.evaluate((el, color) => {
            const style = getComputedStyle(el);
            return (
              style.backgroundColor === color &&
              style.color === getComputedStyle(el.querySelector("svg")).color &&
              style.color !== color
            );
          }, primary),
        );
        await page.mouse.move(0, 0);
        for (const width of [320, 375, 640, 767]) {
          const height = width > 600 ? 390 : 812;
          await page.setViewportSize({ width, height });
          const actions = main.locator('[data-slot="home-actions"] button');
          assert.equal(await actions.count(), 4);
          assert.deepEqual(
            await actions.evaluateAll((items) =>
              Array.from(new Set(items.map((b) => b.offsetHeight))),
            ),
            [44],
          );
          for (const [name, shot] of [
            ["Mở menu", "menu"],
            ["Hướng dẫn trang này", "help-panel"],
            ["Mở trợ lý giáo viên", "chat"],
          ]) {
            await btn(name).click({ timeout: 4000 });
            const dialog = page.getByRole("dialog");
            await dialog.waitFor();
            await page.waitForTimeout(330);
            assert.deepEqual(await dialog.boundingBox(), {
              x: 0,
              y: 0,
              width,
              height,
            });
            assert(
              await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth),
            );
            if (shot === "help-panel") {
              assert.equal(
                await dialog
                  .locator(".overflow-y-auto")
                  .first()
                  .evaluate((el) => el.scrollTop),
                0,
              );
            }
            if (width === 375 || width === 767)
              await page.screenshot({
                path: join(out, shot + "-" + width + ".png"),
              });
            await dialog
              .getByRole("button", {
                name: shot === "menu" ? "Đóng menu" : "Đóng",
                exact: true,
              })
              .click({ timeout: 4000 });
            await dialog.waitFor({ state: "hidden" });
          }
        }
        await page.setViewportSize({ width: 1366, height: 850 });
        const allClasses = btn("Xem tất cả lớp");
        await allClasses.evaluate((el) =>
          el.scrollIntoView({ block: "center" }),
        );
        await page.screenshot({ path: join(out, "home-links.png") });
        await allClasses.click();
        await page.waitForURL((url) => url.pathname === "/classes", {
          timeout: 4000,
        });
        assert.deepEqual(errors, []);
        console.log("Mobile overlays and home links OK");
      },
      appearance: async () => {
        if (!process.env.UI_THEME) {
          await visit("/home");
          await main.locator(".home-welcome").waitFor();
          assert.equal(
            await page.locator("html").getAttribute("data-theme"),
            "gold",
          );
          for (const saved of [
            "amber",
            "amber-dark",
            "dark",
            "system",
            "light",
          ]) {
            await page.evaluate(
              (v) => localStorage.setItem("teaching.theme", v),
              saved,
            );
            await page.reload();
            await main.locator(".home-welcome").waitFor();
            assert.equal(
              await page.locator("html").getAttribute("data-theme-preference"),
              saved.startsWith("amber") ? "gold" : saved,
            );
          }
          await page.evaluate(() => localStorage.removeItem("teaching.theme"));
        }
        await visit("/classes");
        const filter = page.getByRole("button", { name: "Tìm và lọc lớp" });
        await filter.waitFor();
        await filter.hover();
        assert.equal(
          await filter.evaluate((el) => getComputedStyle(el).backgroundColor),
          "rgba(0, 0, 0, 0)",
        );
        const nav = page.getByRole("navigation", { name: "Điều hướng chính" });
        const rows = await nav
          .getByRole("button")
          .evaluateAll((els) => els.map((el) => el.getBoundingClientRect()));
        assert(
          rows.length > 5 &&
            rows.every(
              (r, i) =>
                r.height === 44 && (!i || r.top - rows[i - 1].bottom >= 4),
            ),
        );
        for (const [theme, label] of [
          ["gold", "Vàng năng động"],
          ["light", "Sáng"],
          ["dark", "Tối"],
          ["system", "Theo hệ thống"],
        ]) {
          await page.getByRole("combobox", { name: "Giao diện" }).click();
          assert.equal(
            await page
              .getByRole("option", {
                name: /Amber|Xanh ngọc tươi|Tím sáng tạo/,
              })
              .count(),
            0,
          );
          await page.getByRole("option", { name: label, exact: true }).click();
          await page.waitForTimeout(350);
          const color = await main
            .locator("[role=tab][aria-selected=true]")
            .evaluate((el) => getComputedStyle(el).backgroundColor);
          assert.equal(
            await nav
              .locator("[aria-current=page]")
              .evaluate((el) => getComputedStyle(el).backgroundColor),
            color,
            theme,
          );
          assert.equal(
            await page.locator("html").getAttribute("data-theme-preference"),
            theme,
          );
          if (theme === "gold" || theme === "dark")
            await audit("palette-" + theme);
        }
        await page.evaluate(() => localStorage.removeItem("teaching.theme"));
      },
      grades: async () => {
        const configUrl = origin + "/api/years/2026/";
        await page.route(configUrl, async (route) => {
          const response = await route.fetch();
          const data = await response.json();
          data.targets = { "1B": 2, "4B": 2, "5B": 2 };
          await route.fulfill({ response, json: data });
        });
        await visit("/files");
        const grades = page.getByRole("tablist", { name: "Khối lớp" });
        await grades.getByRole("tab", { name: "Khối 5" }).waitFor();
        assert.equal(await grades.getByRole("tab").count(), 3);
        await audit("grades");
        await grades.getByRole("tab", { name: "Khối 4" }).click();
        await audit("grade-four");
        await page.unroute(configUrl);
      },
      exam: async () => {
        await open("/assessments/import");
        await open("/assessments");
        await checkClose("Đóng đề");
        await open("/assessments/1");
        await btn("Báo cáo").click();
        const report = main.getByRole("region", {
          name: "Báo cáo bài kiểm tra",
        });
        await report.waitFor();
        assert(
          await report.evaluate(
            (el) => el.getBoundingClientRect().top < window.innerHeight,
          ),
        );
        await audit("report");
        const ready = page.waitForEvent("download");
        await report.getByRole("button", { name: "Tải CSV" }).click();
        assert.match((await ready).suggestedFilename(), /results\.csv$/);
        await btn("Ẩn báo cáo").click();
        await report.waitFor({ state: "hidden" });
        await btn("Quản lý thi").click();
        await page.getByRole("tab", { name: /Đang thi/ }).click();
        await audit("manage");
        await page.getByRole("tab", { name: /Bảng điểm/ }).click();
        await audit("scores");
        await visit("/assessments");
        await btn("Soạn đề thủ công").click();
        await audit("new-exam");
      },
      practice: async () => {
        await open("/practice/import");
        await open("/practice");
        await checkClose("Đóng đề");
        await open("/practice/1");
        await open("/practice/1/stats");
        await open("/practice/new", "create-practice");
        await page.locator("#practice-title").fill("Đề mới");
        await btn("Thông tin bộ đề").click();
        await btn("Thông tin bộ đề").click();
        assert.equal(
          await page.locator("#practice-title").inputValue(),
          "Đề mới",
        );
        await btn("Tạo đề và chuyển sang soạn câu hỏi").click();
        await page.getByLabel("Nội dung câu 1").waitFor();
        await audit("practice-editor");
      },
      notebook: async () => {
        await visit("/students");
        await btn("Gọi học sinh").click();
        await page.getByRole("button", { name: /Điểm danh nhanh/ }).click();
        await btn("Vắng").click();
        await page.getByText("Cả lớp đang vắng").waitFor();
        assert(await btn("Gọi ngẫu nhiên").isDisabled());
        await btn("Có mặt").click();
        await page.getByText("Mỗi em một lượt trong vòng").waitFor();
        await audit("attendance");
        await page.getByRole("button", { name: /Điểm danh nhanh/ }).click();
        await btn("Trình chiếu tên").click();
        const screen = page.getByRole("dialog");
        await screen.getByRole("button", { name: "Gọi ngẫu nhiên" }).click();
        await screen.getByText("An", { exact: true }).waitFor();
        assert.doesNotMatch(
          await screen.innerText(),
          /điểm|Ghi chú|Thuộc bài/i,
        );
        for (const width of [320, 768, 1366]) {
          await page.setViewportSize({ width, height: 740 });
          assert.deepEqual(await screen.boundingBox(), {
            x: 0,
            y: 0,
            width,
            height: 740,
          });
          await page.screenshot({
            path: join(out, "projection-" + width + ".png"),
            animations: "disabled",
          });
        }
        await btn("Quay lại sổ").click();
        const note = page.getByLabel("Ghi chú riêng (tùy chọn)");
        await note.waitFor();
        await page.reload();
        await note.waitFor();
        await audit("oral-draw");
        await page.setViewportSize({ width: 375, height: 780 });
        await note.fill("Luyện phát âm");
        await page.getByLabel("Điểm /10 (tùy chọn)").fill("8,5");
        await btn("Thuộc bài").click();
        await btn("Gọi vòng tiếp theo").waitFor();
        const row = page.getByRole("button", { name: /An · 01/ });
        await row.click();
        await page.getByText(/Thuộc bài · 8.5/).waitFor();
        await btn("Sửa").click();
        await row.click();
        await page
          .getByRole("button", { name: "Gọi vòng tiếp theo" })
          .waitFor();
        assert(await btn("Gọi vòng tiếp theo").isEnabled());
        await row.click();
        await btn("Sửa").click();
        await page.getByLabel("Điểm /10 (tùy chọn)").fill("4,5");
        await btn("Chưa thuộc").click();
        await page.getByText(/Chưa thuộc · 4.5/).waitFor();
        await audit("oral-history");
        await visit("/practice/1");
        await btn("Bật điểm cộng").click();
        await btn("Tắt điểm cộng").waitFor();
        await page.getByRole("link", { name: "Mở sổ theo dõi" }).click();
        await btn("Gọi vòng tiếp theo").waitFor();
        await page.goto(origin + "/");
        await page.goto(
          origin +
            "/#join=sample-only&token=" +
            token +
            "&section=practice&practice=1",
        );
        await page.setViewportSize({ width: 375, height: 780 });
        await page.getByRole("radio", { name: "Blue" }).click();
        await btn("Kiểm tra đáp án").click();
        await btn("Nộp lượt luyện tập").click();
        await page.getByText(/Điểm cộng theo lượt tốt nhất · \+2/).waitFor();
        assert(!(await main.innerText()).includes("Luyện phát âm"));
        await audit("student-points");
        await btn("Làm lại").click();
        await page.getByRole("radio", { name: "Desk" }).click();
        await btn("Kiểm tra đáp án").click();
        await btn("Nộp lượt luyện tập").click();
        await page.getByText("Kết quả gần nhất: 0/1").waitFor();
        await page.getByText(/Điểm cộng theo lượt tốt nhất · \+2/).waitFor();
        await page.setViewportSize({ width: 375, height: 780 });
        await visit("/practice/1/stats");
        const results = page.getByRole("region", { name: "Kết quả và tiến bộ" });
        await results.getByRole("listitem").getByText("+2", { exact: true }).waitFor();
        await results.getByRole("button", { name: /^Cần hỗ trợ/ }).click();
        await results.getByRole("listitem").getByText("An").waitFor();
        await results.getByRole("button", { name: /^Chưa nộp/ }).click();
        await results.getByText("Không có học sinh trong nhóm này.").waitFor();
        const sheet = page.waitForEvent("download");
        await btn("Xuất Excel cả lớp").click();
        assert.equal((await sheet).suggestedFilename(), "thong-ke-on-tap.xlsx");
        await results.getByRole("button", { name: /^Tất cả/ }).click();
        await page.setViewportSize({ width: 1366, height: 850 });
        await results.getByRole("cell", { name: "+2", exact: true }).waitFor();
        await visit("/students");
        await page.getByRole("tab", { name: "Sổ theo dõi" }).click();
        await page.getByRole("button", { name: /An · 01.*\+2 điểm/ }).click();
        await page.getByText("Luyện phát âm").waitFor();
        await audit("notebook");
        await btn("Trình chiếu tên").click();
        await screen.getByText("Ai sẽ trả bài?").waitFor();
        assert.doesNotMatch(
          await screen.innerText(),
          /Luyện phát âm|Chưa thuộc|điểm/,
        );
        await btn("Quay lại sổ").click();
        const download = page.waitForEvent("download");
        await page.getByRole("link", { name: "Xuất Excel" }).click();
        assert.equal((await download).suggestedFilename(), "so-theo-doi.xlsx");
        await btn("Hướng dẫn trang này").click();
        await page
          .getByRole("heading", { name: "Trả bài miệng và điểm cộng" })
          .waitFor();
        await page.keyboard.press("Escape");
        await visit("/help/notebook");
        await page.getByRole("link", { name: "Mở sổ theo dõi" }).click();
        await btn("Gọi vòng tiếp theo").waitFor();
        await page.getByRole("tab", { name: "Thời khóa biểu" }).click();
        await page.setViewportSize({ width: 1366, height: 900 });
        await main
          .locator('button[aria-haspopup="dialog"][title^="1B"]')
          .first()
          .click();
        const link = page.getByRole("link", { name: "Gọi trả bài" });
        const target = new URL(await link.getAttribute("href"), origin);
        assert.equal(target.searchParams.get("class"), "1B");
        const day = target.searchParams.get("oralDate");
        assert.match(day, /^202[67]-\d\d-\d\d$/);
        const loaded = page.waitForResponse((r) =>
          r.url().includes("/notebook/?class=1B&date=" + day),
        );
        await link.click();
        assert.equal((await loaded).status(), 200);
        await page.getByRole("region", { name: "Trả bài miệng" }).waitFor();
        assert.deepEqual(errors, []);
        await visit("/practice/1");
        await btn("Chỉnh thang điểm").click();
        await page.getByRole("combobox", { name: "Thang điểm cộng" }).click();
        await page.getByRole("option", { name: "Tùy chỉnh" }).click();
        await page.getByLabel("Từ điểm mức 2").fill("5");
        await page.getByText(/cả hai giá trị lớn hơn/).waitFor();
        assert(await btn("Xem thay đổi").isDisabled());
        await page.getByLabel("Từ điểm mức 2").fill("9");
        await page.getByLabel("Điểm cộng mức 1").fill("0,5");
        await page.getByLabel("Điểm cộng mức 2").fill("1.25");
        await btn("Thêm mức điểm").click();
        await btn("Xóa mức 3").click();
        await audit("bonus-editor");
        await btn("Lưu làm mẫu").click();
        await page.getByLabel("Tên mẫu").fill("Luyện tập thêm");
        await btn("Lưu mẫu").click();
        await page.getByText(/Đã lưu mẫu để dùng/).waitFor();
        await btn("Xem thay đổi").click();
        await page.getByText(/1 giảm/).waitFor();
        await audit("bonus-preview");
        await btn("Hủy").click();
        await btn("Xem thay đổi").click();
        await btn("Áp dụng và tính lại").click();
        await page.getByText(/Đã lưu thang điểm cho lớp/).waitFor();
        await visit("/practice/1");
        await btn("Chỉnh thang điểm").click();
        await page.getByRole("combobox", { name: "Thang điểm cộng" }).click();
        await page.getByRole("option", { name: /Luyện tập thêm/ }).click();
        await btn("Xóa mẫu đã lưu").click();
        await btn("Xóa mẫu").click();
        await page.getByText(/Đã xóa mẫu/).waitFor();
        await btn("Hủy").click();
        await btn("Tắt điểm cộng").click();
        await page.getByText(/1 giảm/).waitFor();
        await btn("Hủy").click();
        await visit("/practice/1/stats");
        await page.getByRole("cell", { name: "+1,25", exact: true }).waitFor();
        await page.goto(origin + "/#join=sample-only&token=" + token + "&section=practice&practice=1");
        await page.setViewportSize({width:375,height:780});
        await page.getByText(/Điểm cộng theo lượt tốt nhất · \+1,25/).waitFor();
        await btn("Làm lại").click();
        await page.getByText(/Từ 9 → \+1,25/).waitFor();
        await audit("student-bonus");
      },
      bank: async () => {
        await visit("/practice/new");
        await page.locator("#practice-title").fill("Ôn tại nhà");
        await btn("Tạo đề và chuyển sang soạn câu hỏi").click();
        await btn("Ngân hàng câu hỏi").click();
        await page
          .getByLabel("Tìm trong ngân hàng câu hỏi")
          .fill("Choose a colour");
        await btn("Dùng câu hỏi").click();
        await page.getByText("Đã thêm câu hỏi từ Practice English.").waitFor();
        await page.getByRole("checkbox", { name: /Cộng điểm ôn tập/ }).check();
        await page.getByRole("combobox", { name: "Thang điểm cộng" }).click();
        await page.getByRole("option", { name: "Tùy chỉnh" }).click();
        await btn("Xóa mức 2").click();
        await page.getByLabel("Từ điểm mức 1").fill("");
        const toggleBonus = page.getByRole("checkbox", { name: /Cộng điểm ôn tập/ });
        await toggleBonus.uncheck();
        await toggleBonus.check();
        await page.getByLabel("Từ điểm mức 1").fill("0");
        await page.getByLabel("Điểm cộng mức 1").fill("0,5");
        const cls = page.getByRole("checkbox", { name: "Lớp 1B", exact: true });
        if (!(await cls.isChecked())) await cls.check();
        await page.getByRole("checkbox", { name: /Tôi đã kiểm tra/ }).check();
        await audit("question-bank");
        const section = page.getByRole("region", { name: "Soạn câu hỏi" });
        await section
          .getByRole("button", { name: "Ngân hàng câu hỏi" })
          .scrollIntoViewIfNeeded();
        const bank = section
          .getByRole("button", { name: "Ngân hàng câu hỏi" })
          .locator("..");
        await bank.screenshot({ path: join(out, "guide-bank.png") });
        await page
          .getByRole("region", { name: "Giao bài cho học sinh" })
          .screenshot({
            path: join(out, "guide-bonus.png"),
            style: '[aria-label="Mở trợ lý giáo viên"] { display: none !important }',
          });
        const result = page.waitForResponse(
          (r) =>
            r.url().endsWith("/practice/") && r.request().method() === "POST",
          { timeout: 6000 },
        );
        await btn("Công bố bộ đề").click();
        const created = (await (await result).json()).sets.find(
          (s) => s.title === "Ôn tại nhà",
        );
        assert(created.bonusEnabled);
        assert.deepEqual(created.bonusRules, [[0, 0.5]]);
        await visit("/practice/" + created.id);
        await btn("Tắt điểm cộng").waitFor();
        await visit("/assessments/new");
        await page.locator("#assessment-title").fill("Kiểm tra nhanh");
        await btn("Tạo đề thi và chuyển sang soạn câu hỏi").click();
        await btn("Ngân hàng câu hỏi").click();
        await page
          .getByLabel("Tìm trong ngân hàng câu hỏi")
          .fill("Choose a colour");
        await btn("Dùng câu hỏi").click();
        await page.getByText(/Đã thêm câu hỏi từ/).waitFor();
        await audit("exam-bank");
      },
      classes: async () => {
        await open("/classes");
        await page.getByRole("tab", { name: /Đã lưu trữ/ }).click();
        await audit("archived");
        await open("/students");
        await btn("Thêm học sinh").click();
        await page.getByRole("dialog").waitFor();
        await page.keyboard.press("Escape");
        await page.getByRole("tab", { name: "Bài tập" }).click();
        await audit("assign");
        await page.getByRole("tab", { name: "Thời khóa biểu" }).click();
        await audit("class-week");
        assert.match(await page.title(), /Thời khóa biểu lớp 1B/);
        await open("/results");
      },
      sharing: async () => {
        await visit("/students");
        await btn("Chia sẻ lớp").click();
        assert(
          !(
            await page.getByLabel("Liên kết lớp trong mã QR").inputValue()
          ).includes("token"),
        );
        await page.keyboard.press("Escape");
        await btn("Liên kết làm bài của An (01)").click();
        const privateLink = await page
          .getByRole("textbox", { name: "Liên kết riêng", exact: true })
          .inputValue();
        assert.equal(
          new URLSearchParams(new URL(privateLink).hash.slice(1)).get("token"),
          token,
        );
        await page.keyboard.press("Escape");
        await page.getByRole("tab", { name: "Bài tập" }).click();
        await btn("Lấy liên kết riêng cho học sinh").click();
        await btn("Sao chép liên kết riêng cho An 01").click();
        assert.equal(await page.evaluate(() => window.copied), privateLink);
        await page.setViewportSize({ width: 1280, height: 850 });
        for (const kind of ["practice", "assessments"]) {
          await visit(kind === "practice" ? "/practice/1" : "/assessments/1");
          await btn("Chia sẻ").click();
          const dialog = page.getByRole("dialog");
          const pub = await dialog.getByRole("textbox").inputValue();
          assert(!pub.includes("token"));
          await btn("Mã QR").click();
          await dialog.locator("canvas").waitFor();
          await btn("Mã QR").click();
          await dialog
            .getByRole("button", { name: /Lấy liên kết riêng/ })
            .click();
          await page.getByLabel("Tìm học sinh").fill("An");
          await btn("Sao chép liên kết riêng cho An (01)").waitFor();
          for (const width of [1280, 375]) {
            await page.setViewportSize({ width, height: 850 });
            await dialog.screenshot({ animations: "disabled" });
            const first = await dialog
              .getByRole("button", { name: "Sao chép liên kết", exact: true })
              .boundingBox();
            const second = await dialog
              .getByRole("button", {
                name: "Chia sẻ qua ứng dụng",
                exact: true,
              })
              .boundingBox();
            assert(
              first.width === second.width &&
                first.x === second.x &&
                first.y + first.height < second.y,
            );

            assert(
              await dialog.evaluate((x) => x.scrollWidth <= x.clientWidth + 1),
            );
          }
          await btn("Sao chép liên kết riêng cho An (01)").click();
          await page.waitForFunction(() => !!window.copied);
          const url = await page.evaluate(() => window.copied);
          assert(url.startsWith(privateLink + "&section=" + kind));
          await page.keyboard.press("Escape");
        }
      },
      extras: async () => {
        await open("/home");
        await page.setViewportSize({ width: 320, height: 720 });
        await btn("Mở trợ lý giáo viên").click();
        await page.getByRole("dialog").waitFor();
        await audit("quick-chat");
        await page.keyboard.press("Escape");
        await open("/assistant");
        await btn("Lịch và nhắc việc").click();
        await audit("assistant-schedule");
        await open("/assistant", "assistant-clean");
        await btn("Tạo báo giảng").click();
        await audit("assistant-report");
        await open("/week", "week-overview");
        await btn("Tổng quan năm học").click();
        await audit("annual");
        await page.keyboard.press("Escape");
        await btn("Tài khoản giáo viên").click();
        await btn("Thông tin tài khoản").click();
        await audit("profile");
        await page.keyboard.press("Escape");
        await visit("/timetable");
        await btn("Thêm hoạt động").click();
        await audit("activity");
        await page.keyboard.press("Escape");
        await visit("/assistant");
        await btn("Thông báo lớp").click();
        await audit("assistant-notice");
      },
      utils: async () => {
        await open("/utilities");
        await open("/files");
        for (const [label, name] of [
          ["Giáo án", "unit"],
          ["Mẫu Word", "template"],
          ["Phân phối", "ppct"],
        ]) {
          await page
            .getByRole("navigation", { name: "Loại tài liệu" })
            .getByRole("button", { name: new RegExp(label) })
            .click();
          await audit(name);
        }
        for (const name of ["timetable", "week", "export", "settings", "goals"])
          await open("/" + name);
      },
      room: async () => {
        await open("/homeroom");
        await btn("Bật lớp").click();
        await page.getByRole("tab", { name: "Tổng quan" }).waitFor();
        await audit("overview");
        for (const [name, key] of [
          ["Học sinh", "room-students"],
          ["Nề nếp", "attendance"],
          ["Thu chi", "expenses"],
        ]) {
          await page.getByRole("tab", { name }).click();
          await audit(key);
        }
      },
      help: async () => {
        await open("/assistant");
        await open("/help");
        const search = page.getByPlaceholder(/Tìm đề thi/);
        await search.fill("xyz123456");
        await audit("help-empty");
        await search.fill("Excel");
        await page
          .getByRole("navigation", { name: "Danh mục hướng dẫn" })
          .locator("button[aria-current],button:not([aria-expanded])")
          .first()
          .click();
        await audit("help-article");
      },
      learn: async () => {
        const link = origin + "/#join=sample-only";
        const personal = link + "&token=" + token;
        const go = async (url) => {
          await page.goto(origin + "/");
          await page.goto(url);
          await page.locator("main h1").first().waitFor();
          await page.waitForTimeout(350);
        };
        await go(origin + "/#exam=" + shareId);
        await btn("Vào đề thi").waitFor();
        await audit("student-entry");
        await btn("Vào đề thi").click();
        await page.getByText("Chưa thể vào bài").waitFor();
        await audit("student-link-error");
        await go(link);
        await page
          .getByText("Liên kết chung của lớp", { exact: true })
          .waitFor();
        await audit("student-class");
        assert.equal(await page.getByText("An", { exact: true }).count(), 0);
        await go(personal);
        await main.locator("header").getByText("An", { exact: true }).waitFor();
        await audit("student");
        await go(personal + "&section=practice&practice=1");
        await main.locator("header").getByText("An", { exact: true }).waitFor();
        await audit("student-practice");
        await page.setViewportSize({ width: 375, height: 780 });
        await page.getByRole("radio", { name: "Desk" }).click();
        await btn("Kiểm tra đáp án").click();
        await btn("Nộp lượt luyện tập").click();
        await audit("student-practice-done");
        const examUrl = personal + "&section=assessments&focus=1";
        await go(examUrl);
        await audit("student-start");
        await page.setViewportSize({ width: 320, height: 740 });
        await btn("Bắt đầu làm bài").click();
        await page.getByRole("radio", { name: "Desk" }).click();
        await main.locator("header").getByText("An", { exact: true }).waitFor();
        await audit("student-answer");
        assert((await btn("Câu tiếp theo").boundingBox()).height >= 44);
        await page.setViewportSize({ width: 768, height: 900 });
        await btn("Câu tiếp theo").click();
        await page.getByRole("checkbox", { name: "Apple" }).click();
        await page.getByRole("checkbox", { name: "Orange" }).click();
        await btn("Nộp bài kiểm tra").click();
        await audit("student-confirm");
        await page.setViewportSize({ width: 375, height: 780 });
        await btn("Xác nhận nộp").click();
        await btn("Xem lại bài làm").click();
        await audit("student-submitted");
        assert.equal(
          await page.getByText("Đáp án đúng", { exact: true }).count(),
          0,
        );
        await visit("/assessments/1");
        const early = page.getByRole("checkbox", {
          name: "Hiện đáp án ngay khi chấm xong",
        });
        await early.click();
        const save = page.waitForResponse(
          (r) =>
            r.request().method() === "POST" &&
            r.url().includes("assessments/?class="),
        );
        await btn("Lưu cài đặt công bố kết quả").click();
        assert((await save).ok());
        await go(examUrl);
        await page.getByText("Đáp án đúng", { exact: true }).first().waitFor();
        assert.equal(
          await page.getByText("Đáp án đúng", { exact: true }).count(),
          3,
        );
        await audit("student-released");
      },
      res: async () => {
        await open("/results", "results-graded");
      },
      filters: async () => {
        await visit("/results");
        const input = page.getByLabel("Tên hoặc mã học sinh");
        const excel = btn("Tải Excel toàn bộ kết quả đã lọc");
        await excel.waitFor();
        assert.equal(await btn("Áp dụng bộ lọc").count(), 0);
        assert.equal(await btn("Xóa bộ lọc").count(), 0);
        assert.equal(await page.getByText(/dòng\/trang/).count(), 0);
        await input.fill("Không khớp");
        await btn("Xóa bộ lọc").click();
        await excel.waitFor();
        assert.equal(await input.inputValue(), "");
        await page.locator("#filter-from").fill("2026-01-01");
        await page.locator("#filter-to").fill("2025-01-01");
        await page
          .getByText("Ngày kết thúc phải từ ngày bắt đầu trở đi.")
          .waitFor();
        await page.locator("#filter-to").fill("");
        await excel.waitFor();
        await page.getByRole("combobox", { name: "Bài kiểm tra" }).click();
        await page.getByRole("option", { name: /Basic communication/ }).click();
        await input.fill("An");
        await page.waitForTimeout(450);
        const response = page.waitForResponse(
          (r) =>
            r.url().includes("/results/?") &&
            r.request().postData()?.includes("xlsx"),
        );
        await excel.click();
        const req = (await response).request();
        assert(!req.url().includes("An"));
        for (const field of ['name="exam"', "2026-01-01", "An"])
          assert(req.postData().includes(field));
        assert.deepEqual(errors, []);
        const resultsUrl = "**/results/?*";
        await page.route(resultsUrl, async (route) => {
          const response = await route.fetch();
          const data = await response.json();
          assert(data.rows.length);
          data.rows = Array.from({ length: 25 }, (_, i) => ({
            ...data.rows[0],
            id: i + 1,
            attempt: i + 1,
          }));
          data.totalSubmissions = data.rows.length;
          await route.fulfill({ response, json: data });
        });
        await visit("/results");
        const rows = main.locator("table").last().locator("tbody tr");
        await rows.nth(24).waitFor();
        assert.equal(await rows.count(), 25);
        assert.equal(await btn("Trang sau").count(), 0);
        await page.unroute(resultsUrl);
        console.log("Automatic result filters, filtered export and 25 rows OK");
      },
      archive: async () => {
        await visit("/classes");
        await page.getByLabel("Tìm lớp học").fill("9Z");
        await audit("class-no-match");
        await page.getByLabel("Tìm lớp học").fill("");
        const dialog = page.getByRole("dialog");
        await btn("Tạo lớp mới").click();
        await page.locator("#class-name").fill("2B");
        await audit("create-class");
        await btn("Lưu lớp học").click();
        await dialog.waitFor({ state: "hidden" });
        await btn("Sửa lớp 2B").click();
        await page.locator("#class-name").fill("2C");
        await btn("Lưu lớp học").click();
        await dialog.waitFor({ state: "hidden" });
        await btn("Lưu trữ lớp 2C").click();
        await audit("confirm-archive");
        await btn("Xác nhận lưu trữ").click();
        await dialog.waitFor({ state: "hidden" });
        await page.getByRole("tab", { name: /Đã lưu trữ/ }).click();
        await audit("archived-list");
        await btn("Xem chi tiết").click();
        await page.getByText("Bản lưu chưa có học sinh").waitFor();
        await audit("archived-preview");
        await btn("Khôi phục lớp").click();
        await dialog.waitFor({ state: "hidden" });
        await visit("/classes");
        await btn("Sửa lớp 2C").waitFor();
        await page.goto(origin + "/students?year=2026&class=2C");
        await page.getByText("Chưa có học sinh.", { exact: true }).waitFor();
        await audit("empty-roster");
        assert.equal(await page.getByLabel("Tìm học sinh").count(), 0);
      },
      rosterExcel: async () => {
        await visit("/students");
        await btn("Nhập từ Excel").click();
        const [download] = await Promise.all([
          page.waitForEvent("download"),
          page.getByRole("link", { name: "Tải mẫu Excel" }).click(),
        ]);
        await download.saveAs(join(folder, "template.xlsx"));
        backend.stdin.write(JSON.stringify({ rosterTemplate: true }) + "\n");
        assert(JSON.parse((await responses.next()).value).ok);
        const upload = (file) =>
          page
            .locator('input[type="file"]')
            .first()
            .setInputFiles(join(folder, file));
        const enable = () =>
          page.getByRole("checkbox", { name: /Nhập thêm giới tính/ }).click();
        const confirm = async () => {
          await page.getByRole("checkbox", { name: /Tôi có quyền/ }).click();
          await btn("Xác nhận nhập").click();
          await btn("Nhập từ Excel").waitFor();
        };
        await upload("filled.xlsx");
        await btn("Xem trước").click();
        await page
          .getByText("Chưa nhập giới tính và ngày sinh", { exact: true })
          .waitFor();
        await btn("Hủy xem trước").click();
        await enable();
        await audit("student-excel-form");
        await btn("Xem trước").click();
        await page.getByText("21/10/2017").waitFor();
        assert.equal(await page.getByText("Nguyễn Văn A").count(), 0);
        await confirm();
        await btn("Sửa Bình mẫu").waitFor();
        await btn("Nhập từ Excel").click();
        await upload("marker.xlsx");
        await enable();
        await btn("Xem trước").click();
        const row = page.getByRole("row").filter({ hasText: "Chi mẫu" });
        await row.getByText("Chưa cập nhật").waitFor();
        await page
          .getByRole("checkbox", { name: /Ô trống trong cột Nữ/ })
          .click();
        await row.getByText("Nam", { exact: true }).waitFor();
        await audit("student-excel-preview");
        await confirm();
        await btn("Sửa Chi mẫu").waitFor();
        await page.reload();
        await btn("Sửa Chi mẫu").waitFor();
        for (const [name, gender, date] of [
          ["Bình mẫu", "Nam", "21/10/2017"],
          ["An mẫu", "Nữ", "12/03/2017"],
          ["Chi mẫu", "Nam", "02/04/2017"],
        ]) {
          const entry = page
            .locator("li[id^=student-]")
            .filter({ hasText: name });
          assert.deepEqual(await entry.locator("dd").allTextContents(), [
            gender,
            date,
          ]);
        }
        assert.deepEqual(errors, []);
      },
      rosterDetails: async () => {
        await visit("/students");
        const link = page.getByRole("link", { name: "Tải danh sách Excel" });
        const style = (el) =>
          el.evaluate((node) => {
            const s = getComputedStyle(node);
            return [s.borderColor, s.backgroundColor, s.height, s.borderRadius];
          });
        assert.deepEqual(await style(link), await style(btn("Thêm học sinh")));
        await btn("Thêm học sinh").click();
        await page.locator("#student-name").fill("Học sinh mẫu");
        await page.locator("#student-code").fill("HS90");
        await page.locator("#student-gender").click();
        await page.getByRole("option", { name: "Nữ", exact: true }).click();
        await page.locator("#student-birth").fill("31/02/2017");
        await btn("Xem trước").click();
        await page.getByText(/Ngày sinh không hợp lệ/).waitFor();
        await btn("Hủy xem trước").click();
        await page.locator("#student-birth").fill("04/03/2017");
        await audit("student-details");
        await btn("Xem trước").click();
        await page.getByRole("checkbox", { name: /Tôi có quyền/ }).click();
        await btn("Xác nhận nhập").click();
        await btn("Sửa Học sinh mẫu").waitFor();
        await page.reload();
        const row = page
          .locator("li[id^=student-]")
          .filter({ hasText: "HS90" });
        await row.getByText("04/03/2017").waitFor();
        assert.deepEqual(await row.locator("dt, dd").allTextContents(), [
          "Giới tính",
          "Nữ",
          "Ngày sinh",
          "04/03/2017",
        ]);
        assert(
          (await page
            .locator("li[id^=student-] dd")
            .getByText("Chưa cập nhật")
            .count()) ||
            (await page
              .locator("li[id^=student-] dd")
              .filter({ hasText: "Chưa cập nhật" })
              .count()),
        );
        await row.scrollIntoViewIfNeeded();
        await audit("student-details-saved");
        await btn("Sửa Học sinh mẫu").click();
        assert.equal(
          await page.locator("#student-birth").inputValue(),
          "04/03/2017",
        );
        await page.keyboard.press("Escape");
      },
      missingUnits: async () => {
        backend.stdin.write(JSON.stringify({ missingUnits: true }) + "\n");
        assert(JSON.parse((await responses.next()).value).ok);
        await visit("/files");
        const category = (name) =>
          page
            .getByRole("navigation", { name: "Loại tài liệu" })
            .getByRole("button", { name: new RegExp(name) })
            .click();
        const upload = async (name) => {
          await page
            .locator("input[type=file]:visible")
            .first()
            .setInputFiles(join(folder, name));
          await btn("Tải lên").click();
          await page.getByText("Đã lưu 1 tệp.", { exact: true }).waitFor();
        };
        await category("Giáo án");
        await page.getByText("Tuần 14 cần bổ sung Unit 8.").waitFor();
        const list = page.getByRole("list", { name: "Unit còn thiếu cả năm" });
        assert.deepEqual(await list.locator("li").allTextContents(), [
          "Unit 8 · Tuần 14, 15",
          "Unit 10 · Tuần 15",
        ]);
        const gradeTabs = page.getByRole("tablist", { name: "Khối lớp" });
        assert.equal(await gradeTabs.locator("svg").count(), 0);
        await audit("missing-units");
        await page.getByRole("combobox", { name: "Tuần học" }).click();
        await page
          .getByRole("option", { name: "Tuần 17", exact: true })
          .click();
        await page.getByText("Tuần 17 cần bổ sung Review 2.").waitFor();
        assert.equal(await gradeTabs.locator("svg").count(), 0);
        await audit("review-units");
        await upload("Unit 8.docx");
        assert.deepEqual(await list.locator("li").allTextContents(), [
          "Unit 10 · Tuần 15",
        ]);
        await upload("Unit 10.docx");
        await page.getByText("Đã đủ giáo án Unit theo PPCT cả năm.").waitFor();
        await page.getByRole("tab", { name: "Khối 2" }).click();
        await btn("Bổ sung PPCT").click();
        await upload("PPCT.docx");
        await btn("Xem 1 Unit còn thiếu trong năm").click();
        await list.getByText("Unit 1 · Tuần 1", { exact: true }).waitFor();
        await page
          .getByText("Khối 2 chưa xếp lịch dạy", { exact: true })
          .waitFor();
        await audit("unscheduled-units");
        await btn("Xếp lịch dạy").click();
        await page.waitForURL("**/timetable**");
        backend.stdin.write(JSON.stringify({ restoreUnits: true }) + "\n");
        assert(JSON.parse((await responses.next()).value).ok);
        assert.deepEqual(errors, []);
      },
      combinedWord: async () => {
        const send = async (data) => {
          backend.stdin.write(JSON.stringify(data) + "\n");
          return JSON.parse((await responses.next()).value);
        };
        assert((await send({ combined: true })).ok);
        await visit("/export");
        const merged = btn("Tải tất cả trong một file Word");
        const zip = btn("Tải các file riêng (ZIP)");
        await merged.waitFor();
        assert((await merged.isDisabled()) && (await zip.isDisabled()));
        await audit("export-before");
        for (const action of [
          "Xuất theo mẫu đã tải lên",
          "Xuất theo mẫu mặc định",
        ]) {
          await btn(action).click();
          await page.waitForFunction(
            () =>
              document.querySelectorAll('a[download][href*="/exports/"]')
                .length >= 2,
          );
          const [download] = await Promise.all([
            page.waitForEvent("download"),
            merged.click(),
          ]);
          assert(download.suggestedFilename().endsWith(".docx"));
          await download.saveAs(join(folder, "merged.docx"));
          assert.deepEqual(await send({ merged: "merged.docx" }), {
            sections: 1,
          });
        }
        const [archive] = await Promise.all([
          page.waitForEvent("download"),
          zip.click(),
        ]);
        assert(archive.suggestedFilename().endsWith(".zip"));
        await audit("combined-word");
        await page.getByRole("checkbox", { name: "Chọn khối 2" }).click();
        assert.equal(await merged.count(), 0);
      },
      admin: async () => {
        const login = async (name, path = "/admin") => {
          await page.context().clearCookies();
          await page.goto(origin + path);
          await page.getByLabel("Tên đăng nhập").fill(name);
          await page.locator("input[type=password]").fill("sample-only");
          await btn("Đăng nhập").click();
        };
        const staff = async (name) => {
          await login(name);
          await page
            .getByLabel("Mã xác thực hai bước", { exact: true })
            .waitFor();
          if (name === "operator" || name === "supervisor") {
            const qr = page.getByRole("img", {
              name: "Mã QR thiết lập xác thực hai bước",
            });
            await qr.waitFor();
            await page.reload();
            await qr.waitFor();
            assert(
              await qr.evaluate((canvas) => {
                const ctx = canvas.getContext("2d");
                const pixels = ctx.getImageData(
                  0,
                  0,
                  canvas.width,
                  canvas.height,
                ).data;
                return (
                  pixels.some((v, i) => i % 4 === 0 && v === 0) &&
                  pixels.some((v, i) => i % 4 === 0 && v === 255)
                );
              }),
            );
            await page.setViewportSize({ width: 375, height: 812 });
            await page.waitForTimeout(200);
            assert(
              await page.evaluate(
                () => document.documentElement.scrollWidth <= innerWidth,
              ),
            );
            await page.screenshot({
              path: join(out, "admin-enrollment.png"),
              mask: [qr],
              maskColor: "#e5e7eb",
              fullPage: true,
            });
            await page.getByText("Không quét được mã QR?").click();
            const secret = await page.locator("code").innerText();
            await page
              .getByLabel("Mã xác thực hai bước", { exact: true })
              .fill(otp(secret));
            await btn("Bật xác thực hai bước").click();
            await page.setViewportSize({ width: 1366, height: 850 });
            await btn("Mã mời").waitFor();
            await login(name);
            await page
              .getByLabel("Mã xác thực hai bước", { exact: true })
              .waitFor();
            assert.equal(await qr.count(), 0);
          }
          backend.stdin.write(JSON.stringify({ otp: name }) + "\n");
          await page
            .getByLabel("Mã xác thực hai bước")
            .fill(JSON.parse((await responses.next()).value).otp);
          await btn("Xác thực").click();
          await btn("Mã mời").waitFor();
        };
        await login("demo", "/students?year=2026&class=1B");
        await btn("Tài khoản giáo viên").click();
        await btn("Góp ý và hỗ trợ").click();
        await btn("Báo lỗi").click();
        await page.getByLabel("Nội dung phản hồi").fill("Hỗ trợ thử nghiệm");
        await btn("Gửi phản hồi").click();
        await page.getByText("Hỗ trợ thử nghiệm", { exact: true }).waitFor();
        await audit("inbox");
        await page.goto(origin + "/admin");
        await btn("Đăng nhập").waitFor();
        assert.equal(page.url(), adminOrigin + "/");
        assert.equal(
          await page.evaluate(
            async (base) => (await fetch(base + "/api/admin/")).status,
            adminOrigin,
          ),
          403,
        );
        await staff("operator");
        assert.equal(await btn("Thông báo").count(), 0);
        await btn("Tài khoản").click();
        await page.getByLabel("Tìm tài khoản").fill("demo");
        await btn("Xem tài khoản").first().click();
        await btn("Khóa tài khoản").waitFor();
        assert.equal(await btn("Xóa tài khoản và dữ liệu").count(), 0);
        await btn("Hỗ trợ").click();
        await page
          .getByLabel("Nội dung", { exact: true })
          .first()
          .fill("Đã ghi nhận");
        await btn("Gửi trả lời").first().click();
        await page.getByText("Đã cập nhật.").waitFor();
        await staff("supervisor");
        await page.goto(adminOrigin + "/accounts");
        await btn("Mã mời").waitFor();
        assert.equal(page.url(), adminOrigin + "/accounts");
        await btn("Tổng quan").click();
        assert.equal(await btn("Trang chủ").count(), 0);
        assert.equal(
          await page.getByText("ĐIỀU HƯỚNG", { exact: true }).count(),
          0,
        );
        await btn("Thông báo").waitFor();
        await audit("admin");
        await page.setViewportSize({ width: 375, height: 812 });
        await btn("Tài khoản quản trị").click();
        await btn("Thiết lập tài khoản").waitFor();
        await page.waitForTimeout(160);
        await page.screenshot({ path: join(out, "admin-menu-375.png") });
        await btn("Thiết lập tài khoản").click();
        await page.getByLabel("Tên hiển thị").fill("Quản trị An");
        await btn("Lưu thay đổi").click();
        await page.getByRole("dialog").waitFor({ state: "hidden" });
        await page.locator("header button[title='Quản trị An']").waitFor();
        await page.setViewportSize({ width: 1366, height: 850 });
        await btn("Mã mời").click();
        const uses = page.getByLabel("Số lượt tối đa");
        const unlimited = page.getByRole("checkbox", {
          name: "Không giới hạn lượt",
        });
        await uses.fill("2");
        for (const checked of [true, false]) {
          await unlimited.click();
          assert.equal(await uses.isDisabled(), checked);
          assert.equal(await uses.inputValue(), "2");
          const tops = await page
            .locator('input[name="code"],input[name="days"],input[name="uses"]')
            .evaluateAll((els) =>
              els.map((el) => el.getBoundingClientRect().top),
            );
          assert.equal(tops.length, 3);
          assert(Math.max(...tops) - Math.min(...tops) < 1);
          if (checked)
            await page.screenshot({ path: join(out, "admin-unlimited.png") });
          await page.setViewportSize({ width: 375, height: 812 });
          await page.waitForTimeout(250);
          const box = await uses.boundingBox();
          const tick = await unlimited.boundingBox();
          assert(
            tick.y >= box.y + box.height &&
              tick.x >= 0 &&
              tick.x + tick.width <= 375,
          );
          assert(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
          );
          await page.setViewportSize({ width: 1366, height: 850 });
        }
        await page.getByLabel("Tên mã").fill("Giáo viên khối 4");
        await page.getByLabel("Đợt mời", { exact: true }).fill("Học kỳ I 2027");
        await page
          .getByLabel("Nhóm trường", { exact: true })
          .fill("Tiểu học An Bình");
        await page.getByLabel("Mã mời tự đặt").fill("ngan");
        await btn("Tạo mã").click();
        await page.getByText(/Mã mời tự đặt cần ít nhất/).waitFor();
        await page.getByLabel("Mã mời tự đặt").fill("");
        await btn("Tạo mã").click();
        const invite = await page.locator("code").innerText();
        await btn("Đã lưu mã").click();
        await btn("Tắt mã").waitFor();
        await page.getByText("Đợt mời · Học kỳ I 2027").waitFor();
        await page.getByText("Nhóm trường · Tiểu học An Bình").waitFor();
        await audit("admin-codes");
        await btn("Tài khoản").click();
        await page.getByLabel("Tìm tài khoản").fill("demo");
        await btn("Xem tài khoản").first().click();
        await btn("Xóa tài khoản và dữ liệu").waitFor();
        await audit("admin-profile");
        await page.getByLabel("Nhóm trường", { exact: true }).fill("an bình");
        await btn("Tiểu học An Bình").click();
        await page
          .getByLabel("Nhãn phân loại", { exact: true })
          .fill("Khối 4, Chủ nhiệm");
        await btn("Lưu phân loại").click();
        await page.getByText("Đã cập nhật.").waitFor();
        await btn("Thông báo").click();
        assert.equal(page.url(), adminOrigin + "/notifications");
        await btn("Xem trước").click();
        await page.getByText(/Nhập tiêu đề, nội dung/).waitFor();
        await page
          .getByLabel("Tiêu đề", { exact: true })
          .fill("Lịch tập huấn tháng 9");
        await page
          .getByLabel("Nội dung", { exact: true })
          .fill("Kính mời thầy cô tham gia tập huấn tại hội trường lúc 8 giờ.");
        await page
          .getByRole("combobox", { name: "Tất cả nhóm trường" })
          .click();
        await page.getByRole("option", { name: "Tiểu học An Bình" }).click();
        await page.getByRole("combobox", { name: "Tất cả nhãn" }).click();
        await page.getByRole("option", { name: "Khối 4" }).click();
        await btn("Chọn tất cả (1)").click();
        await btn("Bỏ demo").click();
        await page.getByRole("checkbox", { name: "Chọn demo" }).click();
        await btn("Lưu nháp").click();
        await page.getByText("Đã lưu bản nháp.").waitFor();
        await page.reload();
        await btn("Bỏ demo").waitFor();
        const teacherSearch = page.getByLabel("Tìm giáo viên", { exact: true });
        await teacherSearch.fill("no-such-teacher");
        await page.getByText("Không tìm thấy giáo viên phù hợp.").waitFor();
        await teacherSearch.fill("nguyen an");
        await btn("Chọn tất cả (1)").click();
        assert.equal(await btn("Bỏ demo").count(), 1);
        await teacherSearch.fill("");
        await audit("notice-compose");
        await btn("Xem trước").click();
        await btn("Gửi thông báo").waitFor();
        await page
          .getByRole("dialog")
          .getByText(/Nguyễn An/)
          .first()
          .waitFor();
        await audit("notice-preview");
        await page.setViewportSize({ width: 375, height: 812 });
        await page.route(adminOrigin + "/api/admin/", (r) => r.abort(), {
          times: 1,
        });
        await btn("Gửi thông báo").click();
        await page.getByText(/Không thể kết nối máy chủ/).waitFor();
        await btn("Gửi thông báo").click();
        await page.getByText("Đã gửi thông báo.").waitFor();
        await page.getByText(/Đã đọc 0\/1/).waitFor();
        await page.goto(origin + "/students?year=2026&class=1B");
        await page.locator("#username").fill("demo");
        await page.locator("input[type=password]").fill("sample-only");
        await btn("Đăng nhập").click();
        await btn("Tài khoản giáo viên").click();
        await page.getByText("1 chưa đọc").waitFor();
        await page.getByRole("button", { name: /Thông báo.*chưa đọc/ }).click();
        await btn("Chưa đọc").click();
        await audit("notice-unread");
        await page
          .getByRole("button", { name: /Lịch tập huấn tháng 9/ })
          .click();
        await page.getByText(/Kính mời thầy cô/).waitFor();
        await audit("notice-read");
        await page.setViewportSize({ width: 768, height: 850 });
        await btn("Quay lại danh sách").click();
        await page.getByText("Đã đọc tất cả thông báo").waitFor();
        await page.goto(adminOrigin + "/notifications");
        await page.getByText(/Đã đọc 1\/1/).waitFor();
        await btn("Thu hồi").click();
        await btn("Hủy").click();
        await btn("Thu hồi").click();
        await btn("Xác nhận thu hồi").click();
        await page.setViewportSize({ width: 1366, height: 850 });
        await page.getByText("Đã thu hồi thông báo.").waitFor();
        await page.goto(origin + "/students?year=2026&class=1B");
        await btn("Tài khoản giáo viên").click();
        await btn("Thông báo").click();
        await page.getByText("Chưa có thông báo", { exact: true }).waitFor();
        await page.goto(adminOrigin + "/accounts");
        await page.getByLabel("Tìm tài khoản").fill("demo");
        await btn("Xem tài khoản").first().click();
        await btn("Cấp quyền quản trị").click();
        const dialog = page.getByRole("dialog");
        const confirm = dialog.getByLabel("Nhập demo để xác nhận");
        const promote = dialog.getByRole("button", {
          name: "Cấp quyền quản trị",
          exact: true,
        });
        await confirm.fill("supervisor");
        assert(await promote.isDisabled());
        await dialog.getByText(/Tên chưa khớp/).waitFor();
        await confirm.fill("demo");
        assert(await promote.isEnabled());
        await page.waitForTimeout(160);
        await page.screenshot({ path: join(out, "admin-promote.png") });
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
        await btn("Cấp mã đặt lại mật khẩu").click();
        assert.equal(await confirm.inputValue(), "");
        await confirm.fill("demo");
        await dialog
          .getByRole("button", { name: "Cấp mã đặt lại mật khẩu" })
          .click();
        const reset = await page.locator("code").innerText();
        await btn("Đã lưu mã").click();
        await btn("Nhật ký").click();
        await audit("admin-events");
        await btn("Tài khoản quản trị").click();
        await btn("Đăng xuất").click();
        await btn("Đăng nhập").waitFor();
        await login("demo", "/students?year=2026&class=1B");
        await btn("Tài khoản giáo viên").click();
        await btn("Góp ý và hỗ trợ").click();
        await page.getByText("Đã ghi nhận", { exact: false }).first().waitFor();
        assert.equal(await btn("Gửi thông báo").count(), 0);
        const credentials = async (name, code) => {
          await page.locator("#username").fill(name);
          await page.locator("#password").fill("Synthetic-test-9835");
          await page.locator("#confirm").fill("Synthetic-test-9835");
          await page.locator("#code").fill(code);
        };
        await page.context().clearCookies();
        await visit("/students");
        await btn("Quên mật khẩu").click();
        await btn("Dùng mã do quản trị viên cấp").click();
        await credentials("demo", reset);
        await btn("Đặt lại mật khẩu").click();
        await btn("Tài khoản giáo viên").waitFor();
        for (const username of ["gioithieu1", "gioithieu2"]) {
          await page.context().clearCookies();
          await page.goto(origin + "/");
          await btn("Đăng ký").click();
          await credentials(username, invite);
          await page.getByRole("checkbox", { name: /Tôi đồng ý/ }).click();
          await btn("Đăng ký").click();
          await btn("Tài khoản giáo viên").waitFor();
        }
      },
      parallelSessions: async () => {
        await page.context().clearCookies();
        await page.setViewportSize({ width: 1366, height: 850 });
        await page.goto(origin + "/");
        await page.locator("#username").fill("parallel-teacher");
        await page.locator("#password").fill("sample-only");
        await btn("Đăng nhập").click();
        await btn("Tài khoản giáo viên").waitFor();
        const other = await page.context().newPage();
        other.setDefaultTimeout(8000);
        await other.route("**/*", (route) =>
          [origin, adminOrigin].includes(new URL(route.request().url()).origin)
            ? route.continue()
            : route.abort(),
        );
        const button = (name) =>
          other.getByRole("button", { name, exact: true });
        try {
          await other.goto(origin + "/admin");
          await button("Đăng nhập").waitFor();
          assert.equal(other.url(), adminOrigin + "/");
          await other.locator("#username").fill("parallel-admin");
          await other.locator("#password").fill("sample-only");
          await button("Đăng nhập").click();
          backend.stdin.write(JSON.stringify({ otp: "parallel-admin" }) + "\n");
          const code = JSON.parse((await responses.next()).value).otp;
          await other
            .getByLabel("Mã xác thực hai bước", { exact: true })
            .fill(code);
          await button("Xác thực").click();
          await button("Tài khoản").click();
          await button("Mã mời").click();
          assert.equal(other.url(), adminOrigin + "/invitations");
          await other.goBack();
          await other
            .getByRole("heading", { name: "Tài khoản", exact: true })
            .first()
            .waitFor();
          assert.equal(other.url(), adminOrigin + "/accounts");
          await other.reload();
          await button("Mã mời").waitFor();
          const who = (p) =>
            p.evaluate(
              async () => (await (await fetch("/api/session/")).json()).user,
            );
          assert.equal(await who(page), "parallel-teacher");
          assert.equal(await who(other), "parallel-admin");
          assert.equal(
            await page.evaluate(
              async () => (await fetch("/api/admin/")).status,
            ),
            403,
          );
          assert.equal(
            await other.evaluate(
              async () => (await fetch("/api/years/")).status,
            ),
            403,
          );
          await page
            .getByRole("button", { name: "Tài khoản giáo viên", exact: true })
            .click();
          await btn("Đăng xuất").click();
          await btn("Đăng nhập").waitFor();
          assert.equal(await who(other), "parallel-admin");
          assert.equal(await who(page), null);
          for (const [label, path] of [
            ["Hỗ trợ", "/support"],
            ["Nhật ký", "/audit-logs"],
            ["Tổng quan", "/"],
          ]) {
            await button(label).click();
            assert.equal(other.url(), adminOrigin + path);
            await other.reload();
            await button("Mã mời").waitFor();
          }
          await other.clock.install();
          await other.reload();
          await button("Mã mời").waitFor();
          await context.clearCookies({
            domain: "admin.localhost",
            name: "sessionid",
          });
          await other.clock.fastForward(1801000);
          await button("Đăng nhập").waitFor();
          console.log("Independent teacher and admin sessions verified");
        } finally {
          await other.close();
        }
      },
      activation: async () => {
        await page.context().clearCookies();
        backend.stdin.write(JSON.stringify({ activate: true }) + "\n");
        const { activation } = JSON.parse((await responses.next()).value);
        await page.goto(origin + "/admin#activate=" + activation);
        await page.locator("#password").fill("Synthetic-fixture-52943");
        assert.equal(new URL(page.url()).hash.length, 0);
        await page.locator("#confirm").fill("Synthetic-fixture-52943");
        await btn("Kích hoạt quản trị").click();
        await page
          .getByRole("img", { name: "Mã QR thiết lập xác thực hai bước" })
          .waitFor();
        await page.getByText("Không quét được mã QR?").click();
        const secret = await page.locator("code").innerText();
        await page
          .getByLabel("Mã xác thực hai bước", { exact: true })
          .fill(otp(secret));
        await btn("Bật xác thực hai bước").click();
        await btn("Mã mời").waitFor();
      },
      security: async () => {
        await page.context().clearCookies();
        await page.setViewportSize({ width: 375, height: 812 });
        await page.goto(origin + "/admin");
        await btn("Đăng nhập").waitFor();
        for (const label of ["Đăng ký", "Quên mật khẩu"])
          assert.equal(await btn(label).count(), 0);
        await page.goto(origin + "/");
        await btn("Đăng ký").waitFor();
        const [a, b] = await Promise.all(
          ["Đăng ký", "Quên mật khẩu"].map((label) => btn(label).boundingBox()),
        );
        assert.equal(a.y, b.y);
        assert(a.height >= 44 && b.height >= 44);
        const fill = (id, value) => page.locator("#" + id).fill(value);
        const name = "security-test";
        await fill("username", name);
        await fill("password", "sample-only");
        await btn("Đăng nhập").click();
        await btn("Tài khoản giáo viên").click();
        await btn("Mật khẩu và bảo mật").click();
        const password = "New-synthetic-985";
        await fill("current", "sample-only");
        await fill("password", password);
        await fill("confirm", password);
        await btn("Đổi mật khẩu").click();
        await page.getByText("Đã đổi mật khẩu.").waitFor();
        await btn("Liên kết ứng dụng").click();
        await fill("current", password);
        await btn("Tạo mã QR").click();
        await page
          .getByRole("img", { name: "Mã QR khôi phục mật khẩu" })
          .waitFor();
        await btn("Nhập khóa thủ công").click();
        const secret = await page
          .locator("dialog code,[role=dialog] code")
          .innerText();
        await fill("code", otp(secret, -1));
        await btn("Xác nhận liên kết").click();
        await btn("Gỡ ứng dụng").waitFor();
        await page.context().clearCookies();
        await page.goto(origin + "/");
        await btn("Quên mật khẩu").click();
        await fill("username", name);
        await fill("password", password + "x");
        await fill("confirm", password + "x");
        await fill("code", otp(secret));
        await btn("Đặt lại mật khẩu").click();
        await btn("Tài khoản giáo viên").waitFor();
      },
      zeroPeriods: async () => {
        const yearURL = origin + "/api/years/2026/";
        const overview = (week) => yearURL + "weeks/" + week + "/overview/";
        const plan = async (week) =>
          (await (await page.request.get(overview(week))).json()).plans["1"];
        async function save(label, url) {
          const response = page.waitForResponse(
            (r) => r.url() === url && r.request().method() === "POST",
          );
          await btn(label).click();
          assert.equal((await response).status(), 200);
        }
        await page.goto(origin + "/week?year=2026&week=15&class=1B");
        await btn("Khối 1 · Đặt 0 tiết").waitFor();
        assert.deepEqual((await plan(15)).lessons, []);
        await save("Khối 1 · Đặt 0 tiết", overview(15));
        await page.reload();
        await btn("Khối 1 · Khôi phục lịch năm").waitFor();
        assert.equal((await plan(15)).noTeaching, true);
        assert.doesNotMatch(
          await main.innerText(),
          /Chưa xác định đủ bài học|Thiếu giáo án|Cần PPCT/,
        );
        await save("Khối 1 · Khôi phục lịch năm", overview(15));
        await visit("/week");
        await btn("Khối 1 · Đặt 0 tiết").waitFor();
        const original = await plan(14);
        assert.equal(original.schedule.length, 2);
        await save("Khối 1 · Đặt 0 tiết", overview(14));
        await page.reload();
        await btn("Khối 1 · Khôi phục lịch năm").waitFor();
        await audit("zero-week");
        assert.equal((await plan(14)).noTeaching, true);
        assert.deepEqual((await plan(14)).schedule, []);
        assert.deepEqual((await plan(15)).schedule, original.schedule);
        await visit("/export");
        await page.getByText("Tuần này không có tiết dạy để xuất.").waitFor();
        assert(await btn("Xuất theo mẫu mặc định").isDisabled());
        await visit("/week");
        await save("Khối 1 · Khôi phục lịch năm", overview(14));
        assert.deepEqual((await plan(14)).schedule, original.schedule);
        await visit("/timetable");
        await btn("Sửa lớp 1B").click();
        await page.locator("#class-quota").fill("0");
        await audit("zero-dialog");
        await btn("Áp dụng").click();
        await save("Lưu thời khóa biểu", yearURL);
        await page.reload();
        await btn("Sửa lớp 1B").click();
        assert.equal(await page.locator("#class-quota").inputValue(), "0");
        assert.deepEqual((await plan(14)).schedule, original.schedule);
        assert.deepEqual(errors, []);
      },
      account: async () => {
        await page.context().clearCookies();
        await page.goto(origin + "/");
        await btn("Đăng nhập").waitFor();
        await audit("login");
        await btn("Đăng ký").click();
        await audit("register");
        await btn("Đăng ký").click();
        await audit("register-invalid");
        for (const path of ["terms", "privacy", "licenses", "not-found"])
          await open("/" + path);
      },
    };
    async function touchExam() {
      const entry = origin + "/#join=sample-only&token=" + token;
      await page.goto(entry + "&section=assessments&focus=1");
      await btn("Bắt đầu làm bài").tap();
      await page.getByRole("radio", { name: "Blue" }).tap();
      await btn("Câu tiếp theo").tap();
      await page.getByRole("checkbox", { name: "Orange" }).tap();
      await btn("Câu trước").tap();
      assert(await page.getByRole("radio", { name: "Blue" }).isChecked());
      await btn("Nộp bài kiểm tra").tap();
      await btn("Quay lại").tap();
      await btn("Nộp bài kiểm tra").tap();
      await btn("Xác nhận nộp").tap();
      await btn("Xem lại bài làm").tap();
      await page.getByText("Em đã chọn").first().waitFor();
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      console.log("touch OK", await page.evaluate(() => innerWidth));
      assert.deepEqual(errors, []);
    }
    if (touchWidth) {
      await touchExam();
    } else {
      // This scenario clears the fixture timetable and requires its original roster.
      const selected = process.argv.slice(2);
      if (!selected.length)
        selected.push(
          ...Object.keys(groups).filter((key) => !["zeroPeriods", "notebook", "bank"].includes(key)),
        );
      for (const key of selected.length ? selected : Object.keys(groups)) {
        assert(Object.hasOwn(groups, key), "Unknown screen group " + key);
        await groups[key]();
      }
    }
  } catch (e) {
    console.error(
      errors,
      (await page.locator("body").innerText())
        .replace(/[A-Z2-7]{32}/g, "[hidden]")
        .slice(-900),
    );
    throw e;
  }
} finally {
  await browser?.close();
  backend.stdin.end();
  if (backend.exitCode === null)
    await new Promise((resolve) => backend.once("exit", resolve));
  rmSync(folder, { recursive: true, force: true });
}
