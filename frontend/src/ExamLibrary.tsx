import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";
import { Badge } from "./components/ui/badge";
import { Choice } from "./Schedule";
import { Notice } from "./Notice";
import { Assessments } from "./Assessments";

type Item = {
  id: number;
  title: string;
  status: string;
  classCode: string;
  questions: number;
  submissions: number;
};
type Props = {
  base: string;
  classCode: string;
  classes: string[];
  onClassChange: (code: string) => void;
  onShare: (code: string) => void;
};

export function ExamLibrary({ base, classCode, classes, onShare }: Props) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(0);
  const [sort, setSort] = useState(0);
  const [target, setTarget] = useState(0);
  const [detail, setDetail] = useState<Item>();
  const code = classCode || (classes.length === 1 ? classes[0] : "");
  const query = useQuery({
    queryKey: [base + "assessments/library"],
    queryFn: () => api<{ items: Item[] }>(base + "assessments/?all=1"),
  });
  const all = (query.data?.items ?? []).filter(
    (x) => !code || x.classCode === code,
  );
  const group = (x: Item) =>
    x.status === "published" ? 1 : x.status === "draft" ? 2 : 3;
  const items = all
    .filter(
      (x) =>
        (!status || group(x) === status) &&
        x.title
          .toLocaleLowerCase("vi")
          .includes(search.trim().toLocaleLowerCase("vi")),
    )
    .sort((a, b) =>
      sort === 1
        ? a.id - b.id
        : sort === 2
          ? a.title.localeCompare(b.title, "vi")
          : sort === 3
            ? b.questions - a.questions
            : b.id - a.id,
    );
  const selected = detail?.classCode || code || classes[target];
  const [creating, setCreating] = useState(false);
  return (
    <section className="grid min-w-0 gap-4" aria-label="Thư viện đề thi">
      {query.isError ? (
        <Notice tone="error" title="Không tải được thống kê đề thi">
          <Button variant="outline" onClick={() => query.refetch()}>
            Thử lại
          </Button>
        </Notice>
      ) : query.isPending ? (
        <p role="status">Đang tải đề thi…</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {["Tổng số đề", "Đang mở thi", "Bản nháp", "Đã đóng thi"].map(
            (label, i) => (
              <Card key={label}>
                <CardContent>
                  <p className="text-sm text-muted-foreground">{label}</p>
                  <p className="text-2xl font-semibold">
                    {i ? all.filter((x) => group(x) === i).length : all.length}
                  </p>
                </CardContent>
              </Card>
            ),
          )}
        </div>
      )}
      {code || detail || creating ? (
        <>
          {!code && (
            <Button
              className="w-fit"
              variant="outline"
              onClick={() => {
                setDetail(undefined);
                setCreating(false);
              }}
            >
              Quay lại thư viện đề thi
            </Button>
          )}
          <Assessments
            key={selected}
            initialExam={detail?.id}
            base={base}
            classCode={selected}
            onShare={() => onShare(selected)}
          />
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <Choice
              label="Lớp nhận đề"
              options={classes.map((c) => "Lớp " + c)}
              value={target}
              change={setTarget}
            />
            <Button onClick={() => setCreating(true)}>Tạo đề thi</Button>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <Input
              aria-label="Tìm đề thi"
              placeholder="Tìm theo tên đề"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="max-w-sm"
            />
            <Choice
              label="Trạng thái"
              options={["Tất cả", "Đang mở", "Bản nháp", "Đã đóng"]}
              value={status}
              change={setStatus}
            />
            <Choice
              label="Sắp xếp đề"
              options={["Mới nhất", "Cũ nhất", "Tên A–Z", "Nhiều câu hỏi"]}
              value={sort}
              change={setSort}
            />
          </div>
          {query.isSuccess && !items.length && (
            <p role="status">
              {all.length
                ? "Không có đề phù hợp với bộ lọc."
                : "Chưa có đề thi. Chọn lớp nhận đề để bắt đầu."}
            </p>
          )}
          <div className="grid min-w-0 gap-3 md:grid-cols-2">
            {items.map((x) => (
              <Card key={x.id}>
                <CardHeader>
                  <CardTitle className="break-words">{x.title}</CardTitle>
                  <Badge variant={group(x) === 1 ? "default" : "secondary"}>
                    {["", "Đang mở", "Bản nháp", "Đã đóng"][group(x)]}
                  </Badge>
                </CardHeader>
                <CardContent className="grid gap-3">
                  <p>
                    Lớp {x.classCode} · {x.questions} câu hỏi · {x.submissions}{" "}
                    lượt nộp
                  </p>
                  <Button variant="outline" onClick={() => setDetail(x)}>
                    Mở chi tiết
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
