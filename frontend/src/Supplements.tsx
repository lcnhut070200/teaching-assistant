import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, CalendarDays, Plus, Trash2, Upload } from "lucide-react";
import { api } from "./lib/api";
import { Choice } from "./Schedule";
import { names, sessions, periods } from "./TimetableGrid";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Label } from "./components/ui/label";
import { Section } from "./components/shared/Section";
import { Disclosure } from "./components/shared/Disclosure";
import { FileUploader } from "./components/shared/FileUploader";
import { Notice } from "./Notice";
import { toast } from "./components/ui/toast";

type Lesson = {
  week: number;
  grade: number;
  title: string;
  theme: string;
  kind: string;
  dates: string;
};
type Book = { name: string; lessons: Lesson[] };
type Period = {
  id: number;
  code: string;
  source: number;
  week: number;
  day: number;
  session: number;
  period: number;
};
type Subject = Book & { id: number; revision: number; periods: Period[] };
type Library = {
  subjects: Subject[];
  classes: string[];
  starts: Record<number, string>;
  configured: boolean;
  year: number;
};
type Submit = (
  action: string,
  fields: Record<string, string | number>,
  files?: File[],
) => Promise<Book | undefined>;
const weeks = Array.from({ length: 35 }, (_, i) => i + 1);
function options(values: number[]) {
  return values.map((n) => "Tuần " + n);
}
function dates(book: Book) {
  return [...new Set(book.lessons.map((b) => b.week))];
}
function summary(book: Book) {
  const list = dates(book);
  return (
    "Tuần " +
    list[0] +
    (list.length > 1 ? " – " + list.at(-1) : "") +
    " · " +
    book.lessons.length +
    " bài"
  );
}
function dateOf(first: string, day: number) {
  const date = new Date(first + "T00:00:00");
  date.setDate(date.getDate() + day);
  return date.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function Contents({ book }: { book: Book }) {
  const list = dates(book);
  const [selected, choose] = useState(list[0]);
  const current = book.lessons.filter((b) => b.week === selected);
  return (
    <div className="grid gap-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <Choice
          label="Xem bài theo tuần"
          options={options(list)}
          value={list.indexOf(selected)}
          change={(i) => choose(list[i])}
        />
        {current[0].dates && (
          <span className="text-muted-foreground">
            Dự kiến {current[0].dates}
          </span>
        )}
      </div>
      <ul className="divide-y">
        {current.map((b) => (
          <li
            key={b.grade}
            className="grid grid-cols-[auto_1fr] items-start gap-3 py-2"
          >
            <span className="rounded-md bg-muted px-2 py-1 text-xs font-semibold">
              Khối {b.grade}
            </span>
            <div>
              <strong>{b.title}</strong>
              <p className="text-muted-foreground">
                {b.kind} · {b.theme}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Placement({
  subject,
  data,
  submit,
  busy,
}: {
  subject: Subject;
  data: Library;
  submit: Submit;
  busy: boolean;
}) {
  const classes = data.classes.filter((c) =>
    subject.lessons.some((l) => l.grade === Number(c[0])),
  );
  const [selected, select] = useState(
    new URLSearchParams(location.search).get("extraClass") ?? classes[0],
  );
  const code = classes.includes(selected) ? selected : classes[0];
  if (!data.configured || !code)
    return (
      <Notice
        tone="info"
        title={
          data.configured
            ? "Chưa có lớp thuộc khối trong tài liệu"
            : "Chưa có ngày bắt đầu năm học"
        }
      >
        <a
          className="underline"
          href={
            "/" + (data.configured ? "classes" : "years") + "?year=" + data.year
          }
        >
          {data.configured ? "Quản lý lớp" : "Thiết lập năm học"}
        </a>
      </Notice>
    );
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Choice
          label="Lớp dạy bổ sung"
          options={classes.map((c) => "Lớp " + c)}
          value={classes.indexOf(code)}
          change={(i) => select(classes[i])}
        />
        <span className="text-sm text-muted-foreground">
          {subject.periods.filter((p) => p.code === code).length} tiết đã xếp
        </span>
      </div>
      <ScheduleEditor
        key={
          code +
          ":" +
          subject.lessons
            .filter((l) => l.grade === Number(code[0]))
            .map((l) => l.week)
            .join("-")
        }
        {...{ subject, data, submit, busy, code }}
      />
    </div>
  );
}

function ScheduleEditor({
  subject,
  data,
  submit,
  busy,
  code,
}: {
  subject: Subject;
  data: Library;
  submit: Submit;
  busy: boolean;
  code: string;
}) {
  const lessons = subject.lessons.filter((l) => l.grade === Number(code[0]));
  const list = lessons.map((l) => l.week);
  const [first, from] = useState(list[0]),
    [last, to] = useState(list[list.length - 1]);
  const assigned = subject.periods.filter((p) => p.code === code);
  const [day, setDay] = useState(assigned[0]?.day ?? 0),
    [session, setSession] = useState(assigned[0]?.session ?? 0),
    [period, setPeriod] = useState(assigned[0]?.period ?? 1);
  const [week, move] = useState(first);
  const [confirm, ask] = useState("");
  const current = assigned.filter((p) => p.source >= first && p.source <= last);
  const count = list.filter((n) => n >= first && n <= last).length;
  const actual = first === last ? week : first;
  const choices = list.filter((n) => n >= first);
  const range =
    first === last ? "bài tuần " + first : "bài tuần " + first + " – " + last;
  const lesson = lessons.find((l) => l.week === first)!;
  const target = dateOf(data.starts[actual], day);
  const changedDates = lessons.filter((l) => {
    if (l.week < first || l.week > last) return false;
    const range = l.dates.match(
      /^(\d{2}\/\d{2})\s*[–—-]\s*(\d{2}\/\d{2})\/(\d{4})$/,
    );
    if (!range) return false;
    const date = dateOf(data.starts[first === last ? actual : l.week], day);
    const sortable = (d: string) => d.split("/").reverse().join("");
    return (
      sortable(date) < sortable(range[1] + "/" + range[3]) ||
      sortable(date) > sortable(range[2] + "/" + range[3])
    );
  });
  const change = async (action: string) => {
    if ((action === "remove" || current.length) && confirm !== action) {
      ask(action);
      return;
    }
    ask("");
    await submit(action, {
      id: subject.id,
      revision: subject.revision,
      code,
      first,
      last,
      day,
      session,
      period,
      ...(first === last ? { week } : {}),
      replace: current.length ? 1 : 0,
    });
  };
  const field = (
    label: string,
    items: string[],
    value: number,
    set: (n: number) => void,
  ) => (
    <div className="grid gap-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <Choice
        className="h-10! w-full"
        label={label}
        options={items}
        value={value}
        change={(n) => {
          ask("");
          set(n);
        }}
      />
    </div>
  );
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {field("Từ bài tuần", options(list), list.indexOf(first), (i) => {
          from(list[i]);
          move(list[i]);
          if (last < list[i]) to(list[i]);
        })}
        {field("Đến bài tuần", options(choices), choices.indexOf(last), (i) => {
          to(choices[i]);
          move(first);
        })}
        {first === last ? (
          field("Tuần thực dạy", options(weeks), week - 1, (i) => move(i + 1))
        ) : (
          <div className="self-center text-sm font-medium max-sm:col-span-2">
            Lặp theo PPCT · {count} tiết
          </div>
        )}
        {field("Ngày dạy", names.slice(0, 6), day, setDay)}
        {field("Buổi học", sessions, session, setSession)}
        {field(
          "Tiết học",
          periods.map((n) => "Tiết " + n),
          period - 1,
          (i) => setPeriod(i + 1),
        )}
      </div>
      <div className="rounded-lg bg-muted p-3 text-sm">
        <p className="font-semibold">
          {target} · {lesson.title}
        </p>
        {lesson.dates && <p>PPCT dự kiến {lesson.dates}</p>}
        <p className="mt-1 text-muted-foreground">
          Ngày dạy theo lịch năm học. Chọn cùng một tuần ở hai ô để đổi tiết
          hoặc dạy bù.
        </p>
      </div>
      {!!changedDates.length && (
        <Notice
          tone="warning"
          title={changedDates.length + " tiết lệch ngày dự kiến trong PPCT"}
        >
          Kiểm tra tuần {changedDates.map((l) => l.week).join(", ")}. Khi lưu,
          hệ thống dùng ngày theo lịch năm học.
        </Notice>
      )}
      {confirm && (
        <Notice
          tone="warning"
          title={
            confirm === "remove"
              ? "Bỏ " + current.length + " tiết đã xếp của lớp " + code + "?"
              : "Thay lịch của " + current.length + " tiết đã xếp?"
          }
        >
          Áp dụng cho {range}. Các bản Word đã xuất được giữ nguyên.
        </Notice>
      )}
      <div className="flex flex-wrap gap-2">
        {confirm ? (
          <>
            <Button
              disabled={busy}
              variant={confirm === "remove" ? "destructive" : "default"}
              onClick={() => change(confirm)}
            >
              Xác nhận {confirm === "remove" ? "bỏ lịch" : "đổi lịch"}
            </Button>
            <Button variant="outline" onClick={() => ask("")}>
              Hủy
            </Button>
          </>
        ) : (
          <>
            <Button disabled={busy} onClick={() => change("place")}>
              <CalendarDays />
              {current.length ? "Đổi lịch" : "Xếp lịch"} · {count} tiết
            </Button>
            {!!current.length && (
              <Button
                disabled={busy}
                variant="destructive"
                onClick={() => change("remove")}
              >
                Bỏ lịch
              </Button>
            )}
          </>
        )}
      </div>
      {!!assigned.length && (
        <Disclosure
          title={
            "Lịch đã xếp của lớp " + code + " · " + assigned.length + " tiết"
          }
        >
          <ul className="divide-y">
            {assigned.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <span>
                  Tuần {p.week} · {dateOf(data.starts[p.week], p.day)} ·{" "}
                  {sessions[p.session]} tiết {p.period}
                  {p.source !== p.week && " · Bù tuần " + p.source}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    ask("");
                    from(p.source);
                    to(p.source);
                    move(p.week);
                    setDay(p.day);
                    setSession(p.session);
                    setPeriod(p.period);
                  }}
                >
                  Chọn bài tuần {p.source}
                </Button>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </div>
  );
}

export function Supplements({
  base,
  refresh,
  busy,
  setBusy,
}: {
  base: string;
  refresh: () => Promise<void>;
  busy: boolean;
  setBusy: (b: boolean) => void;
}) {
  const path = base + "supplements/";
  const query = useQuery({
    queryKey: [path],
    queryFn: () => api<Library>(path),
  });
  const data = query.data;
  const [editing, edit] = useState<number>(),
    [active, open] = useState<number>();
  const linkedSubject = new URLSearchParams(location.search).get("extraName");
  const [ppct, setPPCT] = useState<File[]>([]),
    [plans, setPlans] = useState<File[]>([]);
  const [preview, show] = useState<Book>(),
    [name, rename] = useState(""),
    [error, fail] = useState("");
  const [deleting, remove] = useState(false);
  const subject =
    data?.subjects.find((s) =>
      active ? s.id === active : s.name === linkedSubject,
    ) ?? data?.subjects[0];
  function reset(id?: number) {
    edit(id);
    show(undefined);
    setPPCT([]);
    setPlans([]);
    remove(false);
    fail("");
  }
  const submit: Submit = async (action, fields, files) => {
    setBusy(true);
    fail("");
    try {
      const form = new FormData();
      form.set("action", action);
      for (const [k, v] of Object.entries(fields)) form.set(k, String(v));
      if (files) {
        form.set("ppct", files[0]);
        form.set("plans", files[1]);
      }
      const result = await api<Book & { id: number }>(path, form);
      if (action === "preview") {
        show(result);
        rename(editing && subject ? subject.name : result.name);
        return result;
      }
      await Promise.all([query.refetch(), refresh()]);
      reset();
      open(result.id);
      toast.add({
        type: "success",
        title:
          action === "delete"
            ? "Đã xóa môn"
            : action === "save"
              ? "Đã lưu tài liệu"
              : action === "remove"
                ? "Đã bỏ lịch"
                : "Đã lưu lịch dạy",
      });
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (query.error)
    return (
      <Notice tone="error" title={query.error.message}>
        <a href={"/years?year=" + base.split("/")[1]} className="underline">
          Quản lý năm học
        </a>
      </Notice>
    );
  if (!data) return <p role="status">Đang tải môn dạy bổ sung…</p>;
  const upload = editing !== undefined || !subject;
  return (
    <Section icon={BookOpen} title="Môn dạy bổ sung">
      <div className="grid min-w-0 gap-4 text-sm wrap-anywhere">
        {upload ? (
          <>
            <p>
              {editing
                ? "Cập nhật tài liệu cho " +
                  subject?.name +
                  ". Các tiết đã xếp sẽ dùng nội dung mới."
                : "Tải một cặp tài liệu cho tất cả các khối. Sau khi kiểm tra nội dung, bạn có thể xếp lịch riêng cho từng lớp."}
            </p>
            {!preview ? (
              <>
                <Disclosure title="Cách chuẩn bị hai tệp Word">
                  <p>
                    PPCT cần bảng có các cột Tuần, Chủ đề trọng tâm, Khối. Ghi
                    khối riêng hoặc khoảng như 1–5. Mỗi khối có một bài trong
                    tuần.
                  </p>
                  <p className="my-2">
                    Trong giáo án, bắt đầu mỗi bài bằng ba dòng như ví dụ sau,
                    rồi thêm nội dung và bảng hoạt động.
                  </p>
                  <div className="rounded-lg bg-muted p-3">
                    KẾ HOẠCH BÀI DẠY – LỚP 1<br />
                    MÔN: ĐỌC THƯ VIỆN – TIẾT ĐỌC TO NGHE CHUNG (TUẦN 19)
                    <br />
                    Chủ đề: Cùng đọc sách với ông bà
                  </div>
                </Disclosure>
                <div className="grid min-w-0 gap-3 md:grid-cols-2">
                  <div className="grid min-w-0 content-start gap-2">
                    <h3 className="font-semibold">1. Phân phối chương trình</h3>
                    <FileUploader
                      label="Phân phối chương trình bổ sung"
                      extension=".docx"
                      maxMB={12}
                      files={ppct}
                      onFilesChange={setPPCT}
                      busy={busy}
                    />
                  </div>
                  <div className="grid min-w-0 content-start gap-2">
                    <h3 className="font-semibold">2. Giáo án</h3>
                    <FileUploader
                      label="Giáo án bổ sung"
                      extension=".docx"
                      maxMB={12}
                      files={plans}
                      onFilesChange={setPlans}
                      busy={busy}
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={!ppct.length || !plans.length || busy}
                    onClick={() => submit("preview", {}, [ppct[0], plans[0]])}
                  >
                    Phân tích tài liệu
                  </Button>
                  {subject && (
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => reset()}
                    >
                      Hủy
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <>
                <Notice
                  tone="success"
                  title={"Đã ghép đủ " + preview.lessons.length + " giáo án"}
                >
                  {summary(preview)}
                </Notice>
                <Label htmlFor="subject-name">Tên môn học</Label>
                <Input
                  id="subject-name"
                  value={name}
                  maxLength={100}
                  onChange={(e) => rename(e.target.value)}
                />
                <Contents book={preview} />
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={!name.trim() || busy}
                    onClick={() =>
                      submit(
                        "save",
                        {
                          name,
                          ...(editing && subject
                            ? { id: editing, revision: subject.revision }
                            : {}),
                        },
                        [ppct[0], plans[0]],
                      )
                    }
                  >
                    Lưu môn học
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => show(undefined)}
                  >
                    Chọn lại tệp
                  </Button>
                </div>
              </>
            )}
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Choice
                label="Chọn môn bổ sung"
                className="max-w-full"
                options={data.subjects.map((s) => s.name)}
                value={data.subjects.indexOf(subject)}
                change={(i) => {
                  reset();
                  open(data.subjects[i].id);
                }}
                disabled={busy}
              />
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => reset(0)}
              >
                <Plus />
                Thêm môn
              </Button>
            </div>
            <Disclosure
              key={subject.id + "-" + subject.revision}
              title={
                summary(subject) +
                " · " +
                subject.periods.length +
                " tiết đã xếp"
              }
            >
              <Contents book={subject} />
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => reset(subject.id)}
                >
                  <Upload />
                  Cập nhật tài liệu
                </Button>
                {!subject.periods.length && (
                  <Button
                    variant="destructive"
                    disabled={busy}
                    onClick={() =>
                      deleting
                        ? submit("delete", {
                            id: subject.id,
                            revision: subject.revision,
                          })
                        : remove(true)
                    }
                  >
                    <Trash2 />
                    {deleting ? "Xác nhận xóa môn" : "Xóa môn"}
                  </Button>
                )}
                {deleting && (
                  <Button variant="outline" onClick={() => remove(false)}>
                    Hủy
                  </Button>
                )}
              </div>
            </Disclosure>
            <h3 className="text-base font-semibold">Xếp lịch dạy theo lớp</h3>
            <Placement
              key={subject.id}
              subject={subject}
              data={data}
              submit={submit}
              busy={busy}
            />
          </>
        )}
        {busy && <p role="status">Đang xử lý…</p>}
        {error && <Notice tone="error" title={error} />}
      </div>
    </Section>
  );
}
