import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  GraduationCap,
  Palmtree,
  CalendarRange,
  ArchiveRestore,
} from "lucide-react";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Label } from "./components/ui/label";
import { DatePicker } from "./components/shared/DatePicker";
import { Section } from "./components/shared/Section";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
  DialogFooter,
} from "./components/ui/dialog";
import type { Year } from "./PlanForm";

type Break = { title: string; starts: string; ends: string };
export type CalendarPlan = {
  opening: string;
  first: string;
  split: number;
  breaks: Break[];
  overrides: Record<string, string>;
};
type Preview = CalendarPlan & {
  dates: string[];
  warnings: string[];
  saved: Record<string, string[]>;
  skipped: string[];
};
const shift = (value: string, days: number) =>
  new Date(Date.parse(value) + days * 86400000).toISOString().slice(0, 10);
const display = (s: string) => s.split("-").reverse().join("/");
function defaults(year: number, config: Year): CalendarPlan {
  const opening = year + "-09-05";
  const first = shift(opening, 7 - ((new Date(opening).getUTCDay() + 6) % 7));
  const { split, breaks, overrides, ...dates } = config.calendar ?? {
    opening,
    first: config.firstMonday || first,
    split: 18,
    breaks: [],
    overrides: {},
  };
  return {
    opening: dates.opening,
    first: dates.first,
    split,
    breaks,
    overrides,
  };
}
const fields = "grid min-w-0 gap-4 sm:grid-cols-2";
const hint = "text-sm text-muted-foreground";
const endpoint = (year: number) => "years/" + year + "/school-calendar/";
function body(
  action: string,
  revision: number,
  plan?: CalendarPlan,
  preview?: Preview,
) {
  const data = new FormData();
  data.set("action", action);
  data.set("revision", String(revision));
  if (plan) data.set("plan", JSON.stringify(plan));
  if (preview) data.set("preview", JSON.stringify(preview));
  return data;
}
type Props = { year: number; config: Year; go: (id: string) => void };
export function SchoolYear({
  year,
  config,
  go,
  dirty,
}: { dirty: (value: boolean) => void } & Props) {
  const client = useQueryClient();
  const [plan, setPlan] = useState(() => defaults(year, config));
  const [adjust, setAdjust] = useState("2");
  const validWeek = Number.isInteger(+adjust) && +adjust >= 2 && +adjust <= 35;

  const [revision] = useState(config.calendarRevision ?? 0);
  const [initial] = useState(() => JSON.stringify(plan));
  const changed = initial !== JSON.stringify(plan);
  useEffect(() => {
    dirty(changed);
    return () => dirty(false);
  }, [changed, dirty]);
  const ready =
    !!plan.first &&
    !!plan.opening &&
    plan.split >= 1 &&
    plan.split < 35 &&
    plan.breaks.every(
      (b) => b.title.trim() && b.starts && b.ends && b.ends >= b.starts,
    );
  const [stable, setStable] = useState(plan);
  useEffect(() => {
    const timer = setTimeout(() => setStable(plan), 220);
    return () => clearTimeout(timer);
  }, [plan]);
  const preview = useQuery({
    enabled: ready && stable === plan,
    queryKey: [endpoint(year), plan],
    queryFn: () =>
      api<Preview>(endpoint(year), body("preview", revision, plan)),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  const result = ready && plan === stable ? preview.data : undefined;
  const save = useMutation({
    mutationFn: () => api(endpoint(year), body("save", revision, plan, result)),
    onSuccess: async () => {
      dirty(false);
      await client.invalidateQueries({
        predicate: (q) => String(q.queryKey[0]).startsWith("years/"),
      });
      go("home");
    },
  });
  function update(changes: Partial<CalendarPlan>) {
    setPlan({ ...plan, ...changes });
    save.reset();
  }
  function dateField(
    label: string,
    id: string,
    value: string,
    change: (s: string) => void,
  ) {
    return (
      <div className="grid min-w-0 gap-2">
        <Label htmlFor={id}>{label}</Label>
        <DatePicker
          id={id}
          value={value}
          min={year + "-08-01"}
          max={year + 1 + "-07-31"}
          onDateChange={change}
        />
      </div>
    );
  }
  const ranges = (a: number, b: number) =>
    result
      ? display(a === 1 ? plan.first : result.dates[a - 1]) +
        " – " +
        display(shift(result.dates[b - 1], 5))
      : "Chưa xác định";
  return (
    <div inert={save.isPending} className="grid gap-5 [overflow-wrap:anywhere]">
      <Section title="Thông tin năm học" icon={CalendarDays}>
        <div className="grid gap-3">
          <div className={fields}>
            {dateField("Ngày khai giảng", "opening", plan.opening, (opening) =>
              update({ opening }),
            )}
            {dateField(
              "Ngày bắt đầu tuần 1",
              "firstMonday",
              plan.first,
              (first) => update({ first }),
            )}
          </div>
          <p className={hint}>
            Chọn ngày dạy đầu tiên theo lịch trường. Ngày tựu trường có thể sớm
            hơn. Tuần 2 bắt đầu vào thứ Hai kế tiếp nếu không có kỳ nghỉ.
          </p>
        </div>
      </Section>
      <Section title="Hai học kỳ" icon={GraduationCap}>
        <div className={fields}>
          <div className="grid gap-2">
            <Label htmlFor="termWeeks">Số tuần học kỳ I</Label>
            <Input
              id="termWeeks"
              type="number"
              min={1}
              max={34}
              value={plan.split || ""}
              onChange={(e) => update({ split: Number(e.target.value) })}
            />
            <p className={hint}>{ranges(1, plan.split)}</p>
          </div>
          <div className="grid content-start gap-2">
            <strong>Học kỳ II</strong>
            <p>
              {plan.split > 0 && plan.split < 35 ? 35 - plan.split : "–"} tuần
            </p>
            <p className={hint}>{ranges(plan.split + 1, 35)}</p>
          </div>
        </div>
        <p className="mt-3 text-sm">
          Tổng 35 tuần thực học theo PPCT. Mốc tham khảo để kết thúc hai học kỳ
          là trước 18/01 và 31/05.
        </p>
      </Section>
      <Section title="Lịch nghỉ" icon={Palmtree}>
        <div className="grid gap-4">
          <p className={hint}>
            Áp dụng cho tất cả lớp của bạn trong năm này. Nghỉ đủ thứ Hai đến
            thứ Bảy sẽ bỏ qua tuần đó. Nghỉ lẻ chỉ đánh dấu tiết nghỉ trên lịch
            chưa lưu. Nhắc việc riêng trong Trợ lý không làm đổi số tuần.
          </p>
          {plan.breaks.map((item, i) => {
            const patch = (value: Partial<Break>) =>
              update({
                breaks: plan.breaks.map((v, j) =>
                  j === i ? { ...v, ...value } : v,
                ),
              });
            return (
              <div key={i} className="grid gap-3 border-t pt-3">
                <Label htmlFor={"break" + i}>Tên kỳ nghỉ {i + 1}</Label>
                <Input
                  id={"break" + i}
                  maxLength={150}
                  value={item.title}
                  onChange={(e) => patch({ title: e.target.value })}
                  placeholder="Ví dụ Tết Nguyên đán"
                />
                <div className={fields}>
                  {dateField(
                    "Nghỉ từ ngày",
                    "start" + i,
                    item.starts,
                    (starts) => patch({ starts, ends: item.ends || starts }),
                  )}
                  {dateField("Đến hết ngày", "end" + i, item.ends, (ends) =>
                    patch({ ends }),
                  )}
                </div>
                <Button
                  variant="destructive"
                  className="justify-self-start"
                  onClick={() =>
                    update({ breaks: plan.breaks.filter((_, j) => j !== i) })
                  }
                >
                  Xóa kỳ nghỉ
                </Button>
              </div>
            );
          })}
          <Button
            variant="outline"
            className="justify-self-start"
            onClick={() =>
              update({
                breaks: [...plan.breaks, { title: "", starts: "", ends: "" }],
              })
            }
          >
            Thêm kỳ nghỉ
          </Button>
        </div>
      </Section>
      <Section
        title="Điều chỉnh tuần học"
        icon={CalendarRange}
        defaultOpen={Object.keys(plan.overrides).length > 0}
      >
        <div className="grid gap-3">
          <p className={hint}>
            Chọn thứ Hai mới để dời tuần này và các tuần tự tính sau đó. Ngày
            báo giảng đã lưu được giữ riêng.
          </p>
          <div className={fields}>
            <div className="grid gap-2">
              <Label htmlFor="moveWeek">Tuần cần đổi (2–35)</Label>
              <Input
                type="number"
                min="2"
                max="35"
                id="moveWeek"
                aria-invalid={!validWeek}
                aria-describedby={validWeek ? undefined : "moveWeekError"}
                value={adjust}
                onChange={(e) => setAdjust(e.target.value)}
              />
            </div>
            {!validWeek ? (
              <p
                id="moveWeekError"
                role="alert"
                className="text-sm text-destructive"
              >
                Nhập số tuần từ 2 đến 35. Để đổi tuần 1, chỉnh ngày bắt đầu
                trong Thông tin năm học.
              </p>
            ) : (
              dateField(
                "Thứ Hai bắt đầu",
                "moveDay",
                plan.overrides[String(+adjust)] ?? "",
                (value) => {
                  const overrides = { ...plan.overrides };
                  if (value) overrides[String(+adjust)] = value;
                  else delete overrides[String(+adjust)];
                  update({ overrides });
                },
              )
            )}
          </div>
          {Object.entries(plan.overrides).map(([n, d]) => (
            <div key={n} className="flex flex-wrap items-center gap-3">
              Tuần {n} · {display(d)}
              <Button
                variant="outline"
                onClick={() => {
                  const overrides = { ...plan.overrides };
                  delete overrides[n];
                  update({ overrides });
                }}
              >
                Tính lại tự động
              </Button>
            </div>
          ))}
        </div>
      </Section>
      {preview.error && (
        <p role="alert" className="text-destructive">
          {preview.error.message}
        </p>
      )}
      {result ? (
        <>
          <Section
            title="Xem trước 35 tuần"
            icon={CalendarDays}
            defaultOpen={false}
          >
            {result.skipped.map((d) => (
              <p className="mb-2 text-sm" key={d}>
                Nghỉ cả tuần · {display(d)} – {display(shift(d, 5))}
              </p>
            ))}
            <div className="grid gap-x-6 sm:grid-cols-2">
              {result.dates.map((d, i) => (
                <div key={d} className="grid gap-1 border-b py-2 text-sm">
                  <strong>
                    Tuần {i + 1} · Học kỳ {i < plan.split ? "I" : "II"}
                  </strong>
                  <span>
                    {display(i === 0 ? plan.first : d)} – {display(shift(d, 5))}
                  </span>
                  {result.saved[i + 1] && (
                    <span className={hint}>
                      Báo giảng đã lưu ·{" "}
                      {result.saved[i + 1].map(display).join(", ")}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </Section>
          {result.warnings.map((w) => (
            <p key={w} role="status" className="rounded-lg border bg-muted p-3">
              {w}
            </p>
          ))}
        </>
      ) : !ready ? (
        <p role="status">
          Nhập đủ ngày, số tuần và tên kỳ nghỉ. Ngày kết thúc phải từ ngày bắt
          đầu trở đi.
        </p>
      ) : (
        preview.isPending && <p role="status">Đang tính lịch…</p>
      )}
      {save.error && (
        <p role="alert" className="text-destructive">
          {save.error.message}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          size="lg"
          disabled={
            !result || !!preview.error || preview.isFetching || save.isPending
          }
          onClick={() => save.mutate()}
        >
          Lưu năm học
        </Button>
        <Button size="lg" variant="outline" onClick={() => go("cancel")}>
          Hủy
        </Button>
      </div>
    </div>
  );
}

export function YearList({
  year,
  config,
  choose,
}: {
  year: number;
  config: Year;
  choose: (year: number, page: string) => void;
}) {
  const [target, setTarget] = useState<number>();
  const [message, setMessage] = useState("");
  const client = useQueryClient();
  const archived = config.archivedYears ?? {};
  const restore = !!target && target in archived;
  const mutation = useMutation({
    mutationFn: async () => {
      const y = target!;
      const latest = await api<Year>("years/" + y + "/");
      return api(
        endpoint(y),
        body(restore ? "restore" : "archive", latest.calendarRevision ?? 0),
      );
    },
    onSuccess: async () => {
      setMessage(restore ? "Đã khôi phục năm học." : "Đã lưu trữ năm học.");
      setTarget(undefined);
      await client.invalidateQueries({
        predicate: (q) => /^years\/\d+\/$/.test(String(q.queryKey[0])),
      });
    },
  });
  return (
    <div className="grid gap-4">
      {message && <p role="status">{message}</p>}
      {[false, true].map((hidden) => {
        const years = hidden
          ? Object.keys(archived)
              .map(Number)
              .sort((a, b) => b - a)
          : (config.savedYears ?? []);
        return (
          <Section
            key={String(hidden)}
            title={hidden ? "Đã lưu trữ" : "Đang sử dụng"}
            icon={hidden ? ArchiveRestore : CalendarDays}
          >
            {!years.length && (
              <p className={hint}>
                {hidden
                  ? "Chưa có năm học lưu trữ."
                  : "Chưa có năm học đã lưu."}
              </p>
            )}
            {years.map((y) => (
              <div
                key={y}
                className="grid grid-cols-2 items-center gap-3 border-b py-3 sm:flex"
              >
                <strong className="col-span-2 mr-auto">
                  {y}–{y + 1} {y === year && "· Đang chọn"}
                </strong>
                {!hidden && (
                  <Button
                    variant="outline"
                    onClick={() => choose(y, "settings")}
                  >
                    Thiết lập
                  </Button>
                )}
                <Button
                  variant={hidden ? "outline" : "destructive"}
                  disabled={mutation.isPending}
                  onClick={() => {
                    setTarget(y);
                    mutation.reset();
                  }}
                >
                  {hidden ? "Khôi phục" : "Lưu trữ"}
                </Button>
              </div>
            ))}
          </Section>
        );
      })}
      <Dialog
        open={!!target}
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) setTarget(undefined);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {restore ? "Khôi phục" : "Lưu trữ"} năm học {target}–
              {(target ?? 0) + 1}?
            </DialogTitle>
            <DialogDescription>
              Lớp học, lịch dạy và báo giảng sẽ được giữ nguyên. Lưu trữ ẩn năm
              khỏi danh sách lựa chọn. Liên kết học sinh được quản lý riêng.
            </DialogDescription>
          </DialogHeader>
          {mutation.error && <p role="alert">{mutation.error.message}</p>}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={mutation.isPending}
              onClick={() => setTarget(undefined)}
            >
              Hủy
            </Button>
            <Button
              variant={restore ? "default" : "destructive"}
              disabled={mutation.isPending}
              onClick={() => mutation.mutate()}
            >
              Xác nhận
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
