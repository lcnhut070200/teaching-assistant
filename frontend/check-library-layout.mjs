import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser=await chromium.launch({channel:"chrome"});
try{
const page=await browser.newPage();
page.setDefaultTimeout(5000);
const sets=["Ôn từ vựng","Bài đọc"].map((title,i)=>({title,sortTime:i+1,id:10-i,status:i?"published":"closed",classCode:"2A1",mode:"practice",attempts:2,total:9,submitted:1,questions:[{},{}]}));
await page.route("**/api/**",r=>r.fulfill({json:({session:{user:"demo"},2026:{year:2026,targets:{"2A1":0}},practice:{sets,bank:[]},assessments:{items:sets.map(x=>({...x,questions:2,durationMinutes:45}))}})[new URL(r.request().url()).pathname.split("/").at(-2)]??{}}));
for(const width of [320,375,768,1440]){
await page.setViewportSize({width,height:960});
for(const route of ["practice","assessments"]){
await page.goto("http://127.0.0.1:5188/"+route+"?year=2026&class=2A1");
const title=page.getByRole("heading",{level:2}).filter({hasText:/Bài đọc|Ôn từ vựng/}).first();
await title.waitFor();
assert.equal(await title.innerText(),"Bài đọc");
assert.equal(await page.getByText("Chưa có đề theo mẫu?").count(),0);
assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),route+width);
await page.screenshot({path:"/tmp/lib-"+route+width+".png",fullPage:true,animations:"disabled"});
await page.getByLabel("Sắp xếp đề",{exact:true}).click();
await page.getByRole("option",{name:"Cũ nhất"}).click();
assert.equal(await title.innerText(),"Ôn từ vựng");
await page.getByPlaceholder("Tìm theo tên đề…").fill("abc123");
await page.getByText("Đang lọc theo 2 tiêu chí").waitFor();
await page.getByRole("button",{name:"Xóa tất cả bộ lọc"}).click();
await title.waitFor();
assert.equal(await page.getByPlaceholder("Tìm theo tên đề…").inputValue(),"");
console.log(route,width,"passed");
}
}
sets.length = 0;
for (const route of ["practice", "assessments"]) {
  await page.goto("http://127.0.0.1:5188/"+route+"?year=2026");
  const kind = route === "practice" ? "practice" : "exams";
  await page.locator('[data-slot="empty"][data-kind="'+kind+'"]').waitFor();
  assert.equal(await page.getByPlaceholder("Tìm theo tên đề…").count(), 0);
  assert.equal(await page.getByLabel("Sắp xếp đề", {exact:true}).count(), 0);
}
} finally {await browser.close()}
