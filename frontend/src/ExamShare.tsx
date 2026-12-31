import { useState } from "react";
import { Link2, Share2 } from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import {
  Dialog,
  DialogHeader,
  DialogDescription,
  DialogTitle,
  DialogContent,
} from "./components/ui/dialog";
import { toast } from "./components/ui/toast";
import { api } from "./lib/api";

export function ExamShare({
  path,
  id,
  title,
  draft,
}: {
  path: string;
  id: number;
  title: string;
  draft: boolean;
}) {
  const [link, setLink] = useState("");
  const [fallback, setFallback] = useState(false);
  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setLink("");
      toast.add({ type: "success", title: "Đã sao chép liên kết thi." });
    } catch {
      setFallback(true);
      setLink(url);
    }
  }
  const share = useMutation({
    mutationFn: async (mode: "copy" | "share") => {
      const body = new FormData();
      body.set("action", "share");
      body.set("id", String(id));
      const data = await api<{ shareId: string }>(path, body);
      const url = location.origin + "/#exam=" + data.shareId;
      setFallback(false);
      if (mode === "copy") await copy(url);
      else setLink(url);
    },
    onError: (error) => toast.add({ type: "error", title: error.message }),
  });
  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={share.isPending}
        onClick={() => share.mutate("copy")}
      >
        <Link2 />
        Copy link thi
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={share.isPending}
        onClick={() => share.mutate("share")}
      >
        <Share2 />
        Chia sẻ
      </Button>
      <Dialog
        open={!!link}
        onOpenChange={(v) => {
          if (!v) setLink("");
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="wrap-anywhere">
              Chia sẻ đề thi · {title}
            </DialogTitle>
            <DialogDescription>
              {draft ? "Liên kết chỉ hoạt động sau khi bạn mở đề. " : ""}Học
              sinh cần liên kết riêng của mình để làm bài.
            </DialogDescription>
          </DialogHeader>
          <Input
            aria-label="Liên kết thi"
            readOnly
            value={link}
            onFocus={(e) => e.target.select()}
          />
          {fallback && (
            <p role="status">
              Trình duyệt chặn sao chép. Hãy chọn và sao chép liên kết ở trên.
            </p>
          )}
          <Button type="button" onClick={() => void copy(link)}>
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
        </DialogContent>
      </Dialog>
    </>
  );
}
