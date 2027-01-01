import { useState } from "react";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Label } from "./components/ui/label";
import { Notice } from "./Notice";

export function PersonalLinkForm({
  join: expectedJoin,
  id,
  practice = false,
}: {
  join?: string;
  id: number;
  practice?: boolean;
}) {
  const [error, setError] = useState("");
  const field = practice ? "practice-private" : "private";
  return (
    <form
      className="grid min-w-0 gap-3"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const value = String(
          new FormData(event.currentTarget).get("private") ?? "",
        ).trim();
        let url: URL;
        try {
          url = new URL(value);
        } catch {
          return setError(
            "Hãy sao chép và dán toàn bộ liên kết cá nhân, bắt đầu bằng http:// hoặc https://.",
          );
        }
        // Personal links issued before the domain change remain valid on Lên Lớp.
        const previousLink =
          location.origin === "https://lenlop.dpdns.org" &&
          url.origin ===
            "https://teaching-assistant-467661499119.asia-southeast1.run.app";
        if (url.origin !== location.origin && !previousLink)
          return setError(
            "Liên kết này thuộc trang khác. Hãy dùng liên kết cá nhân trên trang này.",
          );
        const params = new URLSearchParams(url.hash.slice(1));
        const join = params.get("join"),
          token = params.get("token");
        if (!token && (join || params.has("exam")))
          return setError(
            "Đây là liên kết chung. Hãy xin giáo viên liên kết dành riêng cho em.",
          );
        if (!join || !token)
          return setError(
            "Liên kết chưa đầy đủ. Hãy sao chép lại toàn bộ liên kết giáo viên gửi riêng.",
          );
        if (expectedJoin && expectedJoin !== join)
          return setError(
            "Liên kết này thuộc lớp khác. Hãy kiểm tra lại lớp với giáo viên.",
          );
        location.hash = new URLSearchParams({
          join,
          token,
          section: practice ? "practice" : "assessments",
          [practice ? "practice" : "focus"]: String(id),
        }).toString();
      }}
    >
      <Notice tone="info" title="Em đang mở liên kết chung">
        Để lưu bài đúng tên em, hãy dán liên kết giáo viên gửi riêng. Nếu chưa
        có, hãy xin giáo viên. Em không cần mật khẩu.
      </Notice>
      <Label htmlFor={field}>Liên kết cá nhân của em</Label>
      <Input
        className="min-h-11"
        id={field}
        name="private"
        type="text"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        required
        aria-invalid={!!error}
        aria-describedby={error ? "link-error" : undefined}
        onChange={() => setError("")}
        placeholder="Dán liên kết cá nhân tại đây"
      />
      {error && (
        <div id="link-error">
          <Notice tone="error" title="Chưa thể vào bài">
            {error}
          </Notice>
        </div>
      )}
      <Button type="submit">{practice ? "Vào ôn tập" : "Vào đề thi"}</Button>
    </form>
  );
}
