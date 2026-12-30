import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, request } from "./lib/api";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { DatePicker } from "./components/shared/DatePicker";
import { Card, CardContent } from "./components/ui/card";
import { Label } from "./components/ui/label";
import { Choice } from "./Schedule";
import { Notice } from "./Notice";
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
  const [filters, setFilters] = useState(new FormData());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: [path, Object.fromEntries(filters)],
    queryFn: () => api<Data>(path, filters),
  });
  const { data } = query;
  const [exam, setExam] = useState(0);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const exams = data?.exams ?? [];
  const [page, setPage] = useState(1);
  const limit = 20;
  const pages = Math.ceil((data?.rows.length ?? 0) / limit);
  const current = Math.max(1, Math.min(page, pages));
  const percent = (value: number | null) =>
    value === null
      ? "—"
      : value.toLocaleString("vi", { maximumFractionDigits: 1 }) + "%";
  async function download() {
    setBusy(true);
    setError("");
    try {
      const body = new FormData();
      filters.forEach((v, k) => body.set(k, v));
      body.set("xlsx", "1");
      const file = await request(path, body);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await file.blob());
      link.download = "ket-qua.xlsx";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid min-w-0 gap-4">
      {data && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ["Lượt nộp", data.totalSubmissions],
            [
              "Điểm trung bình",
              data.average === null
                ? "—"
                : (data.average / 10).toLocaleString("vi", {
                    maximumFractionDigits: 2,
                  }) + "/10",
            ],
            ["Tỷ lệ đạt từ 8/10", percent(data.highScoreRate)],
            ["Đề có bài nộp", data.examCount],
          ].map(([label, value]) => (
            <Card key={label} size="sm">
              <CardContent>
                <p className="text-muted-foreground">{label}</p>
                <strong className="text-2xl">{value}</strong>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      <form
        className="grid gap-3 sm:grid-cols-2"

        onSubmit={(e) => {
          e.preventDefault();
          const body = new FormData(e.currentTarget);
          if (
            body.get("to") &&
            String(body.get("from")) > String(body.get("to"))
          )
            return setError("Ngày kết thúc phải từ ngày bắt đầu trở đi.");
          body.set("exam", exam ? String(exam) : "");
          setError("");
          setPage(1);
          setFilters(body);
        }}
      >
        {classes.length > 0 && onClassChange && (
          <Choice
            label="Lớp học"
            options={["Tất cả lớp", ...classes.map((c) => "Lớp " + c)]}
            value={classCode ? classes.indexOf(classCode) + 1 : 0}
            change={(i) => onClassChange(i ? classes[i - 1] : "")}
          />
        )}
        <Choice
          label="Bài kiểm tra"
          options={[
            "Tất cả bài kiểm tra",
            ...exams.map(
              (t) => t.title + " · Lớp " + t.classCode + " · #" + t.id,
            ),
          ]}
          value={exams.findIndex((t) => t.id === exam) + 1}
          change={(i) => setExam(exams[i - 1]?.id ?? 0)}
        />
        <Input
          aria-label="Tên hoặc mã học sinh"
          placeholder="Tên hoặc mã học sinh"
          name="search"
        />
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
        <Button type="submit" disabled={query.isFetching}>
          Áp dụng bộ lọc
        </Button>
        <Button
          type="reset"
          variant="outline"
          onClick={() => {
            setExam(0);
            setFromDate("");
            setToDate("");
            setError("");
            setFilters(new FormData());
            setPage(1);
            if (classCode) onClassChange?.("");
          }}
        >
          Xóa bộ lọc
        </Button>
      </form>
      {error && <Notice tone="error" title={error} />}
      {query.isError ? (
        <Button onClick={() => query.refetch()}>Thử tải lại kết quả</Button>
      ) : !data ? (
        <p role="status">Đang tải kết quả…</p>
      ) : (
        <>
          <p role="status">
            {data.participants}/{data.size} học sinh có bài nộp khớp bộ lọc.
            Thống kê điểm dựa trên {data.graded} lượt đã chấm, tính cả lần làm
            lại.
          </p>
          {data.rows.length ? (
            <>
              <Button
                className="w-fit"
                variant="outline"
                disabled={busy}
                onClick={download}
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
                  {data.rows
                    .slice((current - 1) * limit, current * limit)
                    .map((r) => (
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
              {pages > 1 && (
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <Button
                    variant="outline"
                    disabled={current === 1}
                    onClick={() => setPage(current - 1)}
                  >
                    Trang trước
                  </Button>
                  <span role="status">
                    Trang {current}/{pages}
                  </span>
                  <Button
                    variant="outline"
                    disabled={current === pages}
                    onClick={() => setPage(current + 1)}
                  >
                    Trang sau
                  </Button>
                </div>
              )}
            </>
          ) : (
            <p>Chưa có lượt nộp phù hợp. Hãy kiểm tra lớp và bộ lọc.</p>
          )}
        </>
      )}
    </div>
  );
}
