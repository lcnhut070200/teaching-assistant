import { EmptyState } from "./EmptyState";
import { useMemo, type Key, type ReactNode } from "react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Settings2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  Table,
  TableCaption,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "../ui/table";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Label } from "../ui/label";
import { Input } from "../ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
} from "../ui/pagination";
import { cn } from "../../lib/utils";

export type DataColumn<T> = ColumnDef<T> & {
  header: string;
  meta?: { className?: string };
};
type Props<T> = {
  caption: string;
  columns: DataColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => Key;
  emptyMessage?: ReactNode;
  mobile?: "scroll" | "stack";
  pageSize?: number;
  tools?: boolean;
};

export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  emptyMessage = "Chưa có dữ liệu.",
  mobile = "scroll",
  pageSize,
  tools = false,
}: Props<T>) {
  const data = useMemo(() => [...rows], [rows]);
  const table = useReactTable({
    data,
    columns,
    getRowId: (row) => String(rowKey(row)),
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: pageSize ? getPaginationRowModel() : undefined,
    initialState: { pagination: { pageIndex: 0, pageSize: pageSize ?? 10 } },
    enableSorting: tools,
    enableRowSelection: tools,
  });
  const visibleRows = table.getRowModel().rows;
  const stacked = mobile === "stack" && !tools && visibleRows.length > 0;
  const visibleCount = table.getVisibleLeafColumns().length;
  const selected = table.getSelectedRowModel().rows.length;
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3">
      {tools && (
        <div className="flex items-center gap-2">
          <Input
            type="search"
            className="min-w-0 max-w-xs"
            aria-label={"Tìm trong " + caption}
            placeholder="Tìm kiếm…"
            value={table.getState().globalFilter ?? ""}
            onChange={(e) => table.setGlobalFilter(e.target.value)}
          />
          <Popover>
            <PopoverTrigger
              render={
                <Button type="button" variant="outline" className="ml-auto">
                  <Settings2 data-icon="inline-start" />
                  Cột
                </Button>
              }
            />
            <PopoverContent
              align="end"
              aria-label="Cột hiển thị"
              className="w-48"
            >
              {table.getAllLeafColumns().map((col) => (
                <Label key={col.id}>
                  <Checkbox
                    checked={col.getIsVisible()}
                    disabled={
                      !col.getCanHide() ||
                      (visibleCount === 1 && col.getIsVisible())
                    }
                    onCheckedChange={(v) => col.toggleVisibility(v === true)}
                  />
                  {col.columnDef.header as string}
                </Label>
              ))}
            </PopoverContent>
          </Popover>
        </div>
      )}
      <div
        className="@container min-w-0 max-w-full overflow-x-auto [&>[data-slot=table-container]]:overflow-visible rounded-xl border"
        role="region"
        aria-label={caption}
        tabIndex={0}
      >
        <Table className="text-left">
          <TableCaption className="sr-only">{caption}</TableCaption>
          <TableHeader className={cn(stacked && "@max-xl:sr-only")}>
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id}>
                {tools && (
                  <TableHead className="min-w-10 w-10">
                    <Checkbox
                      aria-label="Chọn cả trang"
                      disabled={!visibleRows.length}
                      checked={table.getIsAllPageRowsSelected()}
                      indeterminate={
                        table.getIsSomePageRowsSelected() &&
                        !table.getIsAllPageRowsSelected()
                      }
                      onCheckedChange={(v) =>
                        table.toggleAllPageRowsSelected(v === true)
                      }
                    />
                  </TableHead>
                )}
                {group.headers.map((header) => {
                  const col = header.column;
                  const sorted = col.getIsSorted();
                  const Icon =
                    sorted === "asc"
                      ? ArrowUp
                      : sorted === "desc"
                        ? ArrowDown
                        : ArrowUpDown;
                  const label = flexRender(
                    col.columnDef.header,
                    header.getContext(),
                  );
                  return (
                    <TableHead
                      key={header.id}
                      scope="col"
                      aria-sort={
                        sorted === "asc"
                          ? "ascending"
                          : sorted === "desc"
                            ? "descending"
                            : undefined
                      }
                    >
                      {col.getCanSort() ? (
                        <Button
                          type="button"
                          variant="ghost"
                          className="-ml-2"
                          onClick={col.getToggleSortingHandler()}
                        >
                          {label}
                          <Icon data-icon="inline-end" />
                        </Button>
                      ) : (
                        label
                      )}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {!visibleRows.length && (
              <TableRow>
                <TableCell
                  colSpan={visibleCount + Number(tools)}
                  className="h-24 whitespace-normal text-center text-muted-foreground"
                >
                  <EmptyState
                    compact
                    kind={table.getState().globalFilter ? "filter" : "other"}
                    title={
                      table.getState().globalFilter
                        ? "Không tìm thấy kết quả."
                        : emptyMessage
                    }
                  >
                    {table.getState().globalFilter && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => table.setGlobalFilter("")}
                      >
                        Xóa tìm kiếm
                      </Button>
                    )}
                  </EmptyState>
                </TableCell>
              </TableRow>
            )}
            {visibleRows.map((row) => (
              <TableRow
                key={row.id}
                data-state={row.getIsSelected() ? "selected" : undefined}
                className={cn(stacked && "@max-xl:grid @max-xl:py-2")}
              >
                {tools && (
                  <TableCell>
                    <Checkbox
                      aria-label={"Chọn dòng " + row.id}
                      checked={row.getIsSelected()}
                      onCheckedChange={(v) => row.toggleSelected(v === true)}
                    />
                  </TableCell>
                )}
                {row.getVisibleCells().map((cell) => (
                  <TableCell
                    key={cell.id}
                    className={cn(
                      "whitespace-normal wrap-break-word",
                      (cell.column.columnDef.meta as DataColumn<T>["meta"])
                        ?.className,
                      stacked &&
                        "@max-xl:flex @max-xl:justify-between @max-xl:gap-3 @max-xl:py-1.5 @max-xl:w-auto @max-xl:whitespace-normal",
                    )}
                  >
                    {stacked && (
                      <span
                        aria-hidden
                        className="hidden @max-xl:block shrink-0 text-muted-foreground"
                      >
                        {cell.column.columnDef.header as string}
                      </span>
                    )}
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {(tools || table.getPageCount() > 1) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {tools && (
            <span role="status" className="text-sm text-muted-foreground">
              Đã chọn {selected} / {data.length}
            </span>
          )}
          {pageSize && table.getPageCount() > 1 && (
            <Pagination aria-label="Phân trang" className="mx-0 ml-auto w-auto">
              <PaginationContent>
                <PaginationItem>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Trang trước"
                    onClick={() => table.previousPage()}
                    disabled={!table.getCanPreviousPage()}
                  >
                    <ChevronLeft />
                  </Button>
                </PaginationItem>
                <PaginationItem>
                  <span
                    role="status"
                    aria-atomic="true"
                    className="px-2 text-sm tabular-nums"
                  >
                    Trang {table.getState().pagination.pageIndex + 1} /{" "}
                    {table.getPageCount()}
                  </span>
                </PaginationItem>
                <PaginationItem>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Trang sau"
                    onClick={() => table.nextPage()}
                    disabled={!table.getCanNextPage()}
                  >
                    <ChevronRight />
                  </Button>
                </PaginationItem>
              </PaginationContent>
            </Pagination>
          )}
        </div>
      )}
    </div>
  );
}
