import { useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Share2, Copy, Download } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "./components/ui/dialog";
import { Input } from "./components/ui/input";
import { toast } from "./components/ui/toast";
import { Disclosure } from "./components/shared/Disclosure";
import { StudentLink, type Pupil, type Destination } from "./StudentLink";

export function TaskShare({
  base,
  code,
  title,
  id,
  kind,
  draft = false,
  triggerLabel = "Chia sẻ",
}: Destination & {
  base: string;
  code: string;
  title: string;
  draft?: boolean;
  triggerLabel?: string;
}) {
  const [link, setLink] = useState("");
  const [fallback, setFallback] = useState(false);
  const [search, setSearch] = useState("");
  const [privateOpen, setPrivateOpen] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const isClass = kind === "class";
  const exam = kind === "assessments";
  const suffix = "?class=" + encodeURIComponent(code);
  const path = base + "students/" + suffix;
  const pupils = useQuery({
    queryKey: [path],
    queryFn: () => api<{ students: Pupil[] }>(path),
    enabled: !!link && privateOpen,
    gcTime: 0,
  });
  async function resolveLink() {
    const body = new FormData();
    if (exam) {
      body.set("action", "share");
      body.set("id", String(id));
      const { shareId } = await api<{ shareId: string }>(
        base + "assessments/" + suffix,
        body,
      );
      return location.origin + "/#exam=" + shareId;
    }
    const { join } = await api<{ join: string }>(
      base + "class-access/" + suffix,
      body,
    );
    if (!join) throw new Error("Không lấy được liên kết lớp.");
    const params = new URLSearchParams({ join });
    if (!isClass) params.set("practice", String(id));
    return location.origin + "/#" + params;
  }
  const share = useMutation({
    mutationFn: resolveLink,
    onSuccess: setLink,
    onError: (e) => toast.add({ type: "error", title: e.message }),
  });
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setFallback(false);
      toast.add({ type: "success", title: "Đã sao chép liên kết chung." });
    } catch {
      setFallback(true);
    }
  }
  const download = useMutation({
    mutationFn: async () => {
      if (isClass) {
        const latest = await resolveLink();
        if (!canvas.current) return;
        if (latest !== link) {
          setLink(latest);
          toast.add({
            type: "warning",
            title: "Liên kết đã đổi. Kiểm tra mã mới rồi tải lại.",
          });
          return;
        }
      }
      if (!canvas.current) return;
      const a = document.createElement("a");
      a.href = canvas.current.toDataURL("image/png");
      a.download = isClass
        ? "lien-ket-lop-" + code + ".png"
        : (exam ? "de-thi-" : "on-tap-") + id + ".png";
      a.click();
    },
    onError: (e) => toast.add({ type: "error", title: e.message }),
  });
  const filtered = pupils.data?.students.filter((s) =>
    (s.name + " " + s.code)
      .toLocaleLowerCase("vi")
      .includes(search.trim().toLocaleLowerCase("vi")),
  );
  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={share.isPending}
        onClick={() => share.mutate()}
      >
        <Share2 />
        {triggerLabel}
      </Button>
      <Dialog
        open={!!link}
        onOpenChange={(open) => {
          if (!open) {
            setLink("");
            setFallback(false);
            setPrivateOpen(false);
            setSearch("");
          }
        }}
      >
        <DialogContent mobileFull className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="wrap-anywhere">
              {isClass
                ? "Chia sẻ lớp " + code
                : "Chia sẻ " + (exam ? "đề thi" : "bài ôn tập") + " · " + title}
            </DialogTitle>
            <DialogDescription>
              {draft ? "Liên kết chỉ hoạt động sau khi mở đề. " : ""}Liên kết
              chung {isClass ? "của lớp chỉ dùng để xem." : "mở thông tin bài."}{" "}
              Học sinh cần liên kết riêng để làm bài.
            </DialogDescription>
          </DialogHeader>
          {!draft && code && (
            <Disclosure
              title={"Lấy liên kết riêng cho học sinh · Lớp " + code}
              onOpenChange={setPrivateOpen}
            >
              {privateOpen && (
                <div className="grid gap-2">
                  <p>Chỉ gửi liên kết riêng cho đúng học sinh.</p>
                  {pupils.isPending ? (
                    <p role="status">Đang tải danh sách…</p>
                  ) : pupils.error ? (
                    <p role="alert">{pupils.error.message}</p>
                  ) : !pupils.data.students.length ? (
                    <p>Hãy thêm học sinh trong Quản lý lớp học.</p>
                  ) : (
                    <>
                      <Input
                        aria-label="Tìm học sinh"
                        placeholder="Tìm theo tên hoặc mã học sinh"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                      <ul className="max-h-52 overflow-auto divide-y">
                        {filtered?.map((s) => (
                          <li
                            className="flex items-center justify-between gap-2 py-2"
                            key={s.id}
                          >
                            <span className="min-w-0 wrap-anywhere">
                              {s.name} · {s.code}
                            </span>
                            <StudentLink
                              base={base}
                              code={code}
                              student={s}
                              target={isClass ? { kind } : { kind, id }}
                            />
                          </li>
                        ))}
                      </ul>
                      {!filtered?.length && <p>Không tìm thấy học sinh.</p>}
                    </>
                  )}
                </div>
              )}
            </Disclosure>
          )}
          <div className="grid min-w-0 gap-2">
            <p className="text-sm font-medium">Liên kết chung</p>
            <Input
              readOnly
              aria-label={
                isClass
                  ? "Liên kết lớp trong mã QR"
                  : exam
                    ? "Liên kết thi"
                    : "Liên kết ôn tập"
              }
              value={link}
              onFocus={(e) => e.target.select()}
            />
            {fallback && (
              <p role="status">Hãy chọn và sao chép liên kết ở trên.</p>
            )}
            <div className="grid grid-cols-1 gap-2">
              <Button type="button" onClick={copy}>
                <Copy />
                Sao chép liên kết
              </Button>
              {typeof navigator.share === "function" && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    navigator.share({ title, url: link }).catch((e) => {
                      if (e.name !== "AbortError") setFallback(true);
                    })
                  }
                >
                  Chia sẻ qua ứng dụng
                </Button>
              )}
            </div>
          </div>
          <Disclosure title="Mã QR">
            <div className="grid justify-items-center gap-2">
              {link && (
                <QRCodeCanvas
                  ref={canvas}
                  size={512}
                  marginSize={4}
                  value={link}
                  style={{ width: "12rem", maxWidth: "100%", height: "auto" }}
                  title={"Mã QR " + title}
                />
              )}
              <Button
                type="button"
                variant="outline"
                disabled={download.isPending}
                onClick={() => download.mutate()}
              >
                <Download />
                Tải QR
              </Button>
            </div>
          </Disclosure>
        </DialogContent>
      </Dialog>
    </>
  );
}
