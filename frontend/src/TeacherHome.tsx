import { Section } from "./components/shared/Section";
import { History } from "lucide-react";
import { hasSchedule } from "./gradeStatus";
import { WeeklyCalendar } from "./WeeklyCalendar";
import { EmptyState } from "./components/shared/EmptyState";
import { HelpPanel } from "./HelpCenter";
import { pageTitle } from "./components/layout/PageChrome";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  ChevronRight,
  BookOpen,
  CalendarDays,
  ChartColumn,
  ClipboardCheck,
  FileUp,
  GraduationCap,
  Plus,
  Users,
  Lightbulb,
  Sparkles,
} from "lucide-react";
import { Button } from "./components/ui/button";

import { Card, CardContent } from "./components/ui/card";
import { api } from "./lib/api";
import type { Year } from "./PlanForm";
import { Notice } from "./Notice";

type Collection = {
  total: number;
  opened: number;
  drafts: number;
  recent: { id: number; title: string; classCode: string; status: string }[];
};
type Overview = {
  exams: Collection;
  practice: Collection;
  reviews: { total: number; pending: number };
  classes: Record<string, { opened: number; done: number }>;
};
type Props = {
  user: string;
  classes: string[];
  config: Year;
  year: number;
  week: number;
  grades: number[];
  ready?: number;
  exported: number;
  go: (id: string, shortcut?: string, code?: string) => void;
};
const states: Record<string, string> = {
  draft: "Bản nháp",
  published: "Đang mở",
  closed: "Đã đóng",
  expired: "Hết hạn",
};
const panel = "min-w-0 px-(--card-spacing)";
function CardLinks({
  actions,
  go,
  cover = false,
}: {
  actions: readonly (readonly [string, string])[];
  go: Props["go"];
  cover?: boolean;
}) {
  return (
    <div
      data-slot="home-links"
      className="mt-auto flex flex-wrap items-center gap-x-5 border-t pt-1"
    >
      {actions.map(([label, destination]) => (
        <Button
          key={destination}
          type="button"
          className={
            "min-h-11 justify-start px-0 whitespace-normal text-left " +
            (cover ? "after:absolute after:inset-0" : "")
          }
          variant="link"
          onClick={() => go(destination)}
        >
          {label}
          <ArrowRight aria-hidden />
        </Button>
      ))}
    </div>
  );
}
const rowClass =
  "h-auto min-h-11 w-full min-w-0 justify-between gap-2 whitespace-normal text-left py-2 wrap-anywhere";

export function TeacherHome({
  user,
  classes,
  config,
  year,
  week,
  grades,
  ready,
  exported,
  go,
}: Props) {
  const base = "years/" + year + "/";
  const path = base + "dashboard/";
  const overview = useQuery({
    queryKey: [path],
    queryFn: () => api<Overview>(path),
  });
  const profile = useQuery({
    queryKey: ["session/"],
    queryFn: () => api<{ displayName: string }>("session/"),
  });
  const events = base + "activity/?all=1&limit=3";
  const activity = useQuery({
    queryKey: [events],
    queryFn: () =>
      api<{
        events: { label: string; occurredAt: string; classCode: string }[];
      }>(events),
    enabled: classes.length > 0,
  });
  const data = overview.data;
  const date = new Intl.DateTimeFormat("vi-VN", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date());
  const preparation = [
    {
      label: "Thiết lập năm học",
      done: !!config.firstMonday,
      page: "settings",
    },
    { label: "Tạo lớp học", done: classes.length > 0, page: "classes" },
    {
      label: "Xếp thời khóa biểu",
      done: !!config.schedule?.length || !!config.supplementWeeks,
      page: "timetable",
    },
    {
      label: "Tải PPCT và giáo án",
      done:
        grades.length > 0 &&
        grades.every(
          (g) =>
            (!Object.entries(config.targets ?? {}).some(
              ([c, n]) => Number(c[0]) === g && n,
            ) &&
              Object.values(config.supplementWeeks ?? {}).some((gs) =>
                gs.includes(g),
              )) ||
            (!!config.filesByGrade?.[g]?.ppct &&
              Object.keys(config.filesByGrade[g]).some(
                (key) => key === "starter" || /^(unit|review|fun)-/.test(key),
              )),
        ),
      page: "files",
    },
  ];
  const completed = preparation.filter((p) => p.done).length;
  const students = Object.values(config.studentCounts ?? {}).reduce(
    (a, b) => a + b,
    0,
  );
  const missing =
    data &&
    Object.entries(data.classes).reduce(
      (total, [code, info]) =>
        total +
        Math.max(
          0,
          (config.studentCounts?.[code] ?? 0) * info.opened - info.done,
        ),
      0,
    );
  const metrics = [
    [
      "Lớp học phụ trách",
      classes.length,
      students +
        " học sinh · " +
        (config.homeroomClass ? 1 : 0) +
        " lớp chủ nhiệm",
      "Quản lý lớp",
      "classes",
      Users,
    ],
    [
      "Đề kiểm tra & thi",
      data?.exams.total,
      data &&
        data.exams.opened + " đang mở · " + data.exams.drafts + " bản nháp",
      "Xem danh sách",
      "assessments",
      ClipboardCheck,
    ],
    [
      "Bộ đề ôn tập",
      data?.practice.total,
      data &&
        data.practice.opened +
          " đang mở · " +
          data.practice.drafts +
          " bản nháp",
      "Kho ôn tập",
      "practice",
      BookOpen,
    ],
    [
      "Lượt nộp & chấm bài",
      data?.reviews.total,
      data && data.reviews.pending + " bài chờ chấm",
      "Xem bảng điểm",
      "results",
      ChartColumn,
    ],
  ] as const;
  const tasks = [
    [
      "Tải đề Word hoặc PDF",
      "Kiểm tra câu hỏi và đáp án trước khi giao.",
      FileUp,
      "assessments",
      "import",
    ],
    [
      "Tạo bộ ôn tập mới",
      "Cho học sinh luyện nhiều lần và xem giải thích.",
      BookOpen,
      "practice",
      "import",
    ],
    [
      config.homeroomClass ? "Quản lý lớp chủ nhiệm" : "Lịch năm học",
      config.homeroomClass
        ? "Điểm danh và theo dõi nề nếp."
        : "Kiểm tra ngày bắt đầu, học kỳ và lịch nghỉ.",
      GraduationCap,
      config.homeroomClass ? "homeroom" : "settings",
    ],
    [
      "Tiếp tục báo giảng",
      classes.length
        ? "Kiểm tra tài liệu, thời khóa biểu và xuất Word."
        : "Tạo lớp trước khi chuẩn bị báo giảng.",
      CalendarDays,
      !classes.length
        ? config.year
          ? "classes"
          : "settings"
        : hasSchedule(config, week)
          ? "week"
          : "files",
    ],
    [
      "Xuất bảng điểm Excel",
      "Lọc kết quả theo lớp, đề thi hoặc học sinh.",
      ChartColumn,
      "results",
    ],
  ] as const;
  return (
    <section
      className="grid min-w-0 gap-6 text-foreground"
      aria-label="Trang chủ"
    >
      <Card className="home-welcome min-w-0 bg-primary text-primary-foreground ring-0">
        <CardContent className="grid gap-3 sm:px-6 sm:py-2">
          <div className="flex items-center gap-2 text-sm font-medium">
            <CalendarDays aria-hidden className="size-4" />
            {date}
          </div>
          <h1 aria-label="Trang chủ" className={pageTitle}>
            Xin chào, Thầy/Cô {profile.data?.displayName || config.name || user}{" "}
            👋
          </h1>
          <p className="max-w-2xl text-base">
            {classes.length
              ? "Soạn đề, giao bài và theo dõi kết quả học sinh."
              : "Thầy cô có thể soạn đề trước khi tạo lớp."}
          </p>
          <div
            data-slot="home-actions"
            className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-4"
          >
            {(
              [
                ["Hỏi trợ lý", Sparkles, "assistant"],
                ["Tải đề thi lên", FileUp, "assessments", "import"],
                ["Tải đề ôn tập", BookOpen, "practice", "import"],
                [
                  config.year ? "Tạo lớp" : "Bắt đầu thiết lập",
                  Plus,
                  config.year ? "classes" : "settings",
                ],
              ] as const
            ).map(([label, Icon, dest, shortcut]) => (
              <Button
                key={dest}
                size="lg"
                variant={dest === "assistant" ? "default" : "outline"}
                className={
                  dest === "assistant"
                    ? "border-primary-foreground/60 hover:bg-primary hover:brightness-95 focus-visible:ring-primary-foreground"
                    : "home-shortcut border-transparent bg-card text-card-foreground hover:bg-muted dark:bg-card dark:hover:bg-muted focus-visible:outline-card"
                }
                onClick={() => go(dest, shortcut)}
              >
                <Icon aria-hidden />
                {label}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>
      {completed < 4 && (
        <Section
          icon={CalendarDays}
          title="Hoàn tất thiết lập"
          summary={completed + "/4"}
        >
          <div className="grid divide-y">
            {preparation.map((item, i) => (
              <div key={item.page} className="flex items-center gap-2 py-2">
                <span className="grow">
                  {item.done ? "✓ " : String(i + 1) + ". "}
                  {item.label}
                </span>
                {item.done ? (
                  <span className="text-sm text-muted-foreground">Đã xong</span>
                ) : (
                  <Button
                    size="lg"
                    variant="outline"
                    onClick={() =>
                      go(
                        i === 2 && !classes.length
                          ? config.year
                            ? "classes"
                            : "settings"
                          : item.page,
                      )
                    }
                    aria-label={"Thực hiện · " + item.label}
                  >
                    Thực hiện
                  </Button>
                )}
              </div>
            ))}
          </div>
        </Section>
      )}
      {overview.isError ? (
        <Notice tone="error" title="Không tải được thống kê">
          <Button onClick={() => overview.refetch()}>Thử lại</Button>
        </Notice>
      ) : !data ? (
        <p role="status">Đang tải thống kê…</p>
      ) : (
        data.exams.total === 0 && (
          <Card>
            <CardContent>
              <h2 className="text-xl font-bold">Tạo bài kiểm tra đầu tiên</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Đã có đề Word? Tải lên và kiểm tra đáp án. Bạn chỉ cần lớp có
                học sinh khi giao bài.
              </p>
              <ol className="my-4 grid gap-3 md:grid-cols-3">
                {[
                  [
                    "Tải đề lên",
                    "Chọn file Word hoặc PDF có văn bản. Chưa có đề? Tải mẫu bên dưới.",
                  ],
                  [
                    "Kiểm tra đề và đáp án",
                    "Sửa câu hỏi, kiểm tra điểm và đáp án rồi lưu bản nháp.",
                  ],
                  [
                    "Giao bài cho học sinh",
                    "Chọn lớp, mở đề và gửi liên kết riêng cho từng học sinh.",
                  ],
                ].map(([title, detail], i) => (
                  <li key={title}>
                    <Card size="sm" className="h-full bg-muted/50">
                      <CardContent>
                        <strong>
                          {i + 1}. {title}
                        </strong>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {detail}
                        </p>
                      </CardContent>
                    </Card>
                  </li>
                ))}
              </ol>
              <div className="flex flex-wrap gap-3">
                <Button size="lg" onClick={() => go("assessments", "import")}>
                  Tạo bài kiểm tra
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  onClick={() =>
                    location.assign("/api/" + base + "assessments/template/")
                  }
                >
                  Tải mẫu Word có đáp án
                </Button>
              </div>
            </CardContent>
          </Card>
        )
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map(([name, value, caption, cta, id, Icon]) => (
          <Card key={id} className={panel + " relative gap-1"}>
            <h2 className="flex items-center justify-between gap-1 text-sm font-medium text-muted-foreground">
              {name}
              <Icon aria-hidden className="size-5 shrink-0 text-primary" />
            </h2>
            <strong className="text-3xl tabular-nums">{value ?? "—"}</strong>
            <p className="grow text-xs text-muted-foreground">{caption}</p>
            <CardLinks go={go} actions={[[cta, id]]} cover />{" "}
          </Card>
        ))}
      </div>
      <WeeklyCalendar
        key={base}
        base={base}
        classes={classes}
        configured={!!config.year}
      />
      <Section title="Tác vụ giảng dạy thường dùng" icon={Sparkles}>
        <div
          role="group"
          aria-label="Tác vụ giảng dạy thường dùng"
          className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"
        >
          {tasks.map(([title, detail, Icon, id, action]) => (
            <Button
              key={title}
              aria-label={title}
              variant="outline"
              onClick={() => go(id, action)}
              className="h-auto w-full items-start justify-start gap-3 p-4 text-left whitespace-normal"
            >
              <Icon className="size-5 text-primary" aria-hidden />
              <span className="grid min-w-0 gap-1">
                <strong className="leading-5">{title}</strong>
                <span className="text-xs font-normal text-muted-foreground">
                  {detail}
                </span>
              </span>
            </Button>
          ))}
        </div>
      </Section>
      <div className="grid items-start gap-5 lg:grid-cols-[1.45fr_1fr]">
        <div className="grid min-w-0 gap-5">
          {(
            [
              ["Đề kiểm tra gần đây", "assessments", data?.exams],
              ["Kho ôn tập tự luyện", "practice", data?.practice],
            ] as const
          ).map(([title, id, collection]) => (
            <Section
              key={id}
              title={title}
              icon={id === "practice" ? BookOpen : ClipboardCheck}
            >
              {collection && !collection.total && (
                <EmptyState
                  compact
                  kind={id === "practice" ? "practice" : "exams"}
                  title={
                    id === "practice"
                      ? "Chưa có đề ôn tập."
                      : "Chưa có bài kiểm tra."
                  }
                >
                  <Button onClick={() => go(id, "import")}>Tải đề ngay</Button>
                </EmptyState>
              )}
              {collection?.recent.map((item) => (
                <Button
                  variant="outline"
                  key={item.classCode + ":" + item.id}
                  className={rowClass}
                  onClick={() =>
                    go(
                      id,
                      id === "practice"
                        ? "item-" +
                            (item.status === "draft" ? "draft/" : "") +
                            item.id
                        : "exam-" + item.id,
                      item.classCode,
                    )
                  }
                >
                  <span className="flex min-w-0 flex-1 flex-wrap justify-between gap-1">
                    <span className="wrap-anywhere">{item.title}</span>
                    <span className="text-xs text-muted-foreground">
                      {item.classCode && "Lớp " + item.classCode + " · "}
                      {states[item.status]}
                    </span>
                  </span>
                  <ChevronRight aria-hidden className="text-muted-foreground" />
                </Button>
              ))}
              {collection && collection.total > 0 && (
                <CardLinks
                  go={go}
                  actions={[
                    [
                      id === "practice"
                        ? "Xem tất cả đề ôn tập"
                        : "Xem tất cả đề thi",
                      id,
                    ],
                  ]}
                />
              )}
            </Section>
          ))}
          {classes.length > 0 && (
            <Section title="Hoạt động gần đây" icon={History}>
              {data && (
                <p>
                  {data.exams.opened} bài kiểm tra đang mở · {missing} lượt chưa
                  nộp
                </p>
              )}
              {activity.isPending && <p role="status">Đang tải hoạt động…</p>}
              {activity.data?.events.length === 0 && (
                <EmptyState
                  compact
                  kind="activity"
                  title="Chưa có hoạt động trong năm học này."
                />
              )}
              {activity.isError ? (
                <Button variant="outline" onClick={() => activity.refetch()}>
                  Thử tải lại hoạt động
                </Button>
              ) : (
                activity.data?.events.map((e, i) => (
                  <p className="text-sm wrap-anywhere" key={i}>
                    {new Date(e.occurredAt).toLocaleString("vi-VN", {
                      timeZone: "Asia/Ho_Chi_Minh",
                    })}{" "}
                    · Lớp {e.classCode} · {e.label}
                  </p>
                ))
              )}
            </Section>
          )}
        </div>
        <div className="grid min-w-0 gap-5">
          <Section title="Lớp học của tôi" icon={Users}>
            {!classes.length && (
              <EmptyState
                compact
                kind="classes"
                title="Chưa có lớp."
                description="Thêm lớp khi bạn muốn giao bài."
                help={<HelpPanel inline topic="classes" />}
              />
            )}
            {classes.map((c) => (
              <Button
                key={c}
                className={rowClass}
                variant="outline"
                onClick={() => go("students", "", c)}
              >
                <span>
                  Lớp {c}
                  {config.homeroomClass === c ? " · Chủ nhiệm" : ""}
                </span>
                <span className="ml-auto text-xs text-muted-foreground">
                  {config.studentCounts?.[c] ?? 0} học sinh
                </span>
                <ChevronRight aria-hidden className="text-muted-foreground" />
              </Button>
            ))}
            <CardLinks
              go={go}
              actions={[
                ["Xem tất cả lớp", "classes"],
                ["Quản lý năm học", "years"],
              ]}
            />{" "}
          </Section>
          {classes.length > 0 && (
            <Section
              title="Báo giảng"
              summary={"Tuần " + week}
              icon={CalendarDays}
            >
              <p>
                {ready === undefined
                  ? "Đang kiểm tra tài liệu…"
                  : ready + "/" + grades.length + " khối đủ tài liệu"}
                {exported > 0 && " · Đã xuất Word cho " + exported + " khối"}
              </p>
              <CardLinks
                go={go}
                actions={[
                  ["Kiểm tra tài liệu", "files"],
                  ["Thiết lập thời khóa biểu", "timetable"],
                ]}
              />{" "}
            </Section>
          )}
          <Section title="Góc hỗ trợ giảng dạy" icon={Lightbulb}>
            <p>
              Đánh số câu hỏi và ghi rõ đáp án trong file Word. Với PDF, hãy
              chọn file có thể bôi đen văn bản.
            </p>
            <p>Gửi riêng liên kết làm bài cho từng em để giữ kín kết quả.</p>
          </Section>
        </div>
      </div>
    </section>
  );
}
