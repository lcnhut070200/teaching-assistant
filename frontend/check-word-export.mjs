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
  [
    "-I",
    "-B",
    "-S",
    resolve("../backend/check_word_export.py"),
    ...process.argv.slice(2),
  ],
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
// Optional local regression using the actual uploaded school document and PDFs.
async function checkSchoolTemplate(page, origin) {
  const { readFileSync, readdirSync } = await import("node:fs");
  const samples = resolve("../samples");
  const template = readdirSync(samples).find((n) =>
    /^Week 14 - Teaching Plan - .*\.docx$/.test(n),
  );
  assert(template, "Missing school template");
  const csrf = (await page.context().cookies()).find((c) =>
    c.name.endsWith("csrftoken"),
  );
  const post = async (path, multipart) => {
    const response = await page.request.post(
      origin + "/api/years/2026/" + path,
      { headers: { "X-CSRFToken": csrf.value }, multipart },
    );
    assert(response.ok(), await response.text());
  };
  const useWord = process.argv.includes("--week14-docx");
  const schedule = useWord
    ? (await send({ referenceSchedule: true })).schedule
    : [
        [0, 0, 1, "1C1"],
        [0, 0, 2, "4C1"],
        [0, 1, 2, "5C1"],
        [0, 1, 3, "5C1"],
        [1, 0, 1, "4C1"],
        [1, 0, 2, "1C1"],
        [2, 0, 2, "2C1"],
        [2, 0, 3, "4C1"],
        [2, 1, 2, "3C1"],
        [2, 1, 3, "3C1"],
        [3, 0, 3, "2C1"],
        [3, 0, 4, "4C1"],
        [3, 1, 2, "5C1"],
        [3, 1, 3, "5C1"],
        [4, 0, 3, "3C1"],
        [4, 0, 4, "3C1"],
      ];
  const targets = {};
  for (const [, , , code] of schedule) targets[code] = (targets[code] || 0) + 1;
  await post("", {
    schedule: JSON.stringify(schedule),
    targets: JSON.stringify(targets),
  });
  await post("materials/", {
    kind: "template",
    file: {
      name: template,
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: readFileSync(join(samples, template)),
    },
  });
  for (let g = 1; g <= 5; g++) {
    if (useWord) {
      const root = resolve("../data/PPCT-GiaoAn");
      const folder = join(
        root,
        readdirSync(root).find((n) => n.includes("Anh " + g + " -")),
      );
      const files = [
        join(
          root,
          readdirSync(root).find((n) => n.endsWith(" " + g + ".docx")),
        ),
        ...(g <= 2 ? [7] : [8, 9]).map((n) =>
          join(
            folder,
            readdirSync(folder).find(
              (s) => s.replaceAll(" ", "") === "Unit" + n + ".docx",
            ),
          ),
        ),
      ];
      for (const [index, path] of files.entries())
        await post("materials/", {
          kind: index ? "unit" : "ppct",
          grade: String(g),
          file: {
            name: path.split("/").pop(),
            mimeType:
              "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            buffer: readFileSync(path),
          },
        });
      continue;
    }
    for (const name of ["PPCT.pdf", g <= 2 ? "Unit 8.pdf" : "Unit 9.pdf"]) {
      await post("materials/", {
        kind: name === "PPCT.pdf" ? "ppct" : "unit",
        grade: String(g),
        file: {
          name,
          mimeType: "application/pdf",
          buffer: readFileSync(resolve("../data/hoclieu/grade-" + g, name)),
        },
      });
    }
  }
  if (useWord) {
    await page.goto(origin + "/files?year=2026&week=14");
    await page.getByRole("tab", { name: "Khối 3" }).click();
    await page
      .getByRole("navigation", { name: "Loại tài liệu" })
      .getByRole("button", { name: /Giáo án/ })
      .click();
    const library = resolve("../data/PPCT-GiaoAn");
    const folder3 = readdirSync(library).find((n) => n.includes("Anh 3 -"));
    await page
      .locator("input[type=file]:visible")
      .first()
      .setInputFiles({
        name: "Unit 10 (2).docx",
        mimeType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        buffer: readFileSync(join(library, folder3, "Unit 10.docx")),
      });
    await page.getByRole("button", { name: "Tải lên", exact: true }).click();
    await page.getByText("Đã lưu 1 tệp.", { exact: true }).waitFor();
    const saved = await (
      await page.request.get(origin + "/api/years/2026/")
    ).json();
    assert.equal(saved.filesByGrade["3"]["unit-10"], "Unit 10 (2).docx");
  }
  await page.goto(origin + "/export?year=2026&week=" + (useWord ? 14 : 15));
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Xuất theo mẫu đã tải lên").click();
  const download = page.waitForEvent("download", { timeout: 120000 });
  await button("Tải tất cả trong một file Word").click({ timeout: 90000 });
  const dest = join(folder, "school.docx");
  await (await download).saveAs(dest);
  if (useWord) {
    const out = resolve("../samples/testing/week-14");
    mkdirSync(out, { recursive: true });
    copyFileSync(dest, join(out, "Week 14 - Teaching Plan - Lên Lớp.docx"));
    console.log(await send({ week14: true }));
    const result = resolve("../samples/testing/reviews");
    mkdirSync(result, { recursive: true });
    const root = resolve("../data/PPCT-GiaoAn");
    const gradeFolder = (g) =>
      join(
        root,
        readdirSync(root).find((n) => n.includes("Anh " + g + " -")),
      );
    await page.goto(origin + "/files?year=2026&week=4");
    await page.getByRole("tab", { name: "Khối 2" }).click();
    await page
      .getByRole("navigation", { name: "Loại tài liệu" })
      .getByRole("button", { name: /Giáo án/ })
      .click();
    await page.getByText("Tuần 4 cần bổ sung Fun time 1.").waitFor();
    const list = page.getByRole("list", {
      name: "Review và Fun time còn thiếu cả năm",
    });
    await list.getByText("Review 1 · Tuần 8, 9", { exact: true }).waitFor();
    const takeShot = async (name) => {
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await page.screenshot({
        path: join(result, name + ".png"),
        fullPage: true,
      });
    };
    await takeShot("thieu-giao-an");
    await page.setViewportSize({ width: 375, height: 812 });
    await takeShot("thieu-giao-an-mobile");
    await page
      .locator("input[type=file]:visible")
      .first()
      .setInputFiles(
        ["Fun time 1.docx", "Review 1.docx"].map((name) =>
          join(gradeFolder(2), name),
        ),
      );
    await button("Tải lên").click();
    await page.getByText("Đã lưu 2 tệp.", { exact: true }).waitFor();
    await page.getByText(/Tuần 4 .*Đã đủ giáo án cần thiết/).waitFor();
    assert.equal(await list.locator("li").count(), 6);
    await takeShot("da-tai-len");
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const name of ["Fun time 1.docx", "Review 1.docx"])
      await post("materials/", {
        kind: "unit",
        grade: "1",
        file: {
          name,
          mimeType:
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          buffer: readFileSync(join(gradeFolder(1), name)),
        },
      });
    for (const [week, topic] of [
      [4, "Fun time 1"],
      [8, "Review 1"],
    ]) {
      await page.goto(origin + "/timetable?year=2026&week=" + week);
      const first = page.locator(
        `button[data-lesson^="${topic}"][data-lesson$="Period 1"]`,
      );
      await first.first().waitFor();
      assert.equal(await first.count(), 2);
      await takeShot("tkb-" + week);
    }
    for (const week of [4, 8]) {
      await page.goto(origin + "/export?year=2026&week=" + week);
      await button(
        week === 4 ? "Xuất theo mẫu đã tải lên" : "Xuất theo mẫu mặc định",
      ).click();
      const report = page.waitForEvent("download", { timeout: 120000 });
      await button("Tải tất cả trong một file Word").click({ timeout: 90000 });
      const file = join(folder, "report-" + week + ".docx");
      await (await report).saveAs(file);
      assert.equal((await send({ reviewWeek: week })).periods, 4);
      copyFileSync(file, join(result, "Bao-giang-Tuan-" + week + ".docx"));
      console.log("Downloaded", week);
    }
    const plans = (
      await (
        await page.request.get(origin + "/api/years/2026/weeks/9/overview/")
      ).json()
    ).plans;
    assert.deepEqual(plans["2"].lessons[0][7], { key: "review-1", period: 3 });
    assert.deepEqual(plans["2"].missing, [5]);
    assert.deepEqual(plans["2"].missingPacks, []);
    assert.deepEqual(plans["3"].missingPacks, ["review-1"]);
    for (let g = 1; g <= 5; g++) {
      const files = readdirSync(gradeFolder(g)).filter(
        (n) =>
          /^Unit ?5[.]docx$/.test(n) ||
          (g >= 3 && (/^Review 1/.test(n) || /^Unit ?6[.]docx$/.test(n))),
      );
      assert.equal(files.length, g < 3 ? 1 : 3);
      for (const name of files)
        await post("materials/", {
          kind: "unit",
          grade: String(g),
          file: {
            name,
            mimeType:
              "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            buffer: readFileSync(join(gradeFolder(g), name)),
          },
        });
    }
    for (const week of [9, 10]) {
      await page.goto(origin + "/timetable?year=2026&week=" + week);
      await page
        .locator('button[data-lesson-kind="regular"]')
        .first()
        .waitFor();
      assert.equal(
        await page.locator('button[data-lesson-kind="issue"]').count(),
        0,
      );
      if (week === 10) {
        await page
          .locator('button[data-lesson^="Fun time 1"][data-lesson$="Period 3"]')
          .first()
          .waitFor();
        assert.equal(
          await page
            .locator('button[data-lesson*="Extension activities"]')
            .count(),
          4,
        );
      }
      await takeShot("tkb-" + week);
      await page.goto(origin + "/export?year=2026&week=" + week);
      await button("Xuất theo mẫu đã tải lên").click();
      const downloadAll = page.waitForEvent("download", { timeout: 120000 });
      await button("Tải tất cả trong một file Word").click({ timeout: 90000 });
      const file = join(folder, "report-" + week + ".docx");
      await (await downloadAll).saveAs(file);
      assert.equal((await send({ mixedWeek: week })).grades, 5);
      copyFileSync(file, join(result, "Bao-giang-Tuan-" + week + ".docx"));
      console.log("Downloaded all grades", week);
    }
    await page.goto(origin + "/files?year=2026&week=1");
    for (const grade of [3, 4, 5]) {
      await page.getByRole("tab", { name: "Khối " + grade }).click();
      await page
        .getByRole("navigation", { name: "Loại tài liệu" })
        .getByRole("button", { name: /Giáo án/ })
        .click();
      await page.getByText("Tuần 1 cần bổ sung Starter.").waitFor();
      await page
        .locator("input[type=file]:visible")
        .first()
        .setInputFiles(join(gradeFolder(grade), "Starter.docx"));
      await button("Tải lên").click();
      if (grade === 5) {
        await page.getByText(/Tệp Starter chứa Unit 1/).waitFor();
        await takeShot("starter-sai-tep-khoi-5");
      } else {
        await page.getByText(/Tuần 1 .*Đã đủ giáo án cần thiết/).waitFor();
      }
    }
    await page.goto(origin + "/timetable?year=2026&week=1");
    await page.locator('button[data-lesson^="STARTER"]').first().waitFor();
    for (const letter of "ABC") {
      assert.equal(
        await page
          .locator(
            `button[data-lesson^="STARTER · ${letter}."][data-lesson-kind="activity"]`,
          )
          .count(),
        3,
      );
    }
    await takeShot("tkb-starter");
    await page.goto(origin + "/export?year=2026&week=1");
    await button("Xuất theo mẫu đã tải lên").click();
    const firstWeek = page.waitForEvent("download", { timeout: 120000 });
    await button("Tải tất cả trong một file Word").click({ timeout: 90000 });
    const starterPath = join(folder, "starter.docx");
    await (await firstWeek).saveAs(starterPath);
    assert.equal((await send({ starter: true })).periods, 6);
    copyFileSync(starterPath, join(result, "Bao-giang-Tuan-1-Khoi-3-4.docx"));
    console.log("Downloaded Starter grades 3 and 4");
    return;
  }
  console.log(await send({ school: "school.docx" }));
  if (process.env.CALENDAR_SHOTS)
    copyFileSync(dest, resolve(".calendar-review/week15-school.docx"));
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
    if (process.argv.includes("--school-template")) {
      await account.waitFor();
      await checkSchoolTemplate(page, origin);
      assert.deepEqual(errors, []);
    } else {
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
      await page
        .getByRole("button", { name: "Lưu thông tin tài khoản" })
        .click();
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
              name: template
                ? "Xuất theo mẫu đã tải lên"
                : "Xuất theo mẫu mặc định",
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
    }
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
