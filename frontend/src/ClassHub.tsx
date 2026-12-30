import {
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  FileText,
  Plus,
  Users,
} from "lucide-react";
import type { Year } from "./PlanForm";
import { Button } from "./components/ui/button";
import { Badge } from "./components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";
import { Choice } from "./Schedule";
import { Notice } from "./Notice";
import { Input } from "./components/ui/input";
import { useState } from "react";

type Props = {
  config: Year;
  year: number;
  selectedClass: string;
  onClassChange: (code: string) => void;
  onNavigate: (page: string, classCode?: string) => void;
  onSetup: () => void;
};
export function ClassHub({
  config,
  year,
  selectedClass,
  onClassChange,
  onNavigate,
  onSetup,
}: Props) {
  const classes = Object.keys(config.targets ?? {}).sort((a, b) =>
    a.localeCompare(b, "vi", { numeric: true }),
  );
  const [search, setSearch] = useState("");
  const [grade, setGrade] = useState("all");
  const [role, setRole] = useState(0);
  const filtered = classes.filter(
    (c) =>
      c.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()) &&
      (!role || (role === 1) === (c === config.homeroomClass)) &&
      (grade === "all" || c.startsWith(grade)),
  );
  if (!classes.length)
    return (
      <Notice tone="info" title="Chưa có lớp học">
        <p>Tạo lớp để quản lý học sinh, PPCT và thời khóa biểu.</p>
        <Button onClick={onSetup}>
          <Plus aria-hidden /> Tạo lớp học
        </Button>
      </Notice>
    );
  const code = classes.includes(selectedClass) ? selectedClass : "";
  if (!code)
    return (
      <section className="grid gap-5" aria-labelledby="class-list">
        <div className="flex flex-wrap gap-3 justify-between items-center">
          <div>
            <h1 id="class-list" className="text-2xl font-semibold">
              Lớp học
            </h1>
            <p className="text-muted-foreground">
              Năm học {year}–{year + 1} · {classes.length} lớp ·{" "}
              {classes.reduce(
                (n, c) => n + (config.studentCounts?.[c] ?? 0),
                0,
              )}{" "}
              học sinh
            </p>
          </div>
          <div className="flex gap-2 flex-wrap">
            <Button variant="outline" onClick={onSetup}>
              Chỉnh sửa danh sách lớp
            </Button>
            <Button onClick={onSetup}>
              <Plus aria-hidden />
              Thêm lớp
            </Button>
          </div>
        </div>

        <div className="grid gap-3 items-end sm:grid-cols-3">
          <Input
            aria-label="Tìm lớp học"
            placeholder="Tìm lớp học"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Choice
            label="Khối"
            options={[
              "Tất cả khối",
              "Khối 1",
              "Khối 2",
              "Khối 3",
              "Khối 4",
              "Khối 5",
            ]}
            value={grade === "all" ? 0 : Number(grade)}
            change={(i) => setGrade(i ? String(i) : "all")}
          />
          <Choice
            label="Vai trò"
            options={["Tất cả vai trò", "Chủ nhiệm", "Bộ môn"]}
            value={role}
            change={setRole}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((c) => (
            <Card
              key={c}
              className="relative min-w-0 hover:ring-primary focus-within:ring-primary"
            >
              <CardHeader>
                <CardTitle className="flex justify-between">
                  <Button
                    variant="link"
                    className="relative z-10 h-auto p-0 text-left cursor-pointer wrap-anywhere"
                    onClick={() => onClassChange(c)}
                  >
                    Lớp {c}
                  </Button>
                  <Badge
                    variant={
                      config.homeroomClass === c ? "default" : "secondary"
                    }
                  >
                    {config.homeroomClass === c ? "Chủ nhiệm" : "Bộ môn"}
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-muted-foreground">
                  {config.studentCounts?.[c] ?? 0} học sinh
                </p>
              </CardContent>
            </Card>
          ))}
        </div>

        {!filtered.length && (
          <Notice title="Không tìm thấy lớp phù hợp" tone="info">
            <Button
              variant="link"
              onClick={() => {
                setSearch("");
                setGrade("all");
                setRole(0);
              }}
            >
              Xóa bộ lọc
            </Button>
          </Notice>
        )}
      </section>
    );
  const actions = [
    [
      "students",
      "Học sinh",
      "Nhập Excel, quản lý danh sách và liên kết riêng",
      Users,
    ],
    [
      "files",
      "PPCT",
      "Tải phân phối chương trình và giáo án theo khối",
      FileText,
    ],
    [
      "timetable",
      "Thời khóa biểu",
      "Nhập số tiết PPCT và xếp lịch dạy",
      CalendarDays,
    ],
    ["assessments", "Đề thi", "Tạo, mở và theo dõi đề của lớp", ClipboardCheck],
    ["practice", "Ôn tập", "Giao đề luyện tập nhiều lượt", BookOpen],
    ["results", "Kết quả", "Xem điểm và xuất kết quả của lớp", ClipboardCheck],
  ] as const;
  return (
    <section className="grid gap-5" aria-labelledby="class-hub-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 id="class-hub-heading" className="text-2xl font-semibold">
            Lớp {code}
          </h1>
          <p className="text-muted-foreground">
            <Button
              variant="link"
              className="px-0"
              onClick={() => onClassChange("")}
            >
              Quay lại danh sách lớp
            </Button>
          </p>
        </div>
        <Choice
          label="Lớp học"
          options={classes.map((c) => "Lớp " + c)}
          value={classes.indexOf(code)}
          change={(i) => onClassChange(classes[i])}
        />
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Lớp {code} · {config.studentCounts?.[code] ?? 0} học sinh
            <Badge
              variant={config.homeroomClass === code ? "default" : "secondary"}
            >
              {config.homeroomClass === code ? "Chủ nhiệm" : "Bộ môn"}
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {actions.map(([id, title, detail, Icon]) => (
            <Button
              key={id}
              variant="outline"
              className="h-auto min-h-24 justify-start gap-3 whitespace-normal p-4 text-left"
              onClick={() => onNavigate(id, code)}
            >
              <Icon aria-hidden />
              <span>
                <strong className="block">{title}</strong>
                <span className="text-xs text-muted-foreground">{detail}</span>
              </span>
            </Button>
          ))}
        </CardContent>
      </Card>
      <Button variant="link" className="justify-start px-0" onClick={onSetup}>
        Cập nhật danh sách lớp và vai trò
      </Button>
    </section>
  );
}
