import { points } from "./bonusRules";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ClipboardCheck,
  BookOpenCheck,
  Check,
  Download,
  Pencil,
  Presentation,
  RefreshCw,
  Shuffle,
  Star,
  UserRound,
} from "lucide-react";
import { api } from "./lib/api";
import { Notice } from "./Notice";
import { Button, buttonVariants } from "./components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
  DialogClose,
} from "./components/ui/dialog";
import { Input } from "./components/ui/input";
import { Label } from "./components/ui/label";
import { Badge } from "./components/ui/badge";
import { focusInSection, Section } from "./components/shared/Section";
import { DatePicker } from "./components/shared/DatePicker";
import { EmptyState } from "./components/shared/EmptyState";
import { Disclosure } from "./components/shared/Disclosure";
import { SearchField } from "./components/layout/PageChrome";
import type { Year } from "./PlanForm";
import { Choice } from "./Schedule";

const marks = {
  ready: "Thuộc bài",
  unready: "Chưa thuộc",
  absent: "Vắng",
  skip: "Bỏ qua",
};
type Entry = {
  id: number;
  day: string;
  round: number;
  result: keyof typeof marks;
  student: number;
  revision: number;
  note: string;
  score: number | null;
};
type Student = {
  attendance: string;
  id: number;
  code: string;
  name: string;
  bonus: number;
  ready: number;
  unready: number;
  history: Entry[];
  practice: {
    id: number;
    title: string;
    best: number;
    attempts: number;
    points: number | null;
  }[];
  exams: { id: number; title: string; score: number | null; maximum: number }[];
};
type Data = {
  roster: number;
  day: string;
  round: number;
  available: number[];
  eligible: number;
  pending: Entry | null;
  students: Student[];
};
const displayDate = (date: string) => date.split("-").reverse().join("/");
const normalize = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");

function Mark({
  entry,
  busy,
  save,
  cancel,
}: {
  entry: Entry;
  busy: boolean;
  save: (body: Record<string, string>) => void;
  cancel?: () => void;
}) {
  const [note, setNote] = useState(entry.note);
  const [score, setScore] = useState(entry.score?.toString() ?? "");
  return (
    <div className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
        <Label className="grid leading-5">
          Điểm /10 (tùy chọn)
          <Input
            disabled={busy}
            inputMode="decimal"
            value={score}
            onChange={(e) => setScore(e.target.value)}
            placeholder="Ví dụ 8,5"
          />
        </Label>
        <Label className="grid leading-5">
          Ghi chú riêng (tùy chọn)
          <Input
            disabled={busy}
            maxLength={250}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Nội dung cần ôn lại"
          />
        </Label>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {Object.entries(marks).map(([value, label]) => (
          <Button
            key={value}
            size="lg"
            disabled={busy || (!!score && ["absent", "skip"].includes(value))}
            variant={value === "ready" ? "default" : "outline"}
            onClick={() =>
              save({
                action: "record",
                id: String(entry.id),
                revision: String(entry.revision),
                result: value,
                note,
                score,
              })
            }
          >
            {value === "ready" && <Check aria-hidden />}
            {label}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-1 text-sm text-muted-foreground">
        <span>Chọn kết quả để lưu. Vắng và Bỏ qua không tính điểm.</span>
        {cancel && (
          <Button disabled={busy} variant="ghost" onClick={cancel}>
            Hủy sửa
          </Button>
        )}
      </div>
    </div>
  );
}

export function Notebook({ base, code }: { base: string; code: string }) {
  const year = Number(base.split("/")[1]);
  const min = year + "-08-01",
    max = year + 1 + "-07-31";
  const config = useQueryClient().getQueryData<Year>([base]);
  const [day, setDay] = useState(() => {
    const requested = new URL(location.href).searchParams.get("oralDate");
    const date =
      requested && /^\d{4}-\d{2}-\d{2}$/.test(requested)
        ? requested
        : new Intl.DateTimeFormat("en-CA", {
            timeZone: "Asia/Ho_Chi_Minh",
          }).format(new Date());
    const first = config?.firstMonday;
    return date >= min && date <= max
      ? date
      : first && first >= min && first <= max
        ? first
        : min;
  });
  return (
    <div className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor="oral-date">Ngày trả bài</Label>
        <div className="w-44 max-w-full">
          <DatePicker
            id="oral-date"
            aria-label="Ngày trả bài"
            min={min}
            max={max}
            value={day}
            onDateChange={(value) => {
              setDay(value);
              const u = new URL(location.href);
              u.searchParams.set("oralDate", value);
              history.replaceState(history.state, "", u);
            }}
          />
        </div>
      </div>
      {day ? (
        <DayBook key={day} base={base} code={code} day={day} />
      ) : (
        <Notice tone="warning" title="Chọn ngày trả bài để mở sổ." />
      )}
    </div>
  );
}

function DayBook({
  base,
  code,
  day,
}: {
  base: string;
  code: string;
  day: string;
}) {
  const client = useQueryClient();
  const prefix = base + "notebook/?class=" + encodeURIComponent(code);
  const path = prefix + "&date=" + day;
  const query = useQuery({
    queryKey: [path],
    queryFn: () => api<Data>(path),
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const [presenting, setPresenting] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const [edit, setEdit] = useState<Entry>();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState(0);
  const [feedback, setFeedback] = useState("");
  const mutation = useMutation({
    mutationFn: ({
      fields,
      date,
    }: {
      fields: Record<string, string>;
      date: string;
    }) => {
      const form = new FormData();
      form.set("roster", String(query.data?.roster));
      for (const [k, v] of Object.entries(fields)) form.set(k, v);
      return api(prefix + "&date=" + date, form);
    },
    onSuccess: async (_, { fields }) => {
      setEdit(undefined);
      await client.invalidateQueries({ queryKey: [path] });
      if (
        !presenting &&
        (fields.action === "draw" || fields.action === "next")
      ) {
        focusInSection(heading.current);
        heading.current?.scrollIntoView({ block: "nearest" });
      }
      if (fields.result)
        setFeedback("Đã lưu · " + marks[fields.result as keyof typeof marks]);
    },
  });
  const save = (fields: Record<string, string>, date = day) => {
    setFeedback("");
    mutation.mutate({ fields, date });
  };
  const busy = mutation.isPending || query.isFetching;
  const data = query.data;
  if (!data)
    return query.isError ? (
      <Notice tone="error" title="Không mở được sổ">
        {query.error.message}
        <Button variant="outline" onClick={() => query.refetch()}>
          Thử lại
        </Button>
      </Notice>
    ) : (
      <p role="status">Đang mở sổ…</p>
    );
  const { students, pending, available, eligible, round } = data;
  const current = students.find((s) => s.id === pending?.student);
  const next = available.length === 0 && eligible > 0;
  const markAttendance = (changes: Student[], value: string) => {
    save({
      action: "attendance",
      changes: JSON.stringify(
        Object.fromEntries(changes.map((s) => [s.id, [s.attendance, value]])),
      ),
    });
  };
  const unmarked = students.filter((s) => !s.attendance);
  const draw = (id?: number) =>
    save({
      action: next ? "next" : "draw",
      round: String(round),
      student: id ? String(id) : "",
    });
  const visible = students.filter(
    (s) =>
      normalize(s.name + " " + s.code).includes(normalize(search.trim())) &&
      (filter === 0 ||
        (filter === 1
          ? s.history.find(
              (h) => h.result === "ready" || h.result === "unready",
            )?.result === "unready"
          : !(s.ready + s.unready))),
  );
  const params = new URLSearchParams({ year: base.split("/")[1], class: code });
  const problem = mutation.error || query.error;
  const failure = problem && (
    <Notice tone="error" title="Cần kiểm tra lại">
      {problem.message}
      <Button
        variant="outline"
        onClick={() => {
          setEdit(undefined);
          mutation.reset();
          void query.refetch();
        }}
      >
        Tải lại sổ
      </Button>
    </Notice>
  );
  const presentation = (
    <Dialog open={presenting} onOpenChange={setPresenting}>
      <DialogTrigger
        render={
          <Button
            variant="outline"
            size="lg"
            className="max-sm:w-full"
            disabled={!!edit || busy || (!eligible && !current)}
          />
        }
      >
        <Presentation aria-hidden /> Trình chiếu tên
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="inset-0 h-dvh w-screen max-w-none translate-x-0 translate-y-0 content-center justify-items-center gap-6 overflow-auto rounded-none bg-background text-center text-foreground duration-0 sm:max-w-none data-open:animate-none data-closed:animate-none"
      >
        <DialogTitle className="text-xl">
          Lớp {code} · Vòng {round}
        </DialogTitle>
        <DialogDescription className="sr-only">
          Chỉ trình chiếu tên học sinh. Dừng chia sẻ màn hình trước khi quay lại
          sổ.
        </DialogDescription>
        <p
          role="status"
          className="max-w-full min-w-0 text-4xl font-bold wrap-anywhere sm:text-6xl"
        >
          {current?.name ?? (busy ? "Đang chọn…" : "Ai sẽ trả bài?")}
        </p>
        {!current && (
          <Button size="lg" disabled={busy || !eligible} onClick={() => draw()}>
            <Shuffle aria-hidden />
            {next ? "Gọi vòng tiếp theo" : "Gọi ngẫu nhiên"}
          </Button>
        )}
        {problem && (
          <p role="alert">Không thể cập nhật. Hãy quay lại sổ để kiểm tra.</p>
        )}
        <div className="grid justify-items-center gap-2">
          <p className="text-sm text-muted-foreground">
            Dừng chia sẻ màn hình trước khi mở lại sổ.
          </p>
          <DialogClose render={<Button variant="outline" />}>
            Quay lại sổ
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
  return (
    <>
      <Section
        title="Trả bài miệng"
        headingRef={heading}
        icon={Shuffle}
        summary={
          "Vòng " +
          round +
          " · Chưa gọi " +
          available.length +
          "/" +
          eligible +
          " học sinh"
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          {pending && current ? (
            <div
              role="status"
              className="min-w-0 basis-60 grow wrap-anywhere rounded-lg bg-muted p-4 text-center motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95"
            >
              <p className="text-sm text-muted-foreground">
                Mã học sinh · {current.code}
              </p>
              <p className="mt-1 text-2xl font-bold sm:text-3xl">
                {current.name}
              </p>
            </div>
          ) : (
            <div className="grid min-w-0 basis-60 grow gap-1">
              <strong className="text-base">
                {!students.length
                  ? "Lớp chưa có học sinh"
                  : !eligible
                    ? "Cả lớp đang vắng"
                    : next
                      ? "Đã gọi hết vòng này"
                      : "Mỗi em một lượt trong vòng"}
              </strong>
              <p className="text-muted-foreground">
                {!students.length
                  ? "Thêm học sinh trong tab Học sinh để bắt đầu."
                  : next
                    ? "Mở vòng mới để gọi lại các em có mặt."
                    : !eligible
                      ? "Kiểm tra điểm danh và các lượt đã ghi vắng."
                      : "Bỏ qua học sinh vắng hoặc có phép. Mở tên học sinh bên dưới để gọi đích danh."}
              </p>
            </div>
          )}
          <div className="flex gap-2 max-sm:w-full max-sm:flex-col">
            {presentation}
            {!pending && (
              <Button
                size="lg"
                className="max-sm:w-full"
                disabled={busy || !eligible || !!edit}
                onClick={() => draw()}
              >
                <Shuffle aria-hidden />
                {next ? "Gọi vòng tiếp theo" : "Gọi ngẫu nhiên"}
              </Button>
            )}
          </div>
        </div>
        {pending && (
          <Mark key={pending.id} entry={pending} busy={busy} save={save} />
        )}
        {feedback && (
          <p role="status" className="font-medium">
            {feedback}
          </p>
        )}
        {!edit && mutation.variables?.fields.action !== "attendance" && failure}
      </Section>
      <Section
        title="Điểm danh nhanh"
        icon={ClipboardCheck}
        summary={
          students.length - unmarked.length + "/" + students.length + " đã ghi"
        }
        defaultOpen={false}
      >
        <p>
          Trạng thái được lưu ngay cho ngày {displayDate(day)} và dùng chung với
          lớp chủ nhiệm. Ghi vắng khi trả bài chỉ áp dụng cho vòng gọi trong
          ngày.
        </p>
        {unmarked.length > 0 && (
          <Button
            className="h-auto min-h-11 whitespace-normal sm:w-fit"
            variant="outline"
            disabled={busy || !!edit}
            onClick={() => markAttendance(unmarked, "present")}
          >
            Đánh dấu có mặt cho {unmarked.length} em chưa ghi
          </Button>
        )}
        {mutation.variables?.fields.action === "attendance" && failure}
        {students.map((s) => (
          <div
            key={s.id}
            className="flex flex-wrap items-center justify-between gap-2 border-t pt-2"
          >
            <span className="font-medium">
              {s.name} · {s.code}
            </span>
            <div
              role="group"
              aria-label={"Điểm danh " + s.name + " · " + s.code}
              className="grid grid-cols-2 gap-2 max-sm:w-full sm:grid-cols-4"
            >
              {Object.entries({
                present: "Có mặt",
                absent: "Vắng",
                late: "Muộn",
                excused: "Có phép",
              }).map(([state, label]) => (
                <Button
                  key={state}
                  aria-pressed={state === s.attendance}
                  disabled={busy || !!edit}
                  variant={state === s.attendance ? "default" : "outline"}
                  onClick={() =>
                    markAttendance([s], s.attendance === state ? "" : state)
                  }
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>
        ))}
      </Section>
      <Section
        title="Sổ theo dõi cả năm"
        onOpenChange={(open) => {
          if (!open) setEdit(undefined);
        }}
        icon={BookOpenCheck}
        summary={students.length + " học sinh"}
      >
        <div className="flex flex-wrap items-center gap-2">
          <SearchField
            className="min-w-0 grow basis-48"
            aria-label="Tìm trong sổ"
            placeholder="Tìm tên hoặc mã học sinh"
            value={search}
            onChange={(e) => {
              setEdit(undefined);
              setSearch(e.target.value);
            }}
          />
          <Choice
            label="Lọc kết quả trả bài"
            options={[
              "Tất cả học sinh",
              "Chưa thuộc lần gần nhất",
              "Chưa trả bài",
            ]}
            value={filter}
            change={(value) => {
              setEdit(undefined);
              setFilter(value);
            }}
            className="max-w-full max-sm:grow"
          />
          <Button
            variant="outline"
            disabled={busy}
            aria-label="Làm mới sổ"
            onClick={() => query.refetch()}
          >
            <RefreshCw aria-hidden />
          </Button>
          <a
            className={buttonVariants({
              variant: "outline",
              className: "max-sm:grow",
            })}
            href={"/api/" + path + "&xlsx=1"}
          >
            <Download aria-hidden />
            Xuất Excel
          </a>
        </div>
        {!visible.length && (
          <EmptyState
            compact
            kind="filter"
            title="Không có học sinh phù hợp."
          />
        )}
        {visible.map((s) => (
          <Disclosure
            key={s.id}
            keepMounted={false}
            onOpenChange={(open) => {
              if (!open && edit?.student === s.id) setEdit(undefined);
            }}
            title={
              <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span>
                  {s.name}{" "}
                  <span className="font-normal text-muted-foreground">
                    · {s.code}
                  </span>
                </span>
                <span className="text-sm font-normal">
                  {s.ready + s.unready
                    ? s.ready + " thuộc · " + s.unready + " chưa thuộc"
                    : "Chưa trả bài"}
                </span>
                <Badge variant={s.bonus ? "default" : "outline"}>
                  <Star aria-hidden />+{points(s.bonus)} điểm
                </Badge>
              </span>
            }
          >
            <div className="grid gap-3">
              {!pending && available.includes(s.id) && (
                <Button
                  className="w-fit"
                  variant="outline"
                  disabled={busy || !!edit}
                  onClick={() => draw(s.id)}
                >
                  <UserRound aria-hidden />
                  Gọi trả bài
                </Button>
              )}
              <strong>Trả bài miệng</strong>
              {!s.history.length && (
                <span className="text-muted-foreground">
                  Chưa có lượt đã lưu.
                </span>
              )}
              {s.history.map((h) => (
                <div key={h.id} className="grid gap-2 border-b pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p>
                        {displayDate(h.day)} · Vòng {h.round} ·{" "}
                        {marks[h.result]}
                        {h.score !== null ? " · " + h.score + "/10" : ""}
                      </p>
                      {h.note && (
                        <p className="text-muted-foreground">{h.note}</p>
                      )}
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy || !!pending || !!edit}
                      onClick={() => {
                        setEdit(h);
                        mutation.reset();
                        setFeedback("");
                      }}
                    >
                      <Pencil aria-hidden />
                      Sửa
                    </Button>
                  </div>
                  {edit?.id === h.id && (
                    <>
                      <Mark
                        entry={edit}
                        busy={busy}
                        save={(fields) => save(fields, edit.day)}
                        cancel={() => setEdit(undefined)}
                      />
                      {failure}
                    </>
                  )}
                </div>
              ))}
              <strong>Ôn tập · +{points(s.bonus)} điểm</strong>
              {!s.practice.length && (
                <p className="text-muted-foreground">Chưa nộp bài ôn tập.</p>
              )}
              {s.practice.map((p) => (
                <div key={p.id}>
                  <a
                    className="font-medium underline underline-offset-4"
                    href={"/practice/" + p.id + "/stats?" + params}
                  >
                    {p.title}
                  </a>
                  <p>
                    Tốt nhất {p.best}/10 · {p.attempts} lượt ·{" "}
                    {p.points === null
                      ? "Không tính điểm cộng"
                      : "+" + points(p.points) + " điểm"}
                  </p>
                </div>
              ))}
              <strong>Đề thi · Lượt nộp gần nhất</strong>
              {!s.exams.length && (
                <p className="text-muted-foreground">Chưa nộp bài thi.</p>
              )}
              {s.exams.map((e) => (
                <p key={e.id}>
                  <a
                    className="font-medium underline underline-offset-4"
                    href={"/assessments/" + e.id + "?" + params}
                  >
                    {e.title}
                  </a>{" "}
                  · {e.score === null ? "Chờ chấm" : e.score + "/" + e.maximum}
                </p>
              ))}
            </div>
          </Disclosure>
        ))}
      </Section>
    </>
  );
}
