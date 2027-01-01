import { Section } from "./components/shared/Section";
import { NotebookPen } from "lucide-react";
import { hasSchedule } from "./gradeStatus";
import { PageHeader } from "./components/layout/PageChrome";
import { EmptyState } from "./components/shared/EmptyState";
import { HelpPanel } from "./HelpCenter";
import { AnswerText } from "./AnswerText";
import { ChatHistory, Upcoming } from "./ChatExtras";
import { useRef, useState } from "react";
import { CalendarDays, FileUp, Send, Bell } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./lib/api";
import { Notice } from "./Notice";
import { Button } from "./components/ui/button";
import { Textarea } from "./components/ui/textarea";
import { Card } from "./components/ui/card";
import { FileUploader } from "./components/shared/FileUploader";
import { Input } from "./components/ui/input";
import { DatePicker } from "./components/shared/DatePicker";
import { Choice } from "./Schedule";
import { Announcements } from "./Announcements";
import { ExportPanel } from "./ExportPanel";
import { holidayName } from "./vietnamHolidays";
import type { Draft, Year } from "./PlanForm";

export type Conversation = { question: string; answer: Answer }[];
type Props = {
  initial?: Conversation;
  initialText?: string;
  base: string;
  week: number;
  config: Year;
  classes: string[];
  grade: number;
  setBusy: (v: boolean) => void;
  openFiles: (g: number, k: 0 | 1 | 2, week?: number) => void;
  onWeek: (n: number) => void;
  onNavigate: (id: string, code?: string, week?: number) => void;
};
const destinations = {
  settings: "Thiết lập năm học",
  classes: "Quản lý lớp học",
  students: "Quản lý học sinh",
  timetable: "Sửa thời khóa biểu",
  week: "Kiểm tra lịch tuần",
  export: "Xem lịch sử xuất",
  files: "Mở thư viện",
  assessments: "Mở đề thi",
};
type Fix = {
  page: keyof typeof destinations;
  reason: string;
  grade?: number;
  category?: 0 | 1 | 2;
  code?: string;
};
export function SetupHelp({
  answer,
  onNavigate,
  openFiles,
}: { answer: Answer } & Pick<Props, "onNavigate" | "openFiles">) {
  if (!answer.fixes?.length) return null;
  return (
    <div className="grid gap-2" data-chat-help>
      <Notice tone="warning" title="Cần kiểm tra trên trang chi tiết">
        {answer.fixes.map(({ page, reason, grade, category, code }, i) => (
          <div key={i} className="grid min-w-0 justify-items-start gap-1 py-1">
            <p>{reason}</p>
            <Button
              size="sm"
              className="text-foreground"
              variant="outline"
              onClick={() =>
                page === "files" && grade
                  ? openFiles(grade, category ?? 0, answer.week)
                  : onNavigate(page, code, answer.week)
              }
            >
              {destinations[page]}
              {code
                ? " · " + code
                : grade
                  ? " · Khối " + grade
                  : page === "week" || page === "export"
                    ? " " + answer.week
                    : ""}
            </Button>
          </div>
        ))}
      </Notice>
    </div>
  );
}
type EventDraft = { title: string; starts: string; code: string };
export type Answer = {
  intent?: string;
  draft?: EventDraft;
  fixes?: Fix[];
  message: string;
  week: number;
  grade?: number;
  tool: string;
  code: string;
  details?: { url: string; label: string }[];
  links?: { url: string; label: string }[];
  summary?: { first: string; last: string; slots: { off: boolean }[] };
};
type EventItem = {
  id: number;
  kind: string;
  starts: string;
  ends: string;
  classCode: string;
  title: string;
  notes: string;
  confirmed: boolean;
  fromCalendar?: boolean;
};
function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) data.set(k, v);
  return data;
}
export function chatForm(message: string, week: number, history: Conversation) {
  const previous = history.at(-1)?.answer;
  const data = form({
    message,
    week: String(week),
  });
  if (previous) {
    data.set("previousTool", previous.intent || previous.tool);
    if (previous.grade) data.set("previousGrade", String(previous.grade));
    if (previous.code) data.set("previousCode", previous.code);
  }
  return data;
}
function Agenda({
  base,
  classes,
  draft,
}: {
  base: string;
  classes: string[];
  draft?: EventDraft;
}) {
  const scopes = ["", "1", "2", "3", "4", "5", ...classes];
  const path = base + "calendar/";
  const client = useQueryClient();
  const query = useQuery({
    queryKey: [path],
    queryFn: () => api<{ events: EventItem[] }>(path),
  });
  const [kind, setKind] = useState(draft ? 3 : 0),
    [scope, setScope] = useState(
      Math.max(0, scopes.indexOf(draft?.code ?? "")),
    ),
    [starts, start] = useState(draft?.starts ?? ""),
    [ends, end] = useState(""),
    [title, name] = useState(draft?.title ?? ""),
    [notes, note] = useState("");
  const save = useMutation({
    mutationFn: (values: Record<string, string>) =>
      api<{ events: EventItem[] }>(path, form(values)),
    onSuccess: (data, v) => {
      client.setQueryData([path], data);
      void client.invalidateQueries({ queryKey: [base + "chat/upcoming/"] });
      if (v.action === "add") {
        name("");
        note("");
        start("");
        end("");
      }
    },
  });
  return (
    <Section icon={CalendarDays} title="Lịch và nhắc việc">
      <div className="flex flex-wrap gap-2">
        <Choice
          label="Loại sự kiện"
          options={["Lịch thi", "Ngày nghỉ", "Cuộc họp", "Nhắc việc", "Khác"]}
          value={kind}
          change={setKind}
        />
        <Choice
          label="Phạm vi"
          options={scopes.map((c, i) =>
            !i ? "Tất cả lớp" : i <= 5 ? "Khối " + c : c,
          )}
          value={scope}
          change={setScope}
        />
      </div>
      <Input
        aria-label="Tên sự kiện"
        placeholder="Tên sự kiện"
        value={title}
        maxLength={200}
        onChange={(e) => name(e.target.value)}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          Ngày bắt đầu
          <DatePicker
            aria-label="Ngày bắt đầu"
            value={starts}
            onDateChange={start}
          />
        </div>
        <div>
          Kết thúc (tùy chọn)
          <DatePicker
            aria-label="Ngày kết thúc"
            value={ends}
            onDateChange={end}
          />
        </div>
      </div>
      <Input
        aria-label="Ghi chú"
        placeholder="Ghi chú"
        value={notes}
        maxLength={2000}
        onChange={(e) => note(e.target.value)}
      />
      <p>
        Ngày nghỉ trên lịch không tự hủy tiết dạy. Đánh dấu các tiết nghỉ ở bản
        xem trước.
      </p>
      <Button
        className="w-fit"
        disabled={!starts || !title.trim() || save.isPending}
        onClick={() =>
          save.mutate({
            action: "add",
            kind: ["exam", "holiday", "meeting", "reminder", "other"][kind],
            starts,
            ends,
            title,
            notes,
            classCode: scopes[scope],
          })
        }
      >
        Lưu sự kiện
      </Button>
      {(query.error || save.error) && (
        <p role="alert">{(query.error || save.error)?.message}</p>
      )}
      {query.data?.events.map((e) => (
        <div
          className="flex flex-wrap items-center gap-2 border-t pt-2"
          key={e.id}
        >
          <span className="grow wrap-anywhere">
            {e.starts}
            {e.ends !== e.starts ? " – " + e.ends : ""} · {e.kind} ·{" "}
            {e.classCode} {e.title} {e.notes}
          </span>
          {!e.confirmed && (
            <Button
              disabled={save.isPending}
              onClick={() =>
                save.mutate({ action: "confirm", id: String(e.id) })
              }
            >
              Xác nhận
            </Button>
          )}
          {e.fromCalendar ? (
            <a
              className="underline"
              href={"/settings?year=" + base.split("/")[1]}
            >
              Sửa trong năm học
            </a>
          ) : (
            <Button
              disabled={save.isPending}
              variant="outline"
              onClick={() => {
                if (window.confirm("Xóa " + e.title + "?"))
                  save.mutate({ action: "delete", id: String(e.id) });
              }}
            >
              Xóa
            </Button>
          )}
        </div>
      ))}
    </Section>
  );
}
type Parsed = { key: string; kind: string; file: File };
function Documents({
  base,
  config,
  grade,
  setBusy,
  refresh,
}: {
  base: string;
  config: Year;
  grade: number;
  setBusy: Props["setBusy"];
  refresh: () => void;
}) {
  const [files, change] = useState<File[]>([]),
    [parsed, set] = useState<Parsed[]>([]);
  const client = useQueryClient();
  const run = useMutation({
    mutationFn: async (save: boolean) => {
      setBusy(true);
      const checked: Parsed[] = [];
      try {
        for (const file of files) {
          const body = form({ grade: String(grade) });
          body.set("file", file);
          try {
            if (save) {
              body.set("kind", parsed.find((p) => p.file === file)!.kind);
              await api(base + "materials/", body);
              change((old) => old.filter((f) => f !== file));
              set((old) => old.filter((p) => p.file !== file));
            } else {
              const result = await api<{ kind: string; key: string }>(
                base + "chat/inspect/",
                body,
              );
              if (checked.some((c) => c.key === result.key))
                throw Error("Trùng tài liệu " + result.key);
              checked.push({ ...result, file });
            }
          } catch (err) {
            throw Error(file.name + " · " + (err as Error).message);
          }
        }
        if (!save) set(checked);
      } finally {
        if (save)
          await client.invalidateQueries({
            predicate: (q) => String(q.queryKey[0]).startsWith(base),
          });
        setBusy(false);
      }
    },
    onSuccess: (_, save) => {
      if (save) refresh();
    },
  });
  return (
    <div className="grid gap-2">
      <FileUploader
        multiple
        extension=".docx,.pdf"
        label="PPCT, giáo án hoặc mẫu Word"
        files={files}
        busy={run.isPending}
        onFilesChange={(f) => {
          change(f);
          set([]);
          run.reset();
        }}
      />
      {parsed.map((p) => {
        const old =
          p.kind === "template"
            ? config.files?.template
            : config.filesByGrade?.[grade]?.[p.key];
        return (
          <p key={p.key} className="wrap-anywhere">
            {p.file.name} →{" "}
            {p.kind === "template"
              ? "Mẫu chung cả năm"
              : p.key + " · Khối " + grade}
            {old && " · Sẽ thay " + old}
          </p>
        );
      })}
      {run.error && <p role="alert">{run.error.message}</p>}
      <Button
        disabled={!files.length || run.isPending}
        onClick={() => run.mutate(!!parsed.length)}
      >
        {parsed.length ? "Xác nhận lưu vào thư viện" : "Phân tích tài liệu"}
      </Button>
    </div>
  );
}
export function holidays(a: Answer) {
  const result: string[] = [];
  if (a.summary)
    for (
      let d = new Date(a.summary.first);
      d <= new Date(a.summary.last);
      d.setUTCDate(d.getUTCDate() + 1)
    ) {
      const date = d.toISOString().slice(0, 10),
        label = holidayName(date);
      if (label) result.push(date + " · " + label);
    }
  return result;
}
export function Assistant(props: Props) {
  const { base, config, week, classes, onWeek, onNavigate } = props;
  const last = props.initial?.at(-1)?.answer;
  const [text, write] = useState(props.initialText ?? ""),
    [history, update] = useState<Conversation>(props.initial ?? []),
    [panel, show] = useState(
      last?.tool ??
        (new URLSearchParams(location.search).get("open") === "calendar"
          ? "calendar"
          : ""),
    ),
    [grade, choose] = useState(last?.grade ?? props.grade),
    [code, select] = useState(last?.code || classes[0] || ""),
    [loading, lock] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const latest = history.at(-1)?.answer;
  const ask = useMutation({
    mutationFn: (message: string) =>
      api<Answer>(base + "chat/", chatForm(message, week, history)),
    onSuccess: (answer, question) => {
      update((old) => [...old.slice(-29), { question, answer }]);
      if (answer.week !== week) onWeek(answer.week);
      if (answer.grade) {
        choose(answer.grade);
      }
      if (answer.code) select(answer.code);
      show(answer.tool);
      write("");
      requestAnimationFrame(() => {
        if (log.current) scrollChat(log.current);
      });
    },
  });
  const busy = loading || ask.isPending;
  const askWeek = () => ask.mutate("Lịch tuần " + week);
  const report = () => ask.mutate("Báo giảng tuần " + week + " khối " + grade);
  return (
    <section className="grid min-w-0 gap-5">
      <PageHeader
        breadcrumb={["Trang chủ", "Trợ lý"]}
        title="Trợ lý giáo viên"
        actions={
          <>
            {config.year && (
              <ChatHistory
                base={base}
                busy={busy}
                history={history}
                restore={(turns) => {
                  update(turns);
                  write("");
                  show("");
                  ask.reset();
                  const a = turns.at(-1)?.answer;
                  if (a) {
                    onWeek(a.week);
                    choose(a.grade ?? props.grade);
                    select(a.code || classes[0] || "");
                  }
                }}
              />
            )}
            <Choice
              label="Tuần học"
              options={Array.from({ length: 35 }, (_, i) => "Tuần " + (i + 1))}
              value={week - 1}
              disabled={busy}
              change={(i) => ask.mutate("Lịch tuần " + (i + 1))}
            />
          </>
        }
      />
      {!config.year && (
        <EmptyState
          compact
          kind="calendar"
          title="Chưa thiết lập năm học"
          description="Chọn ngày bắt đầu và tạo lớp trên trang chi tiết."
          help={<HelpPanel inline topic="settings" />}
        >
          <Button onClick={() => onNavigate("settings")}>
            Thiết lập năm học
          </Button>
        </EmptyState>
      )}
      <Card className="min-w-0 gap-4 px-4">
        <div
          ref={log}
          role="log"
          aria-label="Hội thoại"
          className="grid max-h-[55dvh] min-w-0 gap-4 overflow-auto p-1"
        >
          {!history.length && (
            <div className="py-5">
              <h2 className="mb-2 text-xl font-medium">
                Thầy cô cần hỗ trợ gì hôm nay?
              </h2>
              <p className="text-muted-foreground">
                Tra cứu học sinh, lớp học, lịch dạy và đề thi. Thầy cô cũng có
                thể xem bài chưa nộp hoặc tạo báo giảng.
              </p>
              {config.year && <Upcoming base={base} />}
            </div>
          )}
          {history.map(({ question, answer: a }, i) => {
            const suggestions = holidays(a);
            return (
              <div
                key={i}
                className="grid min-w-0 gap-2 leading-6 wrap-anywhere"
              >
                <div className="ml-auto rounded-xl bg-muted px-3 py-2">
                  {question}
                </div>
                {a.summary && (
                  <strong className="text-primary">
                    {a.summary.slots.filter((s) => !s.off).length} tiết dạy ·{" "}
                    {a.summary.slots.filter((s) => s.off).length} tiết nghỉ
                  </strong>
                )}
                <AnswerText answer={a} />
                {!!suggestions.length && (
                  <p>Ngày lễ gợi ý, cần xác nhận · {suggestions.join(", ")}</p>
                )}
                {a.links?.map((l) => (
                  <a
                    key={l.url}
                    href={l.url}
                    className="text-primary underline"
                  >
                    Tải {l.label}
                  </a>
                ))}
              </div>
            );
          })}
          {latest && panel === latest.tool && (
            <SetupHelp answer={latest} {...props} />
          )}
          {panel === "report" && (
            <ChatReport
              {...props}
              grade={grade}
              busy={busy}
              refresh={report}
              changeGrade={(g) =>
                ask.mutate("Báo giảng tuần " + week + " khối " + g)
              }
              setBusy={(v) => {
                lock(v);
                props.setBusy(v);
              }}
            />
          )}
        </div>
        {ask.error && <p role="alert">{ask.error.message}</p>}
        {ask.isPending && <p role="status">Đang tra cứu…</p>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={busy} onClick={askWeek}>
            <CalendarDays />
            Lịch tuần {week}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => ask.mutate("Ai chưa nộp bài?")}
          >
            Bài chưa nộp
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => ask.mutate("Báo giảng tuần " + week)}
          >
            <FileUp />
            Tạo báo giảng
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => show("calendar")}
          >
            <Bell />
            Lịch và nhắc việc
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => show("notice")}
          >
            Thông báo lớp
          </Button>
        </div>
        <div className="flex items-end gap-2">
          <Textarea
            value={text}
            maxLength={2000}
            disabled={busy}
            aria-label="Câu hỏi cho trợ lý"
            placeholder="Ví dụ, thứ Tư tuần sau dạy lớp nào?"
            onChange={(e) => write(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                if (text.trim()) ask.mutate(text.trim());
              }
            }}
          />
          <Button
            disabled={busy || !text.trim()}
            onClick={() => ask.mutate(text.trim())}
          >
            <Send />
            Gửi
          </Button>
        </div>
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          Chọn Lịch sử để lưu bản sao.
          <Button
            variant="link"
            disabled={busy}
            onClick={() => {
              update([]);
              write("");
              show("");
              ask.reset();
            }}
          >
            Xóa hội thoại
          </Button>
        </div>
      </Card>
      {panel === "calendar" && (
        <Agenda
          key={latest?.message + String(history.length)}
          base={base}
          classes={classes}
          draft={latest?.draft}
        />
      )}
      {panel === "notice" &&
        (classes.length ? (
          <>
            <Choice
              label="Lớp nhận thông báo"
              options={classes}
              value={classes.indexOf(code)}
              change={(i) => select(classes[i])}
            />
            {config.studentCounts?.[code] ? (
              <Announcements key={code} base={base} classCode={code} />
            ) : (
              <EmptyState
                compact
                kind="classes"
                title={"Lớp " + code + " chưa có học sinh"}
                help={<HelpPanel inline topic="students" />}
              >
                <Button onClick={() => onNavigate("students", code)}>
                  Quản lý học sinh · {code}
                </Button>
              </EmptyState>
            )}
          </>
        ) : (
          <EmptyState
            compact
            kind="classes"
            title="Chưa có lớp nhận thông báo"
            help={<HelpPanel inline topic="classes" />}
          >
            <Button onClick={() => onNavigate("classes")}>Tạo lớp</Button>
          </EmptyState>
        ))}
      {panel === "results" && (
        <Button onClick={() => onNavigate("results", latest?.code)}>
          Xem kết quả
        </Button>
      )}
      {panel === "review" && latest && (
        <Review key={history.length} source={latest.message} />
      )}
      {panel === "files" && !latest?.fixes?.length && (
        <Button onClick={() => props.openFiles(grade, 1)}>
          Thư viện tài liệu
        </Button>
      )}
      {(panel === "week" || panel === "report") && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => onNavigate("week")}>
            Xem trước tuần {week}
          </Button>
          <Button variant="outline" onClick={() => onNavigate("timetable")}>
            Thời khóa biểu
          </Button>
          {latest?.code && (
            <Button onClick={() => onNavigate("students", latest.code)}>
              Mở lớp {latest.code}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
function Review({ source }: { source: string }) {
  const [draft, edit] = useState(() =>
    source
      .split("\n")
      .slice(1)
      .map(
        (line, i) =>
          "Bài " +
          (i + 1) +
          ". Đọc và nêu ví dụ cho mục tiêu sau.\n" +
          line +
          "\nVí dụ của em: ______",
      )
      .join("\n\n"),
  );
  return (
    <Section
      icon={NotebookPen}
      title="Phiếu ôn tập"
      summary="Kiểm tra và sửa trước khi tải"
    >
      <Textarea
        aria-label="Nội dung ôn tập"
        value={draft}
        onChange={(e) => edit(e.target.value)}
      />
      <Button
        disabled={!draft.trim()}
        onClick={() => {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(
            new Blob([draft], { type: "text/plain;charset=utf-8" }),
          );
          a.download = "On-tap.txt";
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 30000);
        }}
      >
        Duyệt và tải phiếu
      </Button>
    </Section>
  );
}

export type ReportContext = Pick<
  Props,
  "base" | "config" | "openFiles" | "setBusy" | "onNavigate"
> & { dirty?: boolean };
export function ChatReport({
  base,
  config,
  week,
  grade,
  busy,
  dirty,
  setBusy,
  openFiles,
  onNavigate,
  refresh: report,
  changeGrade,
}: ReportContext & {
  week: number;
  grade: number;
  busy: boolean;
  refresh: () => void;
  changeGrade: (g: number) => void;
}) {
  const scheduled = hasSchedule(config, week);
  const path = base + "weeks/" + week + "/overview/";
  const query = useQuery({
    queryKey: [path, "chat"],
    queryFn: () => api<{ plans: Record<string, Draft> }>(path),
    enabled: scheduled,
  });
  const plans = query.data?.plans ?? {};
  const weekly = base + "weeks/" + week + "/";
  const [all, setAll] = useState(false);
  const selected = all ? plans : plans[grade] ? { [grade]: plans[grade] } : {};
  return (
    <section
      aria-label="Báo giảng trong hội thoại"
      data-chat-report
      className="grid min-w-0 gap-3 p-1 text-sm leading-normal wrap-anywhere"
    >
      {dirty && (
        <p role="alert">Lưu thay đổi trên trang trước khi xuất báo giảng.</p>
      )}
      <>
        <Section icon={FileUp} title={"Tài liệu · Tuần " + week}>
          <div>
            <Choice
              label="Khối tài liệu"
              options={[1, 2, 3, 4, 5].map((g) => "Khối " + g)}
              value={grade - 1}
              disabled={busy}
              change={(i) => {
                changeGrade(i + 1);
                setAll(false);
              }}
            />
          </div>
          <Documents
            key={grade}
            base={base}
            config={config}
            grade={grade}
            setBusy={setBusy}
            refresh={report}
          />
        </Section>
        <Button variant="outline" disabled={busy} onClick={() => setAll(!all)}>
          {all ? "Chỉ khối " + grade : "Chọn nhiều khối để xuất ZIP"}
        </Button>
        {query.error ? (
          <Notice tone="error" title="Không tải được lịch tuần">
            {query.error.message}
            <Button onClick={() => onNavigate("timetable")}>
              Kiểm tra thời khóa biểu
            </Button>
          </Notice>
        ) : scheduled && query.isPending ? (
          <p role="status">Đang kiểm tra lịch…</p>
        ) : Object.keys(selected).length ? (
          <>
            <p>
              Kiểm tra lịch và tài liệu trước khi chọn cách xuất. Lần xuất đầu
              sẽ lưu bản nháp tuần.
            </p>
            <ExportPanel
              key={weekly + grade + all}
              page="export"
              weekly={weekly}
              plans={selected}
              filesByGrade={config.filesByGrade ?? {}}
              template={!!config.files?.template}
              dirty={busy || dirty || query.isFetching}
              navigate={(id) => onNavigate(id, undefined, week)}
              openFiles={openFiles}
            />
          </>
        ) : (
          <EmptyState
            compact
            kind="calendar"
            title={"Khối " + grade + " chưa có lịch dạy"}
            help={<HelpPanel inline topic="timetable" />}
          >
            <Button onClick={() => onNavigate("timetable")}>
              Mở thời khóa biểu
            </Button>
          </EmptyState>
        )}
      </>
    </section>
  );
}

export function scrollChat(log: HTMLElement) {
  const card = log.querySelector<HTMLElement>(
    "[data-chat-help],[data-chat-report]",
  );
  log.scrollTop = card
    ? log.scrollTop +
      card.getBoundingClientRect().top -
      log.getBoundingClientRect().top -
      8
    : log.scrollHeight;
}
