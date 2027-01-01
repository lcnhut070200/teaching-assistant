import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ClipboardCheck } from "lucide-react";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./components/ui/table";
import { Badge } from "./components/ui/badge";
import { Notice } from "./Notice";

type State = "submitted" | "changed" | "exported" | "outdated";
type Props = {
  disabled: boolean;
  base: string;
  year: number;
  grades: number[];
  week: number;
  choose: (week: number) => void;
};

const labels: Record<State, string> = {
  submitted: "Đã nộp",
  changed: "Đã thay đổi",
  exported: "Đã xuất",
  outdated: "Bản cũ",
};

const colors: Record<State, string> = {
  submitted: "bg-success-surface text-success border-success-border",
  changed: "bg-warning-surface text-warning border-warning-border",
  exported: "bg-info-surface text-info border-info-border",
  outdated: "text-muted-foreground",
};

export function SubmissionOverview({
  disabled,
  base,
  year,
  grades,
  week,
  choose,
}: Props) {
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: [base + "submissions/"],
    queryFn: () =>
      api<{ weeks: Record<string, Record<string, State>> }>(
        base + "submissions/",
      ),
    enabled: open,
    staleTime: 0,
  });
  const weeks = Array.from({ length: 35 }, (_, index) => index + 1);
  const status = (weekNumber: number, grade: number): State | undefined =>
    query.data?.weeks[String(weekNumber)]?.[String(grade)];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button disabled={disabled} type="button" variant="outline">
            <ClipboardCheck aria-hidden />
            Tổng quan năm học
          </Button>
        }
      />
      <DialogContent
        mobileFull
        className="max-h-[92dvh] sm:max-w-3xl grid-cols-[minmax(0,1fr)] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle>
            Tổng quan báo giảng năm học {year}–{year + 1}
          </DialogTitle>
          <DialogDescription>
            Chọn tuần để mở bước xuất Word. “Đã thay đổi” nghĩa là dữ liệu hiện
            tại khác với bản đã nộp.
          </DialogDescription>
        </DialogHeader>
        {query.isPending ? (
          <p role="status">Đang tải tổng quan…</p>
        ) : query.isError ? (
          <Notice tone="error" title="Không tải được tổng quan">
            <Button
              type="button"
              variant="outline"
              onClick={() => query.refetch()}
            >
              Thử lại
            </Button>
          </Notice>
        ) : (
          <>
            <div
              className="flex flex-wrap gap-2 text-xs"
              aria-label="Chú thích trạng thái"
            >
              {(Object.keys(labels) as State[]).map((key) => (
                <span key={key} className="inline-flex items-center gap-1">
                  <Badge variant="outline" className={colors[key]}>
                    {labels[key]}
                  </Badge>
                </span>
              ))}
              <span className="inline-flex items-center gap-1">
                <Badge variant="outline">Chưa xuất</Badge>
              </span>
            </div>
            <div className="min-h-0 min-w-0 [&>div]:max-h-[55dvh]">
              <Table aria-label="Tổng quan báo giảng" className="min-w-max">
                <TableHeader className="sticky top-0 z-20 bg-background">
                  <TableRow>
                    <TableHead className="sticky left-0 z-10 bg-background">
                      Tuần
                    </TableHead>
                    {grades.map((grade) => (
                      <TableHead key={grade} className="text-center">
                        Khối {grade}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {weeks.map((weekNumber) => (
                    <TableRow
                      key={weekNumber}
                      data-state={weekNumber === week ? "selected" : undefined}
                    >
                      <TableHead className="sticky left-0 z-10 bg-background">
                        <Button
                          type="button"
                          variant={weekNumber === week ? "default" : "ghost"}
                          className="h-8 px-2"
                          onClick={() => {
                            choose(weekNumber);
                            setOpen(false);
                          }}
                        >
                          Tuần {weekNumber}
                        </Button>
                      </TableHead>
                      {grades.map((grade) => {
                        const current = status(weekNumber, grade);
                        return (
                          <TableCell key={grade} className="text-center">
                            {current ? (
                              <Badge
                                variant="outline"
                                className={colors[current]}
                              >
                                {labels[current]}
                              </Badge>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                Chưa xuất
                              </span>
                            )}
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
