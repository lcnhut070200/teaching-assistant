import { useEffect, useState } from "react";
import { Send, ClipboardCheck } from "lucide-react";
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
  return api<{ assignments: Assignment[] }>("work/", body);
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
  questions?: AssessmentQuestion[];
  attempt?: {
    status: string;
    answers: { question: number; selected: number[]; response: string }[];
  };
};
async function attemptRequest(
  access: Access,
  action: string,
  id?: number,
  answers?: unknown[],
) {
  const body = new FormData();
  body.set("join", access.join);
  body.set("action", action);
  if (access.token) body.set("token", access.token);
  if (id !== undefined) body.set("id", String(id));
  if (answers) body.set("answers", JSON.stringify(answers));
  return api<{ assessments: Assessment[] }>("attempts/", body);
}

function AssessmentCard({
  access,
  assessment: initial,
}: {
  access: Access;
  assessment: Assessment;
}) {
  const [assessment, setAssessment] = useState(initial);
  const [answers, setAnswers] = useState<
    Record<number, { selected: number[]; response: string }>
  >(() =>
    Object.fromEntries(
      (initial.attempt?.answers ?? []).map((a) => [
        a.question,
        { selected: a.selected, response: a.response },
      ]),
    ),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirming, setConfirming] = useState(false);
  const started = Boolean(assessment.attempt);
  const closed = assessment.status === "closed";
  const submitted = started && assessment.attempt?.status !== "in_progress";
  const unanswered =
    assessment.questions?.filter(
      (q) => !answers[q.id]?.selected.length && !answers[q.id]?.response.trim(),
    ).length ?? 0;
  async function refresh(action: "start" | "save" | "submit") {
    setBusy(true);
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
      );
      const next = result.assessments.find((a) => a.id === assessment.id);
      if (next) {
        setAssessment(next);
        setAnswers(
          Object.fromEntries(
            (next.attempt?.answers ?? []).map((a) => [
              a.question,
              { selected: a.selected, response: a.response },
            ]),
          ),
        );
      }
      setNotice(
        action === "submit"
          ? ""
          : action === "save"
            ? "Đã lưu bản nháp."
            : "Đã bắt đầu bài kiểm tra.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const questions = assessment.questions ?? [];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 wrap-anywhere">
          <ClipboardCheck aria-hidden />
          {assessment.title}
        </CardTitle>
        {assessment.instructions && (
          <p className="whitespace-pre-wrap text-sm text-muted-foreground wrap-anywhere">
            {assessment.instructions}
          </p>
        )}
      </CardHeader>
      <CardContent className="grid gap-5">
        {closed && <p>Đã đóng bài kiểm tra.</p>}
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
        {started &&
          !closed &&
          !submitted &&
          questions.map((q, i) => {
            const value = answers[q.id] ?? { selected: [], response: "" };
            return (
              <div
                key={q.id}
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
              disabled={busy}
              onClick={() => void refresh("save")}
            >
              Lưu bài làm
            </Button>
            <Button disabled={busy} onClick={() => setConfirming(true)}>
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
        {notice && <Notice tone="success" title={notice} />}
        {error && (
          <Notice tone="error" title="Không thể cập nhật bài">
            {error}
          </Notice>
        )}
      </CardContent>
    </Card>
  );
}

export default function StudentPage(access: Access) {
  const [items, setItems] = useState<Assignment[]>();
  const [assessments, setAssessments] = useState<Assessment[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    api("session/")
      .then(() => Promise.all([work(access), attemptRequest(access, "read")]))
      .then(([result, assessmentResult]) => {
        if (active) {
          setItems(result.assignments);
          setAssessments(assessmentResult.assessments);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [access.join, access.token]);
  return (
    <main className="mx-auto grid max-w-3xl gap-4 p-4 sm:p-6">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">
          {access.token ? "Bài tập của em" : "Bài tập của lớp"}
        </h1>
        <ThemePicker />
      </header>
      {error ? (
        <Notice tone="error" title="Không mở được bài tập">
          {error}
        </Notice>
      ) : !items ? (
        <p role="status">Đang tải bài tập…</p>
      ) : (
        <>
          <Notice
            tone="info"
            title={access.token ? "Liên kết cá nhân" : "Liên kết chung của lớp"}
          >
            {access.token
              ? "Không chia sẻ liên kết này. Đóng trang khi làm xong trên thiết bị dùng chung."
              : "Em có thể đọc đề tại đây. Hãy mở liên kết riêng giáo viên gửi để nộp bài."}
          </Notice>
          {!items.length && !assessments?.length && (
            <p>Hiện chưa có bài tập nào.</p>
          )}
          {items.map((a) => (
            <Card key={a.id}>
              <CardHeader>
                <CardTitle>
                  <h2 className="wrap-anywhere">{a.title}</h2>
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4">
                <p className="whitespace-pre-wrap wrap-anywhere">{a.prompt}</p>
                {access.token && <Answer access={access} assignment={a} />}
              </CardContent>
            </Card>
          ))}
          {assessments?.map((test) => (
            <AssessmentCard key={test.id} access={access} assessment={test} />
          ))}
        </>
      )}
    </main>
  );
}

function Answer({
  access,
  assignment,
}: {
  access: Access;
  assignment: Assignment;
}) {
  const [saved, setSaved] = useState(assignment.answer ?? "");
  const [draft, setDraft] = useState(saved);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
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
