import assert from "node:assert/strict";
import { chromium } from "playwright";
import { resolve } from "node:path";
const browser = await chromium.launch({ channel: "chrome" });
const root = "http://127.0.0.1:5188/";
try {
  for (const width of [320, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 840 } });
    page.setDefaultTimeout(4000);
    const questions = [
      "Chọn từ có nghĩa là quả táo.",
      "Chọn từ có nghĩa là quyển sách.",
    ].map((prompt, i) => ({
      prompt,
      id: i + 1,
      kind: "single_choice",
      points: 1,
      options: ["Apple", "Book", "Orange", "Chair"].map((text, j) => ({
        id: j + 1,
        text,
      })),
    }));
    const exam = {
      id: 2,
      title: "Kiểm tra từ vựng",
      status: "published",
      durationMinutes: 45,
    };
    let failed = false;
    await page.route("**/api/**", async (r) => {
      const req = r.request();
      const path = new URL(req.url()).pathname;
      if (path.endsWith("/session/")) return r.fulfill({ json: {} });
      const form = await new Response(req.postDataBuffer(), {
        headers: { "content-type": req.headers()["content-type"] },
      }).formData();
      if (form.get("token") === "revoked")
        return r.fulfill({
          status: 403,
          json: { error: "Liên kết cá nhân không còn hiệu lực." },
        });
      if (path.endsWith("/work/")) {
        if (failed) {
          failed = false;
          return r.abort();
        }
        return r.fulfill({ json: { classCode: "4A", assignments: [] } });
      }
      if (path.endsWith("/shared-exam/")) return r.fulfill({ json: exam });
      if (path.endsWith("/practice-attempts/"))
        return r.fulfill({
          json: {
            sets: [{ ...exam, id: 3, title: "Ôn tập từ vựng", questions }],
          },
        });
      const started = form.get("action") !== "read";
      return r.fulfill({
        json: {
          assessments: [
            {
              ...exam,
              ...(started
                ? {
                    questions,
                    attempt: {
                      status:
                        form.get("action") === "submit"
                          ? "submitted"
                          : "in_progress",
                      answers: JSON.parse(form.get("answers") || "[]"),
                      attemptNo: 1,
                      endsAt: new Date(Date.now() + 2700000).toISOString(),
                    },
                  }
                : {}),
            },
          ],
        },
      });
    });
    const shot = async (name) => {
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        name,
      );
      if (width === 1280 && process.argv.includes("--screenshots"))
        await page
          .locator("main")
          .screenshot({
            path: resolve(
              import.meta.dirname,
              "../docs/user-guide/screenshots/" + name + ".png",
            ),
            animations: "disabled",
          });
    };
    for (const hash of [
      "join=demo&practice=3",
      "join=demo&focus=2",
      "exam=demo",
    ]) {
      const practice = hash.includes("practice");
      failed = practice;
      await page.goto(root + "#" + hash);
      const button = (name) => page.getByRole("button", { name, exact: true });
      if (failed) await button("Thử tải lại").click();
      const field = page.getByLabel("Liên kết cá nhân của em");
      await field.waitFor();
      if (practice) await shot("student-entry");
      const enter = async (value) => {
        await field.fill(value);
        await button(practice ? "Vào ôn tập" : "Vào đề thi").click();
      };
      for (const [value, msg] of [
        ["abc", "toàn bộ"],
        ["https://example.org/#join=demo&token=test", "trang khác"],
        [root + "#join=demo", "Đây là liên kết chung"],
        ...(hash.startsWith("join")
          ? [[root + "#join=other&token=test", "lớp khác"]]
          : []),
      ]) {
        await enter(value);
        await page.getByRole("alert").getByText(new RegExp(msg)).waitFor();
      }
      await enter(root + "#join=demo&token=revoked");
      await page.getByText("Liên kết cá nhân không còn hiệu lực.").waitFor();
      await enter(
        root + "#join=demo&token=valid" + (practice ? "&practice=99" : ""),
      );
      if (practice) {
        await page.getByText(/Câu 1 \/ 2/).waitFor();
        await shot("student-practice");
      } else {
        await button("Bắt đầu làm bài").click();
        const first = page.getByRole("group", { name: "Câu 1", exact: true });
        await first.getByText("Book", { exact: true }).click();
        await first.getByText("Apple", { exact: true }).click();
        assert.equal(
          await first.getByRole("radio", { checked: true }).count(),
          1,
        );
        assert(await first.getByRole("radio", { name: "Apple" }).isChecked());
        await page.getByRole("timer").waitFor();
        await page.getByText("Đã lưu bản nháp.").waitFor();
        await shot("12-attempt");
        await button("Nộp bài kiểm tra").click();
        await page.getByText(/Em còn 1 câu/).waitFor();
        await button("Quay lại").click();
        await button("Nộp bài kiểm tra").click();
        await button("Xác nhận nộp").click();
        await page.getByText("Đã nộp bài kiểm tra").waitFor();
      }
    }
    await page.close();
    console.log(
      "Student entry, invalid links, recovery and exam submission passed",
      width,
    );
  }
} finally {
  await browser.close();
}
