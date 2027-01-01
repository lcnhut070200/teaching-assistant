import type { ReactNode } from "react";
import { cn } from "./lib/utils";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
} from "./components/ui/table";

export const names = [
  "Thứ hai",
  "Thứ ba",
  "Thứ tư",
  "Thứ năm",
  "Thứ sáu",
  "Thứ bảy",
  "Chủ nhật",
];
export const sessions = ["Sáng", "Chiều"];
export const periods = [1, 2, 3, 4, 5];

export function TimetableToolbar({
  week,
  children,
}: {
  week?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      data-slot="timetable-toolbar"
      className="flex min-w-0 flex-wrap items-center justify-between gap-3 lg:flex-nowrap"
    >
      {week}
      <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:[&>button]:grow max-xl:[&>button]:px-2 lg:shrink-0">
        {children}
      </div>
    </div>
  );
}

export function TimetableGrid({
  columns,
  title = "Thời khóa biểu",
  today,
  subtitle,
  cell,
}: {
  columns: number[];
  title?: string;
  today?: number;
  subtitle: (day: number) => ReactNode;
  cell: (day: number, session: number, period: number) => ReactNode;
}) {
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border">
      <Table aria-label={title} className="table-fixed text-center">
        <TableHeader className="bg-muted/50">
          <TableRow>
            <TableHead scope="col" className="w-16 text-center">
              Tiết
            </TableHead>
            {columns.map((d) => (
              <TableHead
                key={d}
                scope="col"
                className={cn(
                  "border-l px-1 py-2 text-center whitespace-normal",
                  today === d && "bg-primary/10 text-primary",
                )}
              >
                {names[d]}
                {subtitle(d)}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        {sessions.map((session, s) => (
          <TableBody key={session}>
            <TableRow>
              <TableHead
                scope="rowgroup"
                colSpan={columns.length + 1}
                className="h-7 bg-muted px-3 text-xs"
              >
                {session}
              </TableHead>
            </TableRow>
            {periods.map((p) => (
              <TableRow key={p}>
                <TableHead scope="row" className="text-center">
                  {p}
                </TableHead>
                {columns.map((d) => cell(d, s, p))}
              </TableRow>
            ))}
          </TableBody>
        ))}
      </Table>
    </div>
  );
}
