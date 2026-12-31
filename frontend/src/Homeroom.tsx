import { PageToolbar, pageTabs } from "./components/layout/PageChrome";
import { useEffect, useState } from "react";
import { Download, RefreshCw, Save } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./lib/api";
import { Button, buttonVariants } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Textarea } from "./components/ui/textarea";
import { Label } from "./components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";
import { Choice } from "./Schedule";
import { Notice } from "./Notice";
import { PrintAttendance } from "./PrintAttendance";
import { DatePicker } from "./components/shared/DatePicker";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./components/ui/tabs";
import { PageHeader } from "./components/layout/PageChrome";
import { BarChart3, ClipboardCheck, Wallet, Users } from "lucide-react";

type Status = "" | "present" | "absent" | "late" | "excused";
type Pupil = {
  code: string;
  name: string;
  group: string;
  role: string;
  seat: string;
  note: string;
  status: Status;
  attendanceNote: string;
  history?: { date: string; status: Status; attendanceNote: string }[];
  summary: Record<string, number>;
};
type Data = {
  enabled: boolean;
  date: string;
  period: "week" | "month";
  from: string;
  to: string;
  summary: Record<string, number>;
  students: Pupil[];
};
type ActivityEvent = {
  type: string;
  label: string;
  occurredAt: string;
};
type ActivityData = { events: ActivityEvent[] };
const statusLabels: Record<Exclude<Status, "">, string> = {
  present: "Có mặt",
  absent: "Vắng",
  late: "Muộn",
  excused: "Có phép",
};

export function Homeroom({
  base,
  classes,
  classCode,
  onClassChange,
}: {
  base: string;
  classes: string[];
  classCode: string;
  onClassChange: (code: string) => void;
}) {
  const [date, setDate] = useState(() =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(
      new Date(),
    ),
  );
  const [period, setPeriod] = useState<"week" | "month">("week");
  const [tab, setTab] = useState(() => {
    const value = new URL(location.href).searchParams.get("room");
    return value && ["students", "discipline", "expenses"].includes(value)
      ? value
      : "overview";
  });
  const path = `${base}homeroom/?class=${encodeURIComponent(classCode)}&date=${date}&period=${period}`;
  const client = useQueryClient();
  const query = useQuery({
    queryKey: [path],
    queryFn: () => api<Data>(path),
    enabled: !!classCode && !!date,
    gcTime: 0,
    refetchOnReconnect: false,
  });
  const activityPath = `${base}activity/?class=${encodeURIComponent(classCode)}&limit=50`;
  const activity = useQuery({
    queryKey: [activityPath],
    queryFn: () => api<ActivityData>(activityPath),
    enabled: !!classCode,
    gcTime: 0,
    refetchOnReconnect: false,
  });
  const [draft, setRows] = useState<Pupil[]>();
  const rows = draft ?? query.data?.students ?? [];
  const eligible = rows.filter(
    (p) => p.status === "present" || p.status === "late",
  );
  const changed = rows.filter((p, i) => p !== query.data?.students[i]);
  const dirty = changed.length > 0;
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const save = useMutation({
    mutationFn: (body: FormData) => api<Data>(path, body),
    onSuccess: (data) => {
      client.setQueryData([path], data);
      void client.invalidateQueries({ queryKey: [activityPath] });
      if (save.variables?.get("action") === "enable")
        void client.invalidateQueries({ queryKey: [base] });
      setRows(undefined);
    },
  });
  const update = (i: number, patch: Partial<Pupil>) =>
    setRows(rows.map((p, n) => (n === i ? { ...p, ...patch } : p)));
  const submit = () => {
    const body = new FormData();
    body.set("action", "save");
    body.set("date", date);
    body.set(
      "rows",
      JSON.stringify(
        changed.map(
          ({ code, status, attendanceNote, note, group, role, seat }) => ({
            code,
            status,
            attendanceNote,
            note,
            group,
            role,
            seat,
          }),
        ),
      ),
    );
    save.mutate(body);
  };
  const enable = () => {
    const body = new FormData();
    body.set("action", "enable");
    save.mutate(body);
  };
  const locked = save.isPending || dirty;
  const busy = query.isFetching || save.isPending;
  const summary = query.data?.summary ?? {};
  return (
    <section className="grid min-w-0 gap-5">
      <PageHeader
        breadcrumb={["Trang chủ", "Chủ nhiệm"]}
        title="Lớp chủ nhiệm"
        description="Điểm danh, ghi chú riêng và theo dõi nề nếp của lớp."
        actions={
          classCode && (
            <Choice
              label="Lớp chủ nhiệm"
              disabled={locked}
              options={classes.map((c) => "Lớp " + c)}
              value={Math.max(0, classes.indexOf(classCode))}
              change={(i) => {
                save.reset();
                onClassChange(classes[i]);
              }}
            />
          )
        }
      />
      {!classCode ? (
        <Notice tone="info" title="Chưa có lớp">
          Thiết lập lớp học trước khi dùng lớp chủ nhiệm.
        </Notice>
      ) : (
        <>
          {(!query.data?.enabled ||
            (tab !== "expenses" && tab !== "students")) && (
            <PageToolbar className="items-end gap-3">
              <div className="grid w-full min-w-0 gap-2 sm:w-44">
                <Label htmlFor="homeroom-date">Ngày xem</Label>
                <DatePicker
                  id="homeroom-date"
                  disabled={locked}
                  value={date}
                  onDateChange={(value) => {
                    save.reset();
                    setDate(value);
                  }}
                />
              </div>
              <div className="grid w-full min-w-0 gap-2 sm:w-44">
                <Label htmlFor="homeroom-period">Khoảng báo cáo</Label>
                <Choice
                  id="homeroom-period"
                  className="w-full"
                  label="Khoảng báo cáo"
                  disabled={locked}
                  options={["Theo tuần", "Theo tháng"]}
                  value={period === "week" ? 0 : 1}
                  change={(i) => {
                    save.reset();
                    setPeriod(i === 0 ? "week" : "month");
                  }}
                />
              </div>
              <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                <Button
                  className="max-sm:w-full"
                  variant="outline"
                  onClick={() => void query.refetch()}
                  disabled={locked || query.isFetching}
                >
                  <RefreshCw aria-hidden /> Cập nhật
                </Button>
                {query.data?.enabled &&
                  !locked &&
                  !query.error &&
                  !query.isFetching && (
                    <div className="flex gap-2 max-sm:w-full max-sm:*:flex-1">
                      <a
                        className={buttonVariants({ variant: "outline" })}
                        href={`/api/${path}&format=csv`}
                        download
                      >
                        <Download aria-hidden /> Tải CSV
                      </a>
                      <PrintAttendance
                        classCode={classCode}
                        data={query.data}
                      />
                    </div>
                  )}
              </div>
            </PageToolbar>
          )}
          {dirty && (
            <Notice tone="warning" title="Có thay đổi chưa lưu">
              Lưu hoặc hủy thay đổi trước khi chuyển lớp, đổi ngày hoặc xuất báo
              cáo.
            </Notice>
          )}
          {!dirty &&
            save.isSuccess &&
            save.variables.get("action") === "save" && (
              <Notice tone="success" title="Đã lưu điểm danh và ghi chú" />
            )}
          {query.isFetching && <p role="status">Đang tải dữ liệu lớp…</p>}
          {query.error && (
            <Notice tone="error" title="Không tải được lớp chủ nhiệm">
              {(query.error as Error).message}
            </Notice>
          )}
          {save.error && (
            <Notice tone="error" title="Chưa lưu được thay đổi">
              {(save.error as Error).message}
            </Notice>
          )}
          {!query.isPending && query.data && !query.data.enabled && (
            <Notice tone="warning" title="Lớp chủ nhiệm chưa được bật">
              Bật lớp chủ nhiệm để bắt đầu ghi nhận điểm danh.{" "}
              <Button variant="link" disabled={busy} onClick={enable}>
                Bật lớp
              </Button>
            </Notice>
          )}
          {query.data?.enabled && !query.error && (
            <Tabs
              value={tab}
              onValueChange={(value) => {
                const url = new URL(location.href);
                url.searchParams.set("room", value);
                history.replaceState(history.state, "", url);
                setTab(value);
              }}
              className="min-w-0"
            >
              <TabsList
                aria-label="Mục chủ nhiệm"
                className={pageTabs + " grid-cols-2 sm:grid-cols-4"}
              >
                <TabsTrigger value="overview">
                  <BarChart3 aria-hidden /> Tổng quan
                </TabsTrigger>
                <TabsTrigger value="students">
                  <Users aria-hidden /> Học sinh
                </TabsTrigger>
                <TabsTrigger value="discipline">
                  <ClipboardCheck aria-hidden /> Nề nếp
                </TabsTrigger>
                <TabsTrigger value="expenses">
                  <Wallet aria-hidden /> Thu chi
                </TabsTrigger>
              </TabsList>
              <TabsContent
                value="overview"
                className="grid gap-4 [&[hidden]]:hidden"
              >
                <p className="text-sm text-muted-foreground">
                  Tổng lượt đã lưu · {query.data?.from ?? "—"} –{" "}
                  {query.data?.to ?? "—"}
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {(["present", "absent", "late", "excused"] as const).map(
                    (key) => (
                      <Card key={key}>
                        <CardContent className="pt-4">
                          <p className="text-sm text-muted-foreground">
                            {statusLabels[key]}
                          </p>
                          <p className="text-2xl font-semibold">
                            {summary[key] ?? 0}
                          </p>
                        </CardContent>
                      </Card>
                    ),
                  )}
                </div>
                <ActivityTimeline
                  data={activity.data}
                  loading={activity.isFetching}
                  error={activity.error}
                  onRefresh={() => void activity.refetch()}
                />
              </TabsContent>
              <TabsContent
                value="students"
                className="grid gap-3 [&[hidden]]:hidden"
              >
                <h2 className="text-lg font-semibold">
                  Hồ sơ học sinh · {rows.length}
                </h2>
                <p>
                  Chọn học sinh để sửa ghi chú riêng, tổ, vai trò và chỗ ngồi.
                </p>
                {rows.map((p, i) => (
                  <details
                    key={p.code}
                    className="rounded-xl border p-3 bg-card"
                  >
                    <summary className="cursor-pointer font-medium">
                      {p.name} · {p.code} {p.group && " · " + p.group}
                    </summary>
                    <div className="mt-3 grid gap-2">
                      {" "}
                      <Textarea
                        disabled={busy}
                        maxLength={1000}
                        aria-label={`Ghi chú riêng ${p.name}`}
                        placeholder="Ghi chú riêng của giáo viên"
                        value={p.note}
                        onChange={(e) => update(i, { note: e.target.value })}
                      />
                      <div className="grid gap-2 sm:grid-cols-3">
                        <Input
                          disabled={busy}
                          maxLength={64}
                          aria-label={`Nhóm ${p.name}`}
                          placeholder="Tổ / nhóm"
                          value={p.group}
                          onChange={(e) => update(i, { group: e.target.value })}
                        />
                        <Input
                          disabled={busy}
                          maxLength={64}
                          aria-label={`Vai trò ${p.name}`}
                          placeholder="Ban cán sự"
                          value={p.role}
                          onChange={(e) => update(i, { role: e.target.value })}
                        />
                        <Input
                          disabled={busy}
                          maxLength={64}
                          aria-label={`Chỗ ngồi ${p.name}`}
                          placeholder="Chỗ ngồi"
                          value={p.seat}
                          onChange={(e) => update(i, { seat: e.target.value })}
                        />
                      </div>
                    </div>
                  </details>
                ))}
              </TabsContent>
              <TabsContent
                value="discipline"
                className="grid gap-4 [&[hidden]]:hidden"
              >
                <RandomPicker
                  key={JSON.stringify([path, eligible.map((p) => p.code)])}
                  eligible={eligible}
                  busy={busy}
                />
                <Card>
                  <CardHeader>
                    <CardTitle>
                      Điểm danh ngày {date.split("-").reverse().join("/")} ·{" "}
                      {rows.filter((p) => p.status).length}/{rows.length}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="grid gap-3">
                    <Button
                      variant="outline"
                      className="h-auto whitespace-normal sm:w-fit"
                      disabled={busy || !rows.some((p) => !p.status)}
                      onClick={() =>
                        setRows(
                          rows.map((p) =>
                            p.status ? p : { ...p, status: "present" },
                          ),
                        )
                      }
                    >
                      Đánh dấu có mặt cho học sinh chưa điểm danh
                    </Button>
                    {rows.map((p, i) => (
                      <article
                        key={path + p.code}
                        aria-label={p.name + " " + p.code}
                        className="grid gap-2 rounded-lg border p-3 wrap-anywhere"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <strong>{p.name}</strong>
                            <p className="text-sm text-muted-foreground">
                              {p.code}
                              {p.group && ` · ${p.group}`}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {(
                              ["present", "absent", "late", "excused"] as const
                            ).map((s) => (
                              <Button
                                key={s}
                                size="sm"
                                disabled={busy}
                                variant={p.status === s ? "default" : "outline"}
                                aria-pressed={p.status === s}
                                onClick={() =>
                                  update(i, { status: p.status === s ? "" : s })
                                }
                              >
                                {statusLabels[s]}
                              </Button>
                            ))}
                          </div>
                        </div>
                        <details>
                          <summary className="cursor-pointer text-sm font-medium">
                            Ghi chú và lịch sử
                          </summary>
                          <div className="mt-3 grid gap-3">
                            <Input
                              disabled={busy}
                              maxLength={1000}
                              aria-label={`Ghi chú điểm danh ${p.name}`}
                              placeholder="Ghi chú điểm danh"
                              value={p.attendanceNote}
                              onChange={(e) =>
                                update(i, { attendanceNote: e.target.value })
                              }
                            />
                            {p.history?.length ? (
                              <details className="rounded border px-3 py-2 text-sm">
                                <summary className="cursor-pointer font-medium">
                                  Lịch sử điểm danh
                                </summary>
                                <ul className="mt-2 grid gap-1 text-muted-foreground">
                                  {p.history.map((entry) => (
                                    <li key={entry.date}>
                                      {entry.date} ·{" "}
                                      {entry.status
                                        ? statusLabels[
                                            entry.status as Exclude<Status, "">
                                          ]
                                        : "Chưa đánh dấu"}
                                      {entry.attendanceNote
                                        ? ` · ${entry.attendanceNote}`
                                        : ""}
                                    </li>
                                  ))}
                                </ul>
                              </details>
                            ) : null}
                          </div>
                        </details>
                      </article>
                    ))}
                  </CardContent>
                </Card>
              </TabsContent>
              <TabsContent value="expenses" className="mt-4">
                <Notice tone="info" title="Thu chi lớp">
                  Tính năng quản lý thu chi sẽ được bổ sung sau. Dữ liệu điểm
                  danh và ghi chú của lớp vẫn được lưu riêng.
                </Notice>
              </TabsContent>
            </Tabs>
          )}
          {dirty && (
            <div className="sticky bottom-2 flex flex-wrap gap-2 bg-card py-2">
              <Button onClick={submit} disabled={busy || !dirty}>
                <Save aria-hidden /> Lưu điểm danh và ghi chú
              </Button>
              {dirty && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setRows(undefined);
                    save.reset();
                  }}
                >
                  Hủy thay đổi
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
export default Homeroom;

function ActivityTimeline({
  data,
  loading,
  error,
  onRefresh,
}: {
  data?: ActivityData;
  loading: boolean;
  error: Error | null;
  onRefresh: () => void;
}) {
  return (
    <Card role="region" aria-label="Nhật ký hoạt động lớp">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div className="grid gap-1">
          <CardTitle>Nhật ký hoạt động lớp</CardTitle>
          <p className="text-sm text-muted-foreground">
            50 hoạt động gần nhất của lớp, không lọc theo tuần hoặc tháng.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={onRefresh}
          disabled={loading}
        >
          <RefreshCw aria-hidden /> Làm mới nhật ký
        </Button>
      </CardHeader>
      <CardContent>
        {loading && <p role="status">Đang tải nhật ký…</p>}
        {error && (
          <Notice tone="error" title="Không tải được nhật ký">
            {error.message}
          </Notice>
        )}
        {!loading && !error && !data?.events.length && (
          <p className="text-sm text-muted-foreground">
            Chưa có hoạt động nào.
          </p>
        )}
        {!error && !!data?.events.length && (
          <ol
            tabIndex={0}
            aria-label="50 hoạt động gần nhất"
            className="grid max-h-56 gap-3 overflow-y-auto rounded-sm focus-visible:ring-2 focus-visible:ring-ring"
          >
            {data.events.map((event, index) => (
              <li
                key={`${event.occurredAt}-${event.type}-${index}`}
                className="grid gap-1 border-l-2 pl-3"
              >
                <p className="font-medium wrap-anywhere">{event.label}</p>
                <time
                  className="text-sm text-muted-foreground"
                  dateTime={event.occurredAt}
                >
                  {new Intl.DateTimeFormat("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                    dateStyle: "short",
                    timeStyle:
                      event.type === "attendance" ? undefined : "short",
                  }).format(new Date(event.occurredAt))}
                </time>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}

function RandomPicker({
  eligible,
  busy,
}: {
  eligible: Pupil[];
  busy: boolean;
}) {
  const [drawnCodes, setDrawnCodes] = useState<string[]>([]);
  const picked = new Set(drawnCodes);
  const remainingCodes = eligible
    .map((p) => p.code)
    .filter((code) => !picked.has(code));
  const drawnCode = drawnCodes.at(-1);
  const drawn = eligible.find((p) => p.code === drawnCode);
  const draw = () => {
    if (!remainingCodes.length) return;
    const code =
      remainingCodes[Math.floor(Math.random() * remainingCodes.length)];
    setDrawnCodes([...drawnCodes, code]);
  };
  const resetDraw = () => setDrawnCodes([]);
  return (
    <Card role="region" aria-label="Gọi học sinh ngẫu nhiên">
      <CardHeader>
        <CardTitle>Gọi học sinh ngẫu nhiên</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 sm:flex sm:items-center sm:justify-between">
        <div role="status" className="min-w-0 wrap-anywhere">
          {drawn ? (
            <>
              <p className="text-lg font-semibold">{drawn.name}</p>
              <p className="text-sm text-muted-foreground">
                {drawn.code} · {drawn.status === "late" ? "Muộn" : "Có mặt"}
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              {eligible.length
                ? "Mỗi học sinh được gọi một lần trong vòng."
                : "Đánh dấu Có mặt hoặc Muộn để bắt đầu."}
            </p>
          )}
          {eligible.length > 0 && (
            <p className="text-sm text-muted-foreground">
              {remainingCodes.length
                ? `Còn ${remainingCodes.length}/${eligible.length} học sinh chưa được gọi`
                : "Đã gọi hết. Chọn Bắt đầu lại để mở vòng mới."}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={draw}
            disabled={busy || !remainingCodes.length}
            aria-label="Gọi ngẫu nhiên"
          >
            Gọi ngẫu nhiên
          </Button>
          <Button
            variant="outline"
            onClick={resetDraw}
            disabled={busy || !drawnCode}
          >
            Bắt đầu lại
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
