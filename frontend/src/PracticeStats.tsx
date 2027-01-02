import { Section } from "./components/shared/Section";
import { ChartNoAxesColumn, ListChecks } from "lucide-react";
import { EmptyState } from "./components/shared/EmptyState";
import { pageTitle } from "./components/layout/PageChrome";
import { useState } from "react";
import { Choice } from "./Schedule";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";
import { Badge } from "./components/ui/badge";
import { Button } from "./components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./components/ui/table";
import { Download, ArrowLeft } from "lucide-react";
import { TeacherReminders } from "./TeacherReminders";
import { api } from "./lib/api";
type Props = { base: string; id: number; back?: () => void };
type Stats = {
  bonusEnabled: boolean;
  open: boolean;
  title: string;
  classCode: string;
  totalStudents: number;
  completed: number;
  attempts: number;
  average: number | null;
  students: {
    code: string;
    name: string;
    attempts: number;
    first: number | null;
    latest: number | null;
    best: number | null;
    bonus: number | null;
    completed: boolean;
    change: number | null;
    last: string | null;
  }[];
  questions: {
    position: number;
    prompt: string;
    correct: number;
    answered: number;
    accuracy: number | null;
  }[];
};
export function PracticeStats({ base, id, back }: Props) {
  const [group, setGroup] = useState(0);
  const path = base + "practice/" + id + "/stats/";
  const q = useQuery({ queryKey: [path], queryFn: () => api<Stats>(path) });
  if (q.isPending) return <p role="status">Đang tải thống kê…</p>;
  if (q.error) return <p role="alert">{q.error.message}</p>;
  const s = q.data!;
  const rows = s.students.filter((x) =>
    group === 1
      ? x.latest !== null && x.latest < 5
      : group === 2
        ? !x.completed
        : true,
  );
  return (
    <section
      className="grid min-w-0 gap-5 wrap-anywhere"
      aria-label="Thống kê ôn tập"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm text-muted-foreground">
            Đề ôn tập · Lớp {s.classCode}
          </p>
          <h1 className={pageTitle}>Thống kê ôn tập · {s.title}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {back && (
            <Button variant="outline" onClick={back}>
              <ArrowLeft />
              Quay lại
            </Button>
          )}
          <Button
            variant="outline"
            onClick={() => {
              location.href = "/api/" + path + "?download=1";
            }}
          >
            <Download />
            Xuất Excel
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Lượt hoàn thành", s.attempts],
          ["Đã hoàn thành", s.completed + " / " + s.totalStudents],
          ["TB điểm gần nhất", s.average == null ? "—" : s.average + " / 10"],
          [
            "Cần hỗ trợ",
            s.students.filter((x) => x.latest != null && x.latest < 5).length,
          ],
        ].map(([label, value]) => (
          <Card key={String(label)}>
            <CardHeader>
              <CardTitle className="text-sm">{label}</CardTitle>
            </CardHeader>
            <CardContent>
              <strong className="text-2xl">{value}</strong>
            </CardContent>
          </Card>
        ))}
      </div>
      <TeacherReminders
        base={base}
        classCode={s.classCode}
        id={id}
        section="practice"
        students={s.students}
        completed={s.students.filter((x) => x.completed).map((x) => x.code)}
        disabled={!s.open}
      />
      <Section title="Kết quả và tiến bộ" icon={ChartNoAxesColumn}>
        <p className="text-sm text-muted-foreground">
          Ưu tiên điểm gần nhất thấp ·{" "}
          {s.students.filter((x) => x.change !== null && x.change > 0).length}{" "}
          học sinh tiến bộ
        </p>
        <div className="flex flex-wrap gap-2">
          <Choice
            label="Nhóm cần xem"
            value={group}
            change={setGroup}
            options={[
              "Tất cả học sinh",
              "Cần hỗ trợ (dưới 5/10)",
              "Chưa hoàn thành lượt nào",
            ]}
          />
          <Button
            variant="outline"
            disabled={!group}
            onClick={() => setGroup(0)}
          >
            Xóa bộ lọc
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          Bộ lọc chỉ áp dụng cho bảng này. Tệp Excel gồm toàn bộ lớp và thống kê
          câu hỏi.
        </p>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Học sinh</TableHead>
              <TableHead>Lần đầu → Gần nhất</TableHead>
              <TableHead>Tốt nhất</TableHead>
              {s.bonusEnabled && <TableHead>Điểm cộng</TableHead>}
              <TableHead>Tiến bộ</TableHead>
              <TableHead>Lượt ôn</TableHead>
              <TableHead>Trạng thái</TableHead>
              <TableHead>Gần đây</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {!rows.length && (
              <TableRow>
                <TableCell colSpan={s.bonusEnabled ? 8 : 7}>
                  <EmptyState
                    compact
                    kind="filter"
                    title="Không có học sinh trong nhóm này."
                  />
                </TableCell>
              </TableRow>
            )}
            {rows.map((x) => (
              <TableRow key={x.code}>
                <TableCell>
                  <strong>{x.name}</strong>
                  <p className="text-xs text-muted-foreground">{x.code}</p>
                </TableCell>
                <TableCell>
                  {x.first == null
                    ? "Chưa hoàn thành"
                    : `${x.first} → ${x.latest}`}
                </TableCell>
                <TableCell>{x.best ?? "—"}</TableCell>
                {s.bonusEnabled && (
                  <TableCell>{x.bonus == null ? "—" : "+" + x.bonus}</TableCell>
                )}
                <TableCell>
                  {x.attempts < 2
                    ? "—"
                    : x.change === 0
                      ? "Không đổi"
                      : (x.change! > 0 ? "+" : "") + x.change}
                </TableCell>
                <TableCell>{x.attempts}</TableCell>
                <TableCell>
                  <Badge variant={x.completed ? "secondary" : "outline"}>
                    {x.latest === null
                      ? "Chưa hoàn thành"
                      : x.latest < 5
                        ? "Cần hỗ trợ"
                        : "Đã hoàn thành"}
                  </Badge>
                </TableCell>
                <TableCell>{x.last ?? "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>
      <Section title="Câu cần ôn lại" icon={ListChecks}>
        <p className="text-sm text-muted-foreground">
          Chỉ tính câu đã trả lời trong lượt hoàn thành đầu tiên của từng học
          sinh.
        </p>
        {s.questions.map((x) => (
          <div key={x.position} className="grid gap-1 border-b pb-3">
            <strong>
              Câu {x.position}. {x.prompt}
            </strong>
            <span className="text-sm text-muted-foreground">
              {x.correct}/{x.answered} người đúng lần đầu ·{" "}
              {x.accuracy == null ? "Chưa có dữ liệu" : x.accuracy + "%"}
            </span>
          </div>
        ))}
      </Section>
    </section>
  );
}
