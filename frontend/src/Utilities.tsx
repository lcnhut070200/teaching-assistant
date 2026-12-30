import { FileDown, FileText, Gamepad2, Shuffle } from "lucide-react";
import { Button } from "./components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";

type Props = { onNavigate: (page: string) => void };
export function Utilities({ onNavigate }: Props) {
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
              Chọn lớp, tuần và mẫu Word để tạo file báo giảng.
            </p>
            <Button onClick={() => onNavigate("export")}>
              Mở xuất báo giảng
            </Button>
          </CardContent>
        </Card>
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
            <Button variant="outline" onClick={() => onNavigate("homeroom")}>
              Mở Chủ nhiệm
            </Button>
          </CardContent>
        </Card>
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
