import { Section } from "./components/shared/Section";
import { CalendarRange } from "lucide-react";
import { EmptyState } from "./components/shared/EmptyState";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "./components/ui/tooltip";
import {
  lessonLabels,
  lessonPresentation,
  lessonStyle,
  type LessonKind,
} from "./lessonPresentation";
import { cn } from "./lib/utils";
import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Trash2 } from "lucide-react";
import { Button } from "./components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogDescription,
  DialogTitle,
  DialogFooter,
} from "./components/ui/dialog";
import { FieldError, Field, FieldTitle } from "./components/ui/field";
import { TableCell } from "./components/ui/table";
import {
  TimetableToolbar,
  TimetableGrid,
  names,
  periods,
  sessions,
} from "./TimetableGrid";
import { useIsMobile } from "./hooks/use-mobile";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectValue,
  SelectItem,
} from "./components/ui/select";

export type Slot = [number, number, number, string];
export type Lesson = [
  number,
  number,
  number,
  number,
  number,
  number,
  string?,
  { key: string; period: number }?,
];
const days = names.slice(0, 6);
export function Choice({
  id,
  className,
  label,
  compactValue,
  options,
  value,
  change,
  disabled,
  ...accessibility
}: {
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  id?: string;
  className?: string;
  label: string;
  compactValue?: string;
  options: string[];
  value: number;
  change: (n: number) => void;
  disabled?: boolean;
}) {
  return (
    <Select
      disabled={disabled}
      items={options.map((label, value) => ({ label, value }))}
      value={value}
      onValueChange={(n) => {
        if (n !== null) change(n);
      }}
    >
      <SelectTrigger
        {...accessibility}
        id={id}
        className={className}
        aria-label={label}
      >
        <SelectValue>
          {compactValue ? (
            <>
              <span className="sm:hidden">{compactValue}</span>
              <span className="hidden sm:inline">{options[value]}</span>
            </>
          ) : undefined}
        </SelectValue>
      </SelectTrigger>
      <SelectContent
        alignItemWithTrigger={false}
        className={
          compactValue
            ? "w-max min-w-(--anchor-width) max-w-[calc(100vw-1rem)]"
            : undefined
        }
      >
        {options.map((s, i) => (
          <SelectItem
            key={s}
            value={i}
            className={
              compactValue
                ? "max-sm:min-h-11 [&>span:first-child]:whitespace-normal"
                : undefined
            }
          >
            {s}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

type Time = [number, number, number];
function position([day, session, period]: Slot | Time) {
  return day * 10 + session * 5 + period - 1;
}
const times: Time[] = days.flatMap((_, day) =>
  sessions.flatMap((_, session) =>
    periods.map((period): Time => [day, session, period]),
  ),
);
type Edit = { index: number; slot: Slot };

export function Schedule({
  year,
  weekPicker,
  activityAction,
  holidays = [],
  rows,
  savedRows = [],
  blocked = [],
  lessonGrade = 4,
  plans,
  filesByGrade,
  change,
  lessons = [],
  missing = [],
  missingPacks = [],
  targets,
}: {
  rows: Slot[];
  year?: number;
  weekPicker?: React.ReactNode;
  activityAction?: (code: string) => React.ReactNode;
  savedRows?: Slot[];
  holidays?: Slot[];
  blocked?: Slot[];
  lessonGrade?: number;
  filesByGrade?: Record<string, Record<string, string>>;
  plans?: Record<
    string,
    {
      extras?: import("./PlanForm").Draft["extras"];
      lessons: Lesson[];
      missing: number[];
      missingPacks?: string[];
    }
  >;
  change: (rows: Slot[]) => void;
  lessons?: Lesson[];
  missing?: number[];
  missingPacks?: string[];
  targets: Record<string, number>;
}) {
  const mobile = useIsMobile();
  const [day, setDay] = useState(0);
  const [gradeFilter, setGrade] = useState("");
  const [classFilter, setClass] = useState("");
  const [edit, setEdit] = useState<Edit>();
  const opener = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const extras = Object.values(plans ?? {}).flatMap((p) => p.extras ?? []);
  const classes = [
    ...new Set([...Object.keys(targets), ...extras.map((e) => e.slot[3])]),
  ].sort((a, b) => a.localeCompare(b, "vi", { numeric: true }));
  const grades = [...new Set(classes.map((c) => c[0]))];
  const grade = grades.includes(gradeFilter) ? gradeFilter : "";
  const available = classes.filter((c) => c.startsWith(grade));
  const selected = available.includes(classFilter) ? classFilter : "";
  const matches = (c: string) =>
    selected ? c === selected : c.startsWith(grade);
  const visible = [...rows, ...extras.map((e) => e.slot)].filter((r) =>
    matches(r[3]),
  );
  const columns = mobile ? [day] : days.map((_, i) => i);
  const dayCount = (d: number) => visible.filter((r) => r[0] === d).length;
  // Keep additions in entry order. A new Monday slot must not mark an
  // existing Friday lesson as excess or shift its curriculum assignment.
  const counts: Record<string, number> = {};
  const excess = rows.filter(([, , , cls]) => {
    counts[cls] = (counts[cls] ?? 0) + 1;
    return counts[cls] > targets[cls];
  });
  const excessSlots = new Set(excess);
  const curricula = plans ?? {
    [lessonGrade]: { lessons, missing, missingPacks },
  };
  const overlaps = new Set<number>();
  const ordinals: Record<string, number> = {};
  const slots = new Map<
    number,
    { index: number; cls: string; lesson?: Lesson }
  >();
  // Compute PPCT sequence before filtering, independently for each class.
  rows
    .map((slot, index) => ({ slot, index }))
    .sort((a, b) => position(a.slot) - position(b.slot))
    .forEach(({ slot, index }) => {
      const cls = slot[3];
      const ordinal = ordinals[cls] ?? 0;
      const assigned = !excessSlots.has(slot);
      const sequence = curricula[cls[0]]?.lessons;
      if (assigned) ordinals[cls] = ordinal + 1;
      if (slots.has(position(slot))) {
        overlaps.add(position(slot));
        // For existing conflicts, keep the requested class visible under a filter.
        if (!matches(cls)) return;
      }
      slots.set(position(slot), {
        index,
        cls,
        lesson:
          assigned && sequence && targets[cls] === sequence.length
            ? sequence[ordinal]
            : undefined,
      });
    });
  // Times reserved by other grades are unavailable even when filters hide them.
  const reservations = new Map(
    blocked.map((slot) => [position(slot), slot[3]]),
  );
  for (const item of extras) {
    const key = position(item.slot);
    reservations.set(key, item.subject + " · " + item.slot[3]);
    if (!slots.has(key)) slots.set(key, { index: -3, cls: item.slot[3] });
  }
  for (const slot of blocked) {
    if (!slots.has(position(slot)))
      slots.set(position(slot), { index: -2, cls: slot[3] });
  }
  // Saved times are choices, never additional periods. Moving a lesson may
  // leave several previous times available for a single missing period.
  const candidates = savedRows.filter((slot) => {
    const cls = slot[3];
    return (
      (counts[cls] ?? 0) < targets[cls] &&
      !rows.some((row) => row[3] === cls && position(row) === position(slot))
    );
  });
  const previous = new Map(candidates.map((slot) => [position(slot), slot[3]]));
  function reveal([d, , , cls]: Slot) {
    if (mobile) setDay(d);
    if (!matches(cls)) {
      setClass("");
      setGrade("");
    }
  }
  function recover(slot: Slot, trigger: HTMLElement) {
    if (slots.has(position(slot))) {
      opener.current = trigger;
      setEdit({ index: -1, slot });
      return;
    }
    reveal(slot);
    commit([...rows, slot]);
    requestAnimationFrame(() => heading.current?.focus());
  }
  const mainClasses = classes.filter((c) => c in targets);
  const editable = available.filter((c) => c in targets);
  const suggestion = selected
    ? selected in targets
      ? selected
      : ""
    : editable.find((c) => (counts[c] ?? 0) < targets[c]) || editable[0];
  const free =
    times.find((t) => (!mobile || t[0] === day) && !slots.has(position(t))) ??
    times.find((t) => !slots.has(position(t)));
  function open(time: Time, trigger: HTMLElement) {
    const item = slots.get(position(time));
    const savedClass = previous.get(position(time));
    opener.current = trigger;
    setEdit({
      index: item?.index ?? -1,
      slot: [
        ...time,
        item?.cls ??
          (savedClass && matches(savedClass) ? savedClass : suggestion),
      ],
    });
  }
  function commit(next: Slot[]) {
    change(next);
    setEdit(undefined);
  }
  function otherClass(time: Time | Slot, index: number) {
    return (
      rows.find(
        (row, i) => i !== index && position(row) === position(time),
      )?.[3] ?? reservations.get(position(time))
    );
  }
  const conflict = edit && otherClass(edit.slot, edit.index);
  function update(index: number, value: number | string) {
    if (!edit) return;
    const slot: Slot = [...edit.slot];
    slot[index] = value;
    setEdit({ ...edit, slot });
  }
  function presentation(index: number, lesson?: Lesson) {
    const row = rows[index];
    const cls = row[3];
    const grade = cls[0];
    const collision = otherClass(row, index);
    const extra = excessSlots.has(row);
    const off = holidays.some((h) => h.join() === row.join());
    const supplied = lesson && lessonPresentation(lesson);
    const detail = off ? "Nghỉ" : supplied?.detail;
    const missingLesson =
      !off &&
      lesson &&
      (lesson[7]
        ? curricula[grade]?.missingPacks?.includes(lesson[7].key)
        : lesson[1] && curricula[grade]?.missing.includes(lesson[1]));
    const issue = collision
      ? "Trùng " + collision
      : extra
        ? "Tiết thừa"
        : missingLesson
          ? lesson?.[7]
            ? "Thiếu " + supplied?.label
            : "Thiếu giáo án"
          : undefined;
    const unmatched =
      plans && !supplied && !off && !extra
        ? filesByGrade && !filesByGrade[grade]?.ppct
          ? "Thiếu PPCT"
          : "Chưa ghép bài"
        : undefined;
    const kind: LessonKind | undefined = issue
      ? "issue"
      : off
        ? "holiday"
        : unmatched
          ? "unknown"
          : supplied?.kind;
    const label = issue ?? unmatched ?? (off ? "Nghỉ" : supplied?.label);
    const description = [
      issue,
      collision && extra && "Tiết thừa",
      unmatched,
      detail,
    ]
      .filter(Boolean)
      .join(" · ");
    return { kind, detail, label, description };
  }
  // Count the filtered week, including days outside the mobile viewport.
  const totals = new Map<LessonKind, number>();
  const presentations = rows.map((row, index) => {
    const item = slots.get(position(row));
    const entry = presentation(
      index,
      item?.index === index ? item.lesson : undefined,
    );
    if (entry.kind && matches(row[3]))
      totals.set(entry.kind, (totals.get(entry.kind) ?? 0) + 1);
    return entry;
  });
  function cell(time: Time) {
    const [d, s, p] = time;
    const item = slots.get(position(time));
    if (item && (item.index === -2 || !matches(item.cls)))
      return (
        <TableCell key={d} className="border-l p-1 text-center">
          <span className="flex h-12 items-center justify-center truncate text-xs text-muted-foreground">
            {item.index === -2 ? "Bận · " + item.cls : "Đã bận"}
          </span>
        </TableCell>
      );
    if (item?.index === -3) {
      const extra = extras.find((e) => position(e.slot) === position(time))!;
      return (
        <TableCell key={d} className="border-l p-1 text-center">
          <a
            href={
              "/files?year=" +
              year +
              "&subject=extra&extraClass=" +
              encodeURIComponent(item.cls) +
              "&extraName=" +
              encodeURIComponent(extra.subject)
            }
            title={extra.subject + " · " + extra.title}
            aria-label={item.cls + " · " + extra.subject + " · " + extra.title}
            style={lessonStyle("activity")}
            className="flex h-12 min-w-0 flex-col justify-center rounded-lg border-s-4 px-1 text-sm font-semibold hover:ring-1 hover:ring-current"
          >
            {item.cls}
            <span className="truncate text-xs">{extra.subject}</span>
          </a>
        </TableCell>
      );
    }
    const savedClass = previous.get(position(time));
    const missingLabel =
      savedClass && matches(savedClass) ? "Thiếu " + savedClass : undefined;
    const info = item && presentations[item.index];
    const kind = missingLabel ? "issue" : info?.kind;
    const label = item ? "lớp " + item.cls : "trống";
    const caption = missingLabel ?? info?.label;
    const description = [info?.description, missingLabel]
      .filter(Boolean)
      .join(" · ");
    const trigger = (
      <Button
        type="button"
        variant={item ? "secondary" : "ghost"}
        disabled={!suggestion}
        aria-label={`${days[d]}, ${sessions[s]}, tiết ${p}, ${label}${caption ? " " + caption : ""}`}
        aria-description={description || undefined}
        data-lesson={info?.detail}
        data-lesson-kind={kind}
        aria-haspopup="dialog"
        style={kind ? lessonStyle(kind) : undefined}
        className={cn(
          "h-12 w-full flex-col gap-0 px-1 py-1",
          kind && "border-s-4 hover:ring-1 hover:ring-current",
          kind === "reserve" && "border-dashed",
        )}
        onClick={(e) => open(time, e.currentTarget)}
      >
        {item && (
          <span
            className={cn(
              "max-w-full truncate font-semibold",
              kind === "holiday" && "line-through",
            )}
          >
            {item.cls}{" "}
          </span>
        )}
        {caption ? (
          <span className="max-w-full truncate text-xs">{caption}</span>
        ) : (
          !item &&
          suggestion && <Plus aria-hidden className="text-muted-foreground" />
        )}
      </Button>
    );
    return (
      <TableCell key={d} className="border-l p-1 text-center">
        {description ? (
          <Tooltip>
            <TooltipTrigger delay={350} render={trigger} />
            <TooltipContent
              role="tooltip"
              className="max-w-[min(18rem,90vw)] wrap-anywhere whitespace-normal"
            >
              {item && item.cls + " · "}
              {description}
            </TooltipContent>
          </Tooltip>
        ) : (
          trigger
        )}
      </TableCell>
    );
  }
  return (
    <Section
      title="Lịch dạy"
      summary={rows.length + extras.length + " tiết"}
      icon={CalendarRange}
      headingRef={heading}
    >
      <TimetableToolbar week={weekPicker}>
        <Button
          type="button"
          variant="outline"
          disabled={!suggestion || !free}
          aria-haspopup="dialog"
          onClick={(e) => free && open(free, e.currentTarget)}
        >
          <Plus />
          Thêm tiết
        </Button>
        {activityAction?.(selected)}
      </TimetableToolbar>
      {rows.length === 0 && !extras.length && (
        <EmptyState
          compact
          kind="calendar"
          title="Chưa xếp tiết dạy"
          description={
            classes.length
              ? "Chọn ô trống trong lịch hoặc “Thêm tiết” để xếp tiết đầu tiên."
              : "Bạn có thể xếp tiết sau khi thêm lớp."
          }
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        {grades.length > 1 && (
          <Choice
            label="Lọc theo khối"
            options={["Tất cả khối", ...grades.map((g) => "Khối " + g)]}
            value={grades.indexOf(grade) + 1}
            change={(n) => {
              setGrade(grades[n - 1] ?? "");
              setClass("");
            }}
          />
        )}
        <Choice
          label="Lọc theo lớp"
          options={["Tất cả lớp", ...available]}
          value={available.indexOf(selected) + 1}
          change={(n) => setClass(available[n - 1] ?? "")}
        />
        <span role="status" className="text-sm text-muted-foreground">
          {visible.length} tiết · {new Set(visible.map((r) => r[3])).size} lớp
        </span>
      </div>
      {overlaps.size > 0 && (
        <section
          aria-label="Tiết trùng giờ"
          className="grid gap-2 rounded-lg border border-destructive/50 p-3"
        >
          <h3 className="text-sm font-semibold">Chọn lớp để đổi giờ</h3>
          <div className="flex flex-wrap gap-2">
            {rows.map((slot, index) => {
              if (!overlaps.has(position(slot))) return null;
              const [d, s, p, cls] = slot;
              return (
                <Button
                  key={index}
                  type="button"
                  aria-haspopup="dialog"
                  variant="destructive"
                  className="h-auto min-h-10 max-w-full whitespace-normal break-all"
                  onClick={(e) => {
                    opener.current = e.currentTarget;
                    setEdit({ slot, index });
                  }}
                >
                  {cls} · {days[d]} · {sessions[s]} · Tiết {p}
                </Button>
              );
            })}
          </div>
        </section>
      )}
      {candidates.length > 0 && (
        <section
          aria-label="Khôi phục tiết thiếu"
          className="grid gap-2 rounded-lg border p-3"
        >
          <h3 className="text-sm font-semibold">Khôi phục tiết thiếu</h3>
          <p className="text-sm">
            Chọn khung giờ đã lưu để khôi phục hoặc chọn ô trống trong lịch để
            xếp giờ mới.
          </p>
          <div className="flex flex-wrap gap-2">
            {candidates.map((slot) => {
              const [d, s, p, cls] = slot;
              const busy = slots.get(position(slot))?.cls;
              return (
                <Button
                  type="button"
                  key={cls + "-" + position(slot)}
                  variant="outline"
                  className="h-auto min-h-10 max-w-full flex-col whitespace-normal break-words"
                  aria-haspopup={busy ? "dialog" : undefined}
                  onClick={(e) => recover(slot, e.currentTarget)}
                >
                  <span className="max-w-full">
                    {busy ? "Chọn giờ khác cho" : "Khôi phục"} {cls} · {days[d]}{" "}
                    · {sessions[s]} · Tiết {p}
                  </span>
                  {busy && (
                    <span className="text-xs text-destructive">
                      Trùng lịch với lớp {busy}
                    </span>
                  )}
                </Button>
              );
            })}
          </div>
        </section>
      )}
      {excess.length > 0 && (
        <section
          aria-label="Tiết thừa trong tuần"
          className="grid gap-2 rounded-lg border border-destructive/50 p-3"
        >
          <h3 className="text-sm font-semibold">
            Tiết thừa trong tuần · {excess.length}
          </h3>
          <p className="text-sm">
            Chọn tiết để đổi lớp hoặc xóa. Khi vượt số tiết đã đặt, hệ thống
            đánh dấu các tiết cuối trong danh sách của từng lớp.
          </p>
          <div className="flex flex-wrap gap-2">
            {excess.map(([d, s, p, cls]) => (
              <Button
                key={position([d, s, p])}
                type="button"
                variant="destructive"
                className="h-auto min-h-10 max-w-full whitespace-normal break-all"
                aria-haspopup="dialog"
                onClick={(e) => open([d, s, p], e.currentTarget)}
              >
                {cls} · {days[d]} · {sessions[s]} · Tiết {p}
              </Button>
            ))}
          </div>
        </section>
      )}
      {mobile && (
        <div className="flex items-center justify-between">
          <Button
            type="button"
            size="icon-lg"
            variant="outline"
            disabled={day === 0}
            onClick={() => setDay(day - 1)}
            aria-label="Ngày trước"
          >
            <ChevronLeft />
          </Button>
          <Choice
            label="Ngày hiển thị"
            options={days}
            value={day}
            change={setDay}
          />
          <Button
            type="button"
            size="icon-lg"
            variant="outline"
            disabled={day === 5}
            onClick={() => setDay(day + 1)}
            aria-label="Ngày sau"
          >
            <ChevronRight />
          </Button>
        </div>
      )}
      {plans && totals.size > 0 && (
        <ul
          aria-label="Loại tiết trong tuần"
          className="flex flex-wrap gap-2 text-xs font-medium"
        >
          {(Object.keys(lessonLabels) as LessonKind[]).map(
            (kind) =>
              totals.has(kind) && (
                <li
                  key={kind}
                  className={cn(
                    "rounded-md border-s-4 px-2 py-1",
                    kind === "reserve" && "border-dashed",
                  )}
                  style={lessonStyle(kind)}
                >
                  {lessonLabels[kind]} · {totals.get(kind)}
                </li>
              ),
          )}
        </ul>
      )}
      <TimetableGrid
        columns={columns}
        cell={(d, s, p) => cell([d, s, p])}
        subtitle={(d) => (
          <span className="block text-xs font-normal text-muted-foreground">
            {dayCount(d)} tiết
          </span>
        )}
      />
      <p className="text-sm text-muted-foreground">
        {extras.length > 0 && "Chọn tiết bổ sung để mở lịch của môn. "}
        {mainClasses.length > 0 &&
          "Chọn ô trống để thêm tiết. Chọn lớp trong lịch để đổi giờ hoặc xóa tiết."}
      </p>
      <Dialog
        open={!!edit}
        onOpenChange={(v) => {
          if (!v) setEdit(undefined);
        }}
      >
        {edit && (
          <DialogContent
            mobileFull
            finalFocus={() =>
              opener.current?.isConnected ? opener.current : heading.current
            }
            className="max-h-[90dvh] overflow-y-auto"
          >
            <DialogHeader>
              <DialogTitle>
                {edit.index < 0 ? "Thêm tiết" : "Chỉnh sửa tiết"}
              </DialogTitle>
              <DialogDescription>
                {edit.index >= 0 && presentations[edit.index]?.description && (
                  <span className="block wrap-anywhere">
                    {rows[edit.index][3]} ·{" "}
                    {presentations[edit.index].description}
                  </span>
                )}
                Chọn lớp và thời gian dạy.
              </DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-4">
              <Field>
                <FieldTitle>Lớp</FieldTitle>
                <Choice
                  label="Lớp"
                  options={mainClasses}
                  value={mainClasses.indexOf(edit.slot[3])}
                  change={(n) => update(3, mainClasses[n])}
                />
              </Field>
              <Field>
                <FieldTitle>Thứ</FieldTitle>
                <Choice
                  label="Thứ"
                  options={days}
                  value={edit.slot[0]}
                  change={(n) => update(0, n)}
                />
              </Field>
              <Field>
                <FieldTitle>Buổi</FieldTitle>
                <Choice
                  label="Buổi"
                  options={sessions}
                  value={edit.slot[1]}
                  change={(n) => update(1, n)}
                />
              </Field>
              <Field>
                <FieldTitle>Tiết</FieldTitle>
                <Choice
                  label="Tiết"
                  options={periods.map((n) => "Tiết " + n)}
                  value={edit.slot[2] - 1}
                  change={(n) => update(2, n + 1)}
                />
              </Field>
            </div>
            {conflict && (
              <FieldError>
                Trùng lịch với lớp {conflict}. Chọn thời gian khác.
              </FieldError>
            )}
            <DialogFooter>
              {edit.index >= 0 && (
                <Button
                  type="button"
                  variant="destructive"
                  className="sm:mr-auto"
                  onClick={() =>
                    commit(rows.filter((_, i) => i !== edit.index))
                  }
                >
                  <Trash2 />
                  Xóa tiết
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={() => setEdit(undefined)}
              >
                Hủy
              </Button>
              <Button
                type="button"
                disabled={!!conflict}
                onClick={() => {
                  if (conflict) return;
                  reveal(edit.slot);
                  // Moving within a class keeps its entry order. Switching
                  // classes is a new allocation in the destination class.
                  if (rows[edit.index]?.[3] === edit.slot[3]) {
                    commit(
                      rows.map((r, i) => (i === edit.index ? edit.slot : r)),
                    );
                  } else {
                    commit([
                      ...rows.filter((_, i) => i !== edit.index),
                      edit.slot,
                    ]);
                  }
                }}
              >
                Áp dụng
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </Section>
  );
}
