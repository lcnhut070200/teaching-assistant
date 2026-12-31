import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Copy, Download, QrCode } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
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
import { api } from "./lib/api";

export function PracticeShare({
  base,
  code,
  id,
  title,
}: {
  base: string;
  code: string;
  id: number;
  title: string;
}) {
  const [link, setLink] = useState("");
  const [fallback, setFallback] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const copy = useMutation({
    mutationFn: async (mode: "copy" | "qr") => {
      const { join } = await api<{ join: string }>(
        base + "class-access/?class=" + encodeURIComponent(code),
        new FormData(),
      );
      const url =
        location.origin +
        "/#" +
        new URLSearchParams({ join, practice: String(id) });
      if (mode === "qr") {
        setLink(url);
        return;
      }
      try {
        await navigator.clipboard.writeText(url);
        toast.add({ type: "success", title: "Đã sao chép liên kết ôn tập." });
      } catch {
        setFallback(true);
        setLink(url);
      }
    },
    onMutate: () => setFallback(false),
  });
  function download() {
    if (!canvas.current) return;
    const a = document.createElement("a");
    a.href = canvas.current.toDataURL("image/png");
    a.download = "on-tap-" + id + ".png";
    a.click();
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={copy.isPending || !code}
        onClick={() => copy.mutate("copy")}
        title={"Sao chép liên kết ôn tập " + title}
      >
        <Copy aria-hidden />
        Chép link
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={copy.isPending || !code}
        onClick={() => copy.mutate("qr")}
      >
        <QrCode aria-hidden />
        Mã QR
      </Button>
      {copy.error && (
        <p role="alert" className="text-destructive">
          {copy.error.message}
        </p>
      )}
      <Dialog
        open={!!link}
        onOpenChange={(open) => {
          if (!open) setLink("");
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="wrap-anywhere">
              {title} · Lớp {code}
            </DialogTitle>
            <DialogDescription>
              Học sinh quét mã rồi dán liên kết riêng để vào ôn tập. Chỉ gửi mã
              này trong lớp.
            </DialogDescription>
          </DialogHeader>
          {link && (
            <QRCodeCanvas
              ref={canvas}
              size={512}
              marginSize={4}
              value={link}
              className="mx-auto max-w-full"
              style={{ width: "16rem", height: "auto" }}
              title={"Mã QR ôn tập " + title}
            />
          )}
          {fallback && <p role="status">Chọn và sao chép liên kết bên dưới.</p>}
          <Input
            readOnly
            value={link}
            aria-label="Liên kết ôn tập"
            onFocus={(e) => e.target.select()}
          />
          <Button type="button" onClick={download}>
            <Download aria-hidden />
            Tải QR
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
