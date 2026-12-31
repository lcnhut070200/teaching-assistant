import { useEffect, useState } from "react";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";

import { Card, CardHeader, CardTitle, CardContent } from "./components/ui/card";
import { PersonalLinkForm } from "./PersonalLinkForm";

type Info = {
  id: number;
  title: string;
  status: string;
  startAt: string | null;
  dueAt: string | null;
  durationMinutes: number | null;
};
export default function SharedExam({ shareId }: { shareId: string }) {
  const [info, setInfo] = useState<Info>();
  const [error, setError] = useState("");
  useEffect(() => {
    const body = new FormData();
    body.set("shareId", shareId);
    api("session/")
      .then(() => api<Info>("shared-exam/", body))
      .then(setInfo)
      .catch((e) => setError(e.message));
  }, [shareId]);
  return (
    <main className="mx-auto w-full max-w-4xl p-4 sm:p-6">
      <Card>
        <CardHeader>
          <CardTitle className="wrap-anywhere">
            {info?.title ?? "Đề thi"}
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          {error && <p role="alert">{error}</p>}
          {!info && (
            <Button onClick={() => location.reload()}>
              {error ? "Kiểm tra lại" : "Đang tải…"}
            </Button>
          )}
          {info && (
            <>
              <p>
                {info.status === "scheduled"
                  ? "Sắp mở"
                  : info.status === "published"
                    ? "Đang mở"
                    : "Đã đóng"}{" "}
                ·{" "}
                {info.durationMinutes
                  ? info.durationMinutes + " phút"
                  : "Không giới hạn thời gian"}
              </p>
              {info.startAt && (
                <p>
                  Bắt đầu · {new Date(info.startAt).toLocaleString("vi-VN")}
                </p>
              )}
              {info.dueAt && (
                <p>Hạn nộp · {new Date(info.dueAt).toLocaleString("vi-VN")}</p>
              )}
              {info.status !== "published" ? (
                <p role="status" className="rounded-lg border bg-muted/40 p-3">
                  {info.status === "scheduled"
                    ? "Đề chưa mở. Hãy quay lại sau thời gian bắt đầu."
                    : "Đề đã đóng và không còn nhận bài nộp mới."}
                </p>
              ) : (
                <PersonalLinkForm id={info.id} />
              )}
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
