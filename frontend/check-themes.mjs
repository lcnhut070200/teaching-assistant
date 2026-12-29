import { chromium } from "playwright";
import assert from "node:assert/strict";
import axe from "axe-core";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  await page.addInitScript(axe.source);
  for (const [theme, expected] of Object.entries({
    light: "#b70010",
    dark: "#ffa7a4",
  })) {
    await page.goto(
      "http://127.0.0.1:6006/iframe.html?viewMode=story&id=ui-badge--variants&globals=theme:" +
        theme,
    );
    const badge = page.getByText("Destructive", { exact: true });
    await badge.waitFor({ timeout: 5000 });
    await page.evaluate(() => document.fonts.ready);
    const [metrics, contrast] = await badge.evaluate(async (el) => {
      const s = getComputedStyle(el);
      const report = await window.axe.run(el, { runOnly: ["color-contrast"] });
      const result = [...report.passes, ...report.violations][0];
      return [
        [
          s.borderRadius,
          s.padding,
          s.fontSize,
          s.lineHeight,
          s.fontWeight,
          s.height,
          s.boxShadow,
        ],
        result.nodes[0].any[0].data,
      ];
    });
    assert.deepEqual(metrics, [
      "26px",
      "2px 8px",
      "12px",
      "16px",
      "500",
      "20px",
      "none",
    ]);
    assert.equal(contrast.fgColor, expected);
    assert(contrast.contrastRatio >= 4.5);
    assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
    const swatches = await page.evaluate(() => {
      const styles = getComputedStyle(document.documentElement);
      const ctx = document.createElement("canvas").getContext("2d");
      function luminance(token) {
        const color = styles.getPropertyValue("--" + token).trim();
        if (!color || !CSS.supports("color", color))
          throw Error("Missing color " + token);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data, (n) => {
          const c = n / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      }
      function ratio(a, b) {
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      }
      return [
        "success",
        "warning",
        "error",
        "info",
        "lesson-regular",
        "lesson-review",
        "lesson-activity",
        "lesson-exam",
        "lesson-correction",
        "lesson-reserve",
        "lesson-holiday",
        "lesson-issue",
        "lesson-unknown",
      ].map((name) => {
        const bg = luminance(name + "-bg");
        return {
          name,
          text: ratio(bg, luminance(name + "-fg")),
          edge: ratio(bg, luminance(name + "-border")),
        };
      });
    });
    for (const { name, text, edge } of swatches) {
      assert(text >= 4.5, theme + " " + name + " text " + text);
      assert(edge >= 3, theme + " " + name + " edge " + edge);
    }
    console.log(
      theme,
      "minimum text and border ratios",
      Math.min(...swatches.map((s) => s.text)),
      Math.min(...swatches.map((s) => s.edge)),
    );
    console.log(
      theme,
      contrast.fgColor,
      contrast.bgColor,
      contrast.contrastRatio,
    );
  }
} finally {
  await browser.close();
}
