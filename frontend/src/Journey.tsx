import { ArrowRight } from "lucide-react";
import { Button } from "./components/ui/button";
import { PageToolbar } from "./components/layout/PageChrome";

type Props = {
  next?: "week" | "timetable";
  uploading?: boolean;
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
// Compatibility route names remain supported, while the visible journey has two tasks.
export const steps = [
  { page: "settings", title: "Lớp học" },
  { page: "files", title: "PPCT và giáo án" },
  { page: "timetable", title: "Thời khóa biểu" },
  { page: "week", title: "Xem trước" },
  { page: "export", title: "Xuất Word" },
];
export function Journey({
  next,
  uploading,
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
  configured,
  dirty,
}: Props) {
  const missing = grades.filter((g) => !complete.includes(g));
  const prep = active === "files" || active === "timetable";
  const links = prep ? steps.slice(1, 3) : steps.slice(3);
  const message = !configured
    ? "Tạo lớp để bắt đầu xếp lịch."
    : !scheduled
      ? "Chưa lưu thời khóa biểu."
      : dirty
        ? "Đang lưu thay đổi…"
        : [
            failed && failed + " khối xuất lỗi",
            pending && pending + " khối đang xử lý",
            exported && exported + " khối có tệp Word",
            singleIssue ||
              (missing.length
                ? "Cần kiểm tra lịch và tài liệu khối " +
                  missing.join(", ") +
                  "."
                : !exported && !pending && !failed && "Đủ tài liệu."),
          ]
            .filter(Boolean)
            .join(" · ");
  return (
    <nav aria-label="Các bước lập báo giảng" className="grid min-w-0 gap-2">
      <PageToolbar className="justify-between">
        {active === "export" && (
          <Button variant="outline" onClick={() => navigate("week")}>
            Quay lại xem trước
          </Button>
        )}
        <div className="grid w-full min-w-0 grid-cols-2 gap-2 sm:w-auto sm:flex-1">
          {links.map(({ page, title }) => (
            <Button
              key={page}
              type="button"
              className="h-auto min-h-10 whitespace-normal transition-none"
              variant={active === page ? "default" : "outline"}
              aria-current={active === page ? "page" : undefined}
              onClick={() => navigate(page)}
            >
              {title}
            </Button>
          ))}
        </div>
        {next && (
          <Button
            className="ml-auto min-h-11"
            disabled={uploading}
            onClick={() => navigate(next)}
          >
            {next === "week" ? "Tiếp tục xem trước" : "Tiếp tục xếp lịch"}
            <ArrowRight aria-hidden />
          </Button>
        )}
        {active === "week" && scheduled && (
          <Button className="ml-auto min-h-11" onClick={() => navigate("export")}>
            Tiếp tục xuất Word <ArrowRight aria-hidden />
          </Button>
        )}
        {active === "timetable" && scheduled && (
          <Button className="ml-auto min-h-11" onClick={() => navigate("week")}>
            Xem trước báo giảng <ArrowRight aria-hidden />
          </Button>
        )}
      </PageToolbar>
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
          {message}
        </p>
        {!configured && (
          <Button variant="link" onClick={() => navigate("settings")}>
            Tạo lớp học
          </Button>
        )}
      </div>
    </nav>
  );
}
