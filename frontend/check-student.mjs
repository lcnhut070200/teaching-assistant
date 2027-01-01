import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const root = process.env.BASE_URL ?? "http://127.0.0.1:5188/";
  for (const width of [375, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 820 } });
    page.setDefaultTimeout(6000);
    let answer = "My old answer";
    const requests = [];
    page.on("request", (request) => requests.push(request.url()));
    await page.route("**/api/session/", (route) =>
      route.fulfill({
        json: { user: null },
        headers: { "Set-Cookie": "csrftoken=test; Path=/" },
      }),
    );
    await page.route("**/api/practice-attempts/", (route) =>
      route.fulfill({ json: { sets: [] } }),
    );
    await page.route("**/api/attempts/", (route) =>
      route.fulfill({ json: { assessments: [] } }),
    );
    await page.route("**/api/work/", async (route) => {
      const request = route.request();
      const form = await new Response(request.postDataBuffer(), {
        headers: { "Content-Type": request.headers()["content-type"] },
      }).formData();
      const invalid =
        form.get("join") !== "fake-class" ||
        request.headers()["x-csrftoken"] !== "test";
      if (invalid || form.get("token") === "revoked")
        return route.fulfill({
          status: 403,
          json: { error: "Liên kết hết hạn" },
        });
      const personal = form.get("token") === "fake-student";
      if (personal && form.get("action") === "submit")
        answer = form.get("answer");
      return route.fulfill({
        json: {
          classCode: "4A",
          assignments: [
            {
              id: 1,
              title: "Lesson 1",
              prompt: "Say hello",
              ...(personal ? { answer } : {}),
            },
            { id: 2, title: "Lesson 2", prompt: "Say goodbye" },
          ],
        },
      });
    });
    await page.goto(root + "#join=fake-class");
    await page.getByText("Say hello").waitFor();
    assert.equal(await page.getByRole("textbox").count(), 0);
    await page.route("**/api/work/", (route) => route.abort(), { times: 1 });
    await page.goto(root + "#join=fake-class&token=fake-student");
    await page.getByRole("button", { name: "Thử tải lại" }).press("Enter");
    await page.getByText("Lớp 4A").waitFor();
    const box = page.locator("#answer-1");
    await box.waitFor();
    assert.equal(await box.inputValue(), answer);
    if (width === 1280 && process.argv.includes("--screenshots")) {
      await page.evaluate(() => document.fonts.ready);
      await page.locator("main").screenshot({
        path: new URL(
          "../docs/user-guide/screenshots/04-student.png",
          import.meta.url,
        ).pathname,
      });
    }
    await page.locator("#answer-2").fill("draft");
    await box.fill("hello");
    await page.getByRole("button", { name: "Cập nhật bài nộp" }).click();
    await page.getByText("Đã nộp bài", { exact: true }).waitFor();
    assert.equal(answer, "hello");
    assert.equal(await page.locator("#answer-2").inputValue(), "draft");
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.getByRole("button", { name: "Nộp bài", exact: true }).click();
    await page
      .locator('[aria-label="Tiến độ học tập"]')
      .getByText("Đã nộp")
      .locator("..")
      .getByText("2")
      .waitFor();
    let saves = 0;
    const draft = {
      id: 2,
      title: "Test",
      status: "published",
      questions: [1, 2].map((id) => ({
        id,
        prompt: "Question " + id,
        kind: "short_text",
        points: 1,
        options: [],
      })),
      attempt: { attemptNo: 1, status: "in_progress", answers: [] },
    };
    await page.route("**/api/attempts/", async (route) => {
      const req = route.request();
      const form = await new Response(req.postDataBuffer(), {
        headers: { "content-type": req.headers()["content-type"] },
      }).formData();
      if (form.get("action") === "save") {
        saves++;
        draft.attempt.answers = JSON.parse(form.get("answers"));
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
      await route.fulfill({ json: { assessments: [draft] } });
    });
    await page.reload();
    await page.getByRole("link",{name:"Tiếp tục",exact:true}).click();
    await page
      .getByRole("heading", { name: "Đề thi" })
      .waitFor();
    await page.getByRole("button", { name: /Đến câu 2/ }).press("Enter");
    await page.getByRole("group", { name: "Câu 2", exact: true })
      .and(page.locator(":focus")).waitFor();
    const response = page.getByRole("textbox", { name: "Câu 2" });
    const warn = () =>
      page.evaluate(
        () =>
          !window.dispatchEvent(
            new Event("beforeunload", { cancelable: true }),
          ),
      );
    await response.fill("Draft");
    assert(await warn());
    await page.getByText(/Đang lưu…/).waitFor();
    await response.fill("Draft 2");
    await page.getByText("Đã lưu bản nháp.").waitFor();
    assert.equal(draft.attempt.answers[0].response, "Draft 2");
    assert.equal(saves, 2);
    assert.equal(await warn(), false);
    await page.reload();
    await page.getByRole("textbox", { name: "Câu 1" }).waitFor();
    await page.getByRole("button", { name: /Đến câu 2/ }).click();
    await response.waitFor();
    assert.equal(await response.inputValue(), "Draft 2");
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.waitForTimeout(1400);
    assert.equal(saves, 2);
    await page.goto(root + "#join=fake-class&token=revoked");
    await page.getByText("Liên kết hết hạn").waitFor();
    assert.equal(await page.getByRole("textbox").count(), 0);
    assert(
      !requests.some(
        (url) => url.includes("fake-class") || url.includes("fake-student"),
      ),
    );
    await page.close();
  }
  console.log("Student links and answer editing passed");
} finally {
  await browser.close();
}
