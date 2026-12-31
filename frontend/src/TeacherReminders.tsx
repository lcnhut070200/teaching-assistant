import { useState } from "react";
import { Bell, Copy } from "lucide-react";
import { Button } from "./components/ui/button";
import { Card, CardContent } from "./components/ui/card";
import { api } from "./lib/api";

type Student = { code: string; name?: string };
type Props = {
  base: string;
  classCode: string;
  id: number;
  section: "assessments" | "practice";
  students: readonly Student[];
  completed: readonly string[];
  started?: readonly string[];
  disabled: boolean;
};
type LinkData = {
  join: string;
  title: string;
  dueAt: string | null;
  token?: string;
  name?: string;
};

export function TeacherReminders({
  base,
  classCode,
  id,
  section,
  students,
  completed,
  started,
  disabled,
}: Props) {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState(0);
  const done = new Set(completed);
  const active = new Set(started);
  const pending = students.filter((s) => !done.has(s.code));
  const visible = pending.filter(
    (s) => !filter || active.has(s.code) === (filter === 2),
  );
  if (!pending.length || disabled || !classCode) return null;

  async function copy(student?: Student) {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const body = new FormData();
      body.set("section", section);
      body.set("id", String(id));
      if (student) body.set("code", student.code);
      const data = await api<LinkData>(
        base + "reminder/?class=" + encodeURIComponent(classCode),
        body,
      );
      const params = new URLSearchParams({
        join: data.join,
        section,
        [section === "practice" ? "practice" : "focus"]: String(id),
      });
      if (student) {
        if (!data.token) throw new Error("Không lấy được liên kết riêng.");
        params.set("token", data.token);
      }
      const link = location.origin + "/#" + params;
      const due = data.dueAt
        ? " trước " +
          new Date(data.dueAt).toLocaleString("vi-VN", {
            timeZone: "Asia/Ho_Chi_Minh",
            dateStyle: "short",
            timeStyle: "short",
          }) +
          " (giờ Việt Nam)"
        : "";
      const intro = student
        ? "Em " + data.name + " hãy"
        : "Các em chưa nộp bài hãy";
      const note = student
        ? "Đây là liên kết riêng của em. Không chia sẻ với người khác."
        : "Dùng liên kết riêng của em để làm bài.";
      const text =
        intro +
        " hoàn thành “" +
        data.title +
        "” của lớp " +
        classCode +
        due +
        ". " +
        note +
        "\n" +
        link;
      await navigator.clipboard.writeText(text).catch(() => {
        throw new Error(
          "Không sao chép được. Hãy cho phép trình duyệt dùng bảng nhớ tạm.",
        );
      });
      setMessage(
        student
          ? "Đã sao chép. Chỉ gửi riêng cho " +
              data.name +
              " (" +
              student.code +
              ")."
          : "Đã sao chép lời nhắc chung. Hãy dán vào nhóm lớp.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className="min-w-0" aria-label="Nhắc học sinh chưa nộp">
      <CardContent className="grid min-w-0 gap-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold">
            <Bell className="size-4 text-primary" aria-hidden /> Nhắc nộp bài ·{" "}
            {pending.length} học sinh
          </h2>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void copy()}
          >
            <Copy aria-hidden />
            Sao chép nhắc cả lớp
          </Button>
        </div>
        <details>
          <summary className="cursor-pointer font-medium text-primary">
            Chọn học sinh để nhắc riêng
          </summary>
          <p className="my-2">
            Chỉ gửi liên kết riêng cho đúng học sinh. Hệ thống không tự gửi tin
            nhắn.
          </p>
          {started && (
            <div
              className="flex flex-wrap gap-2"
              role="group"
              aria-label="Lọc trạng thái nhắc nộp"
            >
              {["Chưa nộp", "Chưa bắt đầu", "Đang làm"].map((label, i) => (
                <Button
                  key={label}
                  size="sm"
                  variant={filter === i ? "secondary" : "outline"}
                  aria-pressed={filter === i}
                  onClick={() => setFilter(i)}
                >
                  {label}
                </Button>
              ))}
            </div>
          )}
          {!visible.length && (
            <p className="mt-2">Không có học sinh trong nhóm này.</p>
          )}
          <ul className="mt-2 grid max-h-72 gap-2 overflow-auto">
            {visible.map((s) => (
              <li
                key={s.code}
                className="flex flex-wrap items-center justify-between gap-2 border-t py-2"
              >
                <span className="wrap-anywhere">
                  {s.name} ({s.code}) ·{" "}
                  {started
                    ? active.has(s.code)
                      ? "Đang làm"
                      : "Chưa bắt đầu"
                    : "Chưa hoàn thành"}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  aria-label={
                    "Sao chép nhắc riêng cho " + s.name + " " + s.code
                  }
                  onClick={() => void copy(s)}
                >
                  <Copy aria-hidden />
                  Sao chép nhắc riêng
                </Button>
              </li>
            ))}
          </ul>
        </details>
        {message && (
          <p role="status" className="text-success">
            {message}
          </p>
        )}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
