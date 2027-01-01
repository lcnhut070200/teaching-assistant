// Run with ./dev on the same disposable local pilot database.
// POSTGRES_DB=ta_pilot_1798604284 node frontend/check-assessments.mjs [--screenshots]
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";

const db = "ta_pilot_1798604284";
if (
  process.env.POSTGRES_DB !== db ||
  process.env.PGHOSTADDR ||
  process.env.PGSERVICE
)
  throw new Error("Only the local pilot database is supported.");

const root = resolve(import.meta.dirname, "..");
const origin = "http://127.0.0.1:5188/";
const username = "pilot_" + randomUUID().slice(0, 12);
const password = randomUUID();
function django(script) {
  execFileSync(
    resolve(root, ".venv/bin/python"),
    [
      "backend/manage.py",
      "shell",
      "-c",
      `
import os
from django.contrib.auth import get_user_model
from django.conf import settings
from django.db import connection, transaction
from plans.models import AcademicYear, StudentRoster
from secrets import token_urlsafe

if not settings.DEBUG or connection.settings_dict["NAME"] != "${db}" or connection.settings_dict["HOST"]:
    raise RuntimeError("Expected a local development database")
with connection.cursor() as cursor:
    cursor.execute("SELECT current_database(), inet_server_addr()")
    if cursor.fetchone() != ("${db}", None):
        raise RuntimeError("Expected the pilot database over a Unix socket")
User = get_user_model()
name = os.environ["PILOT_USERNAME"]
${script}
`,
    ],
    {
      cwd: root,
      env: {
        ...process.env,
        PGHOST: "",
        PILOT_USERNAME: username,
        PILOT_PASSWORD: password,
      },
    },
  );
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
async function capture(page, locator) {
  await page.evaluate(() => document.fonts.ready);
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  return locator.screenshot({ animations: "disabled", caret: "hide" });
}

django(`
with transaction.atomic():
    teacher = User.objects.create_user(username=name, password=os.environ["PILOT_PASSWORD"])

`);

let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const teacher = await browser.newPage({
    viewport: { width: 1150, height: 980 },
  });
  teacher.setDefaultTimeout(9000);
  await teacher.addInitScript(()=>localStorage.setItem("teaching.theme","teal"));
  await teacher.goto(origin + "?year=2026&step=assessments");
  await teacher.locator("#username").fill(username);
  await teacher.locator("#password").fill(password);
  await button(teacher, "Đăng nhập").click();

  const title = "Unit 3 – My school";
  const prompt = "Where do you read books?";
  const answer = "In the library.";
  const form = teacher
    .locator("form")
    .filter({ has: teacher.locator("#assessment-title") });
  await button(teacher, "Soạn đề thủ công").click();
  assert.equal(await teacher.getByLabel("Lớp nhận đề").count(),0);
  await form.locator("#assessment-title").fill("Nháp trước khi tạo lớp");
  async function pair(n){
    if(!process.env.PAIR_DIR)return;
    const size=teacher.viewportSize();
    await teacher.setViewportSize({width:1440,height:960});
    await teacher.evaluate(()=>window.scrollTo(0,0));
    await teacher.mouse.move(0,0);
    await teacher.waitForTimeout(350);
    await teacher.screenshot({path:resolve(process.env.PAIR_DIR,"t"+n+".png"),fullPage:true,animations:"disabled",caret:"hide"});
    await teacher.setViewportSize(size);
  }
  await pair(1);
  const setup = await capture(teacher,form);
  await teacher.setViewportSize({width:375,height:810});
  assert(await teacher.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"Mobile layout overflow");
  await teacher.setViewportSize({width:1150,height:980});
  await button(form, "Lưu bản nháp").click();
  const draft = teacher.locator("article").filter({ hasText:"Nháp trước khi tạo lớp" });
  await button(draft, "Mở cho học sinh").click();
  await draft.getByText("Đề đã được lưu riêng").waitFor();
  await teacher.reload();
  await button(draft,"Soạn câu hỏi").click();
  await teacher.waitForURL(/assessments\/\d+\/edit/);
  await teacher.goBack();
  await button(draft,"Soạn câu hỏi").waitFor();
  await teacher.goForward();
  await form.locator("#assessment-title").waitFor();
  await teacher.evaluate(()=>{let value="";Object.defineProperty(navigator,"clipboard",{value:{writeText:async text=>{value=text},readText:async()=>value}})});
  await button(form,"Chia sẻ").click();
  const shareLink = await teacher.getByLabel("Liên kết thi",{exact:true}).inputValue();
  await button(teacher,"Sao chép liên kết").click();
  await teacher.getByText("Đã sao chép liên kết chung.").first().waitFor();
  const copied=await teacher.evaluate(()=>navigator.clipboard.readText());
  assert.equal(copied,shareLink);
  await teacher.keyboard.press("Escape");
  const shared = await browser.newPage();
  await shared.goto(shareLink);
  await shared.getByText(/Đề chưa mở hoặc liên kết/).waitFor();
  await form.getByRole("checkbox",{name:/xem điểm/}).click();
  await button(form,"Lưu cài đặt công bố kết quả").click();
  await form.getByText("Đã lưu cài đặt công bố kết quả.").waitFor();
  await teacher.reload();
  await form.getByRole("checkbox",{name:/xem điểm/,checked:true}).waitFor();
  assert.equal(await form.locator("#assessment-title").inputValue(),"Nháp trước khi tạo lớp");
  await form.locator("#assessment-title").fill(title);
  await form.locator("#assessment-instructions").fill("Chọn một đáp án đúng.");
  const types=form.getByLabel("Loại câu 1");
  await types.getByText("Đúng / Sai").click();
  await form.getByRole("radio",{name:"Sai",exact:true}).click();
  assert.equal(await form.getByRole("radio").count(),2);
  await types.getByText("Nhiều đáp án").click();
  assert.equal(await form.getByRole("radiogroup").count(),0);
  await types.getByText("Một đáp án").click();
  await form.getByRole("radio",{name:"Đáp án 2 đúng"}).click();
  await form.getByLabel("Nội dung câu 1").fill(prompt);
  await form.getByLabel("Đáp án 1 câu 1",{exact:true}).fill(answer);
  await form.getByLabel("Đáp án 2 câu 1",{exact:true}).fill("In the playground.");
  await button(form,"Thêm câu hỏi").click();
  assert.equal(await form.getByRole("button",{name:/Thêm đáp án|Xóa đáp án/}).count(),0);
  await button(form,"Cập nhật bản nháp").click();
  await form.getByText("Điền đầy đủ 4 đáp án. Còn thiếu C, D.").waitFor();
  await form.getByLabel("Đáp án 3 câu 1",{exact:true}).fill("In the garden.");
  await form.getByLabel("Đáp án 4 câu 1",{exact:true}).fill("At home.");
  await form.getByRole("radio",{name:"Đáp án 1 đúng"}).click();
  assert.equal(await form.getByRole("radio",{checked:true}).count(),1);
  assert(await form.getByRole("radio",{name:"Đáp án 1 đúng"}).isChecked());
  await button(form,"Thêm câu hỏi").click();
  await form.getByLabel("Nội dung câu 2").fill("Where do you play?");
  await form.getByLabel("Đáp án 1 câu 2",{exact:true}).fill("In the playground.");
  await form.getByLabel("Đáp án 2 câu 2",{exact:true}).fill(answer);
  await form.getByLabel("Đáp án 3 câu 2",{exact:true}).fill("In the garden.");
  await form.getByLabel("Đáp án 4 câu 2",{exact:true}).fill("At home.");
  await form.getByRole("radio",{name:"Đáp án 1 đúng"}).click();
  await button(form,"Sửa câu 1").click();
  await form.getByLabel("Nội dung câu 1").fill("Temporary");
  await button(form,"Hủy sửa").click();
  assert.equal(await form.getByLabel("Nội dung câu 2").inputValue(),"Where do you play?");
  await button(form,"Thêm câu hỏi").click();
  const review = form.getByRole("region", {name:"Soạn câu hỏi"});
  const firstCard = review.locator('[data-slot="card"]').first();
  await firstCard.getByRole("heading",{name:/^Câu 1:/}).waitFor();
  await firstCard.getByText(prompt, {exact:true}).waitFor();
  assert.equal(await review.getByText("Đáp án đúng", {exact:true}).count(), 2);
  await button(form,"Chuyển lên câu 2").click();
  await firstCard.getByText("Where do you play?", {exact:true}).waitFor();
  await button(form,"Sửa câu 2").click();
  assert.equal(await form.getByLabel("Nội dung câu 2").inputValue(),prompt);
  await button(form,"Xong").click();
  await button(form,"Chuyển xuống câu 1").click();
  await button(form,"Xem đề thi").click();
  await teacher.getByRole("dialog").getByText(/Where do you read books/).waitFor();
  await button(teacher,"Tiếp tục soạn").click();
  await button(form,"Lưu tất cả").click();
  await teacher.getByText("Đã lưu tất cả thay đổi.").waitFor();
  await pair(3);
  const toolbar=await capture(teacher,form);
  const authoring = await capture(teacher, form.getByRole("region",{name:"Soạn câu hỏi"}));
  await teacher.setViewportSize({width:375,height:810});
  assert(await teacher.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"Mobile layout overflow");
  await teacher.setViewportSize({width:1150,height:980});
  await button(form,"Xóa câu 2").click();
  await button(form, "Cập nhật bản nháp").click();
  await teacher.locator("article").filter({hasText:title}).waitFor();
  django(`
with transaction.atomic():
    teacher = User.objects.get(username=name)
    year = AcademicYear.objects.create(teacher=teacher, start=2026, first_monday="2026-09-07",
        school="Tiểu học Minh Họa", name="Giáo viên mẫu", schedule=[[0, 0, 1, "4A"]], targets={"4A": 1})
    roster = StudentRoster.objects.create(year=year, class_code="4A", join_code=token_urlsafe(24))
    roster.students.create(student_code="001", display_name="An")
    roster.students.create(student_code="002", display_name="Bình")
`);
  await teacher.reload();
  await button(teacher,"Quay lại thư viện đề thi").click();
  await teacher.getByRole("button",{name:/^Mở chi tiết ·/}).waitFor();
  await pair(0);
  const library = await capture(teacher,teacher.getByRole("region",{name:"Thư viện đề thi"}));
  await teacher.getByRole("button",{name:/^Mở chi tiết ·/}).click();
  const item = teacher.locator("article").filter({ hasText: title });
  await button(item,"Đổi thời gian").click();
  await button(form,"Lưu bản nháp").click();
  await button(item,"Mở cho học sinh").waitFor();
  const content=item.getByRole("region",{name:"Nội dung câu hỏi đề thi"});
  await content.getByText(prompt,{exact:true}).waitFor();
  assert.equal(await content.getByText("Đáp án đúng",{exact:true}).count(),1);
  await pair(4);
  for (const format of ["PDF","Word"]) for (const key of ["Có đáp án","Không đáp án"]){
    const downloading=teacher.waitForEvent("download");
    await button(item,format+" · "+key).click();
    assert.equal(await (await downloading).failure(),null);
  }
  const detail = await capture(teacher,item);
  await button(content,"Thêm và sửa câu hỏi").click();
  await button(form,"Sửa câu 1").click();
  assert.equal(await form.getByLabel("Nội dung câu 1").inputValue(),prompt);
  await button(form,"Xong").click();
  await button(form,"Cập nhật bản nháp").click();
  await content.waitFor();
  await teacher.setViewportSize({width:375,height:810});
  await capture(teacher,item);
  await teacher.setViewportSize({width:1150,height:980});
  await button(item, "Mở cho học sinh").click();
  await button(item, "Mở đề cho lớp 4A").click();
  await item.getByText(/Đang mở/).waitFor();
  const pending = item.locator('[data-slot="collapsible"]').filter({ hasText: "Chưa nộp bài" });
  await pending.getByText("Chưa nộp bài (2)", {exact:true}).waitFor();
  const response = await teacher.request.get(
    origin + "api/years/2026/assignments/?class=4A",
  );
  assert(response.ok());
  const { join, credentials } = await response.json();
  const { token } = credentials.find((c) => c.code === "001");
  await shared.reload();
  await shared.getByText(title).waitFor();
  await shared.locator("#private").fill(origin+"#"+new URLSearchParams({join,token}));
  await button(shared,"Vào đề thi").click();
  await button(shared,"Bắt đầu làm bài").waitFor();
  await shared.close();
  const student = await browser.newPage({
    viewport: { width: 375, height: 810 },
  });
  student.setDefaultTimeout(9000);
  let leaked = false;
  student.on("request", (request) => {
    if (request.url().includes(token) || request.url().includes(join))
      leaked = true;
  });
  await student.goto(origin + "#join=" + join);
  await student.getByText(title).waitFor();
  assert.equal(await student.getByText(prompt).count(), 0);
  assert.equal(await button(student, "Bắt đầu làm bài").count(), 0);
  await student.goto(origin + "#" + new URLSearchParams({ join, token }));
  await student.getByRole("link",{name:"Làm bài",exact:true}).click();
  await button(student, "Bắt đầu làm bài").click();
  const choice = student.getByRole("radio", { name: /In the library/ });
  await choice.click();
  const saved = student.waitForResponse(origin + "api/attempts/");
  await button(student, "Lưu bài làm").click();
  assert((await saved).ok());
  await teacher.reload();
  await pending.getByRole("button",{name:/Chưa nộp bài/}).click();
  await pending.getByText("An (001)").waitFor();
  await pending.getByText("Bình (002)").waitFor();
  const progress = student.locator('[aria-label="Tiến độ học tập"]');
  await student.getByRole("link",{name:/Danh sách đề thi/}).click();
  await progress.getByText("Đang làm").locator("..").getByText("1").waitFor();
  await pending.getByText(/Chưa bắt đầu 1 · Đang làm 1/).waitFor();
  assert.equal(await pending.locator("li").count(),2);
  const missing = await capture(teacher, item.getByRole("region",{name:"Tiến độ nộp bài"}));
  await student.getByRole("link",{name:"Tiếp tục"}).click();
  await choice.waitFor();
  await student.reload();
  await choice.waitFor();
  assert.equal(await choice.getAttribute("aria-checked"), "true");
  const attempt = await capture(student, student.locator("main"));
  await student.route(
    "**/api/attempts/",
    async (route) => {
      const accepted = await route.fetch();
      assert(accepted.ok());
      await route.abort("failed");
    },
    { times: 1 },
  );
  await button(student, "Nộp bài kiểm tra").click();
  await button(student, "Xác nhận nộp").click();
  await student.getByText("Không thể cập nhật bài").waitFor();
  assert.equal(await choice.getAttribute("aria-checked"), "true");
  await button(student, "Nộp bài kiểm tra").click();
  await button(student, "Xác nhận nộp").click();
  await student.getByText("Đã nộp bài kiểm tra").waitFor();
  await student.getByRole("link",{name:/Danh sách đề thi/}).click();
  await progress.getByText("Đã nộp").locator("..").getByText("1").waitFor();
  assert(!leaked, "Student credential appeared in a request URL");
  await teacher.reload();
  await item.getByText(/Đã nộp: 1/).waitFor();
  await pending.getByRole("button",{name:/Chưa nộp bài/}).click();
  await pending.getByText("Bình (002)").waitFor();
  assert.equal(await pending.locator("li").count(), 1);
  const result = await teacher.request.get(
    origin + "api/years/2026/assessments/?class=4A",
  );
  const { assessments } = await result.json();
  assert.equal(assessments[0].attempts.length, 1);
  const [submitted] = assessments[0].attempts;
  assert.equal(submitted.status, "submitted");
  assert.equal(submitted.score, submitted.maxScore);
  assert(submitted.score > 0);
  await button(item,"Quản lý thi").click();
  await teacher.getByText("Bảng điểm thí sinh (1 bài nộp)").waitFor();
  await button(teacher,"Xem đề gốc").click();
  await teacher.getByRole("dialog").getByText(/Where do you read books/).waitFor();
  await teacher.keyboard.press("Escape");
  await teacher.getByRole("tab",{name:/Đang thi/}).click();
  await teacher.getByText("Không có học sinh đang thi.").waitFor();
  await pair(5);
  await teacher.getByRole("tab",{name:/Bảng điểm/}).click();
  await teacher.getByText("Quán quân").waitFor();
  await pair(2);
  const sheet=teacher.waitForEvent("download");
  await button(teacher,"Xuất Excel điểm").click();
  assert.match((await sheet).suggestedFilename(),/xlsx$/);
  await button(teacher,"Chi tiết").click();
  await teacher.getByRole("dialog").getByText("HS chọn").waitFor();
  await pair(6);
  await button(teacher,"Quay lại bảng điểm").click();
  const management=await capture(teacher,teacher.getByRole("region",{name:"Quản lý thi"}));
  await teacher.setViewportSize({width:375,height:810});
  assert(await teacher.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"Mobile layout overflow");
  await teacher.setViewportSize({width:1150,height:980});
  await button(teacher,"Quay lại chi tiết đề").click();
  await button(item, "Đóng đề").click();
  const dialog=teacher.locator('[data-slot="dialog-content"]');
  await button(dialog,"Hủy").click();
  await teacher.goto(origin + "?year=2026&step=assessments");
  assert.equal(await button(teacher,"Chỉnh sửa").count(),0);
  await button(teacher,"Soạn bản sao").click();
  await pair("menu");
  await button(teacher,"Nhân bản thành đề thi").click();
  assert(await button(dialog,"Nhân bản vào lớp này").isDisabled());
  await pair("duplicate");
  await dialog.getByLabel("Lớp giao đề").click();
  await teacher.getByRole("option",{name:/4A/}).click();
  await button(dialog,"Nhân bản vào lớp này").click();
  await teacher.getByText(title+" (bản sao)",{exact:true}).waitFor();
  await pair("lib");
  await button(teacher,"Xóa").click();
  await button(dialog,"Hủy").click();
  await button(teacher,"Xóa").click();
  await button(dialog,"Xóa bản nháp").click();
  await teacher.getByText(title+" (bản sao)",{exact:true}).waitFor({state:"detached"});
  await button(teacher,"Đóng đề").click();
  await button(dialog,"Đóng đề").click();
  await dialog.waitFor({state:"hidden"});
  await teacher.getByRole("button",{name:/^Mở chi tiết ·/}).click();
  await item.getByText(/Đã đóng/).waitFor();

  await teacher.goto(origin + "?year=2026&step=results");
  await teacher.getByRole("cell", {name:"An (001)",exact:true}).waitFor();
  await teacher.getByRole("button", {name:/Tổng hợp theo lớp/}).click();
  await teacher.getByRole("button", {name:/Chi tiết theo học sinh/}).click();
  await teacher.locator('[data-slot="collapsible"]').getByText("An (001)", {exact:true}).waitFor();
  await teacher.locator('[data-slot="collapsible"]').getByText(/\(002\)/).waitFor();
  const history = await capture(teacher, teacher.locator("main"));
  const download = teacher.waitForEvent("download");
  await teacher.getByRole("button", { name: /Tải Excel/ }).click();
  assert.equal((await download).suggestedFilename(), "ket-qua.xlsx");
  await teacher.getByLabel("Tên hoặc mã học sinh").fill("002");
  await teacher.getByText(/Chưa có lượt nộp phù hợp/).waitFor();
  await teacher.goto(origin + "?year=2026&step=home");
  await teacher.getByText(/2 học sinh · 0 lớp chủ nhiệm/).waitFor();
  await teacher.getByText(/Đóng bài kiểm tra ·/).waitFor();
  const home = await capture(teacher, teacher.locator("main"));
  await teacher.goto(origin + "?year=2026&step=assessments");
  await button(teacher, "Nhập đề Word/PDF").click();
  const templateDownload = teacher.waitForEvent("download");
  await button(teacher, "Tải mẫu").click();
  const template = await templateDownload;
  await teacher
    .locator('input[type="file"]')
    .setInputFiles({
      name: "sample.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: readFileSync(await template.path()),
    });
  await button(teacher, "Xem trước đề nhập").click();
  await button(form,"Sửa câu 2").waitFor();
  await button(form,"Sửa câu 1").click();
  assert.equal(
    await teacher.getByLabel("Nội dung câu 1").inputValue(),
    "Choose the colour.",
  );
  django(`
year = AcademicYear.objects.get(teacher__username=name)
year.targets = {"4A": 1, "4B": 0}
year.save()
StudentRoster.objects.create(year=year, class_code="4B", join_code=token_urlsafe(24))
`);
  await teacher.goto(origin + "?year=2026&step=assessments");
  await teacher.getByText("Tổng số đề", {exact:true}).waitFor();
  await teacher.getByRole("button",{name:/^Mở chi tiết ·/}).waitFor();
  await teacher.getByLabel("Tìm đề thi").fill("no matches");
  await teacher.getByText("Không có đề phù hợp với bộ lọc.").waitFor();
  await teacher.locator('[data-slot="empty"][data-kind="filter"]')
    .getByRole("button", { name: "Xóa bộ lọc" }).click();
  assert.equal(await teacher.getByLabel("Tìm đề thi").inputValue(), "");
  await teacher.getByLabel("Tìm đề thi").fill(title);
  await button(teacher,"Soạn bản sao").click();
  const practiceCopy=teacher.waitForResponse(r=>r.url().endsWith("/practice/")&&r.request().method()==="POST");
  await button(teacher,"Nhân bản thành đề ôn tập").click();
  assert((await practiceCopy).ok());
  django(`
from plans.models import QuestionDraft
draft = QuestionDraft.objects.get(teacher__username=name,mode="practice")
assert len(draft.questions)==1 and len(draft.questions[0]["options"])==4
assert draft.questions[0]["options"][0]["correct"] and "id" not in draft.questions[0]["options"][0]
`);
  await teacher.getByRole("button",{name:/^Mở chi tiết ·/}).click();
  await teacher.locator("article").filter({hasText:title}).waitFor();
  await button(teacher, "Quay lại thư viện đề thi").click();
  await button(teacher, "Soạn đề thủ công").click();
  await form.locator("#assessment-title").waitFor();
  if (process.argv.includes("--screenshots")) {
    const folder = resolve(root, "docs/user-guide/screenshots");
    writeFileSync(resolve(folder,"44-exam-toolbar.png"),toolbar);
    writeFileSync(resolve(folder,"42-exam-library.png"),library);
    writeFileSync(resolve(folder,"43-exam-detail.png"),detail);
    writeFileSync(resolve(folder,"40-exam-create.png"),setup);
    writeFileSync(resolve(folder,"41-exam-manage.png"),management);
    writeFileSync(resolve(folder, "26-missing.png"), missing);
    writeFileSync(resolve(folder, "27-home.png"), home);
    writeFileSync(resolve(folder, "30-results.png"), history);
    writeFileSync(resolve(folder, "28-assessments.png"), authoring);
    writeFileSync(resolve(folder, "12-attempt.png"), attempt);
  }
  console.log(
    "Assessment authoring, publishing, public access, resume, grading and closure passed",
  );
} finally {
  await browser?.close();
  django("User.objects.filter(username=name).delete()");
}
