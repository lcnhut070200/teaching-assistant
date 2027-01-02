import { FieldSet, FieldLegend, FieldError } from "./components/ui/field";
import { useContext, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { createPortal } from "react-dom";
import {
  CalendarDays,
  LoaderCircle,
  ChevronLeft,
  ChevronRight,
  Plus,
  Printer,
  Repeat,
  BriefcaseBusiness,
  Music,
  Users,
  Leaf,
  GraduationCap,
} from "lucide-react";
import { api } from "./lib/api";
import { cn } from "./lib/utils";
import { PageNavigation } from "./components/layout/PageChrome";
import { Button, buttonVariants } from "./components/ui/button";
import { Section } from "./components/shared/Section";
import { Card } from "./components/ui/card";
import { Checkbox } from "./components/ui/checkbox";
import { Label } from "./components/ui/label";
import { Input } from "./components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "./components/ui/dialog";
import { TableCell } from "./components/ui/table";
import {
  TimetableToolbar,
  TimetableGrid,
  names,
  periods,
  sessions,
} from "./TimetableGrid";
import { lessonPresentation, lessonStyle } from "./lessonPresentation";
import { useIsMobile } from "./hooks/use-mobile";
import { DatePicker } from "./components/shared/DatePicker";
import { EmptyState } from "./components/shared/EmptyState";
import { Choice, type Lesson as CurriculumLesson } from "./Schedule";
import { Notice } from "./Notice";
import { HelpPanel } from "./HelpCenter";
import { toast } from "./components/ui/toast";

const kinds = {
  training: ["Tập huấn", GraduationCap, "bg-violet-500/10 border-violet-500"],
  club: ["Ngoại khóa", Leaf, "bg-emerald-500/10 border-emerald-500"],
  work: ["Lao động", BriefcaseBusiness, "bg-orange-500/10 border-orange-500"],
  arts: ["Văn nghệ, thể thao", Music, "bg-sky-500/10 border-sky-500"],
  meeting: ["Họp chuyên môn", Users, "bg-amber-500/10 border-amber-500"],
  other: ["Khác", CalendarDays, "bg-muted border-muted-foreground"],
} as const;
const keys = Object.keys(kinds) as (keyof typeof kinds)[];
type Position = {
  date: string;
  session: number;
  first: number;
  last: number;
  title: string;
};
type Lesson = Position & {
  subject?: string;
  code: string;
  off: boolean;
  lesson?: CurriculumLesson | null;
};
type Activity = Position & {
  id?: number;
  revision?: number;
  kind: keyof typeof kinds;
  place: string;
  notes: string;
  classes: string[];
  starts: string;
  until: string;
};
type Entry = Lesson | Activity;
type Week = {
  monday: string;
  week: number | null;
  calendarWeek?: number | null;
  firstDay?: string | null;
  today: string;
  warning: string;
  reviewWeek?: number;
  slots: Lesson[];
  activities: Activity[];
  holidays: {
    title: string;
    starts: string;
    ends: string | null;
    class_code: string;
  }[];
};
type Props = {
  base: string;
  classes: string[];
  code?: string;
  configured?: boolean;
};
const shift = (date: string, n: number) =>
  new Date(Date.parse(date) + 86400000 * n).toISOString().slice(0, 10);
const short = (day: string) => day.slice(8) + "/" + day.slice(5, 7);
const time = (e: Position) =>
  sessions[e.session] +
  " · Tiết " +
  e.first +
  (e.first === e.last ? "" : "–" + e.last);
const newEntry = (
  day: string,
  code: string,
  session = 0,
  period = 1,
): Activity => ({
  date: day,
  starts: day,
  until: "",
  first: period,
  last: period,
  session,
  classes: code ? [code] : [],
  title: "",
  kind: "club",
  place: "",
  notes: "",
});

function ActivityEditor({
  base,
  classes,
  entry,
  close,
  after,
}: {
  base: string;
  classes: string[];
  entry: Activity;
  close: () => void;
  after: (day: string) => void;
}) {
  const [value, set] = useState(entry);
  const [attempted, setAttempted] = useState(false);
  const [remove, confirm] = useState(false);
  const [repeat, toggle] = useState(
    !!entry.until && entry.until !== entry.starts,
  );
  const year = Number(base.split("/")[1]);
  const update = (fields: Partial<Activity>) =>
    set((old) => ({ ...old, ...fields }));
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: async () => {
      const form = new FormData();
      form.set("action", remove ? "delete" : entry.id ? "edit" : "create");
      for (const key of [
        "id",
        "revision",
        "title",
        "kind",
        "starts",
        "session",
        "first",
        "last",
        "place",
        "notes",
      ] as const)
        form.set(key, String(value[key] ?? ""));
      form.set("until", repeat ? value.until : value.starts);
      for (const cls of value.classes) form.append("classes", cls);
      return api(base + "schedule/", form);
    },
    onSuccess: async () => {
      await client.invalidateQueries({
        predicate: (q) => {
          const key = String(q.queryKey[0]);
          return (
            key.startsWith(base + "schedule/") ||
            key.startsWith(base + "weeks/") ||
            key === base + "chat/upcoming/" ||
            key === base + "submissions/"
          );
        },
      });
      toast.add({
        type: "success",
        title: remove ? "Đã xóa hoạt động." : "Đã lưu hoạt động.",
      });
      after(remove ? entry.date : value.starts);
    },
  });
  const busy = save.isPending;
  const firstDay = year + "-08-01",
    lastDay = year + 1 + "-07-31";
  const inYear = (date: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= firstDay && date <= lastDay;
  const outside =
    "Chọn ngày từ 01/08/" + year + " đến 31/07/" + (year + 1) + ".";
  const issues = {
    "extra-title": !value.title.trim() ? "Nhập tên hoạt động." : "",
    "extra-date": !value.starts
      ? "Chọn ngày bắt đầu."
      : !inYear(value.starts)
        ? outside
        : "",
    "extra-last":
      value.last < value.first
        ? "Tiết kết thúc phải bằng hoặc sau tiết bắt đầu."
        : "",
    "extra-until": !repeat
      ? ""
      : !value.until
        ? "Chọn ngày kết thúc lặp hằng tuần."
        : !inYear(value.until)
          ? outside
          : value.until < value.starts
            ? "Ngày kết thúc không được trước ngày bắt đầu."
            : "",
  };
  function validation(id: keyof typeof issues) {
    return attempted && issues[id]
      ? { "aria-invalid": true as const, "aria-describedby": id + "-error" }
      : {};
  }
  function feedback(id: keyof typeof issues) {
    return attempted && issues[id] ? (
      <FieldError id={id + "-error"}>{issues[id]}</FieldError>
    ) : null;
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent
        mobileFull
        className="max-h-[90dvh] overflow-auto sm:max-w-xl"
        showCloseButton={!busy}
      >
        <DialogHeader>
          <DialogTitle>
            {remove
              ? "Xóa hoạt động?"
              : entry.id
                ? "Sửa hoạt động"
                : "Thêm hoạt động ngoài PPCT"}
          </DialogTitle>
          <DialogDescription>
            {remove
              ? entry.title + " · " + time(entry)
              : "Hoạt động được lưu theo ngày trên lịch tuần và không thay đổi thứ tự bài dạy trong PPCT."}{" "}
            {entry.id &&
              entry.starts !== entry.until &&
              "Thay đổi áp dụng cho toàn bộ chuỗi hằng tuần."}
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="grid min-w-0 gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (busy) return;
            if (!remove) {
              setAttempted(true);
              const invalid = Object.entries(issues).find(
                ([, message]) => message,
              );
              if (invalid) {
                const field = e.currentTarget.querySelector<HTMLElement>(
                  "#" + invalid[0],
                );
                requestAnimationFrame(() => field?.focus());
                return;
              }
            }
            save.mutate();
          }}
        >
          {!remove && (
            <>
              <div className="grid gap-2">
                <Label htmlFor="extra-title">Tên hoạt động</Label>
                <Input
                  {...validation("extra-title")}
                  id="extra-title"
                  value={value.title}
                  required
                  maxLength={150}
                  placeholder="Ví dụ, tập kèn trống"
                  onChange={(e) => update({ title: e.target.value })}
                />
                {feedback("extra-title")}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-2">
                  <Label htmlFor="extra-kind">Loại hoạt động</Label>
                  <Choice
                    id="extra-kind"
                    label="Loại hoạt động"
                    className="w-full"
                    options={keys.map((k) => kinds[k][0])}
                    value={keys.indexOf(value.kind)}
                    change={(i) => update({ kind: keys[i] })}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="extra-date">Ngày bắt đầu</Label>
                  <DatePicker
                    {...validation("extra-date")}
                    id="extra-date"
                    min={year + "-08-01"}
                    max={year + 1 + "-07-31"}
                    required
                    value={value.starts}
                    onDateChange={(starts) => update({ starts })}
                  />
                  {feedback("extra-date")}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(["session", "first", "last"] as const).map((key, i) => {
                  const label = ["Buổi", "Từ tiết", "Đến tiết"][i];
                  return (
                    <div key={key} className="grid gap-2">
                      <Label htmlFor={"extra-" + key}>{label}</Label>
                      <Choice
                        className="w-full"
                        id={"extra-" + key}
                        {...(key === "last" ? validation("extra-last") : {})}
                        label={label}
                        options={i ? periods.map(String) : sessions}
                        value={value[key] - (i ? 1 : 0)}
                        change={(n) =>
                          update(
                            key === "first"
                              ? {
                                  first: n + 1,
                                  last: Math.max(n + 1, value.last),
                                }
                              : key === "last"
                                ? { last: n + 1 }
                                : { session: n },
                          )
                        }
                      />
                    </div>
                  );
                })}
              </div>
              {feedback("extra-last")}
              <Label>
                <Checkbox checked={repeat} onCheckedChange={toggle} />
                <Repeat aria-hidden className="size-4" /> Lặp lại hằng tuần
              </Label>
              {repeat && (
                <div className="grid gap-2">
                  <Label htmlFor="extra-until">Lặp đến hết ngày</Label>
                  <DatePicker
                    required
                    min={value.starts || year + "-08-01"}
                    max={year + 1 + "-07-31"}
                    {...validation("extra-until")}
                    id="extra-until"
                    value={value.until}
                    onDateChange={(until) => update({ until })}
                  />
                  {feedback("extra-until")}
                </div>
              )}
              {classes.length > 0 && (
                <FieldSet className="grid gap-2">
                  <FieldLegend className="mb-2 font-medium">
                    Lớp tham gia ·{" "}
                    {value.classes.length || "Hoạt động chung của giáo viên"}
                  </FieldLegend>
                  <div className="flex max-h-32 flex-wrap gap-x-5 gap-y-3 overflow-auto rounded-lg border p-3">
                    {classes.map((c) => (
                      <Label key={c}>
                        <Checkbox
                          checked={value.classes.includes(c)}
                          onCheckedChange={(on) =>
                            update({
                              classes: on
                                ? [...value.classes, c]
                                : value.classes.filter((x) => x !== c),
                            })
                          }
                        />
                        {c}
                      </Label>
                    ))}
                  </div>
                </FieldSet>
              )}
              <div className="grid gap-2">
                <Label htmlFor="extra-place">Địa điểm (tùy chọn)</Label>
                <Input
                  id="extra-place"
                  maxLength={120}
                  value={value.place}
                  onChange={(e) => update({ place: e.target.value })}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="extra-note">Ghi chú riêng (tùy chọn)</Label>
                <Input
                  id="extra-note"
                  maxLength={500}
                  value={value.notes}
                  onChange={(e) => update({ notes: e.target.value })}
                />
              </div>
            </>
          )}
          {save.error && <Notice tone="error" title={save.error.message} />}
          <DialogFooter className="flex-wrap">
            {entry.id && !remove && (
              <Button
                type="button"
                variant="destructive"
                className="sm:mr-auto"
                disabled={busy}
                onClick={() => {
                  save.reset();
                  confirm(true);
                }}
              >
                Xóa hoạt động
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => (remove ? confirm(false) : close())}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              disabled={busy}
              variant={remove ? "destructive" : "default"}
            >
              {busy ? "Đang lưu…" : remove ? "Xác nhận xóa" : "Lưu hoạt động"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function TimetableActivityAction({
  year,
  classes,
  code,
  firstMonday,
  selectedMonday,
  dirty,
}: {
  year: number;
  classes: string[];
  code: string;
  firstMonday?: string | null;
  selectedMonday?: string;
  dirty: boolean;
}) {
  const [entry, edit] = useState<Activity>();
  const [savedDay, setSavedDay] = useState("");
  return (
    <>
      {savedDay && (
        <a
          className={buttonVariants({ variant: "link" })}
          href={"/home?year=" + year + "&scheduleDate=" + savedDay}
          target="_blank"
          rel="noopener noreferrer"
        >
          Xem lịch ngày {short(savedDay)}
        </a>
      )}
      <Button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          if (dirty) {
            toast.add({
              type: "warning",
              title:
                "Hãy lưu thời khóa biểu trước khi thêm hoạt động để kiểm tra trùng tiết.",
            });
            return;
          }
          const today = new Intl.DateTimeFormat("en-CA", {
            timeZone: "Asia/Ho_Chi_Minh",
          }).format(new Date());
          const day =
            today >= year + "-08-01" && today <= year + 1 + "-07-31"
              ? today
              : firstMonday || year + "-08-01";
          edit(
            newEntry(
              selectedMonday &&
                (day < selectedMonday || day > shift(selectedMonday, 6))
                ? selectedMonday
                : day,
              code,
            ),
          );
        }}
      >
        <Plus aria-hidden />
        Thêm hoạt động
      </Button>
      {entry && (
        <ActivityEditor
          base={"years/" + year + "/"}
          classes={classes}
          entry={entry}
          close={() => edit(undefined)}
          after={(date) => {
            edit(undefined);
            setSavedDay(date);
          }}
        />
      )}
    </>
  );
}

export function WeeklyCalendar({
  base,
  classes,
  code = "",
  configured = true,
}: Props) {
  const mobile = useIsMobile(960);
  const navigate = useContext(PageNavigation);
  const year = Number(base.split("/")[1]);
  const low = year + "-08-01",
    high = year + 1 + "-07-31";
  const [date, pick] = useState(
    () => new URLSearchParams(location.search).get("scheduleDate") || "",
  );
  const [lesson, inspect] = useState<Lesson>();
  const [editing, edit] = useState<Activity>();
  const [focus, select] = useState("");
  const [printing, print] = useState(false);
  const client = useQueryClient();
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const changing = pending !== null;
  const [showProgress, setShowProgress] = useState(false);
  function weekQuery(target: string) {
    const path =
      base +
      "schedule/?" +
      new URLSearchParams({ class: code, date: target }).toString();
    return {
      queryKey: [path],
      queryFn: async () => {
        const result = await api<Week>(path);
        if (
          !result?.monday ||
          !result.today ||
          ![result.slots, result.activities, result.holidays].every(
            Array.isArray,
          )
        )
          throw new Error("Dữ liệu lịch không hợp lệ.");
        return result;
      },
      staleTime: 15000,
    };
  }
  const { data, isError, refetch } = useQuery({
    ...weekQuery(date),
    enabled: configured,
    retry: false,
    refetchInterval: 300000,
  });
  const title = code ? "Thời khóa biểu lớp " + code : "Thời khóa biểu của tôi";
  if (!configured)
    return (
      <EmptyState
        compact
        kind="calendar"
        title={title}
        description="Thiết lập năm học để xem lịch dạy và thêm hoạt động."
      >
        <Button variant="outline" onClick={() => navigate("settings")}>
          Thiết lập năm học
        </Button>
      </EmptyState>
    );
  if (
    (isError && !data) ||
    (data &&
      (!data.monday ||
        !data.today ||
        ![data.slots, data.activities, data.holidays].every(Array.isArray)))
  )
    return (
      <Notice title="Không tải được thời khóa biểu" tone="error">
        <Button
          variant="link"
          onClick={() => {
            pick("");
            void refetch();
          }}
        >
          Xem lại lịch
        </Button>
      </Notice>
    );
  if (!data)
    return (
      <Card className="min-h-52 justify-center">
        <p
          role="status"
          className="flex items-center justify-center gap-2 text-sm text-muted-foreground"
        >
          <LoaderCircle
            aria-hidden
            className="size-4 motion-safe:animate-spin"
          />
          Đang tải lịch tuần…
        </p>
      </Card>
    );
  const first = data.monday,
    last = shift(first, 6);
  const days = names.map((_, n) => shift(first, n));
  const day = days.includes(focus)
    ? focus
    : days.includes(date)
      ? date
      : days.includes(data.today)
        ? data.today
        : days.find((d) => d >= low)!;
  const entries: Entry[] = [...data.slots, ...data.activities];
  const holidays = (d: string) =>
    data.holidays.filter((x) => x.starts <= d && d <= (x.ends || x.starts));
  const calendarWeek =
    data.calendarWeek === undefined || !data.firstDay
      ? data.week
      : data.calendarWeek;
  const range =
    (calendarWeek ? "Tuần " + calendarWeek + " · " : "") +
    short(first) +
    " – " +
    short(last) +
    "/" +
    last.slice(0, 4);
  // Keep the committed week mounted until the next one is ready, including on failure.
  const move = async (d: string) => {
    if (changing) return;
    setFailed(null);
    setPending(d);
    const delay = window.setTimeout(() => setShowProgress(true), 150);
    try {
      await client.fetchQuery({
        ...weekQuery(d),
        retry: false,
        networkMode: "always",
      });
      pick(d);
      select(d);
    } catch {
      setFailed(d);
    } finally {
      window.clearTimeout(delay);
      setShowProgress(false);
      setPending(null);
    }
  };
  const available = (d: string) => d >= low && d <= high;
  const today = data.today;
  function grid(paper = false) {
    return (
      <TimetableGrid
        title={title}
        today={days.indexOf(today)}
        columns={mobile && !paper ? [days.indexOf(day)] : days.map((_, i) => i)}
        subtitle={(i) => (
          <>
            <span className="block text-xs font-normal text-muted-foreground">
              {short(days[i])}
            </span>
            {holidays(days[i]).map((h, n) => (
              <span
                key={n}
                className="block wrap-anywhere text-xs text-destructive"
              >
                {h.title} {h.class_code}
              </span>
            ))}
          </>
        )}
        cell={(i, s, p) => {
          const d = days[i],
            session = sessions[s];
          const cells = entries.filter(
            (e) =>
              e.date === d && e.session === s && e.first <= p && p <= e.last,
          );
          return (
            <TableCell
              key={d}
              className={cn(
                "border-l p-1 whitespace-normal",
                d === today && "bg-primary/5",
                !available(d) && "bg-muted",
              )}
            >
              {cells.length ? (
                cells.map((e, index) => {
                  const taught = "code" in e;
                  const Icon = taught ? null : kinds[e.kind][1];
                  const presentation =
                    taught && e.subject
                      ? { kind: "activity" as const, label: e.subject }
                      : taught && e.lesson
                        ? lessonPresentation(e.lesson)
                        : null;
                  const kind = taught
                    ? e.off
                      ? "holiday"
                      : (presentation?.kind ?? "unknown")
                    : null;
                  const label = taught
                    ? (e.off ? "Nghỉ · " : "") + e.code
                    : e.title;
                  const info = taught
                    ? e.off
                      ? ""
                      : e.title
                    : [kinds[e.kind][0], e.classes.join(", "), e.place]
                        .filter(Boolean)
                        .join(" · ");
                  const activityDetails = taught
                    ? ""
                    : [e.classes.join(", "), e.place]
                        .filter(Boolean)
                        .join(" · ");
                  return paper ? (
                    <div className="wrap-anywhere" key={index}>
                      <strong>{label}</strong>
                      <br />
                      {info}
                    </div>
                  ) : (
                    <Button
                      type="button"
                      key={index}
                      variant="ghost"
                      title={[label, info].filter(Boolean).join(" · ")}
                      aria-label={[names[i], short(d), time(e), label, info]
                        .filter(Boolean)
                        .join(", ")}
                      aria-haspopup="dialog"
                      style={kind ? lessonStyle(kind) : undefined}
                      className={cn(
                        "h-12 w-full min-w-0 flex-col gap-0 px-1 py-1 border-s-4 hover:ring-1 hover:ring-current",
                        !taught && kinds[e.kind][2],
                        kind === "reserve" && "border-dashed",
                      )}
                      onClick={() => (taught ? inspect(e) : edit(e))}
                    >
                      {!taught && !activityDetails ? (
                        <span className="line-clamp-2 max-w-full text-xs leading-4 font-semibold whitespace-normal wrap-anywhere">
                          {label}
                        </span>
                      ) : (
                        <>
                          <span className="flex max-w-full items-center gap-1 font-semibold">
                            {Icon && <Icon className="size-3" aria-hidden />}
                            <span
                              className={cn(
                                "truncate",
                                taught && e.off && "line-through",
                              )}
                            >
                              {taught ? e.code : label}
                            </span>
                          </span>
                          <span className="max-w-full truncate text-xs">
                            {taught && e.off
                              ? "Nghỉ"
                              : taught
                                ? (presentation?.label ?? info)
                                : activityDetails}
                          </span>
                        </>
                      )}
                    </Button>
                  );
                })
              ) : !paper && available(d) ? (
                <Button
                  variant="ghost"
                  className="h-12 w-full px-1 py-1 text-muted-foreground"
                  aria-label={
                    "Thêm hoạt động " +
                    names[i] +
                    " " +
                    short(d) +
                    " " +
                    session +
                    " tiết " +
                    p
                  }
                  onClick={() => edit(newEntry(d, code, s, p))}
                >
                  <Plus aria-hidden />
                </Button>
              ) : null}
            </TableCell>
          );
        }}
      />
    );
  }
  return (
    <Section
      title={title}
      icon={CalendarDays}
      summary={`${data.slots.filter((x) => !x.off).length} tiết dạy · ${data.activities.length} hoạt động · ${data.slots.filter((x) => x.off).length} tiết nghỉ`}
    >
      <div
        className="relative grid min-w-0 gap-3 aria-busy:[&_button:disabled]:opacity-100"
        aria-busy={changing}
      >
        <TimetableToolbar
          week={
            <div className="flex min-w-0 items-center gap-2 max-sm:w-full max-sm:justify-between">
              <Button
                size="icon"
                variant="outline"
                aria-label="Tuần trước"
                disabled={changing || first <= low}
                onClick={() =>
                  move(shift(first, -7) < low ? low : shift(first, -7))
                }
              >
                <ChevronLeft aria-hidden />
              </Button>
              <strong
                className="text-center text-sm text-balance tabular-nums max-sm:text-xs"
                aria-live="polite"
                title={
                  data.firstDay
                    ? "Tuần 1 bắt đầu ngày " +
                      short(data.firstDay) +
                      "/" +
                      data.firstDay.slice(0, 4)
                    : undefined
                }
              >
                {range}
              </strong>
              <Button
                size="icon"
                variant="outline"
                aria-label="Tuần sau"
                disabled={changing || last >= high}
                onClick={() => move(shift(last, 1))}
              >
                <ChevronRight aria-hidden />
              </Button>
              <Button
                disabled={changing}
                variant="secondary"
                onClick={() => move("")}
              >
                {available(data.today) ? "Hôm nay" : "Đầu năm học"}
              </Button>
            </div>
          }
        >
          <Button variant="outline" onClick={() => navigate("timetable")}>
            Xếp lịch dạy
          </Button>
          <Button
            variant="outline"
            disabled={changing}
            onClick={() => {
              print(true);
              requestAnimationFrame(() => {
                window.print();
                print(false);
              });
            }}
          >
            <Printer aria-hidden />
            In / PDF
          </Button>
          <Button
            className="max-sm:basis-full"
            disabled={changing}
            onClick={() => edit(newEntry(day, code))}
          >
            <Plus aria-hidden />
            Thêm hoạt động
          </Button>
        </TimetableToolbar>
        {(entries.length > 0 || data.holidays.length > 0) && (
          <p className="text-xs text-muted-foreground">
            Chọn ô trống để thêm hoạt động.
          </p>
        )}
        {failed !== null && (
          <Notice tone="error" title="Không tải được tuần đã chọn">
            Vẫn hiển thị lịch {short(first)} – {short(last)}.
            <Button variant="link" onClick={() => move(failed)}>
              Thử lại
            </Button>
            <Button variant="link" onClick={() => setFailed(null)}>
              Đóng
            </Button>
          </Notice>
        )}
        {data.warning && (
          <Notice tone="warning" title={data.warning}>
            {data.reviewWeek ? (
              <a
                className={buttonVariants({ variant: "link" })}
                href={"/week?year=" + year + "&week=" + data.reviewWeek}
              >
                Kiểm tra tuần {data.reviewWeek}
              </a>
            ) : (
              <Button variant="link" onClick={() => navigate("settings")}>
                Kiểm tra thiết lập
              </Button>
            )}
          </Notice>
        )}
        <div className="grid grid-cols-7 gap-1 min-[960px]:hidden">
          {days.map((d, i) => (
            <Button
              key={d}
              size="sm"
              className="px-0"
              disabled={changing || !available(d)}
              variant={day === d ? "default" : "outline"}
              aria-pressed={day === d}
              onClick={() => select(d)}
            >
              {i === 6 ? "CN" : "T" + (i + 2)}
            </Button>
          ))}
        </div>
        <div className="relative min-w-0">
          <div inert={changing}>
            {!entries.length && !data.holidays.length ? (
              <EmptyState
                compact
                kind="calendar"
                title="Tuần này chưa có lịch"
                description="Thêm hoạt động hoặc xếp lịch dạy cho lớp."
                help={<HelpPanel inline topic="timetable" />}
              />
            ) : (
              grid()
            )}
          </div>
          {showProgress && (
            <div
              role="status"
              className="absolute inset-x-0 top-2 z-10 flex justify-center motion-safe:animate-in motion-safe:fade-in"
            >
              <span className="flex items-center gap-2 rounded-full border bg-card px-4 py-2 text-sm font-medium shadow-md">
                <LoaderCircle
                  aria-hidden
                  className="size-4 text-primary motion-safe:animate-spin"
                />
                Đang tải tuần mới…
              </span>
            </div>
          )}
        </div>
        {editing && (
          <ActivityEditor
            base={base}
            classes={classes}
            entry={editing}
            close={() => edit(undefined)}
            after={(d) => {
              edit(undefined);
              move(d);
            }}
          />
        )}
        {lesson && (
          <Dialog
            open
            onOpenChange={(open) => {
              if (!open) inspect(undefined);
            }}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle>
                  Lớp {lesson.code} · {time(lesson)}
                </DialogTitle>
                <DialogDescription>
                  {short(lesson.date)} · {lesson.off ? "Nghỉ" : lesson.title}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter className="flex-wrap">
                {!lesson.off && (
                  <a
                    className={buttonVariants({ variant: "outline" })}
                    href={
                      "/students?" +
                      new URLSearchParams({
                        year: String(year),
                        class: lesson.code,
                        section: "notebook",
                        oralDate: lesson.date,
                      })
                    }
                  >
                    Gọi trả bài
                  </a>
                )}
                <Button variant="outline" onClick={() => navigate("timetable")}>
                  Chỉnh sửa lịch
                </Button>
                <a
                  className={buttonVariants({ variant: "outline" })}
                  href={
                    "/students?year=" +
                    year +
                    "&class=" +
                    encodeURIComponent(lesson.code) +
                    "&section=roster"
                  }
                >
                  Lớp {lesson.code}
                </a>
                {data.week && (
                  <a
                    className={buttonVariants({ variant: "outline" })}
                    href={
                      "/week?year=" +
                      year +
                      "&week=" +
                      data.week +
                      "&grade=" +
                      lesson.code[0]
                    }
                  >
                    Báo giảng tuần {data.week}
                  </a>
                )}
                <a
                  className={buttonVariants()}
                  href={
                    "/files?year=" +
                    year +
                    "&grade=" +
                    lesson.code[0] +
                    (lesson.subject
                      ? "&subject=extra&extraClass=" +
                        encodeURIComponent(lesson.code) +
                        "&extraName=" +
                        encodeURIComponent(lesson.subject)
                      : "")
                  }
                >
                  {lesson.subject
                    ? "Môn dạy bổ sung"
                    : "Tài liệu khối " + lesson.code[0]}
                </a>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
        {printing &&
          createPortal(
            <section id="weekly-print">
              <h1>
                {title} · {range}
              </h1>
              {grid(true)}
            </section>,
            document.body,
          )}
      </div>
    </Section>
  );
}
