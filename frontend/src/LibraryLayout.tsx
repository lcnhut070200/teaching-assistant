import { Section } from "./components/shared/Section";
import { ListFilter, ChevronRight } from "lucide-react";
import { SearchField, filterGrid } from "./components/layout/PageChrome";
import { FileDown, Upload, Plus, CalendarDays, Clock3 } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./components/ui/button";
import { Card, CardContent } from "./components/ui/card";
import { Badge } from "./components/ui/badge";

import { Choice } from "./Schedule";
import { PageHeader } from "./components/layout/PageChrome";

export function LibraryHeader({
  title,
  base,
  practice = false,
  onImport,
  onCreate,
}: {
  title: string;
  base: string;
  practice?: boolean;
  onImport: () => void;
  onCreate: () => void;
}) {
  return (
    <PageHeader
      breadcrumb={["Trang chủ", practice ? "Đề ôn tập" : "Đề thi"]}
      title={title}
      actions={
        <>
          <Button
            variant="outline"
            onClick={() =>
              (window.location.href = "/api/" + base + "assessments/template/")
            }
          >
            <FileDown aria-hidden /> Tải mẫu Word
          </Button>
          <Button onClick={onImport}>
            <Upload aria-hidden /> Nhập đề Word/PDF
          </Button>
          <Button variant="outline" onClick={onCreate}>
            <Plus aria-hidden />{" "}
            {practice ? "Tạo đề ôn tập" : "Soạn đề thủ công"}
          </Button>
        </>
      }
    />
  );
}

type Filters = {
  practice?: boolean;
  classes: string[];
  filterClass: string;
  setFilterClass: (code: string) => void;
  search: string;
  setSearch: (value: string) => void;
  status: number;
  setStatus: (value: number) => void;
  sort: number;
  setSort: (value: number) => void;
};
export function LibraryFilters({
  practice,
  classes,
  filterClass,
  setFilterClass,
  search,
  setSearch,
  status,
  setStatus,
  sort,
  setSort,
}: Filters) {
  const count = [filterClass, search, status].filter(Boolean).length;
  return (
    <>
      <Section
        title="Tìm và lọc đề"
        icon={ListFilter}
        className={filterGrid + " lg:grid-cols-4"}
      >
        <SearchField
          aria-label={practice ? "Tìm đề ôn" : "Tìm đề thi"}
          placeholder="Tìm theo tên đề…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <Choice
          className="w-full"
          label={practice ? "Lọc trạng thái ôn tập" : "Trạng thái"}
          options={[
            "Tất cả trạng thái",
            "Đang mở",
            "Bản nháp",
            "Đã đóng",
            practice ? "Hết hạn" : "Sắp diễn ra",
          ]}
          value={status}
          change={setStatus}
        />
        <Choice
          className="w-full"
          label={practice ? "Lọc lớp ôn tập" : "Lọc theo lớp"}
          options={["Tất cả lớp", ...classes.map((c) => "Lớp " + c)]}
          disabled={!classes.length}
          value={classes.indexOf(filterClass) + 1}
          change={(i) => setFilterClass(classes[i - 1] ?? "")}
        />
        <Choice
          className="w-full"
          label="Sắp xếp đề"
          options={[
            "Mới nhất",
            "Cũ nhất",
            "Tên A–Z",
            "Nhiều câu hỏi",
            "Tên Z–A",
            ...(practice ? [] : ["Sắp diễn ra"]),
          ]}
          value={sort}
          change={setSort}
        />
      </Section>
      {count > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>Đang lọc theo {count} tiêu chí</span>
          <Button
            variant="link"
            onClick={() => {
              setFilterClass("");
              setSearch("");
              setStatus(0);
            }}
          >
            Xóa tất cả bộ lọc
          </Button>
        </div>
      )}
    </>
  );
}

export function LibraryEntry({
  title,
  active,
  status,
  classCode,
  summary,
  schedule,
  onDetail,
  detailLabel = "Mở chi tiết",
  disabled,
  children,
}: {
  title: string;
  active: boolean;
  status: string;
  classCode?: string;
  summary: string;
  schedule: string;
  onDetail: () => void;
  detailLabel?: string;
  disabled?: boolean;
  children?: ReactNode;
}) {
  return (
    <Card>
      <CardContent className="grid min-w-0 gap-4">
        <div className="grid min-w-0 gap-2">
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Badge variant={active ? "default" : "secondary"}>{status}</Badge>
            <Badge variant="outline">
              {classCode ? "Lớp " + classCode : "Chưa giao"}
            </Badge>
            <Clock3 aria-hidden className="size-4" />
            {summary}
          </div>
          <h2 className="min-w-0">
            <Button
              variant="link"
              aria-label={detailLabel + " · " + title}
              title={detailLabel}
              disabled={disabled}
              className="max-w-full h-auto p-0 text-left text-xl font-semibold text-foreground whitespace-normal"
              onClick={onDetail}
            >
              <span className="wrap-anywhere">{title}</span>
              <ChevronRight aria-hidden className="size-5! text-primary" />
            </Button>
          </h2>
          <p className="text-sm text-muted-foreground">
            <CalendarDays className="mr-2 inline size-4" aria-hidden />
            {schedule}
          </p>
        </div>
        {children && <div className="flex flex-wrap gap-2">{children}</div>}
      </CardContent>
    </Card>
  );
}
