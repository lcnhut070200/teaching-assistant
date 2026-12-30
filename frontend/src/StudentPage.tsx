import { Fragment, useEffect, useRef, useState } from "react";
import { Send, ClipboardCheck, BookOpen } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "./components/ui/dialog";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";
import { Textarea } from "./components/ui/textarea";
import { Label } from "./components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";
import { Badge } from "./components/ui/badge";
import { Notice } from "./Notice";
import { ThemePicker } from "./components/shared/ThemePicker";

type Assignment = {
  id: number;
  title: string;
  prompt: string;
  answer?: string;
};
type Access = { join: string; token: string };
async function work({ join, token }: Access, id?: number, answer?: string) {
  const body = new FormData();
  body.set("join", join);
  if (token) body.set("token", token);
  body.set("action", id === undefined ? "read" : "submit");
  if (id !== undefined) {
    body.set("id", String(id));
    body.set("answer", answer?.trim() ?? "");
  }
  return api<{
    classCode: string;
    assignments: Assignment[];
    announcements?: {
      id: number;
      title: string;
      body: string;
      publishedAt: string;
    }[];
  }>("work/", body);
}

type AssessmentOption = { id: number; text: string };
type AssessmentQuestion = {
  id: number;
  prompt: string;
  kind: "single_choice" | "multiple_choice" | "short_text";
  points: number;
  options: AssessmentOption[];
};
type Assessment = {
  id: number;
  title: string;
  instructions: string;
  status: string;
  dueAt?: string;
  questions?: AssessmentQuestion[];
  attempt?: {
    status: string;
    attemptNo?: number;
    retakeAvailable?: boolean;
    retakeExpiresAt?: string | null;
    answers: { question: number; selected: number[]; response: string }[];
  };
};
type PracticeItem = {
  id: number;
  title: string;
  instructions: string;
  status: string;
  dueAt: string | null;
  questions?: AssessmentQuestion[];
  attempts?: number;
  latest?: {
    score: number;
    maxScore: number;
    answers: {
      question: number;
      selected: number[];
      correct: number[];
      awarded: number;
      explanation: string;
    }[];
  };
};
async function attemptRequest(
  access: Access,
  action: string,
  id?: number,
  answers?: unknown[],
  attemptNo?: number,
) {
  const body = new FormData();
  body.set("join", access.join);
  body.set("action", action);
  if (access.token) body.set("token", access.token);
  if (id !== undefined) body.set("id", String(id));
  if (answers) body.set("answers", JSON.stringify(answers));
  if (attemptNo !== undefined) body.set("attemptNo", String(attemptNo));
  return api<{ assessments: Assessment[] }>("attempts/", body);
}
async function practiceRequest(
  access: Access,
  key?: string,
  id?: number,
  answers?: unknown[],
) {
  const body = new FormData();
  body.set("join", access.join);
  body.set("action", id === undefined ? "read" : "submit");
  if (access.token) body.set("token", access.token);
  if (id !== undefined) {
    body.set("id", String(id));
    body.set("requestId", key!);
    body.set("answers", JSON.stringify(answers ?? []));
  }
  return api<{ sets: PracticeItem[] }>("practice-attempts/", body);
}
function PracticeCard({
  access,
  item,
  onUpdated,
}: {
  access: Access;
  item: PracticeItem;
  onUpdated: (item: PracticeItem) => void;
}) {
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [review, setReview] = useState(!!item.latest);
  const [answers, setAnswers] = useState<Record<number, number[]>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useLeaveWarning(Object.values(answers).some((picks) => picks.length > 0));
  const submit = async () => {
    if (!access.token) return setError("Cần liên kết cá nhân để luyện tập.");
    setBusy(true);
    setError("");
    try {
      const result = await practiceRequest(
        access,
        key,
        item.id,
        Object.entries(answers).map(([question, selected]) => ({
          question: Number(question),
          selected,
        })),
      );
      const next = result.sets.find((x) => x.id === item.id);
      if (next) {
        onUpdated(next);
        setReview(true);
      }
      setAnswers({});
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const questions = item.questions ?? [];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 wrap-anywhere">
          <BookOpen aria-hidden />
          {item.title}
        </CardTitle>
        {item.instructions && (
          <p className="text-sm text-muted-foreground wrap-anywhere">
            {item.instructions}
          </p>
        )}
      </CardHeader>
      <CardContent className="grid gap-4">
        {item.dueAt && (
          <p>
            Hạn làm bài ·{" "}
            {new Date(item.dueAt).toLocaleString("vi-VN", {
              timeZone: "Asia/Ho_Chi_Minh",
            })}{" "}
            (giờ Việt Nam)
          </p>
        )}
        {error && (
          <Notice tone="error" title="Chưa nộp được">
            {error}
          </Notice>
        )}
        {item.status !== "published" && (
          <Notice
            tone="warning"
            title={item.status === "expired" ? "Đã hết hạn" : "Bộ đề đã đóng"}
          />
        )}
        {!access.token ? (
          <Notice tone="info" title="Bộ đề ôn tập">
            Mở liên kết riêng để luyện tập và xem giải thích.
          </Notice>
        ) : review && item.latest ? (
          <>
            <Notice
              tone="success"
              title={`Kết quả gần nhất: ${item.latest.score}/${item.latest.maxScore}`}
            >
              Đã hoàn thành {item.attempts} lượt luyện tập.
            </Notice>
            {questions.map((q, i) => {
              const answer = item.latest!.answers.find(
                (a) => a.question === q.id,
              );
              if (!answer) return null;
              const labels = (ids: number[]) =>
                q.options
                  .filter((o) => ids.includes(o.id))
                  .map((o) => o.text)
                  .join(", ");
              return (
                <div
                  key={q.id}
                  className="grid gap-2 wrap-anywhere rounded-lg border p-3"
                >
                  <strong>
                    Câu {i + 1} · {answer.awarded}/{q.points} điểm
                  </strong>
                  <p>{q.prompt}</p>
                  <p>Em chọn · {labels(answer.selected)}</p>
                  <p>Đáp án đúng · {labels(answer.correct)}</p>
                  {answer.explanation && <p>{answer.explanation}</p>}
                </div>
              );
            })}
            {item.status === "published" && (
              <Button
                onClick={() => {
                  setReview(false);
                  setKey(crypto.randomUUID());
                }}
              >
                Làm lại
              </Button>
            )}
          </>
        ) : (
          item.status === "published" && (
            <>
              {questions.map((q, i) => (
                <div
                  key={q.id}
                  className="grid min-w-0 gap-2 rounded-lg border p-3 wrap-anywhere"
                >
                  <p className="font-medium">
                    Câu {i + 1} · {q.points} điểm
                  </p>
                  <p>{q.prompt}</p>
                  {q.options.map((o) => {
                    const selected = answers[q.id] ?? [];
                    const checked = selected.includes(o.id);
                    return (
                      <Button
                        type="button"
                        key={o.id}
                        className="h-auto min-h-10 justify-start py-2 text-left whitespace-pre-wrap wrap-anywhere"
                        variant={checked ? "secondary" : "outline"}
                        aria-pressed={checked}
                        disabled={busy}
                        onClick={() =>
                          setAnswers({
                            ...answers,
                            [q.id]:
                              q.kind === "single_choice"
                                ? checked
                                  ? []
                                  : [o.id]
                                : checked
                                  ? selected.filter((x) => x !== o.id)
                                  : [...selected, o.id],
                          })
                        }
                      >
                        {o.text}
                      </Button>
                    );
                  })}
                </div>
              ))}
              <Button
                onClick={() => void submit()}
                disabled={
                  busy ||
                  !questions.length ||
                  questions.some((q) => !answers[q.id]?.length)
                }
              >
                Nộp lượt luyện tập
              </Button>
            </>
          )
        )}
      </CardContent>
    </Card>
  );
}

function useLeaveWarning(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [enabled]);
}

function AssessmentCard({
  access,
  assessment,
  onUpdated,
}: {
  access: Access;
  assessment: Assessment;
  onUpdated: (item: Assessment) => void;
}) {
  const [answers, setAnswers] = useState<
    Record<number, { selected: number[]; response: string }>
  >(() =>
    Object.fromEntries(
      (assessment.attempt?.answers ?? []).map((a) => [
        a.question,
        { selected: a.selected, response: a.response },
      ]),
    ),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [saved, setSaved] = useState(answers);
  const [saving, setSaving] = useState(false);
  const [retrySubmit, setRetrySubmit] = useState(false);
  const pending = useRef(false);
  const dirty = saved !== answers;
  const started = Boolean(assessment.attempt);
  const closed = assessment.status !== "published";
  const submitted = started && assessment.attempt?.status !== "in_progress";
  const unanswered =
    assessment.questions?.filter(
      (q) => !answers[q.id]?.selected.length && !answers[q.id]?.response.trim(),
    ).length ?? 0;
  async function refresh(action: "start" | "save" | "submit") {
    if (pending.current) return;
    pending.current = true;
    setRetrySubmit(false);
    if (action === "save") setSaving(true);
    else setBusy(true);
    setError("");
    setNotice("");
    try {
      if (!access.token) throw new Error("Cần liên kết cá nhân để làm bài.");
      const rows = Object.entries(answers).map(([question, a]) => ({
        question: Number(question),
        ...a,
      }));
      const result = await attemptRequest(
        access,
        action,
        assessment.id,
        action === "start" ? undefined : rows,
        assessment.attempt?.attemptNo,
      );
      const next = result.assessments.find((a) => a.id === assessment.id);
      if (!next?.attempt) throw new Error("Hãy kiểm tra lại trạng thái bài.");
      onUpdated(next);
      if (action === "save") setSaved(answers);
      else {
        const restored = Object.fromEntries(
          next.attempt.answers.map((a) => [
            a.question,
            { selected: a.selected, response: a.response },
          ]),
        );
        setAnswers(restored);
        setSaved(restored);
      }
      setNotice(
        action === "submit"
          ? ""
          : action === "save"
            ? "Đã lưu bản nháp."
            : "Đã bắt đầu bài kiểm tra.",
      );
    } catch (e) {
      setRetrySubmit(action === "submit");
      setError((e as Error).message);
    } finally {
      pending.current = false;
      setSaving(false);
      setBusy(false);
    }
  }
  const questions = assessment.questions ?? [];
  const editing = started && !submitted && !closed;
  useEffect(() => {
    if (!editing || !dirty || saving || busy || confirming || error) return;
    const timer = window.setTimeout(() => void refresh("save"), 1200);
    return () => window.clearTimeout(timer);
  }, [answers, dirty, editing, saving, busy, confirming, error]);
  useLeaveWarning(editing && (dirty || busy));
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 wrap-anywhere">
          <ClipboardCheck aria-hidden />
          {assessment.title}
        </CardTitle>
        {assessment.dueAt && (
          <p>
            Hạn làm bài ·{" "}
            {new Date(assessment.dueAt).toLocaleString("vi-VN", {
              timeZone: "Asia/Ho_Chi_Minh",
            })}{" "}
            (giờ Việt Nam)
          </p>
        )}
        {assessment.instructions && (
          <p className="whitespace-pre-wrap text-sm text-muted-foreground wrap-anywhere">
            {assessment.instructions}
          </p>
        )}
      </CardHeader>
      <CardContent className="grid gap-5">
        {closed && (
          <Notice
            tone="warning"
            title={
              assessment.status === "expired"
                ? "Bài kiểm tra đã hết hạn"
                : "Đã đóng bài kiểm tra."
            }
          >
            Không thể nộp thêm bài. Nếu cần hỗ trợ, hãy liên hệ giáo viên.
          </Notice>
        )}
        {started && !closed && !submitted && (
          <p role="status">
            Đã trả lời {questions.length - unanswered}/{questions.length} câu.{" "}
            {saving
              ? "Đang lưu…"
              : dirty
                ? "Chưa lưu thay đổi."
                : "Tự động lưu khi em trả lời."}
          </p>
        )}
        {editing && questions.length > 1 && (
          <nav
            className="flex flex-wrap gap-2"
            aria-label={"Điều hướng câu hỏi • " + assessment.title}
          >
            {questions.map((q, i) => {
              const done = !!(
                answers[q.id]?.selected.length || answers[q.id]?.response.trim()
              );
              return (
                <Button
                  type="button"
                  key={q.id}
                  variant={done ? "secondary" : "outline"}
                  className="min-h-10 min-w-10"
                  aria-label={`Đến câu ${i + 1}, ${done ? "đã trả lời" : "chưa trả lời"}`}
                  onClick={() =>
                    document.getElementById("question-" + q.id)?.focus()
                  }
                >
                  {i + 1}
                  {done ? " ✓" : ""}
                </Button>
              );
            })}
          </nav>
        )}
        {!access.token && !closed && (
          <Notice tone="info" title="Bài kiểm tra">
            Mở liên kết cá nhân để bắt đầu và nộp bài.
          </Notice>
        )}
        {access.token && !closed && !started && (
          <Button onClick={() => void refresh("start")} disabled={busy}>
            Bắt đầu làm bài
          </Button>
        )}
        {submitted && (
          <Notice tone="success" title="Đã nộp bài kiểm tra">
            {assessment.attempt?.status === "needs_review"
              ? "Đang chờ giáo viên chấm bài."
              : "Bài làm đã được ghi nhận."}
          </Notice>
        )}
        {access.token &&
          submitted &&
          assessment.attempt?.retakeAvailable &&
          !closed && (
            <>
              <p className="text-sm">
                Em có một lượt làm lại. Bài mới sẽ để trống và bài cũ được giữ
                nguyên.
                {assessment.attempt.retakeExpiresAt &&
                  " Bắt đầu trước " +
                    new Date(assessment.attempt.retakeExpiresAt).toLocaleString(
                      "vi-VN",
                      { timeZone: "Asia/Ho_Chi_Minh" },
                    ) +
                    " (giờ Việt Nam)."}
              </p>
              <Button
                variant="outline"
                onClick={() => void refresh("start")}
                disabled={busy}
              >
                Làm lại bài kiểm tra
              </Button>
            </>
          )}
        {started &&
          assessment.attempt?.attemptNo &&
          assessment.attempt.attemptNo > 1 && (
            <p className="text-sm text-muted-foreground">
              Lần làm bài {assessment.attempt.attemptNo}
            </p>
          )}
        {started &&
          !closed &&
          !submitted &&
          questions.map((q, i) => {
            const value = answers[q.id] ?? { selected: [], response: "" };
            return (
              <div
                key={q.id}
                id={"question-" + q.id}
                tabIndex={-1}
                role="group"
                aria-label={`Câu ${i + 1}`}
                className="grid min-w-0 gap-2 rounded-lg border p-3 wrap-anywhere"
              >
                <p className="font-medium">
                  Câu {i + 1} · {q.points} điểm
                </p>
                <p className="whitespace-pre-wrap">{q.prompt}</p>
                {q.kind !== "short_text" && (
                  <p className="text-muted-foreground">
                    {q.kind === "single_choice"
                      ? "Chọn một đáp án."
                      : "Chọn tất cả đáp án đúng."}
                  </p>
                )}
                {q.kind === "short_text" ? (
                  <Textarea
                    aria-label={`Câu ${i + 1}`}
                    maxLength={10000}
                    value={value.response}
                    disabled={busy}
                    onChange={(e) => {
                      setError("");
                      setNotice("");
                      setAnswers({
                        ...answers,
                        [q.id]: { ...value, response: e.target.value },
                      });
                    }}
                  />
                ) : (
                  <div className="grid gap-2">
                    {q.options.map((o) => {
                      const checked = value.selected.includes(o.id);
                      return (
                        <Button
                          key={o.id}
                          type="button"
                          variant={checked ? "secondary" : "outline"}
                          className="h-auto min-h-10 justify-start py-2 text-left whitespace-pre-wrap wrap-anywhere"
                          aria-pressed={checked}
                          disabled={busy}
                          onClick={() => {
                            const selected =
                              q.kind === "single_choice"
                                ? checked
                                  ? []
                                  : [o.id]
                                : checked
                                  ? value.selected.filter((id) => id !== o.id)
                                  : [...value.selected, o.id];
                            setError("");
                            setNotice("");
                            setAnswers({
                              ...answers,
                              [q.id]: { ...value, selected },
                            });
                          }}
                        >
                          {o.text}
                        </Button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        {started && !closed && !submitted && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={busy || saving}
              onClick={() => void refresh("save")}
            >
              Lưu bài làm
            </Button>
            <Button
              disabled={busy || saving}
              onClick={() => setConfirming(true)}
            >
              Nộp bài kiểm tra
            </Button>
            <Dialog open={confirming} onOpenChange={setConfirming}>
              <DialogContent>
                <DialogTitle>Nộp bài kiểm tra?</DialogTitle>
                <DialogDescription>
                  {unanswered > 0
                    ? "Em còn " + unanswered + " câu chưa trả lời. "
                    : ""}
                  Sau khi nộp, em sẽ không thể sửa bài.
                </DialogDescription>
                <DialogFooter>
                  <DialogClose render={<Button variant="outline" />}>
                    Quay lại
                  </DialogClose>
                  <Button
                    disabled={busy}
                    onClick={() => {
                      setConfirming(false);
                      void refresh("submit");
                    }}
                  >
                    Xác nhận nộp
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        )}
        {notice && !dirty && <Notice tone="success" title={notice} />}
        {error && (
          <Notice tone="error" title="Không thể cập nhật bài">
            {error}
            {retrySubmit && (
              <>
                <p>Giữ trang này và thử nộp lại khi có mạng.</p>
                <Button
                  className="mt-3"
                  variant="outline"
                  onClick={() => setConfirming(true)}
                  disabled={busy || submitted || saving}
                >
                  Thử nộp lại
                </Button>
              </>
            )}
          </Notice>
        )}
      </CardContent>
    </Card>
  );
}

export default function StudentPage(access: Access) {
  const [announcements, setAnnouncements] = useState<
    { id: number; title: string; body: string; publishedAt: string }[]
  >([]);
  const [items, setItems] = useState<Assignment[]>();
  const [assessments, setAssessments] = useState<Assessment[]>();
  const [practice, setPractice] = useState<PracticeItem[]>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [classCode, setClassCode] = useState("");
  useEffect(() => {
    let active = true;
    api("session/")
      .then(() =>
        Promise.all([
          work(access),
          attemptRequest(access, "read"),
          practiceRequest(access),
        ]),
      )
      .then(([result, assessmentResult, practiceResult]) => {
        if (active) {
          setClassCode(result.classCode);
          setItems(result.assignments);
          setAnnouncements(result.announcements ?? []);
          setAssessments(assessmentResult.assessments);
          setPractice(practiceResult.sets);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [access.join, access.token, retry]);
  const order = [
    "Đang làm bài kiểm tra",
    "Cần làm",
    "Đã hoàn thành",
    "Đã đóng hoặc hết hạn",
  ];
  const tasks = [
    ...(items ?? []).map((a) => ({
      status: a.answer ? order[2] : order[1],
      card: (
        <Card key={"a" + a.id}>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="wrap-anywhere">{a.title}</h2>
              {access.token && (
                <Badge variant={a.answer ? "secondary" : "outline"}>
                  {a.answer ? "Đã nộp" : "Chưa nộp"}
                </Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <p className="whitespace-pre-wrap wrap-anywhere">{a.prompt}</p>
            {access.token && (
              <Answer
                access={access}
                assignment={a}
                onSaved={(answer) =>
                  setItems((prev) =>
                    prev?.map((row) =>
                      row.id === a.id ? { ...row, answer } : row,
                    ),
                  )
                }
              />
            )}
          </CardContent>
        </Card>
      ),
    })),
    ...(assessments ?? []).map((test) => ({
      status:
        test.attempt &&
        test.attempt.status !== "in_progress" &&
        !test.attempt.retakeAvailable
          ? order[2]
          : test.status !== "published"
            ? order[3]
            : test.attempt?.status === "in_progress"
              ? order[0]
              : order[1],
      card: (
        <AssessmentCard
          key={"t" + test.id}
          access={access}
          assessment={test}
          onUpdated={(next) =>
            setAssessments((prev) =>
              prev?.map((row) => (row.id === next.id ? next : row)),
            )
          }
        />
      ),
    })),
    ...(practice ?? []).map((item) => ({
      status: item.latest
        ? order[2]
        : item.status === "published"
          ? order[1]
          : order[3],
      card: (
        <PracticeCard
          key={"p" + item.id}
          access={access}
          item={item}
          onUpdated={(next) =>
            setPractice((prev) =>
              prev?.map((row) => (row.id === next.id ? next : row)),
            )
          }
        />
      ),
    })),
  ];
  if (access.token)
    tasks.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  return (
    <main className="mx-auto grid max-w-3xl gap-4 p-4 sm:p-6">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">
          {access.token ? "Bài tập của em" : "Bài tập của lớp"}
        </h1>
        <ThemePicker />
      </header>
      {error ? (
        <>
          <Notice tone="error" title="Không mở được bài tập">
            {error}
          </Notice>
          {(error.includes("Liên kết") || error.includes("liên kết")) && (
            <p className="text-sm text-muted-foreground">
              Hãy yêu cầu giáo viên gửi lại liên kết mới. Không nhập hoặc chia
              sẻ mã liên kết ở nơi công khai.
            </p>
          )}
          <Button
            className="w-full sm:w-fit"
            onClick={() => {
              setError("");
              setRetry((n) => n + 1);
            }}
          >
            Thử tải lại
          </Button>
        </>
      ) : !items ? (
        <p role="status">Đang tải bài tập…</p>
      ) : (
        <>
          {classCode && (
            <p className="font-medium wrap-anywhere">Lớp {classCode}</p>
          )}
          <Notice
            tone="info"
            title={access.token ? "Liên kết cá nhân" : "Liên kết chung của lớp"}
          >
            {access.token
              ? "Không chia sẻ liên kết này. Đóng trang khi làm xong trên thiết bị dùng chung."
              : "Em có thể đọc đề tại đây. Hãy mở liên kết riêng giáo viên gửi để nộp bài."}
          </Notice>
          {access.token && (
            <Card aria-label="Tiến độ học tập">
              <CardHeader>
                <CardTitle className="text-base">Tiến độ của em</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-3">
                <div className="flex items-center justify-between gap-2 rounded-md border p-3">
                  <span>Tổng bài</span>
                  <Badge variant="secondary">
                    {(items?.length ?? 0) +
                      (assessments?.length ?? 0) +
                      (practice?.length ?? 0)}
                  </Badge>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-md border p-3">
                  <span>Đang làm</span>
                  <Badge variant="secondary">
                    {assessments?.filter(
                      (a) =>
                        a.status === "published" &&
                        a.attempt?.status === "in_progress",
                    ).length ?? 0}
                  </Badge>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-md border p-3">
                  <span>Đã nộp</span>
                  <Badge variant="secondary">
                    {(items?.filter((a) => Boolean(a.answer)).length ?? 0) +
                      (assessments?.filter(
                        (a) => a.attempt && a.attempt.status !== "in_progress",
                      ).length ?? 0) +
                      (practice?.filter((a) => Boolean(a.latest)).length ?? 0)}
                  </Badge>
                </div>
              </CardContent>
            </Card>
          )}
          {!!announcements.length && (
            <section aria-label="Thông báo lớp" className="grid gap-3">
              <h2 className="text-xl font-semibold">Thông báo lớp</h2>
              {announcements.map((item) => (
                <Card key={item.id}>
                  <CardHeader>
                    <CardTitle className="wrap-anywhere">
                      {item.title}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="whitespace-pre-wrap wrap-anywhere">
                      {item.body}
                    </p>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {new Date(item.publishedAt).toLocaleString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </section>
          )}
          {!items.length && !practice?.length && !assessments?.length && (
            <p>Hiện chưa có bài tập nào.</p>
          )}
          {tasks.map(({ status, card }, index) => (
            <Fragment key={card.key}>
              {access.token && tasks[index - 1]?.status !== status && (
                <h2 className="text-lg font-semibold">{status}</h2>
              )}
              {card}
            </Fragment>
          ))}
        </>
      )}
    </main>
  );
}

function Answer({
  access,
  assignment,
  onSaved,
}: {
  access: Access;
  assignment: Assignment;
  onSaved: (answer: string) => void;
}) {
  const [saved, setSaved] = useState(assignment.answer ?? "");
  const [draft, setDraft] = useState(saved);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useLeaveWarning(saved !== draft.trim());
  const id = "answer-" + assignment.id;
  return (
    <form
      className="grid gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !draft.trim()) return;
        setError("");
        setBusy(true);
        try {
          await work(access, assignment.id, draft);
          setSaved(draft.trim());
          onSaved(draft.trim());
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Label htmlFor={id}>Bài làm của em</Label>
      <Textarea
        id={id}
        required
        maxLength={10000}
        value={draft}
        disabled={busy}
        onChange={(e) => setDraft(e.target.value)}
        autoComplete="off"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status">
          {saved === draft.trim()
            ? saved
              ? "Đã nộp bài"
              : "Chưa nộp bài"
            : "Có thay đổi chưa nộp"}
        </p>
        <Button
          type="submit"
          disabled={busy || !draft.trim() || draft.trim() === saved}
        >
          <Send aria-hidden />
          {busy ? "Đang nộp…" : saved ? "Cập nhật bài nộp" : "Nộp bài"}
        </Button>
      </div>
      {error && (
        <Notice tone="error" title="Chưa nộp được bài">
          {error}
        </Notice>
      )}
    </form>
  );
}
