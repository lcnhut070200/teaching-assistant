import { chromium } from "playwright";
import assert from "node:assert/strict";
const url = "http://127.0.0.1:6006/";
const { entries } = await (await fetch(url + "index.json")).json();
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [375, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.setDefaultTimeout(5000);
    const btn = (name) => page.getByRole("button", { name, exact: true });
    for (const story of Object.values(entries)) {
      const theme = width === 375 ? "dark" : "light";
      await page.goto(
        url +
          "iframe.html?viewMode=story&globals=theme:" +
          theme +
          "&id=" +
          encodeURIComponent(story.id),
      );
      await page
        .locator("#storybook-root > *:visible")
        .first()
        .waitFor()
        .catch(async (e) => {
          console.error(
            page.url(),
            (await page.locator("body").innerText()).slice(0, 480),
          );
          throw e;
        });
      await page.evaluate(() => document.fonts.ready);
      assert.equal(
        await page.locator("html").getAttribute("data-theme"),
        theme,
      );
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        story.id + " overflows",
      );
      if (story.id === "ui-button--demo") {
        const style = await btn("Button").evaluate((el) => {
          const css = getComputedStyle(el);
          return [
            css.height,
            css.paddingInline,
            css.borderRadius,
            css.fontSize,
            css.fontWeight,
            css.boxShadow,
          ];
        });
        assert.deepEqual(style, [
          "40px",
          "10px",
          "10px",
          "14px",
          "500",
          "none",
        ]);
        const icon = await btn("Submit").boundingBox();
        assert.equal(icon.width, 40);
        assert.equal(icon.height, 40);
        assert(
          await page.evaluate(async () => {
            const fonts = await document.fonts.load(
              '500 14px "Geist Variable"',
              "Tiếng Việt",
            );
            return (
              fonts.length > 0 &&
              fonts.every((font) => font.status === "loaded")
            );
          }),
        );
      }
      if (story.id === "core-hiển-thị-dữ-liệu--interactive") {
        const search = page.getByRole("searchbox");
        await btn("Tiết PPCT").click();
        await page.getByRole("cell", { name: "60", exact: true }).waitFor();
        await page.getByRole("checkbox", { name: "Chọn cả trang" }).click();
        await page.getByText("Đã chọn 2 / 4").waitFor();
        await btn("Trang sau").click();
        await page.getByRole("cell", { name: "57", exact: true }).waitFor();
        await search.fill("60");
        await page.getByRole("cell", { name: "60", exact: true }).waitFor();
        assert(
          await page
            .getByRole("checkbox", { name: "Chọn dòng 60" })
            .isChecked(),
        );
        await search.fill("999");
        await page.getByText("Không tìm thấy kết quả.").waitFor();
        await search.clear();
        await btn("Cột").click();
        await page.getByRole("dialog").getByText("Hoạt động").click();
        await page.keyboard.press("Escape");
        assert.equal(await btn("Hoạt động").count(), 0);
      }
      if (story.id.endsWith("--weekly-plan")) {
        await page.getByRole("table").waitFor();
        assert(
          await page
            .getByRole("region", { name: /Lịch dạy lớp/ })
            .evaluate((el) => el.scrollWidth <= el.clientWidth),
        );
        await page.screenshot({
          path: "previews/layout-" + width + ".png",
          fullPage: true,
        });
        await page.getByRole("combobox", { name: "Lớp" }).click();
        await page.getByRole("option", { name: "Lớp 4C2" }).click();
        await page.getByText("Thứ ba · Chiều · Tiết 1").waitFor();
        if (width === 375) {
          await btn("Mở menu").click();
          await page.keyboard.press("Escape");
          await page.getByRole("dialog").waitFor({ state: "hidden" });
          await btn("Mở menu").click();
        }
        await btn("Ghi chú").click();
        await page.getByRole("textbox").fill("Thử ghi chú");
        await btn("Lưu ghi chú").click();
        await btn("Lưu").click();
        await btn("Đóng thông báo").click();
        if (width === 375) await btn("Mở menu").click();
        await btn("Bản đã duyệt").click();
        await btn("Xem lịch báo giảng").click();
        assert.equal(
          await page
            .getByRole("combobox", { name: "Lớp" })
            .locator("[data-slot=select-value]")
            .textContent(),
          "Lớp 4C2",
        );
      }
    }
    assert.deepEqual(errors, []);
    console.log(width, Object.keys(entries).length, "stories OK");
    await page.close();
  }
} finally {
  await browser.close();
}
