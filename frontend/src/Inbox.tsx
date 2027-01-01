import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";
import { Textarea } from "./components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogHeader,
  DialogDescription,
} from "./components/ui/dialog";

const kinds = {
  feedback: "Góp ý",
  bug: "Báo lỗi",
  notice: "Thông báo",
  note: "Ghi chú nội bộ",
};
export type Entry = {
  id: number;
  teacher_id: number;
  kind: keyof typeof kinds;
  created: string;
  message: string;
  reply: string;
  replied_at: string | null;
};
export const when = (date: string | null) =>
  date
    ? new Date(date).toLocaleString("vi-VN", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "Asia/Ho_Chi_Minh",
      })
    : "Chưa đăng nhập";
export function Message({ item }: { item: Entry }) {
  return (
    <div className="grid gap-2 whitespace-pre-wrap [overflow-wrap:anywhere]">
      <p className="text-sm text-muted-foreground">
        {kinds[item.kind]} · {when(item.created)}
      </p>
      <p>{item.message}</p>
      {item.reply && (
        <div className="rounded-lg bg-muted p-3">
          <p className="font-semibold">Đã trả lời · {when(item.replied_at)}</p>
          {item.reply}
        </div>
      )}
    </div>
  );
}

export function Inbox({ close }: { close: () => void }) {
  const [kind, setKind] = useState("feedback");
  const [message, setMessage] = useState("");
  const client = useQueryClient();
  const inbox = useQuery({
    queryKey: ["support/"],
    queryFn: () => api<{ entries: Entry[] }>("support/"),
  });
  const send = useMutation({
    mutationFn: () => {
      const body = new FormData();
      body.set("kind", kind);
      body.set("message", message);
      return api("support/", body);
    },
    onSuccess: (data) => {
      client.setQueryData(["support/"], data);
      setMessage("");
    },
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        mobileFull
        className="max-h-[90dvh] overflow-y-auto content-start"
      >
        <DialogHeader>
          <DialogTitle>Góp ý và hỗ trợ</DialogTitle>
          <DialogDescription>
            Gửi góp ý cho quản trị viên. Vui lòng bỏ thông tin học sinh, mật
            khẩu và mã mời.
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          {(["feedback", "bug"] as const).map((k) => (
            <Button
              className="flex-1"
              size="lg"
              aria-pressed={kind === k}
              variant={kind === k ? "secondary" : "outline"}
              key={k}
              onClick={() => setKind(k)}
            >
              {kinds[k]}
            </Button>
          ))}
        </div>
        <Textarea
          aria-label="Nội dung phản hồi"
          placeholder="Bạn cần hỗ trợ điều gì?"
          value={message}
          maxLength={2000}
          disabled={send.isPending}
          onChange={(e) => setMessage(e.target.value)}
        />
        <Button
          size="lg"
          disabled={send.isPending || !message.trim()}
          onClick={() => send.mutate()}
        >
          Gửi phản hồi
        </Button>
        {(inbox.error || send.error) && (
          <p role="alert">{(send.error || inbox.error)?.message}</p>
        )}
        {inbox.isPending
          ? "Đang tải…"
          : inbox.data?.entries.length === 0
            ? "Chưa có thông báo hoặc phản hồi."
            : inbox.data?.entries.map((item) => (
                <div key={item.id} className="border-t pt-3">
                  <Message item={item} />
                </div>
              ))}
      </DialogContent>
    </Dialog>
  );
}
