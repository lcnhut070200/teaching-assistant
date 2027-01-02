import { points } from "./bonusRules";
import { Section } from "./components/shared/Section";
import { ChartNoAxesColumn, ListChecks } from "lucide-react";
import { EmptyState } from "./components/shared/EmptyState";
import { pageTitle } from "./components/layout/PageChrome";
import { useState } from "react";
import { ToggleGroup, ToggleGroupItem } from "./components/ui/toggle-group";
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
import { Download, ArrowLeft, ArrowUp, Check } from "lucide-react";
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
type Pupil = Stats["students"][number];
const needsHelp = (x: Pupil) => x.latest !== null && x.latest < 5;
const groups = [
  { label: "Tất cả", filter: () => true },
  { label: "Cần hỗ trợ", filter: needsHelp },
  { label: "Chưa nộp", filter: (x: Pupil) => !x.completed },
  { label: "Tiến bộ", filter: (x: Pupil) => (x.change ?? 0) > 0 },
];

function Status({ pupil }: { pupil: Pupil }) {
  if (!pupil.completed) return <Badge variant="outline">Chưa nộp</Badge>;
  return needsHelp(pupil) ? (
    <Badge className="bg-warning-surface text-warning">Cần hỗ trợ</Badge>
  ) : (
    <Badge className="bg-success-surface text-success">Hoàn thành</Badge>
  );
}

function progress(x: Pupil) {
  if (x.change == null || x.attempts < 2) return "—";
  if (!x.change) return "Không đổi";
  return x.change > 0 ? "+" + x.change : String(x.change);
}

function Results({ stats }: { stats: Stats }) {
  const [group, setGroup] = useState(0);
  const rows = stats.students.filter(groups[group].filter);
  return (
    <Section
      title="Kết quả và tiến bộ"
      icon={ChartNoAxesColumn}
      className="@container"
    >
      {stats.students.length > 0 && (
        <ToggleGroup
          aria-label="Nhóm học sinh"
          variant="outline"
          value={[String(group)]}
          onValueChange={([value]) => {
            if (value !== undefined) setGroup(Number(value));
          }}
          className="grid w-full grid-cols-2 @min-[36rem]:grid-cols-4 @min-[36rem]:max-w-2xl"
        >
          {groups.map(({ label, filter }, i) => (
            <ToggleGroupItem
              key={label}
              value={String(i)}
              className="h-11 min-w-0 gap-1 px-1 text-[13px] aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground @min-[36rem]:gap-2 @min-[36rem]:text-sm"
            >
              {group === i && (
                <Check
                  aria-hidden
                  className="hidden size-4 @min-[40rem]:block"
                />
              )}
              {label}
              <span className="rounded-full bg-current/10 px-1.5 text-xs tabular-nums">
                {stats.students.filter(filter).length}
              </span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
      {!rows.length ? (
        <EmptyState
          compact
          kind={stats.students.length ? "filter" : "classes"}
          title={
            stats.students.length
              ? "Không có học sinh trong nhóm này."
              : "Lớp chưa có học sinh."
          }
        />
      ) : (
        <>
          <div className="hidden @min-[54rem]:block">
            <Table className="tabular-nums">
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead>Học sinh</TableHead>
                  <TableHead>Lần đầu</TableHead>
                  <TableHead aria-sort="ascending">
                    Gần nhất <ArrowUp aria-hidden className="inline size-3.5" />
                  </TableHead>
                  <TableHead>Tốt nhất</TableHead>
                  {stats.bonusEnabled && <TableHead>Điểm cộng</TableHead>}
                  <TableHead>Thay đổi</TableHead>
                  <TableHead>Lượt ôn</TableHead>
                  <TableHead>Trạng thái</TableHead>
                  <TableHead>Lần nộp cuối</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((x) => (
                  <TableRow key={x.code}>
                    <TableCell className="min-w-28 whitespace-normal">
                      <strong>{x.name}</strong>
                      <p className="text-xs text-muted-foreground">{x.code}</p>
                    </TableCell>
                    <TableCell>{x.first ?? "—"}</TableCell>
                    <TableCell className="font-semibold">
                      {x.latest ?? "—"}
                    </TableCell>
                    <TableCell>{x.best ?? "—"}</TableCell>
                    {stats.bonusEnabled && (
                      <TableCell>
                        {x.bonus == null ? "—" : "+" + points(x.bonus)}
                      </TableCell>
                    )}
                    <TableCell>{progress(x)}</TableCell>
                    <TableCell>{x.attempts}</TableCell>
                    <TableCell>
                      <Status pupil={x} />
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {x.last ?? "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <ul className="min-w-0 divide-y border-t @min-[54rem]:hidden">
            {rows.map((x) => (
              <li key={x.code} className="grid gap-2 py-3 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0">
                    <strong>{x.name}</strong>{" "}
                    <span className="text-muted-foreground">· {x.code}</span>
                  </span>
                  <Status pupil={x} />
                </div>
                {x.completed && (
                  <>
                    <dl className="flex justify-between gap-1 rounded-lg bg-muted/60 px-2 py-2 tabular-nums">
                      {[
                        ["Lần đầu", x.first],
                        ["Gần nhất", x.latest],
                        ["Tốt nhất", x.best],
                        ...(stats.bonusEnabled
                          ? [
                              [
                                "Điểm cộng",
                                x.bonus == null ? "—" : "+" + points(x.bonus),
                              ],
                            ]
                          : []),
                      ].map(([label, value]) => (
                        <div
                          key={label}
                          className="grid grow gap-0.5 text-center"
                        >
                          <dt className="text-xs text-muted-foreground">
                            {label}
                          </dt>
                          <dd className="font-semibold">{value}</dd>
                        </div>
                      ))}
                    </dl>
                    <div className="flex flex-wrap justify-between gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      <span>
                        {x.attempts} lượt
                        {x.attempts > 1 &&
                          " · " +
                            (x.change === 0
                              ? "Không đổi"
                              : progress(x) + " điểm")}
                      </span>
                      <span>{x.last}</span>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}

export function PracticeStats({ base, id, back }: Props) {
  const path = base + "practice/" + id + "/stats/";
  const q = useQuery({ queryKey: [path], queryFn: () => api<Stats>(path) });
  if (q.isPending) return <p role="status">Đang tải thống kê…</p>;
  if (q.error) return <p role="alert">{q.error.message}</p>;
  const s = q.data!;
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
            Xuất Excel cả lớp
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Lượt hoàn thành", s.attempts],
          ["Đã hoàn thành", s.completed + " / " + s.totalStudents],
          ["TB điểm gần nhất", s.average == null ? "—" : s.average + " / 10"],
          ["Cần hỗ trợ (dưới 5)", s.students.filter(needsHelp).length],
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
      <Results key={path} stats={s} />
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
