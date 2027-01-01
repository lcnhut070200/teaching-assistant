import { build } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createInterface } from "node:readline";
import { join, resolve } from "node:path";

const folder = mkdtempSync(resolve(".word-e2e-"));
const env = { HOME: folder, TMPDIR: folder, PATH: process.env.PATH };
const backend = spawn(
  resolve("../.venv/bin/python"),
  ["-I", "-B", "-S", resolve("../backend/check_word_export.py")],
  { cwd: folder, env, stdio: ["pipe", "pipe", "inherit"] },
);
const responses = createInterface({ input: backend.stdout })[
  Symbol.asyncIterator
]();
async function send(message) {
  backend.stdin.write(JSON.stringify(message) + "\n");
  const { value, done } = await responses.next();
  assert.ok(!done, "Django process terminated");
  return JSON.parse(value);
}
let browser;
try {
  await build({
    envDir: false,
    build: { outDir: join(folder, "dist") },
    logLevel: "error",
  });
  const { origin } = JSON.parse((await responses.next()).value);
  browser = await chromium.launch({
    channel: "chrome",
    env,
    downloadsPath: folder,
    args: [
      "--disable-background-networking",
      "--disable-sync",
      "--disable-component-update",
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
    ],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
    serviceWorkers: "block",
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  try {
    await page.goto(origin + "/export?year=2026&week=14&theme=gold");
    await page.getByLabel("Tên đăng nhập").fill("demo");
    await page.locator("input[type=password]").fill("sample-only");
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    const account = page.getByRole("button", { name: "Tài khoản giáo viên" });
    await account.click();
    await page.getByRole("button", { name: "Thông tin tài khoản" }).click();
    await page.getByLabel("Ấp/Xã trực thuộc").fill("Xã Phong Hiệp");
    await page
      .getByLabel("Tên trường", { exact: true })
      .fill("Trường Tiểu học Phong Hiệp");
    if (process.env.CALENDAR_SHOTS) {
      mkdirSync(".calendar-review", { recursive: true });
      await page.screenshot({
        animations: "disabled",
        path: resolve(".calendar-review", "word-profile.png"),
      });
    }
    await page.getByRole("button", { name: "Lưu thông tin tài khoản" }).click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await page.reload();
    let previousId = 0;
    for (const mode of ["default", "default", "template", "activities"]) {
      const appendix = mode === "activities";
      const template = mode === "template";
      if (previousId && mode === "default") {
        await send({ legacy: true });
        await page.reload();
        await page.getByText("Lịch sử xuất", { exact: true }).waitFor();
        assert.equal(
          await page.getByRole("link", { name: "Tải Word" }).count(),
          0,
        );
      }
      if (appendix) {
        await page.getByText(/Kèm phụ lục hoạt động ngoài PPCT/).click();
      }
      const [result] = await Promise.all([
        page.waitForResponse(
          (r) =>
            r.url().includes("/exports/?grade=1") &&
            r.request().method() === "POST",
        ),
        page
          .getByRole("button", {
            name: template ? "Xuất theo mẫu" : "Xuất Word mặc định",
            exact: true,
          })
          .click(),
      ]);
      assert.equal(result.status(), 202);
      const job = await result.json();
      assert.ok(job.id > previousId);
      previousId = job.id;
      assert.deepEqual(await send({ created: job.id }), {
        ready: true,
        error: "",
      });
      const link = page
        .getByRole("link", { name: "Tải Word", exact: true })
        .and(page.locator('a[download][href="' + job.url + '"]'))
        .first();
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        link.click(),
      ]);
      assert.equal(
        download.suggestedFilename(),
        template
          ? "Tuan-14-Khoi-1-template.docx"
          : "Tuan-14-Khoi-1-default.docx",
      );
      const path = join(folder, "download-" + job.id + ".docx");
      await download.saveAs(path);
      assert.equal(new URL(download.url()).pathname, job.url);
      const verified = await send({ check: path, appendix });
      if (process.env.CALENDAR_SHOTS) {
        mkdirSync(".calendar-review", { recursive: true });
        const prefix = resolve(
          ".calendar-review",
          template
            ? "word-template"
            : appendix
              ? "word-with-activities"
              : "word-default",
        );
        copyFileSync(path, prefix + ".docx");
        await page.screenshot({ path: prefix + ".png", fullPage: true });
      }
      console.log(download.suggestedFilename(), job.id, verified);
    }
    assert.deepEqual(errors, []);
  } catch (e) {
    console.error(errors, (await page.locator("body").innerText()).slice(-900));
    throw e;
  }
} finally {
  await browser?.close();
  backend.stdin.end();
  if (backend.exitCode === null)
    await new Promise((resolve) => backend.once("exit", resolve));
  rmSync(folder, { recursive: true, force: true });
}
