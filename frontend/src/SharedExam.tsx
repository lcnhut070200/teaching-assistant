import { Brand } from "./Brand";
import { useEffect, useState } from "react";
import { api } from "./lib/api";
import { PageState } from "./PageState";

import { Card, CardHeader, CardContent } from "./components/ui/card";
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
  const [error, setError] = useState<Error>();
  useEffect(() => {
    const body = new FormData();
    body.set("shareId", shareId);
    api<{ staff?: boolean }>("session/")
      .then((session) => {
        if (session.staff) {
          location.replace("/admin");
          throw new Error("Đang mở trang quản trị.");
        }
      })
      .then(() => api<Info>("shared-exam/", body))
      .then(setInfo)
      .catch((e) => setError(e));
  }, [shareId]);
  if (!info)
    return error ? (
      <PageState error={error} />
    ) : (
      <PageState loading="Đang tải đề thi…" />
    );
  return (
    <main className="mx-auto w-full max-w-4xl p-3 sm:p-6 [&_[data-slot=button]]:min-h-11">
      <Card>
        <CardHeader>
          <Brand className="text-sm" />
          <h1 className="text-2xl font-semibold wrap-anywhere">
            {info?.title ?? "Đề thi"}
          </h1>
        </CardHeader>
        <CardContent className="grid gap-4">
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
                  Bắt đầu ·{" "}
                  {new Date(info.startAt).toLocaleString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                  })}
                </p>
              )}
              {info.dueAt && (
                <p>
                  Hạn nộp ·{" "}
                  {new Date(info.dueAt).toLocaleString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                  })}
                </p>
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
