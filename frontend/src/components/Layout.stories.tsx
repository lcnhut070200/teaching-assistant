import { toast, Toaster } from "./ui/toast";
import { Field, FieldLabel } from "./ui/field";
import { useState } from "react";
import {
  CalendarDays,
  NotebookPen,
  ClipboardCheck,
  Check,
  FolderOpen,
} from "lucide-react";
import { AppLayout } from "./layout/AppLayout";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import { Textarea } from "./ui/textarea";
import { DataTable } from "./shared/DataTable";
import {
  Empty as EmptyPanel,
  EmptyHeader,
  EmptyTitle,
  EmptyMedia,
  EmptyContent,
} from "./ui/empty";
import {
  Dialog,
  DialogTrigger,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "./ui/dialog";

export default { title: "Core/Bố cục", parameters: { layout: "fullscreen" } };
const items = [
  { id: "plan", label: "Lịch báo giảng", icon: CalendarDays },
  { id: "note", label: "Ghi chú", icon: NotebookPen },
  { id: "history", label: "Bản đã duyệt", icon: ClipboardCheck },
];
const schedule = {
  "4C1": [
    "Thứ hai · Sáng · Tiết 3",
    "Thứ ba · Sáng · Tiết 3",
    "Thứ tư · Sáng · Tiết 2",
    "Thứ năm · Sáng · Tiết 1",
  ],
  "4C2": [
    "Thứ ba · Chiều · Tiết 1",
    "Thứ tư · Sáng · Tiết 4",
    "Thứ tư · Chiều · Tiết 2",
    "Thứ năm · Chiều · Tiết 2",
  ],
};
export function WeeklyPlan() {
  const [active, onSelect] = useState("plan");
  const [group, setGroup] = useState<keyof typeof schedule>("4C1");
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState("");

  return (
    <AppLayout
      navigation={{ items, active, onSelect }}
      actions={<Badge variant="secondary">Dữ liệu mẫu</Badge>}
    >
      <Toaster timeout={6000}>
        <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="mb-2 text-sm font-medium text-primary">
              Tiếng Anh 4 · 14 – 18/12/2026
            </p>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {items.find((item) => item.id === active)?.label} tuần 15
            </h1>
          </div>
          {active === "plan" && (
            <Select
              value={group}
              items={Object.keys(schedule).map((value) => ({
                value,
                label: "Lớp " + value,
              }))}
              onValueChange={(key) =>
                key && setGroup(key as keyof typeof schedule)
              }
            >
              <SelectTrigger aria-label="Lớp" className="w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {Object.keys(schedule).map((key) => (
                  <SelectItem value={key} key={key}>
                    Lớp {key}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        {active === "plan" && (
          <>
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <h2 className="font-semibold">Unit 9 · Our sports day</h2>
              <Badge variant="outline">4 tiết</Badge>
            </div>
            <DataTable
              caption={"Lịch dạy lớp " + group}
              rows={schedule[group].map((slot, i) => ({
                slot,
                period: 57 + i,
                lesson: [1, 2, 2, 3][i],
                activities: i % 2 ? "1 – 3" : "4 – 6",
              }))}
              rowKey={(r) => r.period}
              mobile="stack"
              columns={[
                {
                  accessorKey: "slot",
                  header: "Lịch dạy",
                  meta: { className: "whitespace-nowrap" },
                },
                { accessorKey: "period", header: "Tiết PPCT" },
                {
                  accessorKey: "lesson",
                  header: "Bài học",
                  cell: ({ row: { original: r } }) => (
                    <Badge variant="secondary">Lesson {r.lesson}</Badge>
                  ),
                },
                {
                  accessorKey: "activities",
                  header: "Hoạt động",
                  meta: { className: "whitespace-nowrap" },
                },
              ]}
            />
            <Button
              className="mt-5"
              variant="outline"
              onClick={() => onSelect("note")}
            >
              <NotebookPen />
              Ghi chú cho tuần này
            </Button>
          </>
        )}
        {active === "note" && (
          <Card className="p-6">
            <Field>
              <FieldLabel htmlFor="week-note">
                Ghi chú chung của khối
              </FieldLabel>
              <Textarea
                id="week-note"
                value={note}
                rows={4}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Nhập thay đổi lịch dạy…"
              />
            </Field>
            <div className="flex flex-wrap justify-between items-center gap-3">
              <p className="text-xs text-muted-foreground">
                Ghi chú mẫu sẽ mất khi tải lại trang.
              </p>
              <Dialog>
                <DialogTrigger
                  render={
                    <Button disabled={saved === note}>
                      <Check />
                      Lưu ghi chú
                    </Button>
                  }
                />
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Lưu ghi chú tuần 15?</DialogTitle>
                    <DialogDescription>
                      Thay đổi áp dụng cho cả lớp 4C1 và 4C2 trong bản thử.
                    </DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <DialogClose
                      render={<Button variant="outline">Hủy</Button>}
                    />
                    <DialogClose
                      render={
                        <Button
                          onClick={() => {
                            setSaved(note);
                            toast.add({
                              type: "success",
                              title: "Đã lưu ghi chú tạm thời",
                            });
                          }}
                        >
                          Lưu
                        </Button>
                      }
                    />
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>
          </Card>
        )}
        {active === "history" && (
          <Card>
            <EmptyPanel>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <FolderOpen aria-hidden />
                </EmptyMedia>
                <EmptyTitle>Chưa có báo giảng được duyệt</EmptyTitle>
              </EmptyHeader>
              <EmptyContent>
                <Button variant="outline" onClick={() => onSelect("plan")}>
                  Xem lịch báo giảng
                </Button>
              </EmptyContent>
            </EmptyPanel>
          </Card>
        )}
      </Toaster>
    </AppLayout>
  );
}
WeeklyPlan.storyName = "Báo giảng mẫu";
