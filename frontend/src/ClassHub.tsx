import { SearchField, filterGrid } from "./components/layout/PageChrome";
import {
  Check,
  Layers,
  GraduationCap,
  Pencil,
  Trash2,
  BookOpen,
  Plus,
  Users,
} from "lucide-react";
import type { Year } from "./PlanForm";
import { ToggleGroup, ToggleGroupItem } from "./components/ui/toggle-group";
import { Button } from "./components/ui/button";
import { Badge } from "./components/ui/badge";
import { Card, CardContent, CardHeader } from "./components/ui/card";
import { Choice } from "./Schedule";
import { Notice } from "./Notice";

import { ClassEditor } from "./ClassEditor";
import { ClassAccess } from "./ClassAccess";
import { useState } from "react";
import { PageHeader } from "./components/layout/PageChrome";

type Props = {
  pendingSetup: boolean;
  config: Year;
  year: number;
  onNavigate: (page: string, classCode?: string) => void;
  onSetup: () => void;
};
export function ClassHub({
  pendingSetup,
  config,
  year,
  onNavigate,
  onSetup,
}: Props) {
  const classes = Object.keys(config.targets ?? {}).sort((a, b) =>
    a.localeCompare(b, "vi", { numeric: true }),
  );
  const [search, setSearch] = useState("");
  const [grade, setGrade] = useState("all");
  const [role, setRole] = useState(0);
  const [editing, setEditing] = useState<{ code: string; remove: boolean }>();
  const grades = [...new Set(classes.map((c) => c[0]))];
  const query = search.trim().toLocaleLowerCase("vi");
  const filtered = classes.filter(
    (c) =>
      [c, "lớp " + c, "khối " + c[0]].some((v) =>
        v.toLocaleLowerCase("vi").includes(query),
      ) &&
      (!role || (role === 1) === (c === config.homeroomClass)) &&
      (grade === "all" || c.startsWith(grade)),
  );
  const homerooms = classes.includes(config.homeroomClass ?? "") ? 1 : 0;
  const metrics = [
    [
      "Tổng số lớp",
      classes.length,
      "Đang hoạt động trong năm học",
      Layers,
      "bg-primary/5",
    ],
    [
      "Lớp chủ nhiệm",
      homerooms,
      "Điểm danh và theo dõi nề nếp",
      GraduationCap,
      "bg-accent/60",
    ],
    [
      "Lớp bộ môn",
      classes.length - homerooms,
      "Giao đề thi và ôn tập",
      BookOpen,
      "bg-[var(--classroom,var(--color-accent))]/40",
    ],
    [
      "Tổng học sinh",
      classes.reduce((sum, c) => sum + (config.studentCounts?.[c] ?? 0), 0),
      "Đang học tại các lớp",
      Users,
      "bg-secondary/50",
    ],
  ] as const;
  function resetFilters() {
    setSearch("");
    setGrade("all");
    setRole(0);
  }
  const edit = (code = "", remove = false) => {
    if (!config.year || pendingSetup) return onSetup();
    setEditing({ code, remove });
  };
  return (
    <section className="grid min-w-0 gap-5" aria-labelledby="class-list">
      <PageHeader
        id="class-list"
        breadcrumb={["Trang chủ", "Lớp học"]}
        title="Quản lý lớp học"
        actions={
          <>
            {config.year && (
              <Button variant="ghost" onClick={onSetup}>
                Chỉnh sửa danh sách lớp
              </Button>
            )}
            <Button onClick={() => edit()}>
              <Plus aria-hidden />
              {classes.length ? "Tạo lớp mới" : "Tạo lớp học"}
            </Button>
          </>
        }
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {metrics.map(([label, value, hint, Icon, tone], i) => (
          <Card key={label} className={tone}>
            <CardContent className="grid gap-2">
              <h2 className="flex items-center justify-between gap-1 text-sm font-semibold">
                <span>{label}</span>
                <Icon aria-hidden className="size-5 shrink-0 text-primary" />
              </h2>
              <p className="text-sm">
                <strong className="mr-2 text-3xl tabular-nums">{value}</strong>
                {i === 3 ? "học sinh" : "lớp"}
              </p>
              <p className="text-xs">{hint}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      {pendingSetup && (
        <Notice tone="warning" title="Bạn đang có thay đổi chưa lưu">
          <Button variant="link" onClick={onSetup}>
            Quay lại để lưu hoặc hủy thay đổi
          </Button>
        </Notice>
      )}
      {!classes.length ? (
        <Notice tone="info" title="Chưa có lớp học">
          {config.year
            ? "Chọn Tạo lớp học để thêm lớp vào năm học này."
            : "Chọn Tạo lớp học để thiết lập năm học và ngày bắt đầu tuần 1."}{" "}
          Bạn vẫn có thể soạn đề thi và đề ôn.
        </Notice>
      ) : (
        <>
          <Card className="min-w-0">
            <CardContent
              className={
                filterGrid +
                " sm:grid-cols-1 lg:grid-cols-[minmax(0,1fr)_auto_12rem]"
              }
            >
              <SearchField
                type="search"
                aria-label="Tìm lớp học"
                placeholder="Tìm theo tên lớp, khối hoặc mã lớp…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />

              <ToggleGroup
                aria-label="Vai trò"
                variant="outline"
                spacing={0}
                value={[String(role)]}
                onValueChange={([value]) => {
                  if (value !== undefined) setRole(Number(value));
                }}
              >
                {["Tất cả", "Chủ nhiệm", "Bộ môn"].map((name, i) => (
                  <ToggleGroupItem key={name} value={String(i)}>
                    {role === i && <Check aria-hidden />}
                    {name}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <Choice
                className="w-full"
                label="Khối"
                options={["Mọi khối", ...grades.map((g) => "Khối " + g)]}
                value={grades.indexOf(grade) + 1}
                change={(i) => setGrade(grades[i - 1] ?? "all")}
              />
            </CardContent>
          </Card>
          <div className="grid min-w-0 gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((c) => (
              <Card
                key={c}
                role="region"
                aria-label={"Thẻ lớp " + c}
                className="min-w-0"
              >
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <Badge
                      variant={
                        config.homeroomClass === c ? "default" : "secondary"
                      }
                    >
                      {config.homeroomClass === c ? "Chủ nhiệm" : "Bộ môn"} ·
                      Khối {c[0]}
                    </Badge>
                    <div className="flex">
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={pendingSetup}
                        aria-label={"Sửa lớp " + c}
                        title="Chỉnh sửa lớp"
                        onClick={() => edit(c)}
                      >
                        <Pencil aria-hidden />
                      </Button>
                      <Button
                        size="icon"
                        variant="destructive"
                        disabled={pendingSetup}
                        aria-label={"Xóa lớp " + c}
                        title="Xóa lớp"

                        onClick={() => edit(c, true)}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </div>
                  </div>
                  <div>
                    <h2>
                      <Button
                        variant="link"
                        className="max-w-full justify-start px-0"
                        onClick={() => onNavigate("students", c)}
                      >
                        Lớp {c}
                      </Button>
                    </h2>
                    <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
                      <Users className="size-4" aria-hidden />
                      {config.studentCounts?.[c] ?? 0} học sinh
                    </p>
                  </div>
                </CardHeader>
                <CardContent>
                  <ClassAccess year={year} code={c} />
                </CardContent>
                <CardContent className="mt-auto grid gap-2">
                  <Button size="lg" onClick={() => onNavigate("students", c)}>
                    <Users aria-hidden />
                    Quản lý học sinh
                  </Button>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant="outline"
                      onClick={() => onNavigate("assessments", c)}
                    >
                      Đề thi
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => onNavigate("practice", c)}
                    >
                      Ôn tập
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
          {!filtered.length && (
            <Notice title="Không tìm thấy lớp phù hợp" tone="info">
              <Button variant="link" onClick={resetFilters}>
                Xóa bộ lọc
              </Button>
            </Notice>
          )}
        </>
      )}
      {editing && (
        <ClassEditor
          config={config}
          year={year}
          {...editing}
          close={(saved) => {
            setEditing(undefined);
            if (saved) resetFilters();
          }}
        />
      )}
    </section>
  );
}
