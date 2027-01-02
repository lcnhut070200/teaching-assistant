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
import { Checkbox } from "./components/ui/checkbox";
import {
  SupplementFiles,
  emptySources,
  uploadProblem,
  type Sources,
} from "./SupplementFiles";
import { Notice } from "./Notice";
import { toast } from "./components/ui/toast";

type Lesson = {
  sequence: number;
  replace?: string[];
  week: number;
  grade: number;
  title: string;
  theme: string;
  kind: string;
  dates: string;
};
type Book = { name: string; revision?: number; lessons: Lesson[] };
type Period = {
  id: number;
  code: string;
  source: number;
  sequence: number;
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
  files?: Sources,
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

function ready(row: Lesson) {
  return !!row.theme && !!row.title;
}
function Contents({ book }: { book: Book }) {
  const [grade, filter] = useState<number>();
  const visible = grade
    ? book.lessons.filter((l) => l.grade === grade)
    : book.lessons;
  const list = [...new Set(visible.map((l) => l.week))];
  const [selected, choose] = useState(list[0]);
  const current = visible.filter((l) => l.week === selected);
  const grades = [...new Set(book.lessons.map((l) => l.grade))].sort();
  return (
    <div className="grid min-w-0 gap-3 text-sm">
      <div className="flex flex-wrap gap-2">
        {grades.length > 1 && (
          <Button
            size="sm"
            variant={!grade ? "default" : "outline"}
            aria-pressed={!grade}
            onClick={() => filter(undefined)}
          >
            Tất cả
          </Button>
        )}
        {grades.map((g) => {
          const group = book.lessons.filter((l) => l.grade === g);
          const missing = group.find((l) => !ready(l));
          return (
            <Button
              key={g}
              size="sm"
              variant={grade === g ? "default" : "outline"}
              aria-pressed={grade === g}
              onClick={() => {
                filter(g);
                choose((missing ?? group[0]).week);
              }}
            >
              Khối {g} · {group.filter(ready).length}/{group.length}
            </Button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Choice
          label="Xem bài theo tuần"
          options={options(list)}
          value={list.indexOf(selected)}
          change={(i) => choose(list[i])}
        />
        <span className="text-muted-foreground">
          {current.filter(ready).length}/{current.length} bài đủ tài liệu
        </span>
      </div>
      <ul className="divide-y">
        {current.map((b) => (
          <li
            key={b.grade + "-" + b.sequence}
            className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 py-2"
          >
            <span className="rounded-md bg-muted px-2 py-1 text-xs font-semibold">
              Khối {b.grade}
            </span>
            <div>
              <strong>
                Bài {b.sequence} · {b.title || b.theme}
              </strong>
              <p className="text-muted-foreground">
                {[b.kind, b.title && b.theme, b.dates]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {!ready(b) && (
                <p className="font-medium text-warning">
                  {b.title ? "Thiếu PPCT" : "Thiếu giáo án"}
                </p>
              )}
              {!!b.replace?.length && (
                <p className="font-medium text-warning">
                  Sẽ thay {b.replace.join(" và ")}
                </p>
              )}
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
  const eligible = subject.lessons.filter(
    (l) => l.grade === Number(code?.[0]) && ready(l),
  );
  const sequences = [...new Set(eligible.map((l) => l.sequence))].sort(
    (a, b) => a - b,
  );
  const [picked, pick] = useState(1);
  const sequence = sequences.includes(picked) ? picked : sequences[0];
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
          change={(i) => {
            select(classes[i]);
            pick(1);
          }}
        />
        <span className="text-sm text-muted-foreground">
          {subject.periods.filter((p) => p.code === code).length} tiết đã xếp
        </span>
      </div>
      {sequence ? (
        <>
          {(sequences.length > 1 || sequence > 1) && (
            <div className="grid gap-1">
              <span className="text-xs font-medium text-muted-foreground">
                Bài trong tuần
              </span>
              <Choice
                label="Bài trong tuần"
                options={sequences.map((n) => "Bài " + n)}
                value={sequences.indexOf(sequence)}
                change={(i) => pick(sequences[i])}
              />
            </div>
          )}
          <ScheduleEditor
            key={[
              code,
              sequence,
              ...eligible.map((l) => l.week + "-" + l.sequence),
            ].join(":")}
            {...{ subject, data, submit, busy, code, sequence }}
          />
        </>
      ) : (
        <Notice tone="info" title={"Lớp " + code + " chưa có bài đủ tài liệu"}>
          Chọn Cập nhật tài liệu để bổ sung PPCT hoặc giáo án cho khối {code[0]}
          .
        </Notice>
      )}
    </div>
  );
}

function ScheduleEditor({
  subject,
  data,
  submit,
  busy,
  code,
  sequence,
}: {
  sequence: number;
  subject: Subject;
  data: Library;
  submit: Submit;
  busy: boolean;
  code: string;
}) {
  const lessons = subject.lessons.filter(
    (l) => l.grade === Number(code[0]) && l.sequence === sequence && ready(l),
  );
  const list = lessons.map((l) => l.week);
  const [first, from] = useState(list[0]),
    [last, to] = useState(list[list.length - 1]);
  const several = subject.lessons.some(
    (l) => l.grade === Number(code[0]) && l.sequence > 1,
  );
  const assigned = subject.periods.filter(
    (p) => p.code === code && p.sequence === sequence,
  );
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
      sequence,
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
        {count !== last - first + 1 && (
          <p>
            Chỉ xếp tuần{" "}
            {list.filter((n) => n >= first && n <= last).join(", ")} có đủ tài
            liệu.
          </p>
        )}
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
            "Lịch đã xếp của lớp " +
            code +
            (several ? " · Bài " + sequence : "") +
            " · " +
            assigned.length +
            " tiết"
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
  const [files, setFiles] = useState<Sources>(emptySources);
  const [confirmed, confirm] = useState(false);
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
    setFiles(emptySources);
    confirm(false);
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
        for (const [key, value] of Object.entries(files.options))
          form.set(key, value);
        files.ppct.forEach((f) => form.append("ppct", f));
        files.plans.forEach((f) => form.append("plans", f));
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
  const issue = uploadProblem(files);
  const replacing = preview?.lessons.filter((l) => l.replace?.length) ?? [];
  const complete = preview?.lessons.filter(ready).length ?? 0;
  const target: Record<string, number> =
    editing && subject ? { id: editing, revision: subject.revision } : {};
  const incomplete = subject?.lessons.filter((l) => !ready(l)).length ?? 0;
  const updateButton = subject && (
    <Button variant="outline" disabled={busy} onClick={() => reset(subject.id)}>
      <Upload />
      Cập nhật tài liệu
    </Button>
  );
  return (
    <Section icon={BookOpen} title="Môn dạy bổ sung">
      <div className="grid min-w-0 gap-4 text-sm wrap-anywhere">
        {upload ? (
          <>
            {!preview ? (
              <>
                <p>
                  {editing
                    ? "Thêm tài liệu cho " +
                      subject?.name +
                      ". Các bài khác và lịch đã xếp sẽ được giữ nguyên."
                    : "Chọn PPCT, giáo án hoặc cả hai. Bạn có thể bổ sung từng khối sau khi lưu."}{" "}
                  Mỗi lần tối đa 10 tệp, tổng 30 MB.
                </p>
                <SupplementFiles
                  sources={files}
                  change={(next) => {
                    setFiles(next);
                    fail("");
                  }}
                  busy={busy}
                />
                {issue && <Notice title={issue} tone="info" />}
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={
                      !(files.ppct.length || files.plans.length) ||
                      busy ||
                      !!issue
                    }
                    onClick={() => submit("preview", target, files)}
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
                  tone={
                    complete === preview.lessons.length ? "success" : "info"
                  }
                  title={
                    complete === preview.lessons.length
                      ? "Đã ghép đủ " + complete + " giáo án"
                      : complete +
                        "/" +
                        preview.lessons.length +
                        " bài đủ tài liệu. Có thể lưu và bổ sung sau."
                  }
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
                {!!replacing.length && (
                  <>
                    <Notice
                      tone="warning"
                      title={
                        "Sẽ thay tài liệu của " + replacing.length + " bài"
                      }
                    >
                      {replacing
                        .slice(0, 5)
                        .map(
                          (l) =>
                            "Tuần " +
                            l.week +
                            " · Khối " +
                            l.grade +
                            " · Bài " +
                            l.sequence +
                            " (" +
                            l.replace?.join(", ") +
                            ")",
                        )
                        .join(" — ")}
                      {replacing.length > 5 && " … Xem từng tuần để kiểm tra."}
                    </Notice>
                    <Label className="min-h-10 cursor-pointer leading-snug">
                      <Checkbox
                        checked={confirmed}
                        onCheckedChange={(v) => confirm(v)}
                        disabled={busy}
                      />
                      Tôi đồng ý thay tài liệu trùng và giữ lịch đã xếp
                    </Label>
                  </>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={
                      !name.trim() || busy || (!!replacing.length && !confirmed)
                    }
                    onClick={() =>
                      submit(
                        "save",
                        {
                          name,
                          allowPartial: 1,
                          confirmReplace: confirmed ? 1 : 0,
                          ...(editing
                            ? { id: editing, revision: preview.revision! }
                            : {}),
                        },
                        files,
                      )
                    }
                  >
                    Lưu môn học
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      show(undefined);
                      confirm(false);
                      fail("");
                    }}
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
              <div className="flex flex-wrap gap-2">
                {updateButton}
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => reset(0)}
                >
                  <Plus />
                  Thêm môn
                </Button>
              </div>
            </div>
            <Disclosure
              defaultOpen={!!incomplete}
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
