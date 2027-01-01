import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [320, 375, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 840 } });
    page.setDefaultTimeout(5000);
    await page.route("**/api/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith("/session/"))
        return route.fulfill({
          json: { user: null },
          headers: { "Set-Cookie": "csrftoken=test; Path=/" },
        });
      if (path.endsWith("/work/"))
        return route.fulfill({
          json: {
            classCode: "4A",
            assignments: [{ id: 1, title: "Bài đọc", prompt: "Nội dung" }],
          },
        });
      const questions = [
        "Quả táo trong tiếng Anh là gì?",
        "Chọn hai từ chỉ trái cây.",
      ].map((prompt, i) => ({
        id: i + 1,
        kind: i ? "multiple_choice" : "single_choice",
        prompt,
        points: 1,
        options: ["Apple", "Orange", "Book", "Chair"].map((text, j) => ({
          id: j + 1,
          text,
        })),
      }));
      if (path.endsWith("/attempts/"))
        return route.fulfill({
          json: {
            assessments: [
              {
                id: 2,
                title: "Bài kiểm tra",
                instructions: "",
                status: "published",
                questions,
                attempt: { status: "in_progress", attemptNo: 1, answers: [] },
                clockOffset: 0,
              },
            ],
            serverNow: new Date().toISOString(),
          },
        });
      if (path.endsWith("/practice-attempts/")) {
        const req = route.request();
        const form = await new Response(req.postDataBuffer(), {
          headers: { "Content-Type": req.headers()["content-type"] },
        }).formData();
        if (form.get("action") === "check") {
          const [{ question, selected }] = JSON.parse(form.get("answers"));
          const correctOptions = question === 1 ? [1] : [1, 2];
          return route.fulfill({
            json: {
              checked: {
                question,
                correctOptions,
                correct:
                  JSON.stringify(selected) === JSON.stringify(correctOptions),
                explanation: question === 1 ? "Apple có nghĩa là quả táo." : "",
              },
            },
          });
        }
        return route.fulfill({
          json: {
            sets: [
              {
                id: 3,
                title: "Bài ôn",
                instructions: "",
                status: "published",
                dueAt: null,
                questions,
                attempts: 0,
              },
            ],
          },
        });
      }
      return route.fulfill({ json: {} });
    });
    await page.goto("http://127.0.0.1:5188/#join=demo&token=student");
    await page.getByRole("tab", { name: /Bài tập/ }).click();
    await page.getByText("Bài đọc", { exact: true }).waitFor();
    assert.equal(await page.getByText("Bài đọc", { exact: true }).count(), 1);
    if (width === 1280) {
      await page.getByLabel("Tiến độ học tập").getByText("Tổng bài").waitFor();
      assert.equal(
        await page
          .getByRole("progressbar", { name: "Tỷ lệ hoàn thành" })
          .getAttribute("aria-valuenow"),
        "0",
      );
    }
    await page.getByRole("tab", { name: /Đề thi/ }).click();
    await page.getByText("Bài kiểm tra", { exact: true }).waitFor();
    assert.equal(await page.getByText("Bài đọc", { exact: true }).count(), 0);
    assert.equal(
      await page.getByText("Bài kiểm tra", { exact: true }).count(),
      1,
    );
    await page.getByRole("link", { name: "Tiếp tục", exact: true }).click();
    const next = page.getByRole("button", { name: "Câu tiếp theo" });
    await next.waitFor();
    assert.equal(await page.getByText("Chọn hai từ chỉ trái cây.").count(), 0);
    const apple = page.getByRole("radio", { name: "Apple" });
    await apple.click();
    await next.click();
    await page.getByText("Câu 2 / 2", { exact: false }).waitFor();
    assert.equal(await apple.count(), 0);
    assert.equal(await page.getByText("Kiểm tra đáp án").count(), 0);
    await page.getByRole("button", { name: "Câu trước" }).click();
    assert(await apple.isChecked());
    await page.getByRole("button", { name: "Đến câu 2, chưa trả lời" }).click();
    await page.getByText("Chọn hai từ chỉ trái cây.").waitFor();
    await page.getByRole("link", { name: /Danh sách đề thi/ }).click();
    await page.getByRole("tab", { name: /Ôn tập/ }).click();
    await page.getByText("Bài ôn", { exact: true }).waitFor();
    assert.equal(
      await page.getByText("Bài kiểm tra", { exact: true }).count(),
      0,
    );
    assert.equal(await page.getByText("Bài ôn", { exact: true }).count(), 1);
    const shot = async (name) => {
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        name + " " + width,
      );
      if (width === 1280 && process.argv.includes("--screenshots"))
        await page.locator("main").screenshot({
          path: "docs/user-guide/screenshots/" + name + ".png",
          animations: "disabled",
        });
    };
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    await shot("student-categories");
    await page.getByRole("link", { name: "Làm bài" }).click();
    await page.getByText("Câu 1 / 2", { exact: false }).waitFor();
    assert.equal(await page.getByRole("tab").count(), 0);
    assert.equal(await page.getByText("Chọn hai từ chỉ trái cây.").count(), 0);
    await page.getByRole("radio", { name: "Book" }).click();
    await click("Kiểm tra đáp án");
    await page.getByText("Chưa chính xác", { exact: true }).waitFor();
    await shot("student-feedback");
    await click("Câu tiếp theo");
    await page.getByRole("checkbox", { name: "Apple" }).click();
    await page.getByRole("checkbox", { name: "Orange" }).click();
    await click("Kiểm tra đáp án");
    await page.getByText("Chính xác", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Nộp lượt luyện tập" }).waitFor();
    await shot("student-correct");
    await page.goBack();
    await page.getByText("Bài ôn", { exact: true }).waitFor();
    await page.close();
    console.log("Student sections and two questions passed", width);
  }
} finally {
  await browser.close();
}
