import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { DataTable, type DataColumn } from "./shared/DataTable";

import { Tabs, TabsList, TabsTrigger, TabsContent } from "./ui/tabs";
import { Badge } from "./ui/badge";

export default { title: "Core/Hiển thị dữ liệu" } satisfies Meta;

const lessons = [
  { period: 57, lesson: 1, activities: "4 – 6" },
  { period: 58, lesson: 2, activities: "1 – 3" },
  { period: 59, lesson: 2, activities: "4 – 6" },
  { period: 60, lesson: 3, activities: "1 – 3" },
];
type Lesson = (typeof lessons)[number];
const columns: DataColumn<Lesson>[] = [
  {
    accessorKey: "period",
    header: "Tiết PPCT",
    meta: { className: "w-28 tabular-nums" },
  },
  {
    id: "unit",
    accessorFn: () => "Unit 9 · Our sports day",
    header: "Tên bài",
    meta: { className: "min-w-36" },
  },
  {
    accessorKey: "lesson",
    header: "Bài học",
    cell: ({ row: { original: row } }) => (
      <Badge variant="secondary">Lesson {row.lesson}</Badge>
    ),
  },
  {
    accessorKey: "activities",
    header: "Hoạt động",
    meta: { className: "whitespace-nowrap" },
  },
];
const pageSize = 2;

function ReportRows({ empty = false, stack = false, tools = false }) {
  const rows = empty ? [] : lessons;
  return (
    <div className="grid max-w-3xl gap-4">
      <DataTable
        mobile={stack ? "stack" : "scroll"}
        caption={empty ? "Tuần 16" : "Tuần 15"}
        rows={rows}
        pageSize={pageSize}
        tools={tools}
        columns={columns}
        rowKey={(row) => row.period}
        emptyMessage="Chưa có giáo án cho tuần này."
      />
    </div>
  );
}

export const Weekly: StoryObj = {
  name: "Bảng và phân trang",
  render: () => <ReportRows />,
  play: async ({ canvas, userEvent }) => {
    const prev = canvas.getByRole("button", { name: "Trang trước" });
    const next = canvas.getByRole("button", { name: "Trang sau" });
    await expect(prev).toBeDisabled();
    await userEvent.click(next);
    await expect(canvas.getByRole("cell", { name: "60" })).toBeVisible();
    await expect(next).toBeDisabled();
    await userEvent.click(prev);
    await expect(canvas.getByRole("cell", { name: "57" })).toBeVisible();
  },
};
export const Stacked: StoryObj = {
  name: "Xếp dọc trên điện thoại",
  render: () => (
    <div className="max-w-sm">
      <ReportRows stack />
    </div>
  ),
};
export const Empty: StoryObj = {
  name: "Bảng trống",
  render: () => <ReportRows empty />,
};
export const Weeks: StoryObj = {
  name: "Chuyển tuần bằng phím mũi tên",
  render: () => (
    <Tabs defaultValue="15">
      <TabsList activateOnFocus aria-label="Tuần học">
        <TabsTrigger value="15">Tuần 15</TabsTrigger>
        <TabsTrigger value="16">Tuần 16</TabsTrigger>
      </TabsList>
      <TabsContent value="15">
        <ReportRows />
      </TabsContent>
      <TabsContent value="16">
        <ReportRows empty />
      </TabsContent>
    </Tabs>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("tab", { name: "Tuần 15" }));
    await userEvent.keyboard("{ArrowRight}");
    await expect(
      await canvas.findByText("Chưa có giáo án cho tuần này."),
    ).toBeVisible();
    await userEvent.keyboard("{Home}");
    await expect(await canvas.findByRole("cell", { name: "57" })).toBeVisible();
  },
};

export const Interactive: StoryObj = {
  name: "Tìm kiếm, sắp xếp và chọn dòng",
  render: () => <ReportRows tools />,
};
