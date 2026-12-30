import { useId } from "react";
import { ArrowRight, CircleCheck, CircleAlert } from "lucide-react";
import { Button } from "./components/ui/button";
import { Spinner } from "./components/ui/spinner";

type Props = {
  grades: number[];
  complete: number[];
  exported: number;
  pending: number;
  failed: number;
  singleIssue?: string;
  active: string;
  navigate: (page: string) => void;
  week: number;
  year: number;
  scheduled: boolean;
  hasPPCT: boolean;
  configured: boolean;
  dirty: boolean;
  saved: boolean;
  output: "none" | "pending" | "failed" | "ready";
};

export const steps = [
  { page: "settings", title: "Năm học" },
  { page: "files", title: "Tài liệu" },
  { page: "timetable", title: "Thời khóa biểu" },
  { page: "week", title: "Xem trước" },
  { page: "export", title: "Xuất Word" },
];

const results = {
  none: ["Có thể xuất ngay bằng mẫu mặc định.", "Đến bước xuất Word"],
  pending: ["Đang tạo báo giảng. Bạn có thể quay lại sau.", "Xem tiến trình"],
  failed: [
    "Không tạo được báo giảng. Kiểm tra lỗi trước khi thử lại.",
    "Xem lỗi xuất Word",
  ],
};

export function Journey({
  grades,
  complete,
  exported,
  pending,
  failed,
  singleIssue,
  active,
  navigate,
  week,
  year,
  scheduled,
  hasPPCT,
  configured,
  dirty,
  saved,
  output,
}: Props) {
  const id = useId();
  const draftReady = configured && saved && !dirty;
  const missing = grades.filter((g) => !complete.includes(g));
  const canExport = draftReady && complete.length > 0;
  const documents =
    singleIssue ??
    (missing.length
      ? "Cần kiểm tra tài liệu khối " + missing.join(", ") + "."
      : "");
  const done = [
    configured,
    configured && !documents,
    scheduled,
    draftReady,
    canExport && exported === grades.length && output === "ready",
  ];
  const next = !configured
    ? 0
    : !scheduled && hasPPCT
      ? 2
      : !complete.length
        ? 1
        : !draftReady
          ? 3
          : 4;
  const [message, action] = [
    [
      active === "files"
        ? "Bạn có thể tải tài liệu trước khi có lịch dạy."
        : "Lưu thông tin trường và lớp trước khi tiếp tục.",
      "Năm học",
    ],
    [documents, "Kiểm tra tài liệu"],
    [
      "Nhập số tiết theo PPCT và xếp các tiết vào thời khóa biểu.",
      "Thiết lập thời khóa biểu",
    ],
    [
      dirty
        ? "Thay đổi hợp lệ sẽ tự động lưu trước khi xuất Word."
        : "Kiểm tra ngày đầu tuần và lịch dạy trước khi xuất.",
      "Xem trước báo giảng",
    ],
    output === "ready"
      ? [`Đã xuất Word cho ${exported}/${grades.length} khối.`, "Đến tệp Word"]
      : results[output],
  ][next];
  const destination = steps[next].page;
  return (
    <nav
      aria-label="Các bước lập báo giảng"
      className="@container grid min-w-0 gap-2"
    >
      <ol className="grid grid-cols-2 gap-2 @2xl:grid-cols-5">
        {steps.map(({ page, title }, i) => {
          const current = active === page;
          const waiting = canExport && i === 4 && output === "pending";
          const failed = canExport && i === 4 && output === "failed";
          const status = done[i]
            ? "Đã hoàn tất"
            : waiting
              ? "Đang xử lý"
              : failed
                ? "Xuất thất bại"
                : i === next
                  ? "Cần thực hiện"
                  : "Chưa hoàn tất";
          const description = id + "-" + i;
          return (
            <li key={page} className="min-w-0">
              <Button
                type="button"
                variant={current ? "default" : "outline"}
                className="transition-none h-auto min-h-11 w-full gap-1 px-1 whitespace-normal @2xl:min-h-9"
                aria-current={current ? "step" : undefined}
                aria-label={`Bước ${i + 1} · ${title}`}
                aria-describedby={description}
                onClick={() => navigate(page)}
              >
                {done[i] ? (
                  <CircleCheck aria-hidden />
                ) : waiting ? (
                  <Spinner aria-hidden />
                ) : failed ? (
                  <CircleAlert aria-hidden />
                ) : (
                  <span>{i + 1}.</span>
                )}
                {title}
              </Button>
              <span id={description} className="sr-only">
                {status}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
        <p
          className="min-w-0 flex-1 basis-56 wrap-anywhere"
          role="status"
          aria-atomic="true"
        >
          <span className="text-muted-foreground">
            Tuần {week} · {year}–{year + 1} ·{" "}
          </span>
          {configured && complete.length > 0 && missing.length > 0 && (
            <span>
              {complete.length}/{grades.length} khối đủ tài liệu.{" "}
            </span>
          )}
          {canExport && (failed || pending)
            ? [
                exported && exported + " khối có tệp Word",
                pending && pending + " khối đang xử lý",
                failed && failed + " khối xuất lỗi",
              ]
                .filter(Boolean)
                .join(" · ")
            : message}
        </p>
        {destination !== active && (configured || active === "files") && (
          <Button
            type="button"
            variant="link"
            className="px-0"
            onClick={() => navigate(destination)}
          >
            {action}
            <ArrowRight aria-hidden />
          </Button>
        )}
      </div>
    </nav>
  );
}
