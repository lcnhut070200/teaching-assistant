import { pageTitle } from "./components/layout/PageChrome";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChartColumn,
  ClipboardCheck,
  FileUp,
  GraduationCap,
  Plus,
  ScanLine,
  Users,
  Lightbulb,
  Sparkles,
} from "lucide-react";
import { Button } from "./components/ui/button";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyContent,
} from "./components/ui/empty";
import { Badge } from "./components/ui/badge";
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
const link = "justify-start px-0";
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
      "bg-accent text-accent-foreground",
    ],
    [
      "Đề kiểm tra & thi",
      data?.exams.total,
      data &&
        data.exams.opened + " đang mở · " + data.exams.drafts + " bản nháp",
      "Xem danh sách",
      "assessments",
      ClipboardCheck,
      "bg-primary/10 text-primary",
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
      "bg-[var(--classroom,var(--color-accent))] text-[color:var(--classroom-ink,var(--color-accent-foreground))]",
    ],
    [
      "Lượt nộp & chấm bài",
      data?.reviews.total,
      data && data.reviews.pending + " bài chờ chấm",
      "Xem bảng điểm",
      "results",
      ChartColumn,
      "bg-secondary text-secondary-foreground",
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
      "Chấm bài giấy",
      "In phiếu, nhập điểm hoặc tải tệp CSV.",
      ScanLine,
      "paper",
    ],
    [
      config.homeroomClass ? "Quản lý lớp chủ nhiệm" : "Thiết lập năm học",
      config.homeroomClass
        ? "Điểm danh và theo dõi nề nếp."
        : "Chọn ngày học đầu tiên và thêm lớp.",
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
        ? "settings"
        : Object.values(config.targets ?? {}).some(Boolean)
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
      <Card className="min-w-0 bg-accent text-accent-foreground">
        <CardContent className="grid gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Badge variant="outline">
              <CalendarDays aria-hidden />
              {date}
            </Badge>
          </div>
          <h1 aria-label="Trang chủ" className={pageTitle}>
            Xin chào, Thầy/Cô {profile.data?.displayName || config.name || user}{" "}
            👋
          </h1>
          <p className="max-w-2xl text-base">
            Soạn đề thi, giao bài ôn tập và theo dõi kết quả học sinh. Thầy cô
            có thể chuẩn bị đề ngay cả khi chưa tạo lớp.
          </p>
          <div className="mt-2 grid gap-3 sm:flex sm:flex-wrap">
            <Button size="lg" variant="outline" onClick={() => go("assistant")}>
              <Sparkles aria-hidden />
              Hỏi trợ lý
            </Button>
            <Button size="lg" onClick={() => go("assessments", "import")}>
              <FileUp aria-hidden />
              Tải đề thi lên <Badge variant="secondary">Word / PDF</Badge>
            </Button>
            <Button
              variant="outline"
              size="lg"
              onClick={() => go("practice", "import")}
            >
              <BookOpen aria-hidden />
              Tải đề ôn tập
            </Button>
            <Button variant="outline" size="lg" onClick={() => go("paper")}>
              <ScanLine aria-hidden />
              Chấm bài giấy
            </Button>
            <Button variant="outline" size="lg" onClick={() => go("settings")}>
              <Plus aria-hidden />
              Tạo lớp
            </Button>
          </div>
        </CardContent>
      </Card>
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
        {metrics.map(([name, value, caption, cta, id, Icon, color]) => (
          <Card key={id} className={panel + " relative gap-1"}>
            <h2 className="flex items-center justify-between gap-1 text-sm font-medium text-muted-foreground">
              {name}
              <span className={"rounded-xl p-2.5 " + color}>
                <Icon aria-hidden className="size-4" />
              </span>
            </h2>
            <strong className="text-3xl tabular-nums">{value ?? "—"}</strong>
            <p className="grow text-xs text-muted-foreground">{caption}</p>
            <div className="mt-3 border-t pt-2">
              <Button
                className={link + " after:absolute after:inset-0"}
                variant="link"
                onClick={() => go(id)}
              >
                {cta}
                <ArrowRight aria-hidden />
              </Button>
            </div>
          </Card>
        ))}
      </div>
      <Card className={panel}>
        <h2
          id="teaching-tasks"
          className="flex items-center gap-2 text-lg font-bold"
        >
          <Sparkles className="size-5 text-primary" aria-hidden />
          Tác vụ giảng dạy thường dùng
        </h2>
        <div
          role="group"
          aria-labelledby="teaching-tasks"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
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
      </Card>
      <div className="grid items-start gap-5 lg:grid-cols-[1.45fr_1fr]">
        <div className="grid min-w-0 gap-5">
          {(
            [
              ["Đề kiểm tra gần đây", "assessments", data?.exams],
              ["Kho ôn tập tự luyện", "practice", data?.practice],
            ] as const
          ).map(([title, id, collection]) => (
            <Card className={panel} key={id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold">{title}</h2>
                <Button variant="link" className={link} onClick={() => go(id)}>
                  Xem tất cả <ArrowRight aria-hidden />
                </Button>
              </div>
              {collection && !collection.total && (
                <Empty className="border">
                  <EmptyHeader>
                    <EmptyTitle>
                      Chưa có {id === "practice" ? "đề ôn tập" : "bài kiểm tra"}
                      .
                    </EmptyTitle>
                  </EmptyHeader>
                  <EmptyContent>
                    <Button onClick={() => go(id, "import")}>
                      Tải đề ngay
                    </Button>
                  </EmptyContent>
                </Empty>
              )}
              {collection?.recent.map((item) => (
                <Button
                  variant="outline"
                  key={item.classCode + ":" + item.id}
                  className="h-auto min-w-0 py-2 flex-wrap justify-between text-left whitespace-normal"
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
                  <span className="wrap-anywhere">{item.title}</span>
                  <span className="text-xs text-muted-foreground">
                    {item.classCode && "Lớp " + item.classCode + " · "}
                    {states[item.status]}
                  </span>
                </Button>
              ))}
            </Card>
          ))}
          {classes.length > 0 && (
            <Card className={panel}>
              <h2 className="font-bold">Hoạt động gần đây</h2>
              {data && (
                <p>
                  {data.exams.opened} bài kiểm tra đang mở · {missing} lượt chưa
                  nộp
                </p>
              )}
              {activity.isPending && <p role="status">Đang tải hoạt động…</p>}
              {activity.data?.events.length === 0 && (
                <p>Chưa có hoạt động trong năm học này.</p>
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
              <Button variant="outline" onClick={() => go("assessments")}>
                Xem tất cả đề thi
              </Button>
            </Card>
          )}
        </div>
        <div className="grid min-w-0 gap-5">
          <Card className={panel}>
            <h2 className="text-base font-bold">Lớp học của tôi</h2>
            {!classes.length && (
              <p>Chưa có lớp. Thêm lớp khi bạn muốn giao bài.</p>
            )}
            {classes.map((c) => (
              <Button
                key={c}
                className="h-auto py-2 flex-wrap justify-between whitespace-normal wrap-anywhere"
                variant="outline"
                onClick={() => go("students", "", c)}
              >
                Lớp {c}
                {config.homeroomClass === c ? " · Chủ nhiệm" : ""}
                <span>{config.studentCounts?.[c] ?? 0} học sinh →</span>
              </Button>
            ))}
            <Button
              variant="link"
              className={link}
              onClick={() => go("settings")}
            >
              Năm học và lớp <ArrowRight aria-hidden />
            </Button>
          </Card>
          {classes.length > 0 && (
            <Card className={panel}>
              <h2 className="font-bold">Báo giảng · Tuần {week}</h2>
              <p>
                {ready === undefined
                  ? "Đang kiểm tra tài liệu…"
                  : ready + "/" + grades.length + " khối đủ tài liệu"}
                {exported > 0 && " · Đã xuất Word cho " + exported + " khối"}
              </p>
              <Button variant="outline" onClick={() => go("files")}>
                Kiểm tra tài liệu
              </Button>
              <Button variant="outline" onClick={() => go("timetable")}>
                Thiết lập thời khóa biểu
              </Button>
            </Card>
          )}
          <Card className={panel}>
            <h2 className="flex items-center gap-2 font-bold">
              <Lightbulb aria-hidden className="size-5 text-primary" />
              Góc hỗ trợ giảng dạy
            </h2>
            <p>
              Đánh số câu hỏi và ghi rõ đáp án trong file Word. Với PDF, hãy
              chọn file có thể bôi đen văn bản.
            </p>
            <p>Gửi riêng liên kết làm bài cho từng em để giữ kín kết quả.</p>
          </Card>
        </div>
      </div>
    </section>
  );
}
