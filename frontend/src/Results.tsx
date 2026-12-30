import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, request } from "./lib/api";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { DatePicker } from "./components/shared/DatePicker";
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
  exams: { id: number; title: string }[];
  rows: {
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
}: {
  base: string;
  classCode: string;
}) {
  const path = base + "results/?class=" + encodeURIComponent(classCode);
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
  const graded = data?.rows.filter((r) => r.score !== null && r.total) ?? [];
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
          setFilters(body);
        }}
      >
        <Choice
          label="Bài kiểm tra"
          options={[
            "Tất cả bài kiểm tra",
            ...exams.map((t) => t.title + " · #" + t.id),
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
            void query.refetch();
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
            {data.rows.length} lượt nộp trực tuyến ·{" "}
            {new Set(data.rows.map((r) => r.code)).size}/{data.size} học sinh
            trong lớp có bài nộp khớp bộ lọc · Điểm trung bình theo lượt đã chấm{" "}
            {graded.length
              ? Math.round(
                  graded.reduce((n, r) => n + (100 * r.score!) / r.total, 0) /
                    graded.length,
                ) + "%"
              : "—"}
          </p>
          {data.rows.length ? (
            <>
              <Button
                className="w-fit"
                variant="outline"
                disabled={busy}
                onClick={download}
              >
                Tải Excel theo kết quả hiển thị
              </Button>
              <Table>
                <TableHeader>
                  <TableRow>
                    {[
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
            </>
          ) : (
            <p>Chưa có lượt nộp phù hợp. Hãy kiểm tra lớp và bộ lọc.</p>
          )}
        </>
      )}
    </div>
  );
}
