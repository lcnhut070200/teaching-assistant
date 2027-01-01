import { useState } from "react";
import { Link2, ExternalLink, Copy } from "lucide-react";
import { Button, buttonVariants } from "./components/ui/button";
import { Input } from "./components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "./components/ui/dialog";
import { api } from "./lib/api";
import { toast } from "./components/ui/toast";

export type Pupil = { id: number; code: string; name: string };
export type Destination =
  | { kind: "practice" | "assessments"; id: number }
  | { kind: "class"; id?: never };

export function StudentLink({
  base,
  code,
  student,
  disabled,
  target,
}: {
  base: string;
  code: string;
  student: Pupil;
  disabled?: boolean;
  target?: Destination;
}) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [fallback, setFallback] = useState(false);
  const label = student.name + " (" + student.code + ")";
  async function getLink() {
    setBusy(true);
    setFallback(false);
    try {
      const body = new FormData();
      body.set("student", student.code);
      body.set("studentId", String(student.id));
      const { join, token } = await api<{ join: string; token: string }>(
        base + "class-access/?class=" + encodeURIComponent(code),
        body,
      );
      if (!join || !token) throw new Error("Không lấy được liên kết riêng.");
      const hash = new URLSearchParams({ join, token });
      if (target && target.kind !== "class") {
        hash.set("section", target.kind);
        hash.set(
          target.kind === "practice" ? "practice" : "focus",
          String(target.id),
        );
      }
      const link = location.origin + "/#" + hash;
      if (target && (await copy(link))) return;
      setUrl(link);
    } catch (e) {
      toast.add({ type: "error", title: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }
  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      toast.add({
        type: "success",
        title: "Đã sao chép liên kết riêng cho " + label,
      });
      return true;
    } catch {
      setFallback(true);
      return false;
    }
  }
  return (
    <>
      <Button
        type="button"
        variant={target ? "outline" : "ghost"}
        disabled={busy || disabled}
        aria-label={
          (target ? "Sao chép liên kết riêng cho " : "Liên kết làm bài của ") +
          label
        }
        onClick={getLink}
      >
        {target ? <Copy /> : <Link2 />}
        {busy ? "Đang lấy…" : target ? "Sao chép" : "Làm bài"}
      </Button>
      <Dialog
        open={!!url}
        onOpenChange={(v) => {
          if (!v) setUrl("");
        }}
      >
        <DialogContent>
          <DialogTitle className="wrap-anywhere">
            Liên kết làm bài · {label}
          </DialogTitle>
          <DialogDescription>
            Chỉ gửi cho học sinh này. Người có liên kết có thể xem và nộp bài
            dưới tên em.
          </DialogDescription>
          <Input
            readOnly
            aria-label="Liên kết riêng"
            value={url}
            onFocus={(e) => e.target.select()}
          />
          {fallback && (
            <p role="status">Hãy chọn và sao chép liên kết ở trên.</p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <a
              className={buttonVariants({ variant: "outline" })}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink />
              Mở trang làm bài
            </a>
            <Button type="button" onClick={() => void copy(url)}>
              <Copy />
              Sao chép liên kết
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
