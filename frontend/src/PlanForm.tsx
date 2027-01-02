import { focusInSection } from "./components/shared/Section";
import { toast } from "./components/ui/toast";
import { useWeekSave, type Flush } from "./useWeekSave";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "./components/ui/dialog";
import { ReservePeriods } from "./ReservePeriods";
import { rosterChange, sameTargets } from "./gradeStatus";
import { HolidayPanel } from "./HolidayPanel";
import { Notice } from "./Notice";
import { useEffect, useRef, useState } from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { z } from "zod";
import { Schedule, type Slot, type Lesson } from "./Schedule";
import { TimetableActivityAction } from "./WeeklyCalendar";
import { Roster } from "./Roster";
import { DatePicker } from "./components/shared/DatePicker";
import { Button } from "./components/ui/button";

import { Textarea } from "./components/ui/textarea";
import { Card } from "./components/ui/card";
import { Field, FieldError, FieldLabel } from "./components/ui/field";

export type Year = {
  year: number | null;
  school?: string;
  name?: string;
  files: Record<string, string>;
  filesByGrade?: Record<string, Record<string, string>>;
  supplementWeeks?: Record<string, number[]>;
  draftGrades?: Record<string, number[]>;
  curriculumPacks?: Record<number, Record<number, string[]>>;
  curriculumWarnings?: Record<number, string>;
  materialWarnings?: Record<number, Record<string, string>>;
  curriculumUnits?: Record<number, Record<number, number[]>>;
  schedule?: Slot[];
  targets?: Record<string, number>;
  reserves?: Record<string, number[]>;
  firstMonday?: string | null;
  homeroomClass?: string;
  availableClasses?: string[];
  classYears?: Record<string, number[]>;
  archives?: import("./ClassArchive").ArchiveEntry[];
  savedYears?: number[];
  yearArchived?: boolean;
  archivedYears?: Record<number, number>;
  calendarRevision?: number;
  calendar?: import("./SchoolYear").CalendarPlan | null;
  suggestedWeek?: number | null;
  studentCounts?: Record<string, number>;
};
export type Draft = {
  week: number;
  holidays?: Slot[];
  noTeaching?: boolean;
  extras?: { slot: Slot; subject: string; title: string; sourceWeek: number }[];
  reserves?: number[];
  notes: string;
  monday: string;
  schedule: Slot[];
  targets: Record<string, number>;
  lessons: Lesson[];
  saved: boolean;
  customized?: boolean;
  resetChanges?: string[];
  missing: number[];
  missingPacks?: string[];
  materialWarnings?: string[];
  blocked?: Slot[];
  annual?: Pick<
    Draft,
    | "targets"
    | "schedule"
    | "lessons"
    | "missing"
    | "missingPacks"
    | "materialWarnings"
    | "reserves"
    | "holidays"
  >;
  plans?: Record<string, Draft>;
};

function checkSchedule(
  rows: Slot[],
  targets: Record<string, number>,
  classesOnly = false,
  allowEmpty = false,
) {
  const totals = Object.entries(targets);
  if (classesOnly) return "";
  if (!totals.length)
    return allowEmpty && !rows.length ? "" : "Thêm ít nhất một lớp.";
  if (!allowEmpty && totals.every(([, v]) => !v))
    return "Chọn lớp để nhập số tiết theo phân phối chương trình.";
  if (totals.reduce((n, [, v]) => n + v, 0) > 60)
    return "Lịch chỉ có 60 khung giờ. Kiểm tra số tiết của các khối.";
  const used = new Set<string>();
  for (const [day, session, period] of rows) {
    const key = [day, session, period].join("-");
    if (used.has(key))
      return "Có tiết trùng giờ. Chọn lớp cần đổi lịch trước khi lưu.";
    used.add(key);
  }
  return totals
    .flatMap(([cls, quota]) => {
      const delta = rows.filter((row) => row[3] === cls).length - quota;
      return delta
        ? [
            cls +
              " " +
              (delta > 0 ? "thừa " : "thiếu ") +
              Math.abs(delta) +
              " tiết",
          ]
        : [];
    })
    .join(" · ");
}
function gradeNotes(plans: Draft["plans"]) {
  return Object.fromEntries(
    Object.entries(plans ?? {}).map(([grade, plan]) => [grade, plan.notes]),
  );
}

type Props = {
  grade?: number;
  year: number;
  config: Year;
  draft?: Draft;
  annualPreview?: Draft;
  submit: (body: FormData) => Promise<Year | Draft>;
  onDirty: (dirty: boolean) => void;
  error?: string;
  flushRef?: React.RefObject<Flush | null>;
  manage?: (code: string) => void;
  weekPicker?: React.ReactNode;
  classesOnly?: boolean;
};
export function PlanForm({
  grade,
  year,
  config,
  draft,
  annualPreview,
  submit,
  onDirty,
  error,
  flushRef,
  weekPicker,
  classesOnly = false,
  manage,
}: Props) {
  const ref = useRef<HTMLFormElement>(null);
  const source = draft ?? config;
  const savedDates = Object.entries(draft?.plans ?? {}).filter(
    ([, plan]) => plan.saved,
  );
  const datesDiffer =
    new Set(savedDates.map(([, plan]) => plan.monday)).size > 1;
  const initial = {
    monday: draft?.monday ?? config.firstMonday ?? "",
    notes: draft?.plans ? "" : (draft?.notes ?? ""),
    notesByGrade: gradeNotes(draft?.plans),
    reserves: config.reserves ?? {},
    holidays: Object.values(draft?.plans ?? {}).flatMap((plan) =>
      plan.monday === draft?.monday ? (plan.holidays ?? []) : [],
    ),
    annualGrades: [] as number[],
    noTeachingGrades: [] as number[],
    schedule: source.schedule ?? [],
    targets: source.targets ?? {},
    homeroomClass: config.homeroomClass ?? "",
  };
  const allowEmpty = !!draft || !!config.schedule?.length;
  const schema = z
    .object({
      monday: !draft
        ? z.string()
        : z.iso
            .date("Chọn ngày đầu tuần.")
            .refine(
              (s) =>
                new Date(s).getUTCDay() === 1 &&
                new Date(s).getTime() + 6 * 86400000 >=
                  Date.parse(year + "-08-01") &&
                s < year + 1 + "-08-01",
              "Chọn thứ Hai trong năm học.",
            ),
      notes: z.string().max(5000, "Ghi chú tối đa 5000 ký tự."),
      notesByGrade: z.record(
        z.string(),
        z.string().max(5000, "Ghi chú tối đa 5000 ký tự."),
      ),
      reserves: z.record(z.string(), z.array(z.number())),
      holidays: z.custom<Slot[]>(),
      annualGrades: z.array(z.number()),
      noTeachingGrades: z.array(z.number()),
      schedule: z.custom<Slot[]>(),
      targets: z.custom<Record<string, number>>(),
      homeroomClass: z.string(),
    })
    .superRefine((v, ctx) => {
      const message = checkSchedule(
        v.schedule,
        v.targets,
        classesOnly,
        allowEmpty,
      );
      if (message)
        ctx.addIssue({ code: "custom", path: ["schedule"], message });
    });
  const form = useForm({
    defaultValues: initial,
    validators: { onChange: schema },
    onSubmitInvalid: () =>
      requestAnimationFrame(() =>
        focusInSection(
          ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]'),
        ),
      ),
    onSubmit: async ({ value }) => {
      const data = new FormData();
      data.set("schedule", JSON.stringify(value.schedule));
      if (draft) return;
      if (!classesOnly && !value.schedule.length && allowEmpty)
        data.set("clearSchedule", "1");
      if (classesOnly) {
        data.set("mode", "classes");
        data.set(
          "removedClasses",
          JSON.stringify(
            Object.keys(config.targets ?? {}).filter(
              (code) => !(code in value.targets),
            ),
          ),
        );
      } else data.set("reserves", JSON.stringify(value.reserves));
      data.set("targets", JSON.stringify(value.targets));
      if (classesOnly) data.set("homeroomClass", value.homeroomClass);
      try {
        await submit(data);
        form.reset(value);
      } catch {
        /* Mutation owns the API error. */
      }
    },
  });
  const applied = useStore(form.store, (s) => s.values.annualGrades);
  const previews = Object.entries(draft?.plans ?? {}).filter(
    ([, plan]) => plan.annual && !plan.noTeaching,
  );
  const pendingGrades = previews
    .filter(([g]) => !applied.includes(Number(g)))
    .map(([g]) => g);
  const holidays = useStore(form.store, (s) => s.values.holidays);
  const monday = useStore(form.store, (s) => s.values.monday);
  function syncHolidays(next: Slot[]) {
    if (holidays.length)
      form.setFieldValue(
        "holidays",
        holidays.filter((h) => next.some((r) => r.join() === h.join())),
      );
  }
  const rowsCount = useStore(form.store, (s) => s.values.schedule.length);
  const curricula = { ...draft?.plans };
  for (const g of applied)
    curricula[g] = { ...curricula[g], ...curricula[g].annual };
  const reserveGrades = Object.entries(curricula)
    .filter(([, plan]) =>
      plan.lessons.some(([number, unit]) => number === 0 && unit === 0),
    )
    .map(([g]) => g);
  const touched = useStore(form.store, (s) => s.isDirty);
  const values = useStore(form.store, (s) => s.values);
  // Reverting an edit before autosave must leave an untouched week linked to the year.
  const dirty =
    touched && (!draft || JSON.stringify(values) !== JSON.stringify(initial));
  const valid = !draft || schema.safeParse(values).success;
  const [confirmReset, setConfirmReset] = useState(false);
  const changes = savedDates.filter(([, plan]) => plan.resetChanges?.length);
  const auto = useWeekSave({
    enabled: !!draft,
    dirty,
    valid,
    values,
    flushRef,
    submit,
    current: () => form.state.values,
    accept: (submitted, saved) => {
      form.reset({
        ...submitted,
        monday: saved.monday,
        targets: saved.targets,
        schedule: saved.schedule,
        holidays: Object.values(saved.plans ?? {}).flatMap(
          (p) => p.holidays ?? [],
        ),
        notesByGrade: gradeNotes(saved.plans),
        annualGrades: [],
        noTeachingGrades: [],
      });
    },
  });
  const busy = useStore(form.store, (s) => s.isSubmitting) || auto.restoring;
  const status = auto.failure
    ? ""
    : auto.saving
      ? "Đang lưu…"
      : dirty
        ? valid
          ? "Đang chờ tự lưu…"
          : "Chưa lưu · Kiểm tra lịch"
        : auto.stamp
          ? "Đã lưu lúc " + auto.stamp
          : "Chưa có thay đổi";
  const attempted = useStore(form.store, (s) => s.submissionAttempts > 0);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  return (
    <form
      ref={ref}
      noValidate
      onSubmit={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        if (!busy && !draft) {
          void form.handleSubmit();
        }
      }}
    >
      <Card className="min-w-0 gap-4 p-3 sm:p-5" inert={busy}>
        {draft && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <div>
              <strong>
                {savedDates.length
                  ? changes.length > 0
                    ? "Đã tùy chỉnh tuần này"
                    : "Đang dùng lịch tuần đã lưu"
                  : "Đang dùng lịch năm học"}
              </strong>
              <p className="text-muted-foreground">
                Thay đổi hợp lệ được tự động lưu cho riêng tuần này.
              </p>
            </div>
            {changes.length > 0 && (
              <Button
                type="button"
                variant="outline"
                disabled={dirty || auto.saving}
                onClick={() => setConfirmReset(true)}
              >
                Khôi phục lịch mặc định
              </Button>
            )}
            <Dialog open={confirmReset} onOpenChange={setConfirmReset}>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Khôi phục lịch tuần {draft.week}?</DialogTitle>
                  <DialogDescription>
                    Ghi chú riêng và lịch sử xuất Word được giữ lại.
                  </DialogDescription>
                </DialogHeader>
                <div className="grid max-h-[45dvh] gap-3 overflow-y-auto text-sm">
                  {changes.map(([g, plan]) => (
                    <section key={g}>
                      <h3 className="font-semibold">Khối {g}</h3>
                      <ul className="mt-1 list-disc space-y-1 ps-5">
                        {plan.resetChanges?.map((change) => (
                          <li key={change}>{change}</li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setConfirmReset(false)}
                  >
                    Hủy
                  </Button>
                  <Button
                    type="button"
                    onClick={() => {
                      setConfirmReset(false);
                      void auto.restore().then((ok) => {
                        if (ok)
                          toast.add({
                            type: "success",
                            title: "Đã khôi phục lịch tuần " + draft.week,
                          });
                      });
                    }}
                  >
                    Khôi phục
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        )}
        {draft && (
          <form.Field name="monday">
            {(field) => {
              const problem =
                (dirty || attempted || field.state.meta.isBlurred) &&
                field.state.meta.errors[0]?.message;
              return (
                <Field className="max-w-sm" data-invalid={!!problem}>
                  <FieldLabel htmlFor="monday">
                    Ngày đầu tuần (thứ hai)
                  </FieldLabel>
                  {draft.plans && Object.keys(draft.plans).length > 1 && (
                    <div className="text-sm">
                      {datesDiffer && (
                        <Notice
                          tone="warning"
                          title="Các ngày đã lưu khác nhau"
                        >
                          {savedDates
                            .map(
                              ([g, plan]) =>
                                "Khối " +
                                g +
                                " · " +
                                plan.monday.split("-").reverse().join("/"),
                            )
                            .join(", ")}
                          .
                        </Notice>
                      )}
                      Ngày này áp dụng cho tất cả các khối khi chỉnh sửa.
                    </div>
                  )}
                  <DatePicker
                    id="monday"
                    required
                    value={field.state.value}
                    onDateChange={(d) => {
                      if (d !== monday) form.setFieldValue("holidays", []);
                      field.handleChange(d);
                    }}
                    onBlur={() => {
                      field.handleBlur();
                      void field.validate("change");
                    }}
                    aria-invalid={!!problem}
                    aria-describedby={problem ? "date-error" : undefined}
                  />
                  <div className="min-h-10 sm:min-h-5">
                    <FieldError id="date-error">
                      {problem || undefined}
                    </FieldError>
                  </div>
                </Field>
              );
            }}
          </form.Field>
        )}
        <form.Field name="schedule">
          {(slots) => (
            <form.Field name="targets">
              {(classes) => {
                const rows = slots.state.value,
                  targets = classes.state.value;
                const problem = checkSchedule(
                  rows,
                  targets,
                  classesOnly,
                  allowEmpty,
                );
                return (
                  <>
                    {!draft && (
                      <Roster
                        classesOnly={classesOnly}
                        savedTargets={config.targets}
                        manage={!dirty ? manage : undefined}
                        available={config.availableClasses}
                        classYears={config.classYears}
                        homeroom={values.homeroomClass}
                        setRoom={(code) =>
                          form.setFieldValue("homeroomClass", code)
                        }
                        targets={targets}
                        rows={rows}
                        change={(next, list) => {
                          classes.handleChange(next);
                          slots.handleChange(list);
                        }}
                      />
                    )}
                    {!draft && !classesOnly && (
                      <form.Field name="reserves">
                        {(field) => (
                          <ReservePeriods
                            targets={targets}
                            values={field.state.value}
                            change={field.handleChange}
                          />
                        )}
                      </form.Field>
                    )}
                    {draft?.plans &&
                      Object.values(draft.plans).some(
                        (p) => Object.keys(p.targets).length > 0,
                      ) && (
                        <div className="grid gap-2 text-sm">
                          <p className="font-medium">
                            {Object.values(draft.plans).some(
                              (p) => p.extras?.length,
                            )
                              ? "Nghỉ môn chính tuần này"
                              : "Không dạy tuần này"}
                          </p>
                          <p className="text-muted-foreground">
                            Chọn khối để bỏ các tiết môn chính riêng tuần{" "}
                            {draft.week}. Lịch các tuần khác và danh sách lớp
                            được giữ nguyên. Khi khôi phục, khối sẽ dùng lịch
                            chung của năm học.
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {Object.entries(draft.plans)
                              .filter(([, p]) => Object.keys(p.targets).length)
                              .map(([g, p]) => {
                                const paused =
                                  ((p.noTeaching ||
                                    (!p.schedule.length && p.annual)) &&
                                    !applied.includes(Number(g))) ||
                                  values.noTeachingGrades.includes(Number(g));
                                return (
                                  <Button
                                    key={g}
                                    type="button"
                                    variant={paused ? "secondary" : "outline"}
                                    aria-pressed={!!paused}
                                    disabled={
                                      busy ||
                                      auto.saving ||
                                      applied.includes(Number(g)) ||
                                      (paused && !p.annual && !!p.noTeaching)
                                    }
                                    onClick={() => {
                                      const restore =
                                        p.noTeaching || !p.schedule.length
                                          ? p.annual
                                          : p;
                                      if (!restore) return;
                                      const group = Object.keys(targets).filter(
                                        (c) => c.startsWith(g),
                                      );
                                      const revised = rows.filter(
                                        (r) => !r[3].startsWith(g),
                                      );
                                      const next = { ...targets };
                                      for (const c of group) delete next[c];
                                      if (paused) {
                                        Object.assign(next, restore.targets);
                                        revised.push(...restore.schedule);
                                        if (p.noTeaching || !p.schedule.length)
                                          form.setFieldValue("annualGrades", [
                                            ...applied,
                                            Number(g),
                                          ]);
                                      } else {
                                        for (const c of group) next[c] = 0;
                                      }
                                      form.setFieldValue(
                                        "noTeachingGrades",
                                        paused
                                          ? values.noTeachingGrades.filter(
                                              (n) => n !== Number(g),
                                            )
                                          : [
                                              ...values.noTeachingGrades,
                                              Number(g),
                                            ],
                                      );
                                      classes.handleChange(next);
                                      slots.handleChange(revised);
                                      form.setFieldValue("holidays", [
                                        ...holidays.filter(
                                          (h) => !h[3].startsWith(g),
                                        ),
                                        ...((paused && restore.holidays) || []),
                                      ]);
                                    }}
                                  >
                                    {paused
                                      ? p.noTeaching && !p.annual
                                        ? "Khối " + g + " · 0 tiết"
                                        : "Khối " +
                                          g +
                                          (p.noTeaching || !p.schedule.length
                                            ? " · Khôi phục lịch năm"
                                            : " · Hoàn tác")
                                      : "Khối " + g + " · Đặt 0 tiết"}
                                  </Button>
                                );
                              })}
                          </div>
                        </div>
                      )}
                    {previews
                      .filter(
                        ([g, p]) =>
                          !p.noTeaching &&
                          !values.noTeachingGrades.includes(Number(g)),
                      )
                      .map(([g, plan]) =>
                        applied.includes(Number(g)) ? (
                          <Notice
                            key={g}
                            tone="info"
                            title={"Đang xem lịch năm học của khối " + g}
                          >
                            Lịch mới sẽ tự lưu khi các tiết hợp lệ.
                          </Notice>
                        ) : (
                          <Notice
                            key={g}
                            tone="warning"
                            title={
                              "Khối " + g + " có thay đổi trong lịch năm học"
                            }
                          >
                            <p>
                              {rosterChange(plan)} Để cập nhật, chọn “Dùng lịch
                              năm cho khối {g}”. Ghi chú sẽ được giữ lại.
                            </p>
                            <Button
                              type="button"
                              variant="outline"
                              data-annual=""
                              className="mt-2 text-foreground"
                              disabled={busy}
                              onClick={() => {
                                const annual = plan.annual!;
                                form.setFieldValue("annualGrades", [
                                  ...applied,
                                  Number(g),
                                ]);
                                if (sameTargets(plan.targets, annual.targets))
                                  return;
                                classes.handleChange({
                                  ...Object.fromEntries(
                                    Object.entries(targets).filter(
                                      ([c]) => !c.startsWith(g),
                                    ),
                                  ),
                                  ...annual.targets,
                                });
                                const revised = [
                                  ...rows.filter((r) => !r[3].startsWith(g)),
                                  ...annual.schedule,
                                ];
                                syncHolidays(revised);
                                slots.handleChange(revised);
                              }}
                            >
                              Dùng lịch năm cho khối {g}
                            </Button>
                          </Notice>
                        ),
                      )}
                    {reserveGrades.length > 0 && (
                      <Notice
                        tone="info"
                        title={
                          "Tuần này có tiết dự phòng · Khối " +
                          reserveGrades.join(", ")
                        }
                      >
                        Tiết dự phòng đã nằm trong lịch của từng lớp. Không cần
                        thêm tiết.
                      </Notice>
                    )}
                    {problem &&
                      (attempted || Object.keys(targets).length > 0) && (
                        <FieldError tabIndex={-1} aria-invalid={true}>
                          {problem}
                        </FieldError>
                      )}
                    {draft && rows.length > 0 && (
                      <HolidayPanel
                        monday={monday}
                        rows={rows}
                        holidays={holidays}
                        change={(next) => form.setFieldValue("holidays", next)}
                      />
                    )}
                    {draft &&
                    !Object.values(targets).some(Boolean) &&
                    !Object.values(curricula).some((p) => p.extras?.length) ? (
                      <>
                        {weekPicker}
                        <p className="text-sm">
                          Tuần {draft.week} không có tiết dạy.
                        </p>
                      </>
                    ) : (
                      !classesOnly && (
                        <Schedule
                          year={year}
                          weekPicker={weekPicker}
                          activityAction={(code) => (
                            <TimetableActivityAction
                              year={year}
                              classes={Object.keys(config.targets ?? {})}
                              code={code}
                              dirty={dirty}
                              firstMonday={config.firstMonday}
                              selectedMonday={(draft ?? annualPreview)?.monday}
                            />
                          )}
                          filesByGrade={config.filesByGrade}
                          holidays={holidays}
                          rows={rows}
                          savedRows={source.schedule}
                          lessonGrade={grade}
                          plans={
                            draft?.plans
                              ? curricula
                              : annualPreview?.plans &&
                                Object.fromEntries(
                                  Object.entries(annualPreview.plans).map(
                                    ([g, p]) => [g, { ...p, ...p.annual }],
                                  ),
                                )
                          }
                          blocked={draft?.plans ? undefined : draft?.blocked}
                          change={(next) => {
                            syncHolidays(next);
                            slots.handleChange(next);
                          }}
                          lessons={draft?.lessons}
                          missing={draft?.missing}
                          missingPacks={draft?.missingPacks}
                          targets={
                            draft
                              ? Object.fromEntries(
                                  Object.entries(targets).filter(
                                    ([, n]) => n > 0,
                                  ),
                                )
                              : targets
                          }
                        />
                      )
                    )}
                  </>
                );
              }}
            </form.Field>
          )}
        </form.Field>
        {draft?.plans ? (
          <form.Field name="notesByGrade">
            {(field) => (
              <div className="grid gap-4 sm:grid-cols-2">
                {Object.entries(field.state.value).map(([g, note], i) => {
                  const id = i === 0 ? "notes" : "notes-" + g;
                  return (
                    <Field key={g}>
                      <FieldLabel htmlFor={id}>
                        Ghi chú riêng · Khối {g}
                      </FieldLabel>
                      <Textarea
                        id={id}
                        maxLength={5000}
                        value={note}
                        onChange={(e) =>
                          field.handleChange({
                            ...field.state.value,
                            [g]: e.target.value,
                          })
                        }
                      />
                    </Field>
                  );
                })}
              </div>
            )}
          </form.Field>
        ) : (
          draft && (
            <form.Field name="notes">
              {(field) => (
                <Field>
                  <FieldLabel htmlFor="notes">Ghi chú riêng</FieldLabel>
                  <Textarea
                    id="notes"
                    maxLength={5000}
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                  />
                </Field>
              )}
            </form.Field>
          )
        )}
        {pendingGrades.length > 0 && (
          <Notice
            tone="info"
            title={"Chưa áp dụng lịch năm cho khối " + pendingGrades.join(", ")}
          >
            Tuần này đang dùng lịch đã lưu ({rowsCount} tiết).
            <Button
              type="button"
              className="ml-2 text-foreground"
              variant="outline"
              onClick={() =>
                focusInSection(
                  ref.current?.querySelector<HTMLButtonElement>(
                    "[data-annual]",
                  ),
                )
              }
            >
              Xem thay đổi
            </Button>
          </Notice>
        )}
        {(draft ? auto.failure : error) && (
          <div data-save-error>
            <Notice
              tone="error"
              title={draft ? "Lưu thất bại" : "Không lưu được thay đổi"}
            >
              {draft ? auto.failure : error}
              {draft && dirty && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={!valid}
                  onClick={() => void auto.retry()}
                >
                  Thử lưu lại
                </Button>
              )}
            </Notice>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {!draft && (
            <Button type="submit" disabled={busy}>
              {busy
                ? "Đang lưu…"
                : classesOnly
                  ? "Lưu lớp học"
                  : "Lưu thời khóa biểu"}
            </Button>
          )}
          {dirty && !auto.saving && (
            <Button
              type="button"
              variant="outline"
              onClick={() => form.reset(initial)}
            >
              Hủy thay đổi
            </Button>
          )}
          <span role="status" className="text-sm">
            {draft ? status : dirty ? "Có thay đổi chưa lưu." : ""}
          </span>
        </div>
      </Card>
    </form>
  );
}
