import { useState } from "react";
import { Download, RefreshCw, Save } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";
import { Textarea } from "./components/ui/textarea";
import { Input } from "./components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";
import { Badge } from "./components/ui/badge";
import { Notice } from "./Notice";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./components/ui/table";
type Review = {
  id: number;
  code?: string;
  name?: string;
  question: string;
  response: string;
  score: number;
  maxScore: number;
  comment: string;
  review: string;
};
type Report = {
  title?: string;
  summary?: {
    submitted?: number;
    total?: number;
    completion?: number;
    average?: number;
    averageScore?: number;
  };
  completion?: number;
  average?: number;
  questions?: {
    id?: number;
    position?: number;
    prompt: string;
    points?: number;
    answered?: number;
    correct?: number;
    accuracy?: number;
  }[];
  students?: {
    code: string;
    name?: string;
    status: string;
    score: number;
    maxScore: number;
    answers?: {
      id: number;
      question: number;
      response: string;
      awarded: number;
      review: string;
      comment?: string;
    }[];
  }[];
  reviews?: Review[];
};
type Props = { base: string; assessmentId: number; listPath?: string };
export function AssessmentReport({ base, assessmentId, listPath }: Props) {
  const path = `${base}assessments/${assessmentId}/report/`;
  const client = useQueryClient();
  const query = useQuery({
    queryKey: [path],
    queryFn: () => api<Report>(path),
  });
  const [scores, setScores] = useState<Record<number, string>>({});
  const [comments, setComments] = useState<Record<number, string>>({});
  const mutation = useMutation({
    mutationFn: (body: FormData) => api<Report>(path, body),
    onSuccess: (data) => {
      client.setQueryData([path], data);
      if (listPath) void client.invalidateQueries({ queryKey: [listPath] });
    },
  });
  const report = query.data;
  const summary = report?.summary ?? {};
  const questionMap = new Map(
    (report?.questions ?? []).map((q) => [q.id ?? q.position, q.prompt]),
  );
  const reviews =
    report?.reviews ??
    (report?.students ?? []).flatMap((student) =>
      (student.answers ?? [])
        .filter((answer) => answer.review === "needs_review")
        .map((answer) => ({
          id: answer.id,
          code: student.code,
          name: student.name,
          question:
            questionMap.get(answer.question) ?? `Câu ${answer.question}`,
          response: answer.response,
          score: answer.awarded ?? 0,
          maxScore:
            (report?.questions ?? []).find(
              (q) => (q.id ?? q.position) === answer.question,
            )?.points ?? 0,
          comment: answer.comment ?? "",
          review: answer.review,
        })),
    );
  const save = (review: Review) => {
    const body = new FormData();
    body.set("action", "review");
    body.set("answer", String(review.id));
    body.set("score", scores[review.id] ?? String(review.score));
    body.set("comment", comments[review.id] ?? review.comment);
    mutation.mutate(body);
  };
  return (
    <section className="grid gap-4" aria-label="Báo cáo bài kiểm tra">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold">Báo cáo kết quả</h2>
          <p className="text-sm text-muted-foreground">
            {report?.title ?? "Bài kiểm tra"}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          >
            <RefreshCw aria-hidden /> Cập nhật
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              const link = document.createElement("a");
              link.href = `/api/${path}?format=csv`;
              link.download = `assessment-${assessmentId}-results.csv`;
              document.body.appendChild(link);
              link.click();
              link.remove();
            }}
          >
            <Download aria-hidden /> Tải CSV
          </Button>
        </div>
      </div>
      {query.error && (
        <Notice tone="error" title="Không tải được báo cáo">
          {(query.error as Error).message}
        </Notice>
      )}
      {query.isPending && <p role="status">Đang tải báo cáo…</p>}
      {report && (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            {[
              [
                "Hoàn thành",
                `${summary.completion ?? report.completion ?? 0}%`,
              ],
              [
                "Điểm trung bình",
                String(
                  summary.average ??
                    summary.averageScore ??
                    report.average ??
                    "—",
                ),
              ],
              [
                "Đã nộp",
                `${summary.submitted ?? 0}/${summary.total ?? report.students?.length ?? 0}`,
              ],
              [
                "Cần chú ý",
                String(
                  report.students?.filter((s) => s.status === "needs_review")
                    .length ?? 0,
                ),
              ],
            ].map(([label, value]) => (
              <Card key={label}>
                <CardContent className="pt-4">
                  <p className="text-sm text-muted-foreground">{label}</p>
                  <p className="text-2xl font-semibold">{value}</p>
                </CardContent>
              </Card>
            ))}
          </div>
          {!!report.questions?.length && (
            <Card>
              <CardHeader>
                <CardTitle>Độ chính xác theo câu hỏi</CardTitle>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Câu</TableHead>
                      <TableHead>Nội dung</TableHead>
                      <TableHead>Độ chính xác</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.questions.map((q, i) => (
                      <TableRow key={i}>
                        <TableCell>{q.position ?? i + 1}</TableCell>
                        <TableCell className="max-w-md">{q.prompt}</TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              q.accuracy == null
                                ? "outline"
                                : q.accuracy < 50
                                  ? "destructive"
                                  : "secondary"
                            }
                          >
                            {q.accuracy == null ? "—" : `${q.accuracy}%`}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
          {!!report.students?.length && (
            <Card>
              <CardHeader>
                <CardTitle>Kết quả học sinh</CardTitle>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Học sinh</TableHead>
                      <TableHead>Trạng thái</TableHead>
                      <TableHead>Điểm</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.students.map((s) => (
                      <TableRow key={s.code}>
                        <TableCell>{s.name ?? s.code}</TableCell>
                        <TableCell>
                          {s.status === "needs_review" ? (
                            <Badge variant="outline">Chờ chấm</Badge>
                          ) : s.status === "submitted" ? (
                            "Đã nộp"
                          ) : (
                            "Chưa nộp"
                          )}
                        </TableCell>
                        <TableCell>
                          {s.score == null ? "—" : s.score}/{s.maxScore}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
          {!!reviews.length && (
            <Card>
              <CardHeader>
                <CardTitle>Câu trả lời cần chấm</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4">
                {reviews.map((r) => (
                  <div className="grid gap-2 rounded-lg border p-3" key={r.id}>
                    <p className="font-medium">
                      {r.name ?? r.code} · {r.question}
                    </p>
                    <p className="whitespace-pre-wrap text-sm">
                      {r.response || "(Không có câu trả lời)"}
                    </p>
                    <Input
                      type="number"
                      min={0}
                      max={r.maxScore}
                      aria-label="Điểm"
                      value={scores[r.id] ?? r.score}
                      onChange={(e) =>
                        setScores({ ...scores, [r.id]: e.target.value })
                      }
                    />
                    <Textarea
                      aria-label="Nhận xét"
                      placeholder="Nhận xét cho học sinh"
                      value={comments[r.id] ?? r.comment}
                      onChange={(e) =>
                        setComments({ ...comments, [r.id]: e.target.value })
                      }
                    />
                    <Button
                      className="w-fit"
                      onClick={() => save(r)}
                      disabled={mutation.isPending}
                    >
                      <Save aria-hidden /> Lưu điểm
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </section>
  );
}
export default AssessmentReport;
