import { Section } from "./components/shared/Section";
import { ListFilter } from "lucide-react";
import { ArchiveList, type ArchiveEntry } from "./ClassArchive";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./components/ui/tabs";
import { pageTabs } from "./components/layout/PageChrome";
import { EmptyState } from "./components/shared/EmptyState";
import { HelpPanel } from "./HelpCenter";
import { SearchField, filterGrid } from "./components/layout/PageChrome";
import {
  Check,
  Layers,
  GraduationCap,
  Pencil,
  Archive,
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
import { TaskShare } from "./TaskShare";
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
  const [tab, setTab] = useState("active");
  const archives = config.archives ?? [];
  const [editing, setEditing] = useState<{
    code: string;
    remove: boolean;
    archive?: ArchiveEntry;
  }>();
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
    ["Tổng số lớp", classes.length, "Đang hoạt động trong năm học", Layers],
    ["Lớp chủ nhiệm", homerooms, "Điểm danh và theo dõi nề nếp", GraduationCap],
    [
      "Lớp bộ môn",
      classes.length - homerooms,
      "Giao đề thi và ôn tập",
      BookOpen,
    ],
    [
      "Tổng học sinh",
      classes.reduce((sum, c) => sum + (config.studentCounts?.[c] ?? 0), 0),
      "Đang học tại các lớp",
      Users,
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
            {(classes.length > 0 || tab === "archive") && (
              <Button onClick={() => edit()}>
                <Plus aria-hidden />
                Tạo lớp mới
              </Button>
            )}
          </>
        }
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {metrics.map(([label, value, hint, Icon], i) => (
          <Card key={label}>
            <CardContent className="grid gap-2">
              <h2 className="flex items-center justify-between gap-1 text-sm font-semibold">
                <span>{label}</span>
                <Icon aria-hidden className="size-5 shrink-0 text-primary" />
              </h2>
              <p className="text-sm">
                <strong className="mr-2 text-3xl tabular-nums">{value}</strong>
                {i === 3 ? "học sinh" : "lớp"}
              </p>
              <p className="text-xs text-muted-foreground">{hint}</p>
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
      <Tabs
        value={tab}
        onValueChange={(value) => setTab(String(value))}
        className="min-w-0 gap-4"
      >
        <TabsList
          aria-label="Trạng thái lớp"
          className={pageTabs + " grid-cols-2"}
        >
          <TabsTrigger value="active">
            Đang hoạt động ({classes.length})
          </TabsTrigger>
          <TabsTrigger value="archive">
            Đã lưu trữ ({archives.length})
          </TabsTrigger>
        </TabsList>
        <TabsContent
          value="active"
          className="grid min-w-0 gap-4 [&[hidden]]:hidden"
        >
          {!classes.length ? (
            <EmptyState
              kind="classes"
              title="Chưa có lớp học"
              description={
                config.year
                  ? "Thêm lớp vào năm học này để quản lý học sinh và giao bài."
                  : "Thiết lập ngày bắt đầu tuần 1 và tạo lớp đầu tiên. Thầy cô vẫn có thể soạn đề trước khi tạo lớp."
              }
              help={
                <HelpPanel
                  inline
                  topic={config.year ? "classes" : "settings"}
                />
              }
            >
              <Button onClick={() => edit()}>
                <Plus aria-hidden />
                {config.year ? "Tạo lớp học" : "Thiết lập năm học"}
              </Button>
            </EmptyState>
          ) : (
            <>
              <Section
                title="Tìm và lọc lớp"
                icon={ListFilter}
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
              </Section>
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
                          className="h-6 text-sm font-bold"
                          variant={
                            config.homeroomClass === c ? "default" : "secondary"
                          }
                        >
                          {config.homeroomClass === c ? "Chủ nhiệm" : "Bộ môn"}{" "}
                          · Khối {c[0]}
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
                            aria-label={"Lưu trữ lớp " + c}
                            title="Lưu trữ lớp"

                            onClick={() => edit(c, true)}
                          >
                            <Archive aria-hidden />
                          </Button>
                        </div>
                      </div>
                      <div>
                        <h2>
                          <Button
                            variant="link"
                            className="max-w-full justify-start px-0 text-xl font-bold"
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
                    <CardContent className="mt-auto grid gap-2">
                      <TaskShare
                        kind="class"
                        code={c}
                        base={"years/" + year + "/"}
                        title={"Lớp " + c}
                      />
                      <Button
                        size="lg"
                        onClick={() => onNavigate("students", c)}
                      >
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
                <EmptyState
                  kind="filter"
                  title="Không tìm thấy lớp phù hợp"
                  description="Thử đổi tên lớp, khối hoặc vai trò."
                >
                  <Button variant="outline" onClick={resetFilters}>
                    Xóa bộ lọc
                  </Button>
                </EmptyState>
              )}
            </>
          )}
        </TabsContent>
        <TabsContent value="archive">
          <ArchiveList
            items={archives}
            open={(archive) => setEditing({ code: "", remove: false, archive })}
          />
        </TabsContent>
      </Tabs>
      {editing && (
        <ClassEditor
          config={config}
          year={year}
          blocked={pendingSetup}
          {...editing}
          close={(saved) => {
            setEditing(undefined);
            if (saved) {
              resetFilters();
              setTab("active");
            }
          }}
        />
      )}
    </section>
  );
}
