import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ locale: "vi-VN" });
  page.setDefaultTimeout(3500);
  for (const width of [960, 375])
    for (const state of ["default", "invalid", "disabled"]) {
      await page.setViewportSize({ width, height: 720 });
      await page.goto(
        "http://127.0.0.1:6006/iframe.html?viewMode=story&globals=theme:light&id=core-bi%E1%BB%83u-m%E1%BA%ABu--" +
          state,
      );
      const grade = page.locator("[data-slot=select-trigger]"),
        date = page.locator("input[type=date]");
      await grade.waitFor();
      for (const label of [
        "Khối lớp",
        "Ngày đầu tuần",
        "Ghi chú",
        "Dùng mẫu Word của trường",
      ]) {
        const control = label.startsWith("Dùng")
          ? page.getByRole("checkbox", { name: label })
          : page.getByLabel(label, { exact: true });
        assert.equal(await control.count(), 1, label);
        assert.equal(await control.isDisabled(), state === "disabled");
      }
      await page.evaluate(() => document.fonts.ready);
      const check = async () => {
        const g = await grade.boundingBox(),
          d = await date.boundingBox(),
          icon = await page
            .locator("[data-slot=select-trigger] svg")
            .boundingBox();
        if (width >= 640) assert.equal(g.y, d.y);
        else assert(g.y + g.height < d.y);
        assert.equal(g.height, d.height);
        assert.equal(g.x + g.width - icon.x - icon.width, 9);
        assert.equal(icon.y + icon.height / 2, g.y + g.height / 2);
      };
      await check();
      assert.equal(await grade.isDisabled(), state === "disabled");
      assert.equal(await date.isDisabled(), state === "disabled");
      assert.equal(
        await grade.locator("[data-slot=select-value]").textContent(),
        "Khối 4",
      );
      if (state === "default") {
        await grade.click();
        await page.getByRole("option", { name: "Khối 2" }).click();
        await page.getByRole("button", { name: "Chọn ngày trên lịch" }).click();
        const popup = page.getByRole("dialog");
        await popup.getByRole("button", { name: /15 tháng 12/ }).click();
        assert.equal(await date.inputValue(), "2026-12-15");
        const checkbox = page.getByRole("checkbox");
        await checkbox.click();
        assert.equal(await checkbox.isChecked(), false);
        await page.getByRole("button", { name: "Đặt lại" }).click();
        assert.equal(
          await grade.locator("[data-slot=select-value]").textContent(),
          "Khối 4",
        );
        assert.equal(await date.inputValue(), "2026-12-14");
        assert.equal(await checkbox.isChecked(), true);
      }
      if (state === "invalid") {
        await page
          .locator("[data-slot=card]")
          .screenshot({ path: "previews/form-" + width + ".png" });
        const error = page.getByRole("alert");
        assert.equal(
          await error.getAttribute("id"),
          await date.getAttribute("aria-describedby"),
        );
        const notes = page.locator("textarea");
        const top = (await notes.boundingBox()).y;
        await date.fill("2026-12-14");
        await check();
        assert.equal(await date.getAttribute("aria-invalid"), "false");
        assert.equal(await error.count(), 0);
        assert.equal((await notes.boundingBox()).y, top);
        await date.fill("");
        await check();
        assert.equal((await notes.boundingBox()).y, top);
      }
      console.log(width, state);
    }
} finally {
  await browser.close();
}
