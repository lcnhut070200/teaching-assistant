import {
  pageTabs,
  PageBreadcrumb,
  pageTitle,
} from "./components/layout/PageChrome";
import { useState } from "react";
import {
  Activity,
  ChartColumn,
  FileText,
  ArrowLeft,
  RefreshCw,
  Trophy,
  Layers,
  Medal,
  Award,
} from "lucide-react";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "./components/ui/dialog";
import { Badge } from "./components/ui/badge";
import { Button } from "./components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./components/ui/tabs";
import { AssessmentReport } from "./AssessmentReport";
import { ExamDownloads } from "./ExamDownloads";
import type { Assessment } from "./Assessments";
import { useQuery } from "@tanstack/react-query";
import { api } from "./lib/api";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./components/ui/table";
import { cn } from "./lib/utils";
import { TeacherReminders } from "./TeacherReminders";

type Props = {
  item: Assessment;
  base: string;
  classCode: string;
  back: () => void;
  detail: () => void;
  refresh: () => Promise<boolean>;
  renderList: (filter: "live" | "scores") => React.ReactNode;
  students: readonly { code: string; name?: string }[];
};

/** Exam monitoring page. Deliberately keeps management separate from the question preview. */
export function ExamManagement({
  item,
  base,
  classCode,
  back,
  detail,
  refresh,
  renderList,
  students,
}: Props) {
  const [refreshing, setRefreshing] = useState(false);
  const attempts = Array.isArray(item.attempts) ? item.attempts : [];
  const live =
    item.status === "published"
      ? attempts.filter((a) => a.status === "in_progress").length
      : 0;
  const [message, setMessage] = useState("");
  const status = {
    published: "Đang mở",
    scheduled: "Sắp diễn ra",
    closed: "Đã đóng",
    expired: "Hết hạn",
    draft: "Bản nháp",
  }[item.status];

  const [selected, setSelected] = useState<number>();
  const rows = attempts
    .filter((a) => a.status !== "in_progress")
    .sort(
      (a, b) =>
        (b.status === "submitted" ? (b.score ?? 0) : -1) -
          (a.status === "submitted" ? (a.score ?? 0) : -1) ||
        (a.duration ?? Infinity) - (b.duration ?? Infinity) ||
        a.id - b.id,
    );
  const scores = rows.length;
  const graded = rows.filter(
    (a) => a.status === "submitted" && a.score != null,
  );
  const max = item.questions.reduce((sum, q) => sum + q.points, 0);
  const mean =
    graded.reduce((sum, a) => sum + (a.score ?? 0), 0) / (graded.length || 1);
  const names = new Map(students.map((s) => [s.code, s.name]));
  const podium = graded
    .filter((a, i) => graded.findIndex((b) => b.code === a.code) === i)
    .slice(0, 3);
  const stats = [
    [
      "Tổng số bài nộp",
      scores + " bài",
      scores === graded.length
        ? "Đã hoàn thành"
        : scores - graded.length + " bài chờ chấm",
      Layers,
      "border-primary/25 bg-primary/5 text-primary",
    ],
    [
      "Điểm trung bình",
      graded.length ? mean.toFixed(1) + " / " + max : "—",
      graded.length
        ? "Trung bình " + Math.round((mean * 100) / (max || 1)) + "% số điểm"
        : "Chờ chấm",
      Award,
      "border-info-border bg-info-surface text-info",
    ],
    [
      "Điểm cao nhất",
      graded.length ? graded[0].score + " / " + max : "—",
      "Bài đã chấm",
      Trophy,
      "border-success-border bg-success-surface text-success",
    ],
    [
      "Điểm thấp nhất",
      graded.length ? graded.at(-1)?.score + " / " + max : "—",
      "Bài đã chấm",
      Activity,
      "border-warning-border bg-warning-surface text-warning",
    ],
  ] as const;
  const current = rows.find((a) => a.id === selected);
  async function reload() {
    setRefreshing(true);
    setMessage("");
    try {
      setMessage(
        (await refresh())
          ? "Đã cập nhật danh sách và bảng điểm."
          : "Không thể cập nhật. Hãy thử lại.",
      );
    } catch {
      setMessage("Không thể cập nhật. Hãy thử lại.");
    } finally {
      setRefreshing(false);
    }
  }
  return (
    <section className="grid min-w-0 gap-5" aria-label="Quản lý thi">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageBreadcrumb
          items={[
            "Trang chủ",
            { label: "Danh sách đề", onClick: back },
            { label: item.title, onClick: detail },
            "Quản lý thi",
          ]}
        />
        <Button variant="ghost" onClick={detail}>
          <ArrowLeft aria-hidden /> Quay lại chi tiết đề
        </Button>
      </div>
      <Card className="overflow-hidden border-primary/30 bg-primary text-primary-foreground shadow-md md:py-6">
        <CardHeader className="gap-5 md:px-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
          <div className="grid min-w-0 gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge>
                <Trophy aria-hidden /> Quản lý thi
              </Badge>
              <Badge
                variant="outline"
                className="border-current/30 text-inherit"
              >
                {classCode || item.targetClass
                  ? "Lớp " + (classCode || item.targetClass)
                  : "Chưa giao"}
              </Badge>
              <Badge variant="secondary">{status}</Badge>
              {classCode && item.status !== "draft" && (
                <Badge
                  variant="outline"
                  className="border-current/30 text-inherit"
                >
                  <Activity aria-hidden /> Tự động cập nhật
                </Badge>
              )}
            </div>
            <h1 className={pageTitle}>{item.title}</h1>
            <p className="text-primary-foreground/95">
              Theo dõi học sinh đang làm bài và xem kết quả các bài đã nộp.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {item.status !== "draft" && (
              <ExamDownloads
                base={base}
                classCode={classCode}
                id={item.id}
                mode="scores"
              />
            )}
            <Dialog>
              <DialogTrigger render={<Button variant="secondary" />}>
                <FileText aria-hidden /> Xem đề gốc
              </DialogTrigger>
              <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-3xl wrap-anywhere">
                <DialogHeader>
                  <DialogTitle>{item.title}</DialogTitle>
                  <DialogDescription>
                    {item.questions.length} câu hỏi ·{" "}
                    {item.durationMinutes
                      ? item.durationMinutes + " phút"
                      : "Không giới hạn thời gian"}
                  </DialogDescription>
                </DialogHeader>
                {item.instructions && (
                  <p className="whitespace-pre-wrap">{item.instructions}</p>
                )}
                {item.questions.map((q, index) => (
                  <div key={index} className="grid gap-2 border-t pt-4 text-sm">
                    <strong className="whitespace-pre-wrap">
                      Câu {index + 1}. {q.prompt}
                    </strong>
                    {q.options.map((o, i) => (
                      <p className="whitespace-pre-wrap" key={i}>
                        {String.fromCharCode(65 + i)}. {o.text}
                      </p>
                    ))}
                  </div>
                ))}
                <ExamDownloads
                  base={base}
                  classCode={classCode}
                  id={item.id}
                  mode="original"
                />
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <span role="status">
          {message ||
            (item.status === "draft"
              ? "Đề chưa mở cho học sinh."
              : "Danh sách và bảng điểm tự cập nhật mỗi 5 giây.")}
        </span>
        <Button
          variant="outline"
          onClick={() => void reload()}
          disabled={refreshing}
        >
          <RefreshCw
            aria-hidden
            className={refreshing ? "animate-spin" : undefined}
          />{" "}
          Làm mới danh sách và bảng điểm
        </Button>
      </div>
      <TeacherReminders
        base={base}
        classCode={classCode}
        id={item.id}
        started={attempts.map((a) => a.code)}
        section="assessments"
        students={students}
        completed={Array.from(
          new Set(
            attempts
              .filter((a) => a.status !== "in_progress")
              .map((a) => a.code),
          ),
        )}
        disabled={item.status !== "published"}
      />
      <Tabs defaultValue="scores" className="w-full min-w-0 gap-5">
        <TabsList
          className={pageTabs + " grid-cols-2"}
          aria-label="Theo dõi bài thi"
        >
          <TabsTrigger
            value="live"
            className="data-active:bg-primary data-active:text-primary-foreground! dark:data-active:bg-primary!"
          >
            <Activity aria-hidden className="hidden sm:block" />
            Đang thi <Badge variant="secondary">{live}</Badge>
          </TabsTrigger>
          <TabsTrigger
            value="scores"
            className="data-active:bg-primary data-active:text-primary-foreground! dark:data-active:bg-primary!"
          >
            <ChartColumn aria-hidden className="hidden sm:block" />
            Bảng điểm <Badge variant="secondary">{scores}</Badge>
          </TabsTrigger>
        </TabsList>
        <TabsContent value="live">
          <Card>
            <CardHeader>
              <CardTitle>Học sinh đang thi ({live})</CardTitle>
            </CardHeader>
            <CardContent className="border-t pt-4 md:min-h-40">
              {live ? (
                renderList("live")
              ) : (
                <p className="py-12 text-center text-muted-foreground">
                  Không có học sinh đang thi.
                </p>
              )}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="scores" className="grid min-w-0 gap-5">
          {scores > 0 && (
            <div
              className="grid grid-cols-2 gap-3 lg:grid-cols-4"
              aria-label="Tổng quan kết quả"
            >
              {stats.map(([label, value, note, Icon, tone]) => (
                <Card key={label} className={cn("min-w-0 gap-2 border", tone)}>
                  <CardHeader className="flex items-center justify-between gap-1">
                    <CardTitle className="text-sm">{label}</CardTitle>
                    <Icon className="size-4 shrink-0" aria-hidden />
                  </CardHeader>
                  <CardContent className="grid gap-1">
                    <strong className="text-xl tabular-nums sm:text-2xl">
                      {value}
                    </strong>
                    <span className="text-xs">{note}</span>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
          {podium.length > 0 && (
            <section className="grid gap-3">
              <h2 className="flex items-center gap-2 text-lg font-bold">
                <Trophy aria-hidden className="size-5 text-warning" />
                Vinh danh Top 3 điểm cao nhất
              </h2>
              <div className="grid gap-3 sm:grid-cols-3">
                {podium.map((a, i) => (
                  <Card
                    key={a.id}
                    className={cn(
                      "min-w-0 border-2",
                      i === 0
                        ? "border-warning-border bg-warning-surface"
                        : i === 1
                          ? "border-primary/30 bg-primary/5"
                          : "border-success-border bg-success-surface",
                    )}
                  >
                    <CardContent className="grid justify-items-center gap-2 text-center">
                      <Badge variant="outline" className="bg-card">
                        <Medal aria-hidden />
                        {["Quán quân", "Á quân", "Hạng ba"][i]}
                      </Badge>
                      <span className="grid size-12 place-items-center rounded-xl bg-primary text-lg font-bold text-primary-foreground">
                        {i + 1}
                      </span>
                      <strong className="wrap-anywhere">
                        {names.get(a.code) ?? a.code}
                      </strong>
                      <span className="text-sm">Lớp {classCode}</span>
                      <div className="grid w-full gap-1 rounded-xl bg-card p-3">
                        <strong className="text-xl text-primary">
                          {a.score} / {max} đ
                        </strong>
                        <span className="text-sm">
                          {Math.round(((a.score ?? 0) * 100) / (max || 1))}% ·{" "}
                          {elapsed(a.duration)}
                        </span>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </section>
          )}
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>Bảng điểm thí sinh ({scores} bài nộp)</CardTitle>
              <p className="text-sm text-muted-foreground">
                Xếp theo điểm từ cao xuống thấp. Cùng điểm, ưu tiên thời gian
                ngắn hơn.
              </p>
            </CardHeader>
            <CardContent className="min-w-0 border-t pt-3">
              {scores ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      {[
                        "Hạng",
                        "Thí sinh",
                        "Điểm số",
                        "Thời lượng",
                        "Giám sát",
                        "Thao tác",
                      ].map((x) => (
                        <TableHead key={x}>{x}</TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((a, i) => (
                      <TableRow key={a.id}>
                        <TableCell>
                          {a.status === "submitted" ? "#" + (i + 1) : "—"}
                        </TableCell>
                        <TableCell>
                          <strong>{names.get(a.code) ?? a.code}</strong>
                          <p className="text-xs text-muted-foreground">
                            {a.code} · Lớp {classCode} · Lần {a.attemptNo}
                          </p>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary">
                            {a.status === "submitted"
                              ? a.score + " / " + a.maxScore
                              : "Chờ chấm"}
                          </Badge>
                        </TableCell>
                        <TableCell>{elapsed(a.duration)}</TableCell>
                        <TableCell>
                          {a.violations
                            ? a.violations + " lần vi phạm"
                            : item.blockTabSwitch || item.requireFullscreen
                              ? "Không có vi phạm"
                              : "Không bật"}
                        </TableCell>
                        <TableCell>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setSelected(a.id)}
                          >
                            Chi tiết
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <p className="py-12 text-center text-muted-foreground">
                  Chưa có học sinh nào nộp bài thi này.
                </p>
              )}
            </CardContent>
          </Card>
          {item.status === "published" && graded.length > 0 && (
            <Card>
              <CardContent>
                <details>
                  <summary className="cursor-pointer font-semibold">
                    Quản lý lượt làm lại
                  </summary>
                  <p className="my-3 text-sm text-muted-foreground">
                    Chỉ cấp lượt mới sau khi đã chấm xong lần làm gần nhất của
                    học sinh.
                  </p>
                  {renderList("scores")}
                </details>
              </CardContent>
            </Card>
          )}
          {scores > 0 &&
            item.questions.some((q) => q.kind === "short_text") && (
              <GradingPanel base={base} item={item} classCode={classCode} />
            )}
          {current && (
            <Submission
              key={current.id}
              base={base}
              item={item}
              row={current}
              name={names.get(current.code) ?? current.code}
              close={() => setSelected(undefined)}
            />
          )}
        </TabsContent>
      </Tabs>
    </section>
  );
}

function GradingPanel({
  base,
  item,
  classCode,
}: {
  base: string;
  item: Assessment;
  classCode: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <CardContent>
        <details onToggle={(event) => setOpen(event.currentTarget.open)}>
          <summary className="cursor-pointer font-semibold">
            Chấm tự luận và nhận xét
          </summary>
          {open && (
            <AssessmentReport
              base={base}
              assessmentId={item.id}
              listPath={
                base + "assessments/?class=" + encodeURIComponent(classCode)
              }
            />
          )}
        </details>
      </CardContent>
    </Card>
  );
}
function elapsed(seconds?: number | null) {
  return seconds == null
    ? "—"
    : Math.floor(seconds / 60) +
        "p " +
        String(seconds % 60).padStart(2, "0") +
        "s";
}
type Answer = {
  question: number;
  response: string;
  selected: number[];
  awarded: number;
  review: string;
  comment: string;
};
function Submission({
  base,
  item,
  row,
  name,
  close,
}: {
  base: string;
  item: Assessment;
  row: NonNullable<Assessment["attempts"]>[number];
  name: string;
  close: () => void;
}) {
  const path = base + "assessments/" + item.id + "/report/?attempt=" + row.id;
  const query = useQuery({
    queryKey: [path, row.status, row.score],
    queryFn: () => api<{ answers: Answer[] }>(path),
    staleTime: 0,
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl wrap-anywhere">
        <Button variant="link" className="w-fit px-0" onClick={close}>
          <ArrowLeft aria-hidden />
          Quay lại bảng điểm
        </Button>
        <DialogHeader className="grid min-w-0 items-center gap-3 text-left sm:grid-cols-[minmax(0,1fr)_auto]">
          <div className="grid gap-1">
            <p className="text-sm text-primary">{item.title}</p>
            <DialogTitle>Thí sinh: {name}</DialogTitle>
            <DialogDescription>
              {row.code} · Lần {row.attemptNo} · {elapsed(row.duration)}
            </DialogDescription>
            {!!row.violations && (
              <Badge variant="destructive">{row.violations} lần vi phạm</Badge>
            )}
          </div>
          <div className="grid gap-1 rounded-xl bg-primary/10 p-3 text-center">
            <span className="text-xs font-semibold text-primary">
              Tổng điểm bài thi
            </span>
            <strong className="text-xl">
              {row.status === "submitted"
                ? row.score + " / " + row.maxScore + " điểm"
                : "Chờ chấm"}
            </strong>
          </div>
        </DialogHeader>
        {query.isPending && <p role="status">Đang tải bài nộp…</p>}
        {query.error && (
          <div role="alert">
            {query.error.message}
            <Button variant="outline" onClick={() => void query.refetch()}>
              Thử lại
            </Button>
          </div>
        )}
        {query.data && (
          <>
            <h2 className="border-t pt-4 font-semibold">
              Chi tiết từng câu và đáp án học sinh
            </h2>
            {item.questions.map((q, i) => {
              const answer = query.data.answers.find(
                (a) => a.question === q.id,
              );
              const written = q.kind === "short_text";
              const pending = answer?.review === "needs_review";
              const answered = Boolean(
                answer?.selected.length || answer?.response?.trim(),
              );
              const status = pending
                ? "Chờ chấm"
                : written
                  ? "Đã chấm"
                  : !answered
                    ? "Chưa trả lời"
                    : answer?.awarded === q.points
                      ? "Khớp đáp án"
                      : "Chưa khớp đáp án";
              return (
                <Card key={q.id} className="min-w-0 gap-3">
                  <CardHeader>
                    <CardTitle>
                      Câu {i + 1} ·{" "}
                      {pending
                        ? "Chưa có điểm"
                        : (answer?.awarded ?? 0) +
                          " / " +
                          q.points +
                          " điểm"}{" "}
                      · {status}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="grid gap-2 wrap-anywhere">
                    <p className="whitespace-pre-wrap">{q.prompt}</p>
                    {q.options.map((o, n) => {
                      const selected =
                        o.id != null && answer?.selected.includes(o.id);
                      return (
                        <div
                          key={n}
                          className={cn(
                            "flex flex-wrap items-center gap-2 rounded-md px-2 py-1",
                            o.correct
                              ? "bg-success-surface text-success"
                              : selected
                                ? "bg-destructive/10 text-destructive"
                                : "",
                          )}
                        >
                          <span className="min-w-0 whitespace-pre-wrap">
                            {String.fromCharCode(65 + n)}. {o.text}
                          </span>
                          {selected && (
                            <Badge
                              variant={o.correct ? "secondary" : "destructive"}
                            >
                              HS chọn
                            </Badge>
                          )}
                          {o.correct && (
                            <Badge variant="outline" className="text-success">
                              Đáp án đúng
                            </Badge>
                          )}
                        </div>
                      );
                    })}
                    {written && (
                      <p className="whitespace-pre-wrap">
                        {answer?.response || "Chưa trả lời"}
                      </p>
                    )}
                    {answer?.comment && (
                      <p className="whitespace-pre-wrap">
                        Nhận xét: {answer.comment}
                      </p>
                    )}
                    {q.explanation && (
                      <p className="whitespace-pre-wrap">
                        Lời giải: {q.explanation}
                      </p>
                    )}
                  </CardContent>
                </Card>
              );
            })}
            <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
              {item.questions.some((q) => q.kind === "short_text")
                ? "Để chấm câu tự luận, quay lại bảng điểm và mở Chấm tự luận và nhận xét."
                : "Hệ thống đã tự động chấm tất cả câu trắc nghiệm."}
            </p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
