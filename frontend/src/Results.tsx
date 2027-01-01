import { Section } from "./components/shared/Section";
import { ListFilter, TableProperties } from "lucide-react";
import { EmptyState } from "./components/shared/EmptyState";
import { HelpPanel } from "./HelpCenter";

import { SearchField, filterGrid } from "./components/layout/PageChrome";
import { LibraryStats } from "./LibraryStats";
import { PageHeader } from "./components/layout/PageChrome";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, request } from "./lib/api";
import { Button } from "./components/ui/button";

import { DatePicker } from "./components/shared/DatePicker";

import { Label } from "./components/ui/label";
import { Choice } from "./Schedule";
import { Notice } from "./Notice";
import {
  Download,
  Trophy,
  BarChart3,
  Users,
  ClipboardCheck,
} from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./components/ui/table";

type Data = {
  size: number;
  totalSubmissions: number;
  graded: number;
  participants: number;
  examCount: number;
  average: number | null;
  highScoreRate: number | null;
  exams: { id: number; title: string; classCode: string }[];
  classStats?: {
    classCode: string;
    students: number;
    participants: number;
    examCount: number;
    submissions: number;
    participationRate: number;
    average: number | null;
  }[];
  studentStats?: {
    classCode: string;
    code: string;
    name: string;
    examCount: number;
    submissions: number;
    graded: number;
    average: number | null;
    best: number | null;
    lastSubmission: string | null;
  }[];
  rows: {
    classCode: string;
    id: number;
    code: string;
    name: string;
    title: string;
    date: string;
    attempt: number;
    score: number | null;
    total: number;
  }[];
};
export function Results({
  base,
  classCode,
  classes = [],
  onClassChange,
}: {
  base: string;
  classCode: string;
  classes?: string[];
  onClassChange?: (code: string) => void;
}) {
  const path =
    base +
    "results/?" +
    (classCode ? "class=" + encodeURIComponent(classCode) : "all=1");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [selection, setSelection] = useState({ classCode, id: 0 });
  const exam = selection.classCode === classCode ? selection.id : 0;
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const invalidRange = Boolean(toDate && fromDate > toDate);
  const filters = new FormData();
  filters.set("search", term);
  filters.set("exam", exam ? String(exam) : "");
  filters.set("from", fromDate);
  filters.set("to", toDate);
  const query = useQuery({
    queryKey: [path, Object.fromEntries(filters)],
    queryFn: () => api<Data>(path, filters),
    enabled: !invalidRange,
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[0] === path ? previous : undefined,
  });
  const data = invalidRange ? undefined : query.data;
  const exams = query.data?.exams ?? [];
  const filtered = Boolean(
    classCode || search || term || exam || fromDate || toDate,
  );
  const updating = term !== search.trim() || query.isPlaceholderData;
  function changeClass(code: string) {
    setSelection({ classCode: code, id: 0 });
    setPicking(false);
    onClassChange?.(code);
  }
  const percent = (value: number | null) =>
    value === null
      ? "—"
      : value.toLocaleString("vi", { maximumFractionDigits: 1 }) + "%";
  async function download(scope: "class" | "year" | "filtered") {
    setBusy(true);
    setError("");
    try {
      const body = new FormData();
      if (scope === "filtered") filters.forEach((v, k) => body.set(k, v));
      body.set("xlsx", "1");
      const file = await request(
        scope === "year" ? base + "results/?all=1" : path,
        body,
      );
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await file.blob());
      link.download =
        scope === "class"
          ? "ket-qua-" + classCode + ".xlsx"
          : scope === "year"
            ? "ket-qua-nam-hoc.xlsx"
            : "ket-qua.xlsx";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid min-w-0 gap-5">
      <PageHeader
        breadcrumb={["Trang chủ", "Kết quả"]}
        title="Kết quả thi"
        actions={
          <>
            <Button
              variant="outline"
              disabled={busy || !classes.length}
              onClick={() =>
                classCode ? download("class") : setPicking(!picking)
              }
            >
              <Download aria-hidden />
              Xuất Excel theo lớp{classCode && " " + classCode}
            </Button>
            <Button
              disabled={busy || !classes.length}
              onClick={() => download("year")}
            >
              <Download aria-hidden />
              Xuất tổng thể
            </Button>
          </>
        }
      />
      {picking && !classCode && (
        <Notice tone="info" title="Chọn lớp trong bộ lọc">
          Sau khi chọn lớp, nhấn Xuất Excel theo lớp để tải tất cả lượt nộp của
          lớp đó.
        </Notice>
      )}
      {data && (
        <LibraryStats
          metrics={[
            [
              "Lượt nộp",
              data.totalSubmissions,
              Users,
              "Bao gồm các lần làm lại",
            ],
            [
              "Điểm trung bình",
              data.average === null
                ? "—"
                : (data.average / 10).toLocaleString("vi", {
                    maximumFractionDigits: 2,
                  }) + "/10",
              BarChart3,
              "Tính trên các lượt đã chấm",
            ],
            [
              "Tỷ lệ đạt từ 8/10",
              percent(data.highScoreRate),
              Trophy,
              "Trong số lượt đã chấm",
            ],
            [
              "Đề có bài nộp",
              data.examCount,
              ClipboardCheck,
              "Theo bộ lọc hiện tại",
            ],
          ]}
        />
      )}
      {(filtered || !!data?.rows.length) && (
        <Section title="Tìm và lọc kết quả" icon={ListFilter}>
          <div className={filterGrid + " xl:grid-cols-5"}>
            <div className="grid gap-1">
              <Label htmlFor="result-search">Học sinh</Label>
              <SearchField
                id="result-search"
                aria-label="Tên hoặc mã học sinh"
                placeholder="Tên hoặc mã học sinh"
                name="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            {classes.length > 0 && onClassChange && (
              <div className="grid gap-1">
                <span className="text-sm font-medium">Lớp học</span>
                <Choice
                  className="w-full"
                  label="Lớp học"
                  options={["Tất cả lớp", ...classes.map((c) => "Lớp " + c)]}
                  value={classCode ? classes.indexOf(classCode) + 1 : 0}
                  change={(i) => changeClass(i ? classes[i - 1] : "")}
                />
              </div>
            )}
            <div className="grid min-w-0 gap-1">
              <span className="text-sm font-medium">Đề thi</span>
              <Choice
                className="w-full min-w-0"
                label="Bài kiểm tra"
                options={[
                  "Tất cả bài kiểm tra",
                  ...exams.map(
                    (t) => t.title + " · Lớp " + t.classCode + " · #" + t.id,
                  ),
                ]}
                value={exams.findIndex((t) => t.id === exam) + 1}
                change={(i) =>
                  setSelection({ classCode, id: exams[i - 1]?.id ?? 0 })
                }
              />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="filter-from">Từ ngày</Label>
              <DatePicker
                id="filter-from"
                name="from"
                value={fromDate}
                onDateChange={setFromDate}
              />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="filter-to">Đến ngày</Label>
              <DatePicker
                id="filter-to"
                name="to"
                value={toDate}
                onDateChange={setToDate}
              />
            </div>
          </div>
        </Section>
      )}
      {updating && !invalidRange && (
        <span role="status" className="sr-only">
          Đang lọc kết quả…
        </span>
      )}
      {error && <Notice tone="error" title={error} />}
      {invalidRange ? (
        <Notice
          tone="error"
          title="Ngày kết thúc phải từ ngày bắt đầu trở đi."
        />
      ) : query.isError ? (
        <Button onClick={() => query.refetch()}>Thử tải lại kết quả</Button>
      ) : !data ? (
        <p role="status">Đang tải kết quả…</p>
      ) : (
        <>
          {!!data.classStats?.length && (
            <>
              <Section
                title="Tổng hợp theo lớp"
                icon={BarChart3}
                summary={data.classStats.length + " lớp"}
              >
                {" "}
                <p className="my-3 text-sm text-muted-foreground">
                  Mỗi học sinh có ít nhất một lượt nộp khớp bộ lọc được tính một
                  lần vào tỷ lệ tham gia.
                </p>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Lớp</TableHead>
                      <TableHead>Đã tham gia</TableHead>
                      <TableHead>Tỷ lệ tham gia</TableHead>
                      <TableHead>Đề có bài nộp</TableHead>
                      <TableHead>Lượt nộp</TableHead>
                      <TableHead>Điểm TB /10</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.classStats.map((x) => (
                      <TableRow key={x.classCode}>
                        <TableCell>{x.classCode}</TableCell>
                        <TableCell>
                          {x.participants}/{x.students}
                        </TableCell>
                        <TableCell>{percent(x.participationRate)}</TableCell>
                        <TableCell>{x.examCount}</TableCell>
                        <TableCell>{x.submissions}</TableCell>
                        <TableCell>
                          {x.average?.toLocaleString("vi") ?? "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Section>
              <Section
                title="Chi tiết theo học sinh"
                icon={Users}
                summary={data.size + " học sinh"}
              >
                <p className="my-3 text-sm text-muted-foreground">
                  Dùng bộ lọc phía trên để tìm tên hoặc mã học sinh. Dấu gạch
                  ngang cho biết chưa có dữ liệu khớp bộ lọc.
                </p>
                <div className="max-h-96 overflow-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Lớp</TableHead>
                        <TableHead>Học sinh</TableHead>
                        <TableHead>Đề có bài nộp</TableHead>
                        <TableHead>Lượt nộp</TableHead>
                        <TableHead>Đã chấm</TableHead>
                        <TableHead>Điểm TB /10</TableHead>
                        <TableHead>Cao nhất /10</TableHead>
                        <TableHead>Lần nộp gần nhất</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.studentStats?.map((x) => (
                        <TableRow key={JSON.stringify([x.classCode, x.code])}>
                          <TableCell>{x.classCode}</TableCell>
                          <TableCell>
                            {x.name} ({x.code})
                          </TableCell>
                          <TableCell>{x.examCount}</TableCell>
                          <TableCell>{x.submissions}</TableCell>
                          <TableCell>{x.graded}</TableCell>
                          <TableCell>
                            {x.average?.toLocaleString("vi") ??
                              (x.submissions ? "Chờ chấm" : "—")}
                          </TableCell>
                          <TableCell>
                            {x.best?.toLocaleString("vi") ?? "—"}
                          </TableCell>
                          <TableCell>{x.lastSubmission ?? "—"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </Section>
            </>
          )}
          <p role="status">
            {data.participants}/{data.size} học sinh có bài nộp khớp bộ lọc.
            Thống kê điểm dựa trên {data.graded} lượt đã chấm, tính cả lần làm
            lại.
          </p>
          {data.rows.length ? (
            <Section title="Kết quả từng lượt nộp" icon={TableProperties}>
              <Button
                className="w-fit"
                variant="outline"
                disabled={busy || updating}
                onClick={() => download("filtered")}
              >
                Tải Excel toàn bộ kết quả đã lọc
              </Button>
              <Table>
                <TableHeader>
                  <TableRow>
                    {[
                      "Lớp",
                      "Học sinh",
                      "Bài kiểm tra",
                      "Lần",
                      "Nộp (giờ Việt Nam)",
                      "Điểm",
                    ].map((h) => (
                      <TableHead key={h}>{h}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.rows.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell>{r.classCode}</TableCell>
                      <TableCell>
                        {r.name} ({r.code})
                      </TableCell>
                      <TableCell>{r.title}</TableCell>
                      <TableCell>{r.attempt}</TableCell>
                      <TableCell>{r.date}</TableCell>
                      <TableCell>
                        {r.score === null
                          ? "Chờ chấm"
                          : r.score + "/" + r.total}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Section>
          ) : (
            <EmptyState
              kind={filtered ? "filter" : "results"}
              title="Chưa có lượt nộp phù hợp"
              description={
                filtered
                  ? "Hãy kiểm tra lại lớp, bài kiểm tra hoặc khoảng thời gian đã chọn."
                  : "Kết quả sẽ xuất hiện khi học sinh nộp bài."
              }
              help={<HelpPanel inline topic="results" />}
            >
              {filtered && !updating && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearch("");
                    setTerm("");
                    setFromDate("");
                    setToDate("");
                    setError("");
                    changeClass("");
                  }}
                >
                  Xóa bộ lọc
                </Button>
              )}
            </EmptyState>
          )}
        </>
      )}
    </div>
  );
}
