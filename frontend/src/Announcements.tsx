import { useRef, useState } from "react";
import { Bell, Send, Undo2 } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Textarea } from "./components/ui/textarea";
import { Label } from "./components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";
import { Notice } from "./Notice";

type Announcement = {
  id: number;
  title: string;
  body: string;
  publishedAt: string;
  withdrawnAt?: string | null;
};
type Data = { announcements: Announcement[] };
export function Announcements({
  base,
  classCode,
}: {
  base: string;
  classCode: string;
}) {
  const path = `${base}announcements/?class=${encodeURIComponent(classCode)}`;
  const key = [path];
  const client = useQueryClient();
  const query = useQuery({
    queryKey: key,
    queryFn: () => api<Data>(path),
    gcTime: 0,
  });
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const pending = useRef<
    { title: string; body: string; id: string } | undefined
  >(undefined);
  const mutation = useMutation({
    mutationFn: (form: FormData) => api<Data>(path, form),
    onSuccess: (data, form) => {
      client.setQueryData(key, data);
      if (form.get("action") !== "publish") return;
      pending.current = undefined;
      setTitle("");
      setBody("");
    },
  });
  const busy = mutation.isPending || query.isFetching;
  const publish = (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || !title.trim() || !body.trim()) return;
    const form = new FormData();
    form.set("action", "publish");
    form.set("title", title.trim());
    form.set("body", body.trim());
    if (
      !pending.current ||
      pending.current.title !== title.trim() ||
      pending.current.body !== body.trim()
    ) {
      pending.current = {
        title: title.trim(),
        body: body.trim(),
        id: crypto.randomUUID(),
      };
    }
    form.set("requestId", pending.current.id);
    mutation.mutate(form);
  };
  return (
    <section aria-label="Thông báo lớp" className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell aria-hidden /> Thông báo lớp {classCode}
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <p className="text-sm text-muted-foreground">
            Mọi người có liên kết lớp hoặc liên kết cá nhân đều có thể đọc thông
            báo. Không đăng thông tin riêng của học sinh.
          </p>
          <form className="grid gap-3" onSubmit={publish}>
            <Label htmlFor="announcement-title">Tiêu đề thông báo</Label>
            <Input
              id="announcement-title"
              value={title}
              required
              disabled={busy}
              maxLength={200}
              onChange={(e) => setTitle(e.target.value)}
            />
            <Label htmlFor="announcement-body">Nội dung thông báo</Label>
            <Textarea
              id="announcement-body"
              value={body}
              required
              disabled={busy}
              maxLength={5000}
              onChange={(e) => setBody(e.target.value)}
            />
            <Button
              type="submit"
              className="w-fit"
              disabled={busy || !title.trim() || !body.trim()}
            >
              <Send aria-hidden /> Đăng thông báo
            </Button>
          </form>
          {mutation.isSuccess && (
            <p role="status">
              {mutation.variables.get("action") === "publish"
                ? "Đã đăng thông báo."
                : "Đã thu hồi thông báo."}
            </p>
          )}
          {mutation.error && (
            <Notice tone="error" title="Không thể cập nhật thông báo">
              {(mutation.error as Error).message}
            </Notice>
          )}
          {query.error && (
            <Notice tone="error" title="Không tải được thông báo">
              {query.error.message}
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => void query.refetch()}
              >
                Thử lại
              </Button>
            </Notice>
          )}
          {query.isPending && <p role="status">Đang tải thông báo…</p>}
          {query.data && <h3 className="font-medium">Lịch sử thông báo</h3>}
          {query.data?.announcements.length === 0 && (
            <p className="text-muted-foreground text-sm">
              Chưa có thông báo nào cho lớp này.
            </p>
          )}
          <div className="grid gap-3">
            {(query.data?.announcements ?? []).map((item) => (
              <article
                key={item.id}
                className="grid gap-2 rounded-lg border p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-medium wrap-anywhere">{item.title}</h4>
                  {!item.withdrawnAt && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        const form = new FormData();
                        form.set("action", "withdraw");
                        form.set("id", String(item.id));

                        mutation.mutate(form);
                      }}
                    >
                      <Undo2 aria-hidden /> Thu hồi
                    </Button>
                  )}
                </div>
                <p className="whitespace-pre-wrap wrap-anywhere">{item.body}</p>
                <p className="text-xs text-muted-foreground">
                  Đăng lúc{" "}
                  {new Date(item.publishedAt).toLocaleString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                  })}{" "}
                  {item.withdrawnAt
                    ? `· Thu hồi lúc ${new Date(item.withdrawnAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`
                    : ""}
                </p>
              </article>
            ))}
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
