import { useState } from "react";
import { CircleUserRound } from "lucide-react";
import { useQueryClient, useMutation, useQuery } from "@tanstack/react-query";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Label } from "./components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./components/ui/dialog";

export function AccountProfile({ user }: { user: string }) {
  const [open, setOpen] = useState(false);
  const client = useQueryClient();
  const profile = useQuery({
    queryKey: ["session/"],
    queryFn: () => api<{ displayName: string }>("session/"),
    enabled: open,
  });
  const save = useMutation({
    mutationFn: (body: FormData) => api("session/", body),
    onSuccess: (data) => {
      client.setQueryData(["session/"], data);
      void client.invalidateQueries({
        predicate: (q) => String(q.queryKey[0]).startsWith("years/"),
      });
      setOpen(false);
    },
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={<Button variant="ghost" aria-label="Tài khoản giáo viên" />}
      >
        <CircleUserRound aria-hidden />
        <span className="hidden max-w-36 truncate lg:block">{user}</span>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Tài khoản giáo viên</DialogTitle>
          <DialogDescription>
            Tên đăng nhập là {user}. Họ và tên dùng để ký báo giảng cho mọi năm
            học. Sau khi đổi tên, hãy xuất lại tệp Word.
          </DialogDescription>
        </DialogHeader>
        {profile.isError ? (
          <Button onClick={() => profile.refetch()}>Thử lại</Button>
        ) : profile.data ? (
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const body = new FormData(e.currentTarget);
              body.set("action", "profile");
              save.mutate(body);
            }}
          >
            <Label htmlFor="displayName">Họ và tên giáo viên</Label>
            <Input
              id="displayName"
              required
              maxLength={150}
              name="displayName"
              defaultValue={profile.data.displayName}
            />
            {save.error && <p role="alert">{save.error.message}</p>}
            <Button type="submit" disabled={save.isPending}>
              Lưu thông tin tài khoản
            </Button>
          </form>
        ) : (
          <p role="status">Đang tải…</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
