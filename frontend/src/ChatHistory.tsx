import { EmptyState } from "./components/shared/EmptyState";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { History, Pencil, Trash2 } from "lucide-react";
import type { Conversation } from "./Assistant";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./components/ui/dialog";

type Archive = { items: { id: number; title: string; created: string }[] };
type Options = {
  base: string;
  busy: boolean;
  history: Conversation;
  restore: (turns: Conversation) => void;
};

export default function ChatHistory({ base, busy, history, restore }: Options) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [edit, setEdit] = useState<number>();
  const path = base + "chat/archive/";
  const client = useQueryClient();
  const query = useQuery({
    queryKey: [path],
    queryFn: () => api<Archive>(path),
    enabled: open,
    retry: false,
  });
  const action = useMutation({
    mutationFn: (params: Record<string, string>) => {
      const body = new FormData();
      for (const [key, value] of Object.entries(params)) body.set(key, value);
      return api<Archive | { turns: Conversation }>(path, body);
    },
    onSuccess: (data) => {
      if ("turns" in data) {
        restore(data.turns);
        setOpen(false);
      } else {
        client.setQueryData([path], data);
        setEdit(undefined);
        setTitle("");
      }
    },
  });
  const locked = busy || action.isPending;
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!action.isPending) {
          setOpen(v);
          setEdit(undefined);
          setTitle(history[0]?.question.slice(0, 100) ?? "");
          action.reset();
        }
      }}
    >
      <DialogTrigger
        render={
          <Button
            size="icon-sm"
            variant="ghost"
            disabled={busy}
            title="Lịch sử hội thoại"
            aria-label="Lịch sử hội thoại"
          />
        }
      >
        <History />
      </DialogTrigger>
      <DialogContent mobileFull className="max-h-[85dvh] overflow-auto">
        <DialogHeader>
          <DialogTitle>Lịch sử hội thoại</DialogTitle>
          <DialogDescription>
            Chỉ lưu khi thầy cô chọn lưu. Mỗi bản lưu gồm tối đa 30 lượt gần
            nhất của năm học này, kể cả thông tin học sinh trong câu trả lời.
            Khi mở lại, hãy hỏi lại để cập nhật dữ liệu.
          </DialogDescription>
        </DialogHeader>
        {history.length > 0 || edit ? (
          <div className="flex gap-2">
            <Input
              aria-label="Tên hội thoại"
              placeholder="Tên hội thoại"
              value={title}
              maxLength={100}
              onChange={(e) => setTitle(e.target.value)}
            />
            <Button
              disabled={locked || !title.trim()}
              onClick={() =>
                action.mutate(
                  edit
                    ? { action: "rename", title, id: String(edit) }
                    : {
                        action: "save",
                        title,
                        turns: JSON.stringify(
                          history.map(
                            ({
                              question,
                              answer: {
                                message,
                                week,
                                tool,
                                code,
                                grade,
                                intent,
                              },
                            }) => ({
                              question,
                              answer: {
                                message,
                                week,
                                tool,
                                code,
                                grade,
                                intent,
                              },
                            }),
                          ),
                        ),
                      },
                )
              }
            >
              {edit ? "Đổi tên" : "Lưu bản sao"}
            </Button>
          </div>
        ) : null}
        {query.isLoading && <p>Đang tải…</p>}
        {(query.error || action.error) && (
          <p role="alert">{(query.error || action.error)?.message}</p>
        )}
        {action.isSuccess && <p role="status">Đã cập nhật lịch sử.</p>}
        {query.data?.items.length === 0 && (
          <EmptyState
            compact
            kind="messages"
            title="Chưa có hội thoại đã lưu."
          />
        )}
        {query.data?.items.map((item) => (
          <div
            key={item.id}
            className="flex min-w-0 items-center gap-1 border-t pt-2"
          >
            <Button
              variant="ghost"
              className="grid h-auto min-w-0 flex-1 justify-items-start justify-start text-left whitespace-normal"
              disabled={locked}
              onClick={() => {
                if (
                  !history.length ||
                  confirm(
                    "Mở bản lưu sẽ thay thế hội thoại trên màn hình. Tiếp tục?",
                  )
                )
                  action.mutate({ action: "open", id: String(item.id) });
              }}
            >
              <span className="min-w-0 wrap-anywhere">{item.title}</span>
              <span className="text-xs text-muted-foreground">
                {new Date(item.created).toLocaleString("vi-VN")}
              </span>
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={locked}
              aria-label={"Đổi tên " + item.title}
              onClick={() => {
                setEdit(item.id);
                setTitle(item.title);
              }}
            >
              <Pencil />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={locked}
              aria-label={"Xóa bản lưu " + item.title}
              onClick={() => {
                if (confirm("Xóa vĩnh viễn bản lưu này?"))
                  action.mutate({ action: "delete", id: String(item.id) });
              }}
            >
              <Trash2 />
            </Button>
          </div>
        ))}
      </DialogContent>
    </Dialog>
  );
}
