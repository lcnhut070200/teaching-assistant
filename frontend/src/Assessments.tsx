import {
  PageBreadcrumb,
  pageTitle,
  SearchField,
  PageToolbar,
} from "./components/layout/PageChrome";
import { focusClassSettings } from "./routes";
import { examRoute } from "./routes";
import { ExamShare } from "./ExamShare";
import { ExamCopy } from "./ExamCopy";
import { ClassAccess } from "./ClassAccess";
import {
  Clock3,
  CalendarDays,
  BookOpen,
  CalendarClock,
  ArrowLeft,
  Pencil,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogHeader,
  DialogFooter,
} from "./components/ui/dialog";
import {
  QuestionEditor,
  type Question,
  blank,
  questionTypeLabel,
  AnswerGrid,
  questionError,
  startedQuestion,
  focusQuestion,
  editableOptions,
} from "./QuestionEditor";
import { toast } from "./components/ui/toast";
import { DateTimeField } from "./components/shared/DateTimeField";
import { Choice } from "./Schedule";
import { useState, useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  RefreshCw,
  Send,
  FileDown,
  Upload,
  Save,
  Eye,
  Link2,
  Share2,
} from "lucide-react";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";
import { Badge } from "./components/ui/badge";
import { Input } from "./components/ui/input";
import { Textarea } from "./components/ui/textarea";
import { Label } from "./components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";
import { Notice } from "./Notice";
import { AssessmentReport } from "./AssessmentReport";
import { PaperResults } from "./PaperResults";
import { ExamDownloads } from "./ExamDownloads";
import { ExamManagement } from "./ExamManagement";
import { FileUploader } from "./components/shared/FileUploader";
import { Checkbox } from "./components/ui/checkbox";
function localTime(value?: string | null) {
  return value
    ? new Date(Date.parse(value) + 7 * 3600000).toISOString().slice(0, 16)
    : "";
}
function timeText(value?: string | null) {
  return value
    ? new Date(value).toLocaleString("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
        dateStyle: "short",
        timeStyle: "short",
      })
    : "Chưa đặt";
}
export type Assessment = {
  id: number;
  classCode?: string;
  targetClass?: string;
  title: string;
  instructions?: string;
  status: "draft" | "published" | "closed" | "expired" | "scheduled";
  startAt?: string | null;
  dueAt?: string | null;
  durationMinutes?: number | null;
  showScore?: boolean;
  showAnswers?: boolean;
  blockTabSwitch?: boolean;
  requireFullscreen?: boolean;

  questions: {
    id: number;
    kind: Question["type"];
    prompt: string;
    points: number;
    explanation?: string;
    options: { id?: number; text: string; correct: boolean }[];
  }[];
  completion?: number;
  submissions?: number;
  attempts?: {
    id: number;
    code: string;
    status: string;
    score?: number;
    maxScore?: number;
    attemptNo?: number;
    retakeExpiresAt?: string | null;

    duration?: number | null;
    violations?: number;
    retakeStatus?: string;
  }[];
};
type Props = {
  base?: string;
  classCode: string;
  initialExam?: number;
  paper?: boolean;
  initialEditor?: "manual" | "import";
  initialView?: "settings" | "detail" | "manage" | "edit" | "copy" | "delete";
  onBack?: () => void;
  classes: string[];
  onPublished: (target: string, id: number) => void;
  students?: readonly { code: string; name: string }[];
  onShare?: () => void;
};

/** Teacher assessment authoring. The API accepts GET /assessments/?class=CODE and FormData actions create, publish, close. */
export function Assessments({
  base = "",
  classCode: sourceClass,
  initialExam,
  paper,
  initialEditor,
  initialView = "detail",
  onBack,
  classes,
  onPublished,
  students = [],
  onShare,
}: Props) {
  const [confirm, setConfirm] = useState<
    "delete" | "close" | "discard" | undefined
  >(initialView === "delete" ? "delete" : undefined);
  const [review, setReview] = useState(false);
  const [authorStep, setAuthorStep] = useState<0 | 1>(
    initialEditor === "manual" ? 0 : 1,
  );
  const [accountDrafts, setAccountDrafts] = useState(!sourceClass);
  const classCode = accountDrafts ? "" : sourceClass;
  const [publishing, setPublishing] = useState<number>();
  const [target, setTarget] = useState("");
  const [focusId, setFocusId] = useState(initialExam);
  const [detailMode, setDetailMode] = useState<"detail" | "manage">(
    initialView === "manage" ? "manage" : "detail",
  );
  const [reportId, setReportId] = useState<number>();
  const [paperId, setPaperId] = useState<number | undefined>(
    paper ? initialExam : undefined,
  );
  const path = `${base}assessments/?class=${encodeURIComponent(classCode)}`;
  const client = useQueryClient();
  const [editor, setEditor] = useState(initialEditor);
  const query = useQuery({
    queryKey: [path],
    refetchInterval:
      detailMode === "manage" && classCode && !paper && !editor ? 5000 : false,
    queryFn: () =>
      api<{ assessments: Assessment[]; students: Props["students"] }>(path),
  });
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [startAt, setStartAt] = useState(() =>
    localTime(new Date().toISOString()),
  );
  const [dueAt, setDueAt] = useState(() =>
    localTime(new Date(Date.now() + 7 * 86400000).toISOString()),
  );
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [targetClass, setTargetClass] = useState("");
  const [showScore, setShowScore] = useState(false);
  const [showAnswers, setShowAnswers] = useState(false);
  const [questions, setQuestions] = useState<Question[]>([blank()]);
  const [editRow, setEditRow] = useState<{
    index: number;
    original: Question;
  }>();
  const [tried, setTried] = useState(false);
  const [adding, setAdding] = useState(true);
  const count = questions.length - Number(adding);
  const [feedback, setFeedback] = useState("");
  const [editing, setEditing] = useState<number | undefined>();
  const [grantError, setGrantError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [sort, setSort] = useState(0);
  const [imported, setImported] = useState<File[]>([]);
  const [importError, setImportError] = useState("");
  const preview = useMutation({
    mutationFn: async (file: File) => {
      const body = new FormData();
      body.set("file", file);
      return api<{
        questions: {
          prompt: string;
          kind: Question["type"];
          points: number;
          options: { id?: number; text: string; correct: boolean }[];
        }[];
        warnings: string[];
      }>(`${base}assessments/import/`, body);
    },
    onSuccess: (data) => {
      setReview(true);
      setQuestions(
        data.questions.map((q) => ({
          type: q.kind,
          prompt: q.prompt,
          points: q.points,
          options: editableOptions(q),
          correct: q.options.flatMap((o, i) => (o.correct ? [i] : [])),
        })),
      );
      setEditRow(undefined);
      setAdding(false);
      setImportError(data.warnings.join(" "));
      setFeedback("Đã đọc đề. Kiểm tra và chỉnh sửa trước khi lưu bản nháp.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    onError: (error) => setImportError((error as Error).message),
  });
  const [retakeBusy, setRetakeBusy] = useState(false);
  async function grantRetake(id: number, code: string, form: HTMLFormElement) {
    const body = new FormData(form);
    const expiry = String(body.get("expiresAt") || "");
    setGrantError("");
    setFeedback("");
    if (expiry) {
      const date = new Date(expiry + "+07:00");
      if (!(date.getTime() > Date.now()))
        return setGrantError("Chọn hạn làm lại trong tương lai.");
      body.set("expiresAt", date.toISOString());
    } else body.delete("expiresAt");
    body.set("action", "grant_retake");
    body.set("id", String(id));
    body.set("code", code);
    form.dataset.requestId ??= crypto.randomUUID();
    body.set("requestId", form.dataset.requestId);
    setRetakeBusy(true);
    try {
      await client.cancelQueries({ queryKey: [path] });
      const data = await api<{
        assessments: Assessment[];
        students: Props["students"];
      }>(path, body);
      client.setQueryData([path], data);
      delete form.dataset.requestId;
      setFeedback("Đã cho phép học sinh làm lại bài.");
    } catch (error) {
      setGrantError((error as Error).message);
    } finally {
      setRetakeBusy(false);
    }
  }
  const draftPath = base + "assessments/?class=";
  const mutation = useMutation({
    mutationFn: (body: FormData) =>
      api<{
        assessments: Assessment[];
        students: Props["students"];
        publishedClass?: string;
        savedId?: number;
        publishedId?: number;
      }>(body.get("action") === "create" ? draftPath : path, body),
    onSuccess: (data, body) => {
      const created = body.get("action") === "create";
      editorDirty.current = false;
      setReleaseMessage("");
      client.setQueryData([created ? draftPath : path], data);
      if (created) setAccountDrafts(true);
      setPublishing(undefined);
      if (body.has("releaseOnly") && data.savedId) {
        setEditing(data.savedId);
        setFocusId(data.savedId);
        setReleaseMessage("Đã tạo bản nháp và lưu cài đặt công bố kết quả.");
        void client.invalidateQueries({
          queryKey: [base + "assessments/library"],
        });
        return;
      }
      if (body.has("stay") && (data.savedId || editing)) {
        const id = data.savedId ?? editing!;
        setEditing(id);
        setFocusId(id);
        setEditRow(undefined);
        setFeedback("Đã lưu tất cả thay đổi.");
        setTried(false);
        if (!metadataOnly) {
          setQuestions([
            ...questions.filter((q, n) => n < count || startedQuestion(q)),
            blank(),
          ]);
          setAdding(true);
        }
        if (editor === "import") setEditor("manual");
        void client.invalidateQueries({
          queryKey: [base + "assessments/library"],
        });
        return;
      }
      if (body.get("continue") && data.savedId) {
        setEditing(data.savedId);
        setFocusId(data.savedId);
        setAuthorStep(1);
        setFeedback("Đã lưu thông tin đề. Hãy thêm câu hỏi.");
        window.scrollTo(0, 0);
        void client.invalidateQueries({
          queryKey: [base + "assessments/library"],
        });
        return;
      }
      if (!editing) {
        setTitle("");
        setInstructions("");
        setQuestions([blank()]);
        setAdding(true);
        setEditRow(undefined);
      }
      if (data.savedId) {
        setFocusId(data.savedId);
        setDetailMode("detail");
      }
      setReview(false);
      if (body.get("action") === "close") setConfirm(undefined);
      if (body.get("action") === "delete") {
        setConfirm(undefined);
        onBack?.();
      }
      window.scrollTo(0, 0);
      void client.invalidateQueries({
        queryKey: [base + "assessments/library"],
      });
      setEditing(undefined);
      setFeedback(
        created
          ? "Đã lưu bản nháp trong Đề thi. Học sinh chưa thể xem đề."
          : "Đã cập nhật bài kiểm tra.",
      );
      setEditor(undefined);
      setImported([]);
      setImportError("");
      setSearch("");
      setStatusFilter("all");
      if (body.get("action") === "publish") {
        const destination = data.publishedClass || classCode || target;
        setFeedback("Đã mở bài cho lớp " + destination + ".");
        if (!classCode) {
          void client.invalidateQueries({
            queryKey: [
              base + "assessments/?class=" + encodeURIComponent(destination),
            ],
          });
          toast.add({
            type: "success",
            title: "Đã mở bài cho lớp " + destination,
          });
          setAccountDrafts(false);
          onPublished(destination, data.publishedId!);
        }
      }
    },
  });
  const [releaseMessage, setReleaseMessage] = useState("");
  const release = useMutation({
    mutationFn: async () => {
      const body = new FormData();
      body.set("id", String(editing));
      body.set("action", "release");
      body.set("showScore", showScore ? "1" : "0");
      body.set("showAnswers", showAnswers ? "1" : "0");
      return api(path, body);
    },
    onSuccess: (data) => {
      client.setQueryData([path], data);
      setReleaseMessage("Đã lưu cài đặt công bố kết quả.");
    },
  });
  const busy =
    retakeBusy || query.isFetching || mutation.isPending || release.isPending;
  const submit = (
    action: string,
    id?: number,
    proceed: boolean | "stay" = false,
  ) => {
    const included = questions.filter(
      (q, n) => n < count || startedQuestion(q),
    );
    if (action === "create" || action === "update") {
      setTried(true);
      const index = included.findIndex((q) => questionError(q));
      if (index >= 0) {
        setAuthorStep(1);
        if (!editRow && index < count)
          setEditRow({ index, original: questions[index] });
        focusQuestion(index);
        return;
      }
    }
    const body = new FormData();
    body.set("action", action);
    if (proceed) body.set(proceed === "stay" ? "stay" : "continue", "1");
    if (id) body.set("id", String(id));
    if (action === "publish" && !classCode) body.set("classCode", target);
    if (action === "create" || action === "update") {
      body.set("title", title.trim());
      body.set("instructions", instructions.trim());
      body.set("startAt", startAt);
      body.set("dueAt", dueAt);
      body.set(
        "durationMinutes",
        durationMinutes ? String(durationMinutes) : "",
      );
      body.set("targetClass", targetClass);
      body.set("showScore", showScore ? "1" : "0");
      body.set("showAnswers", showAnswers ? "1" : "0");
      body.set(
        "questions",
        JSON.stringify(
          included.map((q) => ({
            prompt: q.prompt,
            explanation: q.explanation ?? "",
            kind: q.type,
            points: q.points,
            options:
              q.type === "short_text"
                ? []
                : q.options.map((text, i) => ({
                    text,
                    correct: q.correct.includes(i),
                  })),
          })),
        ),
      );
    }
    mutation.mutate(body);
  };
  const visible = (query.data?.assessments ?? [])
    .filter(
      (item) =>
        (!focusId || item.id === focusId) &&
        (statusFilter === "all" || item.status === statusFilter) &&
        item.title
          .toLocaleLowerCase()
          .includes(search.trim().toLocaleLowerCase()),
    )
    .sort((a, b) =>
      sort === 2
        ? a.title.localeCompare(b.title, "vi")
        : sort === 1
          ? a.id - b.id
          : b.id - a.id,
    );
  const focused = (query.data?.assessments ?? []).find(
    (item) => item.id === focusId,
  );
  function editFocused(item: Assessment, copy = false) {
    editorDirty.current = false;
    setReleaseMessage("");
    setEditor("manual");
    setAuthorStep(1);
    setEditing(copy ? undefined : item.id);
    setTitle(copy ? item.title.slice(0, 188) + " (bản sao)" : item.title);
    setInstructions(item.instructions ?? "");
    setStartAt(copy ? "" : localTime(item.startAt));
    setDueAt(copy ? "" : localTime(item.dueAt));
    setDurationMinutes(item.durationMinutes ?? 0);
    setTargetClass(
      !copy && classes.includes(item.targetClass ?? "")
        ? (item.targetClass ?? "")
        : "",
    );
    setShowScore(copy ? false : !!item.showScore);
    setShowAnswers(copy ? false : !!item.showAnswers);
    setQuestions(
      item.questions.length
        ? item.questions.map((q) => ({
            prompt: q.prompt,
            points: q.points,
            type: q.kind,
            explanation: q.explanation,
            options: editableOptions(q),
            correct: q.options.flatMap((o, i) => (o.correct ? [i] : [])),
          }))
        : [blank()],
    );
    setEditRow(undefined);
    setAdding(!item.questions.length);
    setFeedback("");
    window.scrollTo(0, 0);
  }
  const entered = useRef(false);
  useEffect(() => {
    if (!focused || entered.current) return;
    entered.current = true;
    if (
      initialView === "copy" ||
      ((initialView === "edit" || initialView === "settings") &&
        focused.status === "draft")
    ) {
      editFocused(focused, initialView === "copy");
      if (initialView === "settings") setAuthorStep(0);
    }
  }, [focused, initialView]);
  function leave() {
    if (editor && focusId) {
      setEditor(undefined);
      setEditing(undefined);
      setReview(false);
      setImported([]);
      setFeedback("");
      setImportError("");
    } else onBack?.();
    setConfirm(undefined);
  }
  const steps =
    editor === "import"
      ? ["Tải đề lên", "Kiểm tra đề và đáp án"]
      : ["Thông tin đề thi", "Soạn câu hỏi"];
  const upload = editor === "import" && !review;
  const metadataOnly = editor === "manual" && authorStep === 0;
  const editorDirty = useRef(false);
  useEffect(() => {
    if (!editor) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (editorDirty.current) {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [editor]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [discardToList, setDiscardToList] = useState(false);
  const screen = editor
    ? editing
      ? editing + (metadataOnly ? "/settings" : "/edit")
      : editor === "import"
        ? "import"
        : "new"
    : focusId
      ? String(focusId) + (detailMode === "manage" ? "/manage" : "")
      : "";
  useEffect(() => {
    if (
      paper ||
      (!entered.current &&
        initialExam &&
        (initialView === "edit" || initialView === "settings"))
    )
      return;
    examRoute(screen, classCode, base.split("/")[1]);
  }, [screen, classCode, paper, base]);
  function exitEditor(list: boolean) {
    setDiscardToList(list);
    if (editorDirty.current || imported.length) setConfirm("discard");
    else if (list) onBack?.();
    else leave();
  }
  const labels = {
    published: "Đang mở",
    scheduled: "Sắp diễn ra",
    closed: "Đã đóng",
    expired: "Hết hạn",
    draft: "Bản nháp",
  };
  if (focused && detailMode === "manage" && !paper && !editor) {
    const item = focused;
    return (
      <>
        {(query.error || grantError) && (
          <Notice
            tone="error"
            title={grantError || "Cập nhật thất bại. Dữ liệu có thể đã cũ."}
          />
        )}
        {feedback && <p role="status">{feedback}</p>}
        <ExamManagement
          item={item}
          base={base}
          classCode={classCode}
          back={() => onBack?.()}
          detail={() => setDetailMode("detail")}
          refresh={async () => {
            const result = await query.refetch();
            await client.invalidateQueries({
              queryKey: [base + "assessments/" + item.id + "/report/"],
            });
            return result.isSuccess;
          }}
          renderList={(filter) => (
            <AttemptList
              filter={filter}
              item={item}
              students={query.data?.students ?? students}
              busy={busy}
              grant={grantRetake}
            />
          )}
          students={query.data?.students ?? students}
        />
      </>
    );
  }
  return (
    <Card
      className={
        editor
          ? "overflow-visible bg-transparent py-0 ring-0"
          : focusId && !paper
            ? "w-full min-w-0 bg-transparent py-0 ring-0"
            : undefined
      }
    >
      <Dialog
        open={!!confirm}
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) setConfirm(undefined);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirm === "delete"
                ? "Xóa bản nháp?"
                : confirm === "close"
                  ? "Đóng đề thi?"
                  : "Bỏ thay đổi chưa lưu?"}
            </DialogTitle>
            <DialogDescription>
              {confirm === "delete"
                ? "Bạn sẽ xóa vĩnh viễn bản nháp “" +
                  (focused?.title ?? "") +
                  "”."
                : confirm === "close"
                  ? "Học sinh sẽ không thể nộp thêm bài sau khi đề được đóng."
                  : "Những nội dung chưa lưu sẽ mất."}
            </DialogDescription>
          </DialogHeader>
          {mutation.error && (
            <Notice tone="error" title={mutation.error.message} />
          )}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={mutation.isPending}
              onClick={() => setConfirm(undefined)}
            >
              Hủy
            </Button>
            <Button
              variant="destructive"
              disabled={
                mutation.isPending ||
                (confirm === "delete" &&
                  (!focused || !!classCode || focused.status !== "draft"))
              }
              onClick={() =>
                confirm === "delete"
                  ? submit("delete", focused?.id)
                  : confirm === "close"
                    ? submit("close", focused?.id)
                    : discardToList
                      ? onBack?.()
                      : leave()
              }
            >
              {confirm === "delete"
                ? "Xóa bản nháp"
                : confirm === "close"
                  ? "Đóng đề"
                  : "Bỏ thay đổi"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {!editor &&
        (focused && !paper ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <PageBreadcrumb
              items={[
                "Trang chủ",
                { label: "Danh sách đề", onClick: () => onBack?.() },
                focused.title,
              ]}
            />
            <Button
              variant="ghost"
              aria-label="Quay lại thư viện đề thi"
              onClick={onBack}
            >
              <ArrowLeft />
              Quay lại
            </Button>
          </div>
        ) : (
          <CardHeader className="border-b">
            <Button variant="link" className="w-fit px-0" onClick={onBack}>
              {paper ? "Chọn đề khác" : "Quay lại thư viện đề thi"}
            </Button>
            <CardTitle>{paper ? "Chấm bài giấy" : "Đề thi của lớp"}</CardTitle>
          </CardHeader>
        ))}
      <CardContent
        className={
          editor
            ? "grid w-full min-w-0 gap-4 px-0"
            : focusId && !paper
              ? "grid min-w-0 gap-5 rounded-xl border bg-card p-4 sm:p-6"
              : "grid gap-5"
        }
      >
        {query.isPending && <p role="status">Đang tải bài kiểm tra…</p>}
        {query.error && (
          <Notice tone="error" title="Không tải được bài kiểm tra">
            <Button
              variant="outline"
              onClick={() => {
                void query.refetch();
                if (reportId)
                  void client.invalidateQueries({
                    queryKey: [base + "assessments/" + reportId + "/report/"],
                  });
              }}
            >
              <RefreshCw aria-hidden /> Thử lại
            </Button>
          </Notice>
        )}
        {grantError && (
          <Notice tone="error" title="Chưa cấp lượt làm lại">
            {grantError}
          </Notice>
        )}
        {feedback && (
          <Notice tone="success" title="Đã lưu">
            {feedback}{" "}
            {feedback.startsWith("Đã mở") && onShare && (
              <Button variant="link" onClick={onShare}>
                Chia sẻ liên kết lớp {classCode}
              </Button>
            )}
          </Notice>
        )}
        {mutation.error && (
          <Notice tone="error" title="Không thể cập nhật">
            {mutation.error.message}
          </Notice>
        )}
        {!editor && !focusId && (
          <div className="flex flex-wrap gap-2">
            {(["manual", "import"] as const).map((mode) => (
              <Button
                key={mode}
                variant={mode === "manual" ? "outline" : "default"}
                onClick={() => {
                  setTitle("");
                  setInstructions("");
                  setQuestions([blank()]);
                  setAdding(true);
                  setEditRow(undefined);
                  setAuthorStep(mode === "manual" ? 0 : 1);
                  setFeedback("");
                  setEditing(undefined);
                  setEditor(mode);
                }}
              >
                {mode === "manual" ? "Soạn đề thủ công" : "Nhập đề Word/PDF"}
              </Button>
            ))}
          </div>
        )}
        {editor && (
          <form
            className="grid min-w-0 gap-5"
            onChangeCapture={() => {
              editorDirty.current = true;
              setFeedback("");
            }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!upload && title.trim())
                submit(editing ? "update" : "create", editing, metadataOnly);
            }}
          >
            <PageBreadcrumb
              items={[
                {
                  label: "Danh sách đề",
                  onClick: () => exitEditor(true),
                  disabled: busy || preview.isPending,
                },
                ...(editing
                  ? [
                      {
                        label: focused?.title || title,
                        onClick: () => exitEditor(false),
                      },
                    ]
                  : []),
                upload
                  ? "Nhập đề"
                  : metadataOnly
                    ? "Thông tin đề"
                    : "Soạn câu hỏi",
              ]}
            />
            <h1 className={pageTitle}>
              {editor === "import"
                ? "Tạo bài kiểm tra từ tệp"
                : metadataOnly
                  ? editing
                    ? "Thông tin đề thi"
                    : "Khởi tạo đề thi mới"
                  : title}
            </h1>
            <PageToolbar className="justify-between">
              <Button
                type="button"
                variant="ghost"
                disabled={busy || preview.isPending}
                onClick={() => exitEditor(true)}
              >
                <ArrowLeft />
                Quay lại danh sách
              </Button>
              {metadataOnly && !editing && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditor("import")}
                >
                  <Upload />
                  Nhập đề Word/PDF
                </Button>
              )}
              {!metadataOnly && editor === "manual" && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setAuthorStep(0);
                    window.scrollTo(0, 0);
                  }}
                >
                  Sửa thông tin đề
                </Button>
              )}
              {!upload && (
                <div
                  role="group"
                  aria-label="Thao tác đề thi"
                  className="flex flex-wrap gap-2"
                >
                  {editing ? (
                    <ExamShare path={path} id={editing} title={title} draft />
                  ) : (
                    <>
                      <p className="w-full text-sm text-muted-foreground">
                        Lưu đề lần đầu để lấy liên kết và chia sẻ.
                      </p>
                      <Button type="button" variant="outline" disabled>
                        <Link2 />
                        Copy link thi
                      </Button>
                      <Button type="button" variant="outline" disabled>
                        <Share2 />
                        Chia sẻ
                      </Button>
                    </>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setPreviewOpen(true)}
                  >
                    <Eye />
                    Xem đề thi
                  </Button>
                  <Button
                    type="button"
                    disabled={busy || !title.trim()}
                    onClick={() =>
                      submit(editing ? "update" : "create", editing, "stay")
                    }
                  >
                    <Save />
                    Lưu tất cả
                  </Button>
                </div>
              )}
            </PageToolbar>
            <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
              <DialogContent className="max-h-[85dvh] overflow-auto sm:max-w-2xl wrap-anywhere">
                <DialogHeader>
                  <DialogTitle>{title || "Đề chưa đặt tên"}</DialogTitle>
                  <DialogDescription>
                    Xem trước nội dung hiện tại ·{" "}
                    {durationMinutes
                      ? durationMinutes + " phút"
                      : "Không giới hạn thời gian"}
                  </DialogDescription>
                </DialogHeader>
                <p className="whitespace-pre-wrap">{instructions}</p>
                {!count && !questions.some(startedQuestion) && (
                  <p>Chưa có câu hỏi.</p>
                )}
                {questions
                  .filter((q, i) => i < count || startedQuestion(q))
                  .map((q, i) => (
                    <div key={i} className="grid gap-2 border-t pt-3">
                      <strong className="whitespace-pre-wrap">
                        Câu {i + 1}. {q.prompt} ({q.points} điểm)
                      </strong>
                      {q.options.map((value, n) => (
                        <p key={n}>
                          {String.fromCharCode(65 + n)}. {value}
                        </p>
                      ))}
                    </div>
                  ))}
                <Button type="button" onClick={() => setPreviewOpen(false)}>
                  Tiếp tục soạn
                </Button>
              </DialogContent>
            </Dialog>
            {editor === "import" && (
              <div className="flex flex-wrap gap-2">
                {steps.map((step, i) => (
                  <Badge
                    key={step}
                    variant={i === Number(review) ? "default" : "outline"}
                  >
                    {i + 1}. {step}
                  </Badge>
                ))}
              </div>
            )}
            {upload && (
              <div className="grid gap-2 rounded border bg-muted/30 p-3">
                <p className="text-sm font-medium">
                  Bắt đầu nhanh từ file Word/PDF
                </p>
                <FileUploader
                  label="Chọn file đề"
                  extension=".docx,.pdf"
                  files={imported}
                  onFilesChange={setImported}
                  maxMB={5}
                  busy={preview.isPending}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!imported[0] || preview.isPending}
                    onClick={() => {
                      setImportError("");
                      preview.mutate(imported[0]);
                    }}
                  >
                    <Upload aria-hidden />{" "}
                    {preview.isPending ? "Đang đọc đề…" : "Xem trước đề nhập"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      window.location.href =
                        "/api/" + base + "assessments/template/";
                    }}
                  >
                    <FileDown aria-hidden /> Tải mẫu
                  </Button>
                </div>
                {importError && (
                  <Notice tone="warning" title="Cần kiểm tra file">
                    {importError}
                  </Notice>
                )}
              </div>
            )}
            {!upload && (
              <>
                {editor === "import" && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setReview(false)}
                  >
                    Chọn lại tệp
                  </Button>
                )}
                {importError && (
                  <Notice tone="warning" title="Kiểm tra đề nhập">
                    {importError}
                  </Notice>
                )}
                <Card>
                  <CardHeader className="border-b">
                    <CardTitle>
                      <FileDown className="mr-2 inline size-5 text-primary" />
                      Thông tin đề thi
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="grid gap-4">
                    <div className="grid gap-2">
                      <Label htmlFor="assessment-title">
                        Tên bài kiểm tra *
                      </Label>
                      <Input
                        id="assessment-title"
                        placeholder="Ví dụ: Kiểm tra 15 phút – Phân số"
                        value={title}
                        maxLength={200}
                        required
                        onChange={(e) => setTitle(e.target.value)}
                      />
                    </div>
                    <div className="grid gap-2 sm:max-w-sm">
                      <p className="font-medium">Lớp giao đề</p>
                      <Choice
                        label="Lớp giao đề"
                        className="w-full"
                        options={[
                          "Chọn khi mở đề",
                          ...classes.map((c) => "Lớp " + c),
                        ]}
                        value={classes.indexOf(targetClass) + 1}
                        change={(i) => {
                          editorDirty.current = true;
                          setTargetClass(classes[i - 1] ?? "");
                        }}
                        disabled={!classes.length}
                      />
                    </div>
                    {!classes.length && (
                      <p className="text-muted-foreground">
                        Bạn có thể soạn trước và chọn một lớp khi mở đề.
                      </p>
                    )}
                    {(metadataOnly || editor === "import") && (
                      <div className="grid gap-2">
                        <Label htmlFor="duration">
                          Thời gian làm bài (phút)
                        </Label>
                        <div className="flex flex-wrap gap-2">
                          <Input
                            className="w-24"
                            id="duration"
                            type="number"
                            min={1}
                            max={1440}
                            value={durationMinutes || ""}
                            onChange={(e) =>
                              setDurationMinutes(Number(e.target.value))
                            }
                            placeholder="Tự chọn"
                          />
                          {[15, 45, 60, 90].map((n) => (
                            <Button
                              type="button"
                              key={n}
                              variant={
                                durationMinutes === n ? "default" : "outline"
                              }
                              aria-pressed={durationMinutes === n}
                              onClick={() => {
                                editorDirty.current = true;
                                setDurationMinutes(n);
                              }}
                            >
                              {n} phút
                            </Button>
                          ))}
                        </div>
                        {!durationMinutes && <p>Không giới hạn thời lượng.</p>}
                      </div>
                    )}
                  </CardContent>
                </Card>
                {(metadataOnly || editor === "import") && (
                  <Card>
                    <CardHeader className="border-b">
                      <CardTitle>Thời gian mở đề và hạn nộp</CardTitle>
                    </CardHeader>
                    <CardContent className="grid gap-4">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <DateTimeField
                          name="startAt"
                          label="Bắt đầu cho phép làm bài"
                          initial={startAt}
                          onValueChange={setStartAt}
                        />
                        <DateTimeField
                          name="dueAt"
                          label="Hạn chót đóng đề"
                          initial={dueAt}
                          onValueChange={setDueAt}
                        />
                      </div>
                      <p className="text-sm text-muted-foreground">
                        Giờ Việt Nam. Có thể lưu nháp khi chưa có lớp. Để trống
                        ngày bắt đầu để cho phép làm bài ngay khi mở đề.
                      </p>
                    </CardContent>
                  </Card>
                )}
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Công bố kết quả</CardTitle>
                    <p className="text-sm text-muted-foreground">
                      {editing
                        ? "Lưu riêng hai tùy chọn này mà không thay đổi câu hỏi đang soạn."
                        : metadataOnly
                          ? "Nhập tên đề trước. Lưu cài đặt lần đầu sẽ tạo bản nháp."
                          : "Quyền xem kết quả được lưu cùng bản nháp."}
                    </p>
                  </CardHeader>
                  <CardContent className="grid gap-3 sm:grid-cols-2">
                    <Label className="flex items-start gap-3 font-normal">
                      <Checkbox
                        checked={showScore}
                        disabled={busy}
                        onCheckedChange={(v) => {
                          setReleaseMessage("");
                          setShowScore(v === true);
                        }}
                      />
                      <span>
                        <strong>Cho học sinh xem điểm</strong>
                        <br />
                        <span className="text-sm text-muted-foreground">
                          Chỉ hiển thị sau khi kỳ thi kết thúc và bài đã được
                          chấm.
                        </span>
                      </span>
                    </Label>
                    <Label className="flex items-start gap-3 font-normal">
                      <Checkbox
                        checked={showAnswers}
                        disabled={busy}
                        onCheckedChange={(v) => {
                          setReleaseMessage("");
                          setShowAnswers(v === true);
                        }}
                      />
                      <span>
                        <strong>Cho học sinh xem đáp án và lời giải</strong>
                        <br />
                        <span className="text-sm text-muted-foreground">
                          Áp dụng sau khi kỳ thi kết thúc và bài đã được chấm.
                        </span>
                      </span>
                    </Label>
                    {(editing || metadataOnly) && (
                      <div className="col-span-full flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          disabled={busy || (!editing && !title.trim())}
                          onClick={() => {
                            setReleaseMessage("");
                            if (editing) release.mutate();
                            else {
                              const body = new FormData();
                              body.set("action", "create");
                              body.set("releaseOnly", "1");
                              body.set("title", title.trim());
                              body.set("targetClass", targetClass);
                              body.set("startAt", startAt);
                              body.set("dueAt", dueAt);
                              body.set(
                                "durationMinutes",
                                String(durationMinutes || ""),
                              );
                              body.set("showScore", showScore ? "1" : "0");
                              body.set("showAnswers", showAnswers ? "1" : "0");
                              mutation.mutate(body);
                            }
                          }}
                        >
                          Lưu cài đặt công bố kết quả
                        </Button>
                        {releaseMessage && (
                          <p role="status">{releaseMessage}</p>
                        )}
                        {release.error && (
                          <p role="alert">{release.error.message}</p>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
                {metadataOnly && (
                  <div className="grid gap-2">
                    <Button
                      size="lg"
                      type="submit"
                      disabled={busy || !title.trim()}
                    >
                      {editing
                        ? "Lưu và tiếp tục soạn câu hỏi"
                        : "Tạo đề thi và chuyển sang soạn câu hỏi"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy || !title.trim()}
                      onClick={() =>
                        submit(editing ? "update" : "create", editing)
                      }
                    >
                      Lưu bản nháp
                    </Button>
                  </div>
                )}
                {!metadataOnly && (
                  <>
                    <div className="grid gap-2">
                      <Label htmlFor="assessment-instructions">
                        Hướng dẫn (tùy chọn)
                      </Label>
                      <Textarea
                        id="assessment-instructions"
                        value={instructions}
                        onChange={(e) => setInstructions(e.target.value)}
                      />
                    </div>
                    <QuestionEditor
                      {...{
                        title,
                        questions,
                        setQuestions,
                        adding,
                        setAdding,
                        editRow,
                        setEditRow,
                        tried,
                        setTried,
                      }}
                      onDirty={() => {
                        editorDirty.current = true;
                      }}
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="submit"
                        disabled={busy || preview.isPending || !title.trim()}
                      >
                        <Send aria-hidden />{" "}
                        {editing ? "Cập nhật bản nháp" : "Lưu bản nháp"}
                      </Button>
                    </div>
                  </>
                )}
              </>
            )}{" "}
          </form>
        )}
        {!editor && (
          <div className="grid min-w-0 gap-4">
            {!focusId && (
              <div className="flex flex-wrap gap-2">
                <SearchField
                  aria-label="Tìm bài kiểm tra"
                  placeholder="Tìm theo tên bài kiểm tra"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <Choice
                  label="Lọc trạng thái"
                  options={["Tất cả trạng thái", ...Object.values(labels)]}
                  value={Object.keys(labels).indexOf(statusFilter) + 1}
                  change={(i) =>
                    setStatusFilter(Object.keys(labels)[i - 1] ?? "all")
                  }
                />
                <Choice
                  label="Sắp xếp đề"
                  options={["Mới nhất", "Cũ nhất", "Tên A–Z"]}
                  value={sort}
                  change={setSort}
                />
              </div>
            )}
            {query.data && !visible.length && (
              <p>
                {query.data.assessments.length
                  ? "Không tìm thấy bài phù hợp. Hãy thay đổi bộ lọc."
                  : "Chưa có đề thi. Chọn soạn thủ công hoặc nhập đề từ tệp."}
              </p>
            )}
            {visible.map((item) => (
              <article
                key={item.id}
                className="grid min-w-0 gap-4 wrap-anywhere"
              >
                <div className="grid min-w-0 gap-4 md:grid-cols-[minmax(0,1fr)_12rem]">
                  <div className="grid min-w-0 content-start gap-4">
                    <div className="flex flex-wrap gap-2">
                      <Badge>{labels[item.status]}</Badge>
                      <Badge variant="outline">
                        {classCode || item.targetClass
                          ? "Lớp " + (classCode || item.targetClass)
                          : "Chưa giao"}
                      </Badge>
                    </div>
                    {focusId && !paper ? (
                      <h1 className={pageTitle}>{item.title}</h1>
                    ) : (
                      <h2 className="text-xl font-semibold">{item.title}</h2>
                    )}
                    <div className="grid gap-3 text-sm text-muted-foreground sm:grid-cols-2 [&>p]:flex [&>p]:items-center [&>p]:gap-2 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-primary">
                      <p>
                        <Clock3 />
                        Thời lượng{" "}
                        <strong>
                          {item.durationMinutes
                            ? item.durationMinutes + " phút"
                            : "Không giới hạn"}
                        </strong>
                      </p>
                      <p>
                        <BookOpen />
                        {item.questions.length} câu hỏi ·{" "}
                        {item.questions.reduce((sum, q) => sum + q.points, 0)}{" "}
                        điểm
                      </p>
                      <p>
                        <CalendarDays />
                        Bắt đầu{" "}
                        {item.startAt ? timeText(item.startAt) : "khi mở đề"}
                      </p>
                      <p>
                        <CalendarClock />
                        Hạn đóng {timeText(item.dueAt)}
                      </p>
                    </div>
                    {item.instructions && <p>{item.instructions}</p>}
                    {item.status === "draft" && (
                      <Button
                        className="w-fit px-0"
                        variant="link"
                        disabled={busy}
                        onClick={() => {
                          editFocused(item);
                          setAuthorStep(0);
                        }}
                      >
                        <Pencil />
                        Đổi thời gian
                      </Button>
                    )}
                  </div>
                  <div className="grid content-start gap-2">
                    {!paper && (
                      <>
                        {item.status === "draft" ? (
                          <Button
                            disabled={busy}
                            onClick={() => editFocused(item)}
                          >
                            <Pencil />
                            Soạn câu hỏi
                          </Button>
                        ) : (
                          <Button
                            onClick={() => {
                              setFocusId(item.id);
                              setDetailMode("manage");
                              window.scrollTo(0, 0);
                            }}
                          >
                            Quản lý thi
                          </Button>
                        )}
                        <ExamCopy
                          base={base}
                          id={item.id}
                          classCode={classCode}
                          classes={classes}
                        />
                        <ExamShare
                          path={path}
                          id={item.id}
                          title={item.title}
                          draft={item.status === "draft"}
                        />
                      </>
                    )}
                  </div>
                </div>
                {focusId && !paper && (
                  <Card>
                    <CardContent>
                      <ExamDownloads
                        base={base}
                        classCode={classCode}
                        id={item.id}
                        mode="original"
                      />
                    </CardContent>
                  </Card>
                )}
                {!paper && item.status === "draft" && (
                  <Card className="bg-primary/5 ring-primary/25">
                    <CardHeader>
                      <CardTitle>Giao bài cho học sinh</CardTitle>
                      <p className="text-muted-foreground">
                        Đề đã lưu nháp. Khi mở đề, học sinh có thể làm bài theo
                        lịch đã đặt.
                      </p>
                    </CardHeader>
                    <CardContent className="grid gap-3">
                      {publishing === item.id ? (
                        <>
                          {" "}
                          {classes.length ? (
                            <>
                              <p className="text-sm font-medium">
                                Chọn lớp nhận đề
                              </p>
                              <Choice
                                label="Lớp nhận đề"
                                options={[
                                  "Chọn lớp",
                                  ...classes.map((c) => "Lớp " + c),
                                ]}
                                value={classes.indexOf(target) + 1}
                                change={(i) => setTarget(classes[i - 1] ?? "")}
                                disabled={busy}
                              />
                              <Button
                                disabled={!target || busy}
                                onClick={() => submit("publish", item.id)}
                              >
                                {target ? "Mở đề cho lớp " + target : "Mở đề"}
                              </Button>
                            </>
                          ) : (
                            <Notice tone="info" title="Đề đã được lưu riêng">
                              Mở Lớp học để tạo lớp và thêm học sinh, sau đó
                              quay lại Đề thi để giao bản nháp này.
                            </Notice>
                          )}
                          <Button
                            variant="outline"
                            disabled={busy}
                            onClick={() => setPublishing(undefined)}
                          >
                            Hủy
                          </Button>
                        </>
                      ) : (
                        <Button
                          disabled={busy}
                          onClick={() => {
                            if (classCode) return submit("publish", item.id);
                            mutation.reset();
                            setTarget(
                              classes.includes(item.targetClass ?? "")
                                ? item.targetClass!
                                : sourceClass ||
                                    (classes.length === 1 ? classes[0] : ""),
                            );
                            setPublishing(item.id);
                          }}
                        >
                          Mở cho học sinh
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                )}
                {!paper &&
                  (item.status === "published" ||
                    item.status === "scheduled") && (
                    <Card className="bg-primary/5 ring-primary/25">
                      <CardHeader>
                        <CardTitle>Giao bài cho học sinh</CardTitle>
                        <p className="text-muted-foreground">
                          Liên kết chung chỉ dùng để xem thông tin. Gửi riêng
                          liên kết làm bài cho từng học sinh.
                        </p>
                      </CardHeader>
                      <CardContent className="grid gap-3">
                        <ClassAccess
                          code={classCode}
                          year={Number(base.split("/")[1])}
                        />
                        <Button id={"share-" + item.id} onClick={onShare}>
                          Lấy liên kết riêng cho học sinh
                        </Button>
                      </CardContent>
                    </Card>
                  )}
                <div className="flex flex-wrap gap-2">
                  {item.status === "draft" && focusId && !classCode && (
                    <Button
                      variant="destructive"
                      onClick={() => setConfirm("delete")}
                    >
                      Xóa
                    </Button>
                  )}
                  {item.status !== "draft" && (
                    <>
                      {" "}
                      <Button
                        variant="outline"
                        onClick={() =>
                          setReportId(
                            reportId === item.id ? undefined : item.id,
                          )
                        }
                      >
                        Báo cáo
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() =>
                          setPaperId(paperId === item.id ? undefined : item.id)
                        }
                      >
                        {paperId === item.id
                          ? "Đóng bài giấy"
                          : "Mở nhập bài giấy"}
                      </Button>
                      {(item.status === "published" ||
                        item.status === "scheduled") && (
                        <Button
                          variant="destructive"
                          disabled={busy}
                          onClick={() => {
                            setFocusId(item.id);
                            setConfirm("close");
                          }}
                        >
                          Đóng đề
                        </Button>
                      )}
                    </>
                  )}
                </div>
                {focusId && !paper && (
                  <Card tabIndex={-1} ref={focusClassSettings}>
                    <CardHeader>
                      <CardTitle>Công bố kết quả</CardTitle>
                      <p>
                        Chỉ áp dụng sau khi kỳ thi kết thúc và bài đã được chấm.
                      </p>
                    </CardHeader>
                    <CardContent>
                      <form
                        key={String(item.showScore) + String(item.showAnswers)}
                        className="grid gap-4 sm:grid-cols-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const body = new FormData(e.currentTarget);
                          body.set("action", "release");
                          body.set("id", String(item.id));
                          for (const key of ["showScore", "showAnswers"])
                            body.set(key, body.has(key) ? "1" : "0");
                          mutation.mutate(body);
                        }}
                      >
                        <Label>
                          <Checkbox
                            name="showScore"
                            defaultChecked={item.showScore}
                          />
                          Cho học sinh xem điểm
                        </Label>
                        <Label>
                          <Checkbox
                            name="showAnswers"
                            defaultChecked={item.showAnswers}
                          />
                          Cho học sinh xem đáp án và lời giải
                        </Label>
                        <Button className="w-fit" type="submit" disabled={busy}>
                          Lưu cài đặt công bố kết quả
                        </Button>
                      </form>
                    </CardContent>
                  </Card>
                )}
                {focusId && !paper && (
                  <section
                    aria-label="Nội dung câu hỏi đề thi"
                    className="grid min-w-0 gap-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-lg font-semibold">
                        Nội dung câu hỏi đề thi ({item.questions.length} câu)
                      </h2>
                      {item.status === "draft" && (
                        <Button
                          type="button"
                          variant="link"
                          onClick={() => {
                            editFocused(item);
                            requestAnimationFrame(() =>
                              document
                                .querySelector('[aria-label="Soạn câu hỏi"]')
                                ?.scrollIntoView(),
                            );
                          }}
                        >
                          <Plus />
                          Thêm và sửa câu hỏi
                        </Button>
                      )}
                    </div>
                    {item.questions.map((q, i) => (
                      <Card key={q.id} className="min-w-0">
                        <CardHeader className="flex flex-wrap items-center gap-2 border-b pb-3">
                          <Badge>Câu {i + 1}</Badge>
                          <Badge variant="outline">
                            {questionTypeLabel(q.kind, q.options)}
                          </Badge>
                          <span className="ml-auto text-sm text-muted-foreground">
                            {q.points} điểm
                          </span>
                        </CardHeader>
                        <CardContent className="grid min-w-0 gap-3 [overflow-wrap:anywhere]">
                          <p className="whitespace-pre-wrap font-semibold">
                            {q.prompt || "Chưa nhập nội dung"}
                          </p>
                          <AnswerGrid options={q.options} />
                          {q.kind !== "short_text" &&
                            !q.options.some((o) => o.correct) && (
                              <p className="text-sm text-muted-foreground">
                                Chưa chọn đáp án đúng
                              </p>
                            )}
                          {q.explanation && (
                            <p className="whitespace-pre-wrap text-sm">
                              Lời giải: {q.explanation}
                            </p>
                          )}
                        </CardContent>
                      </Card>
                    ))}
                  </section>
                )}
                {
                  <AttemptList
                    filter="all"
                    item={item}
                    students={query.data?.students ?? students}
                    busy={busy}
                    grant={grantRetake}
                  />
                }
                {paperId === item.id && (
                  <div className="mt-4 border-t pt-4">
                    <PaperResults
                      base={base}
                      classCode={classCode}
                      assessmentId={item.id}
                      title={item.title}
                      questions={item.questions}
                      students={query.data?.students ?? students}
                    />
                  </div>
                )}
                {reportId === item.id && (
                  <div className="mt-4 border-t pt-4">
                    <AssessmentReport
                      base={base}
                      assessmentId={item.id}
                      listPath={path}
                    />
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
export default Assessments;

function AttemptList({
  filter,
  item,
  students,
  busy,
  grant,
}: {
  filter: "all" | "live" | "scores";
  item: Assessment;
  students: NonNullable<Props["students"]>;
  busy: boolean;
  grant: (id: number, code: string, form: HTMLFormElement) => Promise<void>;
}) {
  if (item.status === "draft") return null;
  const attempts = [...(item.attempts ?? [])].sort(
    (a, b) =>
      a.code.localeCompare(b.code, "vi", { numeric: true }) ||
      (b.attemptNo ?? 1) - (a.attemptNo ?? 1),
  );
  const latest = new Map<string, (typeof attempts)[number]>();
  for (const a of attempts) if (!latest.has(a.code)) latest.set(a.code, a);
  // A pending retake must not erase the first completed submission.
  const submitted = new Set(
    attempts.filter((a) => a.status !== "in_progress").map((a) => a.code),
  );
  const missing = students.filter((s) => !submitted.has(s.code));
  const unfinished = item.status === "published" ? "Đang làm" : "Dở dang";
  const started = missing.filter((s) => latest.has(s.code)).length;
  return (
    <>
      {filter === "all" && (
        <div className="mt-2 grid gap-1 text-sm">
          <p>
            Đã nộp: {submitted.size}/{students.length}
          </p>
          {!students.length ? (
            <p>Lớp chưa có học sinh.</p>
          ) : missing.length ? (
            <details>
              <summary className="cursor-pointer font-medium">
                Chưa nộp: {missing.length} · Chưa bắt đầu:{" "}
                {missing.length - started} · {unfinished}: {started}
              </summary>
              <ul className="mt-2 grid gap-1 wrap-anywhere">
                {missing.map((s) => (
                  <li key={s.code}>
                    {s.name} ({s.code}) ·{" "}
                    {latest.has(s.code) ? unfinished : "Chưa bắt đầu"}
                  </li>
                ))}
              </ul>
            </details>
          ) : (
            <p>Cả lớp đã nộp bài.</p>
          )}
        </div>
      )}
      <ul className="mt-2 grid gap-2 text-sm">
        {filter !== "all" &&
          !attempts.some(
            (a) => (a.status === "in_progress") === (filter === "live"),
          ) && (
            <li>
              {filter === "live"
                ? "Không có học sinh đang thi."
                : "Chưa có bài nộp."}
            </li>
          )}
        {attempts
          .filter(
            (a) =>
              filter === "all" ||
              (a.status === "in_progress") === (filter === "live"),
          )
          .sort((a, b) =>
            filter === "scores" ? (b.score ?? 0) - (a.score ?? 0) : 0,
          )
          .map((a) => {
            const current = latest.get(a.code) === a;
            const available = a.retakeStatus === "available";
            const name =
              students.find((s) => s.code === a.code)?.name ?? a.code;
            return (
              <li
                className="grid gap-2 border-t pt-2"
                key={a.code + ":" + a.attemptNo}
              >
                <span>
                  {name} ({a.code}) · Lần {a.attemptNo ?? 1}:{" "}
                  {a.status === "in_progress"
                    ? unfinished
                    : a.score + "/" + a.maxScore}{" "}
                  · {current ? "Hiện tại" : "Lần trước"}
                  {!!a.violations && (
                    <Badge variant="destructive">
                      {a.violations} lần vi phạm
                    </Badge>
                  )}
                  {a.status === "needs_review" ? " · Chờ chấm" : ""}
                </span>
                {current &&
                  a.status === "submitted" &&
                  item.status === "published" &&
                  (available ? (
                    <span>
                      Đã cấp lượt làm lại
                      {a.retakeExpiresAt
                        ? " · Hạn " +
                          new Date(a.retakeExpiresAt).toLocaleString("vi-VN", {
                            timeZone: "Asia/Ho_Chi_Minh",
                          })
                        : ""}
                    </span>
                  ) : (
                    <form
                      className="flex flex-wrap items-center gap-3"
                      onChange={(e) => {
                        delete e.currentTarget.dataset.requestId;
                      }}
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!busy) void grant(item.id, a.code, e.currentTarget);
                      }}
                    >
                      <Input
                        type="hidden"
                        name="attemptNo"
                        value={a.attemptNo}
                      />
                      {a.retakeStatus === "expired" && (
                        <span>Lượt làm lại đã hết hạn</span>
                      )}
                      <details>
                        <summary className="cursor-pointer">
                          Tùy chọn làm lại
                        </summary>
                        <div className="grid gap-2 py-2">
                          <DateTimeField
                            name="expiresAt"
                            disabled={busy}
                            label="Hạn bắt đầu (giờ Việt Nam)"
                          />
                          <Label className="grid">
                            Lý do (tùy chọn)
                            <Textarea
                              name="reason"
                              maxLength={500}
                              disabled={busy}
                            />
                          </Label>
                        </div>
                      </details>
                      <Button
                        type="submit"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                      >
                        Cho làm lại
                      </Button>
                    </form>
                  ))}
              </li>
            );
          })}
      </ul>
    </>
  );
}
