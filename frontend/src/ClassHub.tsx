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

type Props = {
  config: Year;
  year: number;
  selectedClass: string;
  onClassChange: (code: string) => void;
  onNavigate: (page: string) => void;
  onSetup: () => void;
};
export function ClassHub({
  config,
  selectedClass,
  onClassChange,
  onNavigate,
  onSetup,
}: Props) {
  const classes = Object.keys(config.targets ?? {}).sort((a, b) =>
    a.localeCompare(b, "vi", { numeric: true }),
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
  const code = classes.includes(selectedClass) ? selectedClass : classes[0];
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
            Lớp học
          </h1>
          <p className="text-muted-foreground">
            Quản lý lớp, học sinh và các hoạt động giảng dạy.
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
            Lớp {code}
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
              onClick={() => onNavigate(id)}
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
