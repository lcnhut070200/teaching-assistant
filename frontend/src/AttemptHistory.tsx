import { Section } from "./components/shared/Section";
import { History } from "lucide-react";
import { Badge } from "./components/ui/badge";

export type AttemptSummary = {
  attemptNo: number;
  status: string;
  submittedAt: string;
  score?: number;
  maxScore?: number;
  reason?: string;
  feedback?: { question: number; comment: string }[];
};

export function AttemptHistory({
  history,
  questions,
}: {
  history?: AttemptSummary[];
  questions: { id: number; prompt: string }[];
}) {
  if (!history?.length) return null;
  const latest = history[0],
    first = history[history.length - 1];
  const delta =
    history.length > 1 &&
    latest.score != null &&
    first.score != null &&
    latest.maxScore === first.maxScore
      ? latest.score - first.score
      : null;
  return (
    <Section
      title="Lịch sử làm bài"
      summary={history.length + " lượt"}
      level={3}
      icon={History}
    >
      {delta !== null && (
        <p className="text-sm">
          {delta === 0
            ? "Điểm bằng lần đầu."
            : (delta > 0 ? "Tăng " : "Giảm ") +
              Math.abs(delta) +
              " điểm so với lần đầu."}
        </p>
      )}
      <ol className="grid max-h-80 gap-2 overflow-auto">
        {history.map((row) => (
          <li
            key={row.attemptNo}
            className="grid gap-2 rounded-lg border p-3 wrap-anywhere"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong>Lần {row.attemptNo}</strong>
              <time
                dateTime={row.submittedAt}
                className="text-sm text-muted-foreground"
              >
                {new Date(row.submittedAt).toLocaleString("vi-VN", {
                  timeZone: "Asia/Ho_Chi_Minh",
                  dateStyle: "short",
                  timeStyle: "short",
                })}
              </time>
              <Badge variant="secondary">
                {row.status === "needs_review"
                  ? "Chờ chấm"
                  : row.score == null
                    ? "Đã chấm · Chưa công bố điểm"
                    : row.score + "/" + row.maxScore + " điểm"}
              </Badge>
            </div>
            {row.reason && <p>Lý do làm lại · {row.reason}</p>}
            {row.feedback?.map((f) => (
              <div key={f.question} className="grid gap-1 text-sm">
                <strong>
                  Nhận xét của giáo viên ·{" "}
                  {questions.find((q) => q.id === f.question)?.prompt}
                </strong>
                <p className="whitespace-pre-wrap">{f.comment}</p>
              </div>
            ))}
          </li>
        ))}
      </ol>
    </Section>
  );
}
