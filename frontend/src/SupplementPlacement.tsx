import { useRef, useState } from "react";
import { CalendarDays, CalendarCheck, Pencil, Trash2 } from "lucide-react";
import { Choice } from "./Schedule";
import { names, sessions, periods } from "./TimetableGrid";
import { Button } from "./components/ui/button";
import { Disclosure } from "./components/shared/Disclosure";
import { Notice } from "./Notice";
import {
  planner,
  suggestions,
  ready,
  ranges,
  displayDate,
  schoolDate,
  plannedDates,
  type Time,
  type Subject,
  type Library,
  type Lesson,
  type Period,
} from "./supplementSchedule";

type Props = {
  subject: Subject;
  data: Library;
  busy: boolean;
  clear: () => void;
  submit: (
    action: string,
    fields: Record<string, string | number>,
  ) => Promise<unknown>;
};
const weeks = Array.from({ length: 35 }, (_, i) => i + 1);
const options = (values: number[]) => values.map((n) => "Tuần " + n);
const timeText = (time: Time) =>
  names[time.day] +
  " · " +
  sessions[time.session].toLowerCase() +
  " · tiết " +
  time.period;

export function Placement(props: Props) {
  const { subject, data, busy, clear } = props;
  const classes = data.classes.filter((c) =>
    subject.lessons.some((l) => l.grade === Number(c[0])),
  );
  const [selected, select] = useState(
    new URLSearchParams(location.search).get("extraClass") ?? classes[0],
  );
  const code = classes.includes(selected) ? selected : classes[0];
  const all = subject.lessons.filter((l) => l.grade === Number(code?.[0]));
  const eligible = all.filter(ready);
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
          !data.configured
            ? "Chưa có ngày bắt đầu năm học"
            : "Chưa có lớp thuộc khối trong tài liệu"
        }
      >
        {!data.configured ? (
          <>
            Chọn ngày bắt đầu tuần 1 trong{" "}
            <a href={"/settings?year=" + data.year}>Thiết lập năm học</a> để
            tính ngày dạy.
          </>
        ) : (
          <>
            Thêm lớp khối{" "}
            {[...new Set(subject.lessons.map((l) => l.grade))]
              .sort()
              .join(", ")}{" "}
            trong{" "}
            <a href={"/edit-classes?year=" + data.year}>
              Chỉnh sửa danh sách lớp
            </a>{" "}
            hoặc cập nhật tài liệu cho khối đang dạy.
          </>
        )}
      </Notice>
    );
  const assigned = subject.periods.filter((p) => p.code === code);
  const selectedLessons = eligible.filter((l) => l.sequence === sequence);
  const selectedPeriods = assigned.filter((p) => p.sequence === sequence);
  const missing = all.filter((l) => !ready(l));
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Choice
          className="h-10!"
          label="Lớp dạy bổ sung"
          options={classes.map((c) => "Lớp " + c)}
          value={classes.indexOf(code)}
          disabled={busy}
          change={(i) => {
            clear();
            select(classes[i]);
            pick(1);
          }}
        />
        {(sequences.length > 1 || sequence > 1) && (
          <Choice
            className="h-10!"
            label="Bài trong tuần"
            options={sequences.map((n) => "Bài " + n)}
            value={sequences.indexOf(sequence)}
            disabled={busy}
            change={(i) => {
              clear();
              pick(sequences[i]);
            }}
          />
        )}
        <span className="text-sm text-muted-foreground">
          {selectedPeriods.length} tiết đã xếp
          {selectedLessons.length > selectedPeriods.length &&
            " · " +
              (selectedLessons.length - selectedPeriods.length) +
              " tiết chờ xếp"}
        </span>
      </div>
      {!!missing.length && (
        <Notice
          tone="info"
          title={
            eligible.length
              ? missing.length + " bài chưa thể xếp lịch"
              : "Lớp " + code + " chưa có bài đủ tài liệu"
          }
        >
          {["PPCT", "giáo án"].map((type, i) => {
            const list = missing.filter((l) => (i ? !l.title : !l.theme));
            return (
              !!list.length && (
                <div key={type}>
                  Thiếu {type} khối {code[0]} ở tuần{" "}
                  {ranges(list.map((l) => l.week))}.
                </div>
              )
            );
          })}
          Chọn <strong>Cập nhật tài liệu</strong> để bổ sung.
          {!!eligible.length && " Bạn vẫn có thể xếp các bài đã đủ tài liệu."}
        </Notice>
      )}
      {!!sequence && (
        <Schedule
          key={[code, sequence, subject.revision].join("-")}
          {...props}
          code={code}
          sequence={sequence}
          lessons={selectedLessons}
          assigned={selectedPeriods}
        />
      )}
    </div>
  );
}

type ScheduleProps = Props & {
  code: string;
  sequence: number;
  lessons: Lesson[];
  assigned: Period[];
};
function Schedule(props: ScheduleProps) {
  const { lessons, code, assigned, busy, clear, data } = props;
  const saved = new Map(assigned.map((p) => [p.source, p]));
  const pending = lessons.filter((l) => !saved.has(l.week));
  const booked = lessons.filter((l) => saved.has(l.week));
  const [edit, choose] = useState<number>();
  const panel = useRef<HTMLDivElement>(null);
  const editing = edit !== undefined;
  const start = (week?: number) => {
    clear();
    choose(week);
    requestAnimationFrame(() =>
      panel.current?.scrollIntoView({ block: "nearest" }),
    );
  };
  const items = booked.map((lesson) => {
    const p = saved.get(lesson.week)!;
    const iso = schoolDate(data.starts[p.week], p.day);
    const range = plannedDates(lesson.dates, data.year);
    return {
      lesson,
      p,
      iso,
      late: !!range && (iso < range.first || iso > range.last),
    };
  });
  const mismatches = items.filter((i) => i.late);
  const times = new Set(assigned.map(timeText));
  const makeups = assigned.filter((p) => p.week !== p.source).length;
  const uniform = times.size === 1 && makeups === 0;
  return (
    <div ref={panel} className="grid min-w-0 gap-3 scroll-mt-20">
      {!editing && !!assigned.length && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-3">
            <div className="grid gap-1">
              <div className="flex items-center gap-2 font-semibold">
                <CalendarCheck className="size-4 shrink-0" />
                Lịch đã lưu · Tuần {ranges(assigned.map((p) => p.week))}
              </div>
              <span>
                {times.size === 1 ? [...times][0] : "Nhiều khung giờ"}
                {makeups > 0 && " · " + makeups + " tiết dạy bù"}
              </span>
            </div>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => start(uniform ? 0 : booked[0].week)}
            >
              <Pencil />
              Chỉnh lịch
            </Button>
          </div>
          {!!mismatches.length && (
            <Notice
              tone="info"
              title={
                mismatches.length + " tiết đã lưu khác ngày dự kiến trong PPCT"
              }
            >
              Bài tuần {mismatches[0].p.source} dạy ngày{" "}
              {displayDate(mismatches[0].iso)}, PPCT dự kiến{" "}
              {mismatches[0].lesson.dates}. Nếu lịch thực tế đã đúng, bạn không
              cần sửa. Chọn Chỉnh lịch để đổi ngày.
            </Notice>
          )}
          <Disclosure
            title={
              "Lịch đã xếp của lớp " + code + " · " + assigned.length + " tiết"
            }
          >
            <ul className="divide-y">
              {items.map(({ lesson, p, iso, late }) => (
                <li
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3"
                >
                  <div className="grid min-w-0 gap-1">
                    <strong>
                      Tuần {p.week} · {lesson.title}
                    </strong>
                    <span>
                      {displayDate(iso)} · {timeText(p)}
                      {p.week !== p.source && " · Bù tuần " + p.source}
                    </span>
                    {late && (
                      <span className="font-medium text-warning">
                        Khác PPCT dự kiến {lesson.dates}
                      </span>
                    )}
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => start(p.source)}
                  >
                    Chọn bài tuần {p.source}
                  </Button>
                </li>
              ))}
            </ul>
          </Disclosure>
        </>
      )}
      {(editing || pending.length > 0) && (
        <Editor
          key={edit ?? "new"}
          {...props}
          lessons={editing ? booked : pending}
          saved={saved}
          edit={edit}
          cancel={() => start()}
        />
      )}
    </div>
  );
}

function Editor({
  subject,
  data,
  code,
  lessons,
  sequence,
  submit,
  busy,
  clear,
  edit,
  saved,
  cancel,
}: ScheduleProps & {
  edit?: number;
  saved: Map<number, Period>;
  cancel: () => void;
}) {
  const editing = edit !== undefined;
  const list = lessons.map((l) => l.week);
  const [first, from] = useState(edit || list[0]),
    [last, to] = useState(edit || list[list.length - 1]);
  const original = saved.get(first);
  const [week, move] = useState(original?.week ?? first);

  const [confirm, ask] = useState("");
  const [touched, touch] = useState(false);
  const choices = list.filter((n) => n >= first);
  const group = lessons.filter((l) => l.week >= first && l.week <= last);
  const single = first === last;
  const targets = group.map((lesson) => ({
    lesson,
    week: single ? week : (saved.get(lesson.week)?.week ?? lesson.week),
    saved: saved.get(lesson.week),
  }));
  const check = planner(data, code, targets);
  const [time, setTime] = useState<Time>(() => {
    if (original) return original;
    const initial = { day: 0, session: 0, period: 1 };
    return suggestions(check, initial)[0]?.time ?? initial;
  });
  const rows = check(time).sort((a, b) => a.week - b.week);
  const blocked = rows.filter((r) => r.conflict);
  const mismatched = rows.filter((r) => r.mismatch);
  const unparsed = rows.filter((r) => r.lesson.dates && !r.range);
  const changes = rows.filter((r) => r.changed);
  const alternative =
    blocked.length || mismatched.length
      ? suggestions(check, time)[0]
      : undefined;
  const propose =
    alternative && (blocked.length || alternative.misses < mismatched.length)
      ? alternative
      : undefined;
  const count = rows.length;
  const range = "tuần " + ranges(list.filter((w) => w >= first && w <= last));
  const reset = () => {
    touch(true);
    ask("");
    clear();
  };
  function selectRange(a: number, b: number) {
    from(a);
    to(b);
    move(saved.get(a)?.week ?? a);
    const initial = saved.get(a);
    if (initial) setTime(initial);
  }
  function apply(action: string) {
    if (editing && confirm !== action) {
      ask(action);
      return;
    }
    ask("");
    submit(action, {
      id: subject.id,
      revision: subject.revision,
      code,
      sequence,
      first,
      last,
      day: time.day,
      session: time.session,
      period: time.period,
      scope: editing ? "scheduled" : "missing",
      ...(single ? { week } : {}),
      replace: editing ? 1 : 0,
    });
  }
  const field = (
    label: string,
    items: string[],
    value: number,
    set: (i: number) => void,
  ) => (
    <div
      className={
        "grid min-w-0 gap-1" +
        (label === "Tiết học" ? " max-sm:col-span-2" : "")
      }
    >
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <Choice
        className="h-10! w-full"
        label={label}
        options={items}
        value={value}
        disabled={busy}
        change={(n) => {
          reset();
          set(n);
        }}
      />
    </div>
  );
  const details = blocked.length ? blocked : mismatched;
  const firstConflict = blocked[0];
  const detail = (r: (typeof rows)[number]) =>
    "Tuần " +
    r.lesson.week +
    (r.lesson.week !== r.week ? " (dạy tuần " + r.week + ")" : "") +
    " · " +
    displayDate(r.iso) +
    " · " +
    (r.conflict || "PPCT dự kiến " + r.lesson.dates);
  const savedTimes = new Set(
    group
      .map((l) => saved.get(l.week))
      .filter((p) => !!p)
      .map(timeText),
  );
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>
          {editing
            ? "Chỉnh lịch đã xếp"
            : saved.size
              ? "Xếp các tiết còn thiếu"
              : "Chọn lịch dạy"}
        </strong>
        {list.length > 1 && (
          <div className="flex flex-wrap gap-1">
            <Button
              size="sm"
              disabled={busy}
              variant={single ? "default" : "outline"}
              aria-pressed={single}
              onClick={() => {
                reset();
                if (!single) selectRange(first, first);
              }}
            >
              Một tuần
            </Button>
            <Button
              size="sm"
              disabled={busy}
              variant={!single ? "default" : "outline"}
              aria-pressed={!single}
              onClick={() => {
                reset();
                if (single) selectRange(list[0], list[list.length - 1]);
              }}
            >
              Nhiều tuần
            </Button>
          </div>
        )}
      </div>
      <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3">
        {single ? (
          <>
            {field("Tuần trong PPCT", options(list), list.indexOf(first), (i) =>
              selectRange(list[i], list[i]),
            )}
            {field("Tuần thực dạy", options(weeks), week - 1, (i) =>
              move(i + 1),
            )}
            <div className="self-center text-muted-foreground max-sm:col-span-2">
              {first === week
                ? "Có thể chọn tuần khác để dạy bù."
                : "Dạy bù bài tuần " + first + " vào tuần " + week + "."}
            </div>
          </>
        ) : (
          <>
            {field("Từ bài tuần", options(list), list.indexOf(first), (i) =>
              selectRange(list[i], Math.max(last, list[i])),
            )}
            {field(
              "Đến bài tuần",
              options(choices),
              choices.indexOf(last),
              (i) => selectRange(first, choices[i]),
            )}
            <div className="self-center text-muted-foreground max-sm:col-span-2">
              {count} tiết · {range}
            </div>
          </>
        )}
        {field("Ngày dạy", names.slice(0, 6), time.day, (day) =>
          setTime({ ...time, day }),
        )}
        {field("Buổi học", sessions, time.session, (session) =>
          setTime({ ...time, session }),
        )}
        {field(
          "Tiết học",
          periods.map((n) => "Tiết " + n),
          time.period - 1,
          (i) => setTime({ ...time, period: i + 1 }),
        )}
      </div>
      {editing && !single && savedTimes.size > 1 && (
        <span className="text-sm">
          Các tiết đã lưu có giờ khác nhau. Chọn Một tuần để chỉ đổi một bài.
        </span>
      )}
      {confirm !== "remove" && (
        <>
          {firstConflict ? (
            <Notice
              tone="error"
              title={"Chưa thể xếp " + blocked.length + "/" + count + " tiết"}
            >
              {detail(firstConflict)}.{" "}
              {firstConflict.calendarWeek ? (
                <a
                  href={
                    "/week?year=" +
                    data.year +
                    "&week=" +
                    firstConflict.calendarWeek
                  }
                >
                  Kiểm tra ngày bắt đầu tuần
                </a>
              ) : propose ? (
                "Chọn giờ khác hoặc thử gợi ý bên dưới."
              ) : single ? (
                "Chọn Tuần thực dạy khác để dạy bù."
              ) : (
                "Chọn Một tuần để đổi riêng từng bài hoặc dạy bù."
              )}
            </Notice>
          ) : mismatched.length ? (
            <Notice
              tone="warning"
              title={mismatched.length + " tiết khác ngày dự kiến trong PPCT"}
            >
              {detail(mismatched[0])}.{" "}
              {changes.length
                ? "Bạn vẫn có thể lưu theo lịch thực dạy."
                : "Chọn Hủy nếu muốn giữ lịch hiện tại."}
            </Notice>
          ) : (
            <div className="grid gap-1 rounded-lg bg-muted p-3">
              <strong>
                {!editing && !touched
                  ? "Gợi ý · "
                  : single
                    ? ""
                    : "Tiết đầu · "}
                {displayDate(rows[0].iso)} · {rows[0].lesson.title}
              </strong>
              {rows[0].lesson.dates && (
                <span>PPCT dự kiến {rows[0].lesson.dates}</span>
              )}
              {!single && (
                <span>
                  {timeText(time)} · Đến ngày{" "}
                  {displayDate(rows.at(-1)!.iso)}
                </span>
              )}
            </div>
          )}
          {propose && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-3">
              <div>
                <strong>
                  {propose.misses === 0 && rows.every((r) => r.range)
                    ? "Giờ trống khớp PPCT"
                    : "Giờ trống gợi ý"}
                </strong>
                <div>{timeText(propose.time)}</div>
              </div>
              <Button
                disabled={busy}
                variant="outline"
                onClick={() => {
                  reset();
                  setTime(propose.time);
                }}
              >
                Dùng giờ này
              </Button>
            </div>
          )}
          {details.length > 1 && (
            <Disclosure
              title={
                "Xem chi tiết " +
                details.length +
                " tiết " +
                (blocked.length ? "chưa xếp được" : "khác ngày")
              }
            >
              <ul className="divide-y">
                {details.map((r) => (
                  <li key={r.lesson.week} className="py-2">
                    {detail(r)}
                  </li>
                ))}
              </ul>
            </Disclosure>
          )}
          {!!unparsed.length && (
            <div className="text-muted-foreground">
              Chưa đối chiếu được ngày PPCT tuần{" "}
              {ranges(unparsed.map((r) => r.lesson.week))}. Hãy kiểm tra ngày
              trong tệp gốc trước khi lưu.
            </div>
          )}
        </>
      )}
      {confirm && (
        <Notice
          tone="warning"
          title={
            confirm === "remove"
              ? "Bỏ " + count + " tiết của lớp " + code + "?"
              : "Đổi giờ dạy của " + changes.length + " tiết lớp " + code + "?"
          }
        >
          {subject.name} · Bài {sequence} · {range}.{" "}
          {confirm === "remove"
            ? "Giữ lại PPCT và giáo án. Bạn có thể xếp lại sau."
            : timeText(time) +
              (single
                ? " · Tuần thực dạy " + week + "."
                : " · Giữ nguyên các tuần dạy bù.")}{" "}
          Các bản Word đã xuất được giữ nguyên.
        </Notice>
      )}
      <div className="flex flex-wrap gap-2">
        {confirm ? (
          <>
            <Button
              variant={confirm === "remove" ? "destructive" : "default"}
              disabled={busy}
              onClick={() => apply(confirm)}
            >
              Xác nhận {confirm === "remove" ? "bỏ lịch" : "đổi lịch"}
            </Button>
            <Button disabled={busy} variant="outline" onClick={reset}>
              Hủy
            </Button>
          </>
        ) : (
          <>
            <Button
              disabled={busy || !!blocked.length || !changes.length}
              onClick={() => apply("place")}
            >
              <CalendarDays />
              {editing
                ? changes.length
                  ? "Đổi lịch · " + changes.length + " tiết"
                  : "Chưa có thay đổi"
                : "Xếp lịch · " + count + " tiết"}
            </Button>
            {editing && (
              <>
                <Button variant="outline" disabled={busy} onClick={cancel}>
                  Hủy
                </Button>
                <Button
                  variant="destructive"
                  disabled={busy}
                  className="sm:ml-auto"
                  onClick={() => apply("remove")}
                >
                  <Trash2 />
                  Bỏ lịch · {count} tiết
                </Button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
