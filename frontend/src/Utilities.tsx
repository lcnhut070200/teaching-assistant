import { CalendarDays, FileDown, FileText } from "lucide-react";
import { Button } from "./components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";

type Props = {
  grades: number[];
  readiness: Record<number, string | undefined>;
  onNavigate: (page: string) => void;
};
export function Utilities({ onNavigate, grades, readiness }: Props) {
  return (
    <section className="grid gap-5" aria-labelledby="utilities-heading">
      <div className="grid gap-4 sm:grid-cols-2">
        <Button
          variant="outline"
          className="h-auto justify-start gap-3 p-4 text-left whitespace-normal"
          onClick={() => onNavigate("files")}
        >
          <FileText aria-hidden className="size-5 text-primary" />
          <span>
            <strong className="block">PPCT và giáo án</strong>
            <span className="text-sm font-normal text-muted-foreground">
              Mở tài liệu theo khối và mẫu Word chung
            </span>
          </span>
        </Button>
        <Button
          variant="outline"
          className="h-auto justify-start gap-3 p-4 text-left whitespace-normal"
          onClick={() => onNavigate("timetable")}
        >
          <CalendarDays aria-hidden className="size-5 text-primary" />
          <span>
            <strong className="block">Thời khóa biểu</strong>
            <span className="text-sm font-normal text-muted-foreground">
              Xếp tiết dạy theo PPCT cho các lớp
            </span>
          </span>
        </Button>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileDown aria-hidden className="size-5 text-primary" /> Xuất file
            báo giảng
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          <p className="text-sm text-muted-foreground">
            Chọn tuần ở đầu trang. Mỗi khối có một tệp Word riêng. Có thể dùng
            mẫu mặc định hoặc mẫu của trường.
          </p>
          {grades.map((g) => (
            <p key={g} className="text-sm">
              Khối {g} · {readiness[g] || "Đủ tài liệu"}
            </p>
          ))}
          <div className="grid gap-3 sm:grid-cols-2">
            <Button variant="outline" onClick={() => onNavigate("week")}>
              Xem trước báo giảng
            </Button>
            <Button onClick={() => onNavigate("export")}>
              Mở xuất báo giảng
            </Button>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
