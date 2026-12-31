import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({ channel: "chrome" });
try {
  await Promise.all(
    [1920, 375, 768, 320].map(async (width) => {
      const p = await browser.newPage();
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.setDefaultTimeout(3500);
      const targets = { "4A": 4 },
        schedule = [
          [0, 0, 1, "4A"],
          [2, 0, 1, "4A"],
          [3, 0, 1, "4A"],
          [4, 0, 1, "4A"],
        ];
      const data = {
        session: { user: "demo", displayName: "Nguyễn Thị An" },
        2026: {
          year: 2026,
          firstMonday: "2026-09-07",
          targets,
          schedule,
          homeroomClass: "4A",
          filesByGrade: { 4: { ppct: "PPCT.pdf", "unit-7": "Unit 7.pdf" } },
        },
        overview: {
          plans: {
            4: {
              week: 14,
              monday: "2026-12-07",
              saved: true,
              targets,
              schedule,
              notes: "",
              missing: [],
              lessons: [
                [27, 7, 3, 1, 2, 1],
                [28, 7, 3, 3, 4, 2],
                [29, 7, 3, 5, 6, 3],
                [30, 7, 3, 7, 8, 4],
              ],
            },
          },
        },
        homeroom: {
          enabled: true,
          students: [],
          summary: {},
          from: "2026-12-07",
          to: "2026-12-13",
        },
        students: { students: [] },
        activity: { events: [] },
        results: {
          rows: [],
          totalSubmissions: 0,
          average: null,
          highScoreRate: null,
          examCount: 0,
        },
        practice: { sets: [], bank: [] },
        assessments: { items: [] },
      };
      await p.route("**/api/**", (r) =>
        r.fulfill({
          json: data[new URL(r.request().url()).pathname.split("/").at(-2)] ?? {
            items: [],
          },
        }),
      );

      await p.setViewportSize({ width, height: 900 });
      let ref;
      for (const route of [
        "utilities",
        "files",
        "timetable",
        "week",
        "export",
        "paper",
        "homeroom",
        "classes",
        "students",
        "results",
        "practice",
        "assessments",
      ]) {
        await p.goto(
          "http://127.0.0.1:5188/" + route + "?year=2026&week=14&theme=teal",
        );
        await p.locator('[data-slot="page-header"] h1').waitFor();
        await p.evaluate(() => document.fonts.ready);
        await p.waitForTimeout(90);
        const metrics = await p.evaluate(() => {
          const h = document.querySelector('[data-slot="page-header"]');
          const { x, y, width } = h.getBoundingClientRect();
          return [
            x,
            y,
            width,
            document.documentElement.scrollWidth - innerWidth,
            Array.from(document.querySelectorAll("h1")).filter(
              (e) => e.getClientRects().length,
            ).length,
          ];
        });
        assert.equal(await p.locator('a[href="/licenses"]').count(), 0);
        ref ??= metrics;
        assert.deepEqual(
          metrics,
          [...ref.slice(0, 3), 0, 1],
          route + width + " " + metrics + " " + errors,
        );
        if (
          process.env.GUIDE &&
          width === 1920 &&
          ["utilities", "files", "timetable"].includes(route)
        )
          await p.screenshot({
            path:
              import.meta.dirname + "/../docs/user-guide/screenshots/" +
              {
                utilities: "39-utilities",
                files: "05-materials",
                timetable: "35-schedule",
              }[route] +
              ".png",
            animations: "disabled",
            fullPage: true,
          });
        if (route === "files") {
          await p.getByRole("button", { name: "Về Tiện ích" }).click();
          await p.waitForURL(
            (u) =>
              u.pathname === "/utilities" &&
              u.searchParams.get("week") === "14",
          );
        }
      }
      console.log(width, ref);
      assert.deepEqual(errors, []);
    }),
  );
} finally {
  await browser.close();
}
