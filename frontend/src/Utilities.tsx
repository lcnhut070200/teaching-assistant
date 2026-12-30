import { FileDown, FileText, Shuffle } from "lucide-react";
import { Button } from "./components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";

type Props = {
  room?: string;
  grades: number[];
  readiness: Record<number, string | undefined>;
  onNavigate: (page: string) => void;
};
export function Utilities({ onNavigate, room, grades, readiness }: Props) {
  return (
    <section className="grid gap-5" aria-labelledby="utilities-heading">
      <div>
        <h1 id="utilities-heading" className="text-2xl font-semibold">
          Tiện ích
        </h1>
        <p className="text-muted-foreground">
          Các công cụ hỗ trợ giáo viên trong công việc hàng ngày.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>
              <FileDown aria-hidden /> Xuất file báo giảng
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            <p className="text-sm text-muted-foreground">
              Chọn tuần ở trên. Mỗi khối có một tệp Word riêng. Có thể dùng mẫu
              mặc định hoặc mẫu của trường.
            </p>
            {grades.map((g) => (
              <p key={g} className="text-sm">
                Khối {g} · {readiness[g] || "Đủ tài liệu"}
              </p>
            ))}
            <Button variant="outline" onClick={() => onNavigate("week")}>
              Xem trước báo giảng
            </Button>
            <Button onClick={() => onNavigate("export")}>
              Mở xuất báo giảng
            </Button>
          </CardContent>
        </Card>
        {room && (
          <Card>
            <CardHeader>
              <CardTitle>
                <Shuffle aria-hidden /> Gọi học sinh
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Công cụ chọn học sinh ngẫu nhiên theo lớp.
              </p>
              <Button variant="outline" onClick={() => onNavigate("picker")}>
                Mở lớp {room}
              </Button>
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader>
            <CardTitle>
              <FileText aria-hidden /> Tài liệu
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Tải PPCT, giáo án và mẫu Word dùng cho báo giảng.
            </p>
            <Button variant="outline" onClick={() => onNavigate("files")}>
              Mở tài liệu
            </Button>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
