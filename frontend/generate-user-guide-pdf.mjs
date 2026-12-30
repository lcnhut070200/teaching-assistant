#!/usr/bin/env node
/** Build the Vietnamese user guide as a print-ready PDF.
 *
 * Usage:
 *   node frontend/generate-user-guide-pdf.mjs
 *   node frontend/generate-user-guide-pdf.mjs --output /tmp/user-guide.pdf
 *
 * Requires Google Chrome, frontend npm dependencies and Python Markdown
 * (python3 -m pip install Markdown). Set PYTHON to select an interpreter.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { chromium } from "playwright";

const docs = resolve(import.meta.dirname, "../docs");
const { values } = parseArgs({ options: { output: { type: "string" } } });
const output = resolve(values.output ?? join(docs, "USER-GUIDE-VI.pdf"));
if (!output.endsWith(".pdf")) throw new Error("Output must be a PDF path");
const source = readFileSync(join(docs, "USER-GUIDE-VI.md"), "utf8");
if (!source.trim()) throw new Error("Guide is empty");
const body = execFileSync(
  process.env.PYTHON || "python3",
  [
    "-c",
    "import markdown, sys; print(markdown.markdown(sys.stdin.read(), extensions=['tables', 'fenced_code']))",
  ],
  { input: source, encoding: "utf8" },
);

const temp = mkdtempSync(join(tmpdir(), "teaching-assistant-guide-"));
const html = join(temp, "guide.html");
const css = `
@page { size: A4; margin: 15mm }
body { font: 11.2pt/1.48 Arial, sans-serif; color: #183047; margin: 0 }
h1 { font-size: 22pt; margin: 0 0 10pt }
h2 { break-before: page; color: #154673; border-bottom: 2px solid #268575; font-size: 17pt; padding-bottom: 10px; margin: 0 0 16px }
h2:first-of-type { break-before: auto }
h3 { color: #154673; break-after: avoid }
img { max-width: 100%; max-height: 145mm; display: block; margin: auto; border: 1px solid #dde5ef; object-fit: contain }
li { margin: 4px 0 }
blockquote { margin: 10px 0; background: #e8f5f2; padding: 8px 12px; border-left: 4px solid #268575 }
blockquote p { margin: 0 }
table { border-collapse: collapse; width: 100% }
td, th { padding: 10px; border: 1px solid #b2ced9; text-align: left }
th { background: #e8f5f2 }
a { color: #156299 }
code { font-family: ui-monospace, monospace; font-size: .9em }
`;
const browser = await chromium.launch({ channel: "chrome" });
try {
  writeFileSync(
    html,
    `<!doctype html><html lang="vi"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src file:; style-src 'unsafe-inline'"><title>Hướng dẫn sử dụng Teaching Assistant</title><base href="${pathToFileURL(docs + "/").href}"><style>${css}</style>${body}`,
  );

  const page = await browser.newPage({
    viewport: { width: 1200, height: 900 },
  });
  await page.goto(pathToFileURL(html).href, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  const count = await page.evaluate(async () => {
    const images = Array.from(document.images);
    if (!images.length) throw new Error("No guide screenshots found");
    for (const image of images) {
      if (!image.naturalWidth)
        throw new Error("Missing screenshot " + image.src);
      await image.decode();
    }
    return images.length;
  });
  await page.pdf({
    path: output,
    format: "A4",
    printBackground: true,
    preferCSSPageSize: true,
  });
  console.log(`Wrote ${output} with ${count} screenshots`);
} finally {
  await browser.close();
  rmSync(temp, { recursive: true, force: true });
}
