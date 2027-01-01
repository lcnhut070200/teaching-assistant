import { useEffect, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { api } from "./lib/api";
import { PasswordInput } from "./AuthForm";
import { Button } from "./components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./components/ui/dialog";
import { Input } from "./components/ui/input";
import { Label } from "./components/ui/label";
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from "./components/ui/collapsible";

export function AccountSecurity({
  user,
  close,
}: {
  user: string;
  close: () => void;
}) {
  const [enabled, setEnabled] = useState<boolean>();
  const [secret, setSecret] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"change" | "setup" | "disable" | "confirm">(
    "change",
  );
  useEffect(() => {
    const data = new FormData();
    data.set("action", "security");
    api<{ enabled: boolean }>("session/", data)
      .then((r) => setEnabled(r.enabled))
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    if (!secret) return;
    const timer = setTimeout(() => {
      setSecret("");
      setMode("setup");
      setError("Mã QR đã hết hạn. Hãy tạo mã mới.");
    }, 600000);
    return () => clearTimeout(timer);
  }, [secret]);
  const issuer = "Lên Lớp (" + location.hostname + ")";
  const titles = {
    change: "Đổi mật khẩu",
    setup: "Tạo mã QR",
    confirm: "Xác nhận liên kết",
    disable: "Gỡ liên kết",
  };
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <DialogContent mobileFull className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Mật khẩu và bảo mật</DialogTitle>
          <DialogDescription>
            Liên kết ứng dụng xác thực để tự đặt lại mật khẩu khi quên. Bạn vẫn
            đăng nhập bằng mật khẩu.
          </DialogDescription>
        </DialogHeader>
        {enabled !== undefined && (
          <>
            <div className="rounded-lg border p-3 text-sm">
              <p className="font-medium">
                Ứng dụng xác thực · {enabled ? "Đã liên kết" : "Chưa liên kết"}
              </p>
              <Button
                className="mt-2"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setError("");
                  setNotice("");
                  setSecret("");
                  setMode(
                    mode === "change"
                      ? enabled
                        ? "disable"
                        : "setup"
                      : "change",
                  );
                }}
              >
                {mode === "change"
                  ? enabled
                    ? "Gỡ ứng dụng"
                    : "Liên kết ứng dụng"
                  : "Quay lại đổi mật khẩu"}
              </Button>
            </div>
            <form
              key={mode}
              className="grid min-w-0 gap-3"
              noValidate
              onSubmit={async (e) => {
                e.preventDefault();
                if (busy) return;
                const form = e.currentTarget,
                  body = new FormData(form);
                setError("");
                setNotice("");
                if (mode === "change") {
                  if (String(body.get("password")).length < 8)
                    return setError("Mật khẩu mới cần ít nhất 8 ký tự.");
                  if (body.get("password") !== body.get("confirm"))
                    return setError("Mật khẩu xác nhận chưa khớp.");
                  body.delete("confirm");
                }
                if (
                  (mode === "disable" || mode === "confirm") &&
                  !/^\d{6}$/.test(String(body.get("code")))
                )
                  return setError("Nhập mã xác thực 6 số.");
                body.set("action", mode);
                setBusy(true);
                try {
                  const result = await api<{
                    secret?: string;
                    enabled?: boolean;
                  }>("session/", body);
                  form.reset();
                  if (result.secret) {
                    setSecret(result.secret);
                    setMode("confirm");
                    return;
                  }
                  if (result.enabled !== undefined) setEnabled(result.enabled);
                  setNotice(
                    mode === "change"
                      ? "Đã đổi mật khẩu."
                      : result.enabled
                        ? "Đã liên kết ứng dụng xác thực."
                        : "Đã gỡ liên kết.",
                  );
                  setSecret("");
                  setMode("change");
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {mode !== "confirm" && (
                <>
                  <Label htmlFor="current">Mật khẩu hiện tại</Label>
                  <PasswordInput
                    id="current"
                    name="current"
                    autoComplete="current-password"
                    required
                  />
                </>
              )}
              {mode === "change" && (
                <>
                  <Label htmlFor="password">Mật khẩu mới</Label>
                  <PasswordInput
                    id="password"
                    name="password"
                    autoComplete="new-password"
                    required
                  />
                  <Label htmlFor="confirm">Xác nhận mật khẩu</Label>
                  <PasswordInput
                    id="confirm"
                    name="confirm"
                    autoComplete="new-password"
                    required
                  />
                </>
              )}
              {secret && (
                <>
                  <p className="text-sm">
                    Quét mã trong ứng dụng Authenticator trong 10 phút. Giữ kín
                    mã QR và khóa thiết lập.
                  </p>
                  <QRCodeCanvas
                    className="mx-auto"
                    role="img"
                    aria-label="Mã QR khôi phục mật khẩu"
                    marginSize={4}
                    size={208}
                    value={`otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(user)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`}
                  />
                  <Collapsible>
                    <CollapsibleTrigger
                      render={<Button type="button" variant="link" />}
                    >
                      Nhập khóa thủ công
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <code className="break-all select-all">{secret}</code>
                    </CollapsibleContent>
                  </Collapsible>
                </>
              )}
              {(mode === "confirm" || mode === "disable") && (
                <>
                  <Label htmlFor="code">Mã xác thực 6 số</Label>
                  <Input
                    id="code"
                    name="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                  />
                </>
              )}
              <Button
                type="submit"
                variant={mode === "disable" ? "destructive" : "default"}
                disabled={busy}
              >
                {busy ? "Đang xử lý…" : titles[mode]}
              </Button>
            </form>
          </>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
      </DialogContent>
    </Dialog>
  );
}
