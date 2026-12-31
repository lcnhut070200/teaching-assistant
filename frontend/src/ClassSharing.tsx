import { useRef, useState } from "react";
import { Copy, Download, Link2, QrCode } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "./components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./components/ui/dialog";
import { Input } from "./components/ui/input";
import { toast } from "./components/ui/toast";
import { useClassLink } from "./ClassAccess";

/** Read-only class link and QR sharing. It never contains a pupil's private token. */
export function ClassSharing({
  base,
  classCode,
  version,
}: {
  base: string;
  classCode: string;
  version: number;
}) {
  return (
    <SharePanel
      key={JSON.stringify([base, classCode, version])}
      base={base}
      classCode={classCode}
    />
  );
}

function SharePanel({ base, classCode }: { base: string; classCode: string }) {
  const [link, setLink] = useState("");
  const [qrOpen, setQrOpen] = useState(false);
  const [fallback, setFallback] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  const shared = useClassLink(
    `${base}class-access/?class=${encodeURIComponent(classCode)}`,
  );
  const getLink = useMutation({
    mutationFn: async () => {
      const { data, error } = await shared.refetch();
      if (error || !data) throw error ?? new Error("Không lấy được liên kết.");
      return data;
    },
  });

  // Teachers can rotate class access in Assignments without a roster change.
  function requestLink(action: "copy" | "qr" | "download") {
    setFallback(false);
    getLink.mutate(undefined, {
      onSuccess: async (url) => {
        setLink(url);
        if (action === "qr") {
          setQrOpen(true);
          return;
        }
        if (action === "download") {
          if (url === link) downloadQr();
          else
            toast.add({
              type: "error",
              title: "Liên kết đã đổi. Kiểm tra mã mới rồi tải lại.",
            });
          return;
        }
        try {
          await navigator.clipboard.writeText(url);
          toast.add({ type: "success", title: "Đã sao chép liên kết lớp." });
        } catch {
          setQrOpen(true);
          setFallback(true);
        }
      },
    });
  }
  function downloadQr() {
    if (!canvas.current) return;
    const anchor = document.createElement("a");
    anchor.href = canvas.current.toDataURL("image/png");
    anchor.download = `lien-ket-lop-${classCode}.png`;
    anchor.click();
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Link2 aria-hidden className="size-4 text-primary" />
          Liên kết lớp
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Liên kết chung chỉ để xem thông tin và đề được giao. Trong mục Bài
          tập, mở Liên kết làm bài và gửi riêng cho từng học sinh.
        </p>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {shared.data && (
          <Input
            readOnly
            aria-label="Liên kết chung của lớp"
            value={shared.data}
            onFocus={(e) => e.currentTarget.select()}
          />
        )}
        <Button
          type="button"
          variant="outline"
          disabled={getLink.isPending}
          onClick={() => requestLink("copy")}
        >
          <Copy aria-hidden />
          {getLink.isPending ? "Đang lấy liên kết…" : "Sao chép liên kết"}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={getLink.isPending}
          onClick={() => requestLink("qr")}
        >
          <QrCode aria-hidden />
          Mã QR
        </Button>
        {getLink.isError && !qrOpen && (
          <p role="alert" className="basis-full text-sm text-destructive">
            Không thể tạo liên kết lớp. Hãy thử lại.
          </p>
        )}
      </CardContent>
      <Dialog
        open={qrOpen}
        onOpenChange={(open) => {
          setQrOpen(open);
          if (!open) {
            getLink.reset();
            setLink("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Liên kết chung lớp {classCode}</DialogTitle>
            <DialogDescription>
              Mã QR này chỉ chứa liên kết chung của lớp. Không dùng mã này để
              thay thế liên kết riêng của học sinh.
            </DialogDescription>
          </DialogHeader>
          {link && (
            <QRCodeCanvas
              ref={canvas}
              value={link}
              size={512}
              marginSize={4}
              title={`Mã QR lớp ${classCode}`}
              className="mx-auto max-w-full"
              style={{ width: "16rem", height: "auto" }}
            />
          )}
          {getLink.isError && (
            <p role="alert" className="text-sm text-destructive">
              Không thể kiểm tra liên kết. Vui lòng thử lại.
            </p>
          )}
          {fallback && <p role="status">Chọn và sao chép liên kết bên dưới.</p>}
          <Input
            aria-label="Liên kết lớp trong mã QR"
            readOnly
            value={link}
            onFocus={(event) => event.currentTarget.select()}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => requestLink("copy")}
              disabled={getLink.isPending}
            >
              <Copy aria-hidden /> Sao chép
            </Button>
            <Button
              type="button"
              onClick={() => requestLink("download")}
              disabled={!link || getLink.isPending}
            >
              <Download aria-hidden /> Tải mã QR
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
