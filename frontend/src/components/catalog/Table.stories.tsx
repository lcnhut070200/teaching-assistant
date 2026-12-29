import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  TableCaption,
} from "../ui/table";
const meta = {
  title: "UI/Table",
  parameters: { layout: "centered" },
  args: { caption: "Lịch báo giảng tuần 15", empty: false },
  render: ({ caption, empty }) => (
    <div className="w-md max-w-[85vw]">
      <Table>
        <TableCaption>{caption}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Tiết</TableHead>
            <TableHead scope="col">Lớp</TableHead>
            <TableHead scope="col">Nội dung</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {empty ? (
            <TableRow>
              <TableCell colSpan={3} className="text-center">
                Chưa có lịch dạy.
              </TableCell>
            </TableRow>
          ) : (
            [
              ["57", "4C1", "Unit 9 · Lesson 1"],
              ["58", "4C2", "Unit 9 · Lesson 2"],
            ].map((r) => (
              <TableRow key={r[0]}>
                {r.map((c) => (
                  <TableCell key={c}>{c}</TableCell>
                ))}
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  ),
} satisfies Meta<{ caption: string; empty: boolean }>;
export default meta;
export const Default: StoryObj<typeof meta> = { name: "Lịch dạy" };
export const Empty: StoryObj<typeof meta> = {
  name: "Bảng trống",
  args: { empty: true },
};
