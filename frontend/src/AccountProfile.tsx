import { AccountSecurity } from "./AccountSecurity";
import { TeacherNotices } from "./TeacherNotices";
import { KeyRound, Bell } from "lucide-react";
import { Inbox } from "./Inbox";
import { useState } from "react";
import { AccountMenu } from "./AccountMenu";
import { UserRoundPen, MessageSquareText } from "lucide-react";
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
} from "./components/ui/dialog";

export function AccountProfile({
  user,
  disabled,
  onLogout,
}: {
  user: string;
  disabled: boolean;
  onLogout: () => void;
}) {
  const [security, setSecurity] = useState(false);
  const [inbox, setInbox] = useState(false);
  const [notices, setNotices] = useState(false);
  const unread = useQuery({
    queryKey: ["notice-count", user],
    queryFn: () => api<{ unread: number }>("support/?notices=count"),
    refetchInterval: 60000,
    refetchOnWindowFocus: "always",
    retry: false,
  });
  const [menu, setMenu] = useState(false);
  const [open, setOpen] = useState(false);
  const client = useQueryClient();
  const profile = useQuery({
    queryKey: ["session/"],
    queryFn: () =>
      api<{
        displayName: string;
        locality: string;
        school: string;
      }>("session/"),
    enabled: open || menu,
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
    <>
      <AccountMenu
        user={user}
        label="Tài khoản giáo viên"
        unread={unread.data?.unread}
        menu={menu}
        setMenu={setMenu}
        disabled={disabled}
        onLogout={onLogout}
      >
        <Button
          variant="ghost"
          className="justify-start"
          onClick={() => {
            setMenu(false);
            setNotices(true);
          }}
        >
          <Bell aria-hidden />
          Thông báo
          {!!unread.data?.unread && (
            <span className="ml-auto text-xs font-semibold">
              {unread.data.unread} chưa đọc
            </span>
          )}
        </Button>
        <Button
          variant="ghost"
          className="justify-start"
          onClick={() => {
            setMenu(false);
            setInbox(true);
          }}
        >
          <MessageSquareText aria-hidden /> Góp ý và hỗ trợ
        </Button>
        <Button
          variant="ghost"
          className="h-10 justify-start"
          onClick={() => {
            setMenu(false);
            setOpen(true);
          }}
        >
          <UserRoundPen aria-hidden />
          Thông tin tài khoản
        </Button>
        <Button
          variant="ghost"
          className="h-10 justify-start"
          onClick={() => {
            setMenu(false);
            setSecurity(true);
          }}
        >
          <KeyRound aria-hidden /> Mật khẩu và bảo mật
        </Button>
      </AccountMenu>
      {security && (
        <AccountSecurity user={user} close={() => setSecurity(false)} />
      )}
      {notices && (
        <TeacherNotices user={user} close={() => setNotices(false)} />
      )}
      {inbox && <Inbox close={() => setInbox(false)} />}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent mobileFull className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Tài khoản giáo viên</DialogTitle>
            <DialogDescription>
              Tên đăng nhập là {user}. Họ và tên dùng để ký báo giảng cho mọi
              năm học.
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
              <Label htmlFor="locality">Ấp/Xã trực thuộc</Label>
              <Input
                id="locality"
                name="locality"
                maxLength={150}
                placeholder="Ví dụ: Xã Phong Hiệp"
                defaultValue={profile.data.locality}
              />
              <Label htmlFor="school">Tên trường</Label>
              <Input
                id="school"
                name="school"
                maxLength={150}
                placeholder="Ví dụ: Trường Tiểu học Phong Hiệp"
                defaultValue={profile.data.school}
              />
              <p className="text-sm text-muted-foreground">
                Hai mục này là tùy chọn. Báo giảng mặc định tự thêm “UBND” trước
                tên địa phương. Mẫu tải lên giữ nguyên phần đầu trang. Hãy xuất
                lại Word sau khi lưu.
              </p>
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
    </>
  );
}
