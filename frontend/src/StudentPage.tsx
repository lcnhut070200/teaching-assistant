import { points, describeScale, type Scale } from "./bonusRules";
import { Brand } from "./Brand";
import { pageTabs } from "./components/layout/PageChrome";
import { Section } from "./components/shared/Section";
import { PageState } from "./PageState";
import { EmptyState } from "./components/shared/EmptyState";
import { AttemptHistory, type AttemptSummary } from "./AttemptHistory";
import { PersonalLinkForm } from "./PersonalLinkForm";
import { Checkbox } from "./components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "./components/ui/radio-group";
import { Fragment, useEffect, useRef, useState } from "react";
import {
  ChartColumn,
  ListChecks,
  Send,
  ClipboardCheck,
  BookOpen,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "./components/ui/dialog";
import { api } from "./lib/api";
import { Button, buttonVariants } from "./components/ui/button";

import { Textarea } from "./components/ui/textarea";
import { Label } from "./components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";
import { Badge } from "./components/ui/badge";
import { Notice } from "./Notice";
import { ThemePicker } from "./components/shared/ThemePicker";
import { Tabs, TabsList, TabsTrigger } from "./components/ui/tabs";

type Assignment = {
  id: number;
  title: string;
  prompt: string;
  answer?: string;
};
type Access = {
  focus?: number;
  practiceFocus?: number;
  join: string;
  token: string;
};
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
    studentName?: string;
    assignments: Assignment[];
  }>("work/", body);
}

type AssessmentOption = { id: number; text: string; correct?: boolean };
type AssessmentQuestion = {
  id: number;
  prompt: string;
  kind: "single_choice" | "multiple_choice" | "short_text";
  points: number;
  options: AssessmentOption[];
  explanation?: string;
};
type Assessment = {
  id: number;
  title: string;
  instructions: string;
  status: string;
  startAt?: string | null;
  dueAt?: string | null;
  durationMinutes?: number | null;
  requireFullscreen?: boolean;
  blockTabSwitch?: boolean;
  maxViolations?: number;
  showScore?: boolean;
  showAnswers?: boolean;
  clockOffset: number;
  history?: AttemptSummary[];
  questions?: AssessmentQuestion[];
  attempt?: {
    status: string;
    score?: number | null;
    maxScore?: number | null;
    attemptNo?: number;
    endsAt?: string | null;
    retakeReason?: string;
    retakeAvailable?: boolean;
    retakeExpiresAt?: string | null;
    answers: { question: number; selected: number[]; response: string }[];
    violations?: number;
  };
};
type PracticeItem = {
  bonus?: number;
  bonusRules?: Scale;
  id: number;
  title: string;
  instructions: string;
  status: string;
  dueAt: string | null;
  history?: AttemptSummary[];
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

function StudentQuestion({
  question,
  index,
  total,
  questionRef,
  children,
}: {
  question: AssessmentQuestion;
  index: number;
  total: number;
  questionRef: React.Ref<HTMLDivElement>;
  children: React.ReactNode;
}) {
  return (
    <div
      ref={questionRef}
      tabIndex={-1}
      role="group"
      aria-label={`Câu ${index + 1}`}
      className="grid min-w-0 scroll-mt-32 gap-3 rounded-lg border p-4 wrap-anywhere"
    >
      <p className="font-medium">
        Câu {index + 1} / {total} · {question.points} điểm
      </p>
      <p className="whitespace-pre-wrap">{question.prompt}</p>
      {question.kind !== "short_text" && (
        <p className="text-sm text-muted-foreground">
          {question.kind === "single_choice"
            ? "Chọn một đáp án."
            : "Chọn tất cả đáp án đúng."}
        </p>
      )}
      {children}
    </div>
  );
}

function Choices({
  question,
  selected,
  disabled,
  correct,
  onChange,
}: {
  question: AssessmentQuestion;
  selected: number[];
  disabled: boolean;
  correct?: number[];
  onChange: (ids: number[]) => void;
}) {
  const single = question.kind === "single_choice";
  const rows = question.options.map((option, index) => {
    const picked = selected.includes(option.id);
    const right = correct?.includes(option.id);
    const state = right
      ? "border-success-border bg-success-surface text-success"
      : correct && picked
        ? "border-error-border bg-error-surface text-error"
        : picked
          ? "border-primary bg-primary/10"
          : "border-input";
    return (
      <Label
        key={option.id}
        className={
          "min-h-12 gap-3 rounded-lg border px-3 py-2 text-base leading-snug " +
          state +
          (disabled ? "" : " cursor-pointer hover:border-primary")
        }
      >
        {single ? (
          <RadioGroupItem value={option.id} aria-label={option.text} />
        ) : (
          <Checkbox
            disabled={disabled}
            aria-label={option.text}
            checked={picked}
            onCheckedChange={(value) =>
              onChange(
                value
                  ? [...selected, option.id]
                  : selected.filter((x) => x !== option.id),
              )
            }
          />
        )}
        <span aria-hidden className="font-bold">
          {String.fromCharCode(65 + index)}.
        </span>
        <span className="min-w-0 flex-1 whitespace-pre-wrap wrap-anywhere">
          {option.text}
        </span>
        {right ? (
          <span className="text-sm">Đúng</span>
        ) : correct && picked ? (
          <span className="text-sm">Sai</span>
        ) : null}
      </Label>
    );
  });
  return single ? (
    <RadioGroup
      aria-label={question.prompt}
      disabled={disabled}
      value={selected[0] ?? null}
      onValueChange={(value) => onChange([Number(value)])}
    >
      {rows}
    </RadioGroup>
  ) : (
    <div className="grid gap-2" role="group" aria-label={question.prompt}>
      {rows}
    </div>
  );
}
async function attemptRequest(
  access: Access,
  action: string,
  id?: number,
  answers?: unknown[],
  attemptNo?: number,
  violations?: number,
) {
  const body = new FormData();
  body.set("join", access.join);
  body.set("action", action);
  if (access.token) body.set("token", access.token);
  if (id !== undefined) body.set("id", String(id));
  if (answers) body.set("answers", JSON.stringify(answers));
  if (attemptNo !== undefined) body.set("attemptNo", String(attemptNo));
  if (violations !== undefined) body.set("violations", String(violations));
  const data = await api<{ assessments: Assessment[]; serverNow: string }>(
    "attempts/",
    body,
  );
  const clockOffset = data.serverNow
    ? Date.parse(data.serverNow) - Date.now()
    : 0;
  return {
    assessments: data.assessments.map((item) => ({ ...item, clockOffset })),
  };
}
async function practiceRequest(
  access: Access,
  key?: string,
  id?: number,
  answers?: unknown[],
  action: "read" | "submit" | "check" = id === undefined ? "read" : "submit",
) {
  const body = new FormData();
  body.set("join", access.join);
  body.set("action", action);
  if (access.token) body.set("token", access.token);
  if (id !== undefined) {
    body.set("id", String(id));
    body.set("requestId", key!);
    body.set("answers", JSON.stringify(answers ?? []));
  }
  return api<{
    sets: PracticeItem[];
    checked?: {
      question: number;
      correct: boolean;
      correctOptions: number[];
      explanation: string;
    };
  }>("practice-attempts/", body);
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
  const [current, setCurrent] = useState(0);
  const practiceQuestion = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (current > 0) practiceQuestion.current?.focus();
  }, [current]);
  const [checked, setChecked] = useState<{
    correct: boolean;
    correctOptions: number[];
    explanation: string;
  }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useLeaveWarning(Object.values(answers).some((picks) => picks.length > 0));
  const checkAnswer = async () => {
    const q = questions[current];
    const selected = answers[q.id] ?? [];
    if (!selected.length || !access.token) return;
    setBusy(true);
    setError("");
    try {
      const result = await practiceRequest(
        access,
        key,
        item.id,
        [{ question: q.id, selected }],
        "check",
      );
      if (result.checked) setChecked(result.checked);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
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
        <h2 className="flex items-center gap-2 text-base font-semibold wrap-anywhere [&_svg]:size-5 [&_svg]:shrink-0 [&_svg]:text-primary">
          <BookOpen aria-hidden />
          {item.title}
        </h2>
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
          <Notice
            tone="error"
            title={
              access.token
                ? "Chưa xử lý được câu trả lời"
                : "Chưa vào được bộ đề"
            }
          >
            {error}
          </Notice>
        )}
        {item.status !== "published" && (
          <Notice
            tone="warning"
            title={item.status === "expired" ? "Đã hết hạn" : "Bộ đề đã đóng"}
          />
        )}
        {access.token && item.bonusRules && !review && (
          <p className="text-sm rounded-lg bg-muted p-3">
            <strong>Điểm cộng theo lượt tốt nhất /10</strong> ·{" "}
            {describeScale(item.bonusRules)}
          </p>
        )}
        {!access.token ? (
          access.practiceFocus ? (
            item.status === "published" && (
              <PersonalLinkForm join={access.join} id={item.id} practice />
            )
          ) : (
            <Notice tone="info" title="Bộ đề ôn tập">
              Mở liên kết riêng để luyện tập và xem giải thích.
            </Notice>
          )
        ) : review && item.latest ? (
          <>
            <Notice
              tone="success"
              title={`Kết quả gần nhất: ${item.latest.score}/${item.latest.maxScore}`}
            >
              Đã hoàn thành {item.attempts} lượt luyện tập.
              {item.bonus != null && (
                <p>Điểm cộng theo lượt tốt nhất · +{points(item.bonus)}</p>
              )}
            </Notice>
            <AttemptHistory questions={questions} history={item.history} />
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
                  setCurrent(0);
                  setChecked(undefined);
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
              {(() => {
                const q = questions[current];
                if (!q)
                  return (
                    <EmptyState
                      compact
                      kind="exams"
                      title="Đề chưa có câu hỏi."
                    />
                  );
                const result = checked;
                const selected = answers[q.id] ?? [];
                return (
                  <StudentQuestion
                    key={q.id}
                    question={q}
                    index={current}
                    total={questions.length}
                    questionRef={practiceQuestion}
                  >
                    <Choices
                      question={q}
                      selected={selected}
                      disabled={busy || !!result}
                      correct={result?.correctOptions}
                      onChange={(ids) =>
                        setAnswers({ ...answers, [q.id]: ids })
                      }
                    />
                    {result && (
                      <Notice
                        tone={result.correct ? "success" : "error"}
                        title={result.correct ? "Chính xác" : "Chưa chính xác"}
                      >
                        {!result.correct && (
                          <p>
                            Đáp án đúng ·{" "}
                            {q.options
                              .filter((o) =>
                                result.correctOptions.includes(o.id),
                              )
                              .map((o) => o.text)
                              .join(", ")}
                          </p>
                        )}
                        {result.explanation}
                      </Notice>
                    )}
                    {!result ? (
                      <Button
                        onClick={() => void checkAnswer()}
                        disabled={busy || !selected.length}
                      >
                        Kiểm tra đáp án
                      </Button>
                    ) : current < questions.length - 1 ? (
                      <Button
                        onClick={() => {
                          setChecked(undefined);
                          setCurrent((n) => n + 1);
                        }}
                      >
                        Câu tiếp theo
                      </Button>
                    ) : null}
                  </StudentQuestion>
                );
              })()}
              {checked && current === questions.length - 1 && (
                <Button onClick={() => void submit()} disabled={busy}>
                  Nộp lượt luyện tập
                </Button>
              )}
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
  const [violations, setViolations] = useState(
    assessment.attempt?.violations ?? 0,
  );
  const [fullscreenActive, setFullscreenActive] = useState(
    () => !assessment.requireFullscreen || Boolean(document.fullscreenElement),
  );
  const [clock, setClock] = useState(Date.now);
  const pending = useRef(false);
  const dirty = saved !== answers;
  const started = Boolean(assessment.attempt);
  const submitted = started && assessment.attempt?.status !== "in_progress";
  const now = clock + assessment.clockOffset;
  const start = assessment.startAt ? Date.parse(assessment.startAt) : 0;
  const scheduled = assessment.status === "scheduled" && now < start;
  const endAt = (!submitted && assessment.attempt?.endsAt) || assessment.dueAt;
  const remaining = endAt
    ? Math.max(0, Math.ceil((Date.parse(endAt) - now) / 1000))
    : null;
  const closed =
    scheduled ||
    remaining === 0 ||
    (assessment.status !== "scheduled" && assessment.status !== "published");
  useEffect(() => {
    if (!scheduled && (closed || !endAt || submitted)) return;
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [scheduled, closed, endAt, submitted]);
  useEffect(() => {
    if (closed) setConfirming(false);
    if (assessment.status === "published" && remaining === 0)
      onUpdated({ ...assessment, status: "expired" });
  }, [closed, remaining, assessment.status]);
  const unanswered =
    assessment.questions?.filter(
      (q) => !answers[q.id]?.selected.length && !answers[q.id]?.response.trim(),
    ).length ?? 0;
  async function refresh(
    action: "start" | "save" | "submit" | "read",
    violationOverride?: number,
  ) {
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
        action === "start" || action === "read" ? undefined : rows,
        assessment.attempt?.attemptNo,
        violations,
      );
      const next = result.assessments.find((a) => a.id === assessment.id);
      if (!next?.attempt) throw new Error("Hãy kiểm tra lại trạng thái bài.");
      setClock(Date.now());
      onUpdated(next);
      setViolations((n) =>
        action === "start"
          ? (next.attempt?.violations ?? 0)
          : Math.max(n, next.attempt?.violations ?? 0),
      );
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
            : action === "read"
              ? "Đã cập nhật kết quả."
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
  const [current, setCurrent] = useState(() =>
    Math.max(
      0,
      questions.findIndex(
        (q) =>
          !answers[q.id]?.selected.length && !answers[q.id]?.response.trim(),
      ),
    ),
  );
  const questionRef = useRef<HTMLDivElement>(null);
  const hasKey = questions.some(
    (q) =>
      q.explanation !== undefined ||
      q.options.some((o) => o.correct !== undefined),
  );
  const canReview =
    submitted &&
    questions.length > 0 &&
    (assessment.attempt?.score != null || hasKey);
  const q = questions[current];
  const value = q && (answers[q.id] ?? { selected: [], response: "" });
  function goToQuestion(index: number) {
    if (dirty && !saving && !busy && !error) void refresh("save");
    setCurrent(index);
    requestAnimationFrame(() => {
      questionRef.current?.focus({ preventScroll: true });
      questionRef.current?.scrollIntoView({ block: "nearest" });
    });
  }
  const supervision = Boolean(
    assessment.blockTabSwitch || assessment.requireFullscreen,
  );
  useEffect(() => {
    if (!editing || !dirty || saving || busy || confirming || error) return;
    const timer = window.setTimeout(() => void refresh("save"), 1200);
    return () => window.clearTimeout(timer);
  }, [answers, dirty, editing, saving, busy, confirming, error]);
  const limit = assessment.maxViolations ?? 3;
  const forced = supervision && violations >= limit;
  const paused =
    editing && (forced || (assessment.requireFullscreen && !fullscreenActive));
  const unsynced =
    editing && violations > (assessment.attempt?.violations ?? 0);
  const [fullscreenError, setFullscreenError] = useState("");
  useLeaveWarning(editing && (dirty || busy || unsynced));
  useEffect(() => {
    // Serialize supervision saves with any pending autosave. Read the latest
    // answers from this render, never from an old event handler.
    if (unsynced && !saving && !busy && !error)
      void refresh(forced ? "submit" : "save");
  }, [unsynced, saving, busy, error, forced, violations]);
  useEffect(() => {
    if (!editing || !supervision) return;
    let away = false;
    function changed() {
      const fullscreen = Boolean(document.fullscreenElement);
      setFullscreenActive(fullscreen);
      const outside = Boolean(
        (assessment.blockTabSwitch && document.hidden) ||
        (assessment.requireFullscreen && !fullscreen),
      );
      if (outside && !away) {
        setConfirming(false);
        setViolations((count) => Math.min(count + 1, limit));
      }
      away = outside;
    }
    // Reopening a saved test requires fullscreen again but isn't a new exit.
    away = Boolean(assessment.requireFullscreen && !document.fullscreenElement);
    setFullscreenActive(Boolean(document.fullscreenElement));
    document.addEventListener("visibilitychange", changed);
    document.addEventListener("fullscreenchange", changed);
    return () => {
      document.removeEventListener("visibilitychange", changed);
      document.removeEventListener("fullscreenchange", changed);
    };
  }, [
    editing,
    supervision,
    limit,
    assessment.blockTabSwitch,
    assessment.requireFullscreen,
  ]);
  async function recoverFullscreen() {
    setFullscreenError("");
    if (
      !document.fullscreenEnabled ||
      !document.documentElement.requestFullscreen
    ) {
      setFullscreenError(
        "Trình duyệt không hỗ trợ toàn màn hình. Hãy dùng trình duyệt khác hoặc liên hệ giáo viên.",
      );
      return false;
    }
    try {
      if (!document.fullscreenElement)
        await document.documentElement.requestFullscreen();
      setFullscreenActive(Boolean(document.fullscreenElement));
      return Boolean(document.fullscreenElement);
    } catch {
      setFullscreenError(
        "Hãy cho phép toàn màn hình trong trình duyệt để tiếp tục.",
      );
      return false;
    }
  }
  async function startExam() {
    if (assessment.requireFullscreen && !(await recoverFullscreen())) return;
    await refresh("start");
  }
  return (
    <Card>
      <CardHeader>
        <h2 className="flex items-center gap-2 text-base font-semibold wrap-anywhere [&_svg]:size-5 [&_svg]:shrink-0 [&_svg]:text-primary">
          <ClipboardCheck aria-hidden />
          {assessment.title}
        </h2>
        {!editing && assessment.startAt && (
          <p>
            Mở đề ·{" "}
            {new Date(assessment.startAt).toLocaleString("vi-VN", {
              timeZone: "Asia/Ho_Chi_Minh",
            })}{" "}
            (giờ Việt Nam)
          </p>
        )}
        {!editing && assessment.durationMinutes && (
          <p>
            Thời gian làm bài: {assessment.durationMinutes} phút.
            {!submitted && " Hãy nộp trước khi hết giờ hoặc đến hạn đóng đề."}
          </p>
        )}
        {!editing && assessment.dueAt && (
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
        {scheduled && (
          <Notice tone="info" title="Chưa đến giờ làm bài">
            Em có thể bắt đầu khi đến giờ mở đề.
          </Notice>
        )}
        {closed && !scheduled && (
          <Notice
            tone="warning"
            title={
              assessment.status === "expired" || remaining === 0
                ? "Bài kiểm tra đã hết hạn"
                : "Đã đóng bài kiểm tra."
            }
          >
            Không thể nộp thêm bài. Nếu cần hỗ trợ, hãy liên hệ giáo viên.
          </Notice>
        )}
        {supervision &&
          !closed &&
          access.token &&
          (!submitted || assessment.attempt?.retakeAvailable) && (
            <Notice
              tone={editing && violations ? "warning" : "info"}
              title="Quy định phòng thi"
            >
              {assessment.requireFullscreen &&
                "Bài thi yêu cầu toàn màn hình. "}
              {assessment.blockTabSwitch && "Không chuyển sang tab khác. "}
              Bài tự nộp sau {limit} lần vi phạm.
              {editing && violations > 0 && (
                <p>
                  Đã ghi nhận {violations}/{limit} lần rời màn hình.
                </p>
              )}
              {error && unsynced && (
                <Button
                  variant="outline"
                  onClick={() => void refresh(forced ? "submit" : "save")}
                >
                  Thử gửi lại
                </Button>
              )}
            </Notice>
          )}
        {submitted && forced && (
          <Notice
            tone="warning"
            title="Bài đã tự nộp vì đạt giới hạn vi phạm."
          />
        )}
        {fullscreenError && <Notice tone="error" title={fullscreenError} />}
        {editing &&
          !forced &&
          assessment.requireFullscreen &&
          !fullscreenActive && (
            <Notice tone="warning" title="Cần bật toàn màn hình">
              Bài thi đang yêu cầu toàn màn hình để giảm gián đoạn.
              <Button
                className="mt-2"
                variant="outline"
                onClick={() => void recoverFullscreen()}
              >
                Bật lại toàn màn hình
              </Button>
            </Notice>
          )}
        {started && !closed && !submitted && (
          <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3 text-sm shadow-sm">
            {remaining !== null && (
              <strong
                role="timer"
                className={
                  remaining <= 300
                    ? "text-warning tabular-nums"
                    : "text-primary tabular-nums"
                }
              >
                Còn {Math.floor(remaining / 60)} phút {remaining % 60} giây
              </strong>
            )}
            <p role="status">
              Đã trả lời {questions.length - unanswered}/{questions.length} câu.{" "}
              {saving
                ? "Đang lưu…"
                : dirty
                  ? "Chưa lưu thay đổi."
                  : "Tự động lưu khi em trả lời."}
            </p>
          </div>
        )}
        {editing && !paused && questions.length > 1 && (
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
                  aria-current={i === current ? "step" : undefined}
                  variant={
                    i === current ? "default" : done ? "secondary" : "outline"
                  }
                  className="min-h-11 min-w-11"
                  aria-label={`Đến câu ${i + 1}, ${done ? "đã trả lời" : "chưa trả lời"}`}
                  onClick={() => goToQuestion(i)}
                >
                  {i + 1}
                  {done ? " ✓" : ""}
                </Button>
              );
            })}
          </nav>
        )}
        {!access.token && !closed && assessment.id === access.focus && (
          <PersonalLinkForm join={access.join} id={assessment.id} />
        )}
        {!access.token && !closed && assessment.id !== access.focus && (
          <Notice tone="info" title="Đề thi">
            Mở liên kết cá nhân để bắt đầu và nộp bài.
          </Notice>
        )}
        {access.token && !closed && !started && (
          <Button onClick={() => void startExam()} disabled={busy}>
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
        {submitted && assessment.attempt?.score != null && (
          <Notice tone="info" title="Kết quả bài kiểm tra">
            Điểm của em: {assessment.attempt.score}/
            {assessment.attempt.maxScore}.
          </Notice>
        )}
        {submitted &&
          assessment.attempt?.status === "submitted" &&
          assessment.attempt.score == null && (
            <p role="status">
              {assessment.showScore && !closed
                ? "Điểm sẽ hiện khi kỳ thi kết thúc."
                : "Giáo viên chưa công bố điểm."}
            </p>
          )}
        {submitted && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void refresh("read")}
          >
            Cập nhật kết quả
          </Button>
        )}
        {!editing && (
          <AttemptHistory questions={questions} history={assessment.history} />
        )}
        {canReview && (
          <Section
            level={3}
            icon={ListChecks}
            title="Xem lại bài làm"
            defaultOpen={hasKey}
          >
            <section
              className="grid gap-3 wrap-anywhere"
              aria-label="Bài làm đã nộp"
            >
              {!hasKey && (
                <p className="text-sm text-muted-foreground">
                  {assessment.showAnswers && !closed
                    ? "Đáp án đúng sẽ hiện sau khi đề đóng."
                    : "Giáo viên chưa công bố đáp án đúng."}
                </p>
              )}
              {hasKey && (
                <h4 className="text-base font-semibold">
                  {questions.some((q) => q.explanation)
                    ? "Đáp án và lời giải"
                    : "Đáp án"}
                </h4>
              )}
              {questions.map((q, index) => {
                const answer = assessment.attempt?.answers.find(
                  (a) => a.question === q.id,
                );
                return (
                  <div key={q.id} className="grid gap-2 rounded-lg border p-3">
                    <p className="font-medium">
                      Câu {index + 1} · {q.points} điểm
                    </p>
                    <p className="whitespace-pre-wrap">{q.prompt}</p>
                    {q.kind === "short_text" ? (
                      <p className="whitespace-pre-wrap">
                        Trả lời của em: {answer?.response || "(bỏ trống)"}
                      </p>
                    ) : (
                      !answer?.selected.length && <p>Em chưa chọn đáp án.</p>
                    )}
                    {q.options.map((option) => (
                      <p
                        key={option.id}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <span className="whitespace-pre-wrap">
                          {option.text}
                        </span>
                        {option.correct && (
                          <Badge className="bg-success-surface text-success border-success-border">
                            Đáp án đúng
                          </Badge>
                        )}
                        {answer?.selected.includes(option.id) && (
                          <Badge
                            variant={
                              option.correct === false
                                ? "destructive"
                                : "secondary"
                            }
                          >
                            Em đã chọn
                          </Badge>
                        )}
                      </p>
                    ))}
                    {q.explanation && (
                      <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                        Lời giải: {q.explanation}
                      </p>
                    )}
                  </div>
                );
              })}
            </section>
          </Section>
        )}
        {access.token &&
          submitted &&
          assessment.attempt?.retakeAvailable &&
          !closed && (
            <>
              <p className="text-sm">
                Em có một lượt làm lại. Bài mới sẽ để trống và bài cũ được giữ
                nguyên.
                {assessment.attempt.retakeReason && (
                  <span className="block wrap-anywhere">
                    Lý do · {assessment.attempt.retakeReason}
                  </span>
                )}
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
                onClick={() => void startExam()}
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
        {editing && !paused && q && (
          <StudentQuestion
            key={q.id}
            question={q}
            index={current}
            total={questions.length}
            questionRef={questionRef}
          >
            {q.kind === "short_text" ? (
              <Textarea
                aria-label={`Câu ${current + 1}`}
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
              <Choices
                question={q}
                selected={value.selected}
                disabled={busy}
                onChange={(selected) => {
                  setError("");
                  setNotice("");
                  setAnswers({
                    ...answers,
                    [q.id]: { ...value, selected },
                  });
                }}
              />
            )}
            {questions.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {current > 0 && (
                  <Button
                    variant="outline"
                    className="flex-1"
                    onClick={() => goToQuestion(current - 1)}
                  >
                    Câu trước
                  </Button>
                )}
                {current < questions.length - 1 && (
                  <Button
                    className="flex-1"
                    onClick={() => goToQuestion(current + 1)}
                  >
                    Câu tiếp theo
                  </Button>
                )}
              </div>
            )}
          </StudentQuestion>
        )}
        {editing && !paused && (
          <div className="grid gap-2 border-t pt-4 sm:grid-cols-2">
            <Button
              variant="outline"
              disabled={busy || saving}
              onClick={() => void refresh("save")}
            >
              Lưu bài làm
            </Button>
            <Button
              disabled={busy || saving}
              variant={current < questions.length - 1 ? "outline" : "default"}
              onClick={() => setConfirming(true)}
            >
              Nộp bài kiểm tra
            </Button>
            <Dialog open={confirming} onOpenChange={setConfirming}>
              <DialogContent className="[&_[data-slot=button]]:min-h-11">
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
  const [items, setItems] = useState<Assignment[]>();
  const [assessments, setAssessments] = useState<Assessment[]>();
  const [practice, setPractice] = useState<PracticeItem[]>();
  const focused = Boolean(access.focus || access.practiceFocus);
  const params = new URLSearchParams(location.hash.slice(1));
  const section = params.get("section");
  function link(category: string, id?: number) {
    const hash = new URLSearchParams({ join: access.join });
    if (access.token) hash.set("token", access.token);
    hash.set("section", category);
    if (id)
      hash.set(category === "practice" ? "practice" : "focus", String(id));
    return "#" + hash.toString();
  }
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [studentName, setStudentName] = useState("");
  const [classCode, setClassCode] = useState("");
  useEffect(() => {
    let active = true;
    api<{ staff?: boolean }>("session/")
      .then((session) => {
        if (session.staff) {
          location.replace("/admin");
          throw new Error("Đang mở trang quản trị.");
        }
      })
      .then(() =>
        Promise.all([
          work(access),
          attemptRequest(access, "read"),
          practiceRequest(access),
        ]),
      )
      .then(([result, assessmentResult, practiceResult]) => {
        if (active) {
          setStudentName(access.token ? (result.studentName ?? "") : "");
          if (access.practiceFocus) {
            const set = practiceResult.sets.find(
              (x) => x.id === access.practiceFocus,
            );
            if (!set)
              throw new Error(
                "Không tìm thấy bộ đề ôn tập trong lớp. Hãy kiểm tra lại liên kết riêng.",
              );
            setClassCode(result.classCode);
            setItems([]);
            setAssessments([]);
            setPractice([set]);
            return;
          }
          if (access.focus) {
            const exam = assessmentResult.assessments.find(
              (x) => x.id === access.focus,
            );
            if (!exam)
              throw new Error(
                "Không tìm thấy đề thi trong lớp của em. Hãy kiểm tra lại liên kết riêng.",
              );
            setClassCode(result.classCode);
            setItems([]);
            setPractice([]);
            setAssessments([exam]);
            return;
          }
          setClassCode(result.classCode);
          setItems(result.assignments);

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
  }, [access.join, access.token, access.focus, access.practiceFocus, retry]);
  const order = [
    "Đang làm bài kiểm tra",
    "Cần làm",
    "Đã hoàn thành",
    "Đã đóng hoặc hết hạn",
    "Sắp mở",
  ];
  const tasks = [
    ...(items ?? []).map((a) => ({
      category: "assignments" as const,
      entry: a,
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
      category: "assessments" as const,
      entry: test,
      status:
        test.attempt &&
        test.attempt.status !== "in_progress" &&
        !test.attempt.retakeAvailable
          ? order[2]
          : test.status === "scheduled"
            ? order[4]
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
      category: "practice" as const,
      entry: item,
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
  const folders = [
    { id: "assessments", label: "Đề thi", count: assessments?.length ?? 0 },
    { id: "practice", label: "Ôn tập", count: practice?.length ?? 0 },
    ...(items?.length
      ? [{ id: "assignments", label: "Bài tập", count: items.length }]
      : []),
  ];
  const studentSection =
    folders.find((f) => f.id === section)?.id ??
    folders.find((f) => f.count)?.id ??
    "assessments";
  const visibleTasks = tasks
    .filter((task) => focused || task.category === studentSection)
    .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  const progressCounts = order.reduce<Record<string, number>>(
    (counts, status) => {
      counts[status] = tasks.filter((task) => task.status === status).length;
      return counts;
    },
    {},
  );
  const totalProgress = tasks.length;
  const completed = tasks.filter(
    (t) =>
      t.status === order[2] ||
      (t.category === "assessments" &&
        (t.entry.attempt?.retakeAvailable || t.entry.history?.length)),
  ).length;
  return (
    <main className="mx-auto grid w-full max-w-4xl gap-4 p-3 sm:gap-5 sm:p-6 [&_[data-slot=button]]:min-h-11 [&_a]:min-h-11">
      <header className="grid gap-2">
        <Brand className="text-sm" />
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            {access.practiceFocus
              ? "Ôn tập"
              : access.focus
                ? "Đề thi"
                : access.token
                  ? "Bài tập của em"
                  : "Bài tập của lớp"}
          </h1>
          <div className="[&_[role=combobox]]:size-11">
            <ThemePicker compact />
          </div>
        </div>
        {classCode && (
          <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            {studentName && !error && (
              <strong className="text-base text-foreground wrap-anywhere">
                {studentName}
              </strong>
            )}
            <span>Lớp {classCode}</span>
          </p>
        )}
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
          {focused && access.token && (
            <PersonalLinkForm
              id={(access.practiceFocus || access.focus)!}
              practice={!!access.practiceFocus}
            />
          )}
        </>
      ) : !items ? (
        <PageState inline loading="Đang tải bài tập…" />
      ) : (
        <>
          {!focused && (
            <Notice
              tone="info"
              title={
                access.token ? "Liên kết cá nhân" : "Liên kết chung của lớp"
              }
            >
              {access.token
                ? "Không chia sẻ liên kết này. Đóng trang khi làm xong trên thiết bị dùng chung."
                : "Em có thể đọc đề tại đây. Hãy mở liên kết riêng giáo viên gửi để nộp bài."}
            </Notice>
          )}
          {access.token && !focused && (
            <Section
              ariaLabel="Tiến độ học tập"
              title="Tiến độ của em"
              icon={ChartColumn}
              summary={completed + "/" + totalProgress + " bài hoàn thành"}
            >
              <p className="text-sm text-muted-foreground">
                Các bài được chia theo trạng thái để em biết việc cần làm tiếp
                theo.
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(
                  [
                    ["Tổng bài", totalProgress],
                    ["Cần làm", progressCounts[order[1]]],
                    ["Đang làm", progressCounts[order[0]]],
                    ["Đã nộp", completed],
                  ] as const
                ).map(([label, n]) => (
                  <div
                    key={label}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"
                  >
                    <span>{label}</span>
                    <Badge variant="secondary">{n}</Badge>
                  </div>
                ))}
                <div className="col-span-full grid gap-2">
                  <p className="text-sm">
                    Sắp mở {progressCounts[order[4]]} · Đã đóng chưa nộp{" "}
                    {
                      tasks.filter(
                        (t) =>
                          t.status === order[3] &&
                          !(
                            t.category === "assessments" &&
                            t.entry.history?.length
                          ),
                      ).length
                    }
                  </p>
                  <div
                    role="progressbar"
                    aria-label="Tỷ lệ hoàn thành"
                    aria-valuemin={0}
                    aria-valuemax={totalProgress || 1}
                    aria-valuenow={completed}
                    className="h-2 overflow-hidden rounded-full bg-muted"
                  >
                    <div
                      className="h-full rounded-full bg-primary transition-[width]"
                      style={{
                        width: `${totalProgress ? (completed / totalProgress) * 100 : 0}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            </Section>
          )}
          {focused ? (
            <div className="flex flex-wrap items-center gap-2 border-b pb-3">
              <a
                className={buttonVariants({ variant: "outline" })}
                href={link(access.practiceFocus ? "practice" : "assessments")}
              >
                ← Danh sách {access.practiceFocus ? "ôn tập" : "đề thi"}
              </a>
            </div>
          ) : (
            <Tabs
              value={studentSection}
              onValueChange={(value) => {
                location.hash = link(String(value));
              }}
            >
              <TabsList
                className={pageTabs + " grid-flow-col auto-cols-fr"}
                aria-label="Loại bài tập của em"
              >
                {folders.map((f) => (
                  <TabsTrigger key={f.id} value={f.id}>
                    {f.label} ({f.count})
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          )}
          {!visibleTasks.length && (
            <EmptyState
              kind={tasks.length ? "filter" : "exams"}
              title={
                tasks.length
                  ? "Chưa có nội dung trong mục này."
                  : "Hiện chưa có bài tập nào."
              }
              description={
                tasks.length
                  ? "Chọn mục khác để xem các bài còn lại."
                  : "Bài tập sẽ hiện ở đây khi giáo viên giao bài."
              }
            />
          )}
          {visibleTasks.map(({ status, card, category, entry }, index) => (
            <Fragment key={card.key}>
              {access.token &&
                !focused &&
                visibleTasks[index - 1]?.status !== status && (
                  <h2 className="text-lg font-semibold">{status}</h2>
                )}
              {focused || category === "assignments" ? (
                card
              ) : (
                <Card size="sm">
                  <CardContent className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 grid gap-1">
                      <h3 className="font-semibold wrap-anywhere">
                        {entry.title}
                      </h3>
                      {access.token && category === "assessments" && (
                        <Badge variant="outline">
                          {entry.attempt?.retakeAvailable
                            ? "Có thể làm lại"
                            : entry.attempt?.status === "needs_review"
                              ? "Đã nộp · Chờ chấm"
                              : entry.attempt?.status === "submitted"
                                ? entry.attempt.score == null
                                  ? "Đã chấm"
                                  : `Đã chấm · ${entry.attempt.score}/${entry.attempt.maxScore}`
                                : status === order[1]
                                  ? "Chưa bắt đầu"
                                  : status}
                        </Badge>
                      )}
                      {category === "assessments" &&
                        entry.status === "scheduled" &&
                        entry.startAt && (
                          <p className="text-sm">
                            Mở đề ·{" "}
                            {new Date(entry.startAt).toLocaleString("vi-VN", {
                              timeZone: "Asia/Ho_Chi_Minh",
                            })}
                          </p>
                        )}
                      {entry.dueAt && (
                        <p className="text-sm text-muted-foreground">
                          Hạn làm bài ·{" "}
                          {new Date(entry.dueAt).toLocaleString("vi-VN", {
                            timeZone: "Asia/Ho_Chi_Minh",
                          })}
                        </p>
                      )}
                    </div>
                    <a
                      className={buttonVariants({
                        variant: status === order[1] ? "default" : "outline",
                      })}
                      href={link(category, entry.id)}
                    >
                      {!access.token ||
                      status === order[3] ||
                      status === order[4]
                        ? "Xem thông tin"
                        : category === "assessments" &&
                            entry.attempt?.retakeAvailable
                          ? "Xem lượt làm lại"
                          : status === order[2]
                            ? "Xem kết quả"
                            : status === order[0]
                              ? "Tiếp tục"
                              : "Làm bài"}
                    </a>
                  </CardContent>
                </Card>
              )}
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
