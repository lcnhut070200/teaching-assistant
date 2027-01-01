import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [1280, 375]) {
    const page = await browser.newPage({ viewport: { width, height: 820 } });
    page.setDefaultTimeout(4000);
    await page.route("**/api/session/", (route) =>
      route.fulfill({ json: { user: "demo" } }),
    );
    const root = "http://127.0.0.1:5188/";
    await page.clock.setFixedTime(new Date("2026-12-27T17:01:00Z"));
    await page.route("**/api/years/**", (route) =>
      route.fulfill({ json: { year: null, files: {}, filesByGrade: {} } }),
    );
    const empty = {total:0,opened:0,drafts:0,recent:[]};
    const dashboard = route=>route.fulfill({json:{classes:{},exams:empty,practice:empty,reviews:{total:0,pending:0}}});
    await page.route("**/dashboard/",dashboard);
    const week = page.getByRole("combobox", { name: "Tuần học" });
    await page.goto(root);
    const setupButton = (name) =>
      page.getByRole("button", { name, exact: true });
    await setupButton("Tạo lớp").click();
    const next = setupButton("Tiếp tục thiết lập lớp");
    await next.click();
    await page.getByText("Chọn ngày bắt đầu tuần 1.").waitFor();
    assert.equal(await setupButton("Thêm lớp").count(), 0);
    await page.locator("#firstMonday").fill("2025-09-08");
    await next.click();
    await page.getByText("Chọn ngày từ 01/08/2026 đến 31/07/2027.").waitFor();
    const yearField=page.locator("header").getByRole("combobox",{name:"Năm học đang chọn",exact:true});
    await yearField.click();
    await page.getByRole("option",{name:"2023 – 2024"}).click();
    await setupButton("Tiếp tục chỉnh sửa").click();
    assert.equal(await page.locator("#firstMonday").inputValue(),"2025-09-08");
    await yearField.click();
    await page.getByRole("option",{name:"2023 – 2024"}).click();
    await setupButton("Bỏ thay đổi và đổi năm").click();
    await page.getByText("Từ 01/08/2023 đến 31/07/2024.").waitFor();
    assert.equal(await page.locator("#firstMonday").inputValue(),"");
    await setupButton("Chọn ngày trên lịch").click();
    await page.locator('[data-day="15/8/2023"]').waitFor();
    await page.keyboard.press("Escape");
    await yearField.click();
    await page.getByRole("option",{name:"2026 – 2027"}).click();
    await page.getByText("Từ 01/08/2026 đến 31/07/2027.").waitFor();
    await page.locator("#firstMonday").fill("2026-09-08");
    await next.click();
    await page.getByText("0 lớp", { exact: true }).waitFor();
    assert.equal(await setupButton("Thêm tiết").count(), 0);
    assert(await setupButton("Lưu lớp học").isEnabled());
    await setupButton("Đổi ngày bắt đầu tuần 1").click();
    await next.click();
    await page.getByRole("button", { name: "Thêm lớp", exact: true }).click();
    assert.equal(await page.locator("#class-name").inputValue(), "");
    assert.equal(await page.locator("#class-quota").count(), 0);
    for (const [year, expected] of [
      [2025, 1],
      [2027, 1],
    ]) {
      await page.goto(root + "?step=files&year=" + year);
      await week.waitFor();
      assert.equal(
        await week.locator("[data-slot=select-value]").textContent(),
        "Tuần " + expected,
      );
    }
    await page.unroute("**/api/years/**");
    const targets = { "2A": 2, "4A": 4, "5A": 4 };
    const plans = Object.fromEntries(
      Object.entries(targets).map(([cls, n], i) => {
        const g = Number(cls[0]);
        return [
          g,
          {
            week: 14,
            saved: true,
            monday: "2026-12-07",
            notes: "Ghi chú " + g,
            targets: { [cls]: n },
            schedule: Array.from({ length: n }, (_, j) => [i, 0, j + 1, cls]),
            lessons:
              g === 5
                ? []
                : Array.from({ length: n }, (_, j) => [
                    13 * n + j + 1,
                    8,
                    j + 1,
                    1,
                    3,
                    j + 1,
                  ]),
            missing: [],
          },
        ];
      }),
    );
    let libraryReady = false;
    await page.route("**/api/years/**", (route) => {
      const { pathname, searchParams } = new URL(route.request().url());
      if (pathname.endsWith("/dashboard/")) return dashboard(route);
      if (pathname.endsWith("/activity/"))
        return route.fulfill({ json: { events: [] } });
      if (pathname.endsWith("/assessments/"))
        return route.fulfill({ json: { students: [], assessments: [] } });
      if (pathname.endsWith("/overview/"))
        return route.fulfill({ json: { plans } });
      if (pathname.endsWith("/exports/")) {
        const g = Number(searchParams.get("grade"));
        const items =
          libraryReady && g !== 5
            ? [
                {
                  id: g,
                  mode: "template",
                  current: true,
                  ready: g === 2,
                  created: "2026-12-28",
                  url: "/example/" + g + "/",
                  error: g === 4 ? "Mẫu thiếu dòng cho thứ Sáu." : "",
                },
              ]
            : [];
        return route.fulfill({ json: { items } });
      }
      return route.fulfill({
        json: {
          year: 2026,
          firstMonday: "2026-09-07",
          targets,
          schedule: Object.values(plans).flatMap((p) => p.schedule),
          files: libraryReady ? { template: "example.docx" } : {},
          filesByGrade: libraryReady
            ? {
                2: { ppct: "PPCT-2.pdf", "unit-8": "grade-2.pdf" },
                4: { ppct: "ppct.pdf", "unit-8": "grade-4.pdf" },
              }
            : {},
        },
      });
    });
    const assertOverview = async () => {
      await page
        .getByRole("heading", { name: "Xem trước báo giảng tuần 14" })
        .waitFor();
      assert.equal(await page.locator("#notes").inputValue(), "Ghi chú 2");
      assert.equal(await page.locator("#notes-4").inputValue(), "Ghi chú 4");
      assert.equal(await page.locator("#notes-5").inputValue(), "Ghi chú 5");
      assert.equal(
        await page.getByRole("combobox", { name: "Khối lớp" }).count(),
        0,
      );
      assert.equal(
        await page
          .getByRole("button", { name: "Xem trước", exact:true })
          .getAttribute("aria-current"),
        "page",
      );
    };
    await page.goto(root + "?year=2026&week=14&step=week&grade=2");
    await assertOverview();
    await page.clock.setFixedTime(new Date("2026-12-08T12:00:00Z"));
    await page.goto(root);
    await page
      .getByRole("heading", { name: "Trang chủ", exact: true })
      .waitFor();
    await page.getByRole("button", { name: /^Tiếp tục báo giảng/ }).click();
    await assertOverview();
    async function library() {
      if (width < 768)
        await page.getByRole("button", { name: "Mở menu" }).click();
      await page.getByRole("button", { name: "Tiện ích", exact: true }).click(); await setupButton("PPCT và giáo án Mở tài liệu theo khối và mẫu Word chung").click();
      await page.getByText("Chọn tệp", { exact: true }).waitFor();
    }
    await library();
    const buttonSize = async (name) => {
      const { width, height } = await page
        .getByRole("button", { name, exact: true })
        .boundingBox();
      return { width, height };
    };
    const uploadSize = await buttonSize("Tải lên");
    const previewSize = await buttonSize("Tiếp tục xem trước");
    // Upload spans the document panel. The journey action keeps its intrinsic
    // toolbar width. Both controls retain the same touch target height.
    assert.equal(uploadSize.height, previewSize.height);
    assert(uploadSize.width >= 160 && previewSize.width >= 160);
    await page.getByText("Chọn tệp", { exact: true }).waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: "/tmp/ta" + width + ".png", fullPage: true });
    const file = page.locator("input[type=file]");
    const fake = (name) => ({
      name,
      mimeType: "application/pdf",
      buffer: Buffer.from("test"),
    });
    const picker = page.getByRole("combobox", { name: "Giao diện" });
    assert.equal(
      await picker.locator("[data-slot=select-value]").textContent(),
      "Vàng năng động",
    );
    assert.equal(await file.getAttribute("accept"),".docx,.pdf");
    await file.setInputFiles(fake("PPCT.docx"));
    await page.getByText("PPCT.docx",{exact:true}).waitFor();
    await file.setInputFiles(fake("ppct.pdf"));
    for (const theme of ["Tối", "Sáng", "Theo hệ thống", "Tối"]) {
      await picker.click();
      await page.getByRole("option", { name: theme, exact: true }).click();
      assert.equal(
        await picker.locator("[data-slot=select-value]").textContent(),
        theme,
      );
      await page.getByText("ppct.pdf").waitFor();
      for (const colorScheme of ["dark", "light"]) {
        await page.emulateMedia({ colorScheme });
        const expected =
          theme === "Theo hệ thống"
            ? colorScheme
            : theme === "Tối"
              ? "dark"
              : "light";
        await page.waitForFunction(
          (value) => document.documentElement.dataset.theme === value,
          expected,
        );
      }
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    }
    await page.reload();
    await page.getByRole("heading", { name: "Thư viện tài liệu" }).waitFor();
    await picker.waitFor();
    assert.equal(
      await picker.locator("[data-slot=select-value]").textContent(),
      "Tối",
    );
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: "/tmp/night" + width + ".png",
      fullPage: true,
    });
    await file.setInputFiles(fake("ppct.pdf"));
    await page.getByRole("button", { name: /Giáo án/ }).click();
    await file.setInputFiles([fake("a.pdf"), fake("b.docx")]);
    await file.setInputFiles(fake("a.pdf"));
    await page.getByRole("alert").waitFor();
    await page.getByRole("button", { name: "Bỏ a.pdf" }).click();
    assert.equal(await setupButton("Bỏ a.pdf").count(), 0);
    await setupButton("Bỏ b.docx").waitFor();
    await page.getByRole("button", { name: /Mẫu Word/ }).click();
    const dataTransfer = await page.evaluateHandle(() => {
      const dt = new DataTransfer();
      dt.items.add(new File(["test"], "wrong.pdf"));
      return dt;
    });
    await file.dispatchEvent("drop", { dataTransfer });
    await page.getByRole("alert").waitFor();
    await file.setInputFiles(fake("word.docx"));
    await page.getByRole("button", { name: /Phân phối/ }).focus();
    await page.keyboard.press("Enter");
    await page.getByText("ppct.pdf").waitFor();
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.goto("http://127.0.0.1:5188/?theme=neutral");
    await picker.waitFor();
    assert.equal(
      await picker.locator("[data-slot=select-value]").textContent(),
      "Sáng",
    );
    assert.equal(
      await page.evaluate(() => localStorage.getItem("teaching.theme")),
      "dark",
    );
    await picker.click();
    await page
      .getByRole("option", { name: "Theo hệ thống", exact: true })
      .click();
    await page.reload();
    await library();
    await picker.waitFor();
    assert.equal(
      await picker.locator("[data-slot=select-value]").textContent(),
      "Theo hệ thống",
    );
    libraryReady = true;
    await page.goto(root + "?week=14&step=export");
    const checkbox = (g) =>
      page.getByRole("checkbox", { name: "Chọn khối " + g, exact: true });
    await page
      .getByRole("alert")
      .getByText(/Mẫu thiếu dòng/)
      .waitFor();
    assert(await checkbox(2).isEnabled());
    assert(await checkbox(5).isDisabled());
    assert(await checkbox(4).isEnabled());
    assert(await checkbox(2).isChecked());
    assert(await checkbox(4).isChecked());
    await checkbox(2).click();
    assert.equal(await checkbox(2).isChecked(), false);
    assert(await checkbox(4).isChecked());
    await checkbox(2).click();
    assert(await checkbox(2).isChecked());
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.getByRole("button", { name: "Đổi mẫu Word" }).click();
    await page.getByRole("heading", { name: "Mẫu Word" }).waitFor();
    await page.getByText("example.docx").waitFor();
    assert.equal(await page.getByRole("tablist").count(), 0);
    await page.getByRole("button", { name: /Giáo án/ }).click();
    const tab = (g) =>
      page.getByRole("tab", { name: "Khối " + g, exact: true });
    await page.getByText("grade-4.pdf").waitFor();
    assert.match(await tab(4).getAttribute("aria-description"), /Đủ tài liệu/);
    assert.match(await tab(5).getAttribute("aria-description"), /Cần PPCT/);
    await file.setInputFiles(fake("selected-4.pdf"));
    await tab(2).click();
    await page.getByText("grade-2.pdf").waitFor();
    assert.equal(await page.getByText("selected-4.pdf").count(), 0);
    assert.equal(await page.getByText("grade-4.pdf").count(), 0);
    await tab(4).click();
    await page.getByText("selected-4.pdf").waitFor();
    await tab(2).click();
    await page.getByRole("button", { name: /Mẫu Word của trường/ }).click();
    await page.getByText("example.docx").waitFor();
    await page.reload();
    await tab(2).waitFor();
    assert.equal(await tab(2).getAttribute("aria-selected"), "true");
    await page.getByRole("button", { name: /Phân phối/ }).click();
    await page.getByText("PPCT-2.pdf").waitFor();
    assert.equal(new URL(page.url()).searchParams.get("grade"), "2");
    for (const n of [3,4,5,1]) {
      if(n===1){
        if(width<768)await setupButton("Mở menu").click();
        await setupButton("Lớp học").click();await setupButton("Chỉnh sửa danh sách lớp").click(); await page.reload();break;
      }
      const step=setupButton(["","","","Thời khóa biểu","Xem trước","Xuất Word"][n]);
      if(n===4)await setupButton("Xem trước báo giảng").click(); else await step.click();
      await page.reload();
      assert.equal(await step.getAttribute("aria-current"),"page");
      assert.equal(new URL(page.url()).searchParams.has("grade"), false);
      if (n === 4) await assertOverview();
      if (n === 5) {
        await checkbox(5).waitFor();
        assert(await checkbox(5).isDisabled());
      }
    }
    await page.getByRole("heading", { name: /Thiết lập năm học/ }).waitFor();
    console.log("OK", width);
  }
} finally {
  await browser.close();
}
