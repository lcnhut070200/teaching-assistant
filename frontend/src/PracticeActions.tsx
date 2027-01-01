import { Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Textarea } from "./components/ui/textarea";
import { Label } from "./components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "./components/ui/dialog";
import { TaskShare } from "./TaskShare";
import type { SetItem } from "./Practice";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "./lib/api";
import { toast } from "./components/ui/toast";

export function PracticeActions({
  item,
  base,
  copy,
  compact = false,
  removed,
}: {
  item: SetItem;
  base: string;
  copy: () => void;
  compact?: boolean;
  removed: () => void;
}) {
  const [action, setAction] = useState<
    "delete" | "close" | "reopen" | "rename"
  >();
  const client = useQueryClient();
  const path = base + "practice/";
  const draft = item.status === "draft";
  const change = useMutation({
    mutationFn: (body: FormData) => api(path, body),
    onSuccess: (data) => {
      client.setQueryData([path], data);
      setAction(undefined);
      if (action === "delete") removed();
      toast.add({
        type: "success",
        title:
          action === "delete"
            ? "Đã xóa bộ đề."
            : action === "close"
              ? "Đã đóng bộ đề."
              : action === "rename"
                ? "Đã cập nhật thông tin."
                : "Đã mở lại bộ đề.",
      });
    },
  });
  const label =
    action === "delete"
      ? "Xóa bộ đề"
      : action === "close"
        ? "Đóng đề"
        : action === "rename"
          ? "Đổi tên"
          : "Mở lại bộ đề";
  return (
    <>
      {item.status === "published" && (
        <TaskShare
          kind="practice"
          base={base}
          code={item.classCode}
          id={item.id}
          title={item.title}
        />
      )}
      {!compact && !draft && (
        <Button variant="outline" onClick={() => setAction("rename")}>
          Đổi tên
        </Button>
      )}
      <Button variant="outline" onClick={copy}>
        <Copy aria-hidden />
        Soạn bản sao
      </Button>
      {!compact &&
        item.status === "closed" &&
        (!item.dueAt || Date.parse(item.dueAt) > Date.now()) && (
          <Button variant="outline" onClick={() => setAction("reopen")}>
            Mở lại bộ đề
          </Button>
        )}
      {(!compact || draft) && !item.attempts && (
        <Button variant="destructive" onClick={() => setAction("delete")}>
          Xóa
        </Button>
      )}
      {item.status === "published" && (
        <Button variant="destructive" onClick={() => setAction("close")}>
          Đóng đề
        </Button>
      )}
      <Dialog
        open={!!action}
        onOpenChange={(open) => {
          if (!open && !change.isPending) {
            change.reset();
            setAction(undefined);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{label}</DialogTitle>
            <DialogDescription className="wrap-anywhere">
              {item.title} · {draft ? "Bản nháp" : "Lớp " + item.classCode}.{" "}
              {action === "delete"
                ? "Bạn không thể hoàn tác sau khi xóa."
                : action === "close"
                  ? "Học sinh sẽ ngừng nộp bài. Kết quả cũ vẫn được giữ."
                  : action === "reopen"
                    ? "Học sinh sẽ được tiếp tục luyện tập."
                    : ""}
            </DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!action || change.isPending) return;
              const body = new FormData(e.currentTarget);
              body.set(draft ? "draftId" : "id", String(item.id));
              body.set("action", draft ? "deleteDraft" : action);
              change.mutate(body);
            }}
          >
            {action === "rename" && (
              <>
                <Label htmlFor="rename">Tên bộ đề</Label>
                <Input
                  id="rename"
                  name="title"
                  required
                  maxLength={200}
                  defaultValue={item.title}
                />
                <Label htmlFor="instructions">Hướng dẫn</Label>
                <Textarea
                  id="instructions"
                  name="instructions"
                  defaultValue={item.instructions}
                  maxLength={10000}
                />
              </>
            )}
            {change.error && <p role="alert">{change.error.message}</p>}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={change.isPending}
                onClick={() => {
                  setAction(undefined);
                  change.reset();
                }}
              >
                Hủy
              </Button>
              <Button
                type="submit"
                disabled={change.isPending}
                variant={
                  action === "delete" || action === "close"
                    ? "destructive"
                    : "default"
                }
              >
                {action === "rename" ? "Lưu thay đổi" : "Xác nhận"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
