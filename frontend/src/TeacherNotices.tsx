import { useState, useEffect } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "./components/ui/dialog";
import { EmptyState } from "./components/shared/EmptyState";
import { Button } from "./components/ui/button";
import { api } from "./lib/api";
import { when } from "./Inbox";

type Items = {
  items: {
    id: number;
    notice__title: string;
    notice__body: string;
    notice__sent: string;
    read_at: string | null;
  }[];
};
const url = "support/?notices=list";
export function TeacherNotices({
  user,
  close,
}: {
  user: string;
  close: () => void;
}) {
  const [selected, setSelected] = useState<number>();
  const [onlyUnread, setOnlyUnread] = useState(false);
  const client = useQueryClient();
  const key = ["teacher-notices", user];
  const list = useQuery({
    queryKey: key,
    queryFn: () => api<Items>(url),
    gcTime: 0,
    refetchInterval: 30000,
    refetchOnWindowFocus: "always",
    retry: false,
  });
  useEffect(() => {
    if (list.data)
      client.setQueryData(["notice-count", user], {
        unread: list.data.items.filter((item) => !item.read_at).length,
      });
  }, [list.data, user, client]);
  const read = useMutation({
    mutationFn: async (id: number) => {
      const body = new FormData();
      body.set("read", String(id));
      return api<Items>(url, body);
    },
    onSuccess: (data, id) => {
      client.setQueryData(key, data);
      setSelected(id);
    },
    onError: () => {
      void list.refetch();
    },
  });
  const item = list.data?.items.find((i) => i.id === selected);
  const visible =
    list.data?.items.filter((i) => !onlyUnread || !i.read_at) ?? [];
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        mobileFull
        className="max-h-[90dvh] overflow-y-auto content-start [overflow-wrap:anywhere]"
      >
        <DialogHeader>
          <DialogTitle>Thông báo</DialogTitle>
          <DialogDescription>Tin từ quản trị viên Lên Lớp</DialogDescription>
        </DialogHeader>
        {read.error && <p role="alert">{read.error.message}</p>}
        {list.isError ? (
          <Button variant="outline" onClick={() => list.refetch()}>
            Thử tải lại thông báo
          </Button>
        ) : list.isPending ? (
          <p role="status">Đang tải…</p>
        ) : item ? (
          <>
            <Button
              variant="outline"
              className="justify-self-start"
              onClick={() => setSelected(undefined)}
            >
              Quay lại danh sách
            </Button>
            <article className="grid gap-3">
              <h2 className="text-lg font-semibold">{item.notice__title}</h2>
              <p className="text-sm text-muted-foreground">
                {when(item.notice__sent)}
              </p>
              <p className="whitespace-pre-wrap">{item.notice__body}</p>
            </article>
          </>
        ) : (
          <>
            {list.data.items.length > 0 && (
              <div className="flex gap-2">
                {["Tất cả", "Chưa đọc"].map((name, i) => (
                  <Button
                    key={name}
                    variant={!!i === onlyUnread ? "secondary" : "outline"}
                    aria-pressed={!!i === onlyUnread}
                    onClick={() => setOnlyUnread(!!i)}
                  >
                    {name}
                  </Button>
                ))}
              </div>
            )}
            {visible.length === 0 ? (
              <EmptyState
                compact
                kind="messages"
                title={
                  onlyUnread ? "Đã đọc tất cả thông báo" : "Chưa có thông báo"
                }
              />
            ) : (
              visible.map((n) => (
                <Button
                  variant="outline"
                  className="grid h-auto w-full min-w-0 justify-stretch gap-1 px-3 py-3 text-left whitespace-normal"
                  key={n.id}
                  disabled={read.isPending}
                  onClick={() => read.mutate(n.id)}
                >
                  <span className={n.read_at ? "" : "font-bold"}>
                    {n.notice__title}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {when(n.notice__sent)} · {n.read_at ? "Đã đọc" : "Chưa đọc"}
                  </span>
                </Button>
              ))
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
