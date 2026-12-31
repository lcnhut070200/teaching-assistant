import { chromium } from "playwright";
import assert from "node:assert/strict";
import axe from "axe-core";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [375, 1280]) {
    const page = await browser.newPage({
      viewport: { width, height: 850 },
      locale: "en-US",
    });
    page.setDefaultTimeout(3000);
    await page.addInitScript(axe.source);
    let posts = 0;
    page.on("request", (req) => {
      if (req.method() === "POST") posts++;
    });
    await page.goto("http://127.0.0.1:5188");
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    const errors = page.getByRole("alert");
    const input = (key) => page.locator("#" + key);
    const focus = async (id) =>
      page.waitForFunction((x) => document.activeElement.id === x, id);
    async function checkFooter(file) {
      for (const route of ["terms", "privacy", "licenses"]) {
        await page.locator(`footer a[href="/${route}"]`).waitFor();
      }
      if (width === 1280 && process.argv.includes("--screenshots")) {
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({
          path: import.meta.dirname + "/../docs/user-guide/screenshots/" + file + ".png",
          fullPage: true, animations: "disabled", caret: "hide",
        });
      }
    }
    await input("username").waitFor();
    await checkFooter("01-login");
    assert.equal(await errors.count(), 0);
    await input("username").focus();
    await page.keyboard.press("Tab");
    await input("username-error").waitFor();
    assert.equal(await errors.count(), 1);
    await input("username").fill("teacher");
    await input("username-error").waitFor({ state: "hidden" });
    await click("Đăng nhập");
    await focus("password");
    await click("Đăng ký bằng mã mời");
    await input("code").waitFor();
    await checkFooter("07-register");
    assert.equal(await errors.count(), 0);
    await click("Đăng ký");
    await focus("username");
    assert.equal(await errors.count(), 5);
    assert.equal(posts, 0);
    assert.equal(
      await page.locator("input[aria-invalid=true][aria-describedby]").count(),
      4,
    );
    const issues = await page.evaluate(async () =>
      (
        await axe.run(document.body, {
          runOnly: {
            type: "tag",
            values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
          },
        })
      ).violations.map((v) => v.id),
    );
    assert.deepEqual(issues, []);
    await input("username").fill("test-user");
    await input("password").fill("12345678");
    await page.getByText("Mật khẩu không được chỉ gồm chữ số.").waitFor();
    await input("password").fill("Testing!888");
    await click("Hiện mật khẩu");
    assert.equal(await input("password").getAttribute("type"), "text");
    await input("confirm").fill("wrong");
    await input("code").fill("invalid");
    await click("Đăng ký");
    await focus("confirm");
    await input("confirm").fill("Testing!888");
    await input("confirm-error").waitFor({ state: "hidden" });
    const consent = page.getByRole("checkbox", { name: /Tôi đồng ý/ });
    assert.equal(await consent.isChecked(), false);
    for (const path of ["/terms", "/privacy"]) {
      const link = page.locator('form a[href="' + path + '"]');
      assert.equal(await link.getAttribute("target"), "_blank");
      assert.match(await link.getAttribute("rel"), /noopener/);
    }
    await click("Đăng ký");
    await page.locator("#consent-error").waitFor();
    assert.equal(posts, 0);
    await consent.press("Space");
    await page.locator("#consent-error").waitFor({ state: "hidden" });
    await click("Đăng ký");
    await input("code-error").waitFor();
    await focus("code");
    assert.equal(posts, 1);
    await input("code").fill("changed");
    assert.equal(await errors.count(), 0);
    for (const route of ["terms", "privacy", "licenses"]) {
      await page.goto("http://127.0.0.1:5188/" + route);
      await page.getByRole("heading", {level: 1}).waitFor();
      assert.equal(await page.locator('footer a[href="/terms"]').count(), 0);
    }
    console.log(width, "OK");
  }
} finally {
  await browser.close();
}
