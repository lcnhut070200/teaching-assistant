import assert from "node:assert/strict";
import { chromium } from "playwright";

const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:5188";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  let populated = false;
  let drawn=false;
  await page.route("**/api/**", (route) => {
    const key = new URL(route.request().url()).pathname.split("/").at(-2);
    if(key==="notebook"&&route.request().method()==="POST")drawn=true;
    const data = {
      notebook:{roster:1,students:[{id:1,name:"Bình",code:"001",ready:0,unready:0,bonus:0,history:[],practice:[],exams:[],attendance:"present"}],available:drawn?[]:[1],eligible:1,round:1,pending:drawn?{id:1,student:1,revision:0,note:"",score:null}:null},
      session: { user: "pilot" },
      2026: { year: 2026, firstMonday: "2026-09-07", targets: { "4A": 0 }, homeroomClass:"4A" },
      practice:{sets:[]}, assessments:{assessments:[]}, assignments:{assignments:[]}, activity:{events:[]},homeroom:{enabled:true,students:[{name:"Bình",code:"001",status:"present",summary:{}}],summary:{},from:"2026-09-07",to:"2026-09-13"}, students: { students: populated?[{name:"Bình",code:"001",group:""}]:[], version: 0, canUndo: false },
    };
    return route.fulfill({ json: data[key] ?? {} });
  });
  await page.goto(
    origin + "/students?year=2026&class=4A",
  );
  const list = page.getByRole("tablist", { name: "Quản lý lớp 4A" });
  await list.waitFor();
  const tabs = ["Học sinh", "Sổ theo dõi", "Bài tập", "Thời khóa biểu"];
  assert.equal(await list.getByRole("tab").count(), tabs.length);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 375, 639, 640, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const name of tabs) {
      const tab = list.getByRole("tab", { name, exact: true });
      await tab.click();
      assert.equal(await tab.getAttribute("aria-selected"), "true");
      const metrics = await list.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const tabs = [...el.querySelectorAll('[role="tab"]')];
        return {
          rows: new Set(tabs.map((t) => t.offsetTop)).size,
          contained: tabs.every((t) => {
            const r = t.getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents(t);
            const label = range.getBoundingClientRect();
            return (
              label.top >= r.top &&
              label.bottom <= r.bottom &&
              label.left >= r.left &&
              label.right <= r.right &&
              r.top >= box.top + 2 &&
              r.bottom <= box.bottom - 2 &&
              r.left >= box.left + 2 &&
              r.right <= box.right - 2 &&
              t.scrollWidth <= t.clientWidth
            );
          }),
        };
      });
      assert.deepEqual(
        metrics,
        { rows: width<640?2:1, contained: true },
        width + " " + name,
      );
      if (process.argv.includes("--screenshots") && name === "Học sinh")
        await list.screenshot({ path: ".calendar-review/class-tabs-" + width + ".png" });
    }
  }
  populated=true;
  page.on("pageerror",e=>console.log(e.stack.slice(0,200)));
  await page.goto(origin + "/students?year=2026&class=4A");
  const call=page.getByRole("button",{name:"Gọi học sinh",exact:true});
  await call.waitFor();
  if(process.env.GUIDE) await page.screenshot({path:"../docs/user-guide/screenshots/36-classes.png",fullPage:true});
  await call.click();
  await page.waitForURL(u=>u.searchParams.get("class")==="4A"&&u.searchParams.get("section")==="notebook");
  await page.getByRole("button",{name:"Gọi ngẫu nhiên"}).click();
  await page.getByRole("region",{name:"Trả bài miệng"}).getByText("Bình").waitFor();
  console.log("Class tabs passed at six widths, all four selections");
} finally {
  await browser.close();
}
