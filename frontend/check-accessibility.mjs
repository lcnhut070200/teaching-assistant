import { chromium } from "playwright";
import axe from "axe-core";
import assert from "node:assert/strict";
const root = "http://127.0.0.1:6006/";
const { entries } = await (await fetch(root + "index.json")).json();
const browser = await chromium.launch({ channel: "chrome" });
let failures = 0;
try {
  await Promise.all(
    [
      [320, "light"],
      [1280, "dark"],
    ].map(async ([width, theme]) => {
      const page = await browser.newPage({
        viewport: { width, height: 800 },
        locale: "vi-VN",
      });
      page.setDefaultTimeout(6000);
      await page.addInitScript(axe.source);
      for (const story of Object.values(entries)) {
        const id = story.id;
        await page.goto(
          root +
            "iframe.html?viewMode=story&globals=theme:" +
            theme +
            "&id=" +
            encodeURIComponent(id),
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
        const audit = async () => {
          const result = await page.evaluate(async () => {
            const report = await window.axe.run(document.body, {
              runOnly: {
                type: "tag",
                values: [
                  "wcag2a",
                  "wcag2aa",
                  "wcag21a",
                  "wcag21aa",
                  "wcag22aa",
                ],
              },
              resultTypes: ["violations"],
            });
            return report.violations.flatMap((v) =>
              v.nodes.map((node) => [
                v.id,
                node.html.slice(0, 135),
                node.failureSummary,
              ]),
            );
          });
          if (
            await page.evaluate(
              () => document.documentElement.scrollWidth > innerWidth,
            )
          )
            result.push(["overflow"]);
          // Base UI focus guards redirect Tab. Report each occurrence, and
          // separately verify focus movement below. Strict mode fails on them too.
          const guards = result.filter(
            ([rule, html]) =>
              id === "ui-select--default" &&
              rule === "aria-hidden-focus" &&
              html.includes("data-base-ui-focus-guard="),
          );
          if (guards.length)
            console.warn(
              width,
              id,
              "aria-hidden-focus: Base UI focus guards",
              guards.length,
            );
          if (result.length > (process.env.STRICT_AXE ? 0 : guards.length)) {
            failures++;
            console.log(width, id, JSON.stringify(result));
          }
        };
        if (id === "core-phản-hồi--confirmation") {
          await page
            .locator('[data-slot="toast"]')
            .waitFor({ state: "attached" });
          await page
            .locator('[data-slot="toast"]')
            .waitFor({ state: "detached" });
        }
        await audit();
        const key = (key) => page.keyboard.press(key);
        const focus = async (control) => {
          await key("Tab");
          assert(
            await control.evaluate(
              (el) =>
                el === document.activeElement && el.matches(":focus-visible"),
            ),
            id + " keyboard focus",
          );
        };
        const slot = (name) => page.locator('[data-slot="' + name + '"]');
        const button = page.getByRole("button").first();
        const css = (control, attr) =>
          control.evaluate((el, k) => getComputedStyle(el)[k], attr);
        const settled = () =>
          page.evaluate(() =>
            Promise.all(
              document
                .getAnimations()
                .filter((a) => a.effect?.getTiming().iterations === 1)
                .map((a) => a.finished.catch(() => {})),
            ),
          );
        if (id.startsWith("ui-tabs--")) {
          const vertical = id.endsWith("vertical");
          const tabs = page.getByRole("tab");
          assert.equal(
            await css(slot("tabs-list"), "flexDirection"),
            vertical ? "column" : "row",
          );
          await focus(tabs.first());
          await key(vertical ? "ArrowDown" : "ArrowRight");
          await page.getByText("4 giáo án dùng chung.").waitFor();
          assert.equal(await tabs.last().getAttribute("aria-selected"), "true");
          await settled();
          if (!vertical)
            assert.notEqual(
              await css(tabs.last(), "backgroundColor"),
              await css(tabs.first(), "backgroundColor"),
            );
        }
        if (id.startsWith("ui-separator--")) {
          const box = await slot("separator").boundingBox();
          assert(box && box.height > 0 && box.width > 0, id);
        }
        if (id === "ui-checkbox--default") {
          const cb = page.getByRole("checkbox");
          const bg = await css(cb, "backgroundColor");
          await focus(cb);
          await key("Space");
          await settled();
          assert(await cb.isChecked());
          assert.notEqual(await css(cb, "backgroundColor"), bg);
        }
        if (id === "core-tài-liệu--processing") {
          assert.equal(
            await css(page.locator("input[type=file]"), "opacity"),
            "0",
          );
          assert(await page.locator("input[type=file]").isDisabled());
        }
        if (id === "ui-button--outline") {
          const bg = await css(button, "backgroundColor");
          await button.hover();
          await settled();
          assert.notEqual(await css(button, "backgroundColor"), bg);
          await focus(button);
          await settled();
          assert.notEqual(await css(button, "boxShadow"), "none");
        }
        if (id === "ui-button--loading") {
          assert(await button.isDisabled());
          assert.equal(await button.getAttribute("aria-busy"), "true");
        }
        if (
          [
            "ui-dialog--confirmation",
            "ui-sheet--sides",
            "ui-popover--details",
            "ui-tooltip--help",
            "ui-select--default",
          ].includes(id)
        ) {
          const select = id.startsWith("ui-select");
          const tip = id.startsWith("ui-tooltip");
          const trigger = select ? page.getByRole("combobox") : button;
          await focus(trigger);
          if (!tip) await key("Enter");
          const overlay = page.getByRole(
            select ? "listbox" : tip ? "tooltip" : "dialog",
          );
          await overlay.waitFor();
          await page.evaluate(
            () =>
              new Promise((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(resolve)),
              ),
          );
          await settled();
          const box = await overlay.boundingBox();
          assert(
            box.x >= -1 && box.x + box.width <= width + 1,
            id + " horizontal bounds",
          );
          if (tip)
            assert.equal(
              await trigger.getAttribute("aria-describedby"),
              await overlay.getAttribute("id"),
            );
          if (!tip && !select)
            assert.match(await overlay.ariaSnapshot(), /dialog ".+"/);
          if (select) {
            await key("ArrowDown");
            assert(
              await overlay.evaluate((el) =>
                el.contains(document.activeElement),
              ),
            );
          }
          await audit();
          await key("Escape");
          await overlay.waitFor({ state: "hidden" });
          await page.waitForFunction(
            (el) => document.activeElement === el,
            await trigger.elementHandle(),
          );
        }
        if (id === "ui-select--default") {
          await key("Enter");
          await page.locator('[role="option"]:focus').waitFor();
          await settled();
          await key("Tab");
          await page.getByRole("listbox").waitFor({ state: "hidden" });
          assert(
            await page
              .getByRole("combobox")
              .evaluate((el) => el === document.activeElement),
          );
        }
        if (id === "core-phản-hồi--error-message") {
          await page.emulateMedia({
            colorScheme: theme === "light" ? "dark" : "light",
          });
          await button.click();
          await slot("toast-description").waitFor();
          await page
            .locator("[data-slot=toast]:not([data-starting-style])")
            .waitFor();
          await settled();
          await audit();
          await slot("toast").screenshot({
            path:
              "previews/toast-accessible" +
              (theme === "dark" ? "-dark" : "") +
              ".png",
          });
          await page.getByRole("button", { name: "Đóng thông báo" }).click();
          await slot("toast").waitFor({ state: "hidden" });
        }
        if (process.env.REVIEW_IMAGES)
          await page.screenshot({
            path: process.env.REVIEW_IMAGES + "/" + width + "-" + id + ".png",
          });
      }
      console.log(width, Object.keys(entries).length, "stories");
      await page.close();
    }),
  );
  assert.equal(failures, 0);
} finally {
  await browser.close();
}
